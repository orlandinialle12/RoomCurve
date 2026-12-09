# Code signing policy

RoomCurve publishes its Windows installer (`RoomCurve-Windows.exe`) from this public repository.

## Status

RoomCurve applied to the [SignPath Foundation](https://signpath.org/) open-source program on 2026-12-09. The application was not approved at this time, as the project does not yet show enough public visibility for the Foundation program. RoomCurve will reapply once it has gained broader recognition. Until then, Windows releases are unsigned.

If a future application is approved, Windows releases will use:

> Free code signing provided by [SignPath.io](https://signpath.io), certificate by [SignPath Foundation](https://signpath.org).

## Scope

- Signed: `RoomCurve-Windows.exe` (installer) and the program files it installs (`RoomCurve.exe`, `RoomCurveEngine.exe`).
- Not signed by this project: third-party software that RoomCurve only downloads from its official site at the user's request (VB-CABLE by VB-Audio).

## Source and build

- Signed files are built only by GitHub Actions (`.github/workflows/build.yml`) on GitHub-hosted runners, from a tagged commit of the public `orlandinialle12/RoomCurve` repository.
- No locally built binary is ever signed.
- The project contains no proprietary code. License: GPL-3.0.

## Team and roles

| Role | Who |
| --- | --- |
| Author, reviewer, approver | [@orlandinialle12](https://github.com/orlandinialle12) (Alessandro Orlandini) |

Every signing request is approved manually by the approver. All team members use multi-factor authentication on GitHub and SignPath.

## Privacy

RoomCurve does not send any data to the author or to third parties. It only reads the public GitHub releases API to check for updates; this can be turned off in Options. The optional phone remote works only on the local network and only with a secret code.
