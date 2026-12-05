# RoomCurve

**Free room correction for Windows home cinemas (2.0 / 2.1 / 5.1 / 7.1).**
Every app on the PC (VLC, YouTube, games) plays through RoomCurve and is corrected in real time.

> 🛠️ **In development.** Feedback, measurements and bug reports are very welcome: please open an
> [issue](../../issues).

*Italiano più sotto.*

## Features
- Guided 7-step calibration with measurements at up to 17 listening positions
  (one or more mics, e.g. UMIK-1 with its calibration file)
- Draggable target curves, including the cinema X-curve (SMPTE ST 202)
- Correction with parametric EQ, minimum-phase FIR or mixed-phase FIR (also fixes bass timing)
- Automatic levels and delays for each speaker
- Bass management with a crossover for each speaker, plus subwoofer delay and polarity
  optimised over all measured seats
- 1/3-octave real-time analyzer (RTA) with pink noise per channel, like on cinema processors
- Rotatable 3D view of the measurement points
- 4 presets you can switch instantly, limiter, night mode, stereo to 5.1 upmix
- Native low-latency audio engine (C#, WASAPI)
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
Windows 10/11 64-bit, a multichannel sound card connected to your amp or processor,
[VB-CABLE](https://vb-audio.com/Cable/) (free) and a USB measurement microphone (e.g. UMIK-1).

## Install
Download `RoomCurve Setup x.y.z.exe` from [Releases](../../releases) and follow `LEGGIMI.txt`.
Manual: [English](docs/RoomCurve%20Manual.pdf) · [Italiano](docs/Manuale%20RoomCurve.pdf). The program and the installer are in English and Italian.

## Build
Windows: double-click `CREA-INSTALLER.bat` (installs Node.js LTS and the .NET 8 SDK if missing).
Layout: `main.js` / `preload.js` (Electron), `app/` (interface and calibration maths),
`engine/` (C# audio engine, NAudio WASAPI).

---

## Italiano

Correzione acustica gratuita per tutto l'audio del PC Windows (2.0 / 2.1 / 5.1 / 7.1), con misure
guidate in più punti e la curva X SMPTE ST 202 come riferimento. **In fase di sviluppo:** pareri,
misure e segnalazioni di errori sono benvenuti nella sezione [Issues](../../issues).

- Calibrazione guidata in 7 passi, fino a 17 punti di misura, uno o più microfoni con file di calibrazione
- Curve obiettivo trascinabili, correzione con EQ, FIR a fase minima o a fase mista
- Livelli e ritardi automatici, incrocio per ogni cassa, allineamento del subwoofer su tutti i punti
- Analizzatore RTA a 1/3 d'ottava come sui processori cinema, vista 3D dei punti, 4 preset
- Curva per ogni cassa, grafico con tutte le casse, incroci consigliati, misura di verifica attraverso la correzione
- Curva modificabile nell'RTA, controllo di VB-CABLE mancante o guasto (codice 10)
- Il Dolby Atmos non è supportato (viene decodificato dall'amplificatore, non dal PC)

Installazione: scarica il setup da [Releases](../../releases) e leggi `LEGGIMI.txt`.
Manuale completo: [`docs/Manuale RoomCurve.pdf`](docs/Manuale%20RoomCurve.pdf). Programma e installazione in italiano e inglese.

## License / Licenza
MIT, see `LICENSE.txt`. Third-party components in `THIRD-PARTY.txt`.
VB-CABLE is not included: it is a product of VB-Audio Software.
RoomCurve is not affiliated with Dirac or Dolby.
