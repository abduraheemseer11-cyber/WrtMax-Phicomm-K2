#!/usr/bin/env bash
# =============================================================================
#  WrtMax Firmware Solutions - Phicomm K2 build driver (OpenWrt or ImmortalWrt)
#  Technical support: 776 538 297
#
#  ./build.sh [all|prepare|config|compile|check]
#
#  Environment (all optional):
#    FLAVOR          openwrt (default) | immortalwrt          -> flavors/<name>.env
#    K2_VARIANT      v22.5 (default) | v22.4 | psg1218b        -> device profile
#                    v22.5 / v22.4 = official K2 firmware version that is on the router
#                    ("v22.5 or newer" has the permanent_config partition); psg1218b = gigabit Rev. B
#    WRTMAX_PROFILE  lean (default, smallest) | full
#    SRC_REF         tag or branch of the source tree (overrides the flavor default)
#    MAX_IMAGE_BYTES size gate, default 7340032 (7 MiB = "7.00 MB" in Windows)
#    CACHE_DIR       directory for persistent dl/ and ccache
# =============================================================================
set -Eeuo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
STAGE="${1:-all}"

log()  { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }
warn() { printf '\033[1;33mWARN: %s\033[0m\n' "$*"; }
die()  { printf '\033[1;31mERROR: %s\033[0m\n' "$*" >&2; exit 1; }
trap 'die "build failed at line $LINENO (stage: $STAGE)"' ERR

# ------------------------------------------------------------------ settings
FLAVOR="${FLAVOR:-openwrt}"
[ -f "$ROOT/flavors/$FLAVOR.env" ] || die "unknown FLAVOR '$FLAVOR' (see flavors/*.env)"
USER_REF="${SRC_REF:-${OPENWRT_TAG:-}}"
# shellcheck disable=SC1090
. "$ROOT/flavors/$FLAVOR.env"
[ -n "$USER_REF" ] && SRC_REF="$USER_REF"

K2_VARIANT="${K2_VARIANT:-v22.5}"
case "$K2_VARIANT" in
	v22.5)    K2_DEVICE="phicomm_k2-v22.5" ;;
	v22.4)    K2_DEVICE="phicomm_k2-v22.4" ;;
	psg1218b) K2_DEVICE="phicomm_psg1218b" ;;
	*) die "K2_VARIANT must be v22.5, v22.4 or psg1218b" ;;
esac
WRTMAX_PROFILE="${WRTMAX_PROFILE:-lean}"
[ -f "$ROOT/profiles/$WRTMAX_PROFILE.config" ] || die "unknown WRTMAX_PROFILE '$WRTMAX_PROFILE'"

WORKDIR="${WORKDIR:-$ROOT/work/$FLAVOR}"
SRC="$WORKDIR/openwrt"
OUT="${OUT_DIR:-$ROOT/output/$FLAVOR}"
JOBS="${JOBS:-$(nproc 2>/dev/null || echo 2)}"
MAX_IMAGE_BYTES="${MAX_IMAGE_BYTES:-7340032}"

echo "flavor=$FLAVOR ($SRC_REF) device=$K2_DEVICE profile=$WRTMAX_PROFILE limit=$MAX_IMAGE_BYTES bytes"

# ------------------------------------------------------------------ helpers
fix_repo_files() {
	log "Normalising line endings and executable bits (Windows uploads)"
	# -prune with absolute paths avoids matching /home/runner/work/... on CI,
	# and 'xargs -r' prevents sed from failing on an empty file list.
	find "$ROOT" \
		\( -path "$ROOT/work"   -o \
		   -path "$ROOT/output" -o \
		   -path "$ROOT/.git"   \) -prune -o \
		-type f ! -name '*.png' ! -name '*.zip' -print0 \
		| xargs -0 -r sed -i 's/\r$//'
	chmod +x "$ROOT"/build.sh "$ROOT"/scripts/*.sh "$ROOT"/scripts/*.py "$ROOT"/scripts/i18n/*.py 2>/dev/null || true
	chmod +x "$ROOT"/config/superchannel/*/*.py 2>/dev/null || true
	local d
	for d in files/etc/init.d files/etc/uci-defaults files/usr/sbin files/usr/libexec/rpcd files/etc/hotplug.d/net; do
		[ -d "$ROOT/$d" ] && find "$ROOT/$d" -type f -exec chmod +x {} +
	done
}

clone_source() {
	if [ -d "$SRC/.git" ]; then echo "source tree already present - reusing"; return; fi
	mkdir -p "$WORKDIR"
	local ref="$SRC_REF"
	if git ls-remote --exit-code --tags "$SRC_REPO" "refs/tags/$ref" >/dev/null 2>&1; then
		echo "using tag $ref"
	elif git ls-remote --exit-code --heads "$SRC_REPO" "refs/heads/$ref" >/dev/null 2>&1; then
		echo "using branch $ref"
	elif [ -n "${SRC_FALLBACK_BRANCH:-}" ] && git ls-remote --exit-code --heads "$SRC_REPO" "refs/heads/$SRC_FALLBACK_BRANCH" >/dev/null 2>&1; then
		warn "$ref not found in $SRC_REPO - falling back to branch $SRC_FALLBACK_BRANCH"
		ref="$SRC_FALLBACK_BRANCH"
	else
		echo "latest tags available:"; git ls-remote --tags --refs "$SRC_REPO" | sed 's|.*refs/tags/||' | sort -V | tail -n 8
		die "reference '$SRC_REF' not found in $SRC_REPO (set SRC_REF to a tag or branch)"
	fi
	git -c advice.detachedHead=false clone --depth 1 --branch "$ref" "$SRC_REPO" "$SRC"
	(cd "$SRC" && git log -1 --format='source commit: %h %cd %s')
}

kernel_config_file() {
	local dir="$SRC/target/linux/ramips/mt7620" ver f
	ver=$(sed -n 's/^KERNEL_PATCHVER[[:space:]]*:\{0,1\}=[[:space:]]*//p' "$SRC/target/linux/ramips/Makefile" | head -n1 | tr -d '[:space:]')
	f="$dir/config-$ver"
	[ -n "$ver" ] && [ -f "$f" ] || f=$(ls "$dir"/config-* 2>/dev/null | sort -V | tail -n1)
	[ -f "$f" ] || die "kernel config for ramips/mt7620 not found in $dir"
	echo "$f"
}

make_seed() { # writes $WORKDIR/seed.config and $WORKDIR/required.txt
	sed "s|@K2_DEVICE@|$K2_DEVICE|g" "$ROOT/packages.config" > "$WORKDIR/seed.core"
	cat "$WORKDIR/seed.core" "$ROOT/profiles/$WRTMAX_PROFILE.config" > "$WORKDIR/seed.config"
	{ sed "s|@K2_DEVICE@|$K2_DEVICE|g" "$ROOT/required-symbols.txt"
	  [ -f "$ROOT/profiles/$WRTMAX_PROFILE.required" ] && cat "$ROOT/profiles/$WRTMAX_PROFILE.required"
	} > "$WORKDIR/required.txt"
}

# ------------------------------------------------------------------ stages
prepare() {
	fix_repo_files

	log "Checking logo assets (budget: logo < 18 KB, favicon < 5 KB)"
	local lg fv
	lg=$(wc -c < "$ROOT/files/www/luci-static/wrtmax/logo.png")
	fv=$(wc -c < "$ROOT/files/www/luci-static/wrtmax/favicon.png")
	echo "logo.png=$lg bytes  favicon.png=$fv bytes"
	[ "$lg" -lt 18432 ] || die "logo.png is larger than 18 KB"
	[ "$fv" -lt 5120 ]  || die "favicon.png is larger than 5 KB"

	log "Fetching $FLAVOR_NAME ($SRC_REF)"
	clone_source

	if [ -n "${CACHE_DIR:-}" ]; then
		log "Linking persistent caches ($CACHE_DIR)"
		mkdir -p "$CACHE_DIR/dl" "$CACHE_DIR/ccache"
		[ -L "$SRC/dl" ] || rm -rf "$SRC/dl"
		[ -L "$SRC/.ccache" ] || rm -rf "$SRC/.ccache"
		ln -sfn "$CACHE_DIR/dl" "$SRC/dl"
		ln -sfn "$CACHE_DIR/ccache" "$SRC/.ccache"
	fi

	log "Feeds"
	(cd "$SRC" && ./scripts/feeds update -a && ./scripts/feeds install -a)

	log "WrtMax packages"
	rm -rf "$SRC/package/wrtmax"
	cp -a "$ROOT/package/wrtmax" "$SRC/package/wrtmax"

	log "Patches (Super Channel)"
	sh "$ROOT/scripts/apply-patches.sh" "$SRC" "$ROOT/patches"
	python3 "$ROOT/scripts/superchannel.py" "$SRC"

	log "LuCI theme branding"
	python3 "$ROOT/scripts/patch-luci-theme.py" "$SRC"

	log "Kernel config fragment"
	local kcfg
	kcfg=$(kernel_config_file)
	echo "using $(basename "$kcfg")"
	if ! grep -q 'WrtMax additions' "$kcfg"; then
		cat "$ROOT/kernel/config.append" >> "$kcfg"
	fi

	log "Root filesystem overlay"
	rm -rf "$SRC/files"
	cp -a "$ROOT/files" "$SRC/files"
	local base
	base="$FLAVOR_NAME $(echo "$SRC_REF" | sed 's/^v//')"
	sed -i "s|@BASE_DESC@|$base|g" "$SRC/files/etc/openwrt_release"
	chmod 755 "$SRC"/files/etc/init.d/* "$SRC"/files/etc/uci-defaults/* "$SRC"/files/usr/sbin/* \
	          "$SRC"/files/usr/libexec/rpcd/* "$SRC"/files/etc/hotplug.d/net/*
}

configure() {
	[ -d "$SRC" ] || die "run './build.sh prepare' first"
	log "Seeding .config ($K2_DEVICE, profile $WRTMAX_PROFILE) and running defconfig"
	make_seed
	cp "$WORKDIR/seed.config" "$SRC/.config"
	(cd "$SRC" && make defconfig)

	log "Pruning default packages of $FLAVOR_NAME that WrtMax does not use"
	python3 "$ROOT/scripts/prune-config.py" "$SRC" "$ROOT/flavors/deny-packages.txt" \
		"$WORKDIR/seed.core" "$ROOT/profiles/$WRTMAX_PROFILE.config"

	# --- NEW: force required packages back to =y, then re-resolve -------------
	# OpenWrt / ImmortalWrt v24.10 exposes several providers for the virtual
	# 'wpad' package.  If a default provider other than wpad-mbedtls is
	# selected anywhere (target default, full profile, feed dependency),
	# Kconfig demotes our explicit 'wpad-mbedtls=y' to '=m' - it is built but
	# not included in the image.  This step disables every alternative
	# provider and pins every required symbol back to =y, then re-resolves.
	log "Forcing required symbols back to =y (guards against v24.10 provider demotion)"
	python3 - "$SRC/.config" "$WORKDIR/required.txt" <<'PYEOF'
import sys, re
cfg_path, req_path = sys.argv[1], sys.argv[2]

required = set()
for line in open(req_path):
    line = line.strip()
    if line.startswith('CONFIG_') and line.endswith('=y'):
        required.add(line[:-2])

# Alternative providers of the 'wpad' virtual package must stay disabled.
conflicting = {
    'CONFIG_PACKAGE_wpad-basic-mbedtls',
    'CONFIG_PACKAGE_wpad-basic-wolfssl',
    'CONFIG_PACKAGE_wpad-wolfssl',
    'CONFIG_PACKAGE_wpad-openssl',
    'CONFIG_PACKAGE_wpad-mini',
}

lines = open(cfg_path).read().splitlines()
out, seen = [], set()
for l in lines:
    m_notset = re.match(r'^# (CONFIG_[A-Za-z0-9_]+) is not set$', l)
    if m_notset and m_notset.group(1) in conflicting:
        out.append(l); continue
    m_set = re.match(r'^(CONFIG_[A-Za-z0-9_]+)=', l)
    if m_set and m_set.group(1) in conflicting:
        out.append('# ' + m_set.group(1) + ' is not set')
        continue
    if m_set and m_set.group(1) in required:
        if m_set.group(1) not in seen:
            out.append(m_set.group(1) + '=y'); seen.add(m_set.group(1))
    else:
        out.append(l)
for sym in required - seen:
    out.append(sym + '=y')
open(cfg_path, 'w').write('\n'.join(out) + '\n')
PYEOF
	(cd "$SRC" && make defconfig)

	log "Verifying required symbols"
	sh "$ROOT/scripts/verify-config.sh" "$SRC/.config" "$WORKDIR/required.txt" || die "required symbols missing (see FAIL lines above)"

	mkdir -p "$OUT"
	cp "$SRC/.config" "$OUT/wrtmax-k2.config"
	grep -E '^CONFIG_PACKAGE_[^=]+=y$' "$SRC/.config" | sed 's/^CONFIG_PACKAGE_//;s/=y$//' | sort > "$OUT/selected-packages.txt"
	echo "$(wc -l < "$OUT/selected-packages.txt") packages selected (list: selected-packages.txt)"
}

compile() {
	[ -f "$SRC/.config" ] || die "run './build.sh config' first"
	cd "$SRC"
	log "Downloading sources"
	make download -j"$JOBS" || make download -j1 V=s
	find dl -size -1024c -exec rm -f {} + 2>/dev/null || true

	log "Compiling with $JOBS jobs (this takes a while)"
	make -j"$JOBS" || { warn "parallel build failed - retrying single-threaded with full log"; make -j1 V=s; }

	post_checks
	collect
}

post_checks() {
	cd "$SRC"
	log "Post-build verification"

	local regdb rdir rc rootfs
	regdb=$(find build_dir -type f -name regulatory.db -path '*wireless-regdb*' | head -n1 || true)
	[ -n "$regdb" ] || die "regulatory.db not produced by the wireless-regdb package"
	rdir=$(dirname "$regdb")
	set +e; python3 "$ROOT/scripts/regdb-has-country.py" "$regdb" CT; rc=$?; set -e
	case $rc in
		0) ;;
		1) die "country CT is NOT in regulatory.db - Super Channel patch did not take effect" ;;
		*) if grep -q '^country CT:' "$rdir/db.txt" 2>/dev/null; then warn "could not parse regulatory.db, but db.txt contains CT"; else die "regulatory.db unreadable and CT not in db.txt"; fi ;;
	esac
	rootfs=$(find build_dir -maxdepth 2 -type d -name 'root-ramips' | head -n1 || true)
	[ -n "$rootfs" ] || die "root filesystem directory not found"
	cmp -s "$regdb" "$rootfs/lib/firmware/regulatory.db" || warn "regulatory.db in rootfs differs from the compiled one"

	local kc
	kc=$(find build_dir -maxdepth 4 -type f -path '*linux-ramips_mt7620*' -name .config | head -n1 || true)
	if [ -n "$kc" ]; then
		echo "kernel CPU_FREQ: $(grep -E '^(# )?CONFIG_CPU_FREQ[= ]' "$kc" | head -n1)  (informational)"
		echo "kernel NF_FLOW_TABLE: $(grep -E '^(# )?CONFIG_NF_FLOW_TABLE[= ]' "$kc" | head -n1)"
	fi

	sh "$ROOT/scripts/verify-rootfs.sh" "$rootfs" || die "rootfs policy check failed"

	local bin
	bin=$(find bin/targets/ramips/mt7620 -name "*-ramips-mt7620-${K2_DEVICE}-squashfs-sysupgrade.bin" | head -n1 || true)
	[ -n "$bin" ] || { ls bin/targets/ramips/mt7620 || true; die "sysupgrade image for $K2_DEVICE not found in bin/targets"; }
	sh "$ROOT/scripts/size-report.sh" "$SRC" || true
	if ! sh "$ROOT/scripts/check-size.sh" "$bin" "$MAX_IMAGE_BYTES"; then
		mkdir -p "$OUT"; cp "$bin" "$OUT/OVERSIZE-$(basename "$bin")"
		die "image does not fit the size budget (see report above)"
	fi
}

collect() {
	cd "$SRC"
	log "Collecting output"
	mkdir -p "$OUT"
	local bin name
	bin=$(find bin/targets/ramips/mt7620 -name "*-ramips-mt7620-${K2_DEVICE}-squashfs-sysupgrade.bin" | head -n1)
	name="WrtMax-K2-${FLAVOR}-${K2_VARIANT}-sysupgrade.bin"
	cp "$bin" "$OUT/$name"
	(cd "$OUT" && sha256sum "$name" > "$name.sha256")
	find bin/targets/ramips/mt7620 -name '*.manifest' -exec cp {} "$OUT/" \; 2>/dev/null || true
	ls -la "$OUT"
	log "DONE - flash $OUT/$name (Breed web UI or LuCI > Backup/Flash)"
}

case "$STAGE" in
	prepare) prepare ;;
	config)  configure ;;
	compile) compile ;;
	check)   post_checks ;;
	all)     prepare; configure; compile ;;
	*) die "unknown stage '$STAGE' (use all|prepare|config|compile|check)" ;;
esac
