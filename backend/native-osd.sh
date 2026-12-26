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
PIDFILE=$RUNDIR/cec-volume-bridge.pid
DEFER_PID=$RUNDIR/cec-volume-native-defer.pid
DEFER_LOCK=${DEFER_PID}.lock
MARK='// cec-volume-bridge: native volume OSD patch (method: trk501/lg-soundbar-volume-osd)'
case ${REVERT_SETTLE:-} in
	'' | *[!0-9]*)
		if [ "$SETTLE" = 0 ]; then
			REVERT_SETTLE=0
		else
			REVERT_SETTLE=2
		fi
		;;
esac
LOCK_HELD=0
DEFER_LOCK_HELD=0
PATCH_PREP=0
MOUNT_IN_PROGRESS=0
SLEEP_PID=
BRIDGE_SEEN=0
CHECK_WORK=
LUNA_TIMEOUT_CHECKED=0
LUNA_TIMEOUT=

note() { echo "$(date '+%Y-%m-%d %H:%M:%S') native-osd: $*" >> "$LOG" 2>/dev/null || true; }
say() { echo "native OSD: $*"; }
mounted() { grep -qF " $1 " "$MOUNTS" 2>/dev/null; }
unmount_file() {
	if mounted "$1"; then
		umount "$1" 2>/dev/null || umount -l "$1" 2>/dev/null || true
	fi
}

luna() {
	if [ "$LUNA_TIMEOUT_CHECKED" = 0 ]; then
		LUNA_TIMEOUT_CHECKED=1
		if command -v timeout >/dev/null 2>&1; then
			if timeout 1 true >/dev/null 2>&1; then
				LUNA_TIMEOUT="timeout 5"
			elif timeout -t 1 true >/dev/null 2>&1; then
				LUNA_TIMEOUT="timeout -t 5"
			fi
		fi
	fi
	if [ -n "$LUNA_TIMEOUT" ]; then
		# shellcheck disable=SC2086  # LUNA_TIMEOUT is "timeout 5" or "timeout -t 5"
		$LUNA_TIMEOUT luna-send -n 1 "$@" </dev/null 2>/dev/null
	else
		luna-send -n 1 "$@" </dev/null 2>/dev/null
	fi
}

json_field() {
	# Print top-level string field $1 from JSON on stdin; exit 1 on error, missing, or returnValue=false
	if command -v python3 >/dev/null 2>&1; then
		python3 -c 'import json, sys
raw = sys.stdin.read().strip()
if not raw:
    sys.exit(1)
try:
    obj = json.loads(raw)
except Exception:
    sys.exit(1)
if not isinstance(obj, dict) or obj.get("returnValue") is False:
    sys.exit(1)
val = obj.get(sys.argv[1])
if not isinstance(val, str):
    sys.exit(1)
sys.stdout.write(val)' "$1" 2>/dev/null
		return $?
	fi
	awk -v key="$1" '
	{ s = s $0 "\n" }
	END {
		n = length(s); i = 1; depth = 0; found = 0; bad = 0; val = ""
		while (i <= n) {
			c = substr(s, i, 1)
			if (c == " " || c == "\t" || c == "\r" || c == "\n") { i++; continue }
			if (c == "{") { depth++; i++; continue }
			if (c == "}") { depth--; i++; continue }
			if (c == "\"") {
				i++; tok = ""
				while (i <= n) {
					ch = substr(s, i, 1)
					if (ch == "\\" && i < n) { tok = tok substr(s, i + 1, 1); i += 2; continue }
					if (ch == "\"") { i++; break }
					tok = tok ch; i++
				}
				if (depth == 1) {
					while (i <= n) {
						ch = substr(s, i, 1)
						if (ch == " " || ch == "\t" || ch == "\r" || ch == "\n") i++
						else break
					}
					if (i <= n && substr(s, i, 1) == ":") {
						i++
						while (i <= n) {
							ch = substr(s, i, 1)
							if (ch == " " || ch == "\t" || ch == "\r" || ch == "\n") i++
							else break
						}
						if (tok == "returnValue" && substr(s, i, 5) == "false") { bad = 1 }
						if (tok == key && !found && i <= n && substr(s, i, 1) == "\"") {
							i++; v = ""
							while (i <= n) {
								ch = substr(s, i, 1)
								if (ch == "\\" && i < n) { v = v substr(s, i + 1, 1); i += 2; continue }
								if (ch == "\"") { i++; break }
								v = v ch; i++
							}
							val = v; found = 1
							continue
						}
						continue
					}
				}
				continue
			}
			i++
		}
		if (bad || !found || depth != 0) exit 1
		printf "%s", val
	}'
}

bridge_pid_live() {
	bpid=$(cat "$PIDFILE" 2>/dev/null || true)
	case $bpid in '' | *[!0-9]*) return 1 ;; esac
	if tr '\0' ' ' 2>/dev/null < "/proc/$bpid/cmdline" | grep -qF cec_volume_bridge.py; then
		echo "$bpid"
		return 0
	fi
	return 1
}

bridge_alive() {
	bridge_pid_live >/dev/null
}

notify_bridge() {
	if bpid=$(bridge_pid_live); then
		kill -USR1 "$bpid" 2>/dev/null || true
	fi
}

foreground_app() {
	if ! command -v luna-send >/dev/null 2>&1; then
		echo __unknown__
		return 0
	fi
	out=$(luna luna://com.webos.applicationManager/getForegroundAppInfo '{}') || {
		echo __unknown__
		return 0
	}
	if val=$(printf '%s' "$out" | json_field appId); then
		printf '%s\n' "$val"
	else
		echo __unknown__
	fi
}

power_state() {
	command -v luna-send >/dev/null 2>&1 || return 0
	out=$(luna luna://com.webos.service.tvpower/power/getPowerState '{}') || return 0
	printf '%s' "$out" | json_field state || true
}

is_standby() {
	[ -n "$1" ] && [ "$1" != Active ]
}

boot_launcher() {
	if [ -f "$BOOT_LAUNCHER_FILE" ]; then
		raw=$(head -n 1 "$BOOT_LAUNCHER_FILE" 2>/dev/null | tr -d '\r' | sed 's/#.*//; s/^[[:space:]]*//; s/[[:space:]]*$//' || true)
		raw=${raw%%+*}
		raw=$(printf '%s' "$raw" | sed 's/[[:space:]]*$//')
		if [ -n "$raw" ] && [ "$raw" != stock ]; then
			echo "$raw"
		fi
	fi
}

is_safe_app() {
	app=$1
	case $app in
		__unknown__)
			return 1
			;;
		'' | com.webos.app.home | com.webos.app.screensaver | *[Ll]auncher*)
			return 0
			;;
	esac
	bl=$(boot_launcher)
	if [ -n "$bl" ] && [ "$app" = "$bl" ]; then
		return 0
	fi
	if [ -f "$DIR/launchers" ] && tr -d '\r' 2>/dev/null < "$DIR/launchers" \
		| sed 's/#.*//; s/^[[:space:]]*//; s/[[:space:]]*$//' \
		| grep -qxF -e "$app" 2>/dev/null; then
		return 0
	fi
	return 1
}

is_safe_now() {
	is_standby "$1" || is_safe_app "$2"
}

write_pid_atomic() {
	_target=$1
	_tmp="${_target}.tmp.$$"
	if printf '%s\n' "$$" > "$_tmp" && mv -f "$_tmp" "$_target"; then
		return 0
	fi
	rm -f "$_tmp"
	return 1
}

pid_is_native_osd() {
	case ${1:-} in '' | *[!0-9]*) return 1 ;; esac
	tr '\0' ' ' 2>/dev/null < "/proc/$1/cmdline" | grep -qF native-osd.sh
}

pid_is_defer() {
	case ${1:-} in '' | *[!0-9]*) return 1 ;; esac
	cmd=$(tr '\0' ' ' 2>/dev/null < "/proc/$1/cmdline" || true)
	case $cmd in
		*native-osd.sh*--defer*) return 0 ;;
	esac
	return 1
}

defer_pid() {
	dpid=$(cat "$DEFER_PID" 2>/dev/null || true)
	case $dpid in '' | *[!0-9]*) return 1 ;; esac
	[ "$dpid" != "$$" ] || return 1
	if pid_is_defer "$dpid"; then
		echo "$dpid"
		return 0
	fi
	return 1
}

stop_defer() {
	if dpid=$(defer_pid); then
		kill "$dpid" 2>/dev/null || true
		n=0
		while kill -0 "$dpid" 2>/dev/null && [ "$n" -lt 3 ]; do
			sleep 1
			n=$((n + 1))
		done
		if kill -0 "$dpid" 2>/dev/null && pid_is_defer "$dpid"; then
			kill -9 "$dpid" 2>/dev/null || true
		fi
		if [ "$(cat "$DEFER_PID" 2>/dev/null || true)" = "$dpid" ]; then
			rm -f "$DEFER_PID"
		fi
	elif [ -e "$DEFER_PID" ]; then
		dpid=$(cat "$DEFER_PID" 2>/dev/null || true)
		if [ "$dpid" != "$$" ] && ! pid_is_defer "$dpid"; then
			rm -f "$DEFER_PID"
		fi
	fi
}

acquire_defer_lock() {
	_waited=0
	while :; do
		if mkdir "$DEFER_LOCK" 2>/dev/null; then
			if write_pid_atomic "$DEFER_LOCK/pid"; then
				DEFER_LOCK_HELD=1
				return 0
			fi
			rm -rf "$DEFER_LOCK"
			return 1
		fi
		_lpid=$(cat "$DEFER_LOCK/pid" 2>/dev/null || true)
		if [ -z "$_lpid" ]; then
			sleep 1
			_lpid=$(cat "$DEFER_LOCK/pid" 2>/dev/null || true)
		fi
		if pid_is_native_osd "$_lpid"; then
			if [ "$_waited" -lt 2 ]; then
				sleep 1
				_waited=$((_waited + 1))
				continue
			fi
			return 1
		fi
		_stale="${DEFER_LOCK}.stale.$$"
		if mv "$DEFER_LOCK" "$_stale" 2>/dev/null; then
			_spid=$(cat "$_stale/pid" 2>/dev/null || true)
			if pid_is_native_osd "$_spid"; then
				if [ ! -e "$DEFER_LOCK" ]; then
					mv "$_stale" "$DEFER_LOCK" 2>/dev/null || rm -rf "$_stale"
				else
					rm -rf "$_stale"
				fi
				if [ "$_waited" -lt 2 ]; then
					sleep 1
					_waited=$((_waited + 1))
					continue
				fi
				return 1
			fi
			rm -rf "$_stale"
			if mkdir "$DEFER_LOCK" 2>/dev/null; then
				if write_pid_atomic "$DEFER_LOCK/pid"; then
					DEFER_LOCK_HELD=1
					return 0
				fi
				rm -rf "$DEFER_LOCK"
				return 1
			fi
		fi
		if [ "$_waited" -lt 2 ]; then
			sleep 1
			_waited=$((_waited + 1))
			continue
		fi
		return 1
	done
}

release_defer_lock() {
	if [ "$(cat "$DEFER_LOCK/pid" 2>/dev/null || true)" = "$$" ]; then
		rm -rf "$DEFER_LOCK"
	fi
	DEFER_LOCK_HELD=0
}

register_defer() {
	acquire_defer_lock || return 1
	if defer_pid >/dev/null; then
		release_defer_lock
		return 1
	fi
	if ! write_pid_atomic "$DEFER_PID"; then
		release_defer_lock
		return 1
	fi
	release_defer_lock
	return 0
}

acquire_lock() {
	max_wait=${1:-0}
	waited=0
	while :; do
		if mkdir "$LOCK" 2>/dev/null; then
			if write_pid_atomic "$LOCK/pid"; then
				LOCK_HELD=1
				return 0
			fi
			rm -rf "$LOCK"
			return 1
		fi
		lpid=$(cat "$LOCK/pid" 2>/dev/null || true)
		if [ -z "$lpid" ]; then
			sleep 1
			lpid=$(cat "$LOCK/pid" 2>/dev/null || true)
		fi
		if pid_is_native_osd "$lpid"; then
			if [ "$waited" -lt "$max_wait" ]; then
				sleep 1
				waited=$((waited + 1))
				continue
			fi
			return 1
		fi
		stale="${LOCK}.stale.$$"
		if mv "$LOCK" "$stale" 2>/dev/null; then
			spid=$(cat "$stale/pid" 2>/dev/null || true)
			if pid_is_native_osd "$spid"; then
				if [ ! -e "$LOCK" ]; then
					mv "$stale" "$LOCK" 2>/dev/null || rm -rf "$stale"
				else
					rm -rf "$stale"
				fi
				if [ "$waited" -lt "$max_wait" ]; then
					sleep 1
					waited=$((waited + 1))
					continue
				fi
				return 1
			fi
			rm -rf "$stale"
			if mkdir "$LOCK" 2>/dev/null; then
				if write_pid_atomic "$LOCK/pid"; then
					LOCK_HELD=1
					return 0
				fi
				rm -rf "$LOCK"
				return 1
			fi
		fi
		if [ "$waited" -lt "$max_wait" ]; then
			sleep 1
			waited=$((waited + 1))
			continue
		fi
		return 1
	done
}

release_lock() {
	if [ "$(cat "$LOCK/pid" 2>/dev/null || true)" = "$$" ]; then
		rm -rf "$LOCK"
	fi
	LOCK_HELD=0
}

release_defer() {
	if [ "$(cat "$DEFER_PID" 2>/dev/null || true)" = "$$" ]; then
		rm -f "$DEFER_PID"
	fi
}

cleanup() {
	if [ "${LOCK_HELD:-0}" = 1 ] && [ "${MOUNT_IN_PROGRESS:-0}" = 1 ]; then
		v_m=0
		vw_m=0
		if mounted "$VOL" && grep -qF "$MARK" "$VOL" 2>/dev/null; then v_m=1; fi
		if mounted "$VIEW" && grep -qF "$MARK" "$VIEW" 2>/dev/null; then vw_m=1; fi
		if [ "$v_m" != "$vw_m" ]; then
			if [ "$v_m" = 1 ]; then unmount_file "$VOL"; fi
			if [ "$vw_m" = 1 ]; then unmount_file "$VIEW"; fi
			rm -rf "$TMP"
		fi
	fi
	if [ "${LOCK_HELD:-0}" = 1 ] && [ "${PATCH_PREP:-0}" = 1 ]; then
		rm -rf "$TMP"
		PATCH_PREP=0
	fi
	if [ "${DEFER_LOCK_HELD:-0}" = 1 ]; then
		release_defer_lock
	fi
	release_lock
	release_defer
}

on_signal() {
	sig_rc=$1
	if [ -n "${SLEEP_PID:-}" ]; then
		kill "$SLEEP_PID" 2>/dev/null || true
		wait "$SLEEP_PID" 2>/dev/null || true
		SLEEP_PID=
	fi
	cleanup
	exit "$sig_rc"
}

restore_app() {
	target=$1
	case $target in '' | __unknown__ | *[!A-Za-z0-9._-]*) return 0 ;; esac
	command -v luna-send >/dev/null 2>&1 || return 0
	if is_standby "$(power_state)"; then
		return 0
	fi
	n=0
	while [ "$n" -lt "$RESTORE_WAIT" ]; do
		if is_standby "$(power_state)"; then
			return 0
		fi
		cur=$(foreground_app)
		if [ "$cur" = "$target" ]; then
			return 0
		fi
		if [ -n "$cur" ] && [ "$cur" != __unknown__ ]; then
			if ! is_safe_app "$cur"; then
				return 0
			fi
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
	cur=$(foreground_app)
	if [ "$cur" = "$target" ]; then
		return 0
	fi
	if [ -n "$cur" ] && [ "$cur" != __unknown__ ] && ! is_safe_app "$cur"; then
		return 0
	fi
	n=0
	while [ "$n" -lt "$RESTORE_TRIES" ]; do
		if is_standby "$(power_state)"; then
			return 0
		fi
		cur=$(foreground_app)
		if [ "$cur" = "$target" ]; then
			return 0
		fi
		if [ -n "$cur" ] && [ "$cur" != __unknown__ ] && ! is_safe_app "$cur"; then
			return 0
		fi
		if luna luna://com.webos.applicationManager/launch "{\"id\":\"$target\"}" \
			| grep -q '"returnValue"[[:space:]]*:[[:space:]]*true'; then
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

cleanup_check() {
	if [ -n "${CHECK_WORK:-}" ]; then
		rm -rf "$CHECK_WORK"
		CHECK_WORK=
	fi
}

cmd_check() {
	case $(state) in
		active) say "active"; return 0 ;;
		foreign) say "not applicable - the QML files are already bind-mounted by something else (trk501 60-volume-osd?)"; return 1 ;;
	esac
	trap 'cleanup_check' EXIT
	trap 'cleanup_check; exit 130' INT
	trap 'cleanup_check; exit 143' TERM
	CHECK_WORK=$(mktemp -d 2>/dev/null) || CHECK_WORK=/tmp/cec-volume-qml-check.$$
	if reason=$(make_patch "$CHECK_WORK"); then
		say "applicable - number and bar in the system indicator (switch: earcng.sh <TV> ui native)"
		rc=0
	else
		say "not applicable - $reason"
		rc=1
	fi
	cleanup_check
	return $rc
}

wait_until_safe() {
	# Block while a user app or HDMI input is active; return 0 when safe, 1 if cancelled/disabled.
	# Keeps DEFER_PID registered when returning 0; cmd_apply releases it only under LOCK before mount.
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
		if bridge_alive; then
			BRIDGE_SEEN=1
		elif [ "$BRIDGE_SEEN" = 1 ]; then
			note "deferred apply cancelled (bridge stopped)"
			release_defer
			return 1
		fi
		pwr=$(power_state)
		if is_standby "$pwr"; then
			note "standby detected ($pwr) - applying deferred native OSD patch"
			return 0
		fi
		fg=$(foreground_app)
		if is_safe_app "$fg"; then
			if [ "$safe_secs" -ge "$DEFER_HOME_WAIT" ]; then
				note "home/launcher idle (${fg:-empty}) - applying deferred native OSD patch"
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
		sleep "$DEFER_POLL" &
		SLEEP_PID=$!
		wait "$SLEEP_PID" 2>/dev/null || true
		SLEEP_PID=
	done
}

cmd_apply() {
	defer=0
	if [ "${1:-}" = --defer ]; then
		defer=1
	fi
	trap 'cleanup' EXIT
	trap 'on_signal 130' INT
	trap 'on_signal 143' TERM
	if [ "$defer" = 1 ]; then
		register_defer || return 0
		if [ -e "$DIR/disable" ] || [ "$(cat "$DIR/ui" 2>/dev/null || true)" != native ]; then
			note "deferred apply cancelled (mode/state changed)"
			return 0
		fi
		case $(state) in
			active) say "already active"; return 0 ;;
			foreign)
				reason="QML files are bind-mounted by something else (trk501?) - not touching them"
				say "$reason"
				note "$reason"
				return 1
				;;
		esac
		if [ -e "$DIR/no-native" ]; then
			reason="disabled after a failed attempt ($DIR/no-native) - run: earcng.sh <TV> ui native"
			say "$reason"
			note "$reason"
			return 1
		fi
		if [ ! -f "$VOL" ] || [ ! -f "$VIEW" ]; then
			reason="QML files not found ($VIEWS) - firmware without QML compositor (webOS 11 = Flutter)"
			say "not applied - $reason"
			note "not applied - $reason"
			return 1
		fi
		if ! command -v systemctl >/dev/null 2>&1; then
			reason="systemctl not found - cannot restart surface-manager"
			say "$reason"
			note "$reason"
			return 1
		fi
		if bridge_alive; then
			BRIDGE_SEEN=1
		fi
		pwr=$(power_state)
		if is_standby "$pwr"; then
			fg=
		else
			fg=$(foreground_app)
		fi
		if ! is_safe_now "$pwr" "$fg"; then
			wait_until_safe || return 0
		fi
	else
		stop_defer
	fi
	while :; do
		if ! acquire_lock; then
			reason="another native-osd.sh operation is already running"
			say "$reason"
			note "$reason"
			return 1
		fi
		case $(state) in
			active) say "already active"; return 0 ;;
			foreign)
				reason="QML files are bind-mounted by something else (trk501?) - not touching them"
				say "$reason"
				note "$reason"
				return 1
				;;
		esac
		if [ -e "$DIR/no-native" ]; then
			reason="disabled after a failed attempt ($DIR/no-native) - run: earcng.sh <TV> ui native"
			say "$reason"
			note "$reason"
			return 1
		fi
		if [ "$defer" = 1 ]; then
			if [ -e "$DIR/disable" ] || [ "$(cat "$DIR/ui" 2>/dev/null || true)" != native ]; then
				note "deferred apply cancelled (mode/state changed)"
				release_defer
				return 0
			fi
			if bridge_alive; then
				BRIDGE_SEEN=1
			elif [ "$BRIDGE_SEEN" = 1 ]; then
				note "deferred apply cancelled (bridge stopped)"
				release_defer
				return 0
			fi
		fi
		if ! command -v systemctl >/dev/null 2>&1; then
			reason="systemctl not found - cannot restart surface-manager"
			say "$reason"
			note "$reason"
			return 1
		fi
		PATCH_PREP=1
		rm -rf "$TMP"
		if ! reason=$(make_patch "$TMP"); then
			say "not applied - $reason"
			note "not applied - $reason"
			rm -rf "$TMP"
			PATCH_PREP=0
			return 1
		fi
		pwr_before=$(power_state)
		if is_standby "$pwr_before"; then
			fg_before=
		else
			fg_before=$(foreground_app)
		fi
		if [ "$defer" = 1 ] && ! is_safe_now "$pwr_before" "$fg_before"; then
			# User entered an app or HDMI right while the patch was being prepared: back off cleanly
			rm -rf "$TMP"
			PATCH_PREP=0
			release_lock
			wait_until_safe || return 0
			continue
		fi
		if [ "$defer" = 1 ]; then
			if [ -e "$DIR/disable" ] || [ -e "$DIR/no-native" ] || [ "$(cat "$DIR/ui" 2>/dev/null || true)" != native ]; then
				note "deferred apply cancelled (mode/state changed)"
				rm -rf "$TMP"
				PATCH_PREP=0
				release_defer
				return 0
			fi
			if bridge_alive; then
				BRIDGE_SEEN=1
			elif [ "$BRIDGE_SEEN" = 1 ]; then
				note "deferred apply cancelled (bridge stopped)"
				rm -rf "$TMP"
				PATCH_PREP=0
				release_defer
				return 0
			fi
		fi
		release_defer
		break
	done
	restore_target=
	if ! is_standby "$pwr_before" && [ -n "$fg_before" ] && [ "$fg_before" != __unknown__ ] && ! is_safe_app "$fg_before" && [ "$fg_before" != "$APP_ID" ]; then
		restore_target=$fg_before
	fi
	MOUNT_IN_PROGRESS=1
	if ! mount --bind "$TMP/StarfishVolume.qml" "$VOL"; then
		rm -rf "$TMP"
		PATCH_PREP=0
		MOUNT_IN_PROGRESS=0
		say "mount --bind failed"
		note "mount --bind failed"
		return 1
	fi
	if ! mount --bind "$TMP/StarfishVolumeView.qml" "$VIEW"; then
		unmount_file "$VOL"
		rm -rf "$TMP"
		PATCH_PREP=0
		MOUNT_IN_PROGRESS=0
		say "mount --bind failed"
		note "mount --bind failed"
		return 1
	fi
	PATCH_PREP=0
	MOUNT_IN_PROGRESS=0
	if restart_ui; then
		notify_bridge
		note "active"
		say "active"
		if [ -n "$restore_target" ]; then
			restore_app "$restore_target"
		fi
		return 0
	fi
	# surface-manager did not recover: restore originals and disable automatic native retries
	unmount_file "$VOL"
	unmount_file "$VIEW"
	rm -rf "$TMP"
	systemctl restart surface-manager 2>/dev/null || true
	notify_bridge
	mkdir -p "$DIR" && touch "$DIR/no-native"
	note "surface-manager did not come back - patch removed, native mode disabled"
	say "surface-manager did not come back - patch removed, overlay stays"
	if [ -n "$restore_target" ]; then
		restore_app "$restore_target"
	fi
	return 1
}

cmd_revert() {
	trap 'cleanup' EXIT
	trap 'on_signal 130' INT
	trap 'on_signal 143' TERM
	stop_defer
	if ! acquire_lock "$((SETTLE + 10))"; then
		reason="another native-osd.sh operation is already running"
		say "$reason"
		note "$reason"
		return 1
	fi
	case $(state) in
		inactive) say "inactive"; return 0 ;;
		foreign) say "QML files are bind-mounted by something else (trk501?) - not touching them"; return 1 ;;
	esac
	pwr_before=$(power_state)
	if is_standby "$pwr_before"; then
		fg_before=
	else
		fg_before=$(foreground_app)
	fi
	restore_target=
	if ! is_standby "$pwr_before" && [ -n "$fg_before" ] && [ "$fg_before" != __unknown__ ] && ! is_safe_app "$fg_before" && [ "$fg_before" != "$APP_ID" ]; then
		restore_target=$fg_before
	fi
	unmount_file "$VOL"
	unmount_file "$VIEW"
	rm -rf "$TMP"
	systemctl restart surface-manager 2>/dev/null || true
	if [ "$REVERT_SETTLE" -gt 0 ]; then
		sleep "$REVERT_SETTLE"
	fi
	notify_bridge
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
