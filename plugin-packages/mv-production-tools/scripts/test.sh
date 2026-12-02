#!/bin/sh
set -eu

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
test -f "$ROOT/manifest.json"
test -f "$ROOT/README.md"
test -f "$ROOT/docs/development.md"
test -f "$ROOT/docs/usage.md"
test -f "$ROOT/docs/acceptance.md"
test -f "$ROOT/../../web/src/extensions/mv-production-tools/contracts.ts" ||
    test -f "$ROOT/../../host-adapter/src/extensions/mv-production-tools/contracts.ts"
