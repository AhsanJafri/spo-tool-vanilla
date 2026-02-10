#!/usr/bin/env bash
# Serve the SPO Tool frontend on a local static file server.
# Usage: ./serve.sh [port]
# Default port: 8080

PORT="${1:-8080}"
DIR="$(cd "$(dirname "$0")" && pwd)"

echo "Serving SPO Tool from $DIR on http://localhost:$PORT"

# Try python3, then python, then npx serve
if command -v python3 &>/dev/null; then
  python3 -m http.server "$PORT" --directory "$DIR"
elif command -v python &>/dev/null; then
  cd "$DIR" && python -m SimpleHTTPServer "$PORT"
elif command -v npx &>/dev/null; then
  npx serve -s "$DIR" -l "$PORT"
else
  echo "Error: No suitable static file server found."
  echo "Install Python 3 or Node.js, then retry."
  exit 1
fi
