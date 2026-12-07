; Pass the selected path as data in the builder's running-app check.
!macroundef FIND_PROCESS
!macroundef KILL_PROCESS
!macro FIND_PROCESS FILE RESULT
  ${If} $IsPowerShellAvailable == 0
    !insertmacro SkillDockProcessPath "${FILE}"
    nsExec::Exec `"$PowerShellPath" -NoProfile -NonInteractive -C "if (Get-CimInstance Win32_Process | Where-Object ExecutablePath -eq $$env:SKILL_DOCK_SETUP_EXE | Select-Object -First 1) { exit 0 } else { exit 1 }"`
    Pop ${RESULT}
  ${Else}
    nsExec::Exec `"$CmdPath" /C tasklist /FI "IMAGENAME eq ${FILE}" /FI "USERNAME eq %USERNAME%" /FO CSV /NH | "$SYSDIR\findstr.exe" /B /I /C:"\"${FILE}\""`
    Pop ${RESULT}
  ${EndIf}
!macroend
!macro KILL_PROCESS FILE FORCE
  Push $0
  ${If} $IsPowerShellAvailable == 0
    !insertmacro SkillDockProcessPath "${FILE}"
    StrCpy $0 ""
    !if ${FORCE} = 1
      StrCpy $0 "-Force"
    !endif
    nsExec::Exec `"$PowerShellPath" -NoProfile -NonInteractive -C "Get-CimInstance Win32_Process | Where-Object ExecutablePath -eq $$env:SKILL_DOCK_SETUP_EXE | ForEach-Object { Stop-Process -Id $$_.ProcessId $0 }"`
  ${Else}
    StrCpy $0 ""
    !if ${FORCE} = 1
      StrCpy $0 "/F"
    !endif
    nsExec::Exec `"$CmdPath" /C taskkill $0 /IM "${FILE}" /FI "PID ne $pid" /FI "USERNAME eq %USERNAME%"`
  ${EndIf}
  Pop $0
  Pop $0
!macroend

!macro SkillDockProcessPath FILE
  Push $0
  StrCpy $0 "$INSTDIR\${FILE}"
  System::Call 'kernel32::SetEnvironmentVariableW(w "SKILL_DOCK_SETUP_EXE", w r0)'
  Pop $0
!macroend
