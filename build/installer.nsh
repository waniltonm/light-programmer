!include nsDialogs.nsh
!include LogicLib.nsh
!include WordFunc.nsh
!include getProcessInfo.nsh
Var pid

; Primeira versão que aceita o pedido de encerramento sem perguntar.
!define LP_QUIT_FROM "1.6.1"

!macro LpFunctions UN
; Entrada: pasta do programa. Saída: janela aberta desse programa, ou 0.
Function ${UN}LpWindow
  Exch $R0
  Push $R1
  Push $R2
  Push $R3
  Push $R4
  StrCpy $R1 0
  ${Do}
    FindWindow $R1 "Chrome_WidgetWin_1" "" 0 $R1
    ${If} $R1 == 0
      ${ExitDo}
    ${EndIf}
    System::Call 'user32::GetWindowThreadProcessId(p R1, *i .R2)'
    System::Call 'kernel32::OpenProcess(i 0x1000, i 0, i R2) p .R3'
    ${If} $R3 != 0
      System::Call 'kernel32::QueryFullProcessImageNameW(p R3, i 0, w .R4, *i ${NSIS_MAX_STRLEN})'
      System::Call 'kernel32::CloseHandle(p R3)'
      ${If} $R4 == "$R0\${APP_EXECUTABLE_FILENAME}"
        ${ExitDo}
      ${EndIf}
    ${EndIf}
  ${Loop}
  StrCpy $R0 $R1
  Pop $R4
  Pop $R3
  Pop $R2
  Pop $R1
  Exch $R0
FunctionEnd

; Pede ao programa que salve e encerre, e espera. Entrada: pasta e versão instalada. Saída: 1 se encerrou.
Function ${UN}LpClose
  Exch $R1
  Exch
  Exch $R0
  Push $R2
  Push $R3
  Push $R4
  Push $R0
  Call ${UN}LpWindow
  Pop $R2
  ${If} $R2 == 0
    StrCpy $R0 1
  ${Else}
    System::Call 'user32::GetWindowThreadProcessId(p R2, *i .R3)'
    System::Call 'kernel32::OpenProcess(i 0x100001, i 0, i R3) p .R4'
    ${VersionCompare} "$R1" "${LP_QUIT_FROM}" $R3
    ${If} $R1 != ""
    ${AndIf} $R3 != 2
      Exec '"$R0\${APP_EXECUTABLE_FILENAME}" --encerrar'
    ${Else}
      ; Versões anteriores salvam e encerram ao receber o fechamento da janela.
      System::Call 'user32::PostMessage(p R2, i 0x10, p 0, p 0)'
    ${EndIf}
    StrCpy $R0 0
    ${If} $R4 != 0
      System::Call 'kernel32::WaitForSingleObject(p R4, i 12000) i .R3'
      ${If} $R3 = 0
        StrCpy $R0 1
      ${ElseIfNot} ${Silent}
        ${If} ${Cmd} `MessageBox MB_YESNO|MB_ICONEXCLAMATION|MB_DEFBUTTON2 "O Light Programmer não encerrou. Pode haver um aviso esperando resposta na janela dele.$\r$\n$\r$\nEncerrar à força? As últimas alterações podem ser perdidas." IDYES`
          System::Call 'kernel32::TerminateProcess(p R4, i 1) i .R3'
          StrCpy $R0 $R3
        ${EndIf}
      ${EndIf}
      System::Call 'kernel32::CloseHandle(p R4)'
    ${EndIf}
    Sleep 700
  ${EndIf}
  Pop $R4
  Pop $R3
  Pop $R2
  Exch $R0
  Exch
  Pop $R1
FunctionEnd
!macroend

!ifndef BUILD_UNINSTALLER
Var LpOld
Var LpDir
Var LpTitle
Var LpText
Var LpDone
Var LpDoneText
Var LpStatus
Var LpButton

!macro customHeader
  !insertmacro LpFunctions ""
!macroend

!macro customInit
  StrCpy $LpDir ""
  ${If} $perUserInstallationFolder != ""
    StrCpy $LpDir $perUserInstallationFolder
    ReadRegStr $LpOld HKCU "${UNINSTALL_REGISTRY_KEY}" DisplayVersion
  ${ElseIf} $perMachineInstallationFolder != ""
    StrCpy $LpDir $perMachineInstallationFolder
    ReadRegStr $LpOld HKLM "${UNINSTALL_REGISTRY_KEY}" DisplayVersion
  ${EndIf}
  ${If} $LpDir != ""
  ${AndIfNot} ${FileExists} "$LpDir\${APP_EXECUTABLE_FILENAME}"
    StrCpy $LpDir ""
    StrCpy $LpOld ""
  ${EndIf}
  StrCpy $LpTitle "Instalar o Light Programmer"
  StrCpy $LpText "Crie posições, cores, efeitos e cenas no computador e leve para a grandMA2.$\r$\n$\r$\nTudo o que o programa precisa já está neste instalador. Não é necessário instalar mais nada nem ter internet."
  StrCpy $LpDone "Light Programmer instalado"
  StrCpy $LpDoneText "A versão ${VERSION} está pronta para uso."
  ${If} $LpOld != ""
    ${VersionCompare} "${VERSION}" "$LpOld" $0
    ${If} $0 = 1
      StrCpy $LpTitle "Atualizar o Light Programmer"
      StrCpy $LpText "Versão instalada: $LpOld$\r$\nVersão nova: ${VERSION}$\r$\n$\r$\nSeus projetos, ajustes e cópias de segurança serão mantidos."
      StrCpy $LpDone "Light Programmer atualizado"
      StrCpy $LpDoneText "O programa passou da versão $LpOld para a ${VERSION}. Seus projetos foram mantidos."
    ${ElseIf} $0 = 0
      StrCpy $LpTitle "Reinstalar o Light Programmer"
      StrCpy $LpText "A versão ${VERSION} já está instalada. Continue para instalar de novo.$\r$\n$\r$\nSeus projetos, ajustes e cópias de segurança serão mantidos."
    ${Else}
      StrCpy $LpTitle "Voltar para uma versão anterior"
      StrCpy $LpText "Versão instalada: $LpOld$\r$\nVersão deste instalador: ${VERSION}$\r$\n$\r$\nEste instalador é mais antigo que o programa instalado. Exporte seus projetos antes de continuar, porque a versão antiga pode não abrir recursos novos."
    ${EndIf}
    Push $LpDir
    Call LpWindow
    Pop $0
    ${If} $0 != 0
      StrCpy $LpText "$LpText$\r$\n$\r$\nO programa está aberto. O próximo passo permite encerrá-lo sem perder o trabalho."
    ${EndIf}
  ${EndIf}
  StrCpy $LpText "$LpText$\r$\n$\r$\nClique em Próximo para continuar."
!macroend

; Na atualização, mantém a escolha feita na primeira instalação.
!macro customInstallMode
  ${If} $LpOld != ""
    ${If} $installMode == "all"
      StrCpy $isForceMachineInstall "1"
    ${Else}
      StrCpy $isForceCurrentInstall "1"
    ${EndIf}
  ${EndIf}
!macroend

!macro customWelcomePage
  !define MUI_WELCOMEPAGE_TITLE "$LpTitle"
  !define MUI_WELCOMEPAGE_TEXT "$LpText"
  !insertmacro MUI_PAGE_WELCOME
  Page custom LpRunningPage
Function LpRunningPage
  ${If} ${Silent}
  ${OrIf} $LpDir == ""
    Abort
  ${EndIf}
  Push $LpDir
  Call LpWindow
  Pop $0
  ${If} $0 == 0
    Abort
  ${EndIf}
  !insertmacro MUI_HEADER_TEXT "O Light Programmer está aberto" "Encerre o programa para continuar a instalação."
  nsDialogs::Create 1018
  Pop $0
  ${NSD_CreateLabel} 0 0 100% 34u "O programa precisa estar fechado para ser atualizado. Ao encerrar por aqui, ele salva o projeto aberto e libera os aparelhos que estiver controlando na mesa."
  Pop $0
  ${NSD_CreateButton} 0 42u 110u 18u "Encerrar o programa"
  Pop $LpButton
  ${NSD_OnClick} $LpButton LpCloseClick
  ${NSD_CreateLabel} 0 70u 100% 24u "O programa está aberto."
  Pop $LpStatus
  GetDlgItem $0 $HWNDPARENT 1
  EnableWindow $0 0
  ${NSD_CreateTimer} LpWatch 600
  nsDialogs::Show
  ${NSD_KillTimer} LpWatch
FunctionEnd
Function LpWatch
  Push $LpDir
  Call LpWindow
  Pop $0
  GetDlgItem $1 $HWNDPARENT 1
  ${If} $0 == 0
    ${NSD_KillTimer} LpWatch
    ${NSD_SetText} $LpStatus "Programa encerrado. Clique em Próximo para continuar."
    EnableWindow $LpButton 0
    EnableWindow $1 1
  ${EndIf}
FunctionEnd
Function LpCloseClick
  Pop $0
  EnableWindow $LpButton 0
  ${NSD_SetText} $LpStatus "Salvando e encerrando o programa."
  Push $LpDir
  Push $LpOld
  Call LpClose
  Pop $0
  ${If} $0 != 1
    EnableWindow $LpButton 1
    ${NSD_SetText} $LpStatus "O programa continua aberto. Veja se há um aviso na janela dele e tente de novo."
  ${EndIf}
FunctionEnd
!macroend

!macro customPageAfterChangeDir
  !define MUI_FINISHPAGE_TITLE "$LpDone"
  !define MUI_FINISHPAGE_TEXT "$LpDoneText"
  Page custom LpGuidePage
Function LpGuidePage
  ; Quem está atualizando já conhece o programa.
  ${If} ${Silent}
  ${OrIf} $LpOld != ""
    Abort
  ${EndIf}
  !insertmacro MUI_HEADER_TEXT "Antes de começar" "Veja como o programa funciona com a grandMA2."
  nsDialogs::Create 1018
  Pop $0
  ${NSD_CreateLabel} 0 0 100% 30u "1. Crie sem a mesa. Cadastre os aparelhos com os mesmos IDs do patch da grandMA2 e programe vendo o resultado no palco."
  Pop $0
  ${NSD_CreateLabel} 0 34u 100% 30u "2. Conecte se quiser. Na mesa, abra Setup > Console > Global Settings > Telnet e escolha Login Enabled. O computador e a mesa precisam estar na mesma rede."
  Pop $0
  ${NSD_CreateLabel} 0 68u 100% 30u "3. Antes de enviar objetos, faça uma cópia do show da mesa."
  Pop $0
  ${NSD_CreateLabel} 0 102u 100% 30u "Dentro do programa, passe o mouse em qualquer botão para saber o que ele faz. A tecla F1 explica a tela atual."
  Pop $0
  nsDialogs::Show
FunctionEnd
!macroend

; Última verificação, para o caso de o programa ter sido aberto de novo durante a instalação.
!macro customCheckAppRunning
  ${If} $LpDir != ""
    Push $LpDir
    Call LpWindow
    Pop $0
    ${If} $0 != 0
      ${IfNot} ${Cmd} `MessageBox MB_OKCANCEL|MB_ICONEXCLAMATION "O Light Programmer está aberto. Clique em OK para salvar o projeto e encerrar o programa." /SD IDOK IDOK`
        Quit
      ${EndIf}
      Push $LpDir
      Push $LpOld
      Call LpClose
      Pop $0
      ${If} $0 != 1
        SetErrorLevel 2
        Quit
      ${EndIf}
    ${EndIf}
  ${EndIf}
  !insertmacro IS_POWERSHELL_AVAILABLE
  !insertmacro _CHECK_APP_RUNNING
!macroend
!else
!macro customHeader
  !insertmacro LpFunctions "un."
!macroend
!macro customCheckAppRunning
  Push $INSTDIR
  Call un.LpWindow
  Pop $0
  ${If} $0 != 0
    ${IfNot} ${Cmd} `MessageBox MB_OKCANCEL|MB_ICONEXCLAMATION "O Light Programmer está aberto. Clique em OK para salvar o projeto e encerrar o programa." /SD IDOK IDOK`
      Quit
    ${EndIf}
    Push $INSTDIR
    Push "${VERSION}"
    Call un.LpClose
    Pop $0
    ${If} $0 != 1
      SetErrorLevel 2
      Quit
    ${EndIf}
  ${EndIf}
  !insertmacro IS_POWERSHELL_AVAILABLE
  !insertmacro _CHECK_APP_RUNNING
!macroend
!endif

; O gerador guarda uma cópia do instalador para atualização automática, que este programa não usa.
!macro LpRemoveInstallerCopy
  ${If} $installMode == "all"
    SetShellVarContext current
  ${EndIf}
  Delete "$LOCALAPPDATA\light-programmer-updater\installer.exe"
  RMDir "$LOCALAPPDATA\light-programmer-updater"
  ${If} $installMode == "all"
    SetShellVarContext all
  ${EndIf}
!macroend
!macro customInstall
  !insertmacro LpRemoveInstallerCopy
!macroend
!macro customUnInstall
  !insertmacro LpRemoveInstallerCopy
!macroend
