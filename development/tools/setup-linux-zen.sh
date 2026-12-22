#!/usr/bin/env bash
# Download a Zen Browser Linux build into this repo's .backup-scratch/ and add Sine's
# loader (fx-autoconfig style config.js), so disposable test profiles can load Sine.
# It never touches an installed Zen or any existing profile.
#
# Usage: development/tools/setup-linux-zen.sh [zen-version]   (default 1.27.1b)
# Needs: gh (signed in), tar with xz.
set -euo pipefail

VERSION="${1:-1.27.1b}"
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
DEST="$REPO_ROOT/.backup-scratch/zen-$VERSION-linux"

if [[ -x "$DEST/zen/zen" ]]; then
  echo "Already set up: $DEST/zen ($("$DEST/zen/zen" --version 2>/dev/null | tail -1))"
  exit 0
fi

mkdir -p "$DEST"
gh release download "$VERSION" -R zen-browser/desktop -p zen.linux-x86_64.tar.xz -D "$DEST" --clobber
tar -xJf "$DEST/zen.linux-x86_64.tar.xz" -C "$DEST"
rm "$DEST/zen.linux-x86_64.tar.xz"

# Sine's loader. Same content as the loader the Sine installer puts next to zen.exe.
cat > "$DEST/zen/config.js" <<'EOF'
// Loads Sine.
if (!Services.appinfo.inSafeMode) {
  try {
    const cmanifest = Services.dirsvc.get("UChrm", Ci.nsIFile);
    cmanifest.append("utils");
    cmanifest.append("chrome.manifest");

    if (cmanifest.exists()) {
      Components.manager.QueryInterface(Ci.nsIComponentRegistrar).autoRegister(cmanifest);
      ChromeUtils.importESModule("chrome://userscripts/content/sine.sys.mjs");
    }
  } catch (err) {}
}
EOF
mkdir -p "$DEST/zen/defaults/pref"
cat > "$DEST/zen/defaults/pref/config-prefs.js" <<'EOF'
pref("general.config.filename", "config.js");
pref("general.config.obscure_value", 0);
// Sandbox needs to be disabled in release and Beta versions
pref("general.config.sandbox_enabled", false);
EOF

echo "Ready: $DEST/zen ($("$DEST/zen/zen" --version 2>/dev/null | tail -1))"
grep -E '^(Version|BuildID)=' "$DEST/zen/application.ini"
