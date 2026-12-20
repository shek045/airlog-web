#!/bin/bash
set -eu
cd "$(dirname "$0")"
export NEXT_TELEMETRY_DISABLED=1
if [ -x .runtime/node ]; then
  NODE="$PWD/.runtime/node"
elif command -v node >/dev/null; then
  NODE="$(command -v node)"
else
  echo "Install Node.js 24 LTS and follow README.md first. Nothing was installed."
  exit 1
fi
if [ ! -f node_modules/next/dist/bin/next ]; then
  echo "Run npm ci in this folder first. See README.md."
  exit 1
fi
export PATH="$(dirname "$("$NODE" -p 'process.execPath')"):$PATH"
echo "Open http://localhost:3847 once ready. Press Control-C here to stop Airlog."
exec "$NODE" node_modules/next/dist/bin/next dev --hostname localhost --port 3847
