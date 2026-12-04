# RoomCurve - scarica VB-CABLE dal sito ufficiale di VB-Audio e avvia il suo setup.
# VB-CABLE non e' incluso in RoomCurve: e' un prodotto di VB-Audio Software (donationware).
# -check : esce con 0 se VB-CABLE e' gia' installato, 1 se manca.
param([switch]$check, [string]$lang = 'it')
function T($it, $en) { if ($lang -eq 'en') { $en } else { $it } }
function Installed { [bool](Get-CimInstance Win32_SoundDevice -ErrorAction SilentlyContinue | Where-Object { $_.Name -like '*VB-Audio*' -or $_.Name -like '*CABLE*' }) }
if ($check) { if (Installed) { exit 0 } else { exit 1 } }
Add-Type -AssemblyName System.Windows.Forms
function Box($msg, $icon = 'Information') { [void][System.Windows.Forms.MessageBox]::Show($msg, 'RoomCurve - VB-CABLE', 'OK', $icon) }
if (Installed) { Box (T 'VB-CABLE è già installato.' 'VB-CABLE is already installed.'); exit 0 }
$tmp = Join-Path $env:TEMP 'RoomCurve-VBCABLE'
Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory $tmp -Force | Out-Null
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$url = 'https://download.vb-audio.com/Download_CABLE/VBCABLE_Driver_Pack46.zip'
try {
  $page = Invoke-WebRequest 'https://vb-audio.com/Cable/' -UseBasicParsing -TimeoutSec 20
  $m = [regex]::Match($page.Content, 'https://download\.vb-audio\.com/Download_CABLE/VBCABLE_Driver_Pack\d+\.zip')
  if ($m.Success) { $url = $m.Value }
} catch {}
try {
  Invoke-WebRequest $url -OutFile "$tmp\vbcable.zip" -UseBasicParsing -TimeoutSec 120
  Expand-Archive "$tmp\vbcable.zip" $tmp -Force
} catch {
  Box ((T 'Non riesco a scaricare VB-CABLE. Controlla la connessione o scaricalo a mano da https://vb-audio.com/Cable/' 'Could not download VB-CABLE. Check the connection or download it from https://vb-audio.com/Cable/') + "`n`n" + $_.Exception.Message) 'Warning'
  exit 3
}
$name = if ([Environment]::Is64BitOperatingSystem) { 'VBCABLE_Setup_x64.exe' } else { 'VBCABLE_Setup.exe' }
$exe = Get-ChildItem $tmp -Recurse -Filter $name | Select-Object -First 1
if (-not $exe) { Box (T 'Il pacchetto di VB-CABLE non contiene il setup atteso.' 'The VB-CABLE package does not contain the expected setup.') 'Warning'; exit 4 }
Box (T "Ora si apre il setup ufficiale di VB-CABLE.`n`n1. Conferma la richiesta di Windows (amministratore).`n2. Premi 'Install Driver'.`n3. Alla fine riavvia il PC." "The official VB-CABLE setup will now open.`n`n1. Confirm the Windows prompt (administrator).`n2. Press 'Install Driver'.`n3. Restart the PC when it is done.")
try { Start-Process $exe.FullName -WorkingDirectory $exe.DirectoryName -Verb RunAs -Wait }
catch { Box (T 'Installazione di VB-CABLE annullata.' 'VB-CABLE installation cancelled.') 'Warning'; exit 5 }
if (Installed) {
  Box (T "VB-CABLE è installato.`n`nDopo il riavvio: Win+R > mmsys.cpl > CABLE Input > Configura > 5.1 Surround, poi imposta CABLE Input come predefinito (vedi la Guida di RoomCurve)." "VB-CABLE is installed.`n`nAfter restarting: Win+R > mmsys.cpl > CABLE Input > Configure > 5.1 Surround, then set CABLE Input as default (see the RoomCurve Guide).")
} else {
  Box (T 'Setup di VB-CABLE chiuso. Se hai premuto Install Driver, riavvia il PC: dopo il riavvio la scheda CABLE Input compare tra i dispositivi audio.' 'VB-CABLE setup closed. If you pressed Install Driver, restart the PC: after restarting, CABLE Input appears among the audio devices.')
}
exit 0
