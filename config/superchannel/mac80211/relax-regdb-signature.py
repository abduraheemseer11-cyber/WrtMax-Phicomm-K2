#!/usr/bin/env python3
"""WrtMax: make sure cfg80211 does not demand a signed regulatory.db.

usage: relax-regdb-signature.py <path to package/kernel/mac80211/Makefile>
OpenWrt builds the backports with 'allnoconfig', so CFG80211_REQUIRE_SIGNED_REGDB is
normally off already.  This script removes it from any config-y list in case a
future tree enables it, which would make cfg80211 reject our CT-enabled database.
"""
import re
import sys


def main():
    if len(sys.argv) != 2:
        print("usage: relax-regdb-signature.py <mac80211 Makefile>")
        return 2
    path = sys.argv[1]
    with open(path, "r", encoding="utf-8") as f:
        text = f.read()
    pat = re.compile(r"[ \t]*CFG80211_REQUIRE_SIGNED_REGDB\b[ \t]*")
    new, n = pat.subn(" ", text)
    if n:
        with open(path, "w", encoding="utf-8") as f:
            f.write(new)
        print("wrtmax: removed CFG80211_REQUIRE_SIGNED_REGDB from %s (%d place(s))" % (path, n))
    else:
        print("wrtmax: signed regdb is not enforced by this mac80211 build - nothing to relax")
    return 0


if __name__ == "__main__":
    sys.exit(main())
