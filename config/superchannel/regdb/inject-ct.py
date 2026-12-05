#!/usr/bin/env python3
"""WrtMax: add country CT to wireless-regdb's db.txt and rebuild regulatory.db.

usage: inject-ct.py <wireless-regdb build dir> <ct-country.txt>
Runs inside the wireless-regdb package build (wired in by scripts/superchannel.py).
"""
import os
import subprocess
import sys


def main():
    if len(sys.argv) != 3:
        print("usage: inject-ct.py <build_dir> <ct-country.txt>")
        return 2
    build, block_file = sys.argv[1], sys.argv[2]
    db_txt = os.path.join(build, "db.txt")
    if not os.path.isfile(db_txt):
        print("wrtmax: db.txt not found in %s" % build)
        return 1
    with open(db_txt, "r", encoding="utf-8") as f:
        text = f.read()
    if "country CT:" not in text:
        with open(block_file, "r", encoding="utf-8") as f:
            block = f.read()
        if not text.endswith("\n"):
            text += "\n"
        with open(db_txt, "w", encoding="utf-8") as f:
            f.write(text + block)
        print("wrtmax: country CT appended to db.txt")
    else:
        print("wrtmax: country CT already present in db.txt")

    tool = os.path.join(build, "db2fw.py")
    if not os.path.isfile(tool):
        print("wrtmax: db2fw.py missing in %s - cannot rebuild regulatory.db" % build)
        return 1
    out = os.path.join(build, "regulatory.db")
    if os.path.exists(out):
        os.remove(out)
    subprocess.check_call([sys.executable, tool, out, db_txt], cwd=build)
    print("wrtmax: regulatory.db rebuilt (%d bytes)" % os.path.getsize(out))
    return 0


if __name__ == "__main__":
    sys.exit(main())
