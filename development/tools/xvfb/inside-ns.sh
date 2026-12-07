#!/bin/sh
# Runs inside the private mount namespace made by run-xvfb.sh; nothing here is visible outside it.
# Shows Xvfb a /usr/bin that also contains the unpacked xkbcomp (Xvfb runs it from a fixed path).
set -e
R="$1"
B="/tmp/zenshot-realbin-$$"; N="/tmp/zenshot-newbin-$$"
mkdir -p "$B" "$N"
mount --bind /usr/bin "$B"
for f in /usr/bin/*; do
  t=$(readlink -f "$f")
  case "$t" in /usr/bin/*) t="$B/${t#/usr/bin/}";; esac
  ln -s "$t" "$N/${f#/usr/bin/}"
done
ln -sf "$R/usr/bin/xkbcomp" "$N/xkbcomp"
mount --bind "$N" /usr/bin
export LD_LIBRARY_PATH="$R/usr/lib/x86_64-linux-gnu"
exec "$R/usr/bin/Xvfb" "$2" -screen 0 "$3" -nolisten unix -listen tcp -xkbdir "$R/usr/share/X11/xkb"
