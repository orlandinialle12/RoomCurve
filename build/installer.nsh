; RoomCurve - salva la lingua scelta nell'installazione (1040 = italiano, 1033 = inglese)
!macro customInstall
  WriteRegStr HKCU "Software\RoomCurve" "Language" "$LANGUAGE"
  Delete "$APPDATA\RoomCurve\lingua.txt"
!macroend
