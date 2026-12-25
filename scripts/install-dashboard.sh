#!/bin/bash
set -euo pipefail

cd "$(dirname "$0")/.."
target=${1:?Pass the absolute path of the private desktop assets directory}
build=apps/web/dist
[[ -s "$build/index.html" && -d "$build/assets" ]] || { echo "Build the web app first" >&2; exit 1; }
[[ "$target" == /* && "$target" != / && -O "$target" && -f "$target/index.html" &&
   "$(cd "$target" && pwd -P)" == "$target" && "$target" != "$(cd "$build" && pwd -P)" ]] ||
  { echo "Expected an existing, owned desktop web directory without symlinks" >&2; exit 1; }

umask 077
chmod 700 "$target"
# Keep the adapter session and chunks in use by open windows. Publish the entry point last.
rsync -r --exclude='/.core-session.json*' --exclude='/index.html' "$build/" "$target/"
entry=$(mktemp "$target/.index.XXXXXXXX")
trap 'rm -f "$entry"' EXIT
cat "$build/index.html" > "$entry"
mv "$entry" "$target/index.html"
