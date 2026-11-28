#!/bin/bash
# Install the public Node executable without reading any project credentials.
set -eu
project=${1:?Supply the project URL from Workbench, including its final slash.}
case "$project" in http://*/|https://*/) ;; *) echo "Expected a full project URL ending in /." >&2; exit 1;; esac
bin=${DANCINGAI_CLI_BIN:-$HOME/.local/bin}
case "$bin" in /*) ;; *) echo "Set DANCINGAI_CLI_BIN to an absolute path." >&2; exit 1;; esac
if ! command -v node >/dev/null || ! env -u DANCINGAI_TOKEN node -e 'const [major, minor] = process.versions.node.split(".").map(Number); process.exit(major === 24 && minor >= 21 ? 0 : 1)'; then
  echo "Install Node.js 24.21.0 through 24.x and add it to PATH." >&2
  exit 1
fi
is_dancingai() {
  local shebang marker
  { IFS= read -r shebang && IFS= read -r marker &&
    [ "$shebang" = '#!/usr/bin/env node' ] && [ "$marker" = '// DancingAI project CLI' ]; } < "$1"
}
command_path="$bin/dancingai"
mkdir -p -- "$bin"
if [ -L "$command_path" ] || { [ -e "$command_path" ] &&
   { [ ! -f "$command_path" ] || ! is_dancingai "$command_path"; }; }; then
  printf 'Existing file kept: %s. Move it or choose a different DANCINGAI_CLI_BIN.\n' "$command_path" >&2
  exit 1
fi
tmp="$(mktemp -d -- "$bin/.dancingai-install.XXXXXX")"
trap 'rm -rf -- "$tmp"' EXIT
status="$(env -u DANCINGAI_TOKEN curl --disable --globoff --proto '=http,https' --fail --silent --show-error \
  --output "$tmp/dancingai" --write-out '%{http_code}' -- "${project}tools/dancingai-v5.mjs")"
if [ "$status" != 200 ] || ! is_dancingai "$tmp/dancingai"; then
  echo "Expected a DancingAI executable. Check the project URL." >&2
  exit 1
fi
chmod 755 -- "$tmp/dancingai"
help="$(env -u DANCINGAI_TOKEN "$tmp/dancingai" --help)"
case "$help" in
  'dancingai ['*) ;;
  *) echo "The CLI did not start in this directory. Check the Node.js installation." >&2; exit 1;;
esac
mv -fT -- "$tmp/dancingai" "$command_path"
