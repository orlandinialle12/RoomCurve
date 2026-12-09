# RoomCurve changelog

All releases in one place, newest first. Full notes (English and Italian) are on the
[Releases page](https://github.com/orlandinialle12/RoomCurve/releases).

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
- Per-channel bass (ART-like) now also works on Mac and Linux via CamillaDSP.
- Moving microphone (MMM) in the pink-noise calibration: one long measurement
  per channel while you slowly move the mic around your head.

## 3.7.0 — 2026-12-08
- Per-channel bass, like Dirac ART (experimental, Windows engine): each channel
  sends its own bass to all subs and, if enabled, to the other speakers.
- Independent subs: mark each sub as left / right / centre; left channels use
  only the left subs, right channels only the right ones.
- Adds about 45 ms of latency to all audio.

## 3.6.13 — 2026-12-08
- CamillaDSP (Mac/Linux): the "Input channels" choice is now really saved
  (in 3.6.12 it always jumped back to 8). Thanks DavidL for the report!

## 3.6.12 — 2026-12-08
- CamillaDSP (Mac/Linux): new "Input channels" choice (2, 6 or 8) next to
  "Output channels", for 6-channel virtual devices such as BlackHole 6ch.
- Also includes 3.6.11 (volume fixes) and 3.6.10 (new 5.1 upmix).

## 3.6.11 — 2026-12-08
- Volume fixes: the anti-clipping margin now looks only at the main speakers
  and never exceeds 6 dB; raising the profile's bass no longer lowers mids
  and treble.

## 3.6.10 — 2026-12-08
- Upmix to 5.1 rebuilt: the app detects, frequency by frequency, what is in
  the centre (the voice) and what is ambience; surrounds get only the ambience.

## 3.6.9
- "Upmix to 5.1" now also works with the Music profile (and the automatic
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
