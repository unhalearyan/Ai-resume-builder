@echo off
REM Ledger -- Resume Builder
REM Serves the app on http://localhost:8420 and opens it in your browser.
REM A local server is required (instead of double-clicking index.html) because
REM the browser blocks the PDF-reading and file-import features on file:// pages.
REM Nothing here talks to the internet except loading two Google Fonts.

cd /d "%~dp0app"
set PORT=8420

start "" http://localhost:%PORT%

where python >nul 2>nul
if %ERRORLEVEL%==0 (
  echo Starting Ledger at http://localhost:%PORT%  (close this window to stop)
  python -m http.server %PORT%
  goto :eof
)

where py >nul 2>nul
if %ERRORLEVEL%==0 (
  echo Starting Ledger at http://localhost:%PORT%  (close this window to stop)
  py -m http.server %PORT%
  goto :eof
)

where npx >nul 2>nul
if %ERRORLEVEL%==0 (
  echo Starting Ledger at http://localhost:%PORT%  (close this window to stop)
  npx --yes serve -l %PORT% .
  goto :eof
)

echo Couldn't find Python or Node/npx on this machine.
echo Install Python from python.org (check "Add to PATH" during setup) and run this file again.
pause
