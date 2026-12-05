# Agent hooks and the status line run server\dashhub-server.exe outside the app, so its files stay locked during an update.
!macro DASHHUB_FREE_SERVER
  Push $0
  nsExec::Exec 'taskkill /F /T /IM ${MAINBINARYNAME}.exe /IM dashhub-server.exe'
  Pop $0
  Pop $0
  Sleep 500
  RMDir /r "$INSTDIR\server.old"
  Rename "$INSTDIR\server" "$INSTDIR\server.old"
  RMDir /r "$INSTDIR\server.old"
!macroend

!macro NSIS_HOOK_PREINSTALL
  !insertmacro DASHHUB_FREE_SERVER
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  !insertmacro DASHHUB_FREE_SERVER
  Push $0
  nsExec::Exec 'schtasks /Delete /TN DashHub /F'
  Pop $0
  Pop $0
!macroend
