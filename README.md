# Light Programmer

Programação visual de iluminação para grandMA2, em Windows 10 e 11 (64 bits).

## Instalar

Baixe `Light-Programmer-Instalador-1.6.0.exe` em [Releases](https://github.com/waniltonm/light-programmer/releases/latest), execute e siga as telas. Não é preciso instalar mais nada. Como o instalador não tem assinatura digital, o Windows pode mostrar "O Windows protegeu o computador": escolha **Mais informações > Executar assim mesmo**.

O envio por Telnet foi testado em um onPC 3.9.63.11: grupos, presets, efeitos, gravações e cenas foram criados, disparados e conferidos na saída DMX. A saída ao vivo e o seguir alvo também. Com **Ver a mesa**, o palco mostra em tempo real o que sai dela, em 2D ou 3D. A tela **Controle** reúne posição, cor, presets, cenas e alvo, com painéis na lateral ou embaixo, ou no layout **Mesa**, com encoders, faders e teclas. A importação de arquivos ainda não foi testada. Use primeiro um show de laboratório.

## Ambiente 3D

Monta uma versão virtual do local: 103 peças (box truss Q15 a Q50, palcos, LED, som, banda, móveis, paredes, pessoas) e 12 tipos de luz. Em **Montar por medidas**, você digita as dimensões do palco, das paredes e do box truss e o programa cria tudo. Os aparelhos podem ficar pendurados, no piso ou na parede, com a base inclinada em qualquer ângulo. Dá para desenhar blocos e paredes no chão, puxar faces para mudar o tamanho, medir, e pendurar luzes nas treliças. O catálogo de peças veio do PalcoLab, projeto do mesmo autor.

## Arquivos da grandMA2

O programa cria pacotes para importar na grandMA2 e, em **Converter show**, abre `.show.gz`, exports `.xml` e pacotes `.zip`. Ele identifica a versão, lista o conteúdo, compara com a versão de destino e gera arquivos convertidos com relatório. O original nunca é alterado.

Nenhuma conversão para versão mais antiga é garantida, e a MA não dá suporte a isso. Nenhum arquivo convertido foi importado ainda em um onPC real. Formatos, matriz de compatibilidade, limites e estudo dos projetos: [docs/SHOWFILES.md](docs/SHOWFILES.md).

## Desenvolver

| Comando | O que faz |
|---|---|
| `npm install` | Instala as ferramentas. Se faltar o Electron, rode `node node_modules/electron/install.js` |
| `npm start` | Compila e abre o programa |
| `npm test` | Testa motores, comunicação, banco e conversão de shows |
| `npm run test:ui` | Testa as telas, o Ambiente 3D e a conversão de shows no programa real |
| `npm run installer` | Gera o instalador em `release` |

Gere o instalador com o projeto em uma pasta de caminho curto, como `C:\lp`. O compilador NSIS não aceita caminhos com mais de 260 caracteres.

Arquitetura, decisões e pendências: [docs/RELATORIO_TECNICO.md](docs/RELATORIO_TECNICO.md).

## Créditos e agradecimentos

Obrigado a quem compartilha conhecimento sobre a grandMA2. Estes projetos foram consultados para entender comandos e formatos. O leitor de patch dos shows foi adaptado de lighting-network-tools (MIT). Dos demais, nenhum código foi copiado, e nenhum tem vínculo com este programa.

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
| [gma2-version-convertor](https://github.com/chienchuanw/gma2-version-convertor) | chienchuanw | MIT | Publicou testes em cinco versões do onPC. São a base da matriz de compatibilidade. |
| [gma2-macros](https://github.com/chienchuanw/gma2-macros) | chienchuanw | MIT | Mostrou a ordem de exportação e importação de um show por XML. |
| [grandMA2-show-downgrade](https://github.com/Niasus17/grandMA2-show-downgrade) | Niasus17 | MIT | Testou a troca de versão do show completo na linha 3.9. |
| [lighting-network-tools](https://github.com/technickirl/lighting-network-tools) | Nick Malbon e Alex Mead | MIT | O leitor de patch dos shows foi adaptado deste projeto. |
| [GrandMA_for_Arch_Linux](https://github.com/zxcPlaton/GrandMA_for_Arch_Linux) | zxcPlaton | MIT | Ajudou a dar nome às seções do show binário. |
| [GrandMA2 Python lib](https://github.com/szymonplotkowski/GrandMA2---Python-lib) | szymonplotkowski | GPL-3.0 | Consultado sobre o formato dos exports. Nada foi copiado. |
| [only-cue-app](https://github.com/take-two-studio/only-cue-app) | take-two-studio | Apache 2.0 | Ajudou a confirmar nomes e tempos das cues em XML. |
| [hello-world](https://github.com/bozi6/hello-world) | bozi6 | MIT | Trouxe exports reais de patch, usados nos testes locais. |
| [GMA Toolbox](https://www.gmatoolbox.app/) | Matthias Schöffmann | Programa comercial | Referência de organização. Só o site foi consultado. |

Componentes incluídos no programa:

| Projeto | Autoria | Licença | Contribuição |
|---|---|---|---|
| [Electron](https://github.com/electron/electron) | OpenJS Foundation e colaboradores | MIT | Base do programa. Inclui Chromium, Node.js, SQLite e FFmpeg, com licenças próprias. |
| [React](https://github.com/facebook/react) | Meta Platforms e colaboradores | MIT | Constrói as telas. |
| [three.js](https://github.com/mrdoob/three.js) | mrdoob e colaboradores | MIT | Desenha o Ambiente 3D. |

grandMA2 é marca da MA Lighting. Este programa é independente.
