# Testing

Run without a TV. Moved from the README; see also [CONTRIBUTING.md](../CONTRIBUTING.md).

```bash
BUSYBOX=/path/to/busybox BASH32=/path/to/bash-3.2 tests/run-all.sh
NODE_PATH=/path/to/node_modules node tests/render-preview.cjs   # optional: PNG previews (playwright + chromium)
```

`BUSYBOX` must not prefer its own applets over `PATH` (the tests stub `mount`/`umount`): use a static binary from
[busybox.net](https://busybox.net/downloads/binaries/1.35.0-x86_64-linux-musl/busybox); Debian/Ubuntu `busybox-static`
is built with `FEATURE_PREFER_APPLETS` and is rejected by `tests/test_shell.sh`.

* `tests/test_bridge.py`: ioctl ABI, frame parsing, Hub, scale/offset, strict flags, `--probe` on a fake ioctl,
  tap guard on a fake `/dev/cec`, evdev, PTY `luna-send` subscription, latest-wins, inotify; native: `setVolume`
  rules, TV/soundbar mute, TV state, feedback and rejection guards; **replay of real OLED65M59LA telemetry**
  (in native every change reaches the TV and only real values do; the overlay opens at key press and hides
  1500 ms after it).
* `tests/test_shell.sh` (BusyBox ash): trk501 gate, install with the app through a fake `appInstallService`
  (`tests/fixtures/luna-send`: installed, no output, refusal, hang), eARC Volume Overlay installed next to it (its
  hook and `watcher.js` turned off, back on after `uninstall`), hook, live log → PUBLISH, `args`,
  disable/enable/restart, SIGTERM, uninstall; `native-osd.sh` on synthetic QML: replacement output matches
  trk501's commands byte for byte, rollback on `surface-manager` failure, `no-native`, changed firmware, no QML
  (Flutter), foreign bind mount, background patching by the hook, `ui native` end-to-end (dry-run, fake
  `getVolume`: TV counter 17 → 20 → 21 on key press, the overlay is not launched); `switch` from the settings
  screen: `switching` while it runs in the background, no parallel run, `switch error:` reasons, `qml:` line,
  `ui native` while disabled only saves, the settings screen reopened after the switch (also after a failed one);
  `uninstall` removes the app.
* `tests/test_installer.sh`: `check` (with the QML trial patch), `install` with `FORCE`, `args`, `ui`, `try`,
  `report` (file = output, model, versions, status, log, no TV address, clipboard), `uninstall` through an ssh
  stub, including under bash 3.2.57.
* `tests/test_ipk.py`: the package from `backend/ipk.py`: `ar` members, `control`, paths and modes in
  `data.tar.gz`, `packageinfo.json`, the same bytes on every build, hidden files skipped, `same`, `backend/` inside.
* `tests/test_release.py`: `tools/make-release.py` in a temporary git repository: the IPK and the zip come from
  the tag, the manifest (hash, size, URLs), `SHA256SUMS`, refusals (versions, tag, CHANGELOG, release notes),
  a test repository (`--base-url`); `repo.json` matches; the package page (`docs/hb-description.html`) starts
  with `<p>`, its pictures are files in the repository.
* EIM and Homebrew Channel (1.1.0): `tests/test_bridge.py` (the `getArcVolume` reply, polling rates, `auto` / `cec`
  / `eim`, mute, the same value after a key press, `Unavailable`, `--probe`, the log not repeating `launch
  rejected`), `tests/test_shell.sh` (the app package alone: `status` offers Install / Update, `activate`, a
  disabled bridge stays disabled, no `cmp` on the TV, refusals), `tests/test-overlay.cjs` (Install / Update
  buttons and commands, the hints for Homebrew Channel errors in EN/RU).
* `tests/test-overlay.cjs`: overlay lifecycle (accept/drop, positions, 1500/150 timings, `kt`, keepalive,
  window close); settings screen: status and button for every `status` reply, busy state, late replies, remote
  navigation, the version at the bottom = the bridge version; indicator choice: when it is shown, confirmation,
  `switch` command, polling while switching, errors, the "Done" line after reopening; language: 29 locales, source
  order, `settingsservice` reply/refusal; the app: `appinfo.json`, icons 130/256 px, the same app id everywhere.

CI (`.github/workflows/tests.yml`) runs `tests/run-all.sh` with `REQUIRE_ALL=1` (a skipped suite counts as a failure).
