# Light Programmer

Programação visual de iluminação para grandMA2, em Windows 10 e 11 (64 bits).

## Instalar

Baixe `Light-Programmer-Instalador-1.2.0.exe` em [Releases](https://github.com/waniltonm/light-programmer/releases/latest), execute e siga as telas. Não é preciso instalar mais nada. Como o instalador não tem assinatura digital, o Windows pode mostrar "O Windows protegeu o computador": escolha **Mais informações > Executar assim mesmo**.

Esta versão foi testada com a mesa de treino do programa. Ainda falta validar em uma grandMA2 real ou no onPC: use primeiro um show de laboratório.

## Ambiente 3D

Monta uma versão virtual do local: 101 peças (treliças, palcos, LED, som, banda, móveis, paredes, pessoas) e 12 tipos de luz. Dá para desenhar blocos e paredes no chão, puxar faces para mudar o tamanho, medir, e pendurar luzes nas treliças. O catálogo de peças veio do PalcoLab, projeto do mesmo autor.

## Arquivos da grandMA2

O programa **cria** arquivos para a grandMA2, mas ainda **não abre** shows (`.show.gz`) nem exports em XML dela. Com a mesa conectada, ele só lista o que existe nos pools.

## Desenvolver

| Comando | O que faz |
|---|---|
| `npm install` | Instala as ferramentas. Se faltar o Electron, rode `node node_modules/electron/install.js` |
| `npm start` | Compila e abre o programa |
| `npm test` | Testa motores, comunicação e banco |
| `npm run test:ui` | Testa as telas e o Ambiente 3D no programa real |
| `npm run installer` | Gera o instalador em `release` |

Gere o instalador com o projeto em uma pasta de caminho curto, como `C:\lp`. O compilador NSIS não aceita caminhos com mais de 260 caracteres.

Arquitetura, decisões e pendências: [docs/RELATORIO_TECNICO.md](docs/RELATORIO_TECNICO.md).

## Créditos e agradecimentos

Obrigado a quem compartilha conhecimento sobre a grandMA2. Estes projetos foram consultados para entender comandos e formatos. Nenhum código deles foi copiado, e eles não têm vínculo com este programa.

| Projeto | Autoria | Licença | Contribuição |
|---|---|---|---|
| [gma2-mcp](https://github.com/chienchuanw/gma2-mcp) | chienchuanw | Apache 2.0 | Mostrou como a mesa responde ao login e aos erros por Telnet. |
| [grandma2-hub](https://github.com/zokuse/grandma2-hub) | zokuse | MIT | Ajudou a confirmar o formato das macros em XML. |
| [BuildShowfileMagic](https://github.com/Camel031/BuildShowfileMagic) | Yi-Cian Huang (Camel031) | MIT | Ajudou a confirmar o formato dos plugins e o uso de Pan e Tilt em graus. |
| [gma2_maker](https://github.com/mrcoopaloop11/gma2_maker) | Cooper Santillan (mrcoopaloop11) | MIT | Trouxe exemplos de macros exportadas pela própria mesa. |
| [GrandMA2-help](https://github.com/FlorianANAYA/GrandMA2-help) | FlorianANAYA | Sem licença informada | Explicou a criação de efeitos linha a linha por comando. |
| [gma2-plugins](https://github.com/yoep/gma2-plugins) | yoep | Sem licença informada | Ajudou a confirmar os números das formas de efeito. |
| [GMA2ColorPicker](https://github.com/luckydonald/GMA2ColorPicker) | luckydonald | Sem licença informada | Mostrou o uso da API Lua da mesa na prática. |
| [grandMA2-Plugins-Macros](https://github.com/onlydeepsleeping/grandMA2-Plugins-Macros) | onlydeepsleeping | Sem licença informada | Trouxe um exemplo de espelhamento de moving lights. |

Componentes incluídos no programa:

| Projeto | Autoria | Licença | Contribuição |
|---|---|---|---|
| [Electron](https://github.com/electron/electron) | OpenJS Foundation e colaboradores | MIT | Base do programa. Inclui Chromium, Node.js, SQLite e FFmpeg, com licenças próprias. |
| [React](https://github.com/facebook/react) | Meta Platforms e colaboradores | MIT | Constrói as telas. |
| [three.js](https://github.com/mrdoob/three.js) | mrdoob e colaboradores | MIT | Desenha o Ambiente 3D. |

grandMA2 é marca da MA Lighting. Este programa é independente.
