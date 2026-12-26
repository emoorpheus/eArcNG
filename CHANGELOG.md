# Changelog

All notable changes to eArcNG.

## [Unreleased]

## [1.2.1] - 2026-12-26

Full systems, security, and reliability audit fixes, `--no-overlay-fallback`, earlier `48-cec-volume-bridge` boot hook,
and `SIGUSR1` instant native OSD sync. Checked on one TV (LG OLED65M59LA, webOS 10.3.0 / firmware 33.30.97, Sony
HT-A8000 on eARC, Hearth launcher `com.hearthng.launcher`): `earcng.sh install` installed app 1.2.1 and bridge 1.2.1
cleanly, kept `ui native` (both QML files + marker verified active) and `args` (`--position center-right
--no-overlay-fallback`), installed `48-cec-volume-bridge` (0755), detected `/dev/cec0` (`lgdt-cec`),
`soundOutput: external_arc`, baseline volume 17, and all 9 remote inputs with 1 process and 0 bytes in `.err`. Verified
idempotent hook re-run (same PID), live `SIGUSR1` (stays alive, 0 bytes `.err`), `args` rejection (`--app-id bad`,
`--ui native`, `""`), `--no-overlay-fallback` (`--print-config` and 3 s `--dry-run` with `CEC_MOUNTS=/dev/null`),
`native-osd.sh` `json_field` parsing of real `luna-send` JSON (`python3` and POSIX `awk` fallback), live CEC +1/−1
volume steps via `audio/master/volumeUp`/`volumeDown` (17 → 18 → 17: `50:7A` in 222–223 ms, `native setVolume` in
18–42 ms, `05:45`/`05:71` `tx_status=0x01`, failed TX poll frames `tx_status=0x24` ignored), live `--arc-source eim`
mute/unmute via `com.webos.audio/setMuted` (no `setVolume(0)` or unmute while muted, `key mute (cec)` kept `key=False`
on subsequent reports), and `report` redaction (SSH alias, IP, key path, and home path absent). Original `args`,
`ui native`, volume 17, and unmuted state were restored. Not tested physically in this run: full cold TV reboot into
HDMI3 with `apply --defer` (launcher was active during the check), live `95 → 48` migration on a TV still on `95-*`,
Active Standby wake cycle, physical Magic Remote presses, settings-screen UI / deferred status / `Test` demo Back
interruption, and webOS 11 / other TVs or soundbars.

### Added
- **`--no-overlay-fallback` flag (`cec_volume_bridge.py`)**: in `--ui native` mode, never launch the `ui overlay`
  app while the QML patch is inactive (e.g. during deferred boot apply or if `getVolume` state is not known yet);
  volume values are still tracked silently and sent via `setVolume` once the patch is active.

### Changed
- **Earlier boot hook (`95-cec-volume-bridge` → `48-cec-volume-bridge`)**: runs after `45-launcher-poweron` and
  `47-launcher-takeover` and before slower `50-*` hooks (while keeping `apply --defer`). `remote-setup.sh`
  automatically recognizes an existing `95-cec-volume-bridge`, offers an update, migrates to
  `48-cec-volume-bridge`, and removes the old hook.

### Fixed
- **Python bridge (`backend/cec_volume_bridge.py`)**:
  - Synchronized `NativeSink._worker` `set_start`/`_begin_set` and `NativeSink.is_disabled()` reads under locks.
  - Added clean `stop`-aware `Publisher.close()` / `NativeSink.close()` shutdown, `die_with_parent` on `luna-send`
    calls, and `start_new_session=True` on `native-osd.sh revert` so `SIGTERM` waits for rollback instead of killing
    it mid-flight.
  - Stopped closing healthy `/dev/input/event*` descriptors on transient `EAGAIN`/`EWOULDBLOCK`/`EINTR` and guarded
    `select.select` against `EINTR`.
  - Fixed `AudioSubscriber` disconnect fail-open (`set_output(None)` keeps the previous non-ARC `output_ok` and skips
    spurious `activity`/`05:71` wakeups).
  - Added a `SIGUSR1` handler for immediate QML re-check and proactive baseline sync on inactive → active transition
    (useful with `--no-overlay-fallback` and `apply --defer`).
  - Aligned `NativeSink.patch_mounted()` with `native-osd.sh` (verifies both `StarfishVolume.qml` and
    `StarfishVolumeView.qml` plus the patch marker) and cleared `NativeSink.skipped` on soundbar mute.
  - Validated `rx_status`/`tx_status` in `CecBus.loop()` and logged failed `tx_status` in `CecBus.send()`.
  - Tracked multi-device key holds per `(fd, code)` in `KeyState` with `release_fd()`.
  - Made `EimPoller` thread-safe (`Hub.eim_state()` / `Hub.first_key_after()`), latched `EIM_BUS_WAIT` from the first
    unanswered press in a burst, fixed misleading `CEC 50:7A` pause logs during grace/non-ARC states, isolated `mute`
    presses from volume-key timing, and added `EIM_MUTE_HOLD` (0.25 s) against transient `Volume: 0` right after mute.
  - Added NTP-safe monotonic key age `ka` alongside `kt`, `_load_prctl()` `None` fallback, stat-based `Hub.offset()`
    caching, and calendar-accurate `stamp()`.
- **webOS app (`app/overlay.js`, `app/overlay.css`)**:
  - Bounded `watchFrames()` by `appearMax`, stopped re-arming `armHide` while `document.hidden`, and added
    `cancelAnimationFrame` cleanup.
  - Cancelled active `PalmServiceBridge` exec/locale handles and timers deterministically, rejected JSON
    `null`/primitives/arrays, and guarded `applyLang()` to `mode === 'setup'`.
  - Recognized deferred QML patch status (`uiNativeWait` / `nativeDeferred`) with **System** selected and two-press
    immediate apply or cancel-to-overlay.
  - Supported `Back`/`Esc` interruption of the **Test** demo, prevented a hidden demo from hijacking the foreground,
    and cancelled `timers.demo` on a real `src: 'cec'` relaunch.
  - Reset `data-variant` (`badge`) and `data-pos` (`center-right`) when omitted or invalid; deduplicated
    dual-dispatched `webOSRelaunch` calls to `showSetup()`.
  - Switched overlay hide timing to monotonic `performance.now()` (with `Date.now()` fallback) and preferred `ka` over
    `kt`.
  - Changed the primary button in `error`/`unknown` (and `missing` without a bundled backend) to **Retry** (`status`);
    preferred the running app's own base from `location.pathname` against the `CFG.appBases` allowlist; hardened
    `accept()`/`render()`/`t()` against prototype keys, `NaN` `seq`, and invalid `max`.
  - Expanded `.setup-note` to 3 wrapped lines with ellipsis, added Magic Remote `:hover` styles and disabled cursor,
    centered the busy spinner on `.hero-ring`, and fixed ring muted-at-zero precedence and `prefers-reduced-motion`
    for `osd-bump`/`.hero-ring`.
- **TV shell scripts & PC installer (`backend/native-osd.sh`, `backend/remote-setup.sh`, `tools/earcng.sh`)**:
  - Made `native-osd.sh` lock acquisition atomic with safe stale reclamation and wait timeout on `revert`, held
    `$DEFER_PID` until `$LOCK` is acquired, re-checked `disable`/`no-native`/`ui` and bridge liveness inside `$LOCK`,
    made `wait_until_safe()` interruptible, checked standby before `foreground_app`, and matched
    `*native-osd.sh*--defer*` in `defer_pid()` / `stop_defer()` (waiting for exit before cleanup).
  - Made `foreground_app()` / `power_state()` JSON parsing depth-aware and fail-closed on errors, empty output, or
    nested JSON with bounded `luna-send` timeout (`</dev/null`).
  - Sent `SIGUSR1` to the validated bridge PID after `apply` and `revert` restarts; normalized CRLF/comments/whitespace
    in `$DIR/launchers` and `BOOT_LAUNCHER_FILE`; added `umount -l` fallback, partial-mount cleanup, `REVERT_SETTLE`,
    and safer `restore_app()`.
  - Hardened `remote-setup.sh`: `args` rejects empty strings, control chars, and `--app-id`; PID cmdline is re-checked
    before `kill -9`; added `has_hook` checks on `args`/`ui`/`switch`, `$SWITCH_PID` lock and concurrent-command guard,
    `stop_defer` on `install`/`activate`, `wait_bridge` in `install`, `revert` before saving `ui=overlay`,
    `install_file` temp cleanup, dangling `95-` symlink check, requirement for both QML files for `qml: yes`, and a
    standby guard in `reopen_settings`.
  - Hardened `tools/earcng.sh`: added `--` before `$TV` in `ssh`, removed the broken `script -q -c` branch in `check`,
    extended `redact_tv()` for SSH config aliases, IPv6/URIs, `$SSH_KEY`, and `$HOME`, and added `EXIT` trap cleanup
    for `/tmp/cec-volume-stage`.
- **Packaging & release (`backend/ipk.py`, `tools/make-release.py`)**:
  - Staged all release outputs in a temporary directory before atomically replacing files in `dist/` (existing
    outputs are never wiped on failure), loaded `ipk.py` from the tagged tree via
    `importlib.util.spec_from_file_location`, used PID-scoped `.tmp.<pid>` files, and validated `ar` member name/size
    limits and POSIX USTAR path length bounds.
- **Tests**:
  - Removed the duplicate broken `95->48` block (`$HB` unbound) and fixed SC2337 in `tests/test_shell.sh`; added
    regression tests across `test_bridge.py`, `test-overlay.cjs`, `test_shell.sh`, `test_installer.sh`, `test_ipk.py`,
    and `test_release.py`; fixed page isolation and Chromium path fallback in `tests/render-preview.cjs`.

## [1.2.0] - 2026-12-11

Non-disruptive `ui native` boot deferral and automatic foreground app/HDMI restoration. Checked on one TV (LG
OLED65M59LA, webOS 10.3.0, Sony HT-A8000 on eARC, Hearth launcher): updating 1.1.4 → 1.2.0 via `earcng.sh install`
installed app 1.2.0 and bridge 1.2.0 cleanly, kept `ui native` (QML patch active) and `args`, detected `/dev/cec0`,
`soundOutput: external_arc`, baseline volume 14 and all 9 remote inputs; live non-disruptive check of
`native-osd.sh apply --defer` against real `luna-send` while `com.webos.app.hdmi3` was active deferred cleanly
without restarting `surface-manager` and cancelled cleanly via `native-osd.sh cancel`. Not yet checked across a
full physical TV reboot (covered by BusyBox integration tests).

### Added
- **Non-disruptive boot apply (`native-osd.sh apply --defer`, `95-cec-volume-bridge`)**: at cold boot in `ui native`
  mode, the hook checks `applicationManager/getForegroundAppInfo` and `tvpower/power/getPowerState`. If a user app
  or external HDMI input (e.g. a console on `com.webos.app.hdmi3`) is already active, `surface-manager` is **not**
  restarted — the overlay fallback shows real volume without kicking the user back to the home screen, and the QML
  patch waits until the TV stays on the home screen / launcher (`DEFER_HOME_WAIT`, default 10 s, ignoring quick
  app switches) or enters standby (`state != Active`).
- **Foreground app/HDMI restore (`native-osd.sh apply` / `revert`)**: when an explicit UI restart occurs while a
  non-launcher app or HDMI input is active (and the TV is awake), `native-osd.sh` remembers the active `appId` and
  re-launches it once `surface-manager` and the launcher settle (never calls `launch` during standby).
- `native-osd.sh cancel` subcommand and `remote-setup.sh status` indicator (`QML patch inactive, waiting for home
  screen or standby`); `remote-setup.sh disable`, `ui overlay`, and `uninstall` cancel any pending deferred apply,
  while `enable` applies immediately (`EARCNG_APPLY_NOW=1`).
- Optional `/home/root/cec-volume/launchers` file (one `appId` per line) to mark additional custom launchers as safe
  for deferred apply alongside `com.webos.app.home`, `com.webos.app.screensaver`, `*[Ll]auncher*`, and
  `/tmp/launcher-poweron.loaded`.
- BusyBox integration tests in `tests/test_shell.sh` (and `FAKE_FG_FILE` / `FAKE_POWER_FILE` support in
  `tests/fixtures/luna-send`) covering HDMI3 boot deferral, quick launcher→app switching, launcher idle apply,
  Active Standby apply without waking via `launch`, explicit apply HDMI3 restore, and `disable` cancellation.

### Changed
- Documentation (`README.md`, `README.ru.md`): documented non-disruptive boot deferral and foreground app/HDMI
  restoration for `ui native`, updated release badges to `v1.2.0`.

## [1.1.4] - 2026-12-11

End-to-end systems audit fixes, boot/standby-wake resilience improvements, and TV autostart documentation. Checked on
one TV (LG OLED65M59LA, webOS 10.3.0, Sony HT-A8000 on eARC): updating 1.1.3 → 1.1.4 via `earcng.sh install` built
and installed app 1.1.4, cleanly shut down the previous bridge and started bridge 1.1.4 within ~0.4 s, kept
`ui native` (QML patch active) and `args`, detected `/dev/cec0`, `soundOutput: external_arc`, baseline volume 14 and
all 9 remote inputs with 0 bytes in `.err`; verified idempotent hook (1 process) and rejection of `args --ui native`.

### Fixed
- `NativeSink` / `Hub`: cleared deferred (`skipped`) ARC volume when switching away from ARC or losing TV audio
  state, preventing a stale soundbar level from being applied to TV speakers on unmute; dropped queued `pending`
  `setVolume` calls immediately when native sync disables; synchronized `NativeSink.refresh()`/`active()` and
  `Hub.tv_mute` accesses under locks.
- `AudioSubscriber`: pre-loaded `libc` / `prctl` with explicit 64-bit `c_ulong` argument types at module import
  (avoiding multithreaded `dlopen` deadlock inside `preexec_fn` and ARM64 ABI issues); closed PTY `master` fd if
  `subprocess.Popen` fails; validated `isinstance(obj, dict)` with `raw_decode` and capped line buffer size.
- `cec_volume_bridge.py`: added non-blocking `fcntl.flock` lockfile around `--pidfile` (with atomic writes) to prevent
  duplicate bridge instances; ensured clean worker-thread teardown on `SIGTERM` and `--exit-after`; fixed lost
  wakeup race in `EimPoller.__call__`; rejected `NaN`, `Inf`, and negative float CLI options; matched multiline
  whitespace in `luna-send` rejection detection; kept long volume holds alive on evdev autorepeat (`val == 2`);
  skipped log rotation on non-regular files such as `/dev/null`.
- `backend/native-osd.sh`: verified `exterior && !syncable` presence before patching and `root.shownVolume` after;
  added concurrency lock (`mkdir` + stale PID check) around `apply`/`revert`; required both QML files mounted and
  marked for `active` status; used fixed-string `grep -F` in `mounted()`; cleaned up `$TMP` on `mount --bind` error.
- `backend/remote-setup.sh`: rejected daemon-breaking flags (`--ui`, `--help`, `--version`, `--probe`, etc.) and
  whitespace-containing values in `args`; checked backend installation before `enable`/`restart` and polled for
  bridge startup (`wait_bridge`); preserved `$DIR/no-native` when `native-osd.sh check` fails; installed backend
  files atomically with mode `0755`; stopped child `native-osd.sh` processes on `uninstall` and ensured `$HOOKDIR`
  exists before restoring the stock hook; displayed `args: none` when `$DIR/args` is empty; avoided false failure on
  `"errorCode":0`; recorded actual `$$` in `$SWITCH_PID` for `EARCNG_REOPEN`.
- `app/overlay.js`: hid indicator mode buttons on `error`/`unknown` status replies; invalidated in-flight status
  checks when starting the **Test** demo; tracked setup focus timer via `later('setupFocus', ...)`; rejected `null`,
  empty string, and boolean values in `accept()` and `num()`; trimmed whitespace-only `stderrString` before falling
  back to `errorText`.
- `tools/earcng.sh`: redacted TV address/host in `report` output (preventing SSH warnings/errors from leaking the TV
  IP); replaced Bash-specific `printf '%q'` with POSIX single-quote escaping compatible with Bash 3.2–5.2+ and
  BusyBox `sh`.
- `backend/ipk.py` & `tools/make-release.py`: used atomic `os.replace()` with temp-file cleanup on failure; sanitized
  newlines in IPK `control` metadata fields.
- `backend/95-cec-volume-bridge`: ignored log-write errors in `note()`.
- Documentation: updated README release badges (`v1.1.2` → `v1.1.3`) and fixed `CHANGELOG.md` comparison links.

### Changed
- Boot & standby-wake resilience: returning to an ARC `soundOutput` now schedules a fresh CEC `05:71`
  `<Give Audio Status>` baseline query; `InputWatcher` rescans `/dev/input/event*` every 5 s while no remote devices
  are open yet (30 s once open).
- Documentation (`README.md`, `README.ru.md`): added a dedicated **TV Power-On & Autostart** section covering cold
  boot, Quick Start+ warm wake, measured timings, required TV settings, and non-rooted webOS limitations.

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

[Unreleased]: https://github.com/emoorpheus/earcng/compare/v1.2.1...HEAD
[1.2.1]: https://github.com/emoorpheus/earcng/releases/tag/v1.2.1
[1.2.0]: https://github.com/emoorpheus/earcng/releases/tag/v1.2.0
[1.1.4]: https://github.com/emoorpheus/earcng/releases/tag/v1.1.4
[1.1.3]: https://github.com/emoorpheus/earcng/releases/tag/v1.1.3
[1.1.2]: https://github.com/emoorpheus/earcng/releases/tag/v1.1.2
[1.1.1]: https://github.com/emoorpheus/earcng/releases/tag/v1.1.1
[1.1.0]: https://github.com/emoorpheus/earcng/releases/tag/v1.1.0
[1.0.0]: https://github.com/emoorpheus/earcng/releases/tag/v1.0.0
