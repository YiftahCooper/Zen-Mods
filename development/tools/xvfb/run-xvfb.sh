#!/bin/sh
# Start the unpacked Xvfb in a private mount namespace (no sudo); see inside-ns.sh.
# ZENSHOT_XVFB should point to a writable copy for the private mount point.
# Usage: run-xvfb.sh :97 1280x800x24
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="${ZENSHOT_XVFB:-$HERE/../../../.backup-scratch/xvfb/root}"
exec unshare -rm /bin/sh "$HERE/inside-ns.sh" "$ROOT" "$1" "$2"
