# ============================================================
#  ADB Center — сборка Windows-версии и установщика
# ============================================================
param(
  [string]$Version = "1.6.0",
  [string]$NodeExe = "",
  [string]$Cargo = "$env:USERPROFILE\.cargo\bin\cargo.exe"
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot          # adb-center
$ws = Split-Path -Parent $root                     # default-workspace
$dist = Join-Path $root 'dist'
$stage = Join-Path $dist 'win-app'
$shellDir = Join-Path $root 'shell'
$assets = Join-Path $root 'assets'
$tools = Join-Path $ws 'tools'
$nsis = Join-Path $tools 'nsis\nsis-3.10\makensis.exe'
$rcedit = Join-Path $tools 'rcedit.exe'

function Step($msg) { Write-Host "`n=== $msg ===" -ForegroundColor Cyan }

# ─── 1. Сборка Rust-оболочки ───
Step "Сборка оболочки (wry / WebView2)"
Push-Location $shellDir
& $Cargo build --release
if ($LASTEXITCODE -ne 0) { Pop-Location; throw "Сборка оболочки не удалась" }
Pop-Location
$targetDir = if ($env:CARGO_TARGET_DIR) { $env:CARGO_TARGET_DIR } else { Join-Path $shellDir 'target' }
$shellExe = Join-Path $targetDir 'release\adb-center.exe'
if (-not (Test-Path $shellExe)) { throw "Не найден собранный adb-center.exe" }

# ─── 2. Node.js для комплекта ───
Step "Подготовка Node.js"
if (-not $NodeExe) {
  $candidates = @(
    (Join-Path $ws 'tools\node\node.exe'),
    "$env:USERPROFILE\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe"
  )
  foreach ($c in $candidates) { if (Test-Path $c) { $NodeExe = $c; break } }
}
if (-not $NodeExe -or -not (Test-Path $NodeExe)) {
  throw "Не найден node.exe. Укажите путь: build-win.ps1 -NodeExe 'C:\path\to\node.exe'"
}
Write-Host "node: $NodeExe ($([math]::Round((Get-Item $NodeExe).Length/1MB,1)) МБ)"
$nodeLicense = Join-Path (Split-Path $NodeExe) '..\LICENSE'
if (-not (Test-Path $nodeLicense)) { $nodeLicense = Join-Path (Split-Path $NodeExe) 'LICENSE' }

# ─── 3. Сборка staging ───
Step "Компоновка файлов"
if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
New-Item -ItemType Directory -Path $stage -Force | Out-Null
New-Item -ItemType Directory -Path "$stage\node" -Force | Out-Null
New-Item -ItemType Directory -Path "$stage\app" -Force | Out-Null

Copy-Item $shellExe (Join-Path $stage 'ADB Center.exe')
Copy-Item $NodeExe (Join-Path "$stage\node" 'node.exe')
if (Test-Path $nodeLicense) { Copy-Item $nodeLicense "$stage\node\LICENSE" }
Copy-Item "$root\README.md" "$stage\README.txt"
if (Test-Path "$root\README.ru.md") { Copy-Item "$root\README.ru.md" "$stage\README.ru.txt" }
Copy-Item "$root\LICENSE.txt" "$stage\LICENSE.txt"
Copy-Item "$root\PRIVACY.md" "$stage\PRIVACY.txt"
Copy-Item "$root\SECURITY.md" "$stage\SECURITY.txt"
Copy-Item "$root\THIRD-PARTY-NOTICES.md" "$stage\THIRD-PARTY-NOTICES.txt"
Copy-Item "$root\CHANGELOG.md" "$stage\CHANGELOG.txt"

# Приложение
Copy-Item "$root\server.js" "$stage\app\"
Copy-Item "$root\package.json" "$stage\app\"
Copy-Item "$root\src" "$stage\app\src" -Recurse
Copy-Item "$root\ui" "$stage\app\ui" -Recurse
New-Item -ItemType Directory -Path "$stage\app\assets" -Force | Out-Null
Copy-Item "$assets\icon.png" "$stage\app\assets\"
Copy-Item "$assets\icon.ico" "$stage\app\assets\"

# Свежий platform-tools — adb с поддержкой QR-сопряжения (`adb pair --qr`)
$dlDir = Join-Path $ws 'tmp\dl'
New-Item -ItemType Directory -Path $dlDir -Force | Out-Null
$ptSrc = Join-Path $tools 'platform-tools'
if (-not (Test-Path (Join-Path $ptSrc 'adb.exe'))) {
  $ptZip = Join-Path $dlDir 'platform-tools-latest-windows.zip'
  if (-not (Test-Path $ptZip)) {
    & curl.exe -L --fail -sS -o $ptZip "https://dl.google.com/android/repository/platform-tools-latest-windows.zip"
  }
  $ptTmp = Join-Path $dlDir 'pt-extract'
  if (Test-Path $ptTmp) { Remove-Item $ptTmp -Recurse -Force }
  Expand-Archive -Path $ptZip -DestinationPath $ptTmp -Force
  $ptSrc = Join-Path $ptTmp 'platform-tools'
}
New-Item -ItemType Directory -Path "$stage\app\tools\platform-tools" -Force | Out-Null
Copy-Item "$ptSrc\adb.exe","$ptSrc\AdbWinApi.dll","$ptSrc\AdbWinUsbApi.dll" "$stage\app\tools\platform-tools\" -Force
foreach ($ptFile in 'NOTICE.txt','source.properties') {
  if (Test-Path (Join-Path $ptSrc $ptFile)) { Copy-Item (Join-Path $ptSrc $ptFile) "$stage\app\tools\platform-tools\" -Force }
}
Write-Host ("adb: " + ((& "$stage\app\tools\platform-tools\adb.exe" version) -join ' '))

# aapt2 — разбор APK: человеческие имена и иконки приложений
$aapt2Dir = Join-Path (Join-Path $root 'tools') 'aapt2'
$aapt2Win = Join-Path $aapt2Dir 'aapt2.exe'
if (-not (Test-Path $aapt2Win)) {
  $aapt2Jar = Join-Path $dlDir 'aapt2-windows.jar'
  if (-not (Test-Path $aapt2Jar)) {
    Write-Host "Скачиваю aapt2 (Google Maven)..."
    & curl.exe -L --fail -sS -o $aapt2Jar "https://dl.google.com/dl/android/maven2/com/android/tools/build/aapt2/8.6.1-11315950/aapt2-8.6.1-11315950-windows.jar"
  }
  New-Item -ItemType Directory -Path $aapt2Dir -Force | Out-Null
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $jar = [System.IO.Compression.ZipFile]::OpenRead($aapt2Jar)
  try {
    $entry = $jar.Entries | Where-Object { $_.Name -eq 'aapt2.exe' } | Select-Object -First 1
    if (-not $entry) { throw "В архиве aapt2 не найден aapt2.exe" }
    [System.IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $aapt2Win, $true)
    $notice = $jar.Entries | Where-Object { $_.Name -eq 'NOTICE' } | Select-Object -First 1
    if ($notice) { [System.IO.Compression.ZipFileExtensions]::ExtractToFile($notice, (Join-Path $aapt2Dir 'NOTICE'), $true) }
  } finally { $jar.Dispose() }
}
New-Item -ItemType Directory -Path "$stage\app\tools\aapt2" -Force | Out-Null
Copy-Item $aapt2Win "$stage\app\tools\aapt2\aapt2.exe" -Force
if (Test-Path (Join-Path $aapt2Dir 'NOTICE')) { Copy-Item (Join-Path $aapt2Dir 'NOTICE') "$stage\app\tools\aapt2\NOTICE" -Force }
Write-Host ("aapt2: " + ((& $aapt2Win version) -join ' '))

# Инструменты (adb + scrcpy)
New-Item -ItemType Directory -Path "$stage\app\tools" -Force | Out-Null
Copy-Item "$tools\scrcpy" "$stage\app\tools\scrcpy" -Recurse -Force
# Убираем лишнее из комплекта scrcpy
'open_a_terminal_here.bat', 'scrcpy-noconsole.vbs', 'disconnected.png', 'scrcpy.png' | ForEach-Object {
  $p = Join-Path "$stage\app\tools\scrcpy" $_
  if (Test-Path $p) { Remove-Item $p -Force }
}

# Локали WebView2 не нужны — используется системный рантайм.
Write-Host ("Размер staging: {0:N1} МБ" -f ((Get-ChildItem $stage -Recurse -File | Measure-Object Length -Sum).Sum / 1MB))

# ─── 4. Метаданные exe ───
Step "Метаданные и иконка"
$exePath = Join-Path $stage 'ADB Center.exe'
if (-not (Test-Path $rcedit)) {
  # запасной вариант — скачать rcedit
  New-Item -ItemType Directory -Path $tools -Force | Out-Null
  & curl.exe -L --fail -sS -o $rcedit "https://github.com/electron/rcedit/releases/download/v2.0.0/rcedit-x64.exe"
}
& $rcedit $exePath `
  --set-icon "$assets\icon.ico" `
  --set-file-version $Version `
  --set-product-version $Version `
  --set-version-string "ProductName" "ADB Center" `
  --set-version-string "FileDescription" "ADB Center — управление Android-устройствами по ADB" `
  --set-version-string "CompanyName" "ADB Center" `
  --set-version-string "LegalCopyright" "MIT License, 2026" `
  --set-version-string "OriginalFilename" "ADB Center.exe"
if ($LASTEXITCODE -ne 0) { throw "rcedit не смог обновить ресурсы exe" }

# ─── 5. Установщик NSIS ───
Step "Сборка установщика"
if (-not (Test-Path $nsis)) { throw "Не найден makensis: $nsis" }
Push-Location (Join-Path $root 'build')
& $nsis /V2 installer.nsi
if ($LASTEXITCODE -ne 0) { Pop-Location; throw "NSIS завершился с ошибкой" }
Pop-Location

$setup = Join-Path $dist "ADB-Center-Setup-$Version.exe"
if (-not (Test-Path $setup)) { throw "Установщик не создан" }

# Портативная версия — zip без установки и прав администратора
$portable = Join-Path $dist "ADB-Center-portable-$Version.zip"
if (Test-Path $portable) { Remove-Item $portable -Force }
Compress-Archive -Path (Join-Path $stage '*') -DestinationPath $portable -CompressionLevel Optimal

# Контрольные суммы релиза (setup + portable + linux tar.gz)
$checks = Join-Path $PSScriptRoot 'checksums.ps1'
if (Test-Path $checks) { & $checks -Version $Version }

Write-Host ""
Write-Host ("ГОТОВО: {0} ({1:N1} МБ)" -f $setup, ((Get-Item $setup).Length / 1MB)) -ForegroundColor Green
Write-Host ("Портативная версия: {0} ({1:N1} МБ)" -f $portable, ((Get-Item $portable).Length / 1MB)) -ForegroundColor Green
Write-Host ("Портативная папка: {0}" -f $stage) -ForegroundColor Green
