#!/bin/zsh
# Builds Clickbrief.app into macos/build, with the command-line tool inside. Set ARCHS="arm64 x86_64" for both kinds of Mac.
set -euo pipefail
ROOT="${0:A:h:h}"; REPO="${ROOT:h}"; cd "$ROOT"
VERSION="$(cat "$REPO/VERSION")"; BUILD="$(git -C "$REPO" rev-list --count HEAD 2>/dev/null || echo 1)"; APP="build/Clickbrief.app"
FLAGS=(); for a in ${=ARCHS:-$(uname -m)}; do FLAGS+=(--arch "$a"); done
swift build -c release "${FLAGS[@]}"; BIN="$(swift build -c release "${FLAGS[@]}" --show-bin-path)/Clickbrief"
rm -rf "$APP" build/AppIcon.iconset; mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources/engine"; touch build/.metadata_never_index
cp "$BIN" "$APP/Contents/MacOS/"
sed -e "s/__VERSION__/$VERSION/" -e "s/__BUILD__/$BUILD/" Resources/Info.plist > "$APP/Contents/Info.plist"
swift Scripts/make-icon.swift build/AppIcon.iconset; iconutil -c icns build/AppIcon.iconset -o "$APP/Contents/Resources/AppIcon.icns"
cp -R Resources/icons "$APP/Contents/Resources/"; cp -R "$REPO/bin" "$REPO/src" "$REPO/package.json" "$REPO/LICENSE" "$REPO/THIRD_PARTY.md" "$APP/Contents/Resources/engine/"
ID="${SIGN_IDENTITY:-$(security find-identity -v -p codesigning | grep -m1 -E 'Developer ID Application|Apple Development' | sed -E 's/.*"(.*)"/\1/' || true)}"
codesign --force --options runtime --timestamp=none --sign "${ID:--}" "$APP"; codesign --verify --strict "$APP"; echo "Built $ROOT/$APP ($VERSION)"
