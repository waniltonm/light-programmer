import { busyExecs, FADER, freeFrom, KEY_RANGE, keyClash, keyError, newKey, PRESS } from '../shared/deskkey.ts';
import { isNative } from '../shared/fx.ts';
import { fxNo, parseList } from '../shared/ma.ts';
import type { DeskKey, Effect, Motion } from '../shared/types.ts';
import { api, attempt, fxClash, get, patch, seqClash, toast, useP, useS } from './store.ts';
import { Btn, Num, Pick } from './ui.tsx';

const LIT = ['dimchase', 'altern', 'fill', 'centerout', 'twinkle', 'dimwave', 'pulse', 'comet'];
/** Onde o efeito ou movimento fica na mesa: números nos pools e o botão ou fader que o comanda. */
export function DeskLink({ c, o }: { c: 'effects' | 'motions'; o: Effect | Motion }) {
  const p = useP(), online = useS(s => s.link.state === 'online' && s.link.mode !== 'sim'), fx = c === 'effects' ? (o as Effect) : null, native = !!fx && isNative(fx), k = o.key, up = (v: Partial<Effect> | Partial<Motion>) => patch(c, o.id, v), upKey = (v: Partial<DeskKey>) => up({ key: { ...k!, ...v } });
  const clash = k && keyClash(p, o.id, k), bad = k && keyError(k), [lo, hi] = KEY_RANGE[k?.kind ?? 'button'], lit = fx ? LIT.includes(fx.kind) : (o as Motion).attrs.includes('DIM');
  const find = () => attempt(async () => {
    const page = k?.page ?? 1, r = []; for (const q of ['List Sequence', 'List Effect', `List Executor ${page}.1 Thru ${page}.190`]) { const [x] = await api.send([q]); if (!x || !['ok', 'error'].includes(x.status)) throw new Error(x?.error ?? 'A mesa não respondeu.'); r.push(x.reply); }
    // O que este programa já gravou com o número atual continua valendo.
    const now = get().project!, me = now[c].find(x => x.id === o.id) as Effect | Motion | undefined; if (!me) return; const mine = (ref: string) => get().settings.sent[`${now.id}|${ref}`] !== undefined, nos = (t: string) => parseList(t).map(x => Number(x.no.split('.').pop()));
    const pick = (busy: number[], own: number, ref: string, from: number, max?: number) => (mine(ref) || !busy.includes(own) ? own : freeFrom(busy, from, max)), others = [...now.scenes, ...now.motions, ...now.effects].filter(x => x.id !== o.id);
    const seq = pick([...nos(r[0]), ...others.map(x => x.maId)], me.maId, `Sequence ${me.maId}`, 101), v: Partial<Effect> = { maId: seq ?? me.maId };
    if (native) v.fxId = pick([...nos(r[1]), ...now.effects.filter(x => x.id !== o.id && isNative(x)).map(fxNo)], fxNo(me as Effect), `Effect 1.${fxNo(me as Effect)}`, 101) ?? fxNo(me as Effect);
    if (me.key) { const [a, b] = KEY_RANGE[me.key.kind], had = get().settings.sent[`${now.id}|Executor de Sequence ${me.maId}`]?.split('|')[0] === `${page}.${me.key.no}`, used = [...busyExecs(r[2]), ...others.flatMap(x => ('key' in x && x.key?.page === page ? [x.key.no] : 'executor' in x && x.executor.startsWith(`${page}.`) ? [Number(x.executor.split('.')[1])] : []))], n = had || !used.includes(me.key.no) ? me.key.no : freeFrom(used, a, b); if (n === null) toast(`A página ${page} não tem ${me.key.kind === 'button' ? 'botão' : 'fader'} livre.`, 'bad'); else v.key = { ...me.key, no: n }; }
    up(v); toast(`Livres na mesa: ${native ? `Effect ${v.fxId}, ` : ''}Sequence ${v.maId}${v.key ? `, executor ${v.key.page}.${v.key.no}` : ''}.`);
  });
  return <><h3>Na mesa</h3><div className="grid2">{native && <Num label="Número do efeito" tip="Posição no pool Effects da grandMA2." min={1} max={9999} value={fxNo(fx!)} set={v => up({ fxId: Math.round(v) })} />}<Num label="Número da sequence" tip="Posição no pool Sequences da grandMA2. É a sequence que roda na mesa." min={1} max={9999} value={o.maId} set={v => up({ maId: Math.round(v), ...(native ? { fxId: fxNo(fx!) } : {}) })} />
    <Pick label="Comandar por" tip="Botão ou fader da mesa que vai comandar este item." value={k?.kind ?? ''} empty="Nenhum" opts={[['button', 'Botão'], ['fader', 'Fader']]} set={kind => up({ key: kind ? { ...newKey(kind), ...(k ? { page: k.page, press: k.press, fader: k.fader } : {}) } : undefined })} />
    {k && <><Num label="Página" tip="Página de executores da mesa. Se não existir, será criada." min={1} max={999} value={k.page} set={v => upKey({ page: Math.round(v) })} /><Num label={k.kind === 'button' ? 'Número do botão' : 'Número do fader'} tip={k.kind === 'button' ? 'Número do botão na mesa, de 101 a 190.' : 'Número do fader na mesa, de 1 a 100.'} min={lo} max={hi} value={k.no} set={v => upKey({ no: Math.round(v) })} />
      {k.kind === 'fader' && <Pick label="O fader controla" tip={FADER[k.fader][1]} value={k.fader} opts={(Object.keys(FADER) as DeskKey['fader'][]).map(x => [x, FADER[x][0]])} set={fader => upKey({ fader })} />}<Pick label={k.kind === 'fader' ? 'Botão do fader' : 'O botão faz'} tip={`${PRESS[k.press][1]}${k.kind === 'fader' ? ' É o botão logo abaixo do fader.' : ''}`} value={k.press} opts={(Object.keys(PRESS) as DeskKey['press'][]).map(x => [x, PRESS[x][0]])} set={press => upKey({ press })} /></>}</div>
    {native && fxClash(o.id, fxNo(fx!)) && <p className="bad">Outro efeito do projeto já usa este número de efeito.</p>}{seqClash(o.id, o.maId) && <p className="bad">Outro item do projeto já usa este número de sequence.</p>}{bad && <p className="bad">{bad}</p>}{clash && <p className="bad">"{clash}" já usa este {k.kind === 'button' ? 'botão' : 'fader'}.</p>}
    {k?.kind === 'fader' && k.fader === 'Master' && !lit && <p className="muted">Na grandMA2, o fader de dimmer só altera a intensidade. Este item não grava intensidade: para ele, use Velocidade.</p>}
    {k && <p className="muted">A ligação é feita ao tocar em Gravar na mesa ou Rodar na mesa.</p>}
    <Btn icon="search" tip="Consulta a mesa e troca só os números que já estão ocupados nela." disabled={!online} why="Conecte à mesa e use o modo Teste ou Real." onClick={() => void find()}>Achar números livres</Btn></>;
}
