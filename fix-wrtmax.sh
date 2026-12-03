#!/bin/sh
set -eu
# Legacy patcher retired: it rewrote package dependencies and wireless power
# values during CI, overriding the actual project sources. The workflow now
# builds directly from the checked-in files.
echo "Legacy fix-wrtmax.sh is intentionally non-mutating."
echo "Use the files in this repository as the source of truth."
