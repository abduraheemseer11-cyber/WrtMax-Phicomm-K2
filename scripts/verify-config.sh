#!/bin/sh
# usage: verify-config.sh <.config> <required-symbols.txt>
# Fails when a required symbol did not survive `make defconfig` (wrong package name,
# missing dependency, ...). Lines starting with '?' are advisory.
CFG="$1"; REQ="$2"
[ -f "$CFG" ] && [ -f "$REQ" ] || { echo "usage: $0 <.config> <required-symbols.txt>"; exit 2; }
fail=0; checked=0
while IFS= read -r line || [ -n "$line" ]; do
	case "$line" in ''|'#'" "[A-Za-z]*) ;; esac
	adv=0
	case "$line" in \?*) adv=1; line="${line#\?}" ;; esac
	case "$line" in
		'# CONFIG_'*' is not set')
			sym=${line#'# '}; sym=${sym%' is not set'}
			checked=$((checked+1))
			if grep -Eq "^${sym}=(y|m)$" "$CFG"; then
				if [ $adv = 1 ]; then echo "WARN  $sym should be unset but is enabled"; else echo "FAIL  $sym must be unset but is enabled"; fail=1; fi
			fi ;;
		CONFIG_*=*)
			checked=$((checked+1))
			if ! grep -Fxq "$line" "$CFG"; then
				got=$(grep -E "^${line%%=*}=|^# ${line%%=*} is not set" "$CFG" | head -n1)
				if [ $adv = 1 ]; then echo "WARN  $line (got: ${got:-absent})"
				else echo "FAIL  $line (got: ${got:-absent - package name wrong or dependency missing})"; fail=1; fi
			fi ;;
	esac
done < "$REQ"
echo "checked $checked symbols"
[ $fail = 0 ] && echo "verify-config: OK" || echo "verify-config: FAILED"
exit $fail
