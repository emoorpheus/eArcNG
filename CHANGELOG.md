# Changelog

All notable changes to eArcNG.

## [Unreleased]

## [1.1.3] - 2026-12-08

Reliability fixes from a full code audit. Checked on one TV (LG OLED65M59LA, webOS 10.3.0, Sony HT-A8000 on eARC):
updating 1.1.2 → 1.1.3 via `earcng.sh install` built and installed app 1.1.3, started bridge 1.1.3 within 0.5 s,
kept `ui native` (QML patch active) and `args`, detected `/dev/cec0`, `soundOutput: external_arc` and all 9 remote
inputs, no errors in the log.

### Fixed
- `InputWatcher`: 30 s rescan no longer closes and reopens working `/dev/input/event*` descriptors (avoids dropping
  a key-up event mid-press); `KeyState` now expires a stuck `held` state after 15 s.
- `EimPoller`: skips `luna-send` polling while sound output is not ARC (`output_ok` is false) and wakes immediately
  when returning to ARC.
- `NativeSink` and `Publisher`: non-zero `luna-send` exit codes now count as rejections even without a JSON
  `"returnValue":false` body (preventing stale `tv_volume` updates on error).
- `AudioSubscriber`: uses `select` with a 1 s timeout before `os.read` so the thread exits cleanly on `SIGTERM`.
- `95-cec-volume-bridge`: disables filename globbing (`set -f`) around unquoted `$ARGS` expansion.
- `native-osd.sh`: removes temporary `$TMP` on rollback when `surface-manager` fails to come back.
- `remote-setup.sh`: `uninstall` stops any background `switch` process before removing the backend.
- Settings screen (`app/overlay.js`): disables **Test** while an action (`installing`/`updating`/`switching`/etc.) is
  running (stays enabled during initial `checking`).
- Tests (`tests/test_ipk.py`): closed all file handles (`with open(...)`), removing 13 `ResourceWarning`s.

### Changed
- `tools/earcng.sh`: `check` falls back to `luna-send </dev/null` if `script` is absent; `report` supports clipboard
  copy on Linux (`wl-copy`, `xclip`, `xsel`) and WSL (`clip.exe`); `try` prompt uses soundbar-agnostic wording.
- `tools/make-release.py`: removed unused `import io`.
- README, AGENTS, the Homebrew Channel page: what NG in the name stands for (Next-Gen).

Checked on the same TV after the 1.1.2 release (key events over SSH): UPDATE 1.1.1 → 1.1.2 in Homebrew Channel
from the `main` address, then Update on the settings screen: the bridge 1.1.2 started 0.7 s after 1.1.1 stopped,
the native indicator patch stayed active, no errors; the volume keys then showed 21 / 20 in the system indicator.
Before that the TV was switched on from off with the remote (power state Init → Active): the hook started 1.1.1
about 34 s after boot, the patch was active.

## [1.1.2] - 2026-11-04

Documentation only: the bridge and the app work as in 1.1.0. Checked on one TV (LG OLED65M59LA, webOS 10.3.0,
Homebrew Channel 0.7.3, the soundbar on eARC; the buttons were pressed with key events over SSH, not with a remote):
- Updating from the `main` address (after the 1.1.1 release): the package page showed `1.1.1 (installed: 1.1.0)`;
  UPDATE → "Application installed: eArcNG"; the settings screen offered Update (backend 1.1.1 in the app, 1.1.0
  installed) and after it showed the bridge running, without the hint. The bridge log: 1.1.0 stopped, 1.1.1
  started 1.2 s later, the native indicator patch stayed active, no errors; the TV did not restart.
- A fresh install from the `main` address after `uninstall`: INSTALL → "Application installed: eArcNG"; the
  settings screen showed "Not installed" with Install; after Install the bridge log shows the start within a second
  (no flags, the overlay: the default), a volume step showed the badge (21, then 20). System with confirmation →
  the TV interface restarted, the screen came back with the result (the system indicator on, the patch active);
  the volume keys then showed 21 / 20 in the system indicator.
- The trk501 hint: with a stand-in process that has trk501's command line (`/home/root/volume-osd/cec-sync.py`;
  trk501 itself was not installed) Install showed "Error" and the hint "trk501 lg-soundbar-volume-osd is running —
  disable it first (see README)" with the script's text; nothing was installed. After the process was stopped the
  button (Enable after an error) read the state again ("Not installed", Install), and Install worked.
- Mute with `--arc-source eim`: the bridge got the mute from the TV 13–21 ms after the key, left the TV value alone,
  the LG mute icon was shown; after unmute the value went to the system indicator again. `getArcVolume` while
  muted returned `Volume 0` (no mute bit). In both runs the first press did nothing visible: the TV screen saver
  was on and the press only woke the screen (TV behaviour).
- Standby: the power key → "Active Standby" (the TV keeps running, the bridge was not restarted); woken over Wi-Fi
  (Wake-on-LAN) 2 min later; the volume keys right after: 21 / 20 in the system indicator, no errors in the log.
- Presses on the TV's Magic Remote (MR25GA) reached the bridge (`key up (remote)` in the debug log, the values in
  the system indicator); seen in the logs, not watched on the screen.
- The system indicator picture: a screenshot on the same TV during one volume step up and back through the TV's
  audio service (the soundbar reported 1, then 0 again).

Not checked on a TV yet: `auto` when the bus works but the soundbar does not answer (it needs such a soundbar), the
other Homebrew Channel error hints, webOS 11, other TVs and soundbars.

### Added
- A screenshot of the system indicator from the TV (`docs/native.jpg`: the LG indicator shows the soundbar's volume
  over the settings screen) on the Homebrew Channel package page and in the README.

### Changed
- README, AGENTS: updating and a fresh install from the `main` address, the trk501 hint, mute with `eim` and
  standby are marked as checked.

## [1.1.1] - 2026-11-04

Documentation only: the bridge and the app work as in 1.1.0. Checked on one TV (LG OLED65M59LA, webOS 10.3.0,
Homebrew Channel 0.7.3):
- The repository address from `main` in Homebrew Channel: eArcNG in the list with its icon, the package page with
  the description (EN + RU) and the three pictures, scrolled to the end.
- 1.1.0 after two restarts of the TV: the hook started the bridge 36–39 s after boot, the native indicator patch
  was active, no errors in the bridge log.

Not checked on a TV yet: installing and updating from the `main` address, standby, the hints for Homebrew Channel
errors, mute with `eim`, `auto` when the bus works but the soundbar does not answer, webOS 11.

### Added
- Homebrew Channel package page: a description (EN + RU) with three pictures from `docs/` (settings screen, badge,
  pill and ring): `docs/hb-description.html`, `fullDescriptionUrl` in `repo.json`. Before, Homebrew Channel 0.7.3
  on OLED65M59LA showed an empty description (the `shortDescription` text was not visible).

## [1.1.0] - 2026-11-04

Checked on one TV (LG OLED65M59LA, webOS 10.3.0, Homebrew Channel 0.7.3) + Sony HT-A8000 over SSH; volume steps
were sent through the TV's audio service, not with a remote:
- `check` shows `EIM getArcVolume: Volume N` with the soundbar's level. `install` from a PC over 1.0.0 keeps `args`
  and `ui native`; `status` shows `backend: 1.1.0` and no `update:`. `uninstall` and a fresh `install` work.
- `--arc-source eim` (dry run next to `cec`): the value came 0.18–0.4 s after a step (CEC on the same step:
  0.16 s); in a fast series (3 steps 0.25 s apart) values in between were skipped, the last one was right. `auto`
  without the CEC device (`--no-cec-device`) logs `arc source: eim getArcVolume (no CEC device in use)` and shows
  the same values; with the bus working `auto` did not ask the TV.
- Homebrew Channel with a test repository on the local network (an `http://` address): eArcNG in the list with its
  icon, the details page from the manifest, INSTALL with the hash check. The settings screen showed "Not
  installed" with **Install**; after **Install** the bridge was running within ~3 s. A test 1.1.1 package installed
  through the Homebrew Channel service (the way it installs updates) brought **Update**; after it `backend: 1.1.1`,
  `args` kept. With the app removed in Homebrew Channel the bridge keeps running and logs `launch rejected` once
  per 5 minutes.
- A disabled bridge and **Update**: disabled with `ui native` through the Homebrew Channel service (the screen's
  command), the patch was reverted and the bridge stopped. Test packages 1.1.1 and then 1.1.0 again, installed
  through the Homebrew Channel service: **Update** on the screen brought `backend: 1.1.1`, then `backend: 1.1.0`;
  the bridge stayed disabled, the patch inactive, `args` kept. **Enable** on the screen started the bridge and
  applied the patch again.
- Switching the indicator on the screen both ways (`native` → `overlay` → `native`): each time the TV interface
  restarted and the screen reopened with the result; the patch was reverted and applied again.

Not checked on a TV yet: the repository address from `main` (it needs the release manifest), the start after a
reboot, standby, the hints for Homebrew Channel errors, mute with `eim`, `auto` when the bus works but the
soundbar does not answer, webOS 11.

### Added
- Second volume source `--arc-source auto|cec|eim` (default `auto`): `luna://com.webos.service.eim/getArcVolume`,
  Nikolay1243's idea from v1.4.0. `auto` asks the TV only while the CEC bus brings no `50:7A` (no `/dev/cec*`, the
  monitor does not open, no reply 1 s after a key press; the first 2 s after start it waits for the bus); `eim`
  takes values only from it. Polling: every 150 ms for 2.5 s after a key press or a change, otherwise every 1 s;
  5 failures in a row → `getArcVolume unavailable (…)`, retried in 60 s. The log says which source is in use
  (`arc source: …`). Mute for these values comes from the TV's `muteStatus`.
- `--probe` (and so `check` / `report`): the line `EIM getArcVolume: Volume N …` or `… unavailable (…)`.
- Install from Homebrew Channel: the app package carries the backend (`backend/` in the app); `repo.json` in the
  repository root for Homebrew Channel. The settings screen shows **Install** when the backend is not installed
  and **Update** when the app brings another backend (`remote-setup.sh activate`, root through Homebrew Channel);
  `status` prints `backend:`, `bundled:` and `update:` lines.
- `tools/make-release.py`: the IPK, the Homebrew Channel manifest (`ipkUrl`, `ipkHash.sha256`, `ipkSize`), the
  source zip from the tag and `SHA256SUMS`; `--draft` and `--base-url` for a test repository.
- Settings screen: plain hints for known Homebrew Channel errors (root access refused, not root, service not
  found, trk501 running, no `python3`) in EN/RU, the TV's error text after it.

### Changed
- `install` from the PC builds the app package with the backend inside, like the Homebrew Channel package.
- The bridge logs a refused overlay launch (`launch rejected: … - is the eArcNG app installed?`) once per 5 minutes
  with the number of repeats, not on every key press.

### Fixed
- **Install** / **Update** on the settings screen under Homebrew Channel: `remote-setup.sh` read every process with
  its own `tr` (3–4 s per pass there), so `activate` took ~13 s against the screen's 15 s limit. Now one `python3`
  pass over `/proc` (also when stopping the stock `watcher.js`), and the screen waits up to 60 s for actions
  (15 s for `status`). On the TV the bridge was running within ~3 s after **Install**.
- Overlay on a cold start: the hide timer ran from the app start, but the window can reach the screen much later.
  On OLED65M59LA, with launches like the bridge's, one series had the window on screen ~0.1 s after the app start,
  another only at ~1.4 s after the launch while `visibilitychange` came at ~0.35 s (no frames in between): the
  overlay stayed ~0.4 s + fade. Now the time counts from the first frame after such a pause
  (`requestAnimationFrame`), otherwise from `visibilitychange`; hiding waits for the window at most 3 s from the
  start; presses extend it as before. On the TV after the fix (`ui overlay`): on screen ~1.5 s + fade. Present
  since 1.0.0.
- `tools/earcng.sh` `status` / `log` / `restart` / `args` / `ui` / `uninstall` / `monitor` on a TV without the
  backend: a clear message with the way to install instead of `sh: can't open …`; with only the app installed,
  `status`, `log` and `uninstall` use the backend inside the app. Checked on the TV.
- Settings screen: after **Update** no button had focus (the arrows brought it back). On the TV a focused button
  that gets hidden loses focus at once, so the check after hiding never matched. Now the screen remembers the
  focused button before hiding it and moves focus to **Enable** / **Disable**. The indicator buttons, hidden while
  the mode switches, had the same check since 1.0.0. Checked on the TV after the fix: after **Update** the focus
  was on **Enable**, after the second press on an indicator button (both ways) on **Disable**.

## [1.0.0] - 2026-11-02

The first release. Field-tested by the owner on LG OLED65M59LA (webOS 10.3.0) + Sony HT-A8000 with the Hearth
launcher: install, icon, `uninstall` and a fresh install of the eArcNG app, both indicator modes, switching them on
the settings screen with the screen reopening, all settings screen buttons, `report`.

### Added
- Bridge `backend/cec_volume_bridge.py` (Python 3.6+, stdlib only): shows only the volume the soundbar reported over
  HDMI-CEC (`50:7A:xx` <Report Audio Status>). Reads `/dev/cec0` in real time (fallback: `/var/log/cecmessages`),
  sends `05:45` right on key release (fast-tap guard) and a final `05:71` query after a series of presses; scale,
  max and offset for other soundbars.
- `ui native` (webOS ≤ 10.x with QML): the system LG indicator shows the soundbar's real number and bar instead of
  "+/−" (trk501's QML patch method: copies attached with bind mounts, checked before mounting, rollback if the TV
  interface does not come back, feedback and rejection guards).
- `ui overlay`: a focus-less overlay window (badge, pill or ring) next to the native ARC column. It hides 1500 ms
  after the last key press like the native indicator and stays the full time after a slow app launch.
- The **eArcNG** app (`com.github.emoorpheus.earcng`, own icon): `install` builds its package on the TV
  (`backend/ipk.py`) and installs it with `appInstallService`; if the TV refuses, nothing else is changed.
  `uninstall` removes it. Nikolay1243's eARC Volume Overlay is not needed: its `watcher.js` (the TV key-press
  counter) is turned off.
- Settings screen in English or Russian, following the TV language: status ring, Enable/Disable, Test and the
  System / Overlay choice with confirmation; after a switch the screen opens again by itself and shows the result.
- `tools/earcng.sh` on the PC (Bash 3.2+, macOS too): `check`, `try`, `install`, `args`, `ui`, `status`, `log`,
  `restart`, `monitor`, `report`, `uninstall`.
- `report`: TV model, firmware, versions, check, status and log in one text for a GitHub issue (no TV address),
  and an issue form for it.
- Tests without a TV (Python, Node, BusyBox ash, ssh stub, Bash 3.2, shellcheck), run in CI.

[Unreleased]: https://github.com/emoorpheus/earcng/compare/v1.1.1...HEAD
[1.1.1]: https://github.com/emoorpheus/earcng/releases/tag/v1.1.1
[1.1.0]: https://github.com/emoorpheus/earcng/releases/tag/v1.1.0
[1.0.0]: https://github.com/emoorpheus/earcng/releases/tag/v1.0.0
