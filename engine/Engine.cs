// RoomCurve - cattura (loopback WASAPI della scheda virtuale) -> DSP -> uscita sulla scheda vera:
//   WASAPI esclusivo (predefinito: niente mixer di Windows, il suono arriva alla scheda così com'è), ASIO, oppure WASAPI condiviso.
// L'orologio di uscita comanda; un piccolo ricampionatore adattivo compensa la differenza tra i due orologi.
using NAudio.CoreAudioApi;
using NAudio.Wave;

namespace RoomCurve;

// Regolatore dei due orologi (scheda virtuale e scheda vera): tiene la riserva di audio a metà cambiando di pochissimo la velocità di lettura.
// Durante una MISURA la velocità resta fissa: le casse suonano una dopo l'altra, e una velocità che cambia sposta gli arrivi (600-700 ppm nei
// primi 20 secondi = circa 3 ms falsi tra sinistra e destra, visti nelle misure di Mauro Ottonello) e spalma la risposta all'impulso.
// 25-12-2026 (Mauro Ottonello: «in bypass la distorsione multitono è molto alta»). Prima la velocità inseguiva di continuo la riserva, che sale e
// scende a ogni pacchetto della cattura: la velocità tremava sempre, anche con la correzione spenta e con orologi uguali, e ogni nota si sporcava
// (multitono -23/-30 dB, fino a 1500 ppm nel primo minuto). Ora la velocità resta FERMA per minuti: si misura quanto la riserva scivola davvero e
// si corregge una volta sola, con un passo piccolo e lento. Con la correzione spenta e la stessa frequenza la velocità è esattamente 1 e i
// campioni si copiano uguali (vedi Pull).
public sealed class ClockReg
{
    const double Warm = 2, Tau = 4, Glide = 150e-6, Slew = 1e-6;
    // r*: retta che passa per la riserva da quando la velocità è ferma
    double drift, avg, sum, t, wait = 30, rn, rx, ry, rxx, rxy, rt; long blocks; bool hold, back, up;
    int low = int.MaxValue; double lowT, center, dip = 1500, goal;   // dip: quanto scende la riserva sotto la sua media tra un pacchetto e l'altro
    public double Adj { get; private set; }
    public double Drift => drift;   // differenza vera tra i due orologi, misurata
    public double Avg => avg;
    public bool Ready => t > Warm;
    public void Reset(bool all) { avg = sum = t = 0; Line(); wait = 30; blocks = 0; back = false; low = int.MaxValue; lowT = 0; center = 0; if (all) { Adj = 0; drift = 0; hold = false; } else Adj = drift; }
    // true se si entra o si esce dalla misura
    public bool SetHold(bool h) { if (h == hold) return false; hold = h; Reset(false); return true; }
    // la riserva è stata spostata nel silenzio (Pull): i conti ripartono da lì
    public void Shift(double d) { avg += d; Line(); back = false; low = int.MaxValue; }
    double Slope(double outRate) => (rn * rxy - rx * ry) / (rn * rxx - rx * rx) / outRate;
    void Line() { rn = rx = ry = rxx = rxy = 0; rt = t; }
    public double Next(int avail, int target, double outRate, int block, bool exact = false)
    {
        // riserva quasi finita o tripla (orologi lontanissimi o computer bloccato): il regolatore riprende. La calibrazione se ne accorge
        // dal riferimento di tempo e chiede di rimisurare
        if (hold && avail > target * 0.25 && avail < target * 3) return Adj = 0;
        double dt = block / outRate; t += dt; blocks++;
        if (t <= Warm) { sum += avail; avg = sum / blocks; Line(); return Adj = exact ? 0 : drift; }   // due secondi per sapere dov'è la riserva
        avg += dt / Tau * (avail - avg);
        // i pacchetti della cattura arrivano a strappi: se nei momenti peggiori resta troppo poco, il livello giusto della riserva è un po' più alto
        int margin = block + SincResampler.H + 32;
        if (center < target) center = target;
        if (avail < low) low = avail;
        if (avg - low > dip) dip = avg - low;
        if ((lowT += dt) > 10) { dip = Math.Max(avg - low, dip * 0.98); lowT = 0; low = avail; }
        double safe = dip + margin + 300;   // sotto questa media, nei momenti peggiori resterebbe troppo poco
        center = Math.Clamp(safe * 1.1, target, target * 1.8);
        // quanto è scivolata da quando la velocità è ferma: è la differenza vera tra i due orologi, sempre più precisa (30 s, 1 min, 2, 4...)
        bool still = !back && Math.Abs(Adj - (exact ? 0 : drift)) < 1e-9; if (!still) Line();
        else { double x = t - rt; rn++; rx += x; ry += avail; rxx += x * x; rxy += x * avail; if (x >= wait)
            {
                // la cattura arriva a pacchetti da 10 ms: uno scivolamento più piccolo di un pacchetto non dice ancora niente, si aspetta il doppio
                double k = Slope(outRate);
                if (Math.Abs(k) > 0.016 / x || x >= 480) { drift = Math.Clamp((exact ? 0 : drift) + k, -0.003, 0.003); Line(); wait = 60; } else wait = Math.Min(wait * 2, 480);
            }
        }
        // si torna verso il centro solo se la riserva è troppo lontana, a velocità costante
        // correzione accesa: attorno al centro. Spenta: si lascia scivolare da un capo all'altro della riserva, così si copia il più a lungo possibile
        double hi = Math.Max(center * 1.25, target * (exact ? 2.0 : 1.45)), lo = Math.Min(safe, center * 0.95);
        if (!back && (avg > hi || avg < lo))
        {
            // è arrivata al limite scivolando piano: quello scivolamento è la differenza tra gli orologi, si tiene anche se non è ancora ora di controllare
            if (still && t - rt > 30) { drift = Math.Clamp((exact ? 0 : drift) + Slope(outRate), -0.003, 0.003); Line(); }
            back = true; goal = !exact ? center : avg > hi ? Math.Min(center, lo * 1.1) : hi * 0.95; up = avg < goal; }
        else if (back && (up ? avg >= goal : avg <= goal)) back = false;
        double go = back ? drift + (up ? -1 : 1) * Glide * (exact ? 2 : 1) : exact ? 0 : drift;
        // quasi vuota o strapiena: prima di tutto non interrompere il suono
        if (avail < margin || avail > target * 3.5) { go = drift + (avail > target ? 1500e-6 : -1500e-6); return Adj = go; }
        return Adj = Math.Abs(go - Adj) <= Slew ? go : Adj + Math.Sign(go - Adj) * Slew;
    }
    // autoverifica (RoomCurveEngine.exe --test-upmix): quanto si sposta il tempo tra uno sweep e quello dopo 4,6 s, all'inizio di una misura
    public static bool SelfTest(Action<string> say)
    {
        bool ok = true; void Check(bool c, string m) { say((c ? "ok  " : "NO  ") + m); if (!c) ok = false; }
        (double ms, double spread, int holes, double tail) Run(bool hold, double ppm, double secs)
        {
            var g = new ClockReg(); g.SetHold(hold); const int B = 512, T = 2880, H = SincResampler.H; double fsI = 48000 * (1 + ppm * 1e-6), rp = H - 1, slip = 0, s1 = 0, s2 = 0, lo = 9, hi = -9; bool primed = false; int holes = 0; double adj = 0;
            for (long n = 0; n * B < secs * 48000; n++)
            {
                double t = n * B / 48000.0; int got = (int)(t * fsI / 480) * 480, avail = got - (int)rp;   // pacchetti da 10 ms
                if (!primed) { if (avail < T) continue; primed = true; }
                adj = g.Next(avail, T, 48000, B); if (avail < B + H) holes++;
                rp += (1 + adj) * B; slip += adj * B / 48.0;
                if (t < 1.5) s1 = slip; if (t < 6.1) s2 = slip; if (t > 1.5 && t < 40) { lo = Math.Min(lo, adj); hi = Math.Max(hi, adj); }
            }
            return (s2 - s1, (hi - lo) * 1e6, holes, adj * 1e6);
        }
        foreach (double ppm in new[] { 0.0, 30, -30 }) { var free = Run(false, ppm, 60); Check(free.holes == 0 && free.spread < 60, $"ascolto con orologi diversi di {ppm} ppm: la velocità resta ferma, si sposta al massimo di {free.spread:0} ppm (prima 1500-2600)"); }
        foreach (double ppm in new[] { 0.0, 100, -100, 300, -300 })
        { var m = Run(true, ppm, 90); Check(Math.Abs(m.ms) < 1e-9 && m.spread == 0 && m.holes == 0, $"misura con orologi diversi di {ppm} ppm: velocità fissa per 90 s, nessun buco"); }
        var far = Run(true, -600, 45); Check(far.holes == 0, "misura con orologi molto lontani (-600 ppm, più di qualsiasi scheda): nessun buco per 45 s");
        var after = Run(false, 100, 900); Check(after.holes == 0 && Math.Abs(after.tail - 100) < 60, $"ascolto: si aggancia alla differenza vera ({after.tail:0} ppm su 100)");
        return ok;
    }
}

public sealed class Engine : IDisposable
{
    public const int Block = 256;
    readonly Action<object> emit;
    MMDevice inDev, outDev;
    Cattura cap;
    WasapiOut wout;
    AsioOut asio;
    OutProvider prov;
    string modeUsed = "shared", fmtUsed = ""; double outLatMs = 20;
    // uscita codificata AC3 / E-AC-3 (sperimentale, Bitstream.cs): null = percorso normale PCM
    string bitsCodec; Bitstream bits; BitstreamProvider bprov;
    readonly object lk = new(), stopLk = new();
    public GraphConfig Config;
    Graph graph; LipDelay lip;
    // ritardo audio generale: si crea solo se serve e resta lo stesso quando cambia il grafo
    void SetLip(double ms) { ms = double.IsFinite(ms) ? Math.Clamp(ms, 0, LipDelay.MaxMs) : 0; double fs = outRate > 0 ? outRate : 48000; if (ms > 0) lip ??= new LipDelay(8, fs); lip?.Set((int)Math.Round(ms * fs / 1000)); }
    // FIFO di ingresso (8 canali, ordine Cinema)
    double[][] fifo = new double[8][]; int fifoLen, fifoCap = 1 << 16; double readPos;
    int[] inMap = new int[0];                 // canale del dispositivo -> canale Cinema (o -1)
    int[] outMap = new int[0], outBase = new int[0];   // canale del dispositivo di uscita <- canale Cinema (o -1); outBase = solo dalla maschera di Windows
    // i sub in più escono sui canali della scheda scelti nel programma (anche oltre l'ottavo)
    int[] EffMap(GraphConfig c) => ApplySubOut(outBase, c?.SubOut);
    internal static int[] ApplySubOut(int[] b, int[][] subOut)
    {
        var m = (int[])b.Clone();
        if (subOut != null) foreach (var p in subOut) if (p != null && p.Length == 2 && p[0] >= 0 && p[0] < m.Length && p[1] >= Graph.IN && p[1] < Graph.CH) m[p[0]] = p[1];
        return m;
    }
    // ASIO: ordine esplicito delle uscite del driver, indipendente dall'endpoint di Windows (che può essere stereo).
    // È lo stesso ordine WAV/Windows del 7.1 usato in WASAPI, in CamillaDSP («wav») e nel selettore dei sub:
    // 1 L, 2 R, 3 C, 4 LFE, 5-6 posteriori, 7-8 laterali (surround del 5.1); dalla 9 in poi libere per i sub in più.
    internal static int[] AsioOrder(int ch)
    {
        var m = Enumerable.Repeat(-1, Math.Max(0, ch)).ToArray();
        int[] o = ch >= 8 ? new[] { 0, 1, 2, 3, 6, 7, 4, 5 } : ch >= 6 ? new[] { 0, 1, 2, 3, 4, 5 } : ch >= 4 ? new[] { 0, 1, 4, 5 } : ch == 3 ? new[] { 0, 1, 3 } : new[] { 0, 1 };
        for (int i = 0; i < o.Length && i < m.Length; i++) m[i] = o[i];
        return m;
    }
    // mappa ASIO scelta dall'utente: per ogni canale RoomCurve (0-7) l'uscita fisica del driver (0-based, -1 = non collegato).
    // Senza scelta (null) vale l'ordine A. Conflitti e uscite fuori dal driver: la prima cassa vince, le altre restano scollegate.
    internal static int[] AsioMap(int ch, int[] user)
    {
        if (user == null || user.Length == 0) return AsioOrder(ch);
        var m = Enumerable.Repeat(-1, Math.Max(0, ch)).ToArray();
        for (int k = 0; k < Math.Min(8, user.Length); k++)
        {
            int o = user[k];
            if (o >= 0 && o < m.Length && m[o] < 0) m[o] = k;
        }
        return m;
    }
    internal static bool OutMapSelfTest(Action<string> log)
    {
        bool ok = true; void T(bool c, string n) { log((c ? "OK  " : "NO  ") + "mappa uscite: " + n); ok &= c; }
        bool Eq(int[] a, params int[] b) => a.Length == b.Length && a.Zip(b, (x, y) => x == y).All(z => z);
        T(!HasDriver(new[] { "A" }, "B") && !HasDriver(new[] { "A" }, "") &&
            HasDriver(new[] { "A", "B" }, "B"), "ASIO direct: solo il driver scelto");
        T(Eq(AsioOrder(8), 0, 1, 2, 3, 6, 7, 4, 5), "ASIO 8 canali = ordine WAV 7.1 anche con endpoint Windows stereo");
        var probe = new Engine(_ => { }) { outCh = 8, outMap = new[] { 0, 1, 2, 3, 4, 5, 8, -1 },
            Config = new GraphConfig { Measuring = true }, cur = new double[Block * Graph.CH], curPos = 0 };
        probe.cur[Graph.CH + 8] = -0.125;
        probe.cur[2 * Graph.CH] = 1.25;
        probe.Render(new float[24], 3, 8);
        T(probe.portPeaks[6] == 0.125f && probe.portPeaks[3] == 0 && probe.portPeaks[0] == 1 &&
            probe.portPeaks[7] == 0, "PCM peak after mapping and clamp");
        probe.Meters();
        T(probe.portPeaks.All(v => v == 0), "PCM peak reset");
        T(Eq(AsioOrder(10), 0, 1, 2, 3, 6, 7, 4, 5, -1, -1), "ASIO 10 canali: uscite 9-10 libere");
        T(Eq(AsioOrder(6), 0, 1, 2, 3, 4, 5) && Eq(AsioOrder(2), 0, 1) && Eq(AsioOrder(4), 0, 1, 4, 5), "ASIO 6/4/2 canali");
        var m = ApplySubOut(AsioOrder(8), new[] { new[] { 4, 8 } });
        T(Eq(m, 0, 1, 2, 3, 8, 7, 4, 5), "5.1 + Sub 2 sull'uscita 5 (indice interno 8)");
        T(Eq(ApplySubOut(AsioOrder(8), new[] { new[] { 9, 8 }, new[] { 2, 3 }, new[] { 1, 99 } }), 0, 1, 2, 3, 6, 7, 4, 5), "sub fuori dal driver o non validi: ignorati");
        T(Eq(ApplySubOut(AsioOrder(10), new[] { new[] { 8, 8 }, new[] { 9, 9 } }), 0, 1, 2, 3, 6, 7, 4, 5, 8, 9), "Sub 2 e 3 sulle uscite 9 e 10");
        T(Eq(AsioMap(8, null), 0, 1, 2, 3, 6, 7, 4, 5), "mappa ASIO senza scelta = ordine A");
        var meter = new Engine(_ => { });
        meter.outPeak[8] = 0.25;
        meter.outPeak[Graph.CH - 1] = double.PositiveInfinity;
        meter.inPeak[0] = double.NaN;
        var sample = System.Text.Json.JsonSerializer.SerializeToElement(meter.Meters());
        T(sample.GetProperty("outp").GetArrayLength() == 8 &&
          sample.GetProperty("inp")[0].GetDouble() == 0 &&
          sample.GetProperty("flowPeaks")[Graph.CH - 1].GetDouble() == 0 && meter.outPeak[Graph.CH - 1] == 0 &&
          sample.GetProperty("flowPeaks")[8].GetDouble() == 0.25 && meter.outPeak[8] == 0,
          "Signal Flow: peak e reset del sub aggiuntivo, otto canali originali");
        // XMOS con 3 coppie collegate: surround 5.1 (canali 4,5) sulle uscite 5-6 (indici 4,5), posteriori scollegati
        T(Eq(AsioMap(8, new[] { 0, 1, 2, 3, 4, 5, -1, -1 }), 0, 1, 2, 3, 4, 5, -1, -1), "mappa ASIO personalizzata: surround sulle uscite 5-6");
        T(Eq(AsioMap(6, new[] { 0, 1, 2, 3, 4, 4, 9, 0 }), 0, 1, 2, 3, 4, -1), "mappa ASIO: conflitti e uscite fuori dal driver ignorati");
        return ok;
    }
    int inCh, outCh; double inRate, outRate;
    public bool Running { get; private set; }
    public Action<Action> Post = a => Task.Run(a);   // dove eseguire Stop quando la scheda si ferma (il programma usa il suo thread STA)
    // misure
    readonly double[] inPeak = new double[8], outPeak = new double[Graph.CH];
    readonly ClockReg reg = new ClockReg(); bool primed;
    SincResampler rs = new SincResampler(1.0);   // ricampionatore di qualità (vedi Dsp.cs)
    int target = 2048;
    // in misura la velocità resta ferma e la riserva non si può rimettere a posto mentre suona: si parte con il doppio. Il ritardo in più è uguale per tutte le casse
    int Riserva => Config != null && Config.Measuring ? target * 2 : target;
    readonly Conta conta = new();
    double stereoMs = 0, fillMs = 0;
    long underruns;
    // passaggi senza scatti: dissolvenza quando la sorgente si ferma o riparte, e tra un grafo e il nuovo
    const int Fade = 192;                     // ~4 ms
    int fadeIn;
    Graph oldGraph; int xPos; const int XBlocks = 16;   // ~85 ms di dissolvenza incrociata quando cambia la configurazione
    readonly double[][] blkOld = Enumerable.Range(0, Graph.CH).Select(_ => new double[Block]).ToArray();

    public Engine(Action<object> emit)
    {
        this.emit = emit;
        for (int k = 0; k < 8; k++) fifo[k] = new double[fifoCap];
    }

    public static object ListDevices()
    {
        var en = new MMDeviceEnumerator();
        var list = new List<object>();
        string defId = "";
        try { defId = en.GetDefaultAudioEndpoint(DataFlow.Render, Role.Multimedia).ID; } catch { }
        foreach (var d in en.EnumerateAudioEndPoints(DataFlow.Render, DeviceState.Active))
        {
            int ch = 0, rate = 0;
            try { var f = d.AudioClient.MixFormat; ch = f.Channels; rate = f.SampleRate; } catch { }
            list.Add(new { id = d.ID, name = d.FriendlyName, ch, rate, isDefault = d.ID == defId });
        }
        string[] asioNames = new string[0];
        try { asioNames = AsioOut.GetDriverNames(); } catch { }
        return new { ev = "devices", render = list, asio = asioNames };
    }

    // Posizioni dei canali (maschera WAVEFORMATEXTENSIBLE) -> ordine Cinema L R C LFE Ls Rs Lr Rr
    static int[] MapByMask(WaveFormat f)
    {
        int ch = f.Channels; var map = new int[ch];
        int mask = 0;
        if (f is WaveFormatExtensible) { try { mask = (int)typeof(WaveFormatExtensible).GetField("dwChannelMask", System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Instance)?.GetValue(f); } catch { mask = 0; } }
        if (mask == 0) { for (int i = 0; i < ch; i++) map[i] = i < 8 ? i : -1; if (ch == 2) { map[0] = 0; map[1] = 1; } return map; }
        bool hasSide = (mask & 0x600) != 0;
        int idx = 0;
        for (int bit = 0; bit < 32 && idx < ch; bit++)
        {
            if ((mask & (1 << bit)) == 0) continue;
            int c = bit switch
            {
                0 => 0, 1 => 1, 2 => 2, 3 => 3,
                4 => hasSide ? 6 : 4,      // posteriore sinistro
                5 => hasSide ? 7 : 5,      // posteriore destro
                9 => 4, 10 => 5,           // laterali
                _ => -1
            };
            map[idx++] = c;
        }
        for (; idx < ch; idx++) map[idx] = -1;
        return map;
    }

    public string CurrentInId => inDev?.ID;
    public string CurrentOutId => outDev?.ID;
    // stessa scheda anche se Windows le ha dato un nuovo ID dopo il ricollegamento:
    // prima per ID attivo, altrimenti per nome esatto solo se è unico (mai scegliere a caso)
    static MMDevice Resolve(MMDeviceEnumerator en, string id, string name)
    {
        var active = en.EnumerateAudioEndPoints(DataFlow.Render, DeviceState.Active).ToList();
        var byId = active.FirstOrDefault(d => d.ID == id);
        if (byId != null) return byId;
        if (!string.IsNullOrWhiteSpace(name))
        {
            var byName = active.Where(d => string.Equals(d.FriendlyName?.Trim(), name.Trim(), StringComparison.OrdinalIgnoreCase)).ToList();
            if (byName.Count == 1) return byName[0];
        }
        throw new Exception("Scheda audio non collegata" + (string.IsNullOrWhiteSpace(name) ? "" : ": " + name) + " (dispositivo cambiato)");
    }
    // la scheda scelta è ancora presente e attiva? (il driver ASIO a volte non segnala lo scollegamento:
    // il motore resterebbe «attivo» ma muto, e la ripresa automatica non partirebbe mai)
    public static bool DevicesPresent(string inId, string outId, string inName, string outName, string mode, string asioName)
    {
        try
        {
            var en = new MMDeviceEnumerator();
            Resolve(en, inId, inName);
            if (mode == "asio-direct") return HasDriver(AsioOut.GetDriverNames(), asioName);
            Resolve(en, outId, outName);
            if (mode == "asio" && !string.IsNullOrEmpty(asioName) && Array.IndexOf(AsioOut.GetDriverNames(), asioName) < 0) return false;
            return true;
        }
        catch { return false; }
    }

    static bool HasDriver(string[] names, string name) =>
        !string.IsNullOrWhiteSpace(name) && Array.IndexOf(names, name) >= 0;

    public void Start(string inId, string outId, string mode = "exclusive", string asioName = null, int[] asioMap = null, string inName = null, string outName = null, bool strictAsio = false, string bitstream = null)
    {
        Stop();
        var en = new MMDeviceEnumerator();
        bool direct = mode == "asio-direct";
        if (direct)
        {
            if (!string.IsNullOrEmpty(bitstream)) throw new Exception("ASIO direct: solo PCM");
            mode = "asio";
            strictAsio = true;
        }
        inDev = Resolve(en, inId, inName);
        outDev = direct ? null : Resolve(en, outId, outName);
        if (inDev.ID == outDev?.ID) throw new Exception("La sorgente e l'uscita non possono essere la stessa scheda (l'audio entrerebbe in loop)");
        // Follow the loopback source rate. OpenAsio sets the physical map before playback.
        var outFmt = (direct ? inDev : outDev).AudioClient.MixFormat;
        outCh = outFmt.Channels; outRate = outFmt.SampleRate;
        outBase = MapByMask(outFmt); outMap = EffMap(Config);   // 7.1: Windows mette prima i posteriori e poi i laterali (anche con ASIO si usa lo stesso ordine dei canali)
        bitsCodec = bitstream == "ac3" || bitstream == "eac3" ? bitstream : null;
        if (bitsCodec != null) { outCh = 6; outRate = 48000; outBase = new[] { 0, 1, 2, 3, 4, 5 }; outMap = outBase; }   // codificato: sempre 5.1 a 48 kHz (L R C LFE Ls Rs)
        cap = new Cattura(inDev);
        var inFmt = cap.WaveFormat;
        if (inFmt.Encoding != WaveFormatEncoding.IeeeFloat && !(inFmt is WaveFormatExtensible && inFmt.BitsPerSample == 32))
            throw new Exception("Formato della scheda virtuale non supportato: " + inFmt);
        inCh = inFmt.Channels; inRate = inFmt.SampleRate; inMap = MapByMask(inFmt);
        lock (lk)
        {
            Array.Clear(inPeak); Array.Clear(outPeak);
            fifoLen = 0; readPos = 0; primed = false; reg.Reset(true); rs = new SincResampler(inRate / outRate);
            target = Math.Max(2048, (int)(inRate * 0.060));     // 60 ms di margine contro i ritardi della cattura
            graph = Config != null ? new Graph(Config, outRate, Block) : null; oldGraph = null; fadeIn = 0; lip = null; SetLip(Config?.LipMs ?? 0);
        }
        cap.DataAvailable += OnData;
        cap.RecordingStopped += (s, e) => { if (Running) { emit(new { ev = "error", msg = "Cattura fermata: " + (e.Exception?.Message ?? "dispositivo cambiato") }); Post(Stop); } };
        string warn = null;
        if (bitsCodec != null)
        {
            try { warn = OpenBitstream(); mode = bitsCodec; }
            catch { CloseOut(); try { cap?.Dispose(); } catch { } cap = null; throw; }
        }
        else if (mode == "asio")
        {
            try { OpenAsio(asioName, asioMap, direct); }
            catch (Exception ex)
            {
                // nella ripresa automatica niente ripiego WASAPI: partirebbe sulla strada sbagliata
                // e non tornerebbe più in ASIO quando la scheda ricompare; meglio riprovare tra 3 s
                if (strictAsio) { CloseOut(); try { cap?.Dispose(); } catch { } cap = null; throw; }
                CloseOut(); warn = "ASIO non disponibile (" + ex.Message + "): uso WASAPI esclusivo"; mode = "exclusive";
                outCh = outFmt.Channels; outBase = MapByMask(outFmt); outMap = EffMap(Config);   // di nuovo la mappa dell'endpoint di Windows
            }
        }
        if (bitsCodec == null && mode == "exclusive")
        {
            try { OpenExclusive(outFmt); }
            catch (Exception ex) { CloseOut(); warn = "La scheda non accetta il modo esclusivo (" + ex.Message + "): uso il modo condiviso di Windows"; mode = "shared"; }
        }
        if (bitsCodec == null && mode == "shared") OpenWasapi(outFmt, AudioClientShareMode.Shared, outFmt);
        modeUsed = mode;
        cap.StartRecording();
        if (asio != null) asio.Play(); else wout.Play();
        Running = true;
        if (warn != null) emit(new { ev = "error", msg = warn });
        emit(new
        {
            ev = "status", running = true,
            input = new { id = inDev.ID, name = inDev.FriendlyName, ch = inCh, rate = inRate },
            directAsio = direct, output = new { id = outDev?.ID, name = modeUsed == "asio" ? "ASIO: " + asioName : outDev.FriendlyName, ch = outCh, rate = outRate, mode = modeUsed, format = fmtUsed },
            map = inMap, inputMap = inMap,
            outputBase = outBase,   // uscita della scheda -> canale interno (0-7 L R C LFE SL SR BL BR, -1 libera), senza i sub in più
            outputMap = outMap      // mappa effettiva, con i sub in più (8 = Sub 2, 9 = Sub 3…)
        });
    }

    void Stopped(Exception ex) { if (Running) { emit(new { ev = "error", msg = "Uscita fermata: " + (ex?.Message ?? "dispositivo cambiato") }); Post(Stop); } }   // il motore riprova da solo ogni 3 s
    void CloseOut()
    {
        try { wout?.Stop(); } catch { }
        try { wout?.Dispose(); } catch { }
        try { asio?.Stop(); } catch { }
        try { asio?.Dispose(); } catch { }
        try { bits?.Dispose(); } catch { }
        wout = null; asio = null; bits = null; bprov = null;
    }
    // uscita codificata: formato IEC 61937 in modo esclusivo (mai il mixer di Windows, che rovinerebbe il flusso)
    string OpenBitstream()
    {
        string ff = Bitstream.FindFfmpeg() ?? throw new Exception("Codificatore non trovato (ffmpeg.exe accanto a RoomCurveEngine.exe)");
        bool e3 = bitsCodec == "eac3"; string name = e3 ? "E-AC-3" : "AC3", warn = null;
        var ac = outDev.AudioClient;
        WaveFormat f = Bitstream.FormatFor(bitsCodec);
        bool ok = false; try { ok = ac.IsFormatSupported(AudioClientShareMode.Exclusive, f); } catch { }
        if (!ok && !e3)
        {
            var pcm = Bitstream.PcmCarrier(); bool ok2 = false; try { ok2 = ac.IsFormatSupported(AudioClientShareMode.Exclusive, pcm); } catch { }
            if (ok2) { f = pcm; ok = true; warn = "La scheda non dichiara l'AC3: lo mando dentro un PCM a 2 canali. Funziona con molti amplificatori collegati in ottico; con l'HDMI di solito no."; }
        }
        if (!ok) throw new Exception(name + ": la scheda d'uscita non accetta l'audio codificato in modo esclusivo. Scegli l'uscita ottica o HDMI collegata all'amplificatore" + (e3 ? " (l'E-AC-3 passa solo dall'HDMI)" : "") + ".");
        bits = new Bitstream(ff, bitsCodec);
        bits.OnDead = msg => { if (Running) { emit(new { ev = "error", msg = name + ": il codificatore si è fermato" + (string.IsNullOrWhiteSpace(msg) ? "" : " (" + msg + ")") }); Post(Stop); } };
        bprov = new BitstreamProvider(this, bits, f);
        double buf = 30;
        wout = new WasapiOut(outDev, AudioClientShareMode.Exclusive, true, (int)buf);
        wout.PlaybackStopped += (s, e) => Stopped(e.Exception);
        wout.Init(bprov);
        outLatMs = buf + bits.LatencyMs;
        fmtUsed = (e3 ? "E-AC-3 5.1, 1024 kbit/s" : "AC3 5.1, 640 kbit/s") + " in IEC 61937 · " + f.SampleRate + " Hz";
        return warn;
    }
    void OpenWasapi(WaveFormat devFmt, AudioClientShareMode sm, WaveFormat mixFmt)
    {
        prov = new OutProvider(this, devFmt, outCh);
        outLatMs = sm == AudioClientShareMode.Exclusive ? 10 : 20;
        wout = new WasapiOut(outDev, sm, true, (int)outLatMs);
        wout.PlaybackStopped += (s, e) => Stopped(e.Exception);
        wout.Init(prov);
        fmtUsed = DescribeFmt(devFmt);
    }
    // Esclusivo: si cerca un formato che la scheda accetta così com'è (prima float 32 bit, poi intero 32, 24, 16 bit),
    // stessa frequenza e stessi canali impostati in Windows. Così Windows non tocca il suono.
    void OpenExclusive(WaveFormat mix)
    {
        int mask = ReadMask(mix); if (mask == 0) mask = DefaultMask(outCh);
        var tries = new (int bits, int valid, bool flt)[] { (32, 32, true), (32, 32, false), (32, 24, false), (24, 24, false), (16, 16, false) };
        var ac = outDev.AudioClient;
        foreach (var t in tries)
        {
            var f = MakeFmt((int)outRate, t.bits, t.valid, outCh, mask, t.flt);
            bool ok = false; try { ok = ac.IsFormatSupported(AudioClientShareMode.Exclusive, f); } catch { }
            if (!ok) continue;
            OpenWasapi(f, AudioClientShareMode.Exclusive, mix);
            return;
        }
        throw new Exception("nessun formato accettato a " + outRate + " Hz, " + outCh + " canali");
    }
    // ASIO: collegamento diretto al driver della scheda (il nome si sceglie nel programma)
    void OpenAsio(string name, int[] asioMap, bool direct)
    {
        var names = AsioOut.GetDriverNames();
        if (names.Length == 0) throw new Exception("nessun driver ASIO installato");
        if (!HasDriver(names, name))
        {
            if (direct) throw new Exception("Driver ASIO non disponibile: " + name);
            name = names[0];
        }
        asio = new AsioOut(name);
        // con ASIO si possono usare tutte le uscite del driver (fino a 16): servono per i sub in più
        int ch = Math.Min(16, asio.DriverOutputChannelCount);
        if (ch < 2) throw new Exception("il driver non ha uscite");
        // conta e ordine delle uscite vengono dal driver ASIO, non dall'endpoint di Windows (issue #9: endpoint stereo + scheda a 8 canali)
        outCh = ch; outBase = AsioMap(ch, asioMap); outMap = EffMap(Config);
        if (!asio.IsSampleRateSupported((int)outRate)) throw new Exception("il driver non accetta " + outRate + " Hz");
        var f = WaveFormat.CreateIeeeFloatWaveFormat((int)outRate, ch);
        prov = new OutProvider(this, f, ch);
        asio.PlaybackStopped += (s, e) => Stopped(e.Exception);
        asio.Init(prov);
        outLatMs = Math.Round(asio.FramesPerBuffer * 1000.0 / outRate, 1);
        fmtUsed = "ASIO " + name + ", " + ch + " canali, buffer " + asio.FramesPerBuffer;
    }
    static readonly System.Reflection.BindingFlags NP = System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Instance;
    static int ReadMask(WaveFormat f) { try { return f is WaveFormatExtensible ? (int)typeof(WaveFormatExtensible).GetField("dwChannelMask", NP).GetValue(f) : 0; } catch { return 0; } }
    static int DefaultMask(int ch) => ch switch { 1 => 0x4, 2 => 0x3, 4 => 0x33, 6 => 0x3F, 8 => 0x63F, _ => (1 << ch) - 1 };
    static WaveFormat MakeFmt(int rate, int bits, int valid, int ch, int mask, bool flt)
    {
        var f = new WaveFormatExtensible(rate, bits, ch);
        var t = typeof(WaveFormatExtensible);
        t.GetField("dwChannelMask", NP)?.SetValue(f, mask);
        t.GetField("wValidBitsPerSample", NP)?.SetValue(f, (short)valid);
        t.GetField("subFormat", NP)?.SetValue(f, new Guid(flt ? "00000003-0000-0010-8000-00aa00389b71" : "00000001-0000-0010-8000-00aa00389b71"));
        return f;
    }
    static string DescribeFmt(WaveFormat f)
    {
        bool flt = f.Encoding == WaveFormatEncoding.IeeeFloat;
        if (f is WaveFormatExtensible) try { flt = (Guid)typeof(WaveFormatExtensible).GetField("subFormat", NP).GetValue(f) == new Guid("00000003-0000-0010-8000-00aa00389b71"); } catch { }
        return (flt ? "float " : "intero ") + f.BitsPerSample + " bit, " + f.SampleRate + " Hz, " + f.Channels + " canali";
    }

    public void Stop()
    {
        bool was;
        lock (stopLk) { was = Running; Running = false; }
        try { cap?.StopRecording(); } catch { }
        try { cap?.Dispose(); } catch { }
        cap = null;
        CloseOut();
        if (was) emit(new { ev = "status", running = false });
    }

    public void SetConfig(GraphConfig c)
    {
        var g = new Graph(c, outRate > 0 ? outRate : 48000, Block);
        lock (lk)
        {
            g.UpActive = c.Upmix == "on" || (c.Upmix == "auto" && graph != null && graph.UpActive);
            g.UpFill = c.Upmix == "auto" && graph != null && graph.UpFill;
            if (graph != null) { g.CopyStateFrom(graph); if (Running) { oldGraph = graph; xPos = 0; } }
            Array.Clear(portPeaks);
            SetLip(c.LipMs); Config = c; graph = g; if (outBase.Length > 0) outMap = bitsCodec != null ? outBase : EffMap(c);   // codificato: solo i 6 canali del 5.1
        }
        if (Running && outBase.Length > 0) emit(new { ev = "outmap", outputMap = outMap });   // per lo stato: la mappa cambia quando cambiano i sub in più
    }
    public void SetVolume(double db, bool mute)
    {
        lock (lk) { if (Config != null) { Config.MasterDb = db; Config.Mute = mute; } if (graph != null) graph.Master = mute ? 0 : Math.Pow(10, db / 20); }
    }

    void OnData(object s, WaveInEventArgs e)
    {
        int frames = e.BytesRecorded / (4 * inCh);
        if (frames <= 0) return;
        var span = System.Runtime.InteropServices.MemoryMarshal.Cast<byte, float>(e.Buffer.AsSpan(0, frames * 4 * inCh));
        lock (lk)
        {
            if (fifoLen + frames > fifoCap) { fifoLen = 0; readPos = 0; primed = false; fadeIn = 0; conta.piene++; }   // troppo pieno: riparte
            for (int f = 0; f < frames; f++)
            {
                int w = fifoLen + f;
                for (int k = 0; k < 8; k++) fifo[k][w] = 0;
                for (int c = 0; c < inCh; c++) { int m = inMap[c]; if (m >= 0) { double v = span[f * inCh + c]; fifo[m][w] += v; double a = Math.Abs(v); if (a > inPeak[m]) inPeak[m] = a; } }
            }
            conta.Sorgente(span, inCh); fifoLen += frames;
        }
    }

    // Prende Block campioni (al ritmo dell'uscita) dalla FIFO con il ricampionatore a sinc e rapporto adattivo
    readonly double[][] blkIn = Enumerable.Range(0, 8).Select(_ => new double[Block]).ToArray();
    readonly double[][] blkOut = Enumerable.Range(0, Graph.CH).Select(_ => new double[Block]).ToArray();
    void ZeroIn() { for (int k = 0; k < 8; k++) Array.Clear(blkIn[k], 0, Block); }
    // Riempie sempre un blocco: quando la sorgente si ferma (cambio di file, pausa: la cattura loopback smette di mandare dati)
    // il segnale scende a zero con una breve dissolvenza e il DSP continua a lavorare sul silenzio, così filtri e code dei FIR
    // si spengono da soli invece di interrompersi di colpo. Quando i dati tornano si riparte con una dissolvenza in entrata.
    int zeros;   // da quanti campioni l'ingresso è silenzio digitale
    // nel silenzio lungo la riserva si rimette a metà in un colpo solo: si tolgono o si aggiungono solo zeri, nella musica non si tocca niente.
    // Solo dopo 10 s di silenzio vero: prima bastava 0,1 s, e tra due colpetti di prova con silenzio digitale in mezzo il secondo usciva
    // spostato di 10 ms (le prove a impulsi sembravano non ripetersi). Nelle pause più corte ci pensa ClockReg, piano, come nella musica
    const double SilenzioLungo = 10;
    void Recenter(ref int avail)
    {
        if (!reg.Ready || zeros < outRate * SilenzioLungo) return;
        int d = (int)Math.Round(reg.Avg - target), p0 = (int)readPos, m = 0;
        if (d > 480) { while (m < d && p0 + m + SincResampler.H + Block < fifoLen && Zero(p0 + m + SincResampler.H)) m++; }
        else if (d < -480) { int most = Math.Min(-d, Math.Min(zeros - 2 * SincResampler.H, p0 - SincResampler.H)); m = -Math.Max(0, most); }
        if (m == 0) return;
        readPos += m; avail -= m; reg.Shift(-m);
    }
    bool Zero(int q) { for (int k = 0; k < 8; k++) if (fifo[k][q] != 0) return false; return true; }
    bool CopyBlock()
    {
        int p0 = (int)readPos; if (p0 + Block > fifoLen || fadeIn > 0) return false;   // per copiare bastano i campioni del blocco
        for (int k = 0; k < 8; k++) Array.Copy(fifo[k], p0, blkIn[k], 0, Block);
        readPos = p0 + Block; Compact(); CountZeros(); return true;
    }
    void CountZeros() { bool z = true; for (int k = 0; k < 8 && z; k++) for (int i = 0; i < Block; i++) if (blkIn[k][i] != 0) { z = false; break; } zeros = z ? zeros + Block : 0; }
    // compatta la FIFO tenendo i campioni prima che servono al ricampionatore
    void Compact()
    {
        int drop = (int)readPos - SincResampler.H; if (zeros > 0) drop -= target;   // nel silenzio si tiene un po' di passato: può servire a Recenter
        if (drop <= 4096) return;
        for (int k = 0; k < 8; k++) Array.Copy(fifo[k], drop, fifo[k], 0, fifoLen - drop);
        fifoLen -= drop; readPos -= drop;
    }
    void Pull()
    {
        double baseRatio = inRate / outRate;
        // si entra o si esce dalla misura: si riparte con la riserva piena (nessun suono in corso: gli sweep partono dopo più di mezzo secondo)
        if (reg.SetHold(Config != null && Config.Measuring)) { fifoLen = 0; readPos = 0; primed = false; conta.Azzera(); cap?.Azzera(); }
        int avail = fifoLen - (int)readPos, tg = Riserva;
        if (!primed)
        {
            if (avail < tg) { ZeroIn(); conta.Attesa(Block); return; }
            primed = true; reg.Reset(false); conta.Pronto(avail); fadeIn = Fade; zeros = 0; readPos = Math.Max(readPos, SincResampler.H - 1);   // servono H-1 campioni prima
        }
        // correzione spenta, stessa frequenza, nessuna misura: i campioni passano uguali, senza ricampionare
        conta.Livello(avail);
        bool exact = Config != null && Config.Bypass && !Config.Measuring && inRate == outRate;
        if (!(Config != null && Config.Measuring)) Recenter(ref avail);
        double r = baseRatio * (1 + reg.Next(avail, tg, outRate, Block, exact));   // regolatore degli orologi (ClockReg)
        if (exact && r == 1) { double fr = readPos - Math.Floor(readPos); if (fr > 1e-9 && fr < 1 - 1e-9) r += (fr < 0.5 ? -fr : 1 - fr) / Block; else { readPos = Math.Round(readPos); if (CopyBlock()) return; } }   // in un blocco si arriva a un campione intero, poi copia
        const int SH = SincResampler.H, SW = SincResampler.W; var K = rs.K;
        int need = (int)Math.Ceiling(readPos + r * Block) + SH + 1;
        bool starving = need >= fifoLen;
        double p = readPos; int real = 0;
        for (int i = 0; i < Block; i++, p += r)
        {
            int i0 = (int)p;
            if (starving && i0 + SH >= fifoLen) { for (int k = 0; k < 8; k++) blkIn[k][i] = 0; continue; }
            real = i + 1;
            rs.Kernel(p - i0);
            int s0 = Math.Max(0, i0 - SH + 1);
            for (int k = 0; k < 8; k++)
            {
                var x = fifo[k]; double y = 0;
                for (int j = 0; j < SW; j++) y += K[j] * x[s0 + j];
                blkIn[k][i] = y;
            }
        }
        if (fadeIn > 0)
        {
            int n = Math.Min(Block, fadeIn);
            for (int i = 0; i < n; i++) { double g = 1.0 - (fadeIn - i) / (double)Fade; for (int k = 0; k < 8; k++) blkIn[k][i] *= g; }
            fadeIn -= n;
        }
        if (starving)
        {
            // la sorgente si è fermata: dissolvenza in uscita sugli ultimi campioni veri, poi silenzio
            int f = Math.Min(Fade, real); double lvl = 0;
            for (int j = 0; j < f; j++) { double g = (f - j) / (double)(f + 1); int i = real - f + j; for (int k = 0; k < 8; k++) { lvl = Math.Max(lvl, Math.Abs(blkIn[k][i])); blkIn[k][i] *= g; } }
            conta.Vuota(lvl > 1e-5); if (lvl > 1e-3) underruns++;          // conta solo le interruzioni con audio in corso, non le pause
            fifoLen = 0; readPos = 0; primed = false;
            return;
        }
        readPos = p;
        Compact(); CountZeros();
    }

    // Rileva il tipo d'ingresso per All Channels automatico (stessa logica di app/camilla.js detectAllChannels):
    // solo stereo da 2 s -> matrice stereo su tutte le casse; film 5.1 su impianto 7.1 (posteriori muti da 2 s)
    // -> posteriori = surround allo stesso livello; altrimenti canali nativi com'erano.
    void DetectStereo()
    {
        if (Config == null || Config.Upmix != "auto" || graph == null) return;
        double front = 0, mid = 0, rear = 0;
        for (int i = 0; i < Block; i++)
        {
            front = Math.Max(front, Math.Max(Math.Abs(blkIn[0][i]), Math.Abs(blkIn[1][i])));
            for (int k = 2; k < 6; k++) mid = Math.Max(mid, Math.Abs(blkIn[k][i]));
            rear = Math.Max(rear, Math.Max(Math.Abs(blkIn[6][i]), Math.Abs(blkIn[7][i])));
        }
        double ms = Block * 1000.0 / outRate;
        // stereo solo se gli altri canali sono silenzio digitale: i surround di un film 5.1 possono essere molto bassi ma non zero
        if (mid >= 1e-4 || rear >= 1e-4) stereoMs = 0;
        else if (front > 0.003 && mid < 1e-5 && rear < 1e-5) stereoMs += ms;
        if (rear >= 1e-4) fillMs = 0;
        else if (Config.Layout >= 8 && mid >= 1e-4 && rear < 1e-5) fillMs += ms;
        bool stereo = stereoMs >= 2000, fill = !stereo && fillMs >= 2000;
        if ((stereo || fill) != graph.UpActive || fill != graph.UpFill)
        {
            bool was = graph.UpActive;
            graph.SetUpMode(stereo || fill, fill);
            if (was != graph.UpActive) emit(new { ev = "upmix", active = graph.UpActive });
        }
    }

    readonly Queue<double[]> outQ = new();   // blocchi interleaved pronti
    double[] cur; int curPos;
    // PCM sample peaks after mapping and clamping, before the hardware.
    // Only inspect measurement blocks. Keep the legacy eight logical meters.
    readonly float[] portPeaks = new float[16];
    public int Render(float[] dst, int frames, int chOut)
    {
        int written = 0; long t0 = System.Diagnostics.Stopwatch.GetTimestamp();
        lock (lk)
        {
            while (written < frames)
            {
                if (cur == null || curPos >= Block)
                {
                    Pull();
                    DetectStereo();
                    lip?.Process(blkIn, Block);
                    if (graph != null)
                    {
                        graph.Process(blkIn, blkOut);
                        if (oldGraph != null)
                        {
                            // dissolvenza incrociata dal vecchio grafo al nuovo: niente scatti quando cambiano preset o impostazioni
                            oldGraph.Process(blkIn, blkOld);
                            double tot = XBlocks * (double)Block;
                            for (int i = 0; i < Block; i++) { double t = Math.Min(1, (xPos + i) / tot); for (int k = 0; k < Graph.CH; k++) blkOut[k][i] = blkOld[k][i] * (1 - t) + blkOut[k][i] * t; }
                            xPos += Block; if (xPos >= tot) oldGraph = null;
                        }
                    }
                    else { for (int k = 0; k < 8; k++) Array.Copy(blkIn[k], blkOut[k], Block); for (int k = 8; k < Graph.CH; k++) Array.Clear(blkOut[k], 0, Block); }
                    const int C = Graph.CH;
                    cur ??= new double[Block * C];
                    for (int i = 0; i < Block; i++) for (int k = 0; k < C; k++) { double v = blkOut[k][i]; cur[i * C + k] = v; double a = Math.Abs(v); if (a > outPeak[k]) outPeak[k] = a; }
                    curPos = 0;
                }
                int n = Math.Min(frames - written, Block - curPos);
                for (int i = 0; i < n; i++)
                {
                    int src = (curPos + i) * Graph.CH, dst0 = (written + i) * chOut;
                    for (int c = 0; c < chOut; c++) { int m = c < outMap.Length ? outMap[c] : -1; dst[dst0 + c] = m >= 0 ? (float)Math.Clamp(cur[src + m], -1.0, 1.0) : 0f; }
                }
                if (Config?.Measuring == true && bitsCodec == null)
                {
                    for (int i = written; i < written + n; i++)
                        for (int c = 0; c < Math.Min(chOut, portPeaks.Length); c++)
                            portPeaks[c] = Math.Max(portPeaks[c], Math.Abs(dst[i * chOut + c]));
                }
                curPos += n; written += n;
            }
            conta.Scheda(t0, frames, outRate);
        }
        return frames;
    }

    // quello che succede durante una misura, per capire da dove viene uno strappo: dalla sorgente, dal motore, dalla scheda. Si azzera quando la misura comincia
    sealed class Conta
    {
        static readonly double Tk = 1000.0 / System.Diagnostics.Stopwatch.Frequency;
        public int piene; int vuote, buchi, tardi; long mancanti, zeri, buchiN; int min, partenza; bool via, attesa; long ultima; double maxGiro, maxLav, lav, tot, per; double dato, fin, finMin, primaMin, persiMs; long inizio;
        public void Azzera() { piene = vuote = buchi = tardi = 0; mancanti = zeri = buchiN = 0; min = int.MaxValue; partenza = 0; via = attesa = false; ultima = 0; maxGiro = maxLav = lav = tot = per = 0; dato = fin = persiMs = 0; finMin = primaMin = double.MaxValue; inizio = 0; }
        public void Pronto(int a) { if (partenza == 0) partenza = a; via = true; attesa = false; }
        public void Livello(int a) { if (a < min) min = a; }
        public void Vuota(bool suono) { min = 0; if (suono) { vuote++; attesa = true; } }
        public void Attesa(int n) { if (via && attesa) mancanti += n; }
        // silenzio digitale in mezzo al suono (da 1 ms a 1 s): il buco c'era già quando l'audio è arrivato alla scheda virtuale
        public void Sorgente(ReadOnlySpan<float> x, int ch)
        {
            for (int i = 0; i + ch <= x.Length; i += ch) { bool z = true; for (int c = 0; c < ch && z; c++) if (x[i + c] != 0) z = false; if (z) { if (zeri >= 0) zeri++; } else { if (zeri >= 48 && zeri < 48000 && suonato) { buchi++; buchiN += zeri; } zeri = 0; suonato = true; } }
            if (zeri >= 48000) suonato = false;
        }
        bool suonato;
        public void Scheda(long t0, int frames, double fs)
        {
            long t = System.Diagnostics.Stopwatch.GetTimestamp(); double p = frames * 1000.0 / Math.Max(1, fs), l = (t - t0) * Tk; per = p; lav += l; tot += p; if (l > maxLav) maxLav = l;
            if (ultima != 0) { double g = (t0 - ultima) * Tk; if (g > maxGiro) maxGiro = g; } ultima = t0;
            // la scheda consuma l'audio al suo passo: se salta un pezzo, da lì in poi il tempo trascorso resta avanti rispetto all'audio chiesto. Molti driver chiedono
            // a raffiche, quindi si guarda il valore più basso di ogni mezzo secondo e non la singola richiesta: così una raffica non sembra un buco
            if (inizio == 0) inizio = t0; double r = (t0 - inizio) * Tk - dato; dato += p; if (r < finMin) finMin = r; fin += p;
            if (fin >= 500) { if (primaMin != double.MaxValue && finMin - primaMin > Math.Max(1.5, p * 0.4)) { tardi++; persiMs += finMin - primaMin; } primaMin = finMin; finMin = double.MaxValue; fin = 0; }
        }
        public object Dati(Engine e)
        {
            var c = e.cap?.Conti() ?? default; double r = 1000.0 / Math.Max(1, e.inRate); static double R(double v) => Math.Round(v, 1);
            return new { vuote, mancantiMs = R(mancanti * 1000.0 / Math.Max(1, e.outRate)), piene, riservaMs = R(partenza * r), minimoMs = R(min == int.MaxValue ? 0 : min * r), buchiSorgente = buchi, buchiMs = R(buchiN * r),
                pausaMs = R(c.pausa), paccoMs = R(c.pacco), saltiCattura = c.salti, persiCattura = c.persi, evento = e.cap?.Evento ?? false, bloccoMs = R(per), giroMs = R(maxGiro), tardi, persiScheda = R(persiMs), lavoroMs = Math.Round(maxLav, 2), carico = R(tot > 0 ? 100 * lav / tot : 0) };
        }
    }
    public object Meters()
    {
        lock (lk)
        {
            var r = new
            {
                ev = "meters",
                portPeaks = Config?.Measuring == true && bitsCodec == null ? portPeaks.Take(outCh).ToArray() : null,
                inp = inPeak.Select(v => double.IsFinite(v) ? Math.Round(v, 4) : 0).ToArray(),
                flowPeaks = outPeak.Select(v => double.IsFinite(v) ? Math.Round(v, 6) : 0).ToArray(),
                outp = outPeak.Take(8).Select(v => double.IsFinite(v) ? Math.Round(v, 4) : 0).ToArray(),
                fill = fifoLen - (int)readPos, target, mis = Config?.Measuring == true ? conta.Dati(this) : null, adj = Math.Round(reg.Adj * 1e6, 1), drift = Math.Round(reg.Drift * 1e6, 1), under = underruns, bitsUnder = bits?.Under ?? 0,   // drift: solo la parte lenta = differenza vera tra i due orologi
                up = graph?.UpActive ?? false,
                latencyMs = Math.Round(((fifoLen - readPos) / Math.Max(1, inRate) + (double)Block / Math.Max(1, outRate)) * 1000 + outLatMs, 0)
            };
            Array.Clear(portPeaks);
            Array.Clear(inPeak); Array.Clear(outPeak);
            return r;
        }
    }

    // autoverifica: il ritardo audio passa per tutto il motore, resta quando cambia la configurazione e non rallenta il muto
    public static bool LipSelfTest(Action<string> say)
    {
        bool ok = true; void Check(bool c, string m) { say((c ? "ok  " : "NO  ") + m); if (!c) ok = false; } const int fs = 48000;
        var e = new Engine(_ => { }) { inCh = 2, inRate = fs, outRate = fs, inMap = new[] { 0, 1 }, outMap = new[] { 0, 1 }, outCh = 2, target = (int)(fs * 0.060) };
        GraphConfig Cfg(double ms, double g) { var c = new GraphConfig { Layout = 6, Upmix = "off", BmOn = false, LipMs = ms, Ch = new ChannelConfig[Graph.CH] }; for (int k = 0; k < Graph.CH; k++) c.Ch[k] = new ChannelConfig { Gain = g }; return c; }
        double[] Run(double ms, bool cambia, bool muto)
        {
            var r = new List<double>(); var dst = new float[960]; e.SetVolume(0, false); e.SetConfig(Cfg(ms, 1)); e.fifoLen = 0; e.readPos = 0; e.primed = false; e.reg.Reset(true); e.rs = new SincResampler(1); e.lip = null; e.SetLip(ms); e.Running = true;
            for (int b = 0; b < 400; b++)
            {
                var s = new byte[480 * 8]; for (int i = 0; i < 480; i++) { long t = b * 480L + i; float v = t >= 48000 ? (float)(0.4 * Math.Sin(2 * Math.PI * 200 * t / fs)) : 0f; Buffer.BlockCopy(new[] { v, v }, 0, s, i * 8, 8); }
                e.OnData(null, new WaveInEventArgs(s, s.Length)); if (cambia && b == 250) e.SetConfig(Cfg(ms, 1)); if (muto && b == 300) e.SetVolume(0, true);
                e.Render(dst, 480, 2); for (int i = 0; i < 480; i++) r.Add(dst[i * 2]);
            }
            e.Running = false; return r.ToArray();
        }
        int Start(double[] y) { for (int i = 0; i < y.Length; i++) if (Math.Abs(y[i]) > 0.02) return i; return -1; }
        var a = Run(0, false, false); var d = Run(120, false, false); int lag = Start(d) - Start(a); Check(Math.Abs(lag - 5760) <= 2, $"motore: 120 ms di ritardo audio = {lag} campioni (attesi 5760)");
        var c1 = Run(120, true, false); double min = 1; for (int i = 250 * 480; i < 262 * 480; i += 240) { double p = 0; for (int j = 0; j < 240; j++) p = Math.Max(p, Math.Abs(c1[i + j])); min = Math.Min(min, p); } Check(min > 0.39, $"motore: cambiando configurazione l'audio non si interrompe (picco minimo {min:0.00})");
        var m = Run(120, false, true); double res = 0; for (int i = 303 * 480; i < m.Length; i++) res = Math.Max(res, Math.Abs(m[i])); Check(res < 1e-6, "motore: il muto è immediato anche con il ritardo audio");
        return ok;
    }

    // autoverifica: una misura intera non resta mai senza audio, neanche se Windows consegna i pacchetti ogni 62 ms (timer grosso), se si ferma 80 ms o con
    // orologi diversi; e quando un buco c'è davvero i contatori dicono se viene dal motore o dalla sorgente
    public static bool MisuraSelfTest(Action<string> say)
    {
        bool ok = true; void Check(bool c, string m) { say((c ? "ok  " : "NO  ") + m); if (!c) ok = false; }
        (int buchi, System.Text.Json.JsonElement d) Run(int fs, double ogni, int blocco, double ppm, int seme, double fermo = 0, double zeriMs = 0)
        {
            var e = new Engine(_ => { }) { inCh = 2, inRate = fs, outRate = fs, inMap = new[] { 0, 1 }, outMap = new[] { 0, 1 }, outBase = new[] { 0, 1 }, outCh = 2, target = Math.Max(2048, (int)(fs * 0.060)), rs = new SincResampler(1) };
            GraphConfig Cfg(bool m) { var c = new GraphConfig { Layout = 2, Upmix = "off", BmOn = false, Bypass = true, Measuring = m, Ch = new ChannelConfig[Graph.CH] }; for (int k = 0; k < Graph.CH; k++) c.Ch[k] = new ChannelConfig(); return c; }
            e.SetConfig(Cfg(false)); e.Running = true; var r = new Random(seme); double fase = r.NextDouble() * 0.01, giro = r.NextDouble() * 0.06, fi = fs * (1 + ppm * 1e-6); long dati = 0; int pk = fs / 100, buchi = 0; bool mis = false, giu = false, fermato = false; var dst = new float[blocco * 2];
            for (long n = 0; ; n++)
            {
                double t = n * (double)blocco / fs; if (t > 9) break;
                while (giro <= t) { long tot = (long)((giro + fase) * fi / pk) * pk; int f = (int)(tot - dati); if (f > 0) { var b = new byte[f * 8]; var x = System.Runtime.InteropServices.MemoryMarshal.Cast<byte, float>(b.AsSpan()); for (int i = 0; i < f; i++) x[2 * i] = x[2 * i + 1] = zeriMs > 0 && dati + i > 5L * fs && dati + i < 5L * fs + zeriMs * fs / 1000 ? 0 : 0.1f; dati = tot; e.OnData(null, new WaveInEventArgs(b, b.Length)); } giro += ogni / 1000; if (fermo > 0 && !fermato && giro > 4) { fermato = true; giro += fermo / 1000; } }
                if (!mis && t >= 1) { mis = true; e.SetConfig(Cfg(true)); }
                e.Render(dst, blocco, 2); if (t > 2) for (int i = 0; i < blocco; i++) { bool z = Math.Abs(dst[2 * i] - 0.1f) > 0.02f; if (z && !giu) buchi++; giu = z; }
            }
            var o = System.Text.Json.JsonSerializer.SerializeToElement(e.Meters()).GetProperty("mis"); e.Running = false; return (buchi, o);
        }
        foreach (var (fs, bl) in new[] { (48000, 256), (48000, 480), (48000, 2048), (44100, 441), (96000, 512) })
        { int tot = 0; foreach (double og in new[] { 10.0, 15.6, 50, 62.5 }) for (int s = 0; s < 3; s++) { var x = Run(fs, og, bl, s == 1 ? 150 : s == 2 ? -150 : 0, s + 1); tot += x.buchi + x.d.GetProperty("vuote").GetInt32(); } Check(tot == 0, $"misura a {fs} Hz, blocchi da {bl}: pacchetti ogni 10, 16, 50 e 62 ms, nessun buco"); }
        var h = Run(48000, 10, 256, 0, 3, 80); Check(h.buchi == 0, "misura: il computer si ferma 80 ms, il suono non si interrompe");
        var v = Run(48000, 10, 256, 0, 3, 400); Check(v.buchi > 0 && v.d.GetProperty("vuote").GetInt32() == 1 && v.d.GetProperty("mancantiMs").GetDouble() > 50, $"fermo 400 ms: il motore dice che è rimasto senza audio ({v.d.GetProperty("mancantiMs")} ms)");
        var q = Run(48000, 10, 256, 0, 3, 0, 20); Check(q.d.GetProperty("buchiSorgente").GetInt32() == 1 && q.d.GetProperty("vuote").GetInt32() == 0, "suono già bucato: i contatori danno la colpa alla sorgente, non al motore");
        // colpetti di prova ogni 200 ms con silenzio digitale in mezzo e orologi diversi: tra uno e l'altro deve passare sempre lo stesso tempo (fino alla 3.23.2 la riserva si
        // rimetteva a posto nel silenzio e un colpetto usciva spostato di 10 ms)
        foreach (var (by, ppm) in new[] { (false, 300.0), (false, -300.0), (true, 300.0), (true, -300.0) })
        {
            const int fs = 48000, bl = 480, P = 9600; var e = new Engine(_ => { }) { inCh = 2, inRate = fs, outRate = fs, inMap = new[] { 0, 1 }, outMap = new[] { 0, 1 }, outBase = new[] { 0, 1 }, outCh = 2, target = 2880, rs = new SincResampler(1) };
            var c = new GraphConfig { Layout = 2, Upmix = "off", BmOn = false, Bypass = by, Ch = new ChannelConfig[Graph.CH] }; for (int k = 0; k < Graph.CH; k++) c.Ch[k] = new ChannelConfig(); e.SetConfig(c); e.Running = true;
            var r = new Random(5); double giro = 0, fi = fs * (1 + ppm * 1e-6), peggio = 0; long dati = 0, g = 0, prima = -1, ora = -9999; float top = 0; var dst = new float[bl * 2];
            for (long n = 0; n * bl < fs * 60L; n++)
            {
                double t = n * (double)bl / fs;
                while (giro <= t) { long tot = (long)(giro * fi / 480) * 480; int f = (int)(tot - dati); if (f > 0) { var b = new byte[f * 8]; var x = System.Runtime.InteropServices.MemoryMarshal.Cast<byte, float>(b.AsSpan()); for (int i = 0; i < f; i++) x[2 * i] = x[2 * i + 1] = (dati + i) % P == P / 2 ? 0.126f : 0; dati = tot; e.OnData(null, new WaveInEventArgs(b, b.Length)); } giro += 0.010 + r.NextDouble() * 0.0005; }
                e.Render(dst, bl, 2); for (int i = 0; i < bl; i++, g++) { float u = Math.Abs(dst[2 * i]); if (u < 0.03f) continue; if (g - ora > P / 3) { if (prima > 0 && t > 6) peggio = Math.Max(peggio, Math.Abs(ora - prima - P)); prima = ora; ora = g; top = u; } else if (u > top) { top = u; ora = g; } }
            }
            e.Running = false; Check(peggio <= 20 && prima > fs * 50L, $"colpetti nel silenzio, orologi diversi di {ppm} ppm, correzione {(by ? "spenta" : "accesa")}: distanza sempre uguale (scarto massimo {peggio / 48:0.00} ms)");
        }
        return ok;
    }

    // autoverifica: con la correzione spenta e la stessa frequenza i campioni escono uguali a come sono entrati, bit per bit
    public static bool BypassSelfTest(Action<string> say)
    {
        bool ok = true;
        foreach (var (ppm, bm) in new[] { (0.0, 48000), (30.0, 48000), (0.0, 44100) })
        {
            var e = new Engine(_ => { }) { inCh = 2, inRate = bm, outRate = bm, inMap = new[] { 0, 1 }, outMap = new[] { 0, 1 }, outCh = 2, target = (int)(bm * 0.060) };
            var c = new GraphConfig { Layout = 6, Upmix = "off", BmOn = false, Bypass = true, Ch = new ChannelConfig[Graph.CH] }; for (int k = 0; k < Graph.CH; k++) c.Ch[k] = new ChannelConfig(); e.SetConfig(c);
            var rnd = new Random(7); var src = new List<float>(); var dst = new float[960]; long same = 0, cnt = 0; int lag = -1; double next = 0.05, fi = bm * (1 + ppm * 1e-6);
            for (long o = 0; o < bm * 40L; o += 480)
            {
                for (; next <= o / (double)bm; next += 0.050 + rnd.NextDouble() * 0.012)
                {
                    int n = (int)((long)(next * fi / 480) * 480 - src.Count); if (n <= 0) continue; var b = new byte[n * 8]; var f = System.Runtime.InteropServices.MemoryMarshal.Cast<byte, float>(b.AsSpan());
                    for (int i = 0; i < n; i++) { float v = (rnd.Next(1 << 24) - (1 << 23)) / 8388608f; src.Add(v); f[2 * i] = f[2 * i + 1] = v; }
                    e.OnData(null, new WaveInEventArgs(b, b.Length));
                }
                e.Render(dst, 480, 2); if (o < bm * 3L) continue;
                if (lag < 0) for (int d = 0; d < src.Count - 480 && lag < 0; d++) if (src[src.Count - 480 - d] == dst[0] && src[src.Count - 479 - d] == dst[2]) lag = (int)o - (src.Count - 480 - d);
                for (int i = 0; i < 480; i++) { cnt++; int q = (int)o + i - lag; if (lag >= 0 && q >= 0 && q < src.Count && src[q] == dst[2 * i] && src[q] == dst[2 * i + 1]) same++; }
            }
            bool good = cnt > 0 && same == cnt; ok &= good; say($"{(good ? "ok  " : "NO  ")}correzione spenta, {bm} Hz, orologi diversi di {ppm} ppm: {same} campioni uguali su {cnt}");
        }
        return ok;
    }

    public void Dispose() => Stop();

    // Dà alla scheda i campioni nel formato che vuole: float 32, intero 32 (anche 24 dentro 32), intero 24, intero 16
    sealed class OutProvider : IWaveProvider
    {
        readonly Engine e; float[] tmp = new float[0]; readonly int ch, bytes; readonly bool flt;
        bool mm; uint rnd = 22222;   // dither TPDF a 16 bit: due numeri casuali uniformi, ±1 LSB, niente distorsione da arrotondamento sui suoni piani
        double R01() { rnd ^= rnd << 13; rnd ^= rnd >> 17; rnd ^= rnd << 5; return rnd / 4294967296.0; }
        public WaveFormat WaveFormat { get; }
        public OutProvider(Engine e, WaveFormat f, int channels)
        {
            this.e = e; WaveFormat = f; ch = channels; bytes = f.BitsPerSample / 8;
            flt = f.Encoding == WaveFormatEncoding.IeeeFloat;
            if (f is WaveFormatExtensible) try { flt = (Guid)typeof(WaveFormatExtensible).GetField("subFormat", NP).GetValue(f) == new Guid("00000003-0000-0010-8000-00aa00389b71"); } catch { }
        }
        public int Read(byte[] buffer, int offset, int count)
        {
            if (!mm && e.asio == null) { mm = true; Tempi.Audio(); }   // con ASIO la precedenza la decide il driver
            int frames = count / (bytes * ch), n = frames * ch;
            if (tmp.Length < n) tmp = new float[n];
            e.Render(tmp, frames, ch);
            if (flt && bytes == 4) { Buffer.BlockCopy(tmp, 0, buffer, offset, n * 4); return n * 4; }
            int o = offset;
            for (int i = 0; i < n; i++)
            {
                double v = Math.Clamp((double)tmp[i], -1.0, 1.0);
                if (bytes == 4) { int x = (int)Math.Clamp(Math.Round(v * 2147483648.0), int.MinValue, int.MaxValue); buffer[o] = (byte)x; buffer[o + 1] = (byte)(x >> 8); buffer[o + 2] = (byte)(x >> 16); buffer[o + 3] = (byte)(x >> 24); }
                else if (bytes == 3) { int x = (int)Math.Clamp(Math.Round(v * 8388608.0), -8388608, 8388607); buffer[o] = (byte)x; buffer[o + 1] = (byte)(x >> 8); buffer[o + 2] = (byte)(x >> 16); }
                else { double y = v * 32768.0; int x = (int)Math.Clamp(y == Math.Round(y) ? y : Math.Round(y + R01() - R01()), -32768, 32767);   // già a 16 bit: passa uguale, senza dither
                     buffer[o] = (byte)x; buffer[o + 1] = (byte)(x >> 8); }
                o += bytes;
            }
            return n * bytes;
        }
    }
}
