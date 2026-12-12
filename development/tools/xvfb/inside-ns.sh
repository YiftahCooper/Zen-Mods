#!/bin/sh
# Runs inside the private mount namespace made by run-xvfb.sh.
# Shows Xvfb a /usr/bin that also contains the unpacked xkbcomp (Xvfb runs it from a fixed path).
set -e
R="$1"
# A private bind mount hides mounts, not the files created under them.
# Put the links on a private filesystem that disappears with this display,
# even if Xvfb is killed. Keep the shared display locks in /tmp visible.
D="$R/.zenshot-bin"
mkdir -p "$D"
mount -t tmpfs -o mode=700,size=4m tmpfs "$D"
B="$D/bin"; N="$D/links"
mkdir "$B" "$N"
mount --bind /usr/bin "$B"
ln -s "$B"/* "$N/"
ln -sf "$R/usr/bin/xkbcomp" "$N/xkbcomp"
mount --bind "$N" /usr/bin
export LD_LIBRARY_PATH="$R/usr/lib/x86_64-linux-gnu"
exec "$R/usr/bin/Xvfb" "$2" -screen 0 "$3" -nolisten unix -listen tcp -xkbdir "$R/usr/share/X11/xkb"
