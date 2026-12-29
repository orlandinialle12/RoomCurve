// RoomCurve - motore audio. Riceve comandi JSON (una riga per comando) su stdin e risponde su stdout.
//   {"cmd":"devices"}                       -> elenco delle schede di uscita
//   {"cmd":"start","in":"<id>","out":"<id>","mode":"exclusive|asio|shared","asio":"<driver>","bitstream":"ac3|eac3|"}
//                                           -> avvia: cattura da "in" (scheda virtuale), suona su "out" (scheda vera)
//   {"cmd":"config","cfg":{...}}            -> nuova configurazione del DSP
//   {"cmd":"volume","db":0,"mute":false}
//   {"cmd":"stop"} / {"cmd":"quit"}
using System.Text.Json;
using System.Text.Json.Nodes;

namespace RoomCurve;

public static class Program
{
    static readonly object outLock = new();
    static readonly JsonSerializerOptions opt = new() { PropertyNameCaseInsensitive = true, NumberHandling = System.Text.Json.Serialization.JsonNumberHandling.AllowReadingFromString };

    static void Emit(object o)
    {
        var s = JsonSerializer.Serialize(o);
        lock (outLock) { Console.Out.WriteLine(s); Console.Out.Flush(); }
    }

    [STAThread]
    public static int Main(string[] args)
    {
        Console.InputEncoding = System.Text.Encoding.UTF8;
        Console.OutputEncoding = System.Text.Encoding.UTF8;
        if (args.Length > 0 && args[0] == "--test-bitstream") return Bitstream.SelfTest(args.Length > 1 ? args[1] : Bitstream.FindFfmpeg(), Console.WriteLine) ? 0 : 1;   // uscita codificata AC3 / E-AC-3, senza scheda audio
        if (args.Contains("--test-upmix")) return Upmixer.SelfTest(Console.WriteLine) & Engine.BypassSelfTest(Console.WriteLine) & ArtProc.SelfTest(Console.WriteLine) & SincResampler.SelfTest(Console.WriteLine) & LinkedLimiter.SelfTest(Console.WriteLine) & Graph.SpkSelfTest(Console.WriteLine) & Graph.NightSelfTest(Console.WriteLine) & StanzaFx.SelfTest(Console.WriteLine) & Engine.OutMapSelfTest(Console.WriteLine) & ClockReg.SelfTest(Console.WriteLine) & LipDelay.SelfTest(Console.WriteLine) & Engine.LipSelfTest(Console.WriteLine) & Engine.MisuraSelfTest(Console.WriteLine) ? 0 : 1;
        try { System.Diagnostics.Process.GetCurrentProcess().PriorityClass = System.Diagnostics.ProcessPriorityClass.High; } catch { }
        Tempi.Processo();
        var eng = new Engine(Emit);
        string lastIn = null, lastOut = null, lastInName = null, lastOutName = null, lastMode = "exclusive", lastAsio = null, lastBits = null; int[] lastAsioMap = null; bool want = false, lost = false;
        // tutte le operazioni sulle schede su un solo thread STA (alcuni driver ASIO lo richiedono)
        var jobs = new System.Collections.Concurrent.BlockingCollection<Action>();
        var worker = new Thread(() => { foreach (var j in jobs.GetConsumingEnumerable()) { try { j(); } catch (Exception ex) { Emit(new { ev = "error", msg = ex.Message }); } } }) { IsBackground = true };
        worker.SetApartmentState(ApartmentState.STA); worker.Start();
        eng.Post = a => jobs.Add(a);
        void Do(Action a) { var done = new ManualResetEventSlim(); jobs.Add(() => { try { a(); } finally { done.Set(); } }); done.Wait(); }
        var meterTimer = new System.Threading.Timer(_ => { try { if (eng.Running) Emit(eng.Meters()); } catch { } }, null, 100, 100);
        // se la scheda sparisce o cambia, riprova ogni 3 secondi finché la stessa scheda torna
        // (stessi slot, volume e muto: la configurazione resta quella in memoria)
        var retry = new System.Threading.Timer(_ =>
        {
            if (!want || eng.Running || lastIn == null) return;
            jobs.Add(() => { if (want && !eng.Running) try { eng.Start(lastIn, lastOut, lastMode, lastAsio, lastAsioMap, lastInName, lastOutName, strictAsio: true, bitstream: lastBits); lastIn = eng.CurrentInId ?? lastIn; lastOut = eng.CurrentOutId ?? lastOut; if (lost) { lost = false; Emit(new { ev = "info", msg = "Scheda audio ricollegata: correzione ripresa" }); } } catch { } });
        }, null, 3000, 3000);
        // alcuni driver (ASIO XMOS compreso) non segnalano lo scollegamento: il motore resterebbe
        // «attivo» ma muto. Controllo ogni secondo che la scheda scelta sia ancora presente;
        // se manca, fermo pulito e la ripresa qui sopra la riaccende quando torna.
        var watchdog = new System.Threading.Timer(_ =>
        {
            if (!want || !eng.Running || lastIn == null) return;
            if (Engine.DevicesPresent(lastIn, lastOut, lastInName, lastOutName, lastMode, lastAsio)) return;
            jobs.Add(() => { if (want && eng.Running) { lost = true; Emit(new { ev = "error", msg = "Scheda audio scollegata: aspetto che torni, poi riprendo da solo (dispositivo cambiato)" }); eng.Stop(); } });
        }, null, 1000, 1000);
        Emit(new { ev = "ready", version = (typeof(Program).Assembly.GetName().Version ?? new Version(0, 0)).ToString(3) });
        string line;
        while ((line = Console.In.ReadLine()) != null)
        {
            if (string.IsNullOrWhiteSpace(line)) continue;
            try
            {
                var n = JsonNode.Parse(line);
                var cmd = (string)n["cmd"];
                switch (cmd)
                {
                    case "devices": Do(() => Emit(Engine.ListDevices())); break;
                    case "start":
                        lastIn = (string)n["in"]; lastOut = (string)n["out"]; lastInName = (string)n["inName"]; lastOutName = (string)n["outName"]; lastMode = (string)n["mode"] ?? "exclusive"; lastAsio = (string)n["asio"]; lastAsioMap = n["asioMap"]?.Deserialize<int[]>(opt); lastBits = (string)n["bitstream"]; want = true; lost = false;
                        Do(() => { try { eng.Start(lastIn, lastOut, lastMode, lastAsio, lastAsioMap, lastInName, lastOutName, bitstream: lastBits); lastIn = eng.CurrentInId ?? lastIn; lastOut = eng.CurrentOutId ?? lastOut; } catch (Exception ex) { Emit(new { ev = "error", msg = ex.Message }); } });
                        break;
                    case "stop": want = false; lost = false; Do(eng.Stop); break;
                    case "config":
                        var cfg = n["cfg"].Deserialize<GraphConfig>(opt);
                        eng.SetConfig(cfg); Emit(new { ev = "configured" });
                        break;
                    case "volume": eng.SetVolume((double?)n["db"] ?? 0, (bool?)n["mute"] ?? false); break;
                    case "quit": want = false; Do(eng.Stop); return 0;
                    default: Emit(new { ev = "error", msg = "comando sconosciuto: " + cmd }); break;
                }
            }
            catch (Exception ex) { Emit(new { ev = "error", msg = ex.Message }); }
        }
        Do(eng.Stop);
        return 0;
    }
}
