# RoomCurve - scarica VB-CABLE dal sito ufficiale di VB-Audio e avvia il suo setup.
# VB-CABLE non e' incluso in RoomCurve: e' un prodotto di VB-Audio Software (donationware).
# -check : esce con 0 se VB-CABLE funziona, 1 se manca, 2 se e' installato ma guasto (es. codice 10).
# -status: scrive ok / missing / broken.
param([switch]$check, [switch]$status, [string]$lang = 'it')
function T($it, $en, $de) { if ($lang -eq 'de' -and $de) { $de } elseif ($lang -eq 'en') { $en } else { $it } }
function State {
  $d = @(Get-CimInstance Win32_SoundDevice -ErrorAction SilentlyContinue | Where-Object { $_.Name -like '*VB-Audio*' -or $_.Name -like '*CABLE*' })
  if (-not $d.Count) { return 'missing' }
  if ($d | Where-Object { $_.Status -eq 'OK' -and ($_.ConfigManagerErrorCode -eq 0 -or $_.ConfigManagerErrorCode -eq $null) }) { return 'ok' }
  return 'broken'
}
function Installed { (State) -eq 'ok' }
if ($status) { Write-Output (State); exit 0 }
if ($check) { switch (State) { 'ok' { exit 0 } 'missing' { exit 1 } default { exit 2 } } }
Add-Type -AssemblyName System.Windows.Forms
function Box($msg, $icon = 'Information') { [void][System.Windows.Forms.MessageBox]::Show($msg, 'RoomCurve - VB-CABLE', 'OK', $icon) }
$st0 = State
if ($st0 -eq 'ok') { Box (T 'VB-CABLE è già installato e funziona.' 'VB-CABLE is already installed and working.' 'VB-CABLE ist bereits installiert und funktioniert.'); exit 0 }
if ($st0 -eq 'broken') { Box (T "VB-CABLE è installato ma Windows non riesce ad avviarlo (in Gestione dispositivi ha il triangolo giallo, di solito codice 10).`n`nOra lo scarico di nuovo dal sito ufficiale e apro il suo setup per reinstallarlo." "VB-CABLE is installed but Windows cannot start it (Device Manager shows a yellow triangle, usually code 10).`n`nIt will now be downloaded again from the official site and its setup opened to reinstall it." "VB-CABLE ist installiert, aber Windows kann es nicht starten (im Geräte-Manager gelbes Dreieck, meist Code 10).`n`nEs wird jetzt erneut von der offiziellen Seite heruntergeladen und sein Setup zur Neuinstallation geöffnet.") 'Warning' }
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
  Box ((T 'Non riesco a scaricare VB-CABLE. Controlla la connessione o scaricalo a mano da https://vb-audio.com/Cable/' 'Could not download VB-CABLE. Check the connection or download it from https://vb-audio.com/Cable/' 'VB-CABLE konnte nicht heruntergeladen werden. Prüfe die Verbindung oder lade es von https://vb-audio.com/Cable/ herunter.') + "`n`n" + $_.Exception.Message) 'Warning'
  exit 3
}
$name = if ([Environment]::Is64BitOperatingSystem) { 'VBCABLE_Setup_x64.exe' } else { 'VBCABLE_Setup.exe' }
$exe = Get-ChildItem $tmp -Recurse -Filter $name | Select-Object -First 1
if (-not $exe) { Box (T 'Il pacchetto di VB-CABLE non contiene il setup atteso.' 'The VB-CABLE package does not contain the expected setup.' 'Das VB-CABLE-Paket enthält nicht das erwartete Setup.') 'Warning'; exit 4 }
Box (T "Ora si apre il setup ufficiale di VB-CABLE.`n`n1. Conferma la richiesta di Windows (amministratore).`n2. Premi 'Install Driver'.`n3. Alla fine riavvia il PC." "The official VB-CABLE setup will now open.`n`n1. Confirm the Windows prompt (administrator).`n2. Press 'Install Driver'.`n3. Restart the PC when it is done." "Jetzt öffnet sich das offizielle VB-CABLE-Setup.`n`n1. Bestätige die Windows-Abfrage (Administrator).`n2. Drücke 'Install Driver'.`n3. Starte den PC danach neu.")
try { Start-Process $exe.FullName -WorkingDirectory $exe.DirectoryName -Verb RunAs -Wait }
catch { Box (T 'Installazione di VB-CABLE annullata.' 'VB-CABLE installation cancelled.' 'Installation von VB-CABLE abgebrochen.') 'Warning'; exit 5 }
if (Installed) {
  Box (T "VB-CABLE è installato.`n`nDopo il riavvio: Win+R > mmsys.cpl > CABLE Input > Configura > 5.1 Surround, poi imposta CABLE Input come predefinito (vedi la Guida di RoomCurve)." "VB-CABLE is installed.`n`nAfter restarting: Win+R > mmsys.cpl > CABLE Input > Configure > 5.1 Surround, then set CABLE Input as default (see the RoomCurve Guide)." "VB-CABLE ist installiert.`n`nNach dem Neustart: Win+R > mmsys.cpl > CABLE Input > Konfigurieren > 5.1 Surround, dann CABLE Input als Standard festlegen (siehe RoomCurve-Anleitung).")
} else {
  Box (T 'Setup di VB-CABLE chiuso. Se hai premuto Install Driver, riavvia il PC: dopo il riavvio la scheda CABLE Input compare tra i dispositivi audio.' 'VB-CABLE setup closed. If you pressed Install Driver, restart the PC: after restarting, CABLE Input appears among the audio devices.' 'VB-CABLE-Setup geschlossen. Wenn du Install Driver gedrückt hast, starte den PC neu: danach erscheint CABLE Input bei den Audiogeräten.')
}
exit 0
