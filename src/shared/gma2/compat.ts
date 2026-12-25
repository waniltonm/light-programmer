import type { FileInfo, Item } from './analyze.ts';
import { cmp, cmp4, fmt, parseVer, type Ver } from './versions.ts';
/** Matriz de compatibilidade. Cada regra cita a prova. Sem prova, o resultado é "desconhecida". */
export type Status = 'compatível' | 'com ressalvas' | 'necessita conversão' | 'necessita reconstrução' | 'não disponível' | 'desconhecida';
export const STATUS: { id: Status; label: string; color: string; order: number }[] = [
  { id: 'não disponível', label: 'Recurso não disponível na versão-alvo', color: '#ef5350', order: 5 }, { id: 'necessita reconstrução', label: 'Necessita reconstrução', color: '#ff8a50', order: 4 }, { id: 'necessita conversão', label: 'Necessita conversão', color: '#ffb020', order: 3 }, { id: 'desconhecida', label: 'Compatibilidade desconhecida', color: '#9aa7af', order: 2 }, { id: 'com ressalvas', label: 'Compatível com ressalvas', color: '#d9c84a', order: 1 }, { id: 'compatível', label: 'Compatível', color: '#4cc27a', order: 0 },
];
export interface Rule { id: string; when: string; result: string; proof: string; source: string; level: 'testado por terceiros' | 'documentado pela MA' | 'observado em exports' }
const RN = 'https://help.malighting.com/grandMA2/en/help/release_notes/', HELP = 'https://help.malighting.com/grandMA2/en/help/', CONV = 'https://github.com/chienchuanw/gma2-version-convertor/blob/main/docs/grandma2-versions.md', DOWN = 'https://github.com/Niasus17/grandMA2-show-downgrade', MACRO = 'https://github.com/chienchuanw/gma2-macros/tree/main/macros/showfile-downgrade';
/** Versões de destino em que a importação de objetos convertidos foi testada em um onPC real. */
export const TESTED_TARGETS = ['3.3.4', '3.7.0', '3.9.0', '3.9.60'];
/** Tipos importados com sucesso da 3.9.63 para a 3.3.4, com contagens conferidas. */
const IMPORTED = ['Macro', 'Tipo de aparelho', 'Camada de patch', 'Sequence', 'Grupo', 'Efeito', 'Imagem', 'Layout', 'Preset', 'Página', 'Timecode', 'Usuário'];
export const RULES: Rule[] = [
  { id: 'xml-novo', when: 'Destino igual ou mais novo que a origem', result: 'Compatível: a versão nova abre o que a antiga gravou.', proof: 'As notas da 3.3 à 3.9 dizem que XML só é importado da mesma versão ou de uma mais antiga.', source: `${RN}key_releasenotes.html`, level: 'documentado pela MA' },
  { id: 'xml-trava', when: 'XML de versão mais nova que a mesa', result: 'A mesa recusa pelo número de versão, mesmo com conteúdo aceito.', proof: 'Testado em onPC 3.3.4.1, 3.7.0.5, 3.9.0.3 e 3.9.60.50.', source: CONV, level: 'testado por terceiros' },
  { id: 'macro', when: 'Macros para 3.3.4, 3.7.0, 3.9.0 e 3.9.60', result: 'Compatível com ressalvas: importam, mas comandos novos não funcionam na versão antiga.', proof: '29 macros da 3.9.63 importadas nas quatro versões.', source: CONV, level: 'testado por terceiros' },
  { id: 'xml-334', when: `Outros objetos para a 3.3.4 (${IMPORTED.slice(1).join(', ')})`, result: 'Compatível com ressalvas: importam, e a mesa ignora o que não conhece.', proof: 'Um show 3.9.63 em 13 XMLs entrou na 3.3.4 com as contagens iguais.', source: CONV, level: 'testado por terceiros' },
  { id: 'cuetiming', when: 'Sequences com CuePartPresetTiming para a 3.3.4 ou anterior', result: 'Necessita conversão: tempos por tipo de preset não existem lá.', proof: 'A 3.3.4 avisa e ignora o elemento.', source: CONV, level: 'testado por terceiros' },
  { id: 'encrypted', when: 'Tipos de aparelho com EncryptedInfo_ para a 3.3.4 ou anterior', result: 'Necessita conversão: o elemento é ignorado.', proof: 'A 3.3.4 avisa e ignora o elemento.', source: CONV, level: 'testado por terceiros' },
  { id: 'slotmedia', when: 'Tipos de aparelho com mídia em slots para versão anterior à 3.8', result: 'Necessita conversão: o vínculo de mídia é perdido.', proof: 'As notas da 3.8 trazem mídia no XML como novidade. A 3.3.4 avisa e ignora o campo.', source: `${RN}key_rn_v3_8.html`, level: 'documentado pela MA' },
  { id: 'perfil', when: 'Perfis de usuário para versão anterior', result: 'Necessita reconstrução: o onPC 3.3.4.1 fechou com erro ao importar.', proof: 'Falha registrada com um perfil da 3.9.63.', source: CONV, level: 'testado por terceiros' },
  { id: 'views', when: 'Show recriado por XML', result: 'Com ressalvas: layouts ligados a views e valores padrão feitos com presets se perdem.', proof: 'Limitações descritas pelo autor da macro de downgrade.', source: MACRO, level: 'testado por terceiros' },
  { id: 'show-39', when: 'Show .show.gz da 3.9.61 ou 3.9.63 para a 3.9.60', result: 'Compatível com ressalvas: a estrutura é a mesma e só a versão muda.', proof: 'Testado de 3.9.61.5 e 3.9.63.11 para 3.9.60.45: abriu com grupos, efeitos, sequences, patch e layouts.', source: DOWN, level: 'testado por terceiros' },
  { id: 'show-antigo', when: 'Show .show.gz para versão anterior à 3.9.60', result: 'Necessita reconstrução por XML: não há prova de que a estrutura binária seja igual.', proof: 'Nenhum teste publicado encontrado.', source: DOWN, level: 'observado em exports' },
  { id: 'resto', when: 'Qualquer outra combinação', result: 'Desconhecida: nada é prometido.', proof: 'Sem teste, nota de versão ou export que comprove.', source: '', level: 'observado em exports' },
  { id: 'oficial', when: 'Qualquer conversão para versão mais antiga', result: 'Não tem suporte da MA. Depois de salvo na versão nova, um show não volta para a antiga.', proof: 'Manual, página Backup Menu.', source: `${HELP}key_backup_menu.html`, level: 'documentado pela MA' },
  { id: 'plugin-31', when: 'Plugins para versão anterior à 3.1', result: 'Não disponível: o pool de plugins surgiu na 3.1.', proof: 'Notas da 3.1: pool de plugins e Lua 5.3.', source: `${RN}key_rn_v3.1.html`, level: 'documentado pela MA' },
  { id: 'imagem-29', when: 'Imagens e câmeras para versão anterior à 2.9', result: 'Não disponível: os pools surgiram na 2.9.', proof: 'Notas da 2.9.', source: `${RN}key_rn_v2_9.html`, level: 'documentado pela MA' },
  { id: 'exec-30', when: 'Páginas de executores para versão anterior à 3.0', result: 'Necessita reconstrução: o endereço dos executores mudou na 3.0.', proof: 'Notas da 3.0 pedem conferência manual mesmo na conversão para a frente.', source: `${RN}key_rn_v3_0.html`, level: 'documentado pela MA' },
  { id: 'efeito-25', when: 'Efeitos que cruzam a versão 2.5.70', result: 'Para trás, necessita reconstrução. Para a frente, compatível com ressalvas.', proof: 'A 2.5.70 trocou a velocidade geral por uma velocidade em cada linha.', source: `${RN}key_rn_v2_5.html`, level: 'documentado pela MA' },
  { id: 'lua-37', when: 'Plugins de antes da 3.7 em versão mais nova', result: 'Compatível com ressalvas: gma.get_type() virou gma.gethardwaretype().', proof: 'Notas da 3.7.', source: `${RN}key_rn_v3_7.html`, level: 'documentado pela MA' },
];
export interface Verdict { item: Item; status: Status; why: string; rule: string }
const V = (s: string) => parseVer(s)!;
export const sourceOf = (f: FileInfo, confirmed?: Ver | null): Ver | null => { const c = [confirmed ?? null, f.lastSaved, f.declared, f.schema].filter(Boolean) as Ver[]; return c.sort((a, b) => cmp4(b, a))[0] ?? null; };

export function judge(f: FileInfo, target: Ver, confirmed?: Ver | null): Verdict[] {
  const src = sourceOf(f, confirmed), out = (item: Item, status: Status, why: string, rule: string): Verdict => ({ item, status, why, rule });
  if (!src) return f.items.map(i => out(i, 'desconhecida', 'A versão de origem não foi identificada. Confirme-a para continuar.', 'resto'));
  if ((f.kind === 'show' ? cmp4 : cmp)(target, src) >= 0) return f.items.map(i => i.type === 'Efeito' && cmp(src, V('2.5.70')) < 0 && cmp(target, V('2.5.70')) >= 0 ? out(i, 'com ressalvas', 'A velocidade dos efeitos mudou na 2.5.70. Confira cada efeito.', 'efeito-25') : (i.type === 'Plugin' || i.tag === 'Plugins') && cmp(src, V('3.7.0')) < 0 && cmp(target, V('3.7.0')) >= 0 ? out(i, 'com ressalvas', 'A API Lua mudou na 3.7. Confira o plugin.', 'lua-37') : out(i, 'compatível', `O destino ${fmt(target)} é igual ou mais novo que a origem ${fmt(src)}.`, 'xml-novo'));
  if (f.kind === 'show') { const ok = src.major === 3 && src.minor === 9 && src.stream >= 60 && src.stream <= 63 && target.major === 3 && target.minor === 9 && target.stream >= 60, seen = cmp4(target, V('3.9.60.45')) >= 0; return f.items.map(i => (ok && !seen ? out(i, 'desconhecida', 'A troca foi testada até a 3.9.60.45. Para builds anteriores não há prova.', 'resto') : ok ? out(i, 'com ressalvas', 'A estrutura do show é a mesma nestas versões. Recursos criados só na versão nova não foram testados.', 'show-39') : out(i, 'necessita reconstrução', 'O show binário não pode ser levado com segurança para esta versão. Use os exports em XML.', 'show-antigo'))); }
  const old = cmp(target, V('3.3.4')) <= 0, tested = TESTED_TARGETS.includes(fmt({ ...target, build: undefined })), is334 = cmp(target, V('3.3.4')) === 0, has = (s: string) => f.features.some(x => x.includes(`/${s}`) && (!s.includes('media') || x.endsWith(`/${s}`)));
  return f.items.map(i => {
    if (i.type === 'Plugin' && cmp(target, V('3.1.0')) < 0) return out(i, 'não disponível', 'O pool de plugins surgiu na 3.1.', 'plugin-31');
    if ((i.type === 'Imagem' || i.type === 'Câmera') && cmp(target, V('2.9.0')) < 0) return out(i, 'não disponível', 'Este pool surgiu na 2.9.', 'imagem-29');
    if (i.type === 'Página' && cmp(target, V('3.0.0')) < 0) return out(i, 'necessita reconstrução', 'O endereço dos executores mudou na 3.0. Monte as páginas na mesa.', 'exec-30');
    if (i.type === 'Efeito' && cmp(target, V('2.5.70')) < 0) return out(i, 'necessita reconstrução', 'A velocidade dos efeitos mudou na 2.5.70. Recrie o efeito.', 'efeito-25');
    if (i.type === 'Perfil de usuário') return out(i, 'necessita reconstrução', 'Um perfil da 3.9.63 fez o onPC 3.3.4.1 fechar ao importar. Recrie o perfil na mesa de destino.', 'perfil');
    if (old && i.type === 'Sequence' && has('CuePartPresetTiming')) return out(i, 'necessita conversão', 'Usa tempos por tipo de preset (CuePartPresetTiming), que a 3.3.4 não conhece.', 'cuetiming');
    if (old && i.type === 'Tipo de aparelho' && has('EncryptedInfo_')) return out(i, 'necessita conversão', 'Tem EncryptedInfo_, que a 3.3.4 não conhece.', 'encrypted');
    if (cmp(target, V('3.8.0')) < 0 && i.type === 'Tipo de aparelho' && (has('Slot@media') || has('Slot/media'))) return out(i, 'necessita conversão', 'Tem mídia ligada a slots, recurso da 3.8.', 'slotmedia');
    if (i.type === 'Macro' && tested) return out(i, 'com ressalvas', 'Macros foram importadas nesta versão. Confira se todos os comandos existem nela.', 'macro');
    if (is334 && IMPORTED.includes(i.type)) return out(i, 'com ressalvas', 'Este tipo de objeto entrou na 3.3.4 em um teste publicado. O que a versão não conhece é ignorado.', 'xml-334');
    return out(i, 'desconhecida', `Não há teste comprovado de ${i.type.toLowerCase()} da ${fmt(src)} para a ${fmt(target)}.`, 'resto');
  });
}
export const tally = (v: Verdict[]) => STATUS.map(s => ({ ...s, n: v.filter(x => x.status === s.id).length })).filter(s => s.n);
