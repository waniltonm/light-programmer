# Conversão de shows da grandMA2

Estudo, formatos, matriz e limites do módulo **Converter show** (versão 1.6.1, dezembro de 2026).

## Resumo

- A MA não oferece conversão para versão mais antiga. Tudo aqui se apoia em testes publicados por terceiros, nas notas de versão e em arquivos reais.
- **Nenhum arquivo convertido por este programa foi aberto em um onPC ou mesa.** Os comandos da reconstrução de uma sequence de teste foram enviados por Telnet a um onPC 3.9.63.11, e o DMX conferiu. O teste do botão Copiar e abrir usou um executável falso.
- A confiança começa em baixa ou média. Só vira alta quando uma pessoa marca que abriu e conferiu os seis itens da lista.

## Projetos estudados

| Projeto | Licença | O que foi aproveitado |
|---|---|---|
| gma2-version-convertor | MIT | Trava de versão do XML, versões testadas, elementos ignorados pela 3.3.4 e falha com perfis de usuário |
| gma2-macros | MIT | Pools exportáveis e ordem de importação |
| grandMA2-show-downgrade | MIT | Prova de que a troca de versão do `.show.gz` funciona entre builds a partir da 3.9.60 |
| lighting-network-tools | MIT | Leitor de patch do show binário, adaptado, com a licença incluída |
| GrandMA_for_Arch_Linux | MIT | Nomes das classes do show binário |
| BuildShowfileMagic | MIT | Confirmação do formato de plugins |
| GrandMA2 Python lib | GPL-3.0 | Só leitura. Nada copiado, por causa da licença |
| gma2-plugins (yoep) | Sem licença | Só leitura. Nada copiado |
| GMA Toolbox | Comercial | Só o site. Lê exports de patch, sequence e timecode, e não menciona `.show.gz` |

## Formatos

**XML.** UTF-8. A mesa decide pela versão em `major_vers`, `minor_vers` e `stream_vers`, e ignora o endereço do schema. Quando os dois discordam, o arquivo foi editado, e o programa avisa. O leitor é próprio e recusa DOCTYPE, ENTITY, UTF-16, XML malformado, profundidade acima de 64 e arquivos acima de 300 MB.

**`.show.gz`.** Gzip com o texto `MA DATA`, quatro bytes de versão e uma lista de seções com posição final absoluta. O formato não é documentado pela MA. O leitor foi conferido em quatro shows reais, das versões 3.9.60.18, 3.9.60.38, 3.9.60.50 e 3.9.61.5: as seções fecharam exatamente no fim do arquivo. Uma contagem que não encaixa aparece como "Não lido", nunca como zero.

**Versão declarada e real.** O show guarda um histórico de gravações, que o programa mostra. Um XML só traz a versão declarada. Quando ela falta, a pessoa precisa confirmar a origem. Vale sempre a versão mais nova encontrada.

## Estratégias

| Estratégia | Quando é liberada | O que faz |
|---|---|---|
| Trocar a versão | Nenhuma incompatibilidade conhecida. No show completo, só entre builds a partir da 3.9.60 | Muda os números do cabeçalho. O resto fica idêntico, e isso é conferido depois de gravar |
| Converter objetos | Só com XML | Troca a versão, retira trechos que a versão não conhece e gera a macro de importação na ordem certa |
| Reconstruir | XML, ou show completo com destino antigo | Recria grupos, macros e sequences por um plugin que não sobrescreve. O resto vai como XML para conferência. De um show completo, gera a macro que exporta tudo em XML e a lista de patch |

## Segurança

O original é aberto só para leitura, e o SHA-256 é conferido antes e depois. Cada conversão fica em uma pasta nova, com `Relatorio.html`, `relatorio.json` e `registro.txt`. Descartar usa a Lixeira. Nada do show é executado: macros com comandos de risco e plugins são apontados. No teste do onPC, a cópia recebe nome próprio e nada é substituído. Um plugin do próprio show pode rodar quando o onPC o abre, e o programa avisa antes.

## Limites

- Efeitos, presets, layouts, timecodes e páginas não são reconstruídos. Vão como XML convertido.
- Na reconstrução, vínculos com presets, tempos individuais e partes de cue se perdem, e o relatório lista cada caso. Os valores são recriados como estão no XML: confira se a mesa lê em percentual ou natural.
- Do show binário não saem os valores das cues nem o código dos plugins. A contagem de timecodes só é informada quando a seção está vazia ou é reconhecida.
- Não havia shows reais com presets, timecodes ou versão anterior à 3.9.60 para conferir o leitor.
- Arquivos `.xmlp` são protegidos e não são lidos.
- O caminho de instalação do onPC é procurado em Arquivos de Programas. Se não aparecer, use Localizar onPC.

## Como validar

1. Converta e abra a pasta da conversão.
2. No onPC da versão de destino, sem rede de show, abra o arquivo ou importe os XMLs em um show vazio.
3. Compare as contagens com o relatório. Um show vazio na tela quer dizer que a mesa não achou ou recusou o arquivo.
4. Marque o resultado no programa. Ele entra no relatório.

## Matriz de compatibilidade

A mesma lista aparece no programa. O que não está nela é tratado como desconhecido.

| Situação | Resultado | Prova | Fonte |
|---|---|---|---|
| Destino igual ou mais novo que a origem | Compatível: a versão nova abre o que a antiga gravou. | As notas da 3.3 à 3.9 dizem que XML só é importado da mesma versão ou de uma mais antiga. | [documentado pela MA](https://help.malighting.com/grandMA2/en/help/release_notes/key_releasenotes.html) |
| XML de versão mais nova que a mesa | A mesa recusa pelo número de versão, mesmo com conteúdo aceito. | Testado em onPC 3.3.4.1, 3.7.0.5, 3.9.0.3 e 3.9.60.50. | [testado por terceiros](https://github.com/chienchuanw/gma2-version-convertor/blob/main/docs/grandma2-versions.md) |
| Macros para 3.3.4, 3.7.0, 3.9.0 e 3.9.60 | Compatível com ressalvas: importam, mas comandos novos não funcionam na versão antiga. | 29 macros da 3.9.63 importadas nas quatro versões. | [testado por terceiros](https://github.com/chienchuanw/gma2-version-convertor/blob/main/docs/grandma2-versions.md) |
| Outros objetos para a 3.3.4 (Tipo de aparelho, Camada de patch, Sequence, Grupo, Efeito, Imagem, Layout, Preset, Página, Timecode, Usuário) | Compatível com ressalvas: importam, e a mesa ignora o que não conhece. | Um show 3.9.63 em 13 XMLs entrou na 3.3.4 com as contagens iguais. | [testado por terceiros](https://github.com/chienchuanw/gma2-version-convertor/blob/main/docs/grandma2-versions.md) |
| Sequences com CuePartPresetTiming para a 3.3.4 ou anterior | Necessita conversão: tempos por tipo de preset não existem lá. | A 3.3.4 avisa e ignora o elemento. | [testado por terceiros](https://github.com/chienchuanw/gma2-version-convertor/blob/main/docs/grandma2-versions.md) |
| Tipos de aparelho com EncryptedInfo_ para a 3.3.4 ou anterior | Necessita conversão: o elemento é ignorado. | A 3.3.4 avisa e ignora o elemento. | [testado por terceiros](https://github.com/chienchuanw/gma2-version-convertor/blob/main/docs/grandma2-versions.md) |
| Tipos de aparelho com mídia em slots para versão anterior à 3.8 | Necessita conversão: o vínculo de mídia é perdido. | As notas da 3.8 trazem mídia no XML como novidade. A 3.3.4 avisa e ignora o campo. | [documentado pela MA](https://help.malighting.com/grandMA2/en/help/release_notes/key_rn_v3_8.html) |
| Perfis de usuário para versão anterior | Necessita reconstrução: o onPC 3.3.4.1 fechou com erro ao importar. | Falha registrada com um perfil da 3.9.63. | [testado por terceiros](https://github.com/chienchuanw/gma2-version-convertor/blob/main/docs/grandma2-versions.md) |
| Show recriado por XML | Com ressalvas: layouts ligados a views e valores padrão feitos com presets se perdem. | Limitações descritas pelo autor da macro de downgrade. | [testado por terceiros](https://github.com/chienchuanw/gma2-macros/tree/main/macros/showfile-downgrade) |
| Show .show.gz da 3.9.61 ou 3.9.63 para a 3.9.60 | Compatível com ressalvas: a estrutura é a mesma e só a versão muda. | Testado de 3.9.61.5 e 3.9.63.11 para 3.9.60.45: abriu com grupos, efeitos, sequences, patch e layouts. | [testado por terceiros](https://github.com/Niasus17/grandMA2-show-downgrade) |
| Show .show.gz para versão anterior à 3.9.60 | Necessita reconstrução por XML: não há prova de que a estrutura binária seja igual. | Nenhum teste publicado encontrado. | [observado em exports](https://github.com/Niasus17/grandMA2-show-downgrade) |
| Qualquer outra combinação | Desconhecida: nada é prometido. | Sem teste, nota de versão ou export que comprove. | Sem fonte |
| Qualquer conversão para versão mais antiga | Não tem suporte da MA. Depois de salvo na versão nova, um show não volta para a antiga. | Manual, página Backup Menu. | [documentado pela MA](https://help.malighting.com/grandMA2/en/help/key_backup_menu.html) |
| Plugins para versão anterior à 3.1 | Não disponível: o pool de plugins surgiu na 3.1. | Notas da 3.1: pool de plugins e Lua 5.3. | [documentado pela MA](https://help.malighting.com/grandMA2/en/help/release_notes/key_rn_v3.1.html) |
| Imagens e câmeras para versão anterior à 2.9 | Não disponível: os pools surgiram na 2.9. | Notas da 2.9. | [documentado pela MA](https://help.malighting.com/grandMA2/en/help/release_notes/key_rn_v2_9.html) |
| Páginas de executores para versão anterior à 3.0 | Necessita reconstrução: o endereço dos executores mudou na 3.0. | Notas da 3.0 pedem conferência manual mesmo na conversão para a frente. | [documentado pela MA](https://help.malighting.com/grandMA2/en/help/release_notes/key_rn_v3_0.html) |
| Efeitos que cruzam a versão 2.5.70 | Para trás, necessita reconstrução. Para a frente, compatível com ressalvas. | A 2.5.70 trocou a velocidade geral por uma velocidade em cada linha. | [documentado pela MA](https://help.malighting.com/grandMA2/en/help/release_notes/key_rn_v2_5.html) |
| Plugins de antes da 3.7 em versão mais nova | Compatível com ressalvas: gma.get_type() virou gma.gethardwaretype(). | Notas da 3.7. | [documentado pela MA](https://help.malighting.com/grandMA2/en/help/release_notes/key_rn_v3_7.html) |
