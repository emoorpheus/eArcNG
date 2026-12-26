# Verification log

What was checked on a real TV for each release. Moved from the README "Limitations" section. Verified on one TV only unless stated: LG OLED65M59LA, webOS 10.3.0.

* 1.1.0 has been checked on one TV (OLED65M59LA, 10.3.0, Homebrew Channel 0.7.3) over SSH, without a remote: the
  EIM source (`eim`, and `auto` without the CEC device: the value 0.18–0.4 s after a step; in a fast series values
  in between may be skipped, the last one is right), installing from Homebrew Channel with a test repository,
  Install / Update on the settings screen. Not yet: `auto` when the bus works but the soundbar is silent.
* 1.1.1 (documentation): with the address from `main` Homebrew Channel 0.7.3 showed eArcNG in the list and the
  package page with the description and the three pictures; after two restarts of the TV the hook started 1.1.0
  (36–39 s after boot, the native indicator patch active). After the release, updating from this address: UPDATE
  1.1.0 → 1.1.1 in Homebrew Channel, then Update on the settings screen (the bridge 1.1.1 started 1.2 s after the
  old one stopped, the native indicator patch stayed active, the TV did not restart).
* 1.1.2 (documentation), on the same TV with the soundbar on eARC: a fresh install from the `main` address
  (INSTALL, then **Install**: the bridge started within a second with the overlay, the default; **System** on the
  settings screen switched to the system indicator); the trk501 hint on **Install** (with a stand-in process that
  has trk501's command line, not trk501 itself; nothing was installed); mute with `eim` (the mute came from the TV
  13–21 ms after the key, the TV value was not touched, the LG mute icon was shown; while the TV screen saver is
  on, the first press only wakes the screen); standby (the power key → Active Standby, the bridge kept running;
  after Wake-on-LAN over Wi-Fi the system indicator showed the right values). The other Homebrew Channel error
  hints have not been seen on a TV. After the release: UPDATE 1.1.1 → 1.1.2, then Update on the settings screen
  (the bridge 1.1.2 started 0.7 s after the old one stopped, the patch stayed active). Not yet: `auto` when the
  bus works but the soundbar is silent (it needs a soundbar that does not answer), webOS 11, other TVs.
* 1.2.0 (LG OLED65M59LA, 10.3.0, Sony HT-A8000 on eARC, Hearth launcher): updating 1.1.4 → 1.2.0 via `earcng.sh install`
  installed app 1.2.0 and bridge 1.2.0 cleanly, kept `ui native` and `args`, detected `/dev/cec0`,
  `soundOutput: external_arc`, baseline volume 14 and 9 remote inputs; live non-disruptive check of
  `native-osd.sh apply --defer` against real `luna-send` while `com.webos.app.hdmi3` was active deferred without
  restarting `surface-manager` and cancelled cleanly via `native-osd.sh cancel`. Not yet: full physical cold reboot.
* 1.2.1 (LG OLED65M59LA, 10.3.0 / firmware 33.30.97, Sony HT-A8000 on eARC, Hearth launcher `com.hearthng.launcher`):
  `earcng.sh install` installed app 1.2.1 and bridge 1.2.1 cleanly, kept `ui native` (both QML files + marker active)
  and `args` (`--position center-right --no-overlay-fallback`), installed `48-cec-volume-bridge` (0755), detected
  `/dev/cec0` (`lgdt-cec`), `soundOutput: external_arc`, baseline volume 17, and 9 remote inputs (1 process, 0 bytes
  `.err`). Checked: idempotent hook re-run (same PID), live `SIGUSR1`, `args` rejections (`--app-id bad`, `--ui native`,
  `""`), `--no-overlay-fallback` (`--print-config` and 3 s `--dry-run` with `CEC_MOUNTS=/dev/null`), `native-osd.sh`
  `json_field` on real `luna-send` output (`python3` and POSIX `awk` fallback), CEC +1/−1 steps via
  `audio/master/volumeUp`/`volumeDown` (17 → 18 → 17: `50:7A` in 222–223 ms, `native setVolume` in 18–42 ms,
  `05:45`/`05:71` `tx_status=0x01`, failed TX poll `tx_status=0x24` ignored), `--arc-source eim` mute/unmute via
  `com.webos.audio/setMuted` (no `setVolume(0)` or unmute while muted, `key mute (cec)` kept `key=False`), and `report`
  redaction (no TV IP, alias, key name, or home path). Original settings and volume restored. Not tested physically in
  this run: cold TV reboot into HDMI3 with `apply --defer`, live `95 → 48` migration, Active Standby wake cycle,
  physical Magic Remote buttons, settings-screen UI / Back on `Test` demo, and webOS 11 / other TVs or soundbars.
* The eArcNG app (install with `appInstallService`, the icon in the app list, `uninstall` and a fresh install),
  the settings screen and the indicator choice on it (switching both ways,
  confirmation, cancel, the screen reopening with the result) have been checked on one TV (OLED65M59LA, 10.3.0, with
  the Hearth launcher: the reopened screen stays on top); other TVs and launchers not yet.
