; Installateur Windows de Cadence
Unicode true
!include "MUI2.nsh"
!ifndef VERSION
  !define VERSION "0.1.0"
!endif
!define APP "Cadence"
Name "${APP}"
OutFile "${OUTFILE}"
InstallDir "$LOCALAPPDATA\Programs\${APP}"
RequestExecutionLevel user
SetCompressor /SOLID lzma
BrandingText "Prestacom Audiovisuel"
VIProductVersion "${VERSION}.0"
VIAddVersionKey /LANG=1036 "ProductName" "Cadence"
VIAddVersionKey /LANG=1036 "CompanyName" "Prestacom Audiovisuel"
VIAddVersionKey /LANG=1036 "FileDescription" "Cadence — régie d'exposition"
VIAddVersionKey /LANG=1036 "LegalCopyright" "© 2026 Prestacom Audiovisuel. Tous droits réservés."
VIAddVersionKey /LANG=1036 "FileVersion" "${VERSION}"

!define MUI_ICON "${STAGE}/Cadence.ico"
!define MUI_UNICON "${STAGE}/Cadence.ico"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$WINDIR\System32\wscript.exe"
!define MUI_FINISHPAGE_RUN_PARAMETERS "$\"$INSTDIR\Cadence.vbs$\""
!define MUI_FINISHPAGE_RUN_TEXT "Lancer Cadence"
!define MUI_WELCOMEPAGE_TEXT "Cadence pilote l'installation audiovisuelle de l'exposition.$\r$\n$\r$\nTout est fourni : rien d'autre à installer.$\r$\n$\r$\nAucun droit administrateur n'est nécessaire."
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "French"

Section "Cadence"
  SetOutPath "$INSTDIR"
  nsExec::Exec '"$WINDIR\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "$INSTDIR\lancer.ps1" -Arreter'
  Sleep 500
  RMDir /r "$INSTDIR\node"
  RMDir /r "$INSTDIR\server"
  File /r "${STAGE}/*.*"
  WriteUninstaller "$INSTDIR\Désinstaller.exe"
  CreateDirectory "$SMPROGRAMS\${APP}"
  CreateShortcut "$SMPROGRAMS\${APP}\${APP}.lnk" "$WINDIR\System32\wscript.exe" '"$INSTDIR\Cadence.vbs"' "$INSTDIR\Cadence.ico"
  CreateShortcut "$SMPROGRAMS\${APP}\Arrêter ${APP}.lnk" "$WINDIR\System32\wscript.exe" '"$INSTDIR\Cadence.vbs" -Arreter' "$INSTDIR\Cadence.ico"
  CreateShortcut "$SMPROGRAMS\${APP}\Désinstaller ${APP}.lnk" "$INSTDIR\Désinstaller.exe"
  CreateShortcut "$DESKTOP\${APP}.lnk" "$WINDIR\System32\wscript.exe" '"$INSTDIR\Cadence.vbs"' "$INSTDIR\Cadence.ico"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP}" "DisplayName" "${APP}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP}" "Publisher" "Prestacom Audiovisuel"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP}" "DisplayIcon" "$INSTDIR\Cadence.ico"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP}" "UninstallString" '"$INSTDIR\Désinstaller.exe"'
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP}" "NoModify" 1
SectionEnd

Section "Uninstall"
  nsExec::Exec '"$WINDIR\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "$INSTDIR\lancer.ps1" -Arreter'
  Sleep 500
  Delete "$DESKTOP\${APP}.lnk"
  RMDir /r "$SMPROGRAMS\${APP}"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP}"
  MessageBox MB_YESNO|MB_ICONEXCLAMATION|MB_DEFBUTTON2 "Supprimer aussi les données (appareils, scènes, comptes, journal) ?$\r$\n$LOCALAPPDATA\Cadence$\r$\n$\r$\nCette suppression est définitive." IDNO garder
  RMDir /r "$LOCALAPPDATA\Cadence"
  garder:
  RMDir /r "$INSTDIR"
SectionEnd
