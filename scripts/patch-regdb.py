#!/usr/bin/env python3
"""Replace the US block in wireless-regdb's db.txt with an unlocked one.
Keeps the DFS-FCC flag so DFS channels still require radar detection.
Local regulations are YOUR responsibility."""
import re, sys, glob
paths = glob.glob(sys.argv[1] + "/**/db.txt", recursive=True)
if not paths: sys.exit("db.txt not found")
new = """country US: DFS-FCC
\t(2400 - 2483 @ 40), (30)
\t(5150 - 5350 @ 80), (24)
\t(5470 - 5730 @ 160), (24)
\t(5730 - 5895 @ 80), (24)

"""
for p in paths:
    s = open(p).read()
    s2, n = re.subn(r"country US:.*?\n\n", new, s, count=1, flags=re.S)
    if n != 1: sys.exit("US block not found in " + p)
    open(p, "w").write(s2); print("patched", p)
