; ============================================================
;  ADB Center — установщик Windows (NSIS 3, Modern UI 2)
;  Кроссплатформенное приложение: оболочка на WebView2 + Node-бэкенд
; ============================================================

Unicode true
ManifestDPIAware true

!define APP_NAME "ADB Center"
!define APP_EXE "ADB Center.exe"
!define APP_VERSION "1.6.0"
!define APP_PUBLISHER "ADB Center"
!define REG_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\ADBCenter"
!define STAGE_DIR "..\dist\win-app"

Name "${APP_NAME} ${APP_VERSION}"
OutFile "..\dist\ADB-Center-Setup-${APP_VERSION}.exe"
InstallDir "$PROGRAMFILES64\ADB Center"
InstallDirRegKey HKLM "${REG_KEY}" "InstallLocation"
RequestExecutionLevel admin
SetCompressor /SOLID lzma
SetCompressorDictSize 64
BrandingText "ADB Center · управление любым устройством"

VIProductVersion "1.6.0.0"
VIAddVersionKey "ProductName" "ADB Center"
VIAddVersionKey "CompanyName" "ADB Center"
VIAddVersionKey "FileDescription" "ADB Center Setup (Android device manager)"
VIAddVersionKey "FileVersion" "1.6.0"
VIAddVersionKey "ProductVersion" "1.6.0"
VIAddVersionKey "LegalCopyright" "MIT License, 2026"

!include "MUI2.nsh"
!include "FileFunc.nsh"
!include "LogicLib.nsh"

!define MUI_ICON "..\assets\icon.ico"
!define MUI_UNICON "..\assets\icon.ico"
!define MUI_ABORTWARNING
!define MUI_WELCOMEFINISHPAGE_BITMAP "..\assets\nsis-welcome.bmp"
!define MUI_HEADERIMAGE
!define MUI_HEADERIMAGE_BITMAP "..\assets\nsis-header.bmp"
!define MUI_HEADERIMAGE_RIGHT
!define MUI_WELCOMEPAGE_TITLE "Установка ADB Center"
!define MUI_WELCOMEPAGE_TEXT "ADB Center — центр управления телефоном, планшетом, ТВ-приставкой или эмулятором по ADB.$\r$\n$\r$\nВозможности:$\r$\n  •  зеркало экрана и управление с клавиатуры и мыши (scrcpy);$\r$\n  •  подключение по USB и Wi-Fi, сопряжение по QR-коду;$\r$\n  •  имена и иконки приложений, отключение лишнего;$\r$\n  •  установка APK / XAPK / APKS со сплитами и OBB;$\r$\n  •  файлы, галерея, мониторинг, терминал ADB.$\r$\n$\r$\nADB и scrcpy уже входят в состав приложения — ничего скачивать не нужно."
!define MUI_FINISHPAGE_RUN "$INSTDIR\${APP_EXE}"
!define MUI_FINISHPAGE_RUN_TEXT "Запустить ADB Center"
!define MUI_FINISHPAGE_LINK "Открыть инструкцию (README)"
!define MUI_FINISHPAGE_LINK_LOCATION "$INSTDIR\README.txt"
!define MUI_LICENSEPAGE_TEXT_TOP "Лицензия MIT. Программа не отправляет данные в интернет: всё управление идёт локально через ADB."

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_LICENSE "..\LICENSE.txt"
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "Russian"
!insertmacro MUI_LANGUAGE "English"

; ─────────────────────────────────────────────
Section "ADB Center (обязательно)" SecApp
  SectionIn RO
  SetOutPath "$INSTDIR"
  File /r "${STAGE_DIR}\*.*"

  CreateDirectory "$SMPROGRAMS\ADB Center"
  CreateShortCut "$SMPROGRAMS\ADB Center\ADB Center.lnk" "$INSTDIR\${APP_EXE}" "" "$INSTDIR\${APP_EXE}" 0
  CreateShortCut "$SMPROGRAMS\ADB Center\Удалить ADB Center.lnk" "$INSTDIR\Uninstall.exe"
  CreateShortCut "$DESKTOP\ADB Center.lnk" "$INSTDIR\${APP_EXE}" "" "$INSTDIR\${APP_EXE}" 0

  WriteRegStr HKLM "${REG_KEY}" "DisplayName" "${APP_NAME}"
  WriteRegStr HKLM "${REG_KEY}" "DisplayIcon" "$INSTDIR\${APP_EXE}"
  WriteRegStr HKLM "${REG_KEY}" "DisplayVersion" "${APP_VERSION}"
  WriteRegStr HKLM "${REG_KEY}" "Publisher" "${APP_PUBLISHER}"
  WriteRegStr HKLM "${REG_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKLM "${REG_KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKLM "${REG_KEY}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegDWORD HKLM "${REG_KEY}" "NoModify" 1
  WriteRegDWORD HKLM "${REG_KEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  IntFmt $0 "0x%08X" $0
  WriteRegDWORD HKLM "${REG_KEY}" "EstimatedSize" "$0"

  WriteUninstaller "$INSTDIR\Uninstall.exe"
SectionEnd

Section "Ярлык на рабочем столе" SecDesktop
  CreateShortCut "$DESKTOP\ADB Center.lnk" "$INSTDIR\${APP_EXE}" "" "$INSTDIR\${APP_EXE}" 0
SectionEnd

Section /o "Автозапуск при входе в Windows" SecAutostart
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "ADBCenter" '"$INSTDIR\${APP_EXE}"'
SectionEnd

!insertmacro MUI_FUNCTION_DESCRIPTION_BEGIN
  !insertmacro MUI_DESCRIPTION_TEXT ${SecApp} "Приложение, Node.js, ADB и scrcpy — всё необходимое."
  !insertmacro MUI_DESCRIPTION_TEXT ${SecDesktop} "Создать ярлык на рабочем столе."
  !insertmacro MUI_DESCRIPTION_TEXT ${SecAutostart} "Запускать ADB Center при входе в систему."
!insertmacro MUI_FUNCTION_DESCRIPTION_END

Function .onInit
  ReadRegStr $1 HKLM "${REG_KEY}" "InstallLocation"
  ${If} $1 != ""
    StrCpy $INSTDIR $1
  ${EndIf}
FunctionEnd

Section "Uninstall"
  Delete "$DESKTOP\ADB Center.lnk"
  Delete "$SMPROGRAMS\ADB Center\ADB Center.lnk"
  Delete "$SMPROGRAMS\ADB Center\Удалить ADB Center.lnk"
  RMDir "$SMPROGRAMS\ADB Center"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "ADBCenter"
  DeleteRegKey HKLM "${REG_KEY}"

  RMDir /r "$INSTDIR\app"
  RMDir /r "$INSTDIR\node"
  Delete "$INSTDIR\${APP_EXE}"
  Delete "$INSTDIR\README.txt"
  Delete "$INSTDIR\README.ru.txt"
  Delete "$INSTDIR\LICENSE.txt"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"

  MessageBox MB_YESNO|MB_ICONQUESTION "Удалить настройки и журналы приложения ($APPDATA\ADB Center)?" IDNO skipcfg
    RMDir /r "$APPDATA\ADB Center"
  skipcfg:
SectionEnd
