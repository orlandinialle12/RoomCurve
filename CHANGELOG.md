# RoomCurve changelog

All releases in one place, newest first. Full notes (English and Italian) are on the
[Releases page](https://github.com/orlandinialle12/RoomCurve/releases).

## 3.8.4 — 2026-12-11
- Added an RPM package for Fedora and other RPM-based Linux distributions.
  Fedora users can install RoomCurve without FUSE 2 or the `--appimage-extract-and-run`
  workaround.
- Linux updates now keep the installed package format: RPM installations select the
  RPM release, AppImage installations select the AppImage, and DEB installations
  select the DEB package.

## 3.8.3 — 2026-12-11
- Added a local AI assistant powered by Ollama. Ollama must be downloaded and
  started separately; setup and model guidance are in Options.
- Added SigmaStudio export sheets for ADAU170x DSPs: 5.23 biquad coefficients,
  one file per channel, with channel delay, level, crossover, and sample-rate
  information. FIR/mixed calibration exports a PEQ approximation, not FIR data.

## 3.8.2 — 2026-12-11
- DSP off now sends audio through a true bypass; DSP on applies the selected slot's
  correction filters. Volume control and device routing remain active.
- Completed the German translation of the no-microphone room geometry, its guide,
  and dynamic messages.

## 3.8.0 — 2026-12-11
- Added a complete German interface. German can be selected in the Windows
  installer or changed later in Options; the installer selection is remembered.
- Translated the tray menu, native dialogs, phone remote, and VB-CABLE setup
  messages.

## 3.8.1 — 2026-12-11
- Refined the German translation throughout the interface, improving phrasing
  and making audio terminology more consistent.

## 3.7.9 — 2026-12-09
- Active bass (other speakers help the sub): the sub level was wrongly lowered by
  about 20 dB, because the sub + speakers sum was computed on a different scale than
  the calibrated measurements, so the bass disappeared. Save the slot again after
  updating.
- If the chosen output device is not connected, the Correction page now says
  clearly that the correction is stopped and audio is not going through RoomCurve
  (which is why Before and After sound the same).

## 3.7.8 — 2026-12-09
- The "What's new" window can always be closed: it never gets taller than the
  screen, shows at most the last 8 items (with a link to the full changelog) and
  closes with Esc. Updating from an old version used to show a list so long that
  the button was off screen.
- Automatic checks now also verify the syntax of every program file.

## 3.7.7 — 2026-12-09
- FIR correction no longer fills narrow dips in the bass (wall/floor cancellations):
  boosting them only wastes amplifier power and driver excursion. Broad dips are
  still corrected and peaks are always cut.
- Room peaks just above the speakers' crossover (e.g. 80–120 Hz) are now corrected:
  the low limit detection started the correction too high when the speaker rolls off
  below the crossover.
- The sub notes explain the numbers: how the DSP sub delay is built (left delay +
  sub alignment) and that the sub "Level" already includes the +10 dB LFE level.

## 3.7.6 — 2026-12-09
- Drop-down menus are readable on Windows (the open list was light grey on white);
  saved slots come first in the calibration menu, repeated names are numbered.
- "Copy graph" in Result › Before and after: copies the before/after graph to the
  clipboard with a small RoomCurve signature, ready for Facebook, Discord or forums.
- Stricter room score: 100 only with an almost perfect response; the calculated
  "after" score stops at 97 (the Verification measurement gives the real one).
- Clearer screens: crossovers readable in full, shorter slot names, DSP distances
  explained, the sub note on the before/after graph shows the real LFE level,
  bass decay legend moved under the graph, Simple mode is leaner on the Correction page.
- The microphone check in the Guide is ticked only when a microphone is chosen.
- Default maximum volume is now +6 dB above the calibration level (was +12).

## 3.7.5 — 2026-12-09
- Level-matched slot comparison (idea by hansbkk): on the RTA page, "Match the
  slot levels" measures pink noise with each saved slot and gives each one a small
  volume trim, so the ⇄ button compares calibrations at the same volume.
- Each profile can remember its slot (e.g. Film → all subs together,
  Music → stereo subs).
- Simpler CamillaDSP setup on Mac/Linux (ideas by Antonio): only the audio
  backends of your system are listed, with download buttons for CamillaDSP and
  BlackHole. Updated macOS "can't verify" instructions.

## 3.7.4 — 2026-12-08
- Importing measurements now also accepts the RoomCurve project file
  (`progetto-roomcurve.json`) and switches to the seating layout the measurements
  were made with, so the next measurement doesn't erase them.

## 3.7.3 — 2026-12-08
- Reliable in-app updates on Windows: the setup starts only once RoomCurve is
  fully closed and waits for every RoomCurve process to be gone.
- Settings kept safe: if `config.json` is missing or damaged, RoomCurve restores
  the latest daily backup automatically.

## 3.7.2 — 2026-12-08
- Correction strength (Gentle / Normal / Strong): below 300 Hz the correction
  always stays full; above 500 Hz "Gentle" keeps more of the speakers' own sound.
- Clearer, neutral names for per-channel bass and active bass.

## 3.7.1 — 2026-12-08
- Per-channel bass now also works on Mac and Linux via CamillaDSP.
- Moving microphone (MMM) in the pink-noise calibration: one long measurement
  per channel while you slowly move the mic around your head.

## 3.7.0 — 2026-12-08
- Per-channel bass (experimental, Windows engine): each channel
  sends its own bass to all subs and, if enabled, to the other speakers.
- Independent subs: mark each sub as left / right / centre; left channels use
  only the left subs, right channels only the right ones.
- When per-channel bass is on, it adds about 45 ms of latency to all audio.

## 3.6.13 — 2026-12-08
- CamillaDSP (Mac/Linux): the "Input channels" choice is now really saved
  (in 3.6.12 it always jumped back to 8). Thanks DavidL for the report!

## 3.6.12 — 2026-12-08
- CamillaDSP (Mac/Linux): new "Input channels" choice (2, 6 or 8) next to
  "Output channels", for 6-channel virtual devices such as BlackHole 6ch.

## 3.6.11 — 2026-12-08
- Volume fixes: the anti-clipping margin now looks only at the main speakers
  and never exceeds 6 dB; raising the profile's bass no longer lowers mids
  and treble.

## 3.6.10 — 2026-12-08
- "Convert to 5.1" rebuilt: the app detects, frequency by frequency, what is in
  the centre (the voice) and what is ambience; surrounds get only the ambience.

## 3.6.9
- "Convert to 5.1" now also works with the Music profile (and the automatic
  profile). New Discord server button in Options › Getting help.

## 3.6.8
- In-app updates on Windows work again: the setup itself closes RoomCurve,
  installs silently and reopens it. If an update ever fails, RoomCurve says
  so at the next start and offers the normal setup.
- If you have 3.6.5, 3.6.6 or 3.6.7, install this version by hand once; from
  3.6.8 on, updates from the app work by themselves.

## 3.6.7
- Better treble correction above 8 kHz (gentler, more accurate) and safer EQ:
  boosts are always wide, cuts stay precise.
- Frequency-dependent window, filters with the same shape at 44.1, 48 and
  96 kHz, and automatic clipping headroom.

## 3.6.6
- Listening profiles: "Reset" now puts bass, treble and dialogue back to
  their starting values straight away.
- Includes 3.6.5: Windows in-app updates wait for RoomCurve and its audio
  engine to close, then reopen the new version.
