; Keep the one-click installer's folder name so an upgrade can reuse its directory.
!define /redef APP_FILENAME "skill-dock-desktop"
!define /ifndef APP_PRODUCT_FILENAME "${PRODUCT_FILENAME}"

; The builder's directory page appends APP_FILENAME. Use NSIS's native page
; directly so the destination shown in the wizard is the actual destination.
!macro customPageAfterChangeDir
  Var SkillDockDirectoryHint
  Var SkillDockDirectoryError

  !define MUI_DIRECTORYPAGE_TEXT_TOP "$SkillDockDirectoryHint"
  !define MUI_DIRECTORYPAGE_VERIFYONLEAVE
  !define MUI_PAGE_CUSTOMFUNCTION_PRE SkillDockDirectoryText
  !define MUI_PAGE_CUSTOMFUNCTION_LEAVE SkillDockLeaveDirectory
  !insertmacro MUI_PAGE_DIRECTORY

  Function SkillDockDirectoryText
    ${If} $LANGUAGE = 2052
      StrCpy $SkillDockDirectoryHint "请输入完整安装路径，或点击「浏览」选择文件夹。"
      StrCpy $SkillDockDirectoryError "请选有足够空间的新目录、空目录或技能坞当前的安装目录。"
    ${Else}
      StrCpy $SkillDockDirectoryHint "Enter the full installation path or click Browse to choose a folder."
      StrCpy $SkillDockDirectoryError "Choose a new or empty folder with enough space, or keep your current Skill Dock installation folder."
    ${EndIf}
  FunctionEnd

  Function SkillDockLeaveDirectory
    GetInstDirError $0
    ${If} $0 != 0
      Goto invalid
    ${EndIf}
    Call SkillDockVerifyDirectory
    IfErrors invalid
    Return
    invalid:
      MessageBox MB_OK|MB_ICONEXCLAMATION "$SkillDockDirectoryError"
      Abort
  FunctionEnd

  ; The uninstaller removes the entire installation directory. Verify that
  ; files already present belong to the registered installation.
  Function SkillDockVerifyDirectory
    Push $0
    Push $1
    Push $2
    Push $3

    StrCpy $1 $INSTDIR
    System::Call 'kernel32::GetFullPathNameW(w r1, i ${NSIS_MAX_STRLEN}, w .r0, p 0) i .r2'
    ${If} $2 = 0
    ${OrIf} $2 >= ${NSIS_MAX_STRLEN}
      Goto unavailable
    ${EndIf}
    ${GetRoot} "$0" $1
    ${If} $1 == ""
    ${OrIf} $0 == $1
    ${OrIf} $0 == "$1\"
      Goto unavailable
    ${EndIf}
    StrCpy $2 $0 1 -1
    ${If} $2 == "\"
      StrCpy $0 $0 -1
    ${EndIf}

    System::Call 'kernel32::GetFileAttributesW(w r0) i .r2 ?e'
    Pop $3
    ${If} $2 = -1
      ${If} $3 = 2 ; ERROR_FILE_NOT_FOUND
      ${OrIf} $3 = 3 ; ERROR_PATH_NOT_FOUND
        Goto available
      ${EndIf}
      Goto unavailable
    ${EndIf}
    IntOp $2 $2 & 0x410 ; FILE_ATTRIBUTE_DIRECTORY | FILE_ATTRIBUTE_REPARSE_POINT
    ${If} $2 <> 0x10
      Goto unavailable
    ${EndIf}

    ReadRegStr $1 SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}" InstallLocation
    ${If} $0 == $1
    ${AndIf} ${FileExists} "$0\${UNINSTALL_FILENAME}"
      Goto available
    ${EndIf}

    ClearErrors
    FindFirst $2 $3 "$0\*"
    IfErrors unavailable
    scan:
      ${If} $3 != "."
      ${AndIf} $3 != ".."
        FindClose $2
        Goto unavailable
      ${EndIf}
      FindNext $2 $3
      IfErrors 0 scan
    FindClose $2

    available:
      ClearErrors
      Goto done
    unavailable:
      SetErrors
    done:
      Pop $3
      Pop $2
      Pop $1
      Pop $0
  FunctionEnd
!macroend

!macro customInit
  ${If} ${Silent}
    Call SkillDockVerifyDirectory
    ${If} ${Errors}
      SetErrorLevel 2
      Quit
    ${EndIf}
  ${EndIf}
!macroend

; Pass the selected path as data when checking for a running application.
!macro customHeader
  !include "running-process.nsh"
!macroend
