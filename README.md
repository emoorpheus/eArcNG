<p align="center">
  <img src="app/largeIcon.png" width="120" height="120" alt="eArcNG Logo" />
</p>

<h1 align="center">eArcNG for LG webOS</h1>

<p align="center">
  <b>Real eARC/ARC soundbar volume on LG webOS Smart TVs (HDMI-CEC)</b><br>
  System LG volume indicator (QML patch) or floating OLED-friendly overlay — always showing the true value reported by your soundbar.
</p>

<p align="center">
  <a href="https://github.com/emoorpheus/eArcNG/releases/latest"><img src="https://img.shields.io/github/v/release/emoorpheus/eArcNG?style=flat-square&color=0EA5E9" alt="Latest Release" /></a>
  <img src="https://img.shields.io/badge/webOS-10.x%20tested%20%7C%2011.x%20untested-brightgreen.svg?style=flat-square" alt="Supported webOS" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg?style=flat-square" alt="License" /></a>
  <img src="https://img.shields.io/badge/lang-English%20%7C%20%D0%A0%D1%83%D1%81%D1%81%D0%BA%D0%B8%D0%B9-orange.svg?style=flat-square" alt="Languages" />
</p>

<p align="center">
  <a href="README.ru.md"><b>🇷🇺 Читать документацию на русском языке</b></a>
</p>

---

## Contents

- [Overview](#overview)
- [Features](#features)
- [Why Native Is Faster and More Accurate](#why-native-is-faster-and-more-accurate)
- [How `ui native` Works](#how-ui-native-works)
- [Architecture](#architecture)
- [TV Power-On & Autostart](#tv-power-on--autostart)
- [Repository layout](#repository-layout)
- [Requirements](#requirements)
- [Step 0. Check the TV (changes nothing)](#step-0-check-the-tv-changes-nothing)
- [Step 1. Dry Run (installs nothing)](#step-1-dry-run-installs-nothing)
- [Step 2. Scale Calibration](#step-2-scale-calibration)
- [Step 3. Install (overlay)](#step-3-install-overlay)
- [Install from Homebrew Channel (1.1.0)](#install-from-homebrew-channel-110)
- [Step 4. System Indicator (`ui native`, webOS ≤ 10.x)](#step-4-system-indicator-ui-native-webos--10x)
- [Step 5. Overlay Settings](#step-5-overlay-settings)
- [Settings Screen](#settings-screen)
- [Language](#language)
- [Troubleshooting](#troubleshooting)
- [Report a Problem](#report-a-problem)
- [Uninstall](#uninstall)
- [Tests (no TV needed)](#tests-no-tv-needed)
- [Limitations](#limitations)
- [Credits & License](#credits--license)

---

## Overview

eArcNG (NG: Next-Gen) combines two MIT-licensed projects:

* [trk501/lg-soundbar-volume-osd](https://github.com/trk501/lg-soundbar-volume-osd): the CEC logic
  (`50:7A:xx` <Report Audio Status>, fast-tap guard via `05:45`) and the **QML patch of the system volume
  indicator** (webOS ≤ 10.x).
* [Nikolay1243/Webos-EARC-Volume-Overlay](https://github.com/Nikolay1243/Webos-EARC-Volume-Overlay):
  a transparent overlay window that does not take focus. eArcNG has its own app built on this technique
  (**eArcNG**, `com.github.emoorpheus.earcng`); Nikolay1243's app is not needed (without eARC volume its
  `watcher.js` shows the **TV's key-press counter**).

Only the value the soundbar itself reported over CEC is shown. There are two display modes:

| mode | where it works | what it looks like |
|------|----------------|--------------------|
| `ui native` (recommended on webOS ≤ 10.x) | QML compositor: `StarfishVolume.qml` exists | the **system** LG indicator: number and bar instead of "+/−", shows and hides by itself with native timings |
| `ui overlay` (default) | any firmware where the overlay app runs (webOS 11.x with Flutter not tested yet) | a separate overlay window: badge, pill or ring next to the native "+/−" column |

Tested (owner's field test): LG OLED65M59LA (webOS 25 = 10.3.0, QML, Python 3.10.13 on the TV) +
Sony HT-A8000 (eARC, logical address 5, reports volume 0…100 1:1). Both modes: numbers match the soundbar,
changes made from the Sony app are shown too; in `ui native` the system indicator shows the real number and bar
right on key press, with native timings.

### Compatibility

| Firmware | `ui native` | `ui overlay` | Status |
|---|---|---|---|
| webOS 10.x with QML compositor (webOS 25 = 10.3.0) | Yes | Yes | **Verified** on LG OLED65M59LA (10.3.0) with Sony HT-A8000; other 10.x TVs untested (trk501 reports 10.3.1 and 10.3.2 working) |
| Older webOS with QML | Expected: the patch is verified before mounting, `check` tells | Expected | Untested |
| webOS 11.x (Flutter, no QML) | Not applicable | Expected | Untested |

Details and per-release checks: [Limitations](#limitations), [docs/verification-log.md](docs/verification-log.md).

---

## Features

* **`ui native`**: the real number in the system indicator (trk501's method, own code). No second window, no
  app-launch delay: the indicator appears immediately on key press and hides as usual.
  Switch: `./tools/earcng.sh root@TV ui native`, back: `ui overlay`.
* **Indicator choice on the TV**: System / Overlay buttons on the settings screen switch between `ui native` and
  `ui overlay`. The second press confirms (the TV interface restarts: open apps close, the screen may go black for
  ~15 s), then the settings screen opens again by itself and shows the result ("Done: the system indicator is
  on"); shown only when the bridge is running and the firmware has the QML compositor
  (see [Settings screen](#settings-screen)).
* **Own app eArcNG** (`com.github.emoorpheus.earcng`, with an icon in the app list): `install` builds its package
  on the TV and installs it with the system installer (`appInstallService`), no Homebrew Channel listing needed.
  It shows the overlay and the settings screen.
* **Install from Homebrew Channel** (1.1.0): add the eArcNG repository to Homebrew Channel, install the app there
  and press **Install** on its settings screen: the app package carries the backend
  (see [Install from Homebrew Channel](#install-from-homebrew-channel-110)).
* **Second volume source** (1.1.0, `--arc-source`): when the CEC bus brings no `50:7A` (no `/dev/cec*`, no
  access, the bus is silent), the bridge asks the TV's eARC service
  `luna://com.webos.service.eim/getArcVolume` (Nikolay1243's idea from v1.4.0). It is the soundbar's value as the TV
  knows it, not the TV's key-press counter.
* **Settings screen** in the eArcNG app: a status ring, one Enable/Disable button and Test, almost no text. Black
  background for OLED, details only when something is wrong, version and project link at the bottom. **English or
  Russian, following the TV language** (see [Language](#language)).
* **Overlay** (`ui overlay`): default look `badge` (Ø96 px circle left of the native ARC column, vertically
  centered), colors and shadow taken from the native indicator's metrics. It hides **1500 ms after the last key
  press** (like the native one; the bridge passes the key time `kt`), fade 150 ms; when it appears (cold app launch:
  on OLED65M59LA the window reached the screen ~0.5–1.5 s after the press), it stays the full 1500 ms from its first
  frame on screen.
* `--keepalive N` (experimental): the hidden overlay window lives N more seconds, so the next appearance needs no
  cold app launch.
* Native-mode safeguards: the patch is verified before mounting, rollback if the UI fails, CEC feedback guard
  and `setVolume` rejection guard; TV and soundbar mute are never touched.
* **`report`**: one command collects everything a GitHub issue needs (model, firmware, check, status, log; no TV
  address), and there is an issue form for it (see [Report a problem](#report-a-problem)).

<table align="center" width="100%">
  <tr>
    <td width="50%" align="center"><b>System Indicator (<code>ui native</code>)</b></td>
    <td width="50%" align="center"><b>Overlay Badge (<code>ui overlay</code>)</b></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/native.jpg" width="100%" alt="System indicator (ui native) on OLED65M59LA" /></td>
    <td align="center"><img src="docs/badge.jpg" width="100%" alt="Overlay badge: 22, 100 on a light background, mute" /></td>
  </tr>
  <tr>
    <td align="center"><i>The LG indicator shows the soundbar's volume (here 1) over the eArcNG settings screen; captured on OLED65M59LA</i></td>
    <td align="center"><i>badge: 22, 100 on a light background, mute; right: mock-up of the native ARC column</i></td>
  </tr>
</table>

---

## Why Native Is Faster and More Accurate

Measured from overlay-mode telemetry on this TV (`tests/fixtures/overlay-telemetry-m59la.log`):

* remote key press → TV frame `05:44` ≈ 100 ms; `05:44` → soundbar reply `7A` ≈ 157 ms (up to ~400 ms while
  holding; the soundbar skips some replies);
* every TV frame `05:44` = exactly ±1 on the soundbar (hold 16→27 = 11 frames, 26→11 = 15);
* after release the TV sends 1–2 more repeats ~250 ms apart.

The overlay is a separate web app: every appearance after hiding is an app launch, so it appears later than the
native "+/−". The system indicator appears on key press by itself, without launching anything. Its number
updates when the soundbar reply arrives (~0.25 s after the press); until then the previous real value is shown.

---

## How `ui native` Works

```
 Remote ─ Vol± ─► TV: counter +1 (cause volumeUp) ──► system indicator appears (patch: does NOT take this number)
                  TV ─ 05:44 ─► Sony ─ 50:7A:xx ─► cec_volume_bridge.py
                                                       │ luna audio/master/setVolume {"volume": xx}
                                                       ▼
                  TV: counter = xx (cause setVolume) ─► indicator shows xx (real volume)
```

`backend/native-osd.sh apply` does the same as trk501's `60-volume-osd`: copies `StarfishVolume.qml` and
`StarfishVolumeView.qml` to `/tmp/cec-volume-qml`, applies its `sed` replacements and attaches the copies with
`mount --bind` (firmware files are not modified; after a reboot without the hook the original is back), then
restarts `surface-manager` (the screen goes dark for a few seconds). Replacements:

1. `exterior && !syncable` → `false`: number and bar are shown for ARC too, the "+/−" arrows go away;
2. the indicator shows `shownVolume` instead of the TV's live counter;
3. for an external output `shownVolume` only accepts values not caused by key presses (`cause` ≠
   `volumeUp/volumeDown`), i.e. the ones set by the bridge.

Bridge rules (as in trk501's `cec-sync.py`):

* after a key press: always `setVolume` (the TV counted the same value itself, but the indicator only takes
  `cause setVolume`);
* without a key press (Sony app, soundbar remote): only if the TV counter differs;
* TV or soundbar muted: touch nothing (`setVolume` would unmute); the skipped value is set right after unmute;
* until the `getVolume` subscription has reported the TV state: show the overlay.

Safeguards:

* the patch is mounted only if **all** replacements matched exactly as expected (trk501's check), otherwise
  `native OSD: not applicable - <reason>` and nothing changes (this is what happens after a firmware update);
* if `surface-manager` does not come back after the restart: unmount, restart, write the `no-native` file
  (no more attempts at boot), the overlay stays;
* feedback: if the TV answers `setVolume` 3 times in a row with volume frames to the soundbar (`05:44`/`05:73`)
  while the remote was untouched for ≥ 1.5 s, sync is switched off, the stock indicator is restored, `no-native`;
  the same after 3 `setVolume` rejections in a row;
* trk501 is active or the QML files are already mounted by someone else: hands off.

At boot the `48-cec-volume-bridge` hook runs `native-osd.sh apply --defer` in the background. If the TV is on the
home screen or launcher, the patch is applied right away; if a user app or HDMI input (e.g. a console on `hdmi3`) is
already active, `surface-manager` is **not** restarted so your app/HDMI input is never kicked back to the desktop —
the overlay shows real volume meanwhile, and the QML patch is applied automatically once you return to the home
screen / launcher (idle for 10 s) or enter standby. If you only use `ui native` and never want the overlay to appear
while waiting for the patch, pass `--no-overlay-fallback` (`earcng.sh <TV> args --no-overlay-fallback`). If a
foreground app/HDMI input was active during an explicit `apply`/`revert`, `native-osd.sh` restores it via
`applicationManager/launch` afterwards (never while in standby). Right after `native-osd.sh apply` (or `revert`)
completes, it notifies the bridge via `SIGUSR1` for immediate patch re-check and baseline volume sync (without
waiting up to 5 s).

---

## Architecture

```
 LG remote ── Vol± ──► LG CEC stack ── 05:44:41/42/43 ──►  Sony HT-A8000 (logical address 5)
     │                    │                                    │
     │ /dev/input/event*  │ /var/log/cecmessages (in batches)  │ 50:7A:xx  <Report Audio Status>
     │ (read-only)        │ /dev/cec0 (MONITOR, real time)    ◄┘ (bit7 = mute, 0..100)
     ▼                    ▼
 ┌────────────── cec_volume_bridge.py (root, init.d hook 48-cec-volume-bridge) ─────────────┐
 │ InputWatcher  Vol± pressed/released (evdev, no grab)                                     │
 │ CecBus        /dev/cec0 monitor + 05:45 "tap guard" + 05:71 final query                  │
 │ LogFollower   inotify on /var/log/cecmessages (fallback, rotation/truncation)            │
 │ EimPoller     --arc-source auto|eim: eim/getArcVolume while the bus brings no 50:7A      │
 │ AudioSubscriber  soundOutput, volume, muteStatus from audio/getVolume (PTY)              │
 │ Hub           dedup · 0/100 limit · hold · scale/max/offset · key-press time             │
 │ NativeSink    ui native: audio setVolume (one in flight, latest wins)                    │
 │ Publisher     ui overlay: applicationManager/launch (one in flight, latest wins)         │
 └──────────────┬───────────────────────────────────────────────┬───────────────────────────┘
                │ luna audio/master/setVolume                   │ luna applicationManager/launch
                ▼                                               ▼ {"src":"cec","volume":22,"kt":…,"ttl":1500,"fade":150,…}
   system indicator (QML patch)                           eArcNG app com.github.emoorpheus.earcng (FLOATING, no focus)
```

Tap guard (trk501's idea): the TV sends `05:44:41`/`42` (pressed). If the key is released before the TV sends
`05:45`, the soundbar keeps "holding" the key and runs several steps further. The bridge sees the physical release
via evdev and sends `05:45` immediately. If the key is held longer than 0.35 s, it is a hold: the bridge does not
interfere. 0.6 s after a series of presses the bridge sends `05:71` <Give Audio Status> and gets a final value.

---

## TV Power-On & Autostart

eArcNG runs its background daemon automatically on rooted LG webOS TVs; behavior differs between warm wake and
cold boot:

| Power transition | Autostart mechanism | Observed timing & behavior |
|------------------|---------------------|----------------------------|
| **Warm wake** (Quick Start+ ON / Active Standby → Active) | Daemon and QML bind-mounts stay resident in memory during Active Standby | **Immediate (0 s delay)**, no UI restart. Verified on LG OLED65M59LA (webOS 10.3.0) with remote standby and Wake-on-LAN |
| **Cold boot** (full power-on, reboot, unplug, or Quick Start+ OFF) | Homebrew Channel `init.d` hook `/var/lib/webosbrew/init.d/48-cec-volume-bridge` | Starts earlier in `init.d` (before slow `50-*` hooks; previously `95-cec-volume-bridge` started 34–39 s after boot on OLED65M59LA). In `ui native`, the hook runs `native-osd.sh apply --defer`: if an app or HDMI input (e.g. PS5) is already active, `surface-manager` is **not** restarted (overlay runs meanwhile unless `--no-overlay-fallback` is set) and the patch waits until you return to the home screen / launcher (10 s idle) or enter standby |
| **Non-rooted webOS TV** | Not supported | Standard third-party webOS apps have no public boot-autostart API and cannot access `/dev/cec*`, `/dev/input/event*`, `/var/log/cecmessages`, or system QML |

### Requirements & Tradeoffs

* **Root & Homebrew Channel**: `/var/lib/webosbrew/init.d/` is the sanctioned persistent boot hook on rooted webOS
  TVs. eArcNG never modifies read-only firmware files (`squashfs`), so earlier pre-UI startup is intentionally not
  attempted.
* **Recommended TV settings**: enable **SIMPLINK (HDMI-CEC)** and **Quick Start+** (General → System → Additional
  Settings) so everyday power-on uses warm wake with zero startup delay and no `surface-manager` restart.
* **Web app lifecycle**: the `com.github.emoorpheus.earcng` web app is not launched at boot (opening it without
  volume parameters shows the settings screen). In `ui overlay` mode, the daemon launches it on demand via
  `luna://com.webos.applicationManager/launch`.
* **Resume & reconnect resilience**: when `soundOutput` returns to ARC (e.g. after wake or switching inputs), the
  bridge schedules a fresh `05:71` `<Give Audio Status>` query for a new baseline; when no remote input devices are
  open yet (cold boot / Bluetooth reconnect), `InputWatcher` rescans `/dev/input/event*` every 5 s instead of 30 s.
  Deep Suspend-to-RAM (STR) firmware variants have not been tested on a TV yet.
* **Kill switch**: `touch /home/root/cec-volume/disable` (or **Disable** on the settings screen) prevents the boot
  hook from starting the bridge.

---

## Repository layout

```
backend/cec_volume_bridge.py   backend (Python 3.6+, stdlib only); --probe, --print-config, --replay
backend/native-osd.sh          QML patch of the system indicator: check|apply|revert|status (POSIX sh)
backend/48-cec-volume-bridge   Homebrew Channel init.d hook (POSIX sh)
backend/remote-setup.sh        on the TV: install|enable|disable|restart|status|log|args|ui|switch|uninstall
backend/ipk.py                 builds the app package (IPK) on the TV, like ares-package (Python stdlib);
                               the package carries backend/ (Install / Update on the settings screen)
app/                           the eArcNG app: appinfo.json, icons, index.html|overlay.js|overlay.css
                               (settings screen EN/RU + OSD)
tools/earcng.sh                from a PC over SSH (Bash 3.2+, i.e. macOS's stock bash too)
tools/make-release.py          release files: IPK, Homebrew Channel manifest, zip, SHA256SUMS (maintainer)
repo.json                      Homebrew Channel repository (points to the manifest of the latest release)
docs/hb-description.html       Homebrew Channel package page: description (EN + RU) and pictures
docs/testing.md, docs/verification-log.md   test suites; per-release checks on a real TV
tests/                         tests without a TV (run-all.sh), TV telemetry, QML fixtures, luna-send stub, previews
.github/ISSUE_TEMPLATE/        issue form for compatibility reports (the output of `report`)
```

---

## Requirements

* A rooted TV (webOS Homebrew Channel, root SSH access).
* `python3` on the TV, SIMPLINK (HDMI-CEC) enabled, sound output via HDMI eARC/ARC.
* trk501 not active (or disabled: `touch /home/root/volume-osd/disable && reboot`; `FORCE=1` installs anyway).

Nikolay1243's eARC Volume Overlay is not needed: `install` puts eArcNG's own app on the TV.

---

## Step 0. Check the TV (changes nothing)

In the examples, replace `root@TV` with `root@<TV-IP>`. If your SSH key for the TV is not the default one,
set it once: `export SSH_KEY=~/.ssh/id_rsa_webos`.

```bash
./tools/earcng.sh root@TV check
```

Prints `VERSION`, UI type, QML bind mounts, python3/node, the latest `RX5x7Axx`, the eArcNG app version (or
`not installed yet`), eARC Volume Overlay if it is installed, init.d hooks, trk501, `soundOutput`.
Then runs `--probe` for `/dev/cec*` (read-only): driver, capabilities, logical addresses, monitor and initiator
modes. The summary line:
* `tap guard + 05:71 available`: real-time monitor is available and frames can be sent;
* `real-time monitor only`: monitor only;
* `log-only mode`: log only.

Then one read of the TV's eARC service (1.1.0):
* `EIM getArcVolume: Volume N - …`: the second volume source answers (`--arc-source auto` uses it when the CEC
  bus brings no `50:7A`);
* `EIM getArcVolume: unavailable (…)`: it does not; CEC works as before.

The last line is a trial QML patch on copies in a temporary directory (nothing is mounted):
* `native OSD: applicable - …`: `ui native` fits this firmware;
* `native OSD: not applicable - <reason>`: the overlay stays.

---

## Step 1. Dry Run (installs nothing)

```bash
./tools/earcng.sh root@TV try 2>&1 | tee try.log
```

The backend runs from `/tmp` in dry-run mode for `TRY_SECONDS` (default 90) seconds: nothing goes to the bus or
the overlay; instead it prints `PUBLISH {...}` and `dry-run: would send 05:45`. Logs have milliseconds and the
"key press → soundbar reply" latency.

---

## Step 2. Scale Calibration

The bridge shows `round(raw*scale) + offset + offset file`, clamped to `0..max`. The byte after `7A`: bit7 =
mute, bits 0-6 = volume (`RX507A16` = 22, `RX507A96` = 22 muted, `7F` = unknown). The HT-A8000 reports 0…100
1:1, nothing to configure. For other soundbars: `--max 50`, `--scale 0.5 --max 50`, `--offset -2`.
In `ui native` the same value goes into the TV counter.

---

## Step 3. Install (overlay)

```bash
./tools/earcng.sh root@TV install
```

`check` → upload → `remote-setup.sh install`:
1. checks root, `python3` and trk501;
2. builds the eArcNG package from `app/` (`backend/ipk.py`, the same layout as `ares-package`) and installs it
   with `appInstallService` (like `ares-install`) to
   `/media/developer/apps/usr/palm/applications/com.github.emoorpheus.earcng`. If the TV refuses, nothing else
   is changed and the reason is printed;
3. copies the backend to `/home/root/cec-volume/` and the hook to `/var/lib/webosbrew/init.d/48-cec-volume-bridge` (removing any legacy `95-cec-volume-bridge`);
4. if Nikolay1243's eARC Volume Overlay is installed: removes its `91-earc-volume-overlay` hook and stops its
   `watcher.js`, which shows the TV's key-press counter (a second indicator). eArcNG does not need that app, it can
   be removed in the Homebrew Channel;
5. starts the bridge and prints `status` (first line: `running`, `stopped`, `disabled` or `missing`; the `app:`
   line shows the installed eArcNG version).

On the TV, open **eArcNG** from the app list (a custom launcher may need it added by hand): a colored ring and
"Running" mean the bridge works (see [Settings screen](#settings-screen)).

Re-running `install` updates the files and the app; `args` and the `ui` mode are kept.

---

<a id="install-from-homebrew-channel-110"></a>
## Install from Homebrew Channel (1.1.0)

The way without a PC. Checked on one TV (OLED65M59LA, webOS 10.3.0, Homebrew Channel 0.7.3) with a test
repository on the local network: the list with the icon, the details page, INSTALL, **Install** on the settings
screen (the bridge was running within ~3 s), **Update** after a test 1.1.1 package. The address in step 1 takes
the manifest from the latest release (1.1.0 and later); with it Homebrew Channel showed eArcNG in the list and the
package page with the description; updating from 1.1.0 to 1.1.1 (UPDATE, then **Update** on the settings screen)
and a fresh install (INSTALL, then **Install**: the bridge started within a second) worked, checked on the TV.

1. Homebrew Channel → Settings → add the repository
   `https://raw.githubusercontent.com/emoorpheus/eArcNG/main/repo.json` (the extra repositories field).
2. Install **eArcNG** from the Homebrew Channel list (it needs root: Root status in Homebrew Channel must be ok).
3. Open **eArcNG** from the app list. The settings screen shows "Not installed" and the **Install** button: the
   app package carries the backend (`backend/` in the app folder). **Install** runs
   `<app>/backend/remote-setup.sh activate` as root through Homebrew Channel: the same checks as `install`
   (root, `python3`, trk501), then the backend goes to `/home/root/cec-volume/` and the hook to
   `/var/lib/webosbrew/init.d/`, and the bridge starts.
4. **Update**: when Homebrew Channel updates the app and the app brings another backend, the settings screen
   shows **Update** ("The app brings backend X (installed Y)"). `status` shows the same as
   `update: backend X in the app, installed Y`. A disabled bridge stays disabled after the update (checked on the
   TV with test packages 1.1.1 and 1.1.0).

Removing: run `uninstall` (from the PC or `sh /home/root/cec-volume/remote-setup.sh uninstall` over SSH), it
removes the QML patch, the hook, the backend and the app. If only the app is removed in Homebrew Channel, the
bridge keeps running, but `ui overlay` has no window to show; the log then shows
`launch rejected: … - is the eArcNG app (com.github.emoorpheus.earcng) installed?` once per 5 minutes, not on
every key press.

Both ways put the same app on the TV (same id and package layout, the backend inside).

---

## Step 4. System Indicator (`ui native`, webOS ≤ 10.x)

```bash
./tools/earcng.sh root@TV ui          # current mode + trial patch
./tools/earcng.sh root@TV ui native   # patch + UI restart (open apps close, the screen may go dark, waits ~15 s)
./tools/earcng.sh root@TV ui overlay  # remove the patch, back to the overlay
```

`status` shows `ui: native (QML patch active)`. The bridge log shows `native OSD patch active`, then lines like
`native setVolume 23 (key) in 40 ms` (with `--debug`). If something goes wrong, the reason is in
`./tools/earcng.sh root@TV log` (`native sync OFF: …`, `native-osd: …`); `ui native` tries again.
"Disable" on the app screen (`remote-setup.sh disable`) also removes the patch: without the bridge the indicator
would show a stale number. "Enable" applies it again. `ui native` while the bridge is disabled only saves the
choice; the patch is applied on "Enable". The same switch is on the TV itself: the System / Overlay buttons on
the [settings screen](#settings-screen).

---

## Step 5. Overlay Settings

```bash
./tools/earcng.sh root@TV args --variant pill        # validate, save, restart
./tools/earcng.sh root@TV args                       # show current
./tools/earcng.sh root@TV args --clear               # defaults
```

Flags are validated before writing (`--print-config`). Typos, abbreviations such as `--off`, daemon-breaking flags
(`--ui`, `--app-id`, `--pidfile`, `--log-file`, `--help`, `--version`, `--probe`, `--print-config`, `--replay`,
`--exit-after`), empty arguments, and arguments containing spaces, newlines, or control characters are rejected
while `args` stays unchanged. If `args` was broken by hand,
`status` shows `stopped` and the error text from `/tmp/cec-volume-bridge.err`. Without a restart,
`echo -1 > /home/root/cec-volume/offset` and `touch /home/root/cec-volume/no-tap` (disables `05:45`) take effect.

| flag | purpose |
|------|---------|
| `--scale`, `--max`, `--offset N` | soundbar scale and a constant correction (step 2) |
| `--variant badge\|pill\|ring` | circle (default), pill, ring |
| `--position` / `--pos` | `center-right` (default, left of the ARC column), `center-left`, `top-*`, `bottom-*` |
| `--visible-ms 1500` | how long it stays visible after the last key press (like native; after appearing, the full time), 500–10000 |
| `--fade-ms 150` | fade in and out, 0–1000 |
| `--keepalive N` | experimental: the hidden window lives N more s (0–600), re-appearing without an app launch |
| `--outputs a,b` / `--any-output` | for which `soundOutput` values to show (default: contains `arc`) |
| `--no-tap-guard`, `--hold 0.35`, `--tap-grace` | fast-tap guard |
| `--no-final-query`, `--query-delay 0.6` | final `05:71` after a series |
| `--no-prelaunch` | open the window only on a 7A report, not early on key press |
| `--no-overlay-fallback` | in `--ui native`, never launch the overlay app while the QML patch is inactive; volume is tracked silently and sent via `setVolume` once the patch activates |
| `--no-cec-device` / `--cec-dev /dev/cec1` | log only / another device |
| `--arc-source auto\|cec\|eim` | volume source (1.1.0): `auto` (default) = CEC `50:7A`, the TV's `eim/getArcVolume` only while the bus brings none; `cec` = never ask the TV; `eim` = values only from `getArcVolume` (key presses, tap guard and `05:71` stay) |
| `--no-input`, `--no-audio`, `--debug` | don't read the remote / no `getVolume` (then no `ui native` either) / verbose log |

The display mode is set with the `ui` command (file `/home/root/cec-volume/ui`), not via `args`.

<p align="center">
  <img src="docs/variants.jpg" width="85%" alt="Pill and ring at center-right" />
  <br>
  <i>Pill and ring at center-right; right: mock-up of the native ARC column</i>
</p>

Sizes and colors are `:root` variables in `app/overlay.css` (`--badge-size`, `--badge-bg`, `--badge-number`,
`--osd-center-side`, `--osd-top/--osd-side/--osd-bottom`, `--osd-w/--osd-h` etc.); `install` puts the edited
file on the TV, the change applies from the next appearance. Testing the window without a soundbar:

```bash
luna-send -n 1 luna://com.webos.applicationManager/launch \
  '{"id":"com.github.emoorpheus.earcng","params":{"src":"preview","volume":22}}'
```

---

<a id="settings-screen"></a>
## Settings Screen

Open **eArcNG** from the app list. Pure black background (unlit OLED pixels), thin lines, no bright
fills.

<p align="center">
  <img src="docs/setup.jpg" width="90%" alt="Settings screen in Russian and English" />
  <br>
  <i>Settings screen: running with the indicator choice (Russian and English TV language), confirmation, switching</i>
</p>

* The ring shows the bridge state: colored = running (the line below tells where the number is shown: system
  indicator or overlay), grey = disabled or not installed yet (with **Install**), red = stopped, or not installed
  and the app has no backend to install, spinning = a command is running.
* **Disable** / **Enable** (`remote-setup.sh disable|enable`) is one button, its label follows the state; in
  `error` / `unknown` states (or `missing` without a bundled backend), it becomes **Retry** and safely re-reads
  `status` instead of running `enable`. It is inactive while a command runs. **Test** plays a short OSD demo and
  returns to the screen (pressing **Back** or `Esc` interrupts the demo and returns immediately).
* Details (the last bridge error, a Homebrew Channel error) appear under the buttons only when something is
  wrong; the full status: `./tools/earcng.sh root@TV status`. Known Homebrew Channel errors get a plain hint
  first (1.1.0): root access refused ("check Root status in Homebrew Channel settings"), not run as root, Homebrew
  Channel service not found, trk501 running, no `python3`; the TV's own error text follows after "—".
* **Install** / **Update** (1.1.0, app from Homebrew Channel): **Install** takes the place of Enable while the
  backend is not installed and the app package carries one; **Update** appears next to Test when the app brings
  another backend (see [Install from Homebrew Channel](#install-from-homebrew-channel-110)).
* **Volume indicator: System / Overlay** (webOS ≤ 10.x, only while the bridge is running and the firmware has the
  QML compositor): the highlighted button is the current mode. When a deferred QML patch is waiting, the status
  reads `system indicator · waiting for home screen or standby` with **System** selected: pressing **System**
  twice applies immediately, while pressing **Overlay** twice cancels deferral and switches back to the overlay.
  Pressing the other button asks to press again (the TV
  interface restarts and closes open apps, a custom launcher too; the screen may go black for ~15 s), the second
  press switches (`remote-setup.sh switch native|overlay`, in the background). The screen shows "Switching…" and
  checks again every 3 s; the restart closes this app too. When the TV interface is back, the settings screen
  opens again by itself and shows the result: "Done: the system indicator is on" / "Done: the overlay is on" (the
  step is logged in `/tmp/cec-volume-ui.log`: `settings screen reopened`). A reason is shown when
  the system indicator cannot be used (firmware QML differs, trk501 enabled) or did not start (then the overlay
  stays).
* At the bottom: the project link and the installed version.
* Remote: left/right move between the buttons, down/up between the buttons and the indicator choice, OK
  presses, Back closes (or interrupts the **Test** demo). Any arrow cancels a pending confirmation.

---

<a id="language"></a>
## Language

The settings screen (open **eArcNG** from the app list) follows the TV menu language:

* **Russian** for Russian and CIS languages: Russian, Ukrainian, Belarusian, Kazakh, Kyrgyz, Uzbek, Tajik, Turkmen,
  Armenian, Azerbaijani, Georgian, Moldovan (`mo`, `ro-MD`);
* **English** for every other language, and when the language cannot be detected.

Where the language comes from, in order: `webOSSystem.locale`, `PalmSystem.locale`, `navigator.languages[0]`,
`navigator.language`; then `luna://com.webos.settingsservice/getSystemSettings` (`localeInfo.locales.UI`) refines
it when the app is allowed to read it. The language is checked every time the settings screen opens, so after
changing the TV language just open the app again. Error details from the TV stay in English.

---

## Troubleshooting

```bash
./tools/earcng.sh root@TV status     # state, python3, /dev/cec*, args, ui, qml, log tail, last error
./tools/earcng.sh root@TV log        # 60 lines of /tmp/cec-volume-bridge.log + .err
./tools/earcng.sh root@TV monitor    # dry-run as a second copy next to the installed one
```

* `CEC monitor on /dev/cec0 (read-only)` or `transmit unavailable`: transmitting is unavailable, tap guard and
  `05:71` are off, display still works.
* `remote inputs: none (tap guard inactive)`: the remote cannot be read from `/dev/input`.
* `sound output: … -> indicator off`: the output does not look like ARC. Use `--outputs <value>` or `--any-output`.
* `native: TV volume state (getVolume) not known yet`: the subscription has not answered yet; the overlay is shown
  meanwhile.
* `error: the eArcNG app was not installed (…)`: the TV refused the package; the reason is printed above, the full
  `appInstallService` reply is in `/tmp/earcng-install.log` on the TV. Nothing else was changed.
* The settings screen did not open again after a switch: the end of `/tmp/cec-volume-ui.log` on the TV
  (`settings screen not reopened`); open eArcNG from the app list.
* `arc source: eim getArcVolume (<reason>)` / `arc source: CEC 50:7A (eim polling paused)`: which volume source
  is in use (`--arc-source`); `getArcVolume unavailable (…)`: the TV's eARC service does not answer, it is asked
  again in 60 s.
* `launch rejected: … - is the eArcNG app (…) installed?`: the TV refused to open the overlay window, usually because
  the app was removed (e.g. in Homebrew Channel). Logged once per 5 minutes with the number of repeats.
* `error: the eArcNG backend is not installed on this TV - …` (`restart`, `args`, `ui`, `monitor`; `log` too when
  the app is not installed either): install it with `install` from the PC or with **Install** on the settings
  screen of the eArcNG app; `status` prints `missing` then.

---

<a id="report-a-problem"></a>
## Report a Problem

Whether it works or not on your TV, a report helps (other TVs, soundbars and firmware are not tested yet):

```bash
./tools/earcng.sh root@TV report
```

It collects the TV model and firmware (`getSystemInfo`), the installed version, `check` (python3, CEC probe, QML
trial patch), `status` and the log, saves it to `earcng-report.txt` (`REPORT_FILE=…` to change), copies it
to the clipboard on macOS and prints the link to the issue form
([new report](https://github.com/emoorpheus/eArcNG/issues/new?template=report.yml)). The TV address
(including resolved SSH config alias hostnames and IPv6/URI hosts), `$HOME`, and `$SSH_KEY` are redacted; read
the text before posting. Nothing on the TV is changed.

---

## Uninstall

```bash
./tools/earcng.sh root@TV uninstall   # removes the QML patch, the hook and the eArcNG app
```

If eARC Volume Overlay is still installed, `uninstall` turns its hook 91 (`watcher.js`) back on.

---

## Tests (no TV needed)

```bash
BUSYBOX=/path/to/busybox BASH32=/path/to/bash-3.2 tests/run-all.sh
```

Suites, BusyBox requirements and what each test covers: [docs/testing.md](docs/testing.md). CI (`.github/workflows/tests.yml`) runs the same script with `REQUIRE_ALL=1`.

---

## Limitations

* `ui native` has been tested on one TV (OLED65M59LA, 10.3.0). trk501's replacements target webOS ≤ 10.x with QML
  (trk501 reports it working on 10.3.1/10.3.2); `check` (the `native OSD:` line) tells whether they fit other
  firmware. If not, nothing is mounted and the overlay stays.
* The number in the system indicator updates with the soundbar reply (~0.25 s after the press, up to ~0.4 s while
  holding); until then the previous real value is shown.
* In `ui native` the UI restarts once on every boot (like trk501).
* Not tested on a real TV: webOS 11.x (Flutter; no QML there, so `ui native` does not apply), other TVs and
  soundbars, `--keepalive`. The badge metrics (Ø96, `#373A41` 50 %, 45 px gap) come from a QML description and
  were not checked against the firmware.
* Language detection has been checked on one TV (OLED65M59LA, 10.3.0: Russian and English menu language); other
  TVs not yet. If detection fails, the screen is in English.

Per-release checks on a real TV (what was verified, when, on which firmware): [docs/verification-log.md](docs/verification-log.md).

---

## Credits & License

eArcNG by [emoorpheus](https://github.com/emoorpheus). Built on:

* [trk501/lg-soundbar-volume-osd](https://github.com/trk501/lg-soundbar-volume-osd): CEC logic, the `05:45` tap
  guard, the QML patch method for the system indicator (the `sed` replacements are reproduced, the code is our own).
* [Nikolay1243/Webos-EARC-Volume-Overlay](https://github.com/Nikolay1243/Webos-EARC-Volume-Overlay): the
  original overlay app and its technique of a floating window without focus, which the eArcNG app uses; the
  `eim/getArcVolume` source and the Homebrew Channel repository layout (v1.4.0).
Developed with the help of AI assistants (Claude, Gemini, ChatGPT); tested by the author on a real TV (see Limitations).
MIT license, see [LICENSE](LICENSE). Not affiliated with LG Electronics or Sony; LG, webOS and Sony are trademarks
of their respective owners. Use root access to your TV at your own risk.
