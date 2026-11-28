import {PROJECT_CLI_FILENAME, PROJECT_CLI_SUFFIX} from '@dancingai/api/service';

export const bashQuote = (value: string) => "'" + value.replaceAll("'", "'\"'\"'") + "'";

/** Install the existing Node ESM and give it a stable command name on PATH. */
export function projectCliInstall(endpoint: string) {
  return [
    'DANCINGAI_CLI_BIN="${DANCINGAI_CLI_BIN:-$PWD/.dancingai/bin}"',
    `bash -eu -s -- ${bashQuote(endpoint + PROJECT_CLI_SUFFIX)} "$DANCINGAI_CLI_BIN" <<'DANCINGAI_INSTALL' &&`,
    'url=$1 bin=$2',
    'case "$bin" in *:*) echo "DANCINGAI_CLI_BIN cannot contain a colon." >&2; exit 1;;',
    '  /*) ;; *) echo "Set DANCINGAI_CLI_BIN to an absolute path." >&2; exit 1;; esac',
    'if ! command -v node >/dev/null || ! env -u DANCINGAI_TOKEN node -e \'const [major, minor] = process.versions.node.split(".").map(Number); process.exit(major === 24 && minor >= 21 ? 0 : 1)\'; then',
    '  echo "Install Node.js 24.21.0 through 24.x and add it to PATH." >&2',
    '  exit 1',
    'fi',
    `filename=${PROJECT_CLI_FILENAME}`,
    'command_path="$bin/dancingai" bundle="$bin/$filename"',
    'umask 077',
    'mkdir -p -- "$bin"',
    'owns_link() { [ -L "$command_path" ] && [ "$(readlink -- "$command_path")" = "$filename" ]; }',
    'if { [ -e "$command_path" ] || [ -L "$command_path" ] || [ -e "$bundle" ]; } && ! owns_link ||',
    '   [ -L "$bundle" ] || { [ -e "$bundle" ] && [ ! -f "$bundle" ]; }; then',
    '  printf "Choose a different DANCINGAI_CLI_BIN. Existing files in %s were kept.\\n" "$bin" >&2',
    '  exit 1',
    'fi',
    'tmp="$(mktemp -d -- "$bin/.install.XXXXXX")"',
    'trap \'rm -rf -- "$tmp"\' EXIT',
    'status="$(env -u DANCINGAI_TOKEN curl --disable --globoff --proto \'=http,https\' --fail --silent --show-error \\',
    '  --output "$tmp/$filename" --write-out \'%{http_code}\' -- "$url")"',
    '[ "$status" = 200 ] || { printf "CLI download returned HTTP %s. Check the project URL.\\n" "$status" >&2; exit 1; }',
    'if ! read -r shebang < "$tmp/$filename" || [ "$shebang" != \'#!/usr/bin/env node\' ]; then',
    '  echo "Expected a DancingAI Node executable." >&2; exit 1',
    'fi',
    'env -u DANCINGAI_TOKEN node --check "$tmp/$filename"',
    'chmod 755 -- "$tmp/$filename"',
    'if ! owns_link; then ln -sT -- "$filename" "$command_path"; fi',
    'mv -fT -- "$tmp/$filename" "$bundle"',
    'DANCINGAI_INSTALL',
    'export PATH="$DANCINGAI_CLI_BIN:$PATH"',
  ].join('\n');
}
