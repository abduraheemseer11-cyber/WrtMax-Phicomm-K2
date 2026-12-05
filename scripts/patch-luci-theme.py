#!/usr/bin/env python3
"""Inject the WrtMax stylesheet + script into every luci-theme-bootstrap template that
contains </head> (header and login/sysauth templates).  Discovery based, so it keeps
working if template file names differ between LuCI releases.

usage: patch-luci-theme.py <openwrt source dir>
"""
import glob
import os
import sys

MARK = "<!-- wrtmax -->"
INJECT = (MARK + '<link rel="stylesheet" href="/luci-static/wrtmax/wrtmax.css?v=1">'
          '<script src="/luci-static/wrtmax/wrtmax-i18n-ar.js?v=1" defer></script>'
          '<script src="/luci-static/wrtmax/wrtmax.js?v=1" defer></script>\n')


def main():
    if len(sys.argv) != 2:
        print(__doc__)
        return 2
    theme = os.path.join(sys.argv[1], "feeds/luci/themes/luci-theme-bootstrap")
    if not os.path.isdir(theme):
        print("ERROR: %s not found (feeds installed?)" % theme)
        return 1
    files = []
    for pat in ("**/*.ut", "**/*.htm", "**/*.html"):
        files += glob.glob(os.path.join(theme, pat), recursive=True)
    patched = 0
    for p in sorted(set(files)):
        with open(p, "r", encoding="utf-8", errors="surrogateescape") as f:
            t = f.read()
        if MARK in t:
            patched += 1
            continue
        if "</head>" not in t:
            continue
        t = t.replace("</head>", INJECT + "</head>", 1)
        with open(p, "w", encoding="utf-8", errors="surrogateescape") as f:
            f.write(t)
        patched += 1
        print("patched", os.path.relpath(p, sys.argv[1]))
    if patched == 0:
        print("ERROR: no template with </head> found in luci-theme-bootstrap")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
