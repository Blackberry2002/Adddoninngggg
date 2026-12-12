#!/usr/bin/env bash
# Behavioural test harness for the Chisels & Bits scripts.
# Stubs @minecraft/server (+ server-ui) and drives main.js against fake blocks,
# players and inventories, so gameplay logic is verified without the game.
set -e
SIM="$(cd "$(dirname "$0")" && pwd)"
SCRIPTS="$SIM/../../addon/ChiselsAndBitsBP/scripts"

# Node resolves bare specifiers from the importing file, so the stubs must sit
# beside the real scripts. They are generated (and git-ignored), never shipped.
mkdir -p "$SCRIPTS/node_modules/@minecraft/server" "$SCRIPTS/node_modules/@minecraft/server-ui"
printf '%s' '{"name":"@minecraft/server","version":"2.0.0","type":"module","main":"index.js"}' \
  > "$SCRIPTS/node_modules/@minecraft/server/package.json"
printf '%s' '{"name":"@minecraft/server-ui","version":"2.0.0","type":"module","main":"index.js"}' \
  > "$SCRIPTS/node_modules/@minecraft/server-ui/package.json"
printf '%s' "export * from \"$SIM/server.js\";" > "$SCRIPTS/node_modules/@minecraft/server/index.js"
printf '%s' "export * from \"$SIM/server-ui.js\";" > "$SCRIPTS/node_modules/@minecraft/server-ui/index.js"

cd "$SIM"
node harness.js
