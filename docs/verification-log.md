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
* The eArcNG app (install with `appInstallService`, the icon in the app list, `uninstall` and a fresh install),
  the settings screen and the indicator choice on it (switching both ways,
  confirmation, cancel, the screen reopening with the result) have been checked on one TV (OLED65M59LA, 10.3.0, with
  the Hearth launcher: the reopened screen stays on top); other TVs and launchers not yet.
