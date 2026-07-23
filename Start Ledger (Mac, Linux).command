#!/bin/bash
# Ledger — Resume Builder
# Serves the app on http://localhost:8420 and opens it in your browser.
# A local server is required (instead of double-clicking index.html) because
# the browser blocks the PDF-reading and file-import features on file:// pages.
# Nothing here talks to the internet except loading two Google Fonts.

cd "$(dirname "$0")/app" || exit 1
PORT=8420

open_browser() {
  sleep 1
  URL="http://localhost:$PORT"
  if command -v open >/dev/null 2>&1; then open "$URL"
  elif command -v xdg-open >/dev/null 2>&1; then xdg-open "$URL"
  fi
}

echo "Starting Ledger at http://localhost:$PORT  (press Ctrl+C to stop)"
open_browser &

if command -v python3 >/dev/null 2>&1; then
  python3 -m http.server "$PORT"
elif command -v python >/dev/null 2>&1; then
  python -m SimpleHTTPServer "$PORT"
elif command -v npx >/dev/null 2>&1; then
  npx --yes serve -l "$PORT" .
else
  echo "Couldn't find python3, python, or npx. Install Python (python.org) and try again."
  read -p "Press Enter to close..."
fi
