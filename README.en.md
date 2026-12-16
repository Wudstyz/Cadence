<div align="center">

<img src="docs/icon-256.png" width="128" alt="Cadence icon">

# Cadence

**An exhibition control room that runs by itself: it switches everything on in the morning, off in the evening, and is operated from a tablet or a Mac.**

![Node](https://img.shields.io/badge/Node-22-lightgrey) ![Dependencies](https://img.shields.io/badge/dependencies-none-green) ![Tests](https://img.shields.io/badge/tests-60%20passing-green) ![Private license](https://img.shields.io/badge/license-private-red)

[Version française](README.md)

</div>

Cadence runs the audiovisual installation of a museum or an exhibition: **projectors, displays, PCs, players, amplifiers, power strips**. It follows the museum's opening hours, is operated from a tablet or the Mac app, can be monitored and configured remotely, and keeps going for **five months without internet**.

## Preview

| | |
|---|---|
| ![Home](docs/captures/02-accueil.jpg)<br>**Home**: Open, Close, sound, rooms | ![Sign-in](docs/captures/01-connexion.jpg)<br>**Sign-in**: 6-digit code, shuffled keypad |
| ![Devices](docs/captures/03-appareils.jpg)<br>**Devices**: each device, one by one | ![Add a device](docs/captures/09-ajouter-appareil.jpg)<br>**Add a device**: pick a tile |
| ![Scene](docs/captures/10-scene.jpg)<br>**Scenes**: each step reads like a sentence | ![Help](docs/captures/07-aide.jpg)<br>**Help**: a step-by-step guide inside the app |

## Documentation (in French)

| Document | Read online | Word |
|---|---|---|
| Full guide, with screenshots | [read](docs/sources/Cadence-guide-complet.md) | [docx](docs/Cadence-guide-complet.docx) |
| Presentation | [read](docs/sources/Cadence-presentation.md) | [docx](docs/Cadence-presentation.docx) |
| Specifications | [read](docs/sources/Cadence-cahier-des-charges.md) | [docx](docs/Cadence-cahier-des-charges.docx) |
| Technical architecture file, with diagrams | [read](docs/sources/Cadence-DAT.md) | [docx](docs/Cadence-DAT.docx) |

## What it does

- **Everything on in the morning, everything off in the evening**, on its own, following the museum calendar: hours per weekday, weekly closing day, late openings, dated exceptions (holidays, special evenings). Devices start a little before opening and stop a little after closing (adjustable).
- **Scenes and sequences**: Open, Close, Maintenance, and your own. A scene chains steps with waits (power strip first, then PCs, then projectors one by one to avoid inrush current); control per device, per zone or for the whole installation.
- **Three profiles** on tablet or Mac, over HTTPS, with a **6-digit code** typed on a keypad whose digits move after every key press (like a banking app): the **agent** presses "Open" / "Close", sets the sound level, pauses the videos; the **stage manager** controls each device and the calendar; the **technician** configures everything.
- **Preset sound levels** (Mute, Low, Normal, Loud, editable, with per-device values if needed), **video pause and resume**.
- **Workstation applications**: launched at boot in the chosen order, monitored (process, port, web page, heartbeat "ping"), restarted, then the workstation or the single device is restarted if needed (see `docs/SUPERVISION.md`, in French).
- **E-mail alerts** when a problem lasts, automatically **archived log**, NETIO **backup schedule** screen, **About** screen.
- **Power consumption** per device (measured by metering NETIO strips, otherwise estimated) and a **monthly report as CSV or PDF**, written automatically to `rapports/` at the end of each month (5-minute measurement resolution).
- **Named audit log** of every action (who, what, when, from which address), **hash-chained**: any later tampering is detected. CSV export.
- **Equipment that changes between exhibitions**: each device is marked "present" or "absent" in one tap; an absent device is ignored everywhere (scenes, alerts, measurements) but stays declared. The whole configuration (devices, scenes, calendar, settings) can be exported and re-imported, with no license to buy again. It also works with very little equipment, or none.

## Supported devices

PJLink (projectors), Samsung MDC, LG, NETIO (power strips, including arming the internal backup schedule), Windows / Linux PCs (Wake-on-LAN, shutdown, application restart), BrightSign, and any device with TCP / UDP / HTTP commands (Waves System players, amplifiers). Details, sources and **what still has to be validated on real hardware**: [docs/PROTOCOLES.md](docs/PROTOCOLES.md) (in French).

## Five months, no internet, no supervision

- **No outgoing connection**: no license check, no update, no online service.
- **Automatic restart** after a power cut: system service (restarted if it stops), no sleep, Mac restarts after power loss. If it comes back mid-day, the opening is **replayed**; a missed opening is caught up; a fully missed day switches nothing on.
- **Self-healing**: if a device does not follow the order given (tripped projector, late PC), the command is sent again, within limits (8 attempts per hour per device). A **safety net** switches everything off late in the evening if someone forgot.
- **Backup schedule** in NETIO power strips: programmed once in their web interface, armed or disarmed from Cadence.
- State is stored in a database (SQLite, WAL mode): nothing is lost in a power cut. No npm dependency: nothing to update, nothing to break.

## Safe remote access

HTTPS (generated certificate, renewed automatically, or your own), **named people identified by a 6-digit code** (scrypt-hashed, easy codes refused, one-time shuffled keypad), lockout after five failures (5, 10, 20… minutes), limited sessions, request-forgery protection, security headers, **allowed-address list** (for example the VPN network only). Remote access from the office goes through **your VPN**: Cadence opens nothing on the internet.

## Try it (no hardware)

```bash
npm test                   # 60 tests: calendar, catch-up after outages, protocols, permissions, log, reports, 150-day endurance simulation
npm run demo               # simulated devices, scenes and a sample calendar (demo administrator code: 246813)
```

Then open <https://localhost:8443> (self-signed certificate).

## Mac app

```bash
./build_app.sh             # builds build/Cadence.app (icon, embedded server and Node.js)
./make_dmg.sh              # creates build/Cadence.dmg, to hand as is to a tester
```

The app shows the interface in a window and connects either to **a server on this Mac** (it starts it itself with its embedded Node.js: **nothing to install**, Apple-silicon Mac, macOS 13+) or to **another server** (the same one as the tablets, over the network or VPN). The self-signed certificate is accepted **once, by fingerprint**, then remembered; a changed fingerprint is flagged. Plain HTTP is only allowed to this Mac.

## Windows app

```bash
NODE_WIN_ZIP=/path/node-v22.x.y-win-x64.zip ./build_windows.sh   # produces build/windows/Cadence-Setup-0.1.0.exe (+ a zip)
```

A regular **installer** (`Cadence-Setup-0.1.0.exe`, no administrator rights): Node.js 22 is included, **nothing else to install** (Windows 10 or 11, 64-bit). Cadence opens in its own window (Edge or Chrome, already present); closing the window stops the server. The installer is unsigned: Windows shows "More info" then "Run anyway" once. Built from a Mac with `brew install makensis` and the official Node "win-x64" zip. The HTTPS certificate is generated by Cadence itself (no openssl needed).

## Install on the control-room machine (24/7)

```bash
sudo ./deploy/macos/install.sh       # Mac: boot-time service, no sleep, restart after power loss
sudo ./deploy/linux/install.sh       # Linux: systemd service
.\deploy\windows\install.ps1         # Windows: scheduled task (administrator PowerShell)
```

On first start, **the first person to open the app chooses their 6-digit code and becomes the administrator** (do it right at installation, before giving the address to anyone). They then define everyone else's code and profile in Settings → Accounts. The code identifies the person and sets their profile. From the command line: `node src/cli.js adduser <name> <agent|regisseur|technicien> [code]` and `setcode <username> [code]`. No internet? Provide a local time source (the machine must keep the right time).

## Layout

```
src/        server (API, scheduling, scenes, drivers, log, reports)
src/drivers/   PJLink, Samsung, LG, NETIO, PC, BrightSign, generic device, simulated
public/     tablet interface (single page, no dependency)
mac/        Mac app (Swift, WebKit window)
deploy/     service installation (macOS, Linux, Windows)
docs/       specifications, architecture file, presentation, full guide (Word, in French), protocols
test/       tests (simulated devices, fake protocol servers)
```

## License

Proprietary, © 2026 Prestacom Audiovisuel: see [LICENSE](LICENSE).
