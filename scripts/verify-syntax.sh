#!/usr/bin/env bash
# Static checks on every shell, JS, JSON, YAML, C, Python and patch file in the repo.
# usage: scripts/verify-syntax.sh        (exit code 0 = everything parses/compiles)
cd "$(dirname "$0")/.." || exit 2
fail=0
ok()   { printf '  ok    %s\n' "$1"; }
bad()  { printf '  FAIL  %s\n' "$1"; fail=1; }

echo "== shell"
while IFS= read -r f; do
	if head -n1 "$f" | grep -Eq '^#!.*(sh|bash|rc.common)'; then
		if sh -n "$f" 2>/dev/null || bash -n "$f" 2>/dev/null; then ok "$f"; else bad "$f"; fi
	fi
done < <(find . -type f -not -path './work/*' -not -path './output/*' -not -path './.git/*' -not -name '*.png' -not -name '*.patch' \( -path './files/*' -o -path './scripts/*' -o -name build.sh \))

echo "== javascript"
if command -v node >/dev/null; then
	while IFS= read -r f; do
		if node -e "const fs=require('fs');new Function(fs.readFileSync(process.argv[1],'utf8'))" "$f" 2>/dev/null; then ok "$f"; else bad "$f"; fi
	done < <(find files/www -name '*.js')
else echo "  (node not installed - skipped)"; fi

echo "== json"
while IFS= read -r f; do
	if python3 -c "import json,sys;json.load(open(sys.argv[1],encoding='utf-8'))" "$f" 2>/dev/null; then ok "$f"; else bad "$f"; fi
done < <(find files -name '*.json')

echo "== yaml"
while IFS= read -r f; do
	if python3 -c "import yaml,sys;yaml.safe_load(open(sys.argv[1],encoding='utf-8'))" "$f" 2>/dev/null; then ok "$f"; else bad "$f"; fi
done < <(find .github -name '*.yml')

echo "== python"
while IFS= read -r f; do
	if python3 -m py_compile "$f" 2>/dev/null; then ok "$f"; else bad "$f"; fi
done < <(find scripts config -name '*.py'); find . -name __pycache__ -type d -prune -exec rm -rf {} + 2>/dev/null

echo "== C (host compile with -Wall -Wextra -Werror)"
for f in package/wrtmax/*/src/*.c; do
	if gcc -Wall -Wextra -Werror -std=gnu99 -o /dev/null "$f" 2>/dev/null; then ok "$f"; else bad "$f"; fi
done

echo "== patches (apply to an empty tree)"
tmp=$(mktemp -d)
for p in patches/*.patch; do
	if (cd "$tmp" && patch -p1 --batch -s < "$OLDPWD/$p" >/dev/null 2>&1); then ok "$p"; else bad "$p"; fi
done
rm -rf "$tmp"

echo "== arabic dictionary coverage"
if python3 scripts/check-i18n.py >/tmp/i18n.out 2>&1; then ok "$(head -n1 /tmp/i18n.out)"; else cat /tmp/i18n.out; bad "missing Arabic translations"; fi

echo "== assets"
lg=$(wc -c < files/www/luci-static/wrtmax/logo.png); fv=$(wc -c < files/www/luci-static/wrtmax/favicon.png)
[ "$lg" -lt 18432 ] && ok "logo.png $lg bytes (< 18 KB)" || bad "logo.png $lg bytes"
[ "$fv" -lt 5120 ] && ok "favicon.png $fv bytes (< 5 KB)" || bad "favicon.png $fv bytes"

echo "== package names / profiles / flavors"
chkreq() { # <required file> <seed file>
	for s in $(grep -E '^CONFIG_PACKAGE_[A-Za-z0-9_.+-]+=y$' "$1" | sed 's/=y//'); do
		grep -Fxq "$s=y" "$2" && ok "$s in $2" || bad "$s required but not in $2"
	done
}
chkreq required-symbols.txt packages.config
chkreq profiles/full.required profiles/full.config
grep -q '@K2_DEVICE@' packages.config && grep -q '@K2_DEVICE@' required-symbols.txt && ok "device symbol is templated" || bad "device symbol template missing"
grep -q 'phicomm_psg1218a' packages.config required-symbols.txt && bad "stale device name phicomm_psg1218a (renamed upstream)" || ok "no stale device name"
for f in flavors/*.env; do
	if (. "./$f"; [ -n "$SRC_REPO" ] && [ -n "$SRC_REF" ] && [ -n "$IMG_PREFIX" ]); then ok "$f"; else bad "$f incomplete"; fi
done
python3 - <<'PYX' && ok "deny-packages.txt regexes compile" || bad "deny-packages.txt has an invalid regex"
import re,sys
for l in open('flavors/deny-packages.txt'):
    l=l.strip()
    if l and not l.startswith('#'): re.compile(l)
PYX
echo
[ $fail = 0 ] && echo "ALL CHECKS PASSED" || echo "SOME CHECKS FAILED"
exit $fail
