# Relatório técnico: viabilidade e arquitetura

Versão 1.9.1, dezembro de 2026.

## Conclusão

A integração é viável por dois caminhos independentes: **Telnet** (online) e **plugin Lua com macros XML** (offline). Os dois usam os mesmos comandos, gerados em `src/shared/ma.ts`. O caminho por Telnet foi validado em um onPC 3.9.63.11 (veja abaixo). A importação do plugin e das macros por arquivo ainda não foi.

## Repositórios analisados

Nenhum código foi copiado. Os projetos serviram para confirmar formatos e comandos.

| Projeto | Licença | O que foi confirmado |
|---|---|---|
| chienchuanw/gma2-mcp | Apache 2.0 | Login, erro no formato `Error #NN: MOTIVO`, códigos ANSI nas respostas |
| zokuse/grandma2-hub | MIT | Exportação de macros em XML |
| Camel031/BuildShowfileMagic | MIT | XML de plugin (3.9.61), `getobj.handle`, Pan e Tilt em graus, `Fixture X Attribute "Pan" At Y` |
| mrcoopaloop11/gma2_maker | MIT | XML de macros exportado pela 3.9.60 |
| FlorianANAYA/GrandMA2-help | Não informada | Criação de efeitos linha a linha por comando |
| yoep/gma2-plugins | Não informada | Números do Form Pool e XML de efeito |
| luckydonald/GMA2ColorPicker | Não informada | Uso da API Lua |
| onlydeepsleeping/grandMA2-Plugins-Macros | Não informada | Macro de espelhamento |

Fonte principal: manual oficial 3.9.

### Uso comercial

Conferido em 25/12/2026 no GitHub e nos arquivos de cada projeto.

- **Nenhum dos oito tem cláusula que proíba uso comercial.**
- **MIT e Apache 2.0** permitem uso comercial. Se algum código for copiado no futuro, é preciso manter o aviso de copyright e a licença. A Apache 2.0 também pede indicar as alterações.
- **Sem licença informada** não é permissão: por padrão, todos os direitos são do autor. Copiar código desses quatro projetos exige autorização, em uso comercial ou não.
- Uma comparação automática entre `src` e os oito projetos encontrou só o cabeçalho padrão do XML da MA e duas linhas genéricas de JavaScript.
- **Componentes incluídos:** Electron, React e three.js são MIT. O FFmpeg do Electron é LGPL, em biblioteca separada (`ffmpeg.dll`). Os avisos ficam na pasta de instalação.

## Decisões

1. **Plugin Lua em vez de um XML por tipo de objeto.** O XML de presets, sequences e grupos depende de índices internos do show. O plugin cria os objetos com comandos, confere antes se os números estão livres e depois se cada objeto existe.
2. **Uma fila Telnet com resposta por comando.** Sem resposta, o resultado é "sem confirmação", nunca sucesso. Um comando interrompido por queda de rede não é reenviado.
3. **Efeito nativo só quando é fiel.** Círculo, Oito, Varredura, Diagonal e Onda viram efeitos. Os demais viram sequence com passos no tempo certo.
4. **Tracking por camadas.** O programa envia apenas os atributos que controla. A liberação usa `Off Attribute` nos aparelhos afetados.
5. **Tracking com geometria real.** A mira usa posição, altura, giro, montagem (pendurado, piso ou parede), inclinação da base, limites mecânicos e calibração por pontos medidos.
6. **SQLite embutido no Electron.** Não há módulo nativo para compilar ou instalar.

7. **Ambiente 3D com three.js.** O catálogo (`src/renderer/space/catalog.ts`) foi portado do PalcoLab a partir da versão publicada em 25/12/2026. As peças são geradas por código, então as medidas podem mudar sem arquivos de modelo. O PalcoLab não tem canais DMX: os 12 tipos de luz usam perfis genéricos, que precisam ser conferidos com o manual do aparelho real.
8. **Aparelhos são os mesmos em todas as telas.** Mover uma luz no 3D muda a posição usada na mira. O piso do cálculo de mira é a altura zero, mesmo com um palco elevado no ambiente.

## Módulos

| Pasta | Responsabilidade |
|---|---|
| `src/shared` | Motores sem interface: perfis, geometria, efeitos, trajetórias, camadas, comandos e pacote |
| `src/renderer/space` | Catálogo de peças e motor do Ambiente 3D |
| `src/main` | Janela, banco, Telnet e mesa de treino |
| `src/renderer` | Interface e motor em tempo real |
| `test` | Testes dos motores, da comunicação e da interface |

Trocar o transporte ou o exportador não exige mudar as telas: elas usam apenas o contrato `src/main/api.ts`.

## Critérios de aceitação

| Critério | Situação |
|---|---|
| 1 a 4. Fixture, grupos, presets, efeitos | Pronto e testado no programa |
| 5, 24. Exportar e validar | Pronto. Plugin executado em interpretador Lua com API imitada |
| 6, 7, 13. Importar, executar, efeito nativo | **Falta validar em onPC** |
| 8 a 10, 14. Telnet, seleção, Pan/Tilt, gravar preset | Testado só com a mesa de treino. **Falta validar em onPC** |
| 11, 12. Gravar e reproduzir trajetória | Pronto e testado |
| 15 a 17. Macro, cue, sequence | Geração testada. **Falta validar em onPC** |
| 18 a 21. Controle parcial, tracking, liberação, conflitos | Pronto. Efeito na mesa **falta validar** |
| 22, 23. Reconexão e backup | Pronto e testado |
| 25. Show de laboratório | **Pendente** |

## Validação no onPC 3.9.63.11 (25/12/2026)

Show de laboratório com 10 Giotto Spot 1500, por Telnet. Foram criados 15 objetos pelo motor do programa: 2 grupos, 3 presets, 5 efeitos nativos, 2 efeitos em cues, 1 gravação, 1 cena e 1 sequence gerada pela conversão de shows. As sequences da cena, da gravação e da conversão foram disparadas, e a saída foi lida com `gma.show.getdmx`.

| Ponto | Resultado |
|---|---|
| Login, prompt e `List` de objeto inexistente | Conferem. O erro vem em duas linhas: o comando e depois `Error #N: motivo` |
| `Fixture 1 + 2 Attribute "X" At v` | **Defeito corrigido.** A mesa aceita, mas só altera o primeiro aparelho. A forma certa é `Fixture 1 + 2; Attribute "X" At v` |
| `Store Effect 1.N.1` com o efeito inexistente | **Defeito corrigido.** Responde #14. É preciso `Store Effect 1.N` antes |
| `At Effect` de um efeito inexistente | A mesa não avisa. O programa passou a conferir as dependências antes |
| Formas 8 (Sin) e 9 (Cos) | Conferem com o Form Pool |
| `/trig="time"`, `/trigtime`, `Go Sequence N` em cue | Funcionam |
| `Goto Cue 1` na última cue para repetir | **Defeito corrigido na 1.3.2.** Pula o último passo e às vezes religa a sequence depois do `Off`. A cue 1 disparada por tempo repete certo e parou em 19 de 19 tentativas |
| Saída ao vivo, 10 aparelhos, Pan e Tilt | 21 quadros por segundo, resposta mediana de 5 ms. Seguir alvo por 12 s sem falha, desvio final de 0,19° |
| Liberar programador, alvo e PARAR | Os aparelhos voltam à cena que está rodando |
| `Off Attribute "TILT"` com seleção | Libera só o atributo pedido |
| `gma.cmd` com `;` | Funciona |

Um segundo teste foi feito pela interface do programa: 10 aparelhos, 4 grupos, 9 presets, 8 efeitos, 1 gravação e 2 cenas. Dimmer, cor, íris, frost, zoom, foco e gobo chegaram aos valores pedidos.

Com outra conexão consultando a mesa 11 vezes por segundo, ela deixou de responder a alguns comandos e o programa desligou a saída ao vivo. Evite scripts pesados durante o uso ao vivo.

### Ver a mesa (1.6.0)

O programa lê o DMX calculado com `gma.show.getdmx` e recebe a resposta por `gma.feedback` na própria conexão Telnet. É só leitura.

| Ponto | Resultado |
|---|---|
| Tamanho da resposta | A mesa corta cada linha perto de 500 letras. A leitura vai em blocos de 128 canais |
| Leitura e envio em duas conexões | **Descartado.** Em 25 s, 12 comandos ficaram sem resposta e a conexão caiu |
| Leitura e envio alternados na mesma conexão | 25 s sem falhas, 7 leituras por segundo, 0,3 s entre enviar e ler de volta |
| Testar os dois lados, 10 aparelhos | 10 certos, resposta em 0,3 s |
| Aparelho do projeto fora do patch | **Defeito corrigido.** Um ID inexistente faz a mesa recusar o comando inteiro, inclusive a liberação. O programa lê o patch e não envia para ele |
| Grand Master | O DMX já vem com ele. Trazer da mesa desconta esse valor |

Limites: a mesa informa a saída, os nomes e o patch. O conteúdo de presets e cues não vem por esse caminho; para guardar um visual, use Trazer da mesa e grave um preset. A posição dos aparelhos no 3D da mesa não é lida.

Ainda falta: importar o plugin e as macros por arquivo, conferir a mira com aparelhos reais e testar outras versões.

A conversão de shows tem relatório próprio: [SHOWFILES.md](SHOWFILES.md).

## Fora desta versão

Timecode, MIDI, MSC, Art-Net, OSC, Ableton, REAPER, Myelin Director, tracking por câmera ou sensor, criação de patch e layouts na mesa.

### Fechamento, atualização e montagem (1.6.1)

- Fechar pede confirmação. O projeto, a tela, a seleção e os valores do programador voltam ao abrir. Se o projeto não puder ser salvo, o programa não fecha sem nova confirmação.
- O instalador mostra a versão instalada e a nova. Com o programa aberto, ele pede o encerramento com `--encerrar`, que salva e libera os aparelhos. Versões até a 1.6.0 recebem o fechamento da janela. Encerrar à força só com confirmação.
- Comparar montagem lê `List Fixture N.1` e compara a posição do Stage com a do projeto. Desde a 1.9.3 o giro também é comparado e convertido (veja Mira igual à do Stage).
- Ponto zero envia Pan 0 e Tilt 0.

### Sincronismo com a mesa (1.6.2)

- Em cada atributo aparece quem mexeu por último. Antes, qualquer valor guardado no programador cobria a saída da mesa. Com a Saída ao vivo ligada, vale o que sai da mesa.
- A leitura liga sozinha ao conectar, em modo Teste, e volta depois de uma queda.
- O onPC repete para todas as conexões os comandos e as respostas das outras, e só quem pediu recebe o prompt. O programa usa isso para separar a própria resposta. Isso corrige a conclusão anterior de que uma segunda conexão faz a mesa perder respostas.
- Medido no onPC 3.9.63.11 com uma cena de cor rodando, valores presos no programador e dois programas lendo: 24 de 24 trocas de cor no 3D, atraso mediano de 0,14 s e máximo de 0,31 s, 11 leituras por segundo. Movimento feito na mesa foi testado na mesa virtual nesta versão.
- A cor da roda agora filtra a mistura CMY. Para isso, o perfil precisa ter as cores da roda cadastradas; o do Giotto não tem.

### Patch nos dois sentidos (1.7.0)

- **Da mesa para o programa:** o tipo é lido por LUA (`gma.show.getobj` e `gma.show.property`), sem mudar o show. Funciona no modo Teste.
- **Do programa para a mesa:** os arquivos do tipo e da camada são gravados na pasta da mesa por LUA, importados em `EditSetup/FixtureTypes` e `EditSetup/Layers`, e apagados no fim. Só acrescenta: ID ou endereço ocupado bloqueia o aparelho.
- A mesa recusa a entrada com o erro 22 quando outro usuário está com o Setup aberto.
- Medido no onPC 3.9.63.11: seis aparelhos de três perfis genéricos criados em 14 s, com ID, endereço, posição e DMX conferidos. Um tipo real de 22 canais foi lido, enviado como cópia e relido: 20 de 20 atributos iguais, com faixas e cores.
- **Limites:** imagens de gobo não são copiadas; atributos sem equivalente conhecido não são enviados e aparecem em um aviso; a mesa não conta canais vazios no fim do modo.

### Busca de mesas na rede (1.7.1)

- O programa abre a porta do Telnet nos endereços da rede local e reconhece a grandMA2 pela saudação. Nenhum comando nem login é enviado.
- Procura neste computador e em todas as placas de rede com endereço privado. Em redes com mais de 1024 endereços, só nos 254 mais próximos.
- Só acha mesas com o Telnet ligado e na mesma rede. Medido em duas redes de 254 endereços: cerca de 3,7 s.

### Posição enviada para o Stage (1.7.2)

- `Move3D Fixture N At x y z` e `Rotate3D Fixture N At x y z` mudam aparelhos já cadastrados, com valores absolutos e sem entrar no Setup. Medido no onPC 3.9.63.11. O programa relê `List Fixture N.1` para conferir.
- `List Fixture` sem `.1` mostra posição 0,00 mesmo em aparelhos que estão em outro lugar. Ela não serve para conferir a posição.
- A rotação foi confirmada na 1.9.3.

### Botões e faders da mesa (1.9.3)

- Medido no onPC 3.9.63.11: `Assign Sequence N At Executor p.n`, `Assign Toggle At ExecButton1 p.n` e `Assign Rate At Fader p.n` são aceitos. `List Executor p.n` mostra `Sequence=Seq N(...)`, mas não mostra a função do botão nem a do fader.
- Executor vazio responde `NO OBJECTS FOUND`. Página que não existe responde `#14`, e `Store Page p` a cria.
- Pela ajuda da MA, os botões vão de 101 a 190 e o botão 1 de um fader é o que fica logo abaixo dele.
- Medido com um dimmer a 100% na sequence: `Go Sequence N` deu 255 com o fader do executor em 0 e em 50. `Go Executor p.n` deu 0 e 128. `Off Sequence N` não desligou o que o executor disparou, e `Off Executor p.n` desligou. Por isso, com botão ou fader escolhido, Rodar e Parar usam o executor. Desde a 1.9.4, Off tudo também usa, e um item ausente na mesa (`#14` ou `#72`) não interrompe os outros. Cenas e macros continuam com `Go Sequence`. Desde a 1.9.5, desligar uma cena também usa o executor escolhido nela, se ele ainda tiver a sequence da cena.
- Um `Fixture` inexistente faz a mesa recusar o comando inteiro (`#72`). Desde a 1.9.5, o envio direto gera os objetos sem os aparelhos que não estão no patch e avisa quais ficaram de fora. Quando eles passam a existir, o objeto é oferecido para atualização. O pacote da tela Exportar continua completo.
- O executor só é trocado depois de confirmação. Se estiver ocupado, o programa usa `Delete Executor p.n /nc` antes de ligar o novo. A sequence antiga continua no pool.
- Efeito nativo tem dois números: o do pool Effects (`fxId`) e o da sequence que o chama (`maId`). Sem `fxId`, os dois são iguais, como antes.

### Histórico de versões (1.9.8)

- `src/renderer/versions.ts` guarda o que mudou em cada versão. A primeira da lista precisa ser a do `package.json`, e um teste confere isso. Ela aparece na tela inicial e no aviso de atualização; a tela Versões mostra todas.
- `Pick` aceita `gone`, o texto para um item que não existe mais. Sem ele, o navegador mostra a primeira opção como se estivesse escolhida.

### Macros diretas e exclusão (1.9.7)

- Medido no onPC 3.9.63.11: `Store Macro 1.N`, `Store Macro 1.N.1 Thru 1.N.k`, `Assign Macro 1.N.i /cmd="..."`, `Assign Macro 1.N.i /wait=1.5` e `Label Macro 1.N "..."` são aceitos. `List Macro 1.N` mostra o objeto como `Macro N`.
- O texto de `/cmd` é cortado na primeira aspa interna, com ou sem barra invertida. O programa tira as aspas de `Attribute "X"` e recusa os outros casos, que continuam possíveis pela tela Exportar.
- `Delete Macro 1.N /nc` com o número vazio responde `NO OBJECTS FOUND FOR DELETE`, sem erro.
- Uma macro que já está na mesa é apagada e refeita ao atualizar.
- Excluir da mesa é opcional e só alcança o que foi enviado por este projeto ou tem o mesmo nome. Um executor só é apagado se ainda tiver a sequence do item.

### Aprender aparelho (1.9.3)

- Os faders usam o teste de DMX da mesa, `Dmx u.c At v`, que tem prioridade sobre programmer e executores. `Off Dmx u.a Thru u.b` solta.
- A mesa recebe porcentagem e corta as casas: medido 0,4% = 1, 1% = 2, 100% = 255. O programa envia `(v + 0,3) / 2,55` para o valor chegar exato.
- Os canais são soltos ao sair da tela, desligar o envio, sair do modo Real, tocar em PARAR ou fechar o programa.
- Nomes de atributos conferidos na biblioteca do onPC 3.9.63: âmbar é `COLORRGB4`, UV é `COLORRGB15` e lima é `COLORRGB19`. Funções sem nome na mesa vão como `DUMMY`, `DUMMY2` e assim por diante.

### Mira igual à do Stage (1.9.3)

- Medido no MA 3D e onPC 3.9.63.11, com Tilt 39°. Rotação 0: o aparelho fica pendurado, Pan 0 aponta para o fundo do palco e Pan 90 para a esquerda de quem vê da plateia. Rotação Z positiva gira no mesmo sentido do Giro do programa. Rotação X 180 vira para cima, e o Pan 90 continua indo para a esquerda. Com X e Z juntos, Z é aplicado depois de X. X −90 leva o ponto zero para a plateia.
- Conversão: pendurado = (inclinação, 0, giro + 180); no piso = (180 + inclinação, 0, giro); na parede = (−90 + inclinação, 0, giro). Rotação em Y não tem equivalente no programa.
- Antes, o programa ignorava os 180° e a mira caía do lado oposto no Stage. No piso e na parede, o Pan também saía espelhado. Calibrações antigas desses aparelhos são refeitas com os pontos medidos.
- Ler o patch traz o giro do Stage. Enviar o patch termina com `Rotate3D` em cada aparelho criado.
- Ao mirar ou seguir um alvo, o programa lê `List Fixture N.1` dos aparelhos usados, no máximo uma vez por minuto, e avisa se a montagem for diferente. Aparelhos calibrados ficam fora do aviso.
- **Não medido:** rotação em Y e as inversões de Pan e Tilt do patch da mesa.

### Rodar e gravar na mesa (1.8.0)

- `Go Sequence N` de uma sequence que não existe responde #72. O programa passou a criar o objeto e as dependências antes de disparar.
- Um efeito nativo ganha uma sequence de uma cue com o mesmo número, para rodar e parar sozinho.
- Um objeto com outro nome no mesmo número não é alterado. Um objeto deste projeto que mudou é apagado e recriado, com confirmação.
- A saída ao vivo para durante a gravação, porque os valores dela entrariam nas cues. Antes do disparo, o programador libera os atributos que o efeito usa.
- São 35 efeitos. Os 21 novos vão para a mesa em cues, com 2 a 32 passos por ciclo ou conforme o número de aparelhos. O Aleatório passou de 256 para 64 passos.
- Medido no onPC 3.9.63.11 com 14 aparelhos, pela interface do programa: sete efeitos e um movimento criados, sete rodados. Os 14 aparelhos mudaram no DMX em todos e pararam no `Off`. Criar levou de 3 a 6 s, e 28 s no Aleatório. A leitura da saída espera durante a criação; antes disso, levava mais que o dobro.

### Gravador (1.9.0)

- Um movimento guarda os aparelhos pelo identificador. Excluir um aparelho e ler o patch de novo cria outro identificador, e o movimento ficava sem aparelhos: nada era enviado e o aviso não dizia o motivo. Agora a exclusão limpa o movimento, a tela avisa e **Usar seleção** troca os aparelhos.
- A edição fica em funções puras em `src/shared/motion.ts` (`cut`, `trimIdle`, `nudge`, `reshape`, `insertPoint`, `closePath`). O desfazer guarda até 60 estados por movimento, enquanto a tela está aberta.
- Movimentos novos miram no piso (`targetHeight` 0). Com 1,6 m, a luz no piso passava em mediana a 1,36 m da linha em uma gravação real de 22 s com 14 aparelhos; em 0, fica a menos de 0,01 m. Medido nas cues geradas, com interpolação linear.
- Sem a Saída ao vivo, a reprodução do Gravador tem prioridade na tela sobre o que a mesa está rodando.
- **Loop** repete só a visualização. **Repetir** vale também para a mesa.
- A mesa virtual aceita e guarda os comandos, mas não simula a saída DMX de cues.
- Medido na saída DMX do onPC 3.9.63.11: círculo com 14 aparelhos, erro mediano de 0,01 m, 90% abaixo de 0,02 m, máximo de 0,92 m quando o alvo passa embaixo do aparelho. Gravação de 22 s com 4 aparelhos (110 cues): mediana de 0,01 m, máximo de 0,46 m, criada em 38 s. Parar agiu em 0,14 s.
- Um efeito relativo de outra sequence se somava ao movimento (até 2,57 m de erro). A primeira cue agora leva `Stomp`, que segura os efeitos só nos atributos usados: um efeito de dimmer continuou rodando. A mesa desliga a outra sequence quando ela fica toda coberta, e ela não volta sozinha.
- Em repetição, um desenho fechado não grava a última cue, igual à primeira. Antes parava um passo a cada volta.

### Chegada de aparelhos (1.9.1)

- `src/shared/deskmap.ts` decide se o aparelho do projeto é o mesmo da mesa: ID, número de canais do tipo e endereço ou modelo. Antes bastava o ID, e um projeto novo copiava a saída de outro aparelho com o mesmo número.
- Mesa sem aparelhos (`NO OBJECTS FOUND`) é diferente de mesa que não informou o patch. No segundo caso, canais todos em zero são ignorados: zero significaria Pan e Tilt no limite.
- O patch da mesa é lido ao conectar e conferido de novo enquanto faltar algum aparelho: a cada 3 s, e a cada 10 s depois de um minuto. Antes, um aparelho criado depois só respondia ao religar a saída.
- `ClearSelection` sem nada selecionado dá #72 no onPC. Isso interrompia a liberação e o PARAR, e os valores ficavam no programmer.
- Efeitos da mesa sobre a Saída ao vivo, medido no onPC 3.9.63.11: com um efeito relativo rodando, `Attribute "TILT" At 0` não para o aparelho, porque o efeito se soma. `Fixture N; Stomp` depois do valor segura o efeito nos atributos que estão no programmer. `Off Attribute` e `ClearAll` soltam, e a mesa volta ao que rodava. A Saída ao vivo envia `Stomp` na primeira vez que comanda cada atributo.
- **Assumir controle** liga a Saída ao vivo e leva Pan e Tilt a zero. Teste no onPC com 14 aparelhos importados e um efeito rodando: parados no centro em 0,35 s, e movimento de volta ao soltar.
- Trocar de projeto, apagar um aparelho ou mudar o ID dele solta na mesa o que estava preso. Antes, os valores ficavam no programmer sem dono.
