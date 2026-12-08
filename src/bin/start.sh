#!/usr/bin/env sh
set -eu
base=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)
runtime=${MRASIM_PHP_BIN:-php}
address=${MRASIM_LISTEN:-127.0.0.1:8080}
if [ "${1:-}" = "--demo" ]; then
    "$runtime" "$base/bin/install.php" --demo
    shift
fi
if [ "$#" -gt 0 ]; then
    printf 'Usage: bin/start.sh [--demo]\n' >&2
    exit 2
fi
exec "$runtime" -S "$address" -t "$base/public"
