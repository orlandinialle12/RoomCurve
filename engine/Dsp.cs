// RoomCurve - blocchi di elaborazione: biquad, ritardo, FIR a blocchi (FFT), compressore/limitatore, grafo completo.
// Tutti i calcoli in double; i coefficienti dei filtri arrivano già calcolati dall'interfaccia (stesse formule di Web Audio).
namespace RoomCurve;

public sealed class Biquad
{
    double b0, b1, b2, a1, a2, z1, z2;
    public Biquad(double[] c) { b0 = c[0]; b1 = c[1]; b2 = c[2]; a1 = c[4]; a2 = c[5]; }
    public void Set(double[] c) { b0 = c[0]; b1 = c[1]; b2 = c[2]; a1 = c[4]; a2 = c[5]; }
    public void Process(double[] x, int n)
    {
        double s1 = z1, s2 = z2;
        for (int i = 0; i < n; i++)
        {
            double v = x[i];
            double y = b0 * v + s1;
            s1 = b1 * v - a1 * y + s2;
            s2 = b2 * v - a2 * y;
            x[i] = y;
        }
        // evita numeri denormali (rallentano molto la CPU) quando arriva silenzio
        if (Math.Abs(s1) < 1e-25) s1 = 0;
        if (Math.Abs(s2) < 1e-25) s2 = 0;
        z1 = s1; z2 = s2;
    }
}

public sealed class Chain
{
    public readonly List<Biquad> Items = new();
    public static Chain From(double[][] coefs)
    {
        var c = new Chain();
        if (coefs != null) foreach (var q in coefs) if (q != null && q.Length >= 6) c.Items.Add(new Biquad(q));
        return c;
    }
    public void Process(double[] x, int n) { foreach (var b in Items) b.Process(x, n); }
}

public sealed class DelayLine
{
    double[] buf = new double[1]; int w; int delay;
    public void SetDelay(int samples)
    {
        samples = Math.Clamp(samples, 0, 48000 * 2);
        if (samples + 1 > buf.Length) { var nb = new double[NextPow2(samples + 4096)]; buf = nb; w = 0; }
        delay = samples;
    }
    public void Process(double[] x, int n)
    {
        if (delay == 0) return;
        int mask = buf.Length - 1;
        for (int i = 0; i < n; i++)
        {
            buf[w] = x[i];
            x[i] = buf[(w - delay) & mask];
            w = (w + 1) & mask;
        }
    }
    static int NextPow2(int v) { int p = 1; while (p < v) p <<= 1; return p; }
}

// FFT complessa radice-2, in place
public sealed class Fft
{
    readonly int n; readonly double[] cos, sin; readonly int[] rev;
    public Fft(int size)
    {
        n = size; cos = new double[n / 2]; sin = new double[n / 2]; rev = new int[n];
        for (int i = 0; i < n / 2; i++) { cos[i] = Math.Cos(2 * Math.PI * i / n); sin[i] = -Math.Sin(2 * Math.PI * i / n); }
        int bits = (int)Math.Log2(n);
        for (int i = 0; i < n; i++) { int r = 0; for (int b = 0; b < bits; b++) if ((i & (1 << b)) != 0) r |= 1 << (bits - 1 - b); rev[i] = r; }
    }
    public void Run(double[] re, double[] im, bool inverse)
    {
        for (int i = 0; i < n; i++) { int j = rev[i]; if (j > i) { (re[i], re[j]) = (re[j], re[i]); (im[i], im[j]) = (im[j], im[i]); } }
        for (int len = 2; len <= n; len <<= 1)
        {
            int half = len >> 1, step = n / len;
            for (int i = 0; i < n; i += len)
                for (int k = 0; k < half; k++)
                {
                    double wr = cos[k * step], wi = inverse ? -sin[k * step] : sin[k * step];
                    int a = i + k, b = a + half;
                    double tr = re[b] * wr - im[b] * wi, ti = re[b] * wi + im[b] * wr;
                    re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
                }
        }
        if (inverse) { double s = 1.0 / n; for (int i = 0; i < n; i++) { re[i] *= s; im[i] *= s; } }
    }
}

// Convoluzione FIR a partizioni uniformi (overlap-save): latenza = un blocco, costo basso anche con 8192 coefficienti
public sealed class PartConvolver
{
    readonly int B, N, P; readonly Fft fft;
    readonly double[][] hRe, hIm;          // spettri delle partizioni del filtro
    readonly double[][] xRe, xIm;          // spettri degli ultimi P blocchi di ingresso (buffer circolare)
    readonly double[] inBuf, accRe, accIm, tRe, tIm;
    int head;
    public PartConvolver(float[] h, int block)
    {
        B = block; N = 2 * B; fft = new Fft(N);
        P = Math.Max(1, (h.Length + B - 1) / B);
        hRe = new double[P][]; hIm = new double[P][]; xRe = new double[P][]; xIm = new double[P][];
        for (int p = 0; p < P; p++)
        {
            hRe[p] = new double[N]; hIm[p] = new double[N]; xRe[p] = new double[N]; xIm[p] = new double[N];
            for (int i = 0; i < B && p * B + i < h.Length; i++) hRe[p][i] = h[p * B + i];
            fft.Run(hRe[p], hIm[p], false);
        }
        inBuf = new double[N]; accRe = new double[N]; accIm = new double[N]; tRe = new double[N]; tIm = new double[N];
    }
    public void Process(double[] x, int n)
    {
        if (n != B) throw new InvalidOperationException("blocco FIR errato");
        Array.Copy(inBuf, B, inBuf, 0, B);
        Array.Copy(x, 0, inBuf, B, B);
        head = (head + P - 1) % P;
        var r = xRe[head]; var im = xIm[head];
        Array.Copy(inBuf, r, N); Array.Clear(im, 0, N);
        fft.Run(r, im, false);
        Array.Clear(accRe, 0, N); Array.Clear(accIm, 0, N);
        for (int p = 0; p < P; p++)
        {
            int s = (head + p) % P; var ar = xRe[s]; var ai = xIm[s]; var br = hRe[p]; var bi = hIm[p];
            for (int i = 0; i < N; i++) { accRe[i] += ar[i] * br[i] - ai[i] * bi[i]; accIm[i] += ar[i] * bi[i] + ai[i] * br[i]; }
        }
        Array.Copy(accRe, tRe, N); Array.Copy(accIm, tIm, N);
        fft.Run(tRe, tIm, true);
        Array.Copy(tRe, B, x, 0, B);
    }
}

// Compressore / limitatore semplice a picco (simile al DynamicsCompressor di Web Audio)
public sealed class Dynamics
{
    readonly double thr, knee, ratio, att, rel; double env = 0;
    public Dynamics(double thresholdDb, double kneeDb, double ratio, double attackS, double releaseS, double fs)
    {
        thr = thresholdDb; knee = kneeDb; this.ratio = ratio;
        att = Math.Exp(-1.0 / (Math.Max(1e-4, attackS) * fs)); rel = Math.Exp(-1.0 / (Math.Max(1e-3, releaseS) * fs));
    }
    double GainDb(double inDb)
    {
        double over = inDb - thr;
        if (knee > 0 && Math.Abs(over) <= knee / 2) return -(1 - 1 / ratio) * (over + knee / 2) * (over + knee / 2) / (2 * knee);
        if (over <= 0) return 0;
        return -(1 - 1 / ratio) * over;
    }
    public void Process(double[] x, int n)
    {
        for (int i = 0; i < n; i++)
        {
            double a = Math.Abs(x[i]);
            env = a > env ? att * env + (1 - att) * a : rel * env + (1 - rel) * a;
            if (env < 1e-9) continue;
            double gdb = GainDb(20 * Math.Log10(env));
            if (gdb < 0) x[i] *= Math.Pow(10, gdb / 20);
        }
    }
}

// Configurazione inviata dall'interfaccia
// Upmix stereo -> 5.1/7.1 adattivo, frequenza per frequenza (STFT, 1024 punti, metà sovrapposti, finestra seno: latenza 1024 campioni).
// Per ogni banda stima quanto L e R sono uguali e in fase (sorgente al centro: la voce) e quanto sono scorrelati (ambienza):
//  - la parte al centro si toglie da L e R e va al centrale  (stili 'full' e 'center')
//  - la parte scorrelata di L e di R va ai surround del suo lato, mai in controfase  (stili 'full' e 'amb')
// Sotto i 90 Hz tutto resta davanti (poi ci pensa la gestione dei bassi).
public sealed class Upmixer
{
    public const int N = 1024, H = N / 2;
    readonly Fft fft = new(N);
    readonly double[] win = new double[N], inL = new double[N], inR = new double[N];
    readonly double[][] acc = new double[8][], outQ = new double[8][];
    readonly double[] pll = new double[N / 2 + 1], prr = new double[N / 2 + 1], plrRe = new double[N / 2 + 1], plrIm = new double[N / 2 + 1], wc = new double[N / 2 + 1], ga = new double[N / 2 + 1];
    readonly double[] re = new double[N], im = new double[N];
    readonly double[][] sr = new double[8][], si = new double[8][];   // spettri delle 8 uscite (metà positiva)
    readonly bool cen, amb, n7; readonly int kLo; int pos;
    public readonly double[][] Out = new double[8][];
    public const double CenterGain = 1.41421356, SideAmb = 0.8, BackAmb = 0.55, Lambda = 0.7;
    public Upmixer(double fs, string style, bool n7, int block)
    {
        cen = style != "amb"; amb = style != "center"; this.n7 = n7;
        kLo = (int)Math.Ceiling(90.0 * N / fs);
        for (int i = 0; i < N; i++) win[i] = Math.Sin(Math.PI * (i + 0.5) / N);
        for (int k = 0; k < 8; k++) { acc[k] = new double[N]; outQ[k] = new double[H]; sr[k] = new double[N / 2 + 1]; si[k] = new double[N / 2 + 1]; Out[k] = new double[block]; }
    }
    public void Process(double[] l, double[] r, int n)
    {
        for (int i = 0; i < n; i++)
        {
            inL[H + pos] = l[i]; inR[H + pos] = r[i];
            for (int k = 0; k < 8; k++) Out[k][i] = outQ[k][pos];
            if (++pos == H) { Frame(); pos = 0; }
        }
    }
    void Frame()
    {
        for (int i = 0; i < N; i++) { re[i] = inL[i] * win[i]; im[i] = inR[i] * win[i]; }
        Array.Copy(inL, H, inL, 0, H); Array.Copy(inR, H, inR, 0, H);
        fft.Run(re, im, false);
        for (int k = 0; k < 8; k++) { Array.Clear(sr[k]); Array.Clear(si[k]); }
        for (int b = 0; b <= N / 2; b++)
        {
            int c = (N - b) & (N - 1);
            // due segnali reali in una FFT: L = (Z[b] + conj Z[N-b]) / 2, R = (Z[b] - conj Z[N-b]) / 2i
            double lr = (re[b] + re[c]) * 0.5, li = (im[b] - im[c]) * 0.5, rr = (im[b] + im[c]) * 0.5, ri = (re[c] - re[b]) * 0.5;
            double a = Lambda, q = 1 - a;
            pll[b] = a * pll[b] + q * (lr * lr + li * li); prr[b] = a * prr[b] + q * (rr * rr + ri * ri);
            plrRe[b] = a * plrRe[b] + q * (lr * rr + li * ri); plrIm[b] = a * plrIm[b] + q * (li * rr - lr * ri);
            double sum = pll[b] + prr[b] + 1e-20, cross = Math.Sqrt(plrRe[b] * plrRe[b] + plrIm[b] * plrIm[b]);
            double coh = Math.Min(1, cross / Math.Sqrt(pll[b] * prr[b] + 1e-30));       // 1 = stesso suono nei due lati
            double psi = Math.Max(0, 2 * plrRe[b] / sum);                                 // 1 = stesso suono, stesso livello, in fase (al centro)
            double w = 0, g = 0;
            if (b >= kLo)
            {
                if (cen) { w = psi * psi; w *= w; }                                       // solo le sorgenti davvero al centro
                if (amb) g = Math.Sqrt(Math.Max(0, 1 - coh)) * (2 * Math.Sqrt(pll[b] * prr[b]) / sum);   // ambienza: suono diverso ma presente in tutti e due i lati
            }
            wc[b] = 0.6 * wc[b] + 0.4 * w; ga[b] = 0.6 * ga[b] + 0.4 * g; w = wc[b]; g = ga[b];
            double cr = w * (lr + rr) * 0.5, ci = w * (li + ri) * 0.5;                    // la parte al centro
            double fl = lr - cr, fli = li - ci, fr = rr - cr, fri = ri - ci;              // davanti, senza la parte al centro
            sr[0][b] = fl; si[0][b] = fli; sr[1][b] = fr; si[1][b] = fri;
            sr[2][b] = cr * 2 * CenterGain * 0.5; si[2][b] = ci * 2 * CenterGain * 0.5;
            if (amb)
            {
                double s = g * SideAmb; sr[4][b] = fl * s; si[4][b] = fli * s; sr[5][b] = fr * s; si[5][b] = fri * s;
                if (n7) { double t = g * BackAmb; sr[6][b] = fl * t; si[6][b] = fli * t; sr[7][b] = fr * t; si[7][b] = fri * t; }
            }
        }
        // ritorno nel tempo: due uscite reali per ogni FFT inversa (A + iB)
        for (int p = 0; p < 8; p += 2)
        {
            int a = p, bq = p + 1;
            for (int b = 0; b <= N / 2; b++)
            {
                re[b] = sr[a][b] - si[bq][b]; im[b] = si[a][b] + sr[bq][b];
                if (b > 0 && b < N / 2) { int c = N - b; re[c] = sr[a][b] + si[bq][b]; im[c] = -si[a][b] + sr[bq][b]; }
            }
            fft.Run(re, im, true);
            var A = acc[a]; var Bq = acc[bq];
            for (int i = 0; i < N; i++) { A[i] += re[i] * win[i]; Bq[i] += im[i] * win[i]; }
        }
        for (int k = 0; k < 8; k++) { Array.Copy(acc[k], 0, outQ[k], 0, H); Array.Copy(acc[k], H, acc[k], 0, H); Array.Clear(acc[k], H, H); }
    }
    // autoverifica (RoomCurveEngine.exe --test-upmix): dove finiscono voce al centro, suono tutto a sinistra e ambienza
    public static bool SelfTest(Action<string> say)
    {
        const double fs = 48000; const int B = 480, len = 48000 * 3; bool ok = true;
        var rnd = new Random(7);
        double[] Band(int seed) { var r = new Random(seed); var x = new double[len]; double a = 0, b = 0; for (int i = 0; i < len; i++) { double w = r.NextDouble() * 2 - 1; a = 0.9 * a + w; b = 0.6 * b + a * 0.1; x[i] = a * 0.1 - b; } return x; }
        (double[] o, double corr45) Run(string style, double[] L, double[] R)
        {
            var u = new Upmixer(fs, style, false, B); var e = new double[8]; double c45 = 0, n4 = 0, n5 = 0;
            var bl = new double[B]; var br = new double[B];
            for (int s0 = 0; s0 + B <= len; s0 += B)
            {
                Array.Copy(L, s0, bl, 0, B); Array.Copy(R, s0, br, 0, B); u.Process(bl, br, B);
                if (s0 < 48000) continue;   // primo secondo: le stime si assestano
                for (int k = 0; k < 8; k++) for (int i = 0; i < B; i++) e[k] += u.Out[k][i] * u.Out[k][i];
                for (int i = 0; i < B; i++) { c45 += u.Out[4][i] * u.Out[5][i]; n4 += u.Out[4][i] * u.Out[4][i]; n5 += u.Out[5][i] * u.Out[5][i]; }
            }
            double ref0 = 0; for (int i = 48000; i < len; i++) ref0 += (L[i] * L[i] + R[i] * R[i]) / 2;
            var db = new double[8]; for (int k = 0; k < 8; k++) db[k] = 10 * Math.Log10(e[k] / ref0 + 1e-12);
            return (db, c45 / Math.Sqrt(n4 * n5 + 1e-30));
        }
        void Check(bool c, string m) { say((c ? "ok  " : "NO  ") + m); if (!c) ok = false; }
        string F(double[] d) => $"L {d[0]:0.0} R {d[1]:0.0} C {d[2]:0.0} SL {d[4]:0.0} SR {d[5]:0.0} dB";
        var v = Band(1); var z = new double[len]; var a1 = Band(2); var a2 = Band(3);
        var (c1, _) = Run("center", v, v); say("voce al centro, stile center: " + F(c1));
        Check(c1[2] > c1[0] + 15 && c1[2] > c1[1] + 15, "la voce esce dal centrale, almeno 15 dB sopra L e R");
        Check(c1[4] < -60 && c1[5] < -60, "stile center: niente ai surround");
        var (c2, _) = Run("full", v, z); say("suono tutto a sinistra, stile full: " + F(c2));
        Check(c2[0] > 2.0 && c2[2] < c2[0] - 15 && c2[1] < c2[0] - 15 && c2[4] < c2[0] - 25, "un suono tutto a sinistra resta a sinistra (non va al centrale né ai surround)");
        var (c3, k3) = Run("amb", a1, a2); say($"ambienza (L e R scorrelati), stile amb: {F(c3)}, correlazione SL/SR {k3:0.00}");
        Check(c3[4] > -6 && c3[5] > -6, "l'ambienza arriva ai surround");
        Check(k3 > -0.2, "i due surround non sono in controfase");
        Check(c3[2] < -60, "stile amb: niente al centrale");
        var (c4, _) = Run("amb", v, v); say("voce al centro, stile amb: " + F(c4));
        Check(c4[4] < c4[0] - 15, "la voce non finisce nei surround");
        return ok;
    }
}
public sealed class GraphConfig
{
    public int Layout { get; set; } = 6;                 // canali usati: 6 (5.1) o 8 (7.1)
    public bool Bypass { get; set; }
    public string Upmix { get; set; } = "auto";          // off | on | auto
    public double[][] MatPass { get; set; }              // [uscita][ingresso] 8x8
    public double[][] MatUp { get; set; }                // matrice quando l'upmix è attivo
    public double[][] UpPost { get; set; }               // filtro dei surround creati dall'upmix (biquad)
    public double UpPostDelayMs { get; set; } = 12;
    public double[] UpDelayMs { get; set; }               // ritardo di ogni surround creato dall'upmix (diverso a destra e a sinistra)
    public string UpStyle { get; set; } = "full";        // full | center | amb
    public bool UpAdaptive { get; set; }                  // estrazione adattiva (STFT) al posto della matrice fissa
    public bool BmOn { get; set; }
    public double[][] BmHp { get; set; }                 // passa-alto dei principali
    public double[][] BmLp { get; set; }                 // passa-basso verso il sub
    public double[][] BmLfe { get; set; }                // passa-basso del canale LFE
    public double BmSubGain { get; set; } = 1;
    public ChannelConfig[] Ch { get; set; }
    public bool Night { get; set; }
    public bool LimOn { get; set; } = true;
    public double LimCeilDb { get; set; } = -1;
    public double MasterDb { get; set; }
    public bool Mute { get; set; }
    public BassSupport[] Sup { get; set; }               // bassi attivi e sub in più: l'uscita del sub esce anche da queste casse
    public int BypassSub { get; set; }
    public double SubOwnDelayMs { get; set; }            // ritardo del sub principale dopo la presa per i sub in più / casse di supporto                   // durante la misura di un sub in più (8..12): LFE solo su quel sub
    public int[][] SubOut { get; set; }                  // [canale della scheda, canale interno 8..12]: dove escono i sub in più
    public ArtConfig Art { get; set; }                   // bassi per canale (null = gestione dei bassi di sempre)
}
// Bassi per canale (come Dirac ART): i bassi di ogni canale (già nel passa-basso dell'incrocio) escono da più casse, ognuna con il
// suo filtro, calcolato in RoomCurve sulle misure di tutti i punti. Si lavora a fs/Dec (1500 Hz a 48 kHz): si scende di frequenza
// con un passa-basso a fase lineare, si applicano i filtri, si risale con lo stesso passa-basso. Latenza fissa La-1 campioni più
// quella dentro ai filtri; il resto dell'audio è già ritardato della stessa quantità (in RoomCurve, nei ritardi dei canali).
// Stesso algoritmo di ArtProc in app/dsp.js (provato con le stesse prove).
public sealed class ArtConfig
{
    public int Dec { get; set; } = 32;
    public double[][][] Taps { get; set; }      // [canale d'ingresso 0..7][uscita 0..12] -> filtro a fs/Dec (null = niente)
    public double[][] Pre { get; set; }         // filtri sui bassi di ogni canale prima di distribuirli (es. i bassi del profilo)
}
public sealed class ArtProc
{
    readonly int dec, La, Q, T, nOut; readonly double[] aa;
    readonly int[] src; readonly double[][] xr, hd, ud; readonly double[][][] taps;
    public readonly bool[] Uses; public readonly double[][] Out;
    int w, ph, hw, uw;
    public static double[] Aa(int dec)
    {
        int L = 8 * dec + 1; double M = (L - 1) / 2.0, fc = 0.5 / dec, beta = 7, sum = 0; var h = new double[L];
        double I0(double x) { double s = 1, t = 1; for (int k = 1; k < 30; k++) { t *= (x / 2 / k) * (x / 2 / k); s += t; } return s; }
        for (int n = 0; n < L; n++) { double x = n - M, sinc = x == 0 ? 2 * fc : Math.Sin(2 * Math.PI * fc * x) / (Math.PI * x), r = x / M; h[n] = sinc * I0(beta * Math.Sqrt(Math.Max(0, 1 - r * r))) / I0(beta); sum += h[n]; }
        for (int n = 0; n < L; n++) h[n] /= sum; return h;
    }
    public ArtProc(ArtConfig c, int nOut, int block)
    {
        dec = Math.Max(2, c.Dec); aa = Aa(dec); La = aa.Length; Q = (La + dec - 1) / dec + 1; this.nOut = nOut;
        var list = new System.Collections.Generic.List<int>(); int tmax = 1; taps = new double[8][][]; Uses = new bool[nOut];
        for (int j = 0; j < 8 && c.Taps != null && j < c.Taps.Length; j++)
        {
            if (c.Taps[j] == null) continue; taps[j] = new double[nOut][]; bool any = false;
            for (int s = 0; s < nOut && s < c.Taps[j].Length; s++) { var t = c.Taps[j][s]; if (t == null || t.Length == 0) continue; taps[j][s] = t; any = true; Uses[s] = true; tmax = Math.Max(tmax, t.Length); }
            if (any) list.Add(j);
        }
        src = list.ToArray(); T = tmax; ph = dec - 1;
        xr = new double[8][]; hd = new double[8][]; foreach (var j in src) { xr[j] = new double[La]; hd[j] = new double[T]; }
        ud = new double[nOut][]; Out = new double[nOut][]; for (int s = 0; s < nOut; s++) { ud[s] = new double[Q]; Out[s] = new double[block]; }
    }
    public int Latency => La - 1;
    public void Process(double[][] inp, int n)
    {
        for (int i = 0; i < n; i++)
        {
            foreach (var j in src) xr[j][w] = inp[j] != null ? inp[j][i] : 0;
            if (++ph == dec)
            {
                ph = 0; hw = (hw + 1) % T; uw = (uw + 1) % Q;
                foreach (var j in src) { double d = 0; var x = xr[j]; for (int m = 0; m < La; m++) { int q = w - m; if (q < 0) q += La; d += aa[m] * x[q]; } hd[j][hw] = d; }
                for (int s = 0; s < nOut; s++)
                {
                    if (!Uses[s]) continue; double u = 0;
                    foreach (var j in src) { var t = taps[j][s]; if (t == null) continue; var h = hd[j]; int q = hw; for (int k = 0; k < t.Length; k++) { u += t[k] * h[q]; if (--q < 0) q = T - 1; } }
                    ud[s][uw] = u;
                }
            }
            for (int s = 0; s < nOut; s++)
            {
                if (!Uses[s]) { Out[s][i] = 0; continue; }
                double y = 0; int q = uw; var us = ud[s];
                for (int m = ph; m < La; m += dec) { y += aa[m] * us[q]; if (--q < 0) q = Q - 1; }
                Out[s][i] = y * dec;
            }
            if (++w == La) w = 0;
        }
    }
    // autoverifica: un seno a 40/120/250 Hz passa con lo stesso livello e La-1 campioni di ritardo
    public static bool SelfTest(Action<string> say)
    {
        bool ok = true; var cfg = new ArtConfig { Dec = 32, Taps = new double[8][][] };
        cfg.Taps[0] = new double[13][]; cfg.Taps[0][3] = new double[] { 1 }; cfg.Taps[0][8] = new double[] { 0, 0, 0, -0.5 };
        foreach (double f in new[] { 40.0, 120.0, 250.0 })
        {
            var a = new ArtProc(cfg, 13, 480); int N = 48000; var x = new double[N]; for (int i = 0; i < N; i++) x[i] = Math.Sin(2 * Math.PI * f * i / 48000);
            var y3 = new double[N]; var y8 = new double[N]; var inp = new double[8][]; var blk = new double[480];
            for (int s0 = 0; s0 < N; s0 += 480) { Array.Copy(x, s0, blk, 0, 480); inp[0] = blk; a.Process(inp, 480); Array.Copy(a.Out[3], 0, y3, s0, 480); Array.Copy(a.Out[8], 0, y8, s0, 480); }
            double e = 0, e0 = 0, c = 0; int L = a.Latency; for (int i = 24000; i < N; i++) { e += y3[i] * y3[i]; e0 += x[i] * x[i]; c += y3[i] * x[i - L]; }
            double db = 10 * Math.Log10(e / e0), corr = c / Math.Sqrt(e * e0);
            double e8 = 0; for (int i = 24000; i < N; i++) e8 += y8[i] * y8[i]; double db8 = 10 * Math.Log10(e8 / e0);
            bool good = Math.Abs(db) < 0.2 && corr > 0.999 && Math.Abs(db8 + 6.02) < 0.3;
            say($"{(good ? "ok  " : "NO  ")}bassi per canale, {f} Hz: livello {db:0.00} dB, allineamento {corr:0.0000}, secondo filtro {db8:0.00} dB (atteso -6,02)"); ok &= good;
        }
        return ok;
    }
}
public sealed class BassSupport
{
    public int Ch { get; set; }
    public double Gain { get; set; }                     // lineare, negativo = polarità invertita
    public double DelayMs { get; set; }
    public double[][] Hp { get; set; }                   // passa-alto per proteggere la cassa
    public string Fir { get; set; }                      // filtro MIMO dei bassi (Float32 in base64, opzionale): se c'è, livello/ritardo/polarità sono già dentro
}
public sealed class ChannelConfig
{
    public double Gain { get; set; } = 1;                // lineare, già con fase invertita e muto/solo
    public double DelayMs { get; set; }
    public double[][] Peq { get; set; }
    public string Fir { get; set; }                      // Float32 in base64 (opzionale)
    public double[][] BmHp { get; set; }                 // incrocio di questo canale: passa-alto (null = quello generale)
    public double[][] BmLp { get; set; }                 // incrocio di questo canale: passa-basso verso il sub (null = quello generale)
    public bool Large { get; set; }                      // diffusore "grande": nessun taglio, niente bassi al sub
}

// Il grafo completo; Process lavora su blocchi fissi di B campioni
public sealed class Graph
{
    public const int IN = 8, CH = 13;   // ingresso: 8 canali; uscita: 8 canali RoomCurve + 5 sub in più (S2..S6, canali 8..12)
    public readonly int B; readonly double fs;
    readonly GraphConfig cfg;
    readonly double[][] mp, mu;
    readonly double[][] work = new double[CH][], tmp = new double[CH][];
    readonly Chain[] upPost = new Chain[CH]; readonly DelayLine[] upDelay = new DelayLine[CH];
    readonly Chain[] bmHp = new Chain[CH], bmLp = new Chain[CH]; readonly bool[] large = new bool[CH]; readonly Chain bmLfe; readonly double[] bass;
    readonly Chain[] peq = new Chain[CH]; readonly DelayLine[] delay = new DelayLine[CH];
    readonly PartConvolver[] fir = new PartConvolver[CH];
    readonly Dynamics[] night = new Dynamics[CH], lim = new Dynamics[CH];
    readonly double[] gain = new double[CH];
    readonly double[] supG = new double[CH]; readonly DelayLine[] supD = new DelayLine[CH]; readonly Chain[] supHp = new Chain[CH]; readonly PartConvolver[] supFir = new PartConvolver[CH]; readonly double[] subOut; bool anySup; DelayLine subOwn;
    static readonly int[] Order = { 3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11, 12 };   // prima il sub: le casse di supporto ne usano l'uscita
    public bool UpActive;
    public double Master = 1;
    double curMaster = -1, upMix;          // volume e upmix cambiano con una rampa, mai di colpo
    readonly double[][] workU = new double[CH][];
    readonly Upmixer upx;
    readonly ArtProc art; readonly double[][] artIn = new double[8][]; readonly Chain[] artPre = new Chain[8];
    public void CopyStateFrom(Graph g) { curMaster = g.curMaster; upMix = g.upMix; }

    public Graph(GraphConfig c, double fs, int block)
    {
        cfg = c; this.fs = fs; B = block;
        for (int k = 0; k < CH; k++) { work[k] = new double[B]; tmp[k] = new double[B]; workU[k] = new double[B]; }
        mp = Fix(c.MatPass); mu = Fix(c.MatUp ?? c.MatPass);
        if (c.UpAdaptive && c.Layout >= 6) upx = new Upmixer(fs, c.UpStyle ?? "full", c.Layout == 8, B);
        for (int k = 0; k < CH; k++)
        {
            upPost[k] = Chain.From(c.UpPost);
            upDelay[k] = new DelayLine(); upDelay[k].SetDelay((int)Math.Round((c.UpDelayMs != null && k < c.UpDelayMs.Length ? c.UpDelayMs[k] : c.UpPostDelayMs) * fs / 1000));
            var ch = c.Ch != null && k < c.Ch.Length ? c.Ch[k] : new ChannelConfig();
            bmHp[k] = Chain.From(ch.BmHp ?? c.BmHp);
            bmLp[k] = Chain.From(ch.BmLp ?? c.BmLp);
            large[k] = ch.Large;
            peq[k] = Chain.From(ch.Peq);
            delay[k] = new DelayLine(); delay[k].SetDelay((int)Math.Round(ch.DelayMs * fs / 1000));
            gain[k] = ch.Gain;
            if (!string.IsNullOrEmpty(ch.Fir))
            {
                try
                {
                    var bytes = Convert.FromBase64String(ch.Fir); var h = new float[bytes.Length / 4];
                    Buffer.BlockCopy(bytes, 0, h, 0, h.Length * 4);
                    if (h.Length > 0) fir[k] = new PartConvolver(h, B);
                }
                catch { fir[k] = null; }
            }
            if (c.Night) night[k] = new Dynamics(-32, 12, 4, 0.01, 0.35, fs);
            if (c.LimOn) lim[k] = new Dynamics(c.LimCeilDb, 0, 20, 0.001, 0.1, fs);
        }
        bmLfe = Chain.From(c.BmLfe); bass = new double[B]; subOut = new double[B];
        if (c.Sup != null) foreach (var sp in c.Sup)
            if (sp != null && sp.Ch >= 0 && sp.Ch < CH && sp.Ch != 3 && sp.Gain != 0)
            { supG[sp.Ch] = sp.Gain; supD[sp.Ch] = new DelayLine(); supD[sp.Ch].SetDelay((int)Math.Round(sp.DelayMs * fs / 1000)); supHp[sp.Ch] = Chain.From(sp.Hp); anySup = true;
              if (!string.IsNullOrEmpty(sp.Fir))
              {
                  try { var bytes = Convert.FromBase64String(sp.Fir); var h = new float[bytes.Length / 4]; Buffer.BlockCopy(bytes, 0, h, 0, h.Length * 4); if (h.Length > 0) supFir[sp.Ch] = new PartConvolver(h, B); }
                  catch { supFir[sp.Ch] = null; }
              } }
        if (anySup && c.SubOwnDelayMs > 0) { subOwn = new DelayLine(); subOwn.SetDelay((int)Math.Round(c.SubOwnDelayMs * fs / 1000)); }
        if (c.Art != null && c.Art.Taps != null && c.BmOn) { art = new ArtProc(c.Art, CH, B); for (int j = 0; j < 8; j++) { artIn[j] = new double[B]; artPre[j] = Chain.From(c.Art.Pre); } }
        Master = (c.Mute ? 0 : Math.Pow(10, c.MasterDb / 20));
        UpActive = c.Upmix == "on"; upMix = UpActive ? 1 : 0;
    }
    static double[][] Fix(double[][] m)
    {
        var r = new double[CH][];
        for (int k = 0; k < CH; k++) { r[k] = new double[IN]; if (m == null) { if (k < IN) r[k][k] = 1; } else if (k < m.Length && m[k] != null) for (int i = 0; i < IN && i < m[k].Length; i++) r[k][i] = m[k][i]; }
        return r;
    }

    // in: [8][B] canali in ordine Cinema (L R C LFE Ls Rs Lr Rr) -> out: [8][B]
    public void Process(double[][] input, double[][] output)
    {
        int n = B, used = cfg.Layout >= 8 ? 8 : 6;
        if (cfg.Bypass)
        {
            for (int k = 0; k < CH; k++) for (int i = 0; i < n; i++) output[k][i] = k < used ? input[k][i] * Master : 0;
            if (used == 6) for (int i = 0; i < n; i++) { output[4][i] += input[6][i] * 0.7071 * Master; output[5][i] += input[7][i] * 0.7071 * Master; }
            // misura di un sub in più: il segnale del canale LFE va solo a quel sub
            if (cfg.BypassSub >= IN && cfg.BypassSub < CH) { Array.Copy(output[3], output[cfg.BypassSub], n); Array.Clear(output[3], 0, n); }
            return;
        }
        // 1) matrice (con passaggio graduale, ~40 ms, quando l'upmix si accende o si spegne)
        double upT = UpActive ? 1 : 0, u0 = upMix, step = 1.0 / 2048;
        bool blend = u0 != upT;
        if (upx != null && (blend || upT == 1)) upx.Process(input[0], input[1], n);
        for (int k = 0; k < CH; k++)
        {
            var w = work[k]; Array.Clear(w, 0, n);
            if (k >= used) continue;
            var m = (blend || upT == 0) ? mp : mu;
            if (upx != null && !blend && upT == 1) { if (k < 8) Array.Copy(upx.Out[k], w, n); }
            else for (int j = 0; j < IN; j++) { double g = m[k][j]; if (g == 0) continue; var x = input[j]; for (int i = 0; i < n; i++) w[i] += g * x[i]; }
            if (!blend && upT == 1 && k >= 4) { upDelay[k].Process(w, n); upPost[k].Process(w, n); }
            if (blend)
            {
                var wu = workU[k]; Array.Clear(wu, 0, n);
                if (upx != null) { if (k < 8) Array.Copy(upx.Out[k], wu, n); }
                else for (int j = 0; j < IN; j++) { double g = mu[k][j]; if (g == 0) continue; var x = input[j]; for (int i = 0; i < n; i++) wu[i] += g * x[i]; }
                if (k >= 4) { upDelay[k].Process(wu, n); upPost[k].Process(wu, n); }
                double u = u0;
                for (int i = 0; i < n; i++) { u = upT > u ? Math.Min(upT, u + step) : Math.Max(upT, u - step); w[i] = w[i] * (1 - u) + wu[i] * u; }
            }
        }
        if (blend) { double u = u0; for (int i = 0; i < n; i++) u = upT > u ? Math.Min(upT, u + step) : Math.Max(upT, u - step); upMix = u; }
        // 2) gestione dei bassi
        if (cfg.BmOn)
        {
            Array.Clear(bass, 0, n);
            for (int k = 0; k < used; k++)
            {
                if (k == 3 || large[k]) continue;
                var w = work[k]; var t = tmp[k];
                Array.Copy(w, t, n);
                bmLp[k].Process(t, n);                       // ogni canale ha il suo incrocio verso il sub
                if (art != null) { Array.Copy(t, artIn[k], n); artPre[k].Process(artIn[k], n); }
                else for (int i = 0; i < n; i++) bass[i] += t[i];
                bmHp[k].Process(w, n);
            }
            var lfe = work[3]; bmLfe.Process(lfe, n);
            if (art != null) { Array.Copy(lfe, artIn[3], n); artPre[3].Process(artIn[3], n); Array.Clear(lfe, 0, n); }
            if (art != null) art.Process(artIn, n);   // bassi per canale: ognuno ha già il suo percorso verso tutte le casse
            else for (int i = 0; i < n; i++) lfe[i] += bass[i] * cfg.BmSubGain;
        }
        // 3) catena di ogni canale
        double m0 = curMaster < 0 ? Master : curMaster, m1 = Master;
        foreach (int k in Order)
        {
            var w = work[k]; var o = output[k];
            if (k >= used && k < IN) { Array.Clear(o, 0, n); continue; }
            if (k >= IN && supG[k] == 0 && !(art != null && art.Uses[k])) { Array.Clear(o, 0, n); continue; }   // sub in più non usato
            double g = gain[k];
            if (m0 == m1) { double gm = g * m1; for (int i = 0; i < n; i++) w[i] *= gm; }
            else for (int i = 0; i < n; i++) w[i] *= g * (m0 + (m1 - m0) * (i + 1) / n);
            delay[k].Process(w, n);
            peq[k].Process(w, n);
            fir[k]?.Process(w, n);
            if (anySup)
            {
                if (k == 3) { Array.Copy(w, subOut, n); subOwn?.Process(w, n); }
                else if (supG[k] != 0) { var t = tmp[k]; Array.Copy(subOut, t, n); supHp[k].Process(t, n); supD[k].Process(t, n); supFir[k]?.Process(t, n); double sg = supG[k]; for (int i = 0; i < n; i++) w[i] += sg * t[i]; }
            }
            if (art != null && art.Uses[k] && g != 0)   // bassi per canale: filtri calcolati sulla cassa vera, si aggiunge solo il volume
            {
                var a = art.Out[k];
                if (m0 == m1) for (int i = 0; i < n; i++) w[i] += a[i] * m1;
                else for (int i = 0; i < n; i++) w[i] += a[i] * (m0 + (m1 - m0) * (i + 1) / n);
            }
            night[k]?.Process(w, n);
            lim[k]?.Process(w, n);
            Array.Copy(w, o, n);
        }
        curMaster = m1;
    }
}
