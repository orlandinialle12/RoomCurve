// Regolazioni d'ascolto di StanzaEQ (di Mauro Ottonello) portate nel motore di RoomCurve: dinamica dei bassi, spazialità,
// intelligibilità della voce e bilanciamento di fase. Agiscono sul programma, prima della gestione dei bassi e della correzione.
namespace RoomCurve;

public sealed class StanzaConfig
{
    public double Bass { get; set; }          // 0..1
    public double Width { get; set; } = 1;    // 0 = mono, 1 = originale, 2 = massimo
    public double Voice { get; set; }         // 0..1
    public string PhaseL { get; set; }        // FIR passa-tutto (Float32 in base64) per L e R: li calcola stanza.js
    public string PhaseR { get; set; }
    public double DelayL { get; set; }        // centratura e tempi in ms, solo con la correzione spenta: con la correzione accesa stanno già nei ritardi delle casse
    public double DelayR { get; set; }
    public int PhaseLatency { get; set; }     // ritardo dei due FIR, in campioni: gli altri canali aspettano lo stesso
}

struct StanzaBiquad
{
    double b0, b1, b2, a1, a2, s1, s2;
    void Set(double c0, double c1, double c2, double a0, double d1, double d2) { b0 = c0 / a0; b1 = c1 / a0; b2 = c2 / a0; a1 = d1 / a0; a2 = d2 / a0; }
    public void LowPass(double fs, double f)
    { double w = 2 * Math.PI * f / fs, c = Math.Cos(w), al = Math.Sin(w) / Math.Sqrt(2); Set((1 - c) / 2, 1 - c, (1 - c) / 2, 1 + al, -2 * c, 1 - al); }
    public void Shelf(double fs, double f, double gainDb, bool high)
    {
        double a = Math.Pow(10, gainDb / 40), w = 2 * Math.PI * f / fs, c = Math.Cos(w), beta = 2 * Math.Sqrt(a) * Math.Sin(w) / Math.Sqrt(2), k = high ? -1 : 1;
        Set(a * ((a + 1) - k * (a - 1) * c + beta), k * 2 * a * ((a - 1) - k * (a + 1) * c), a * ((a + 1) - k * (a - 1) * c - beta),
            (a + 1) + k * (a - 1) * c + beta, -k * 2 * ((a - 1) + k * (a + 1) * c), (a + 1) + k * (a - 1) * c - beta);
    }
    public void Peak(double fs, double f, double q, double gainDb)
    {
        double a = Math.Pow(10, gainDb / 40), w = 2 * Math.PI * f / fs, c = Math.Cos(w), al = Math.Sin(w) / (2 * q);
        Set(1 + al * a, -2 * c, 1 - al * a, 1 + al / a, -2 * c, 1 - al / a);
    }
    public double Run(double x) { double y = b0 * x + s1; s1 = b1 * x - a1 * y + s2; s2 = b2 * x - a2 * y; return y; }
}

public sealed class StanzaFx
{
    const int Step = 32;
    readonly double fs, bass, width, voice, fastA, fastR, slowA, slowR, smooth;
    StanzaBiquad detector, side, presenceM, mudM, presenceC, mudC;
    readonly StanzaBiquad[] shelf = new StanzaBiquad[8];
    double fast, slow, gain; int count;
    readonly PartConvolver phL, phR; readonly DelayLine[] wait; readonly DelayLine dl, dr;

    public StanzaFx(StanzaConfig c, double fs, int block)
    {
        this.fs = fs;
        bass = Math.Clamp(c.Bass, 0, 1); width = Math.Clamp(c.Width, 0, 2); voice = Math.Clamp(c.Voice, 0, 1);
        double K(double ms) => 1 - Math.Exp(-1000.0 / (ms * fs));
        fastA = K(4); fastR = K(90); slowA = K(150); slowR = K(600); smooth = 1 - Math.Exp(-1000.0 * Step / (8 * fs));
        detector.LowPass(fs, 140);
        for (int k = 0; k < shelf.Length; k++) shelf[k].Shelf(fs, 120, 0, false);
        side.Shelf(fs, 300, width > 1 ? 20 * Math.Log10(width) : 0, true);
        presenceM.Peak(fs, 2800, 0.8, 7 * voice); mudM.Peak(fs, 300, 0.9, -4 * voice); presenceC = presenceM; mudC = mudM;
        if (c.DelayL > 0) { dl = new DelayLine(); dl.SetDelay((int)Math.Round(c.DelayL * fs / 1000)); }
        if (c.DelayR > 0) { dr = new DelayLine(); dr.SetDelay((int)Math.Round(c.DelayR * fs / 1000)); }
        var l = Fir(c.PhaseL); var r = Fir(c.PhaseR);
        if (l != null && r != null && c.PhaseLatency > 0)
        {
            phL = new PartConvolver(l, block); phR = new PartConvolver(r, block);
            wait = new DelayLine[8];
            for (int k = 2; k < 8; k++) { wait[k] = new DelayLine(); wait[k].SetDelay(c.PhaseLatency); }
        }
    }

    static float[] Fir(string b64)
    {
        if (string.IsNullOrEmpty(b64)) return null;
        var b = Convert.FromBase64String(b64); var h = new float[b.Length / 4]; Buffer.BlockCopy(b, 0, h, 0, h.Length * 4);
        return h.Length > 0 ? h : null;
    }

    // autoverifica attraverso il grafo intero: ogni regolazione fa quello che dice e, a zero, non tocca niente
    public static bool SelfTest(Action<string> say)
    {
        const int fs = 48000, B = 256, N = fs * 2; bool ok = true;
        void T(bool c, string n) { say((c ? "ok  " : "NO  ") + "regolazioni StanzaEQ: " + n); ok &= c; }
        bool bypass = false;
        double[][] Run(StanzaConfig fx, Func<int, int, double> sig)
        {
            var cfg = new GraphConfig { Layout = 6, Upmix = "off", BmOn = false, Bypass = bypass, Fx = fx, Ch = new ChannelConfig[Graph.CH] };
            for (int k = 0; k < Graph.CH; k++) cfg.Ch[k] = new ChannelConfig();
            var g = new Graph(cfg, fs, B);
            var inp = Enumerable.Range(0, Graph.IN).Select(_ => new double[B]).ToArray(); var outp = Enumerable.Range(0, Graph.CH).Select(_ => new double[B]).ToArray();
            var all = Enumerable.Range(0, 3).Select(_ => new double[N]).ToArray();
            for (int o = 0; o + B <= N; o += B)
            {
                for (int k = 0; k < Graph.IN; k++) for (int i = 0; i < B; i++) inp[k][i] = sig(k, o + i);
                g.Process(inp, outp);
                for (int k = 0; k < 3; k++) Array.Copy(outp[k], 0, all[k], o, B);
            }
            return all;
        }
        double Amp(double[] x, double f, int a = fs, int len = fs / 2) { double s = 0, c = 0; for (int i = a; i < a + len; i++) { s += x[i] * Math.Sin(2 * Math.PI * f * i / fs); c += x[i] * Math.Cos(2 * Math.PI * f * i / fs); } return 2 * Math.Sqrt(s * s + c * c) / len; }
        double Db(double v) => 20 * Math.Log10(v + 1e-12);
        double Tone(double f, int i) => 0.1 * Math.Sin(2 * Math.PI * f * i / fs);
        Func<int, int, double> program = (k, i) => k < 3 ? Tone(1000, i) * (k == 1 ? 0.5 : 1) : 0;

        var flat = Run(new StanzaConfig(), program);
        T(Math.Abs(Db(Amp(flat[0], 1000)) - Db(0.1)) < 0.001 && Math.Abs(Db(Amp(flat[1], 1000)) - Db(0.05)) < 0.001, "a zero non cambia niente");
        foreach (var (f, want, tol) in new[] { (2000.0, 6.0, 0.3), (60.0, 0.0, 0.5) })
        {
            var x = Run(new StanzaConfig { Width = 2 }, (k, i) => k == 0 ? Tone(f, i) : k == 1 ? -Tone(f, i) : 0);
            double d = Db(Amp(x[0], f)) - Db(0.1); T(Math.Abs(d - want) < tol, $"spazialità 200 %: differenza L-R a {f} Hz {d:+0.0;-0.0} dB");
        }
        var v = Run(new StanzaConfig { Voice = 1 }, (k, i) => k < 3 ? Tone(2800, i) : 0);
        double dm = Db(Amp(v[0], 2800)) - Db(0.1), dc = Db(Amp(v[2], 2800)) - Db(0.1);
        T(dm > 6 && dm < 7.5 && Math.Abs(dm - dc) < 0.01, $"voce: +{dm:0.0} dB a 2,8 kHz su centro dello stereo e centrale");
        var vs = Run(new StanzaConfig { Voice = 1 }, (k, i) => k == 0 ? Tone(2800, i) : k == 1 ? -Tone(2800, i) : 0);
        T(Math.Abs(Db(Amp(vs[0], 2800)) - Db(0.1)) < 0.001, "voce: la differenza L-R resta com'era");
        // colpi di basso: l'attacco sale rispetto alla coda
        Func<int, int, double> kick = (k, i) => k < 2 ? Tone(60, i) * (i % (fs / 2) < fs / 10 ? 3 : 0.5) : 0;
        double Contrast(double[] x) => Db(Amp(x, 60, fs + fs / 40, fs / 20)) - Db(Amp(x, 60, fs + fs / 4, fs / 5));
        double c0 = Contrast(Run(new StanzaConfig(), kick)[0]), c1 = Contrast(Run(new StanzaConfig { Bass = 1 }, kick)[0]);
        T(c1 - c0 > 3, $"dinamica dei bassi: contrasto da {c0:0.0} a {c1:0.0} dB");
        // fase: i due filtri hanno un ritardo, il centrale aspetta lo stesso tempo
        var h = new float[2048]; h[1024] = 1; var b64 = Convert.ToBase64String(System.Runtime.InteropServices.MemoryMarshal.AsBytes(h.AsSpan()).ToArray());
        var p = Run(new StanzaConfig { PhaseL = b64, PhaseR = b64, PhaseLatency = 1024 }, (k, i) => k < 3 && i == fs ? 0.5 : 0);
        int At(double[] x) { int m = 0; for (int i = 1; i < N; i++) if (Math.Abs(x[i]) > Math.Abs(x[m])) m = i; return m; }
        T(At(p[0]) == fs + 1024 + B && At(p[1]) == At(p[0]) && At(p[2]) == At(p[0]), "fase: sinistra, destra e centrale restano allineati");
        // 29-12-2026 (Mauro Ottonello: «i cursori non lavorano»): l'effetto deve sentirsi, non essere pareggiato da un volume più basso; e vale anche senza correzione
        foreach (bool spenta in new[] { false, true })
        {
            string q = spenta ? "correzione spenta" : "correzione accesa"; bypass = spenta;
            var b0 = Run(null, (k, i) => k < 2 ? Tone(2800, i) : 0); var b1 = Run(new StanzaConfig { Voice = 1 }, (k, i) => k < 2 ? Tone(2800, i) : 0);
            T(Db(Amp(b1[0], 2800)) - Db(Amp(b0[0], 2800)) > 6, q + ": la voce sale davvero");
            var w0 = Run(new StanzaConfig { Width = 0 }, (k, i) => k == 0 ? Tone(1000, i) : k == 1 ? -Tone(1000, i) : 0); T(Amp(w0[0], 1000) < 1e-9, q + ": spazialità 0 % = tutto al centro");
            var k1 = Run(new StanzaConfig { Bass = 1 }, kick); T(Contrast(k1[0]) - Contrast(Run(null, kick)[0]) > 3, q + ": colpi di basso più decisi");
            // programma già al massimo: l'uscita non passa mai il fondo scala e il suono non si schiaccia, scende e resta fermo
            var f0 = Run(new StanzaConfig { Voice = 1, Width = 2, Bass = 1 }, (k, i) => k < 2 ? 0.98 * Math.Sin(2 * Math.PI * (k == 0 ? 2800 : 60) * i / fs) : 0);
            double pk = 0; for (int i = 0; i < N; i++) pk = Math.Max(pk, Math.Max(Math.Abs(f0[0][i]), Math.Abs(f0[1][i]))); T(pk <= 1.0 && pk > 0.7, $"{q}: suono al massimo, picco {Db(pk):0.0} dB, mai oltre 0");
        }
        bypass = false;
        var rit = Run(new StanzaConfig { DelayR = 1 }, (k, i) => k < 3 && i == fs ? 0.5 : 0); T(At(rit[1]) - At(rit[0]) == 48 && At(rit[2]) == At(rit[0]), "tempi: un canale aspetta 1 ms, gli altri no");
        return ok;
    }

    // x: canali in ordine Cinema (L R C LFE Ls Rs Lr Rr), modificati sul posto
    public void Process(double[][] x, int used, int n)
    {
        var l = x[0]; var r = x[1];
        if (bass > 0)
        {
            // un solo guadagno per tutti i canali, deciso dai bassi di L, R e LFE: la scena non si sposta
            for (int i = 0; i < n; i++)
            {
                double v = Math.Abs(detector.Run(0.5 * (l[i] + r[i]) + x[3][i]));
                fast += (v > fast ? fastA : fastR) * (v - fast);
                slow += (v > slow ? slowA : slowR) * (v - slow);
                if (++count >= Step)
                {
                    count = 0;
                    double diff = slow < 1e-4 ? 0 : 20 * Math.Log10(Math.Max(fast, 1e-6) / slow);
                    gain += smooth * (bass * Math.Clamp(diff * 1.5, -5, 9) - gain);
                    for (int k = 0; k < used; k++) shelf[k].Shelf(fs, 120, gain, false);
                }
                for (int k = 0; k < used; k++) x[k][i] = shelf[k].Run(x[k][i]);
            }
        }
        if (width != 1 || voice > 0)
            for (int i = 0; i < n; i++)
            {
                double m = 0.5 * (l[i] + r[i]), s = 0.5 * (l[i] - r[i]);
                if (width != 1) s = side.Run(s) * Math.Min(width, 1);
                if (voice > 0) m = mudM.Run(presenceM.Run(m));
                l[i] = m + s; r[i] = m - s;
            }
        if (voice > 0 && used > 2) { var c = x[2]; for (int i = 0; i < n; i++) c[i] = mudC.Run(presenceC.Run(c[i])); }
        if (phL != null)
        {
            phL.Process(l, n); phR.Process(r, n);
            for (int k = 2; k < used; k++) wait[k].Process(x[k], n);
        }
        dl?.Process(l, n); dr?.Process(r, n);
    }
}

// Protezione per gli effetti qui sopra. Come in StanzaEQ, prima si applica l'effetto intero e si abbassa solo se il suono sta davvero per superare il massimo.
// Non è un compressore: scende una volta, tutte le casse insieme, resta fermo 8 secondi e risale piano (mezzo dB al secondo), così la musica non si schiaccia
// e non «pompa». Guarda un blocco in anticipo (5 ms), quindi il primo picco non passa.
public sealed class Tetto
{
    readonly double[][] prima; readonly int B; readonly double fs; double g = 1, reqPrima = 1, fermo; bool appena = true;
    public double Guadagno => g;
    public Tetto(int ch, int block, double fs) { B = block; this.fs = fs; prima = Enumerable.Range(0, ch).Select(_ => new double[block]).ToArray(); }
    // cambiando una levetta si riparte da dove si era: se adesso serve meno, si risale in fretta
    public void Da(Tetto t) { if (t != null) { g = t.g; appena = true; } }
    public void Process(double[][] x, int n)
    {
        double pk = 0; for (int k = 0; k < prima.Length; k++) { var v = x[k]; for (int i = 0; i < n; i++) { double a = Math.Abs(v[i]); if (a > pk) pk = a; } }
        double req = pk > 0.999 ? 0.999 / pk : 1, dt = n / fs, su = g;
        if (req < g) { fermo = 8; appena = false; }
        else if (fermo > 0) fermo -= dt;
        else su = Math.Min(1, g * Math.Pow(10, (appena ? 12 : 0.5) * dt / 20));
        double g0 = Math.Min(g, reqPrima), g1 = Math.Min(Math.Min(su, req), reqPrima);
        for (int k = 0; k < prima.Length; k++)
        {
            var v = x[k]; var p = prima[k];
            for (int i = 0; i < n; i++) { double y = p[i] * (g0 + (g1 - g0) * (i + 1) / n); p[i] = v[i]; v[i] = y; }
        }
        g = g1; reqPrima = req;
    }
}
