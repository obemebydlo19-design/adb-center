# ============================================================
#  ADB Center — сборка Linux-версии (tar.gz + install.sh)
#  Оболочка (Rust/wry) для Linux собирается на самой Linux-машине
#  скриптом build-shell.sh, входящим в архив.
# ============================================================
param(
  [string]$Version = "1.3.1",
  [string]$NodeLinuxTar = "",
  [string]$PlatformToolsLinuxZip = ""
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$ws = Split-Path -Parent $root
$dist = Join-Path $root 'dist'
$stage = Join-Path $dist 'linux-app'
$dl = Join-Path $ws 'tmp\dl'
$linux = Join-Path $root 'build\linux'

function Step($msg) { Write-Host "`n=== $msg ===" -ForegroundColor Cyan }

# ─── 1. Node.js для Linux ───
Step "Node.js для Linux"
New-Item -ItemType Directory -Path $dl -Force | Out-Null
if (-not $NodeLinuxTar) {
  $NodeLinuxTar = Join-Path $dl 'node-linux-x64.tar.gz'
  if (-not (Test-Path $NodeLinuxTar)) {
    Write-Host "Скачиваю Node.js..."
    & curl.exe -L --fail -sS -o $NodeLinuxTar "https://nodejs.org/dist/v24.21.0/node-v24.21.0-linux-x64.tar.gz"
  }
}
if (-not (Test-Path $NodeLinuxTar)) { throw "Не найден архив Node.js для Linux" }

# ─── 2. adb для Linux ───
Step "adb (platform-tools) для Linux"
if (-not $PlatformToolsLinuxZip) {
  $PlatformToolsLinuxZip = Join-Path $dl 'platform-tools-linux.zip'
  if (-not (Test-Path $PlatformToolsLinuxZip)) {
    & curl.exe -L --fail -sS -o $PlatformToolsLinuxZip "https://dl.google.com/android/repository/platform-tools-latest-linux.zip"
  }
}

# ─── 3. Staging ───
Step "Компоновка файлов"
if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
New-Item -ItemType Directory -Path $stage -Force | Out-Null
New-Item -ItemType Directory -Path "$stage\app" -Force | Out-Null
New-Item -ItemType Directory -Path "$stage\node" -Force | Out-Null

Copy-Item "$root\README.md" "$stage\README.txt"
Copy-Item "$root\LICENSE.txt" "$stage\LICENSE.txt"
Copy-Item "$root\PRIVACY.md" "$stage\PRIVACY.txt"
Copy-Item "$root\SECURITY.md" "$stage\SECURITY.txt"
Copy-Item "$root\THIRD-PARTY-NOTICES.md" "$stage\THIRD-PARTY-NOTICES.txt"
Copy-Item "$root\CHANGELOG.md" "$stage\CHANGELOG.txt"
Copy-Item "$root\server.js" "$stage\app\"
Copy-Item "$root\package.json" "$stage\app\"
Copy-Item "$root\src" "$stage\app\src" -Recurse
Copy-Item "$root\ui" "$stage\app\ui" -Recurse
New-Item -ItemType Directory -Path "$stage\app\assets" -Force | Out-Null
Copy-Item "$root\assets\icon.png" "$stage\app\assets\"
Copy-Item "$root\assets\icon.ico" "$stage\app\assets\"

# Linux-скрипты
Copy-Item "$linux\install.sh" "$stage\install.sh"
Copy-Item "$linux\uninstall.sh" "$stage\uninstall.sh"
Copy-Item "$linux\adb-center.desktop" "$stage\adb-center.desktop"
Copy-Item "$linux\adb-center-launcher.sh" "$stage\adb-center"
Copy-Item "$linux\README-LINUX.txt" "$stage\README-LINUX.txt"

# Исходники оболочки для сборки на Linux
New-Item -ItemType Directory -Path "$stage\shell-src" -Force | Out-Null
Copy-Item "$root\shell\Cargo.toml" "$stage\shell-src\"
Copy-Item "$root\shell\src" "$stage\shell-src\src" -Recurse
New-Item -ItemType Directory -Path "$stage\shell-src\assets" -Force | Out-Null
Copy-Item "$root\assets\icon_256.rgba" "$stage\shell-src\assets\" -ErrorAction SilentlyContinue
Copy-Item "$linux\build-shell.sh" "$stage\shell-src\build-shell.sh"

# ─── 4. Распаковка Node.js ───
Step "Распаковка Node.js"
$nodeTmp = Join-Path $dl 'node-linux-extract'
if (Test-Path $nodeTmp) { Remove-Item $nodeTmp -Recurse -Force }
New-Item -ItemType Directory -Path $nodeTmp -Force | Out-Null
& tar.exe -xf $NodeLinuxTar -C $nodeTmp
$nodeBin = Get-ChildItem $nodeTmp -Recurse -Filter 'node' -File | Where-Object { $_.DirectoryName -like '*bin*' } | Select-Object -First 1
if (-not $nodeBin) { throw "В архиве Node.js не найден bin/node" }
Copy-Item $nodeBin.FullName "$stage\node\node"
Copy-Item (Join-Path $nodeBin.DirectoryName '..\LICENSE') "$stage\node\LICENSE" -ErrorAction SilentlyContinue

# ─── 5. adb ───
Step "Распаковка platform-tools"
$ptTmp = Join-Path $dl 'platform-tools-linux-extract'
if (Test-Path $ptTmp) { Remove-Item $ptTmp -Recurse -Force }
New-Item -ItemType Directory -Path $ptTmp -Force | Out-Null
if (Test-Path $PlatformToolsLinuxZip) { Expand-Archive -Path $PlatformToolsLinuxZip -DestinationPath $ptTmp -Force }
$adbLinux = Get-ChildItem $ptTmp -Recurse -Filter 'adb' -File | Select-Object -First 1
New-Item -ItemType Directory -Path "$stage\app\tools\platform-tools" -Force | Out-Null
if ($adbLinux) {
  Copy-Item $adbLinux.FullName "$stage\app\tools\platform-tools\adb"
  Copy-Item (Join-Path $ptTmp 'platform-tools\NOTICE.txt') "$stage\app\tools\platform-tools\NOTICE.txt" -ErrorAction SilentlyContinue
  Copy-Item (Join-Path $ptTmp 'platform-tools\source.properties') "$stage\app\tools\platform-tools\" -ErrorAction SilentlyContinue
} else {
  Write-Warning "adb для Linux не найден — приложение возьмёт adb из PATH"
}

# ─── 6. Архив ───
Step "Упаковка tar.gz"
$tarName = "ADB-Center-linux-x64-$Version.tar.gz"
$tarPath = Join-Path $dist $tarName
if (Test-Path $tarPath) { Remove-Item $tarPath -Force }
$parent = Split-Path $stage -Parent
Push-Location $parent
& tar.exe -czf $tarPath 'linux-app'
Pop-Location

Write-Host ""
Write-Host ("ГОТОВО: {0} ({1:N1} МБ)" -f $tarPath, ((Get-Item $tarPath).Length / 1MB)) -ForegroundColor Green
Write-Host "Пользователь распаковывает архив и запускает: ./install.sh" -ForegroundColor Green
