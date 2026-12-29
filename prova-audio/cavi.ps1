# Solo per le macchine di prova di GitHub: installa due cavi virtuali di VB-Audio (scaricati dal sito ufficiale, firma controllata)
$ProgressPreference='SilentlyContinue'; Start-Service Audiosrv -ErrorAction SilentlyContinue
function Metti($zip,$dir){ $d="$env:TEMP\$dir"; Invoke-WebRequest $zip -OutFile "$d.zip" -UseBasicParsing; Expand-Archive "$d.zip" $d -Force
  Get-ChildItem $d -Recurse | ForEach-Object { $_.FullName }
  foreach($e in (Get-ChildItem $d -Recurse -Filter *.exe | Where-Object { $_.Name -match 'Setup' -and ($_.Name -match 'x64' -or $_.Name -match 'HiFi|Pack') })) {
    $s=Get-AuthenticodeSignature $e.FullName; "$($e.Name) firma $($s.Status)"; if($s.Status -ne 'Valid'){ continue }
    foreach($f in @($e)+@(Get-ChildItem $e.DirectoryName -Filter *.cat)){ $k=(Get-AuthenticodeSignature $f.FullName).SignerCertificate; if($k){ $st=New-Object System.Security.Cryptography.X509Certificates.X509Store('TrustedPublisher','LocalMachine'); $st.Open('ReadWrite'); $st.Add($k); $st.Close() } }
    $p=Start-Process $e.FullName -ArgumentList '-i','-h' -WorkingDirectory $e.DirectoryName -PassThru; if(-not $p.WaitForExit(90000)){ $p.Kill(); "$($e.Name) fermo" } else { "$($e.Name) uscita $($p.ExitCode)" } } }
$pg=(Invoke-WebRequest 'https://vb-audio.com/Cable/' -UseBasicParsing).Content
$l=[regex]::Matches($pg,'https://download\.vb-audio\.com/Download_CABLE/[^"'']+\.zip') | ForEach-Object { $_.Value } | Select-Object -Unique; $l
$i=0; foreach($u in ($l | Where-Object { $_ -match 'VBCABLE_Driver_Pack|HiFi|CD_Pack' })) { $i++; "== $u"; try { Metti $u "cavo$i" } catch { "errore $_" } }
Start-Sleep 8; Restart-Service Audiosrv -Force -ErrorAction SilentlyContinue; Start-Sleep 4
Get-CimInstance Win32_SoundDevice | Format-Table Name,Status
