# Light Programmer

Programação visual de iluminação para grandMA2, em Windows 10 e 11 (64 bits).

## Instalar

Baixe `Light-Programmer-Instalador-1.0.0.exe` em [Releases](https://github.com/waniltonm/light-programmer/releases/latest), execute e siga as telas. Não é preciso instalar mais nada. Como o instalador não tem assinatura digital, o Windows pode mostrar "O Windows protegeu o computador": escolha **Mais informações > Executar assim mesmo**.

Esta versão foi testada com a mesa de treino do programa. Ainda falta validar em uma grandMA2 real ou no onPC: use primeiro um show de laboratório.

## Desenvolver

| Comando | O que faz |
|---|---|
| `npm install` | Instala as ferramentas. Se faltar o Electron, rode `node node_modules/electron/install.js` |
| `npm start` | Compila e abre o programa |
| `npm test` | Testa motores, comunicação e banco |
| `npm run test:ui` | Testa as telas no programa real |
| `npm run installer` | Gera o instalador em `release` |

Gere o instalador com o projeto em uma pasta de caminho curto, como `C:\lp`. O compilador NSIS não aceita caminhos com mais de 260 caracteres.

Arquitetura, decisões e pendências: [docs/RELATORIO_TECNICO.md](docs/RELATORIO_TECNICO.md).
