#!/usr/bin/env bash
# earcng.sh - eArcNG: install and manage on a rooted LG webOS TV over SSH (on the PC: Linux / macOS / WSL).
#   ./tools/earcng.sh root@<TV-IP> [check|try|install|status|log|monitor|args|ui|restart|report|uninstall] [FLAGS...]
#   ./tools/earcng.sh root@<TV-IP> report                              # report for a GitHub issue (no IP)
#   SSH_KEY=~/.ssh/id_rsa_webos ./tools/earcng.sh root@<TV-IP> try     # dry run, nothing is installed
#   ./tools/earcng.sh root@<TV-IP> ui native                           # number in the SYSTEM indicator (webOS <= 10)
#   ./tools/earcng.sh root@<TV-IP> ui overlay                          # back to the overlay
#   ./tools/earcng.sh root@<TV-IP> args --visible-ms 1500              # validate, save, restart
set -Eeuo pipefail
IFS=$'\n\t'

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
readonly ROOT
readonly STAGE=/tmp/cec-volume-stage
readonly RDIR=/home/root/cec-volume
readonly APP_ID=com.github.emoorpheus.earcng
readonly NO_BACKEND=3   # код выхода команды на ТВ: бэкенд не установлен (remote-setup.sh и мост так не выходят)

STAGE_UPLOADED=0

cleanup_stage() {
	local rc=$?
	trap - ERR EXIT
	if [[ $STAGE_UPLOADED -eq 1 ]]; then
		STAGE_UPLOADED=0
		case $MODE in
			check | try | install | report)
				tv "rm -rf '$STAGE'" >/dev/null 2>&1 || true
				;;
		esac
	fi
	exit "$rc"
}

trap 'echo "error: line ${LINENO}: ${BASH_COMMAND}" >&2' ERR
trap cleanup_stage EXIT

usage() {
	sed -n '2,8p' "$0" | sed 's/^# \{0,1\}//' >&2
	exit 2
}

[[ $# -ge 1 ]] || usage
readonly TV=$1
shift
MODE=${1:-install}
if [[ $# -gt 0 ]]; then shift; fi
readonly MODE
# остаток "$@" - флаги бэкенда для try/args/monitor или режим для ui

SSH_OPTS=(-o StrictHostKeyChecking=accept-new -o ConnectTimeout=10)
if [[ -n "${SSH_KEY:-}" ]]; then
	SSH_OPTS+=(-i "$SSH_KEY")
fi

# shellcheck disable=SC2029  # переменные ($STAGE, $RDIR) намеренно раскрываются на ПК
tv() { ssh "${SSH_OPTS[@]}" -- "$TV" "$@"; }
# shellcheck disable=SC2029
tv_tty() { ssh -t "${SSH_OPTS[@]}" -- "$TV" "$@"; }

# POSIX single-quote escaping for remote BusyBox sh (Bash 3.2+ and 5.2+ safe; empty input -> empty output)
quote_args() {
	local arg out
	if [[ $# -eq 0 ]]; then return 0; fi
	for arg in "$@"; do
		out=""
		while [[ $arg == *"'"* ]]; do
			out+="${arg%%\'*}'\\''"
			arg=${arg#*\'}
		done
		printf "'%s%s' " "$out" "$arg"
	done
}

redact_tv() {
	local raw=${1:-} target host resolved="" raw_red="" host_red="" res_red="" key_red="" home_red=""
	target=${raw#ssh://}
	host=${target#*@}
	case $host in
		\[*\]:*)
			host=${host#\[}
			host=${host%%\]:*}
			;;
		\[*\])
			host=${host#\[}
			host=${host%%\]}
			;;
		*:*:*)
			# Bare IPv6 address: keep intact
			;;
		*:*)
			host=${host%%:*}
			;;
	esac
	resolved=$(ssh -G ${SSH_OPTS[@]+"${SSH_OPTS[@]}"} -- "$raw" 2>/dev/null | awk '$1=="hostname"{print $2; exit}' || true)
	if [[ -n $raw ]] && { [[ $raw == *@* || $raw == *.* || $raw == *:* ]] || [[ ${#raw} -ge 4 ]]; }; then
		raw_red=$raw
	fi
	if [[ -n $host ]] && { [[ $host == *.* || $host == *:* ]] || [[ ${#host} -ge 4 ]]; }; then
		host_red=$host
	fi
	if [[ -n $resolved ]] && { [[ $resolved == *.* || $resolved == *:* ]] || [[ ${#resolved} -ge 4 ]]; }; then
		res_red=$resolved
	fi
	if [[ -n "${SSH_KEY:-}" && "${SSH_KEY:-}" != "/dev/null" ]]; then
		key_red=$SSH_KEY
	fi
	if [[ -n "${HOME:-}" && "${HOME:-}" != "/" ]]; then
		home_red=${HOME%/}
	fi
	REDACT_RAW=$raw_red REDACT_HOST=$host_red REDACT_RESOLVED=$res_red \
		REDACT_KEY=$key_red REDACT_HOME=$home_red awk '
	function suball(s, needle, repl, ci,    ls, ln, i, out, n) {
		if (needle == "") return s
		n = length(needle)
		out = ""
		if (ci) {
			ln = tolower(needle)
			while (1) {
				ls = tolower(s)
				i = index(ls, ln)
				if (i == 0) break
				out = out substr(s, 1, i - 1) repl
				s = substr(s, i + n)
			}
		} else {
			while ((i = index(s, needle)) > 0) {
				out = out substr(s, 1, i - 1) repl
				s = substr(s, i + n)
			}
		}
		return out s
	}
	{
		$0 = suball($0, ENVIRON["REDACT_KEY"], "<SSH_KEY>", 0)
		$0 = suball($0, ENVIRON["REDACT_HOME"], "<HOME>", 0)
		$0 = suball($0, ENVIRON["REDACT_RAW"], "<TV>", 1)
		$0 = suball($0, ENVIRON["REDACT_HOST"], "<TV>", 1)
		$0 = suball($0, ENVIRON["REDACT_RESOLVED"], "<TV>", 1)
		print
	}'
}

check() {
	echo "== preflight on ${1:-$TV}"
	tv 'sh -s' <<'TVEOF'
grep -E '^(PRETTY_NAME|VERSION)=' /etc/os-release 2>/dev/null || true
# QML_VIEWS/APP_BASES/HOOKDIR/TRK_DIR задаются только в тестах на ПК
if [ -f "${QML_VIEWS:-/usr/lib/qml/WebOSCompositor/views}/volume/StarfishVolume.qml" ]; then
	echo "UI: QML compositor (webOS TV <= 10.x) - the system indicator can show the real volume (ui native)"
fi
if [ -d /usr/palm/applications/com.webos.app.starfish_flutter_systemui ]; then
	echo "UI: Flutter system UI (webOS TV 11.x) - QML patching impossible, overlay is the way"
fi
# MOUNTS_FILE задаётся только в тестах на ПК. Копии в jail приложений (распространение mount) - только числом
mounts=$(grep StarfishVolume "${MOUNTS_FILE:-/proc/mounts}" 2>/dev/null | awk '{print $2}')
if [ -n "$mounts" ]; then
	jails=$(printf '%s\n' "$mounts" | grep -c '/jail/')
	main=$(printf '%s\n' "$mounts" | grep -v '/jail/' | tr '\n' ' ')
	if [ "$jails" -gt 0 ]; then main="${main}(+$jails in app jails)"; fi
	echo "QML bind-mounts: $main"
fi
echo "python3: $(python3 -c 'import sys; print(sys.version.split()[0])' 2>/dev/null || echo MISSING)"
echo "node: $(node -v 2>/dev/null || echo missing)"
if [ -r /var/log/cecmessages ]; then
	echo "cecmessages: present, last soundbar reports:"
	grep -o 'RX5[0-9A-Fa-f]7A[0-9A-Fa-f][0-9A-Fa-f]' /var/log/cecmessages | tail -n 3
else
	echo "cecmessages: MISSING"
fi
app=
old=
for base in ${APP_BASES:-/media/developer/apps/usr/palm/applications /media/cryptofs/apps/usr/palm/applications}; do
	if [ -z "$app" ] && [ -f "$base/com.github.emoorpheus.earcng/appinfo.json" ]; then app="$base/com.github.emoorpheus.earcng"; fi
	if [ -z "$old" ] && [ -f "$base/com.github.nikolay1243.earcvolume/appinfo.json" ]; then old="$base/com.github.nikolay1243.earcvolume"; fi
done
version() { grep -oE '"version"[[:space:]]*:[[:space:]]*"[^"]*"' "$1/appinfo.json" | head -n 1 | sed 's/.*"\([^"]*\)"$/\1/'; }
if [ -n "$app" ]; then
	echo "eArcNG app: $app (version $(version "$app"))"
else
	echo "eArcNG app: not installed yet (install builds and installs it)"
fi
if [ -n "$old" ]; then
	echo "eARC Volume Overlay (Nikolay1243): $old (version $(version "$old")) - not needed: install turns off its watcher.js (the TV key-press counter)"
fi
echo "init.d hooks: $(ls "${HOOKDIR:-/var/lib/webosbrew/init.d}" 2>/dev/null | tr '\n' ' ')"
trk=${TRK_DIR:-/home/root/volume-osd}
if [ -d "$trk" ]; then
	state=enabled
	if [ -e "$trk/disable" ]; then state=disabled; fi
	echo "trk501 lg-soundbar-volume-osd: installed ($state) - only one of the two may be active"
fi
if command -v luna-send >/dev/null 2>&1; then
	luna-send -n 1 luna://com.webos.service.audio/master/getVolume '{}' </dev/null 2>/dev/null \
		| grep -o '"soundOutput"[[:space:]]*:[[:space:]]*"[^"]*"' | head -n 1
fi
TVEOF
	# проба /dev/cec* (только чтение) и QML-патча (копии во временном каталоге) - кодом из stage
	upload
	tv "if command -v python3 >/dev/null 2>&1; then python3 '$STAGE/backend/cec_volume_bridge.py' --probe; fi"
	tv "sh '$STAGE/backend/native-osd.sh' check || true"
}

local_version() {
	sed -n 's/^VERSION = "\(.*\)"$/\1/p' "$ROOT/backend/cec_volume_bridge.py"
}

# Всё, что нужно для issue: модель/прошивка, preflight, проба CEC и QML-патча, status, лог. Адрес ТВ не пишется.
report() {
	local file=${REPORT_FILE:-earcng-report.txt}
	STAGE_UPLOADED=1
	{
		echo "eArcNG report: $(date -u '+%Y-%m-%d %H:%M UTC'), installer $(local_version)"
		echo
		echo "== TV"
		tv 'sh -s' <<'TVEOF' || echo "(failed: exit $?)"
# stdin - не канал ssh: иначе luna-send на ТВ ничего не выводит (OLED65M59LA, 10.3.0)
info=$(luna-send -n 1 luna://com.webos.service.tv.systemproperty/getSystemInfo \
	'{"keys":["modelName","firmwareVersion","sdkVersion","boardType"]}' </dev/null 2>/dev/null)
echo "system info: ${info:-unavailable}"
TVEOF
		tv "echo \"installed bridge: \$(python3 '$RDIR/cec_volume_bridge.py' --version 2>/dev/null || echo none)\"" \
			|| echo "(failed: exit $?)"
		echo
		check "the TV" || echo "(preflight failed: exit $?)"
		echo
		echo "== status"
		tv "sh '$STAGE/backend/remote-setup.sh' status" || echo "(failed: exit $?)"
		echo
		echo "== log"
		tv "sh '$STAGE/backend/remote-setup.sh' log" || echo "(failed: exit $?)"
		tv "rm -rf '$STAGE'" >/dev/null 2>&1 || true
	} 2>&1 | redact_tv "$TV" | tee "$file"
	STAGE_UPLOADED=0
	echo
	echo "Saved: $file"
	if command -v pbcopy >/dev/null 2>&1 && pbcopy < "$file"; then
		echo "Copied to the clipboard."
	elif command -v wl-copy >/dev/null 2>&1 && wl-copy < "$file"; then
		echo "Copied to the clipboard."
	elif command -v xclip >/dev/null 2>&1 && xclip -selection clipboard < "$file"; then
		echo "Copied to the clipboard."
	elif command -v xsel >/dev/null 2>&1 && xsel --clipboard --input < "$file"; then
		echo "Copied to the clipboard."
	elif command -v clip.exe >/dev/null 2>&1 && clip.exe < "$file"; then
		echo "Copied to the clipboard."
	fi
	echo "Paste it into a new issue: https://github.com/emoorpheus/earcng/issues/new?template=report.yml"
}

upload() {
	STAGE_UPLOADED=1
	(cd "$ROOT" && COPYFILE_DISABLE=1 tar -cf - backend app) \
		| tv "rm -rf '$STAGE' && mkdir -p '$STAGE' && tar -xf - -C '$STAGE'"
}

install_from_stage() {
	local force_q rc=0
	force_q=$(quote_args "${FORCE:-}")
	echo "== install"
	tv "FORCE=${force_q% } sh '$STAGE/backend/remote-setup.sh' install '$STAGE'; rc=\$?; rm -rf '$STAGE'; exit \$rc" || rc=$?
	STAGE_UPLOADED=0
	return "$rc"
}

# remote-setup.sh <действие> на ТВ. Без установленного бэкенда (например, приложение поставлено через Homebrew
# Channel, а «Установить» на экране настроек ещё не нажато) status/log/uninstall выполняет копия из пакета
# приложения, остальное - понятное сообщение вместо "sh: can't open .../remote-setup.sh"
setup() {
	local action=$1 rc=0
	shift
	tv "S='$RDIR/remote-setup.sh'
if [ ! -f \"\$S\" ]; then
	S=
	case $action in status | log | uninstall)
		for base in \${APP_BASES:-/media/developer/apps/usr/palm/applications /media/cryptofs/apps/usr/palm/applications}; do
			if [ -z \"\$S\" ] && [ -f \"\$base/$APP_ID/backend/remote-setup.sh\" ]; then S=\$base/$APP_ID/backend/remote-setup.sh; fi
		done
	esac
	if [ -z \"\$S\" ]; then exit $NO_BACKEND; fi
fi
sh \"\$S\" $action $(quote_args "$@")" || rc=$?
	if [[ $rc -eq $NO_BACKEND ]]; then not_installed "$action"; fi
	return "$rc"
}

not_installed() {
	local hint="install: $0 root@<TV-IP> install, or the eArcNG app from Homebrew Channel + Install on its settings screen"
	case $1 in
		status)
			echo missing
			echo "eArcNG is not installed on this TV - $hint"
			exit 0
			;;
		uninstall)
			echo "nothing to uninstall: eArcNG is not installed on this TV"
			exit 0
			;;
		*)
			echo "error: the eArcNG backend is not installed on this TV - $hint" >&2
			exit 1
			;;
	esac
}

try_dry_run() {
	local secs=${TRY_SECONDS:-90} rc=0
	if ! [[ $secs =~ ^[0-9]+$ ]]; then
		echo "TRY_SECONDS must be a whole number" >&2
		exit 2
	fi
	upload
	echo "== dry run on the TV for ${secs}s (Ctrl+C stops). Nothing is installed or sent to the CEC bus/overlay."
	echo "   Press: 3 single taps, 5 fast taps, hold 2 s, mute twice, then change volume in your soundbar's app or remote."
	tv_tty "python3 '$STAGE/backend/cec_volume_bridge.py' --dry-run --debug --log-file /dev/null --exit-after $secs $(quote_args "$@"); rc=\$?; rm -rf '$STAGE'; exit \$rc" || rc=$?
	STAGE_UPLOADED=0
	return "$rc"
}

case $MODE in
	check)
		check
		tv "rm -rf '$STAGE'"
		STAGE_UPLOADED=0
		;;
	try) try_dry_run "$@" ;;
	install)
		check
		install_from_stage
		echo "Done. Press volume +/- on the LG remote. Settings: open eArcNG from the app list. Log: $0 $TV log"
		;;
	status | log | restart | uninstall) setup "$MODE" ;;
	args | ui) setup "$MODE" "$@" ;;
	report) report ;;
	monitor)
		echo "Press volume keys (Ctrl+C to stop). Dry run: nothing is sent to the bus or the overlay."
		rc=0
		tv_tty "if [ ! -f '$RDIR/cec_volume_bridge.py' ]; then exit $NO_BACKEND; fi
python3 '$RDIR/cec_volume_bridge.py' --dry-run --debug --log-file /dev/null $(quote_args "$@")" || rc=$?
		if [[ $rc -eq $NO_BACKEND ]]; then not_installed monitor; fi
		exit "$rc"
		;;
	*) usage ;;
esac
