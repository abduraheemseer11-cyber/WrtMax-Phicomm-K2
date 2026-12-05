#!/usr/bin/env python3
"""Verify that a compiled regulatory.db contains a country.

usage: regdb-has-country.py <regulatory.db> [CC ...]      (default: CT)
exit 0 = all present, 1 = missing, 2 = unreadable.

regulatory.db layout (wireless-regdb, db2fw.py):
    be32 magic 'RGDB' | be32 version | { char alpha2[2]; be16 coll_ptr } ... , 0-terminated
"""
import struct
import sys


def countries(data):
    if len(data) < 12 or data[:4] != b"RGDB":
        raise ValueError("not a regulatory.db (bad magic)")
    version = struct.unpack(">I", data[4:8])[0]
    found = []
    off = 8
    while off + 4 <= len(data):
        a2, ptr = struct.unpack(">2sH", data[off:off + 4])
        if ptr == 0:
            break
        if (ptr << 2) >= len(data):
            raise ValueError("corrupt country table (pointer out of range)")
        found.append(a2.decode("ascii", "replace"))
        off += 4
    if not found:
        raise ValueError("empty country table")
    return version, found


def main():
    if len(sys.argv) < 2:
        print(__doc__)
        return 2
    want = [c.upper() for c in sys.argv[2:]] or ["CT"]
    try:
        with open(sys.argv[1], "rb") as f:
            version, found = countries(f.read())
    except (OSError, ValueError, struct.error) as e:
        print("regdb-has-country: %s" % e)
        return 2
    print("regulatory.db v%d: %d countries" % (version, len(found)))
    missing = [c for c in want if c not in found]
    for c in want:
        print("  %s: %s" % (c, "PRESENT" if c in found else "MISSING"))
    return 1 if missing else 0


if __name__ == "__main__":
    sys.exit(main())
