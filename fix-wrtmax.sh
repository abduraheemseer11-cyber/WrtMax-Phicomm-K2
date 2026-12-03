#!/bin/sh
# Legacy compatibility shim. WrtMax source files are now authoritative;
# this script intentionally makes no edits during a firmware build.
set -eu
printf '%s\n' 'WrtMax: legacy mutating fixer disabled; source configuration is authoritative.'
