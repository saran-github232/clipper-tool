param(
    [switch]$IncludeWhisperX = $false,
    [string]$PythonCmd = "py -3.12"
)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$venvDir = Join-Path $root '.venv-media'
$pythonExe = Join-Path $venvDir 'Scripts\python.exe'

if (-not (Test-Path -LiteralPath $pythonExe)) {
    Write-Host "Creating isolated Python sidecar venv at $venvDir (recommended: Python 3.11 or 3.12 for ML wheels)..."
    Invoke-Expression "$PythonCmd -m venv `"$venvDir`""
    if ($LASTEXITCODE -ne 0) {
        Write-Host "Python 3.12 not found; falling back to default python..."
        python -m venv $venvDir
        if ($LASTEXITCODE -ne 0) { throw 'Install Python 3.11 or 3.12, then retry.' }
    }
}

& $pythonExe -m pip install --upgrade pip
& $pythonExe -m pip install librosa numpy pillow yt-dlp
if ($LASTEXITCODE -ne 0) { throw 'Core media AI packages failed to install.' }

if ($IncludeWhisperX) {
    Write-Host "Installing WhisperX (best on Python 3.11/3.12 with CUDA RTX GPU)..."
    & $pythonExe -m pip install whisperx openai-whisper
    if ($LASTEXITCODE -ne 0) { throw 'WhisperX install failed. Ensure Python 3.11/3.12 is used.' }
}

Write-Host "Media AI sidecar ready: $pythonExe"
Write-Host "Optional: set CLIPPER_MEDIA_PYTHON=$pythonExe in .env"
