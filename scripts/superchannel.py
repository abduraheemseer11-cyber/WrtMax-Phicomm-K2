#!/usr/bin/env python3
"""Wire the WrtMax Super Channel files into an OpenWrt tree.

usage: superchannel.py <openwrt source dir>

 1. package/firmware/wireless-regdb/Makefile : run wrtmax/inject-ct.py after the
    package is compiled so regulatory.db contains country CT.
 2. package/kernel/mac80211 : make sure regdb signature enforcement is off.
The files used here come from patches/901 and patches/902 (apply-patches.sh).
Exits non-zero when something cannot be wired, so CI fails early instead of
producing a firmware without Super Channel.
"""
import os
import re
import subprocess
import sys

MARK = "# WrtMax super channel"


def wire_regdb(src):
    mk = os.path.join(src, "package/firmware/wireless-regdb/Makefile")
    helper = os.path.join(src, "package/firmware/wireless-regdb/wrtmax/inject-ct.py")
    if not os.path.isfile(mk):
        print("ERROR: %s not found" % mk)
        return False
    if not os.path.isfile(helper):
        print("ERROR: %s missing - apply patches/901 first" % helper)
        return False
    with open(mk, "r", encoding="utf-8") as f:
        text = f.read()
    if MARK in text:
        print("regdb Makefile already wired")
        return True
    hook = ("\t%s\n"
            "\tpython3 $(CURDIR)/wrtmax/inject-ct.py $(PKG_BUILD_DIR) $(CURDIR)/wrtmax/ct-country.txt\n" % MARK)
    m = re.search(r"^define Build/Compile[ \t]*\n(.*?)^endef", text, re.M | re.S)
    if m:
        text = text[:m.end(1)] + hook + text[m.end(1):]
        how = "appended to existing Build/Compile"
    else:
        block = "define Build/Compile\n\t$(call Build/Compile/Default)\n%sendef\n\n" % hook
        anchor = re.search(r"^define Package/wireless-regdb/install", text, re.M)
        if not anchor:
            print("ERROR: cannot find an anchor in the wireless-regdb Makefile")
            return False
        text = text[:anchor.start()] + block + text[anchor.start():]
        how = "new Build/Compile added"
    with open(mk, "w", encoding="utf-8") as f:
        f.write(text)
    print("regdb Makefile wired (%s)" % how)
    return True


def relax_signature(src):
    mk = os.path.join(src, "package/kernel/mac80211/Makefile")
    helper = os.path.join(src, "package/kernel/mac80211/wrtmax/relax-regdb-signature.py")
    if not os.path.isfile(mk) or not os.path.isfile(helper):
        print("ERROR: mac80211 Makefile or helper missing (apply patches/902 first)")
        return False
    return subprocess.call([sys.executable, helper, mk]) == 0


def main():
    if len(sys.argv) != 2:
        print(__doc__)
        return 2
    src = sys.argv[1]
    ok = wire_regdb(src) and relax_signature(src)
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
