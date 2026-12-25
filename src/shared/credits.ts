/** Projetos consultados na pesquisa. Nenhum código deles foi copiado. Licenças conferidas em 25/12/2026. */
export type Credit = { name: string; by: string; url: string; license: string; thanks: string };
export const CONSULTED: Credit[] = [
  { name: 'gma2-mcp', by: 'chienchuanw', url: 'https://github.com/chienchuanw/gma2-mcp', license: 'Apache 2.0', thanks: 'Mostrou como a mesa responde ao login e aos erros por Telnet.' },
  { name: 'grandma2-hub', by: 'zokuse', url: 'https://github.com/zokuse/grandma2-hub', license: 'MIT', thanks: 'Ajudou a confirmar o formato das macros em XML.' },
  { name: 'BuildShowfileMagic', by: 'Yi-Cian Huang (Camel031)', url: 'https://github.com/Camel031/BuildShowfileMagic', license: 'MIT', thanks: 'Ajudou a confirmar o formato dos plugins e o uso de Pan e Tilt em graus.' },
  { name: 'gma2_maker', by: 'Cooper Santillan (mrcoopaloop11)', url: 'https://github.com/mrcoopaloop11/gma2_maker', license: 'MIT', thanks: 'Trouxe exemplos de macros exportadas pela própria mesa.' },
  { name: 'GrandMA2-help', by: 'FlorianANAYA', url: 'https://github.com/FlorianANAYA/GrandMA2-help', license: 'Sem licença informada', thanks: 'Explicou a criação de efeitos linha a linha por comando.' },
  { name: 'gma2-plugins', by: 'yoep', url: 'https://github.com/yoep/gma2-plugins', license: 'Sem licença informada', thanks: 'Ajudou a confirmar os números das formas de efeito.' },
  { name: 'GMA2ColorPicker', by: 'luckydonald', url: 'https://github.com/luckydonald/GMA2ColorPicker', license: 'Sem licença informada', thanks: 'Mostrou o uso da API Lua da mesa na prática.' },
  { name: 'grandMA2-Plugins-Macros', by: 'onlydeepsleeping', url: 'https://github.com/onlydeepsleeping/grandMA2-Plugins-Macros', license: 'Sem licença informada', thanks: 'Trouxe um exemplo de espelhamento de moving lights.' },
];
/** Componentes de código aberto que fazem parte do programa instalado. */
export const INCLUDED: Credit[] = [
  { name: 'Electron', by: 'OpenJS Foundation e colaboradores', url: 'https://github.com/electron/electron', license: 'MIT', thanks: 'Base do programa. Inclui Chromium, Node.js, SQLite e FFmpeg, com licenças próprias.' },
  { name: 'React', by: 'Meta Platforms e colaboradores', url: 'https://github.com/facebook/react', license: 'MIT', thanks: 'Constrói as telas.' },
  { name: 'three.js', by: 'mrdoob e colaboradores', url: 'https://github.com/mrdoob/three.js', license: 'MIT', thanks: 'Desenha o Ambiente 3D.' },
];
export const LINKS = [...CONSULTED, ...INCLUDED].map(c => c.url);
