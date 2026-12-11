; RoomCurve - lingua scelta nell'installazione (1040 = italiano, 1033 = inglese, 1031 = tedesco) e VB-CABLE dal sito ufficiale
!macro customInit
  ; prima di installare: aspetta (fino a 15 s) che RoomCurve si chiuda da solo, poi chiude a forza quello che resta
  ; (programma e motore audio): con un file ancora aperto l'installazione non puo' sostituirlo e fallisce
  StrCpy $R9 0
  rcWait:
    nsExec::ExecToStack 'cmd /d /c tasklist /FI "IMAGENAME eq RoomCurve.exe" /NH | find /I "RoomCurve.exe"'
    Pop $0
    Pop $1
    StrCmp $0 "0" 0 rcGone
    IntOp $R9 $R9 + 1
    IntCmp $R9 30 rcKill rcSleep rcKill
    rcSleep:
    Sleep 500
    Goto rcWait
  rcKill:
    nsExec::Exec 'taskkill /F /IM RoomCurve.exe /T'
    Pop $0
  rcGone:
  nsExec::Exec 'taskkill /F /IM RoomCurveEngine.exe /T'
  Pop $0
  Sleep 800
!macroend

!macro customInstall
  ; aggiornamento automatico (installazione silenziosa): lingua e VB-CABLE restano come sono
  ${If} ${Silent}
    Goto rcDone
  ${EndIf}
  WriteRegStr HKCU "Software\RoomCurve" "Language" "$LANGUAGE"
  Delete "$APPDATA\RoomCurve\lingua.txt"
  StrCpy $1 "it"
  ${If} $LANGUAGE == 1033
    StrCpy $1 "en"
  ${EndIf}
  ${If} $LANGUAGE == 1031
    StrCpy $1 "de"
  ${EndIf}
  nsExec::Exec `powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "$INSTDIR\resources\vbcable.ps1" -check`
  Pop $0
  ${If} $0 != "0"
    ${If} $1 == "de"
      MessageBox MB_YESNO|MB_ICONQUESTION "RoomCurve braucht VB-CABLE, eine kostenlose virtuelle Soundkarte von VB-Audio (nicht in RoomCurve enthalten). Sie fehlt auf diesem PC oder funktioniert nicht.$\r$\n$\r$\nJetzt von der offiziellen Seite (vb-audio.com) herunterladen und das Setup starten?" /SD IDNO IDNO rcVbSkip
    ${ElseIf} $1 == "en"
      MessageBox MB_YESNO|MB_ICONQUESTION "RoomCurve needs VB-CABLE, a free virtual sound card made by VB-Audio (not included in RoomCurve). It is missing or not working on this PC.$\r$\n$\r$\nDownload it now from the official site (vb-audio.com) and open its setup?" /SD IDNO IDNO rcVbSkip
    ${Else}
      MessageBox MB_YESNO|MB_ICONQUESTION "RoomCurve ha bisogno di VB-CABLE, una scheda audio virtuale gratuita di VB-Audio (non inclusa in RoomCurve). Su questo PC manca o non funziona.$\r$\n$\r$\nVuoi scaricarla adesso dal sito ufficiale (vb-audio.com) e aprire il suo setup?" /SD IDNO IDNO rcVbSkip
    ${EndIf}
    nsExec::Exec `powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "$INSTDIR\resources\vbcable.ps1" -lang $1`
    Pop $0
    rcVbSkip:
  ${EndIf}
  ; installazione normale: apre RoomCurve alla fine. Aggiornamento silenzioso: lo riapre il programma stesso (o --force-run)
  Exec '"$INSTDIR\${APP_EXECUTABLE_FILENAME}"'
  rcDone:
!macroend
