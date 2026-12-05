// RoomCurve - cattura (loopback WASAPI della scheda virtuale) -> DSP -> uscita WASAPI sulla scheda vera.
// L'orologio di uscita comanda; un piccolo ricampionatore adattivo compensa la differenza tra i due orologi.
using NAudio.CoreAudioApi;
using NAudio.Wave;

namespace RoomCurve;

public sealed class Engine : IDisposable
{
    public const int Block = 256;
    readonly Action<object> emit;
    MMDevice inDev, outDev;
    WasapiLoopbackCapture cap;
    WasapiOut wout;
    OutProvider prov;
    readonly object lk = new(), stopLk = new();
    public GraphConfig Config;
    Graph graph;
    // FIFO di ingresso (8 canali, ordine Cinema)
    double[][] fifo = new double[8][]; int fifoLen, fifoCap = 1 << 16; double readPos;
    int[] inMap = new int[0];                 // canale del dispositivo -> canale Cinema (o -1)
    int[] outMap = new int[0];                // canale del dispositivo di uscita <- canale Cinema (o -1)
    int inCh, outCh; double inRate, outRate;
    public bool Running { get; private set; }
    // misure
    readonly double[] inPeak = new double[8], outPeak = new double[8];
    double ratioAdj = 0, integ = 0; bool primed;
    int target = 2048;
    double stereoMs = 0;
    long underruns;
    // passaggi senza scatti: dissolvenza quando la sorgente si ferma o riparte, e tra un grafo e il nuovo
    const int Fade = 192;                     // ~4 ms
    int fadeIn;
    Graph oldGraph; int xPos; const int XBlocks = 16;   // ~85 ms di dissolvenza incrociata quando cambia la configurazione
    readonly double[][] blkOld = Enumerable.Range(0, 8).Select(_ => new double[Block]).ToArray();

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
        return new { ev = "devices", render = list };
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

    public void Start(string inId, string outId)
    {
        Stop();
        var en = new MMDeviceEnumerator();
        inDev = en.GetDevice(inId); outDev = en.GetDevice(outId);
        if (inDev.ID == outDev.ID) throw new Exception("La sorgente e l'uscita non possono essere la stessa scheda (l'audio entrerebbe in loop)");
        var outFmt = outDev.AudioClient.MixFormat;
        outCh = outFmt.Channels; outRate = outFmt.SampleRate;
        outMap = MapByMask(outFmt);   // 7.1: Windows mette prima i posteriori e poi i laterali
        cap = new WasapiLoopbackCapture(inDev);
        var inFmt = cap.WaveFormat;
        if (inFmt.Encoding != WaveFormatEncoding.IeeeFloat && !(inFmt is WaveFormatExtensible && inFmt.BitsPerSample == 32))
            throw new Exception("Formato della scheda virtuale non supportato: " + inFmt);
        inCh = inFmt.Channels; inRate = inFmt.SampleRate; inMap = MapByMask(inFmt);
        lock (lk)
        {
            fifoLen = 0; readPos = 0; primed = false; integ = 0; ratioAdj = 0;
            target = Math.Max(2048, (int)(inRate * 0.060));     // 60 ms di margine contro i ritardi della cattura
            graph = Config != null ? new Graph(Config, outRate, Block) : null; oldGraph = null; fadeIn = 0;
        }
        cap.DataAvailable += OnData;
        cap.RecordingStopped += (s, e) => { if (Running) { emit(new { ev = "error", msg = "Cattura fermata: " + (e.Exception?.Message ?? "dispositivo cambiato") }); Task.Run(Stop); } };
        prov = new OutProvider(this, outFmt);
        wout = new WasapiOut(outDev, AudioClientShareMode.Shared, true, 20);
        wout.PlaybackStopped += (s, e) => { if (Running) { emit(new { ev = "error", msg = "Uscita fermata: " + (e.Exception?.Message ?? "dispositivo cambiato") }); Task.Run(Stop); } };   // il motore riprova da solo ogni 3 s
        wout.Init(prov);
        cap.StartRecording();
        wout.Play();
        Running = true;
        emit(new
        {
            ev = "status", running = true,
            input = new { name = inDev.FriendlyName, ch = inCh, rate = inRate },
            output = new { name = outDev.FriendlyName, ch = outCh, rate = outRate },
            map = inMap
        });
    }

    public void Stop()
    {
        bool was;
        lock (stopLk) { was = Running; Running = false; }
        try { cap?.StopRecording(); } catch { }
        try { wout?.Stop(); } catch { }
        try { cap?.Dispose(); } catch { }
        try { wout?.Dispose(); } catch { }
        cap = null; wout = null;
        if (was) emit(new { ev = "status", running = false });
    }

    public void SetConfig(GraphConfig c)
    {
        var g = new Graph(c, outRate > 0 ? outRate : 48000, Block);
        lock (lk)
        {
            g.UpActive = c.Upmix == "on" || (c.Upmix == "auto" && graph != null && graph.UpActive);
            if (graph != null) { g.CopyStateFrom(graph); if (Running) { oldGraph = graph; xPos = 0; } }
            Config = c; graph = g;
        }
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
            if (fifoLen + frames > fifoCap) { fifoLen = 0; readPos = 0; primed = false; fadeIn = 0; }   // troppo pieno: riparte
            for (int f = 0; f < frames; f++)
            {
                int w = fifoLen + f;
                for (int k = 0; k < 8; k++) fifo[k][w] = 0;
                for (int c = 0; c < inCh; c++) { int m = inMap[c]; if (m >= 0) { double v = span[f * inCh + c]; fifo[m][w] += v; double a = Math.Abs(v); if (a > inPeak[m]) inPeak[m] = a; } }
            }
            fifoLen += frames;
        }
    }

    // Prende Block campioni (al ritmo dell'uscita) dalla FIFO con interpolazione cubica e rapporto adattivo
    readonly double[][] blkIn = Enumerable.Range(0, 8).Select(_ => new double[Block]).ToArray();
    readonly double[][] blkOut = Enumerable.Range(0, 8).Select(_ => new double[Block]).ToArray();
    void ZeroIn() { for (int k = 0; k < 8; k++) Array.Clear(blkIn[k], 0, Block); }
    // Riempie sempre un blocco: quando la sorgente si ferma (cambio di file, pausa: la cattura loopback smette di mandare dati)
    // il segnale scende a zero con una breve dissolvenza e il DSP continua a lavorare sul silenzio, così filtri e code dei FIR
    // si spengono da soli invece di interrompersi di colpo. Quando i dati tornano si riparte con una dissolvenza in entrata.
    void Pull()
    {
        double baseRatio = inRate / outRate;
        int avail = fifoLen - (int)readPos;
        if (!primed)
        {
            if (avail < target) { ZeroIn(); return; }
            primed = true; integ = 0; fadeIn = Fade;
        }
        // regolatore PI sul riempimento della FIFO
        double err = (avail - target) / (double)target;
        integ = Math.Clamp(integ + err * 1e-4, -0.002, 0.002);
        ratioAdj = Math.Clamp(err * 2e-4 + integ, -0.003, 0.003);
        double r = baseRatio * (1 + ratioAdj);
        int need = (int)Math.Ceiling(readPos + r * Block) + 3;
        bool starving = need >= fifoLen;
        double p = readPos; int real = 0;
        for (int i = 0; i < Block; i++, p += r)
        {
            int i0 = (int)p;
            if (starving && i0 + 2 >= fifoLen) { for (int k = 0; k < 8; k++) blkIn[k][i] = 0; continue; }
            real = i + 1;
            double t = p - i0;
            int im1 = Math.Max(0, i0 - 1), i1 = i0 + 1, i2 = i0 + 2;
            for (int k = 0; k < 8; k++)
            {
                var x = fifo[k];
                double y0 = x[im1], y1 = x[i0], y2 = x[i1], y3 = x[i2];
                // Hermite (Catmull-Rom)
                double c1 = 0.5 * (y2 - y0), c2 = y0 - 2.5 * y1 + 2 * y2 - 0.5 * y3, c3 = 0.5 * (y3 - y0) + 1.5 * (y1 - y2);
                blkIn[k][i] = ((c3 * t + c2) * t + c1) * t + y1;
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
            if (lvl > 1e-3) underruns++;          // conta solo le interruzioni con audio in corso, non le pause
            fifoLen = 0; readPos = 0; primed = false;
            return;
        }
        readPos = p;
        // compatta la FIFO tenendo un campione prima per l'interpolazione
        int drop = (int)readPos - 1;
        if (drop > 4096)
        {
            for (int k = 0; k < 8; k++) Array.Copy(fifo[k], drop, fifo[k], 0, fifoLen - drop);
            fifoLen -= drop; readPos -= drop;
        }
    }

    // Rileva se l'ingresso è solo stereo (per l'upmix automatico)
    void DetectStereo()
    {
        if (Config == null || Config.Upmix != "auto" || graph == null) return;
        double front = 0, rest = 0;
        for (int i = 0; i < Block; i++) { front = Math.Max(front, Math.Max(Math.Abs(blkIn[0][i]), Math.Abs(blkIn[1][i]))); for (int k = 2; k < 8; k++) rest = Math.Max(rest, Math.Abs(blkIn[k][i])); }
        double ms = Block * 1000.0 / outRate;
        // stereo solo se gli altri canali sono silenzio digitale: i surround di un film 5.1 possono essere molto bassi ma non zero
        if (front > 0.003 && rest < 1e-5) stereoMs += ms; else if (rest >= 1e-4) stereoMs = 0;
        bool up = stereoMs >= 2000;
        if (up != graph.UpActive) { graph.UpActive = up; emit(new { ev = "upmix", active = up }); }
    }

    readonly Queue<double[]> outQ = new();   // blocchi interleaved pronti
    double[] cur; int curPos;
    public int Render(float[] dst, int frames)
    {
        int written = 0;
        lock (lk)
        {
            while (written < frames)
            {
                if (cur == null || curPos >= Block)
                {
                    Pull();
                    DetectStereo();
                    if (graph != null)
                    {
                        graph.Process(blkIn, blkOut);
                        if (oldGraph != null)
                        {
                            // dissolvenza incrociata dal vecchio grafo al nuovo: niente scatti quando cambiano preset o impostazioni
                            oldGraph.Process(blkIn, blkOld);
                            double tot = XBlocks * (double)Block;
                            for (int i = 0; i < Block; i++) { double t = Math.Min(1, (xPos + i) / tot); for (int k = 0; k < 8; k++) blkOut[k][i] = blkOld[k][i] * (1 - t) + blkOut[k][i] * t; }
                            xPos += Block; if (xPos >= tot) oldGraph = null;
                        }
                    }
                    else for (int k = 0; k < 8; k++) Array.Copy(blkIn[k], blkOut[k], Block);
                    cur ??= new double[Block * 8];
                    for (int i = 0; i < Block; i++) for (int k = 0; k < 8; k++) { double v = blkOut[k][i]; cur[i * 8 + k] = v; double a = Math.Abs(v); if (a > outPeak[k]) outPeak[k] = a; }
                    curPos = 0;
                }
                int n = Math.Min(frames - written, Block - curPos);
                for (int i = 0; i < n; i++)
                {
                    int src = (curPos + i) * 8, dst0 = (written + i) * outCh;
                    for (int c = 0; c < outCh; c++) { int m = c < outMap.Length ? outMap[c] : -1; dst[dst0 + c] = m >= 0 ? (float)Math.Clamp(cur[src + m], -1.0, 1.0) : 0f; }
                }
                curPos += n; written += n;
            }
        }
        return frames;
    }

    public object Meters()
    {
        lock (lk)
        {
            var r = new
            {
                ev = "meters",
                inp = inPeak.Select(v => Math.Round(v, 4)).ToArray(),
                outp = outPeak.Select(v => Math.Round(v, 4)).ToArray(),
                fill = fifoLen - (int)readPos, target, adj = Math.Round(ratioAdj * 1e6, 1), under = underruns,
                up = graph?.UpActive ?? false,
                latencyMs = Math.Round(((fifoLen - readPos) / Math.Max(1, inRate) + (double)Block / Math.Max(1, outRate)) * 1000 + 20, 0)
            };
            Array.Clear(inPeak, 0, 8); Array.Clear(outPeak, 0, 8);
            return r;
        }
    }

    public void Dispose() => Stop();

    sealed class OutProvider : IWaveProvider
    {
        readonly Engine e; float[] tmp = new float[0];
        public WaveFormat WaveFormat { get; }
        public OutProvider(Engine e, WaveFormat f) { this.e = e; WaveFormat = f; }
        public int Read(byte[] buffer, int offset, int count)
        {
            int ch = WaveFormat.Channels, frames = count / (4 * ch);
            if (tmp.Length < frames * ch) tmp = new float[frames * ch];
            e.Render(tmp, frames);
            Buffer.BlockCopy(tmp, 0, buffer, offset, frames * ch * 4);
            return frames * ch * 4;
        }
    }
}
