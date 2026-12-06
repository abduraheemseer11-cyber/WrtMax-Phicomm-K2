#!/usr/bin/env python3
"""Switch off packages that the target/flavor selects by default but WrtMax does not want
(ImmortalWrt adds default-settings, autocore, luci-light, luci-compat, argon, ...).

usage: prune-config.py <openwrt dir> <deny-packages.txt> <seed.config> [<seed.config> ...]

 * a package is pruned when it is selected (=y), matches a regex in the deny file and is NOT
   listed as CONFIG_PACKAGE_x=y in one of the seed files;
 * every round rewrites .config from the seed plus "is not set" lines and re-runs
   `make defconfig`; packages that Kconfig re-selects because something we keep depends on
   them are reported as "kept because ... depends on them" and are not retried.
"""
import re
import subprocess
import sys


def read_names(path):
    names = set()
    with open(path, encoding="utf-8") as f:
        for line in f:
            m = re.match(r"CONFIG_PACKAGE_([^=\s]+)=y\s*$", line)
            if m:
                names.add(m.group(1))
    return names


def main():
    if len(sys.argv) < 4:
        print(__doc__)
        return 2
    tree, deny_file, seeds = sys.argv[1], sys.argv[2], sys.argv[3:]
    deny = []
    with open(deny_file, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line and not line.startswith("#"):
                deny.append(re.compile(line))
    keep = set()
    seed_text = ""
    for s in seeds:
        keep |= read_names(s)
        with open(s, encoding="utf-8") as f:
            seed_text += f.read().rstrip("\n") + "\n"
    cfg = tree.rstrip("/") + "/.config"

    # Each round starts again from the clean seed (+ unset lines).  Re-using the previous
    # .config would keep packages that were only auto-selected by a package we just removed
    # (Kconfig does not un-select dependencies), so dependencies are recomputed from scratch.
    tried = set()
    for rnd in range(1, 7):
        selected = read_names(cfg)
        todo = sorted(n for n in selected
                      if n not in keep and n not in tried and any(r.fullmatch(n) for r in deny))
        if not todo:
            break
        tried.update(todo)
        with open(cfg, "w", encoding="utf-8") as f:
            f.write(seed_text)
            for n in sorted(tried):
                f.write("# CONFIG_PACKAGE_%s is not set\n" % n)
        print("prune round %d: switching off %d package(s): %s" % (rnd, len(todo), ", ".join(todo)))
        subprocess.check_call(["make", "defconfig"], cwd=tree, stdout=subprocess.DEVNULL)

    final = read_names(cfg)
    stuck = sorted(n for n in tried if n in final)
    gone = sorted(n for n in tried if n not in final)
    print("pruned (%d): %s" % (len(gone), ", ".join(gone) or "-"))
    print("kept because a required package depends on them (%d): %s" % (len(stuck), ", ".join(stuck) or "-"))
    return 0


if __name__ == "__main__":
    sys.exit(main())
