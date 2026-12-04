// RoomCurve - motore audio. Riceve comandi JSON (una riga per comando) su stdin e risponde su stdout.
//   {"cmd":"devices"}                       -> elenco delle schede di uscita
//   {"cmd":"start","in":"<id>","out":"<id>"}  -> avvia: cattura da "in" (scheda virtuale), suona su "out" (scheda vera)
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
        try { System.Diagnostics.Process.GetCurrentProcess().PriorityClass = System.Diagnostics.ProcessPriorityClass.High; } catch { }
        var eng = new Engine(Emit);
        string lastIn = null, lastOut = null; bool want = false;
        var meterTimer = new System.Threading.Timer(_ => { try { if (eng.Running) Emit(eng.Meters()); } catch { } }, null, 100, 100);
        // se la scheda sparisce o cambia, riprova ogni 3 secondi
        var retry = new System.Threading.Timer(_ =>
        {
            if (!want || eng.Running || lastIn == null) return;
            try { eng.Start(lastIn, lastOut); } catch { }
        }, null, 3000, 3000);
        Emit(new { ev = "ready", version = "1.7.1" });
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
                    case "devices": Emit(Engine.ListDevices()); break;
                    case "start":
                        lastIn = (string)n["in"]; lastOut = (string)n["out"]; want = true;
                        try { eng.Start(lastIn, lastOut); }
                        catch (Exception ex) { Emit(new { ev = "error", msg = ex.Message }); }
                        break;
                    case "stop": want = false; eng.Stop(); break;
                    case "config":
                        var cfg = n["cfg"].Deserialize<GraphConfig>(opt);
                        eng.SetConfig(cfg); Emit(new { ev = "configured" });
                        break;
                    case "volume": eng.SetVolume((double?)n["db"] ?? 0, (bool?)n["mute"] ?? false); break;
                    case "quit": want = false; eng.Stop(); return 0;
                    default: Emit(new { ev = "error", msg = "comando sconosciuto: " + cmd }); break;
                }
            }
            catch (Exception ex) { Emit(new { ev = "error", msg = ex.Message }); }
        }
        eng.Stop();
        return 0;
    }
}
