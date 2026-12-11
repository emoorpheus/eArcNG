#!/bin/sh
# native-osd.sh - реальная громкость саундбара в НАТИВНОМ индикаторе webOS <= 10.x (QML compositor).
# Метод и замены - trk501/lg-soundbar-volume-osd (60-volume-osd, MIT): патченые копии двух QML-файлов
# лежат в /tmp и подключаются mount --bind. Системные файлы не меняются; перезагрузка без хука = оригинал.
# Индикатор показывает число и полосу и для внешних выходов (ARC), но только значения с cause
# "setVolume" - их выставляет cec_volume_bridge.py --ui native из CEC 0x7A. Счётчик нажатий ТВ не виден.
#   sh native-osd.sh check           check if the patch fits this firmware (changes nothing)
#   sh native-osd.sh apply [--defer] mount patch and restart surface-manager (--defer: wait until home/standby
#                                    if an app or HDMI input is active, so it is never kicked to the desktop)
#   sh native-osd.sh revert          remove patch and restart surface-manager
#   sh native-osd.sh cancel          stop any pending deferred apply
#   sh native-osd.sh status          active | inactive | foreign
set -u
# Paths and timers are overridden only in PC tests (tests/test_shell.sh)
APP_ID=${APP_ID:-com.github.emoorpheus.earcng}
DIR=${CEC_DIR:-/home/root/cec-volume}
VIEWS=${QML_VIEWS:-/usr/lib/qml/WebOSCompositor/views}
TMP=${QML_TMP:-/tmp/cec-volume-qml}
MOUNTS=${MOUNTS_FILE:-/proc/mounts}
RUNDIR=${RUNDIR:-/tmp}
LOG=$RUNDIR/cec-volume-bridge.log
SETTLE=${SM_SETTLE:-15}               # seconds to verify surface-manager stays active (trk501)
DEFER_POLL=${DEFER_POLL:-5}           # seconds between foreground/power checks while deferred
DEFER_HOME_WAIT=${DEFER_HOME_WAIT:-10} # consecutive seconds on home/launcher before deferred restart
RESTORE_WAIT=${RESTORE_WAIT:-15}      # max seconds to wait for UI before restoring a saved app
RESTORE_DELAY=${RESTORE_DELAY:-2}     # seconds after UI appears so launcher finishes settling
RESTORE_TRIES=${RESTORE_TRIES:-3}     # retries to re-open a saved foreground app
RESTORE_PAUSE=${RESTORE_PAUSE:-1}     # seconds between restore retries
BOOT_LAUNCHER_FILE=${BOOT_LAUNCHER_FILE:-/tmp/launcher-poweron.loaded}
VOL=$VIEWS/volume/StarfishVolume.qml
VIEW=$VIEWS/StarfishVolumeView.qml
LOCK=${TMP}.lock
DEFER_PID=$RUNDIR/cec-volume-native-defer.pid
MARK='// cec-volume-bridge: native volume OSD patch (method: trk501/lg-soundbar-volume-osd)'

note() { echo "$(date '+%Y-%m-%d %H:%M:%S') native-osd: $*" >> "$LOG" 2>/dev/null || true; }
say() { echo "native OSD: $*"; }
mounted() { grep -qF " $1 " "$MOUNTS" 2>/dev/null; }
luna() { luna-send -n 1 "$@" </dev/null 2>/dev/null; }

foreground_app() {
	command -v luna-send >/dev/null 2>&1 || return 0
	luna luna://com.webos.applicationManager/getForegroundAppInfo '{}' \
		| sed -n 's/.*"appId"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -n 1
}

power_state() {
	command -v luna-send >/dev/null 2>&1 || return 0
	luna luna://com.webos.service.tvpower/power/getPowerState '{}' \
		| sed -n 's/.*"state"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -n 1
}

is_standby() {
	[ -n "$1" ] && [ "$1" != Active ]
}

boot_launcher() {
	if [ -f "$BOOT_LAUNCHER_FILE" ]; then
		raw=$(head -n 1 "$BOOT_LAUNCHER_FILE" 2>/dev/null || true)
		raw=${raw%%+*}
		if [ -n "$raw" ] && [ "$raw" != stock ]; then
			echo "$raw"
		fi
	fi
}

is_safe_app() {
	app=$1
	case $app in
		'' | com.webos.app.home | com.webos.app.screensaver | *[Ll]auncher*)
			return 0
			;;
	esac
	bl=$(boot_launcher)
	if [ -n "$bl" ] && [ "$app" = "$bl" ]; then
		return 0
	fi
	if [ -f "$DIR/launchers" ] && grep -qxF "$app" "$DIR/launchers" 2>/dev/null; then
		return 0
	fi
	return 1
}

is_safe_now() {
	is_standby "$1" || is_safe_app "$2"
}

defer_pid() {
	dpid=$(cat "$DEFER_PID" 2>/dev/null || true)
	case $dpid in '' | *[!0-9]*) return 1 ;; esac
	[ "$dpid" != "$$" ] || return 1
	if tr '\0' ' ' 2>/dev/null < "/proc/$dpid/cmdline" | grep -qF native-osd.sh; then
		echo "$dpid"
		return 0
	fi
	return 1
}

stop_defer() {
	if dpid=$(defer_pid); then
		kill "$dpid" 2>/dev/null || true
		rm -f "$DEFER_PID"
	fi
}

acquire_lock() {
	if mkdir "$LOCK" 2>/dev/null; then
		echo "$$" > "$LOCK/pid"
		return 0
	fi
	lpid=$(cat "$LOCK/pid" 2>/dev/null || true)
	case $lpid in
		'' | *[!0-9]*) ;;
		*) if tr '\0' ' ' 2>/dev/null < "/proc/$lpid/cmdline" | grep -qF native-osd.sh; then return 1; fi ;;
	esac
	rm -rf "$LOCK"
	mkdir "$LOCK" 2>/dev/null || return 1
	echo "$$" > "$LOCK/pid"
}

release_lock() {
	if [ "$(cat "$LOCK/pid" 2>/dev/null || true)" = "$$" ]; then
		rm -rf "$LOCK"
	fi
}

release_defer() {
	if [ "$(cat "$DEFER_PID" 2>/dev/null || true)" = "$$" ]; then
		rm -f "$DEFER_PID"
	fi
}

cleanup() {
	release_lock
	release_defer
}

restore_app() {
	target=$1
	case $target in '' | *[!A-Za-z0-9._-]*) return 0 ;; esac
	command -v luna-send >/dev/null 2>&1 || return 0
	if is_standby "$(power_state)"; then
		return 0
	fi
	n=0
	while [ "$n" -lt "$RESTORE_WAIT" ]; do
		cur=$(foreground_app)
		if [ "$cur" = "$target" ]; then
			return 0
		fi
		if [ -n "$cur" ]; then
			break
		fi
		sleep 1
		n=$((n + 1))
	done
	if [ "$RESTORE_DELAY" -gt 0 ]; then
		sleep "$RESTORE_DELAY"
	fi
	if is_standby "$(power_state)"; then
		return 0
	fi
	if [ "$(foreground_app)" = "$target" ]; then
		return 0
	fi
	n=0
	while [ "$n" -lt "$RESTORE_TRIES" ]; do
		if luna luna://com.webos.applicationManager/launch "{\"id\":\"$target\"}" \
			| grep -q '"returnValue" *: *true'; then
			note "restored foreground app: $target"
			return 0
		fi
		n=$((n + 1))
		if [ "$RESTORE_PAUSE" -gt 0 ]; then
			sleep "$RESTORE_PAUSE"
		fi
	done
	note "could not restore foreground app: $target"
}

state() {
	if mounted "$VOL" && mounted "$VIEW"; then
		if grep -qF "$MARK" "$VOL" 2>/dev/null && grep -qF "$MARK" "$VIEW" 2>/dev/null; then
			echo active
		else
			echo foreign
		fi
	elif mounted "$VOL" || mounted "$VIEW"; then
		echo foreign
	else
		echo inactive
	fi
}

# Патченые копии в $1. 0 - все замены сработали ровно как ожидалось, иначе 1 и причина в stdout.
make_patch() {
	out=$1
	if [ ! -f "$VOL" ] || [ ! -f "$VIEW" ]; then
		echo "QML files not found ($VIEWS) - firmware without QML compositor (webOS 11 = Flutter)"
		return 1
	fi
	if ! grep -qF "exterior && !syncable" "$VOL"; then
		echo "StarfishVolume.qml: 'exterior && !syncable' not found - firmware QML differs"
		return 1
	fi
	mkdir -p "$out" || return 1
	cp "$VOL" "$out/StarfishVolume.qml" && cp "$VIEW" "$out/StarfishVolumeView.qml" || return 1
	# 1. show volume number and bar for external outputs too, removing +/- arrows
	sed -i 's/exterior && !syncable/false/g' "$out/StarfishVolume.qml"
	# 2. display shownVolume instead of the live TV key-press counter
	sed -i -e 's/LS\.audioService\.volume\([^A-Za-z]\)/root.shownVolume\1/g' \
		-e 's/^\(    id: root\)$/\1\n    property int shownVolume: LS.audioService.volume/' "$out/StarfishVolume.qml"
	# 3. on ARC, shownVolume accepts only non-key-press updates (cause setVolume = real volume)
	sed -i -e 's/LS\.audioService\.volume\([^A-Za-z]\)/volume.shownVolume\1/g' \
		-e 's/^\(    function updateVisibility() {\)$/\1\n        if (!(volume.exterior \&\& (LS.audioService.cause === "volumeUp" || LS.audioService.cause === "volumeDown")))\n            volume.shownVolume = LS.audioService.volume;/' "$out/StarfishVolumeView.qml"
	if grep -qF "exterior && !syncable" "$out/StarfishVolume.qml"; then
		echo "StarfishVolume.qml: 'exterior && !syncable' left after replacement"
		return 1
	fi
	if ! grep -qF "root.shownVolume" "$out/StarfishVolume.qml"; then
		echo "StarfishVolume.qml: no LS.audioService.volume reference replaced"
		return 1
	fi
	if [ "$(grep -c 'property int shownVolume' "$out/StarfishVolume.qml")" != 1 ]; then
		echo "StarfishVolume.qml: no unique '    id: root' line"
		return 1
	fi
	if [ "$(grep -c 'volume.shownVolume = LS.audioService.volume' "$out/StarfishVolumeView.qml")" != 1 ]; then
		echo "StarfishVolumeView.qml: no unique '    function updateVisibility() {' line"
		return 1
	fi
	if grep -E 'LS\.audioService\.volume([^A-Za-z]|$)' "$out/StarfishVolume.qml" | grep -qv 'shownVolume: LS' \
		|| grep -E 'LS\.audioService\.volume([^A-Za-z]|$)' "$out/StarfishVolumeView.qml" | grep -qv 'shownVolume = LS'; then
		echo "LS.audioService.volume is used in an unexpected form - firmware QML differs"
		return 1
	fi
	printf '%s\n' "$MARK" >> "$out/StarfishVolume.qml"
	printf '%s\n' "$MARK" >> "$out/StarfishVolumeView.qml"
	return 0
}

restart_ui() {
	systemctl restart surface-manager 2>/dev/null || return 1
	sleep "$SETTLE"
	systemctl is-active -q surface-manager 2>/dev/null
}

cmd_check() {
	case $(state) in
		active) say "active"; return 0 ;;
		foreign) say "not applicable - the QML files are already bind-mounted by something else (trk501 60-volume-osd?)"; return 1 ;;
	esac
	work=$(mktemp -d 2>/dev/null) || work=/tmp/cec-volume-qml-check.$$
	if reason=$(make_patch "$work"); then
		say "applicable - number and bar in the system indicator (switch: earcng.sh <TV> ui native)"
		rc=0
	else
		say "not applicable - $reason"
		rc=1
	fi
	rm -rf "$work"
	return $rc
}

wait_until_safe() {
	# Block while a user app or HDMI input is active; return 0 when safe, 1 if cancelled/disabled.
	echo "$$" > "$DEFER_PID"
	logged_fg=
	safe_secs=0
	while :; do
		if [ -e "$DIR/disable" ] || [ -e "$DIR/no-native" ] || [ "$(cat "$DIR/ui" 2>/dev/null || true)" != native ]; then
			note "deferred apply cancelled (mode/state changed)"
			release_defer
			return 1
		fi
		if [ "$(state)" != inactive ]; then
			release_defer
			return 1
		fi
		pwr=$(power_state)
		fg=$(foreground_app)
		if is_standby "$pwr"; then
			note "standby detected ($pwr) - applying deferred native OSD patch"
			release_defer
			return 0
		fi
		if is_safe_app "$fg"; then
			if [ "$safe_secs" -ge "$DEFER_HOME_WAIT" ]; then
				note "home/launcher idle (${fg:-empty}) - applying deferred native OSD patch"
				release_defer
				return 0
			fi
			safe_secs=$((safe_secs + DEFER_POLL))
		else
			safe_secs=0
			if [ "$fg" != "$logged_fg" ]; then
				note "deferring patch while '$fg' is active (overlay stays active until home/standby)"
				logged_fg=$fg
			fi
		fi
		sleep "$DEFER_POLL"
	done
}

cmd_apply() {
	defer=0
	if [ "${1:-}" = --defer ]; then
		defer=1
	fi
	trap 'cleanup' EXIT
	trap 'cleanup; exit 130' INT
	trap 'cleanup; exit 143' TERM
	if [ "$defer" = 1 ]; then
		if defer_pid >/dev/null; then
			return 0
		fi
		case $(state) in
			active) say "already active"; return 0 ;;
			foreign) say "QML files are bind-mounted by something else (trk501?) - not touching them"; return 1 ;;
		esac
		if [ -e "$DIR/no-native" ]; then
			say "disabled after a failed attempt ($DIR/no-native) - run: earcng.sh <TV> ui native"
			return 1
		fi
		if [ ! -f "$VOL" ] || [ ! -f "$VIEW" ]; then
			reason="QML files not found ($VIEWS) - firmware without QML compositor (webOS 11 = Flutter)"
			say "not applied - $reason"
			note "not applied - $reason"
			return 1
		fi
		command -v systemctl >/dev/null 2>&1 || { say "systemctl not found - cannot restart surface-manager"; return 1; }
		pwr=$(power_state)
		fg=$(foreground_app)
		if ! is_safe_now "$pwr" "$fg"; then
			wait_until_safe || return 0
		fi
	else
		stop_defer
	fi
	while :; do
		acquire_lock || { say "another native-osd.sh operation is already running"; return 1; }
		case $(state) in
			active) say "already active"; return 0 ;;
			foreign) say "QML files are bind-mounted by something else (trk501?) - not touching them"; return 1 ;;
		esac
		if [ -e "$DIR/no-native" ]; then
			say "disabled after a failed attempt ($DIR/no-native) - run: earcng.sh <TV> ui native"
			return 1
		fi
		command -v systemctl >/dev/null 2>&1 || { say "systemctl not found - cannot restart surface-manager"; return 1; }
		rm -rf "$TMP"
		if ! reason=$(make_patch "$TMP"); then
			say "not applied - $reason"
			note "not applied - $reason"
			rm -rf "$TMP"
			return 1
		fi
		pwr_before=$(power_state)
		fg_before=$(foreground_app)
		if [ "$defer" = 1 ] && ! is_safe_now "$pwr_before" "$fg_before"; then
			# User entered an app or HDMI right while the patch was being prepared: back off cleanly
			rm -rf "$TMP"
			release_lock
			wait_until_safe || return 0
			continue
		fi
		break
	done
	restore_target=
	if ! is_standby "$pwr_before" && [ -n "$fg_before" ] && ! is_safe_app "$fg_before" && [ "$fg_before" != "$APP_ID" ]; then
		restore_target=$fg_before
	fi
	if ! mount --bind "$TMP/StarfishVolume.qml" "$VOL"; then
		rm -rf "$TMP"
		say "mount --bind failed"
		return 1
	fi
	if ! mount --bind "$TMP/StarfishVolumeView.qml" "$VIEW"; then
		umount "$VOL" 2>/dev/null
		rm -rf "$TMP"
		say "mount --bind failed"
		return 1
	fi
	if restart_ui; then
		note "active"
		say "active"
		if [ -n "$restore_target" ]; then
			restore_app "$restore_target"
		fi
		return 0
	fi
	# surface-manager did not recover: restore originals and disable automatic native retries
	umount "$VOL" 2>/dev/null
	umount "$VIEW" 2>/dev/null
	rm -rf "$TMP"
	systemctl restart surface-manager 2>/dev/null
	mkdir -p "$DIR" && touch "$DIR/no-native"
	note "surface-manager did not come back - patch removed, native mode disabled"
	say "surface-manager did not come back - patch removed, overlay stays"
	if [ -n "$restore_target" ]; then
		restore_app "$restore_target"
	fi
	return 1
}

cmd_revert() {
	stop_defer
	acquire_lock || { say "another native-osd.sh operation is already running"; return 1; }
	trap 'cleanup' EXIT
	trap 'cleanup; exit 130' INT
	trap 'cleanup; exit 143' TERM
	case $(state) in
		inactive) say "inactive"; return 0 ;;
		foreign) say "QML files are bind-mounted by something else (trk501?) - not touching them"; return 1 ;;
	esac
	pwr_before=$(power_state)
	fg_before=$(foreground_app)
	restore_target=
	if ! is_standby "$pwr_before" && [ -n "$fg_before" ] && ! is_safe_app "$fg_before" && [ "$fg_before" != "$APP_ID" ]; then
		restore_target=$fg_before
	fi
	umount "$VOL" 2>/dev/null
	umount "$VIEW" 2>/dev/null
	rm -rf "$TMP"
	systemctl restart surface-manager 2>/dev/null || true
	note "reverted"
	say "reverted (original indicator)"
	if [ -n "$restore_target" ]; then
		restore_app "$restore_target"
	fi
}

case ${1:-status} in
	check) cmd_check ;;
	apply) cmd_apply "${2:-}" ;;
	revert) cmd_revert ;;
	cancel) stop_defer ;;
	status) state ;;
	*) echo "usage: native-osd.sh check|apply [--defer]|revert|cancel|status" >&2; exit 2 ;;
esac
