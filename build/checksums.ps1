# ============================================================
#  ADB Center — контрольные суммы артефактов релиза
#  Запуск: powershell -ExecutionPolicy Bypass -File build/checksums.ps1 -Version 1.5.0
# ============================================================
param(
  [string]$Version = "1.5.0"
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$dist = Join-Path $root 'dist'

$files = @(
  "ADB-Center-Setup-$Version.exe",
  "ADB-Center-portable-$Version.zip",
  "ADB-Center-linux-x64-$Version.tar.gz"
)

$lines = @()
foreach ($f in $files) {
  $p = Join-Path $dist $f
  if (Test-Path $p) {
    $hash = (Get-FileHash -Path $p -Algorithm SHA256).Hash.ToLower()
    $size = (Get-Item $p).Length
    $lines += "$hash  $f"
    Write-Host ("{0}  {1}  ({2:N1} МБ)" -f $hash, $f, ($size / 1MB))
  } else {
    Write-Warning "Нет файла: $f"
  }
}

if ($lines.Count -gt 0) {
  $out = Join-Path $dist 'SHA256SUMS.txt'
  $text = ($lines -join "`n") + "`n"
  [System.IO.File]::WriteAllText($out, $text, (New-Object System.Text.UTF8Encoding($false)))
  Write-Host ""
  Write-Host "Сохранено: $out" -ForegroundColor Green
}