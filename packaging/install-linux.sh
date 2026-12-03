#!/bin/sh
# Installe DashHub compilé depuis le dépôt dans ~/.local, pour l'utilisateur courant, sans droits root.
# Prérequis: python packaging/build.py puis, dans desktop/src-tauri, cargo tauri build (ou --bundles deb).
# --udev installe aussi la règle udev (casque SteelSeries en hidraw, /dev/uinput), avec sudo.
# --uninstall retire l'appli (les réglages restent dans ~/.local/share/com.dashhub.desktop).
set -eu

repo=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
prefix=${PREFIX:-$HOME/.local}
binary="$repo/desktop/src-tauri/target/release/dashhub"
server="$repo/desktop/src-tauri/resources/server"
rules="$repo/packaging/linux/70-dashhub.rules"

stop_running() {
    if pgrep -x dashhub >/dev/null 2>&1; then
        echo "Arrêt de DashHub en cours d'exécution"
        pkill -x dashhub || true
        sleep 2
        pkill -x dashhub-server || true
    fi
}

if [ "${1:-}" = "--uninstall" ]; then
    stop_running
    rm -rf "$prefix/lib/DashHub" "$prefix/bin/dashhub" "$prefix/share/applications/dashhub.desktop" \
        "$prefix/share/icons/hicolor/128x128/apps/dashhub.png" "$prefix/share/icons/hicolor/scalable/apps/dashhub.svg" \
        "$HOME/.config/autostart/DashHub.desktop"
    echo "DashHub retiré."
    exit 0
fi

[ -x "$binary" ] || { echo "Manque $binary: lance cargo tauri build dans desktop/src-tauri." >&2; exit 1; }
[ -x "$server/dashhub-server" ] || { echo "Manque $server: lance python packaging/build.py." >&2; exit 1; }

stop_running
mkdir -p "$prefix/bin" "$prefix/lib/DashHub" "$prefix/share/applications" "$prefix/share/icons/hicolor/128x128/apps" \
    "$prefix/share/icons/hicolor/scalable/apps"
rm -rf "$prefix/lib/DashHub/server"
cp -a "$server" "$prefix/lib/DashHub/server"
install -m 755 "$binary" "$prefix/bin/dashhub"
install -m 644 "$repo/desktop/src-tauri/icons/128x128.png" "$prefix/share/icons/hicolor/128x128/apps/dashhub.png"
install -m 644 "$repo/docs/media/logo.svg" "$prefix/share/icons/hicolor/scalable/apps/dashhub.svg"
cat > "$prefix/share/applications/dashhub.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=DashHub
Comment=A touch control deck for your PC, on a Nest Hub or in any browser
Comment[fr]=Un Stream Deck tactile pour le PC, sur un Nest Hub ou dans un navigateur
Exec=$prefix/bin/dashhub
Icon=dashhub
Terminal=false
Categories=Utility;
StartupWMClass=dashhub
EOF
command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database -q "$prefix/share/applications" || true
command -v gtk-update-icon-cache >/dev/null 2>&1 && gtk-update-icon-cache -q -t -f "$prefix/share/icons/hicolor" || true

if [ "${1:-}" = "--udev" ]; then
    sudo install -m 644 "$rules" /etc/udev/rules.d/70-dashhub.rules
    sudo udevadm control --reload-rules
    sudo udevadm trigger --subsystem-match=hidraw --subsystem-match=misc
    echo "Règle udev installée."
fi

echo "DashHub installé dans $prefix. Lance-le depuis le menu des applications, ou avec: $prefix/bin/dashhub"
case ":$PATH:" in *":$prefix/bin:"*) ;; *) echo "Note: $prefix/bin n'est pas dans le PATH." ;; esac
