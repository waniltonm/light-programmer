/** Projetos consultados na pesquisa. O leitor de patch dos shows foi adaptado de lighting-network-tools (MIT). Dos demais, nenhum código foi copiado. Licenças conferidas em 25/12/2026. */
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
  { name: 'gma2-version-convertor', by: 'chienchuanw', url: 'https://github.com/chienchuanw/gma2-version-convertor', license: 'MIT', thanks: 'Publicou testes em cinco versões do onPC. São a base da matriz de compatibilidade.' },
  { name: 'gma2-macros', by: 'chienchuanw', url: 'https://github.com/chienchuanw/gma2-macros', license: 'MIT', thanks: 'Mostrou a ordem de exportação e importação de um show por XML.' },
  { name: 'grandMA2-show-downgrade', by: 'Niasus17', url: 'https://github.com/Niasus17/grandMA2-show-downgrade', license: 'MIT', thanks: 'Testou a troca de versão do show completo na linha 3.9.' },
  { name: 'lighting-network-tools', by: 'Nick Malbon e Alex Mead', url: 'https://github.com/technickirl/lighting-network-tools', license: 'MIT', thanks: 'O leitor de patch dos shows foi adaptado deste projeto.' },
  { name: 'GrandMA_for_Arch_Linux', by: 'zxcPlaton', url: 'https://github.com/zxcPlaton/GrandMA_for_Arch_Linux', license: 'MIT', thanks: 'Ajudou a dar nome às seções do show binário.' },
  { name: 'GrandMA2 Python lib', by: 'szymonplotkowski', url: 'https://github.com/szymonplotkowski/GrandMA2---Python-lib', license: 'GPL-3.0', thanks: 'Consultado sobre o formato dos exports. Nada foi copiado.' },
  { name: 'only-cue-app', by: 'take-two-studio', url: 'https://github.com/take-two-studio/only-cue-app', license: 'Apache 2.0', thanks: 'Ajudou a confirmar nomes e tempos das cues em XML.' },
  { name: 'hello-world', by: 'bozi6', url: 'https://github.com/bozi6/hello-world', license: 'MIT', thanks: 'Trouxe exports reais de patch, usados nos testes locais.' },
  { name: 'GMA Toolbox', by: 'Matthias Schöffmann', url: 'https://www.gmatoolbox.app/', license: 'Programa comercial', thanks: 'Referência de organização. Só o site foi consultado.' },
];
/** Componentes de código aberto que fazem parte do programa instalado. */
export const INCLUDED: Credit[] = [
  { name: 'Electron', by: 'OpenJS Foundation e colaboradores', url: 'https://github.com/electron/electron', license: 'MIT', thanks: 'Base do programa. Inclui Chromium, Node.js, SQLite e FFmpeg, com licenças próprias.' },
  { name: 'React', by: 'Meta Platforms e colaboradores', url: 'https://github.com/facebook/react', license: 'MIT', thanks: 'Constrói as telas.' },
  { name: 'three.js', by: 'mrdoob e colaboradores', url: 'https://github.com/mrdoob/three.js', license: 'MIT', thanks: 'Desenha o Ambiente 3D.' },
];
export const LINKS = [...CONSULTED, ...INCLUDED].map(c => c.url);
