#!/usr/bin/env python3
"""Fail if a T('...') string used by a WrtMax view has no Arabic translation."""
import glob
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RES = os.path.join(ROOT, "files/www/luci-static/resources")
DICT = os.path.join(ROOT, "files/www/luci-static/wrtmax/wrtmax-i18n-ar.js")

with open(DICT, encoding="utf-8") as f:
    raw = f.read()
m = re.search(r"window\.WRTMAX_AR = (\{.*?\n\});\nwindow\.WRTMAX_AR_RX", raw, re.S)
if not m:
    print("cannot parse dictionary")
    sys.exit(2)
dic = json.loads(m.group(1))

used = set()
for f in glob.glob(os.path.join(RES, "view/wrtmax/*.js")) + [os.path.join(RES, "wrtmax/lib.js")]:
    with open(f, encoding="utf-8") as fh:
        src = fh.read()
    for mm in re.finditer(r"T\('((?:[^'\\]|\\.)*)'\)", src):
        used.add(mm.group(1).replace("\\'", "'"))
    # strings declared in data structures (mode cards, feature list, shield labels, mode names)
    for mm in re.finditer(r"\[ '(?:ap|wisp|router|bridge)', '([^']*)', '([^']*)' \]", src):
        used.update(mm.groups())
    if f.endswith("about.js"):
        blk = src[src.index("const feats"):src.index("];", src.index("const feats"))]
        used.update(re.findall(r"'([^']+)'", blk))
    if f.endswith("security.js"):
        blk = src[src.index("const LABELS"):src.index("};")]
        used.update(re.findall(r": '([^']+)'", blk))
menu = os.path.join(ROOT, "files/usr/share/luci/menu.d/luci-app-wrtmax.json")
with open(menu, encoding="utf-8") as fh:
    for node in json.load(fh).values():
        used.add(node["title"])
used.update(["Access Point", "Home Router", "WISP / Repeater", "Wireless Bridge", "Technical support"])

missing = sorted(s for s in used if s not in dic)
print("%d UI strings, %d dictionary entries" % (len(used), len(dic)))
for s in missing:
    print("  MISSING:", s)
sys.exit(1 if missing else 0)
