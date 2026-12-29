// RoomCurve - cattura dell'audio che i programmi mandano alla scheda virtuale (loopback WASAPI).
// 29-12-2026 (Mauro Ottonello: «il rumore rosa della calibrazione strappa»). Prima si usava la cattura già pronta di NAudio, che si sveglia con
// Sleep(50). Su Windows 10 (dalla 2004) e 11 un programma che non chiede il timer fine si sveglia ogni 62 ms invece che ogni 50, mentre la riserva
// d'audio con cui parte una misura era di 60 ms: restava vuota più volte al secondo e il suono si interrompeva davvero. Durante l'ascolto il
// regolatore degli orologi rimediava da solo; durante la misura la velocità resta ferma apposta, quindi lo strappo durava per tutta la misura.
// Qui ci si sveglia a ogni pacchetto di Windows (circa 10 ms), con la precedenza che Windows dà all'audio, e si conta quello che si perde.
using System.Diagnostics;
using System.Runtime.InteropServices;
using NAudio.CoreAudioApi;
using NAudio.Wave;

namespace RoomCurve;

public sealed class Cattura : IDisposable
{
    readonly MMDevice dev; AudioClient ac; Thread th; volatile bool stop; EventWaitHandle ev; bool conEvento;
    public WaveFormat WaveFormat { get; }
    public event EventHandler<WaveInEventArgs> DataAvailable;
    public event EventHandler<StoppedEventArgs> RecordingStopped;
    // per il registro: pause più lunghe tra due letture, pacchetto più grande, pezzi che Windows dichiara persi. Si azzerano a ogni misura
    double maxPausa, maxPacco; long persi; int salti; long atteso = -1; long prima;
    readonly object lk = new();
    public bool Evento => conEvento;
    public Cattura(MMDevice d) { dev = d; ac = d.AudioClient; WaveFormat = ac.MixFormat; }
    public void Azzera() { lock (lk) { maxPausa = maxPacco = 0; persi = 0; salti = 0; } }
    public (double pausa, double pacco, int salti, long persi) Conti() { lock (lk) return (maxPausa, maxPacco, salti, persi); }

    void Apri(bool evento)
    {
        const long Ms = 10000; var f = AudioClientStreamFlags.Loopback | AudioClientStreamFlags.AutoConvertPcm | AudioClientStreamFlags.SrcDefaultQuality;
        ac.Initialize(AudioClientShareMode.Shared, evento ? f | AudioClientStreamFlags.EventCallback : f, 400 * Ms, 0, WaveFormat, Guid.Empty);
        if (evento) { ev = new EventWaitHandle(false, EventResetMode.AutoReset); ac.SetEventHandle(ev.SafeWaitHandle.DangerousGetHandle()); }
        conEvento = evento;
    }
    public void StartRecording()
    {
        // non tutte le schede virtuali avvisano quando c'è un pacchetto: se non lo fanno, o Windows è vecchio, si guarda ogni pochi millisecondi
        try { Apri(true); } catch { try { ac.Dispose(); } catch { } ev?.Dispose(); ev = null; ac = dev.AudioClient; Apri(false); }
        stop = false; th = new Thread(Ciclo) { IsBackground = true, Priority = ThreadPriority.Highest, Name = "RoomCurve cattura" }; th.Start();
    }
    void Ciclo()
    {
        Exception err = null; var mm = Tempi.Audio(); var buf = new byte[0]; int ba = WaveFormat.BlockAlign, fs = WaveFormat.SampleRate;
        try
        {
            var c = ac.AudioCaptureClient; ac.Start();
            while (!stop)
            {
                if (conEvento) ev.WaitOne(10); else Thread.Sleep(4);
                if (stop) break;
                int n = 0;
                while (c.GetNextPacketSize() > 0)
                {
                    IntPtr p = c.GetBuffer(out int fr, out AudioClientBufferFlags fl, out long pos, out _);
                    if (buf.Length < n + fr * ba) Array.Resize(ref buf, (n + fr * ba) * 2);
                    if ((fl & AudioClientBufferFlags.Silent) != 0) Array.Clear(buf, n, fr * ba); else Marshal.Copy(p, buf, n, fr * ba);
                    if (atteso >= 0 && (fl & AudioClientBufferFlags.DataDiscontinuity) != 0) lock (lk) { salti++; if (pos > atteso) persi += pos - atteso; }
                    atteso = pos + fr; n += fr * ba; c.ReleaseBuffer(fr);
                }
                if (n == 0) continue;
                long t = Stopwatch.GetTimestamp(); lock (lk) { if (prima != 0) maxPausa = Math.Max(maxPausa, (t - prima) * 1000.0 / Stopwatch.Frequency); maxPacco = Math.Max(maxPacco, n / ba * 1000.0 / fs); } prima = t;
                DataAvailable?.Invoke(this, new WaveInEventArgs(buf, n));
            }
        }
        catch (Exception e) { err = e; }
        finally { try { ac.Stop(); } catch { } Tempi.Fine(mm); }
        RecordingStopped?.Invoke(this, new StoppedEventArgs(err));
    }
    public void StopRecording() { stop = true; try { ev?.Set(); } catch { } }
    public void Dispose()
    {
        StopRecording(); var t = th; th = null; if (t != null && t != Thread.CurrentThread) t.Join(2000);
        try { ac?.Dispose(); } catch { } ac = null; try { ev?.Dispose(); } catch { } ev = null;
    }
}

// precedenza e puntualità: su Windows vecchi, o fuori da Windows (prove), non succede niente
public static class Tempi
{
    [DllImport("winmm.dll")] static extern uint timeBeginPeriod(uint ms);
    [DllImport("avrt.dll", CharSet = CharSet.Unicode)] static extern IntPtr AvSetMmThreadCharacteristicsW(string task, ref uint index);
    [DllImport("avrt.dll")] static extern bool AvRevertMmThreadCharacteristics(IntPtr h);
    [DllImport("kernel32.dll")] static extern bool SetProcessInformation(IntPtr h, int cls, ref Throttle t, int size);
    [DllImport("kernel32.dll")] static extern IntPtr GetCurrentProcess();
    [StructLayout(LayoutKind.Sequential)] struct Throttle { public uint Version, ControlMask, StateMask; }
    // il motore non ha finestre: senza questo Windows 11 può metterlo tra i programmi a basso consumo e ignorare il timer fine
    public static void Processo()
    {
        try { timeBeginPeriod(1); } catch { }
        try { var t = new Throttle { Version = 1, ControlMask = 1 | 4, StateMask = 0 }; if (!SetProcessInformation(GetCurrentProcess(), 4, ref t, 12)) { t.ControlMask = 1; SetProcessInformation(GetCurrentProcess(), 4, ref t, 12); } } catch { }
    }
    // il filo che chiama questa funzione passa tra quelli dell'audio (MMCSS «Pro Audio»)
    public static IntPtr Audio() { try { uint i = 0; return AvSetMmThreadCharacteristicsW("Pro Audio", ref i); } catch { return IntPtr.Zero; } }
    public static void Fine(IntPtr h) { try { if (h != IntPtr.Zero) AvRevertMmThreadCharacteristics(h); } catch { } }
}
