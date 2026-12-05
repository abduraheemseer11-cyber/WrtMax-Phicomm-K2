#!/usr/bin/env bash
# =============================================================================
#  WrtMax Firmware Solutions - Phicomm K2 (PSG1218)  OpenWrt v23.05.5 build driver
#  Technical support: 776 538 297
#
#  ./build.sh [all|prepare|config|compile|check]
#     prepare : clone OpenWrt, feeds, patches, overlay, theme, kernel fragment
#     config  : seed .config from packages.config + defconfig + verify symbols
#     compile : download + build + post-build verification + collect output
# =============================================================================
set -Eeuo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OPENWRT_TAG="${OPENWRT_TAG:-v23.05.5}"
OPENWRT_REPO="${OPENWRT_REPO:-https://github.com/openwrt/openwrt.git}"
WORKDIR="${WORKDIR:-$ROOT/work}"
SRC="$WORKDIR/openwrt"
OUT="${OUT_DIR:-$ROOT/output}"
JOBS="${JOBS:-$(nproc 2>/dev/null || echo 2)}"
MAX_IMAGE_BYTES="${MAX_IMAGE_BYTES:-7969177}"     # 7.6 MiB
PROFILE_BIN="openwrt-ramips-mt7620-phicomm_psg1218a-squashfs-sysupgrade.bin"
STAGE="${1:-all}"

log()  { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }
warn() { printf '\033[1;33mWARN: %s\033[0m\n' "$*"; }
die()  { printf '\033[1;31mERROR: %s\033[0m\n' "$*" >&2; exit 1; }
trap 'die "build failed at line $LINENO (stage: $STAGE)"' ERR

# ------------------------------------------------------------------ helpers
fix_repo_files() {
	log "Normalising line endings and executable bits (Windows uploads)"
	# NOTE: run find *relative to ROOT* so the exclude patterns ('./work/*' etc.)
	# never match the absolute path of the CI runner itself (which contains
	# "/work/" on GitHub Actions).  xargs -r guarantees that sed is never
	# invoked with zero arguments.
	( cd "$ROOT" && find . -type f \
		-not -path './work/*' -not -path './output/*' -not -path './.git/*' \
		-not -path './.cache-wrtmax/*' \
		-not -name '*.png' -not -name '*.zip' -print0 \
	  | xargs -0 -r sed -i 's/\r$//' )
	chmod +x "$ROOT"/build.sh 2>/dev/null || true
	if compgen -G "$ROOT/scripts/*.sh" >/dev/null; then chmod +x "$ROOT"/scripts/*.sh; fi
	if compgen -G "$ROOT/scripts/*.py" >/dev/null; then chmod +x "$ROOT"/scripts/*.py; fi
	if compgen -G "$ROOT/config/superchannel/*/*.py" >/dev/null; then
		chmod +x "$ROOT"/config/superchannel/*/*.py
	fi
	local d
	for d in files/etc/init.d files/etc/uci-defaults files/usr/sbin \
	         files/usr/libexec/rpcd files/etc/hotplug.d/net; do
		if [ -d "$ROOT/$d" ]; then
			find "$ROOT/$d" -type f -exec chmod +x {} +
		fi
	done
}

prepare() {
	fix_repo_files

	log "Checking logo assets (budget: logo < 18 KB, favicon < 5 KB)"
	local lg fv
	lg=$(wc -c < "$ROOT/files/www/luci-static/wrtmax/logo.png")
	fv=$(wc -c < "$ROOT/files/www/luci-static/wrtmax/favicon.png")
	echo "logo.png=$lg bytes  favicon.png=$fv bytes"
	[ "$lg" -lt 18432 ] || die "logo.png is larger than 18 KB"
	[ "$fv" -lt 5120 ]  || die "favicon.png is larger than 5 KB"

	log "Fetching OpenWrt $OPENWRT_TAG"
	mkdir -p "$WORKDIR"
	if [ ! -d "$SRC/.git" ]; then
		git clone --depth 1 --branch "$OPENWRT_TAG" "$OPENWRT_REPO" "$SRC"
	else
		echo "source tree already present - reusing"
	fi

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
	local kcfg="$SRC/target/linux/ramips/mt7620/config-5.15"
	[ -f "$kcfg" ] || die "$kcfg not found - is this really OpenWrt 23.05 (kernel 5.15)?"
	if ! grep -q 'WrtMax additions' "$kcfg"; then
		cat "$ROOT/kernel/config-5.15.append" >> "$kcfg"
	fi

	log "Root filesystem overlay"
	rm -rf "$SRC/files"
	cp -a "$ROOT/files" "$SRC/files"
	# make sure the overlay keeps the right modes
	chmod 755 "$SRC"/files/etc/init.d/* "$SRC"/files/etc/uci-defaults/* \
	          "$SRC"/files/usr/sbin/* "$SRC"/files/usr/libexec/rpcd/* \
	          "$SRC"/files/etc/hotplug.d/net/*
}

configure() {
	[ -d "$SRC" ] || die "run './build.sh prepare' first"
	log "Seeding .config and running defconfig"
	cp "$ROOT/packages.config" "$SRC/.config"
	(cd "$SRC" && make defconfig)
	log "Verifying required symbols"
	sh "$ROOT/scripts/verify-config.sh" "$SRC/.config" "$ROOT/required-symbols.txt" \
		|| die "required symbols missing (see FAIL lines above)"
	mkdir -p "$OUT"
	cp "$SRC/.config" "$OUT/wrtmax-k2.config"
	(cd "$SRC" && ./scripts/diffconfig.sh > "$OUT/wrtmax-k2.diffconfig" 2>/dev/null || true)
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

	# --- Super Channel: CT must be compiled into regulatory.db
	local regdb rdir rc
	regdb=$(find build_dir -type f -name regulatory.db -path '*wireless-regdb*' | head -n1 || true)
	[ -n "$regdb" ] || die "regulatory.db not produced by the wireless-regdb package"
	rdir=$(dirname "$regdb")
	set +e; python3 "$ROOT/scripts/regdb-has-country.py" "$regdb" CT; rc=$?; set -e
	case $rc in
		0) ;;
		1) die "country CT is NOT in regulatory.db - Super Channel patch did not take effect" ;;
		*) if grep -q '^country CT:' "$rdir/db.txt" 2>/dev/null; then
		       warn "could not parse regulatory.db, but db.txt contains CT"
		   else
		       die "regulatory.db unreadable and CT not in db.txt"
		   fi ;;
	esac
	local rootfs
	rootfs=$(find build_dir -maxdepth 2 -type d -name 'root-ramips' | head -n1 || true)
	[ -n "$rootfs" ] || die "root filesystem directory not found"
	cmp -s "$regdb" "$rootfs/lib/firmware/regulatory.db" \
		|| warn "regulatory.db in rootfs differs from the compiled one"

	# --- Kernel: informational (cpufreq normally dropped on MT7620)
	local kc
	kc=$(find build_dir -maxdepth 4 -type f -path '*linux-ramips_mt7620*' -name .config | head -n1 || true)
	if [ -n "$kc" ]; then
		echo "kernel CPU_FREQ:        $(grep -E '^(# )?CONFIG_CPU_FREQ[= ]' "$kc" | head -n1)  (informational)"
		echo "kernel NF_FLOW_TABLE:   $(grep -E '^(# )?CONFIG_NF_FLOW_TABLE[= ]' "$kc" | head -n1)"
		echo "kernel NFT_FLOW_OFFLOAD: $(grep -E '^(# )?CONFIG_NFT_FLOW_OFFLOAD[= ]' "$kc" | head -n1)"
	fi

	# --- Policy checks on the final rootfs
	sh "$ROOT/scripts/verify-rootfs.sh" "$rootfs" || die "rootfs policy check failed"

	# --- Flash budget
	local bin
	bin=$(find bin/targets/ramips/mt7620 -name "$PROFILE_BIN" | head -n1 || true)
	[ -n "$bin" ] || die "$PROFILE_BIN not found in bin/targets"
	sh "$ROOT/scripts/check-size.sh" "$bin" "$MAX_IMAGE_BYTES" \
		|| die "image too large for the 8 MB flash budget"
}

collect() {
	cd "$SRC"
	log "Collecting output"
	mkdir -p "$OUT"
	local bin ver
	bin=$(find bin/targets/ramips/mt7620 -name "$PROFILE_BIN" | head -n1)
	ver=$(tr -d '\r\n' < "$ROOT/files/etc/wrtmax_release" | sed 's/[^A-Za-z0-9._-]/_/g')
	cp "$bin" "$OUT/WrtMax-K2-sysupgrade.bin"
	(cd "$OUT" && sha256sum WrtMax-K2-sysupgrade.bin > WrtMax-K2-sysupgrade.bin.sha256)
	find bin/targets/ramips/mt7620 -name '*.manifest' -exec cp {} "$OUT/" \; 2>/dev/null || true
	echo "release: $ver"
	ls -la "$OUT"
	log "DONE - flash $OUT/WrtMax-K2-sysupgrade.bin (Breed web UI or LuCI > Backup/Flash)"
}

case "$STAGE" in
	prepare) prepare ;;
	config)  configure ;;
	compile) compile ;;
	check)   post_checks ;;
	all)     prepare; configure; compile ;;
	*) die "unknown stage '$STAGE' (use all|prepare|config|compile|check)" ;;
esac
