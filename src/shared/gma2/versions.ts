/** Versões da grandMA2. O cabeçalho XML guarda três números; o show guarda quatro. */
export interface Ver { major: number; minor: number; stream: number; build?: number }
export const cmp = (a: Ver, b: Ver) => a.major - b.major || a.minor - b.minor || a.stream - b.stream;
export const cmp4 = (a: Ver, b: Ver) => cmp(a, b) || (a.build ?? 0) - (b.build ?? 0);
export const fmt = (v?: Ver | null) => (v ? [v.major, v.minor, v.stream, ...(v.build === undefined ? [] : [v.build])].join('.') : 'não identificada');
export const parseVer = (s: string): Ver | null => { const m = /^\s*(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?:\.(\d{1,3}))?\s*$/.exec(s); return m ? { major: +m[1], minor: +m[2], stream: +m[3], ...(m[4] ? { build: +m[4] } : {}) } : null; };
/** Versões vistas em exports reais ou nas notas da MA. "inferida" quer dizer que nenhum export real dessa versão foi visto. */
export const XML_VERSIONS: { v: string; inferred?: boolean }[] = [
  { v: '3.9.63' }, { v: '3.9.61' }, { v: '3.9.60' }, { v: '3.9.51' }, { v: '3.9.0' }, { v: '3.8.0' }, { v: '3.7.0' }, { v: '3.6.1' }, { v: '3.5.0' }, { v: '3.4.0' }, { v: '3.3.4' }, { v: '3.3.2' }, { v: '3.2.2' }, { v: '3.1.2' }, { v: '3.0.0' }, { v: '2.9.1', inferred: true }, { v: '2.8.3' },
];
export const SHOW_BUILDS = ['3.9.63.11', '3.9.63.10', '3.9.63.6', '3.9.61.5', '3.9.61.3', '3.9.61.1', '3.9.60.91', '3.9.60.65', '3.9.60.50', '3.9.60.45', '3.9.60.38', '3.9.60.18'];
