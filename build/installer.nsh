!include nsDialogs.nsh
!include LogicLib.nsh
!ifndef BUILD_UNINSTALLER
!macro customWelcomePage
  !define MUI_WELCOMEPAGE_TITLE "Instalar o Light Programmer"
  !define MUI_WELCOMEPAGE_TEXT "Crie posições, cores, efeitos e cenas no computador e leve para a grandMA2.$\r$\n$\r$\nTudo o que o programa precisa já está neste instalador. Não é necessário instalar mais nada nem ter internet.$\r$\n$\r$\nSeus projetos são mantidos quando você atualiza o programa.$\r$\n$\r$\nClique em Próximo para continuar."
  !insertmacro MUI_PAGE_WELCOME
!macroend
!macro customPageAfterChangeDir
  Page custom LpGuidePage
Function LpGuidePage
  ${If} ${Silent}
    Abort
  ${EndIf}
  !insertmacro MUI_HEADER_TEXT "Antes de começar" "Veja como o programa funciona com a grandMA2."
  nsDialogs::Create 1018
  Pop $0
  ${NSD_CreateLabel} 0 0 100% 30u "1. Crie sem a mesa. Cadastre os aparelhos com os mesmos IDs do patch da grandMA2 e programe vendo o resultado no palco."
  Pop $0
  ${NSD_CreateLabel} 0 34u 100% 30u "2. Conecte se quiser. Na mesa, abra Setup > Console > Global Settings > Telnet e escolha Login Enabled. O computador e a mesa precisam estar na mesma rede."
  Pop $0
  ${NSD_CreateLabel} 0 68u 100% 30u "3. Teste primeiro. Use um show de laboratório antes de levar qualquer objeto para um show real."
  Pop $0
  ${NSD_CreateLabel} 0 102u 100% 30u "Dentro do programa, passe o mouse em qualquer botão para saber o que ele faz. A tecla F1 explica a tela atual."
  Pop $0
  nsDialogs::Show
FunctionEnd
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
