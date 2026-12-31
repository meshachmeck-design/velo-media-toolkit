$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'Install Node.js 20 or newer first.' }
if (-not (Get-Command python -ErrorAction SilentlyContinue)) { throw 'Install Python 3.10 or newer and add python to PATH first.' }
& python -m venv .venv
if ($LASTEXITCODE -ne 0) { throw 'Could not create the Python environment.' }
& .\.venv\Scripts\python.exe -m pip install --upgrade pip
if ($LASTEXITCODE -ne 0) { throw 'Could not update pip.' }
& .\.venv\Scripts\python.exe -m pip install --upgrade 'yt-dlp[default,curl-cffi]' imageio-ffmpeg
if ($LASTEXITCODE -ne 0) { throw 'Could not install the downloader dependencies.' }
Write-Host 'Setup complete. Run start.ps1 to open Velo.'
