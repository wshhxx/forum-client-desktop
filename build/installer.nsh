; ---------------------------------------------------------------------------
; 安装/升级自检：判据是「文件能不能写」，不是「进程名在不在」
; ---------------------------------------------------------------------------
; 踩过的两个坑：
;   1) 强制结束 Electron 进程后，Windows 有时会留下「已经退出、进程对象却还
;      挂在系统表里」的残留项（内存 64K、线程数 0、taskkill /f 拒绝访问）。
;      electron-builder 原生宏按进程名查 tasklist，于是死循环，用户只能点取消——
;      表现就是「明明没运行，却提示无法关闭」。
;   2) 老版本（1.0.0）的卸载器里编译的是原生宏，同样被残留项卡住，静默运行
;      以非 0 退出码收场，新安装器据此报
;      「Failed to uninstall old application files」，安装直接中断。
; 所以：能否覆盖文件才是唯一标准；老卸载器的失败只当警告处理。

; 目标文件是否被占用：能按「追加」方式打开 = 没有任何进程锁着它
; （运行中的 exe / 被 mmap 的 app.asar 都会让可写打开失败）
!macro fcFileLocked _PATH _OUT
  StrCpy ${_OUT} 0
  ${If} ${FileExists} "${_PATH}"
    ClearErrors
    FileOpen $9 "${_PATH}" a
    ${If} ${Errors}
      StrCpy ${_OUT} 1
    ${Else}
      FileClose $9
    ${EndIf}
  ${EndIf}
!macroend

; 主程序 + app.asar 任一被占用，就算「程序还在跑」
!macro fcAppLocked _OUT
  !insertmacro fcFileLocked "$INSTDIR\${APP_EXECUTABLE_FILENAME}" ${_OUT}
  ${If} ${_OUT} == 0
    !insertmacro fcFileLocked "$INSTDIR\resources\app.asar" ${_OUT}
  ${EndIf}
!macroend

!macro fcTaskKill _FLAGS
  !ifdef INSTALL_MODE_PER_ALL_USERS
    nsExec::Exec `taskkill ${_FLAGS} /im "${APP_EXECUTABLE_FILENAME}"`
  !else
    nsExec::Exec `"$SYSDIR\cmd.exe" /c taskkill ${_FLAGS} /im "${APP_EXECUTABLE_FILENAME}" /fi "USERNAME eq %USERNAME%"`
  !endif
!macroend

!macro customCheckAppRunning
  StrCpy $R2 0

  fcProbe:
    !insertmacro fcAppLocked $R0
    ${If} $R0 == 0
      DetailPrint `Target files are writable, no running instance to close.`
      Goto fcDone
    ${EndIf}

    DetailPrint `Closing "${PRODUCT_NAME}"...`
    ${If} $R2 < 2
      !insertmacro fcTaskKill ""
    ${Else}
      !insertmacro fcTaskKill "/f"
    ${EndIf}
    Sleep 1200
    IntOp $R2 $R2 + 1

    ${If} $R2 < 3
      Goto fcProbe
    ${EndIf}

    ; 到这一步说明文件真的被锁着（程序确实在跑），只能请用户处理
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$(appCannotBeClosed)" /SD IDCANCEL IDRETRY fcRetry
    Quit

  fcRetry:
    StrCpy $R2 2
    Goto fcProbe

  fcDone:
!macroend

; 老卸载器失败（多为残留进程对象导致的误判）不再中断安装。
; $R0 里是它交出来的退出码。
!macro customUnInstallCheck
  ${If} $R0 != 0
    DetailPrint `Old uninstaller exited with $R0, ignored (stale process entry). Continuing.`
  ${EndIf}
!macroend

!macro customUnInstallCheckCurrentUser
  ${If} $R0 != 0
    DetailPrint `Old uninstaller (per-user) exited with $R0, ignored. Continuing.`
  ${EndIf}
!macroend

; ---------------------------------------------------------------------------
; 升级前：定位上次的安装目录，并绕过被残留进程卡住的老卸载器
; ---------------------------------------------------------------------------
!macro customInit
  ; 1) 程序自己记下的目录（自动更新前写入，最可信）
  StrCpy $R0 ""
  ReadRegStr $R0 HKCU "Software\forum-client" "InstallDir"
  ${If} $R0 != ""
  ${AndIf} ${FileExists} "$R0\${APP_EXECUTABLE_FILENAME}"
  ${Else}
    StrCpy $R0 ""
  ${EndIf}

  ; 2) 卸载信息里的 InstallLocation（HKLM 优先，兼容按用户安装）
  ${If} $R0 == ""
    ReadRegStr $R1 HKLM "${INSTALL_REGISTRY_KEY}" "InstallLocation"
    ${If} $R1 != ""
    ${AndIf} ${FileExists} "$R1\${APP_EXECUTABLE_FILENAME}"
      StrCpy $R0 $R1
    ${EndIf}
  ${EndIf}

  ${If} $R0 == ""
    ReadRegStr $R1 HKCU "${INSTALL_REGISTRY_KEY}" "InstallLocation"
    ${If} $R1 != ""
    ${AndIf} ${FileExists} "$R1\${APP_EXECUTABLE_FILENAME}"
      StrCpy $R0 $R1
    ${EndIf}
  ${EndIf}

  ; 3) 更老的版本没写 InstallLocation，只能从 UninstallString 反推
  ${If} $R0 == ""
    ReadRegStr $R1 HKLM "${UNINSTALL_REGISTRY_KEY}" "UninstallString"
    ${If} $R1 == ""
      ReadRegStr $R1 HKCU "${UNINSTALL_REGISTRY_KEY}" "UninstallString"
    ${EndIf}
    ${If} $R1 != ""
      ${StdUtils.GetParentPath} $R1 "$R1"
      ; 去掉可能残留的前引号："d:\Program Files\Forum Client
      StrCpy $R2 $R1 1
      ${If} $R2 == '"'
        StrCpy $R1 $R1 "" 1
      ${EndIf}
      ${If} $R1 != ""
      ${AndIf} ${FileExists} "$R1\${APP_EXECUTABLE_FILENAME}"
        StrCpy $R0 $R1
      ${EndIf}
    ${EndIf}
  ${EndIf}

  ${If} $R0 != ""
    StrCpy $INSTDIR $R0
  ${EndIf}

  ; 4) 文件没被占用时，老卸载器唯一会做的事就是「按进程名找到残留项 →
  ;    退出码 2」，然后整个安装被它拖死。既然文件可写，直接清掉卸载入口，
  ;    由这次安装覆盖接管：文件、快捷方式、注册表条目都会重写。
  ${If} $INSTDIR != ""
  ${AndIf} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
    !insertmacro fcAppLocked $R3
    ${If} $R3 == 0
      ReadRegStr $R4 HKLM "${INSTALL_REGISTRY_KEY}" "InstallLocation"
      ${If} $R4 == $INSTDIR
        DeleteRegValue HKLM "${UNINSTALL_REGISTRY_KEY}" "UninstallString"
        DetailPrint `Skipping stale uninstaller (per-machine).`
      ${EndIf}
      ReadRegStr $R4 HKCU "${INSTALL_REGISTRY_KEY}" "InstallLocation"
      ${If} $R4 == $INSTDIR
        DeleteRegValue HKCU "${UNINSTALL_REGISTRY_KEY}" "UninstallString"
        DetailPrint `Skipping stale uninstaller (per-user).`
      ${EndIf}
    ${EndIf}
  ${EndIf}
!macroend

; 安装后刷新快捷方式与图标缓存，避免桌面仍显示旧图标。
!macro customInstall
  Delete "$DESKTOP\Forum Client.lnk"
  CreateShortCut "$DESKTOP\Forum Client.lnk" "$INSTDIR\Forum Client.exe" "" "$INSTDIR\resources\shortcut.ico" 0
  ExecWait '"$SYSDIR\ie4uinit.exe" -ClearIconCache'
  ExecWait '"$SYSDIR\ie4uinit.exe" -show'
  ; 记下安装位置，下次升级/自动更新才能装回同一个盘
  WriteRegStr SHCTX "${INSTALL_REGISTRY_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "Software\forum-client" "InstallDir" "$INSTDIR"
!macroend
