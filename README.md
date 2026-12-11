# RoomCurve

**Free, open-source room correction for home theaters, hi-fi and recording studios (2.0 / 2.1 / 5.1 / 7.1): Windows, Linux and macOS.**
Every app on the PC (VLC, YouTube, games) plays through RoomCurve and is corrected in real time.

<p align="center"><img src="docs/img/en-curve.jpg" width="49%" alt="Measured response of the left and right speakers before and after correction, with the target curve"> <img src="docs/img/en-semplice.jpg" width="49%" alt="Main screen: correction running, listening profiles and room score from 78 to 99"></p>
<p align="center"><sub>Left: measurement (thin) and after correction (thick) against the target curve. Right: main screen, room score 78 → 99.</sub></p>

⭐ **If RoomCurve is useful to you, a star on GitHub (top right) helps other people find it.** / *Se ti è utile, una stella su GitHub (in alto a destra) aiuta altri a trovarlo.*

🌐 **Website / Sito: https://orlandinialle12.github.io/RoomCurve/**  
🎬 **Video (2 min): https://youtu.be/2_7ZOTZV48c**  
💬 **Discord: [https://discord.gg/nB8nzaXsCv](https://discord.gg/nB8nzaXsCv)**: chat, setup help, graphs / aiuto, grafici, novità  
💬 **Questions and ideas / Domande e idee: [GitHub Discussions](../../discussions)**  
👥 **Facebook group / Gruppo Facebook: [RoomCurve - Free Room Correction](https://www.facebook.com/groups/1474232074906003)**: questions, measurements, news / domande, misure, novità

> 🛠️ **In development.** Feedback, measurements and bug reports are very welcome: open an
> [issue](../../issues/new/choose) for bugs, or a [discussion](../../discussions) for questions and ideas.

## Download

| | |
|---|---|
| **Windows 10/11** | [RoomCurve-Windows.exe](https://github.com/orlandinialle12/RoomCurve/releases/latest/download/RoomCurve-Windows.exe) |
| **Linux** | [AppImage](https://github.com/orlandinialle12/RoomCurve/releases/latest/download/RoomCurve-Linux.AppImage) · [.deb](https://github.com/orlandinialle12/RoomCurve/releases/latest/download/RoomCurve-Linux.deb) · [Fedora .rpm](https://github.com/orlandinialle12/RoomCurve/releases/latest/download/RoomCurve-Linux.rpm) |
| **macOS** | [Apple Silicon (M1–M4)](https://github.com/orlandinialle12/RoomCurve/releases/latest/download/RoomCurve-Mac-AppleSilicon.dmg) · [Intel](https://github.com/orlandinialle12/RoomCurve/releases/latest/download/RoomCurve-Mac-Intel.dmg) |
| **Manual / Manuale** | [English](docs/RoomCurve%20Manual.pdf) · [Italiano](docs/Manuale%20RoomCurve.pdf) |

The links always download the latest version. / I link scaricano sempre l'ultima versione.

On Fedora, install the RPM with `sudo dnf install ./RoomCurve-Linux.rpm`. It does not
require the FUSE 2 compatibility library needed by the AppImage.

*Italiano più sotto.*

## Features
- Step-by-step guide from the sound card to the result, with a Simple and an Expert mode
- Automatic cable and polarity check during the first two measurements: speakers that do not play, very different levels, centre/sub or left/right swapped, inverted polarity
- No-microphone mode: draw the room, drag speakers and seat, get delays, estimated levels, ITU/Dolby angle check, room modes and crossovers by speaker type
- Room score from 0 to 100 before and after, with the result in plain words
- Before/After at the same loudness and Movies / Music / Night listening profiles (also from the tray icon)
- Errors explained in plain words, with a button for the fix; ASIO chosen automatically when the card has its own driver
- Bass, treble and dialogue per profile, automatic Movies/Music profile, VLC sync value to copy, rattle test
- Measured score after saving, score history, previous versions, saved target curves, room advice and speaker positions
- Guided calibration with measurements at up to 17 listening positions
  (one or more mics, e.g. UMIK-1 with its calibration file)
- Draggable target curves: Music (default), In-home listening, Automatic (follows your speakers' treble), flat, cinema X-curve or your own; quick bass boost / treble tilt and correction range (bass only or full range)
- Bass decay (waterfall) view, sub delay/polarity fine-tuning at the crossover, re-measure a single speaker
- Correction with parametric EQ, minimum-phase FIR or mixed-phase FIR (also fixes bass timing)
- Automatic levels and delays for each speaker
- Bass management with a crossover for each speaker, plus subwoofer delay and polarity
  optimised over all measured seats
- 1/3-octave real-time analyzer (RTA) with pink noise per channel, like on cinema processors
- Up to 6 subwoofers on separate outputs, measured one by one and optimised together (level, delay, polarity)
- Active bass: the subwoofer signal also plays from other speakers with level, delay and polarity optimised over all measured seats, for even bass between seats and a shorter boom (decay time)
- Graph of the bass at every measured point, before and after
- Bass check through the correction at every point; extra subs and active bass editable on the DSP page
- Automatic updates: notification, background download, install now or at the next start
- Optional local AI assistant via Ollama: answers questions, analyzes measurements, diagnoses audio issues, and proposes guarded preset edits for confirmation. Prompts and measurements are processed by Ollama on this PC
- Seating layouts: armchair, sofa, double bed, single bed, desk/studio (near field), multi-row room; 2.0 to 7.1
- Pink noise calibration (like cinema calibration tools): 1/3-octave average over several mic positions, EQ towards the target curve on top of the sweep correction, check and refine
- Rotatable 3D view of the measurement points
- 4 renamable slots with instant ⇄ comparison, limiter, night mode, fuller sound at low volume, stereo to 5.1 upmix (voice to centre and/or ambience)
- Phone remote over Wi-Fi with QR code, maximum volume limit, keyboard shortcuts, clip lights
- Native low-latency audio engine on Windows (C#): output in WASAPI exclusive mode (default, bypasses the Windows mixer), ASIO, or WASAPI shared; on Linux and macOS the sound runs through [CamillaDSP](https://github.com/HEnquist/camilladsp), driven by RoomCurve
- English and Italian interface; checks GitHub for new versions at startup
- REW link: send measurements to REW, import measurements from REW (open REW or WAV files)
- Export filters for other programs: FIR WAV (JRiver, Roon, HQPlayer), Equalizer APO, CamillaDSP, REW PEQ, miniDSP biquads
- If VB-CABLE is missing, the installer can download it from the official VB-Audio site
- Target curve for each speaker, one graph with all speakers (before / after), recommended crossovers from your measurements
- Verification measurement through the correction, to compare the real result with the calculated one
- Editable target curve in the RTA (drag the points)
- Detects a missing or broken VB-CABLE (code 10) and offers to reinstall it

**Not supported:** Dolby Atmos. Atmos leaves the PC as a bitstream and is decoded by the AVR,
and Windows virtual cables carry at most 8 channels.

## Requirements
A multichannel sound card connected to your amp or processor and a USB measurement microphone (e.g. UMIK-1), plus:
- **Windows 10/11 64-bit:** [VB-CABLE](https://vb-audio.com/Cable/) (free). Optional: CamillaDSP instead of the built-in engine.
- **Linux:** PulseAudio or PipeWire (`pactl`) and [CamillaDSP 4](https://github.com/HEnquist/camilladsp/releases)
  (`camilladsp-linux-pulseaudio-amd64`). RoomCurve creates the 8-channel virtual device "RoomCurve" by itself.
- **macOS:** [BlackHole 16ch](https://existential.audio/blackhole/) (free) and CamillaDSP 4 (`camilladsp-macos-…`).
- **Optional AI assistant:** [Ollama](https://ollama.com/download) and a locally installed chat model; no cloud API key is used.

## Install
From [Releases](../../releases): `RoomCurve-Windows.exe` (Windows), `RoomCurve-Linux.AppImage`, `RoomCurve-Linux.deb`, or `RoomCurve-Linux.rpm` (Linux; Fedora users can use the RPM to avoid the AppImage FUSE 2 dependency),
`RoomCurve-Mac-AppleSilicon.dmg` / `RoomCurve-Mac-Intel.dmg` (macOS).
On Linux and macOS put the `camilladsp` program in your home folder or in the PATH (or choose it in Correction),
pick the real sound card as output and press *Start the correction*.
To use the optional AI assistant, install and start Ollama, install a chat model from its library, then open
**AI assistant** in RoomCurve and refresh the model list. Questions, relevant excerpts from the complete user manuals,
and selected measurement summaries are sent only to Ollama on this computer; suggested preset edits require your confirmation.
Recommended model: `qwen3:4b` (about a 2.5 GB download; 8 GB RAM recommended). Install it with `ollama pull qwen3:4b`.
For powerful PCs, `qwen3:8b` is another option. RoomCurve selects `qwen3:4b` by default when installed, but you can choose any installed model.
The Mac build has no paid Apple signature, so macOS says it "can't verify" RoomCurve. The first time: click *Done*, then System Settings > Privacy & Security > *Open Anyway*; or run once in Terminal: `sudo xattr -cr /Applications/RoomCurve.app` (do the same for the `camilladsp` file if macOS blocks it).
Manual: [English](docs/RoomCurve%20Manual.pdf) · [Italiano](docs/Manuale%20RoomCurve.pdf). The program and the installer are in English and Italian.

## How it is built
| Part | What it does | Runs on the audio in real time? |
|---|---|---|
| `main.js`, `preload.js` | Electron window, tray, files, starts the audio engine | no |
| `app/dsp.js` | **the only place** where filter coefficients, crossovers and mix matrices are calculated | no |
| `app/calmath.js`, `app/calui.js`, `app/rta.js` | sweeps, impulse responses, FFT, filter design, graphs (calibration maths) | no |
| `engine/*.cs` | Windows audio engine (NAudio WASAPI): runs the biquads/FIR it receives from `dsp.js` | **yes** |
| `app/camilla.js`, `app/camengine.js` | translate the same configuration for CamillaDSP and drive it over its websocket | no (CamillaDSP does) |

The JavaScript only does maths for calibration and graphs: the audio itself never runs through JS.
Both engines receive the same coefficients, so the graphs show exactly what you hear.
`npm test` checks the filter formulas and the CamillaDSP translation; on GitHub the CamillaDSP
configurations are also validated with the real `camilladsp --check` at every change.

## Build
Windows: double-click `CREA-INSTALLER.bat` (installs Node.js LTS and the .NET 8 SDK if missing).
Linux: `npm install && npm run build:linux` · macOS: `npm install && npm run build:mac`.
The Linux and macOS packages are also built automatically by GitHub Actions for every release.

---

## Italiano

Correzione acustica gratuita per tutto l'audio del PC (2.0 / 2.1 / 5.1 / 7.1), su Windows, Linux e macOS, con misure
guidate in più punti (o, senza microfono, dalla pianta della stanza). **In fase di sviluppo:** pareri,
misure e segnalazioni di errori sono benvenuti nella sezione [Issues](../../issues).

- Guida passo passo dalla scheda audio al risultato, con modalità Semplice ed Esperto
- Controllo automatico di cavi e fase durante le prime due misure: casse che non suonano, volumi molto diversi, centrale/sub o sinistra/destra scambiati, fase invertita
- Modalità senza microfono: disegni la stanza, trascini casse e posto, ottieni ritardi, livelli stimati, controllo degli angoli ITU/Dolby, risonanze e incroci per tipo di cassa
- Voto della stanza da 0 a 100 prima e dopo, con il risultato spiegato in parole semplici
- Prima/Dopo allo stesso volume e profili Film / Musica / Notte (anche dall'icona vicino all'orologio)
- Errori spiegati con il pulsante per risolverli; ASIO scelto da solo se la scheda ha il suo driver
- Bassi, alti e dialoghi per profilo, profilo automatico Film/Musica, sincronia per VLC da copiare, test delle vibrazioni
- Voto misurato dopo il salvataggio, storico dei voti, versioni precedenti, curve salvate, consigli per la stanza e posizione delle casse
- Calibrazione guidata, fino a 17 punti di misura, uno o più microfoni con file di calibrazione
- Curve obiettivo trascinabili, correzione con EQ, FIR a fase minima o a fase mista
- Livelli e ritardi automatici, incrocio per ogni cassa, allineamento del subwoofer su tutti i punti
- Analizzatore RTA a 1/3 d'ottava, vista 3D dei punti, 4 slot rinominabili con confronto ⇄ immediato
- Curve Musica (predefinita), Da ascolto in casa, Automatica, piatta, curva X o la tua; decadimento dei bassi e ritocco del sub all'incrocio
- Telecomando dal telefono con codice QR, volume massimo, tasti rapidi, spie di saturazione, volume basso più pieno
- Fino a 6 subwoofer su uscite separate, misurati uno alla volta e ottimizzati insieme (livello, ritardo, polarità)
- Bassi attivi: il segnale del sub esce anche da altre casse con livello, ritardo e polarità calcolati su tutti i punti, per bassi uguali tra i posti e un rimbombo più corto
- Grafico dei bassi in tutti i punti misurati, prima e dopo
- Verifica dei bassi attraverso la correzione in ogni punto; sub in più e bassi attivi modificabili nella pagina DSP
- Aggiornamenti automatici: avviso, download in sottofondo, installazione subito o al prossimo avvio
- Assistente IA locale opzionale tramite Ollama: risponde alle domande, analizza le misure, aiuta a diagnosticare problemi audio e propone modifiche al preset da confermare; RoomCurve invia i dati solo a Ollama sul PC
- Disposizioni: poltrona, divano, letto matrimoniale, letto singolo, scrivania/studio, sala a più file; da 2.0 a 7.1
- Calibrazione con rumore rosa come nei cinema: media in terzi d'ottava in più posizioni, EQ verso la curva sopra la correzione dello sweep, controllo e ritocco
- Curva per ogni cassa, grafico con tutte le casse, incroci consigliati, misura di verifica attraverso la correzione
- Curva modificabile nell'RTA, controllo di VB-CABLE mancante o guasto (codice 10)
- Su Windows usa il suo motore audio (C#), con uscita WASAPI esclusiva (predefinita, salta il mixer di Windows), ASIO o condivisa; su Linux e macOS il suono passa da [CamillaDSP](https://github.com/HEnquist/camilladsp), comandato da RoomCurve con gli stessi filtri
- Il JavaScript fa solo i calcoli della calibrazione e i grafici: l'audio non passa mai dal JS
- Il Dolby Atmos non è supportato (viene decodificato dall'amplificatore, non dal PC)

Installazione: scarica da [Releases](../../releases) il setup per Windows (poi leggi `LEGGIMI.txt`),
l'AppImage, il .deb o il .rpm per Linux (su Fedora puoi usare il pacchetto RPM per evitare la dipendenza FUSE 2 dell'AppImage),
il .dmg per Mac. Su Linux e Mac serve anche il programma `camilladsp` (versione 4)
nella cartella home o nel PATH; su Mac anche BlackHole 16ch.
Per usare l'assistente IA opzionale, installa e avvia Ollama, installa un modello chat dalla sua libreria e poi apri
**Assistente IA** in RoomCurve e aggiorna l'elenco. Domande, passaggi pertinenti dei manuali completi e riepiloghi delle misure vengono inviati solo a
Ollama sullo stesso computer; le modifiche proposte al preset richiedono la tua conferma.
Modello consigliato: `qwen3:4b` (download circa 2,5 GB; consigliati 8 GB di RAM). Installalo con `ollama pull qwen3:4b`.
Su PC potenti puoi scegliere `qwen3:8b`. RoomCurve seleziona `qwen3:4b` se installato, ma puoi scegliere liberamente qualsiasi modello installato.
Manuale completo: [`docs/Manuale RoomCurve.pdf`](docs/Manuale%20RoomCurve.pdf). Programma e installazione in italiano e inglese.

## License / Licenza
GPL-3.0-or-later (from version 3.6.2; earlier versions were MIT), see `LICENSE.txt`. Copyright (C) 2026 orlandinialle12 and RoomCurve contributors. You can use, change and share RoomCurve; anyone who distributes a modified version must publish its source code under the same licence. / Puoi usare, modificare e condividere RoomCurve; chi distribuisce una versione modificata deve pubblicarne il codice con la stessa licenza. Third-party components in `THIRD-PARTY.txt`.
VB-CABLE is not included: it is a product of VB-Audio Software.
RoomCurve is not affiliated with Dirac or Dolby.

## Code signing

Windows releases are being prepared for free code signing by SignPath Foundation. See the [code signing policy](CODE_SIGNING_POLICY.md).
