// Prova del percorso vero su Windows: programma che suona -> CABLE Input -> motore di RoomCurve -> secondo cavo virtuale -> registrazione.
// Il segnale è un seno a 1000 Hz: ogni strappo si vede come un salto rispetto al seno previsto dai due campioni prima.
using System.Diagnostics;using System.Runtime.InteropServices;using System.Text.Json;using NAudio.CoreAudioApi;using NAudio.Wave;
static class P{
 [DllImport("winmm.dll")]static extern uint timeBeginPeriod(uint u);[DllImport("winmm.dll")]static extern uint timeEndPeriod(uint u);
 sealed class Seno:IWaveProvider{public WaveFormat WaveFormat{get;}double ph;public Seno(int fs,int ch){WaveFormat=WaveFormat.CreateIeeeFloatWaveFormat(fs,ch);}
  public int Read(byte[] b,int o,int n){var f=MemoryMarshal.Cast<byte,float>(b.AsSpan(o,n));int c=WaveFormat.Channels;for(int i=0;i+c<=f.Length;i+=c){float v=(float)(0.25*Math.Sin(ph));ph+=2*Math.PI*1000/WaveFormat.SampleRate;if(ph>2*Math.PI)ph-=2*Math.PI;for(int k=0;k<c;k++)f[i+k]=k<2?v:0;}return n;}}
 // un colpetto ogni 200 ms, zeri esatti in mezzo
 sealed class Colpi:IWaveProvider{public WaveFormat WaveFormat{get;}long n;public Colpi(int fs,int ch){WaveFormat=WaveFormat.CreateIeeeFloatWaveFormat(fs,ch);}public int Read(byte[] b,int o,int k){var f=MemoryMarshal.Cast<byte,float>(b.AsSpan(o,k));int c=WaveFormat.Channels,P=WaveFormat.SampleRate/5;for(int i=0;i+c<=f.Length;i+=c,n++){float v=n%P<4?0.4f:0;for(int j=0;j<c;j++)f[i+j]=j<2?v:0;}return k;}}
 static string Impulsi(string exe,string mode,MMDevice inn,MMDevice outD,MMDevice rec,int secs){var p=Process.Start(new ProcessStartInfo(exe){RedirectStandardInput=true,RedirectStandardOutput=true,UseShellExecute=false,CreateNoWindow=true});p.OutputDataReceived+=(s,e)=>{};p.BeginOutputReadLine();void S(object o)=>p.StandardInput.WriteLine(JsonSerializer.Serialize(o));
  S(new{cmd="config",cfg=new{layout=2,upmix="off",bmOn=false,bypass=false,measuring=false,ch=Enumerable.Range(0,13).Select(_=>new{gain=1.0}).ToArray()}});S(new{cmd="start",@in=inn.ID,@out=outD.ID,mode,asio="FlexASIO"});Thread.Sleep(1500);
  using var c=new WasapiCapture(rec);int ch=c.WaveFormat.Channels,fs=c.WaveFormat.SampleRate;var pos=new List<long>();long g=0,last=-fs;c.DataAvailable+=(s,e)=>{var f=MemoryMarshal.Cast<byte,float>(e.Buffer.AsSpan(0,e.BytesRecorded));for(int i=0;i<f.Length;i+=ch,g++)if(Math.Abs(f[i])>0.1f&&g-last>fs/20){pos.Add(g);last=g;}};
  c.StartRecording();Thread.Sleep(secs*1000);c.StopRecording();Thread.Sleep(300);S(new{cmd="quit"});if(!p.WaitForExit(4000))p.Kill();var d=new List<double>();for(int i=1;i<pos.Count;i++)d.Add((pos[i]-pos[i-1])*1000.0/fs-200);
  return $"colpetti {pos.Count}, spostati di oltre 1 ms: {d.Count(x=>Math.Abs(x)>1)} ({string.Join(" ",d.Where(x=>Math.Abs(x)>1).Take(8).Select(x=>x.ToString("0.0")))}) scarto massimo {(d.Count>0?d.Max(x=>Math.Abs(x)):0):0.00} ms";}
 static MMDevice Dev(DataFlow f,params string[] n){foreach(var d in new MMDeviceEnumerator().EnumerateAudioEndPoints(f,DeviceState.Active))if(n.All(x=>d.FriendlyName.Contains(x,StringComparison.OrdinalIgnoreCase)))return d;return null;}
 static string St(List<double> v){v.Sort();return v.Count==0?"-":$"min {v[0]:0.0}  mediana {v[v.Count/2]:0.0}  99% {v[(int)(v.Count*.99)]:0.0}  max {v[^1]:0.0}";}
 static readonly List<Process> Fat=new();static void Fatica(){var p=Process.Start(new ProcessStartInfo(Environment.ProcessPath,"fatica"){UseShellExecute=false});Fat.Add(p);}
 static void Dormi(string nome){var v=new List<double>();for(int i=0;i<80;i++){long a=Stopwatch.GetTimestamp();Thread.Sleep(50);v.Add((Stopwatch.GetTimestamp()-a)*1000.0/Stopwatch.Frequency);}Console.WriteLine($"Sleep(50) {nome}: {St(v)} ms");}
 static void Pacchetti(MMDevice d,string nome){using var c=new WasapiLoopbackCapture(d);var dt=new List<double>();var fr=new List<double>();long last=0;int ba=c.WaveFormat.BlockAlign,fs=c.WaveFormat.SampleRate;c.DataAvailable+=(s,e)=>{long n=Stopwatch.GetTimestamp();if(last!=0)dt.Add((n-last)*1000.0/Stopwatch.Frequency);last=n;fr.Add(e.BytesRecorded/(double)ba*1000/fs);};c.StartRecording();Thread.Sleep(8000);c.StopRecording();Thread.Sleep(200);Console.WriteLine($"cattura {nome} ({fs} Hz): intervallo {St(dt)} ms");Console.WriteLine($"   audio per volta {St(fr)} ms");}
 static int Main(string[] a){
  if(a.Length>0&&a[0]=="fatica"){double z=0;var th=Stopwatch.StartNew();while(true){z+=Math.Sqrt(z+1);if(th.ElapsedMilliseconds>40){Thread.Sleep(2);th.Restart();}}}
  if(a.Length>1&&a[0]=="colpi"){var q=Dev(DataFlow.Render,a[1]);var f=q.AudioClient.MixFormat;using var w=new WasapiOut(q,AudioClientShareMode.Shared,true,80);w.Init(new Colpi(f.SampleRate,f.Channels));w.Play();Thread.Sleep(Timeout.Infinite);}
  if(a.Length>4&&a[0]=="impulsi"){Console.OutputEncoding=System.Text.Encoding.UTF8;var s0=Dev(DataFlow.Render,a[1]);var o0=Dev(DataFlow.Render,a[2]);var r0=Dev(DataFlow.Capture,a[3]);if(s0==null||o0==null||r0==null){Console.WriteLine("manca un cavo");return 3;}var m0=Process.Start(new ProcessStartInfo(Environment.ProcessPath,$"colpi \"{a[1]}\""){UseShellExecute=false});Thread.Sleep(2500);
   foreach(var md in new[]{"exclusive","shared"})for(int g=0;g<4;g++)foreach(var exe in a.Skip(4))Console.WriteLine($"{Path.GetFileName(Path.GetDirectoryName(Path.GetFullPath(exe))),-10} {md,-10} giro {g+1}: {Impulsi(exe,md,s0,o0,r0,45)}");m0.Kill();return 0;}
  if(a.Length>1&&a[0]=="suona"){var q=Dev(DataFlow.Render,a[1]);var f=q.AudioClient.MixFormat;using var w=new WasapiOut(q,AudioClientShareMode.Shared,true,80);w.Init(new Seno(f.SampleRate,f.Channels));w.Play();Thread.Sleep(Timeout.Infinite);}
  Process.GetCurrentProcess().PriorityClass=ProcessPriorityClass.High;Console.OutputEncoding=System.Text.Encoding.UTF8;
  foreach(var f in new[]{DataFlow.Render,DataFlow.Capture})foreach(var d in new MMDeviceEnumerator().EnumerateAudioEndPoints(f,DeviceState.Active)){string m="?";try{var x=d.AudioClient.MixFormat;m=x.SampleRate+" Hz "+x.Channels+" ch";}catch{}Console.WriteLine($"{f}: {d.FriendlyName}  {m}");}
  Console.WriteLine("Windows "+Environment.OSVersion.Version);Dormi("com'è");
  var inn=Dev(DataFlow.Render,"CABLE Input");if(inn==null){Console.WriteLine("manca CABLE Input");return 2;}
  var wf=inn.AudioClient.MixFormat;using var play=new WasapiOut(inn,AudioClientShareMode.Shared,true,60);play.Init(new Seno(wf.SampleRate,wf.Channels));play.Play();Thread.Sleep(500);
  Pacchetti(inn,"com'è");timeBeginPeriod(1);Dormi("timer 1 ms");Pacchetti(inn,"timer 1 ms");timeEndPeriod(1);
  // percorso intero: a[0] sorgente, a[1] uscita, a[2] registrazione
  play.Stop();var src=Dev(DataFlow.Render,a[0]);var outD=Dev(DataFlow.Render,a[1]);var rec=Dev(DataFlow.Capture,a[2]);if(src==null||outD==null||rec==null){Console.WriteLine("manca un cavo");return 3;}
  using(var w0=new WasapiOut(outD,AudioClientShareMode.Shared,true,60)){w0.Init(new Seno(outD.AudioClient.MixFormat.SampleRate,outD.AudioClient.MixFormat.Channels));w0.Play();Thread.Sleep(1000);for(int g=0;g<3;g++){var (n,e,_)=Registra(rec,12);Console.WriteLine($"controllo senza motore: buchi {n} scatti {Scatti} {e}");}w0.Stop();}
  // chi suona sta in un altro processo, come il programma vero
  var me=Process.Start(new ProcessStartInfo(Environment.ProcessPath,$"suona \"{a[0]}\""){UseShellExecute=false});Thread.Sleep(2500);
  Dormi("nessun suono in questo processo");Pacchetti(src,"suona un altro processo (come con ASIO)");
  int carico=int.TryParse(Environment.GetEnvironmentVariable("CARICO"),out var cq)?cq:0;for(int i=0;i<carico;i++)Fatica();
  foreach(var mode in (Environment.GetEnvironmentVariable("MODI")??"exclusive,shared").Split(','))foreach(var exe in a.Skip(3))foreach(var meas in new[]{true,false}){
   int rov=0;var note=new List<string>();var under=0L;var N=meas?6:2;string d="";
   for(int g=0;g<N;g++){var r=Giro(exe,mode,meas,src,outD,rec,meas?9:20);if(r.n>0)rov++;under+=r.under;note.Add(r.n+(r.n>0?"("+Persi+"ms)":"")+(Scatti>0?"c"+Scatti:"")+(r.err!=null?"!"+r.err:""));if(r.d!="")d=r.d;}
   Console.WriteLine($"{Path.GetFileName(Path.GetDirectoryName(Path.GetFullPath(exe))),-10} {mode,-10} {(meas?"misura":"ascolto"),-8} rovinate {rov}/{N}  strappi {string.Join(' ',note)}  vuoti del motore {under}");if(d!="")Console.WriteLine("     "+d);}
  me.Kill();foreach(var f in Fat)f.Kill();return 0;}
 static int Scatti,Persi;static (int n,string err,int len) Registra(MMDevice rec,int secs){using var c=new WasapiCapture(rec);var x=new List<float>();int ch=c.WaveFormat.Channels,fs=c.WaveFormat.SampleRate;string err=null;
  c.DataAvailable+=(s,e)=>{var f=MemoryMarshal.Cast<byte,float>(e.Buffer.AsSpan(0,e.BytesRecorded));for(int i=0;i<f.Length;i+=ch)x.Add(f[i]);};
  c.StartRecording();Thread.Sleep(secs*1000);c.StopRecording();Thread.Sleep(300);
  double k=2*Math.Cos(2*Math.PI*1000/fs),rms=0;int n=0,last=-99999;for(int i=fs/2;i<x.Count;i++){rms+=x[i]*x[i];if(Math.Abs(x[i]-k*x[i-1]+x[i-2])>0.004){if(i-last>fs*0.005)n++;last=i;}}
  Scatti=n;var w=new List<double>();int P1=fs/1000;for(int i=fs/2;i+P1<=x.Count;i+=P1){double q=0;for(int j=0;j<P1;j++)q+=x[i+j]*x[i+j];w.Add(Math.Sqrt(q/P1));}var o=new List<double>(w);o.Sort();double med=o.Count>0?o[o.Count/2]:0;n=0;Persi=0;bool giu=false;foreach(var v in w){if(v<med*0.7){Persi++;if(!giu)n++;giu=true;}else if(v>med*0.9)giu=false;}
  if(x.Count<fs*2||Math.Sqrt(rms/x.Count)<0.02)err="nessun suono "+x.Count+" rms "+Math.Sqrt(rms/Math.Max(1,x.Count)).ToString("0.000");return(n,err,x.Count);}
 static (int n,long under,string err,string d) Giro(string exe,string mode,bool meas,MMDevice inn,MMDevice outD,MMDevice rec,int secs){
  var p=Process.Start(new ProcessStartInfo(exe){RedirectStandardInput=true,RedirectStandardOutput=true,UseShellExecute=false,CreateNoWindow=true,StandardOutputEncoding=System.Text.Encoding.UTF8});long under=0;string err=null,used="",mis="";
  p.OutputDataReceived+=(s,e)=>{if(e.Data==null)return;try{var j=JsonDocument.Parse(e.Data).RootElement;var ev=j.GetProperty("ev").GetString();if(ev=="meters"){under=j.GetProperty("under").GetInt64();if(j.TryGetProperty("mis",out var q)&&q.ValueKind==JsonValueKind.Object)mis=q.ToString();}if(ev=="error")err=j.GetProperty("msg").GetString();if(ev=="status"&&j.GetProperty("running").GetBoolean())used=j.GetProperty("output").GetProperty("mode").GetString();if(ev=="diag")Console.WriteLine("   "+e.Data);}catch{}};p.BeginOutputReadLine();
  void S(object o)=>p.StandardInput.WriteLine(JsonSerializer.Serialize(o));
  object Cfg(bool m)=>new{layout=2,upmix="off",bmOn=false,bypass=true,measuring=m,ch=Enumerable.Range(0,13).Select(_=>new{gain=1.0}).ToArray()};
  S(new{cmd="config",cfg=Cfg(false)});S(new{cmd="start",@in=inn.ID,@out=outD.ID,mode,asio="FlexASIO"});Thread.Sleep(3000);if(meas)S(new{cmd="config",cfg=Cfg(true)});Thread.Sleep(1300);   // stessi tempi della calibrazione
  long u0=under;var (n,e2,_)=Registra(rec,secs);long u1=under;string d=mis;S(new{cmd="quit"});if(!p.WaitForExit(4000))p.Kill();if(e2!=null)err=(err??"")+e2;if(used!=mode)err=(err??"")+" modo "+used;return(n,u1-u0,err,d);}
}
