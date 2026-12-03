export type Level = 'paragraph' | 'sentence' | 'word' | 'syllable' | 'letter';

export interface LevelCfg { label: string; color: string; bgDark: string; bgLight: string; next: Level | null }

export const LEVELS: Record<Level, LevelCfg> = {
  paragraph: { label: 'Parágrafo', color: '#38bdf8', bgDark: 'rgba(15, 23, 42, 0.90)', bgLight: 'rgba(255, 255, 255, 0.94)', next: 'sentence' },
  sentence: { label: 'Período', color: '#818cf8', bgDark: 'rgba(24, 24, 58, 0.92)', bgLight: 'rgba(245, 243, 255, 0.95)', next: 'word' },
  word: { label: 'Palavra', color: '#34d399', bgDark: 'rgba(12, 38, 36, 0.92)', bgLight: 'rgba(236, 253, 245, 0.95)', next: 'syllable' },
  syllable: { label: 'Sílaba', color: '#fbbf24', bgDark: 'rgba(42, 30, 14, 0.92)', bgLight: 'rgba(255, 251, 235, 0.95)', next: 'letter' },
  letter: { label: 'Letra', color: '#f472b6', bgDark: 'rgba(46, 16, 36, 0.92)', bgLight: 'rgba(253, 242, 248, 0.95)', next: null },
};

export const INITIAL_PAGES = [
  {
    title: 'Página 1 — A Arquitetura do Texto',
    paragraphs: [
      'Escrever sempre foi um gesto espacial, mesmo quando aprisionado na superfície plana do papel. Ao soltar frases no ar, o pensamento ganha volume, distância e perspectiva.',
      'Em realidade aumentada, um parágrafo deixa de ser um bloco rígido. Podemos aproximar uma ideia essencial dos olhos e afastar rascunhos para o fundo da sala.',
    ],
  },
  {
    title: 'Página 2 — Fragmentação e Ritmo',
    paragraphs: [
      'Quando quebramos um período em palavras soltas, enxergamos a música oculta da língua. Cada sílaba carrega um pulso próprio, revelando rimas, pausas e ênfases.',
      'Reorganizar esses fragmentos no espaço transforma a revisão em uma escultura viva. O texto cresce em largura, altura e profundidade até encontrar sua forma exata.',
    ],
  },
  {
    title: 'Página 3 — Memória e Horizontes',
    paragraphs: [
      'A memória humana lembra melhor daquilo que ocupa um lugar físico. Dispor páginas lado a lado ou empilhadas em camadas cria um palácio mental tangível.',
      'Assim, ler e escrever convergem em uma mesma experiência tátil: caminhar entre argumentos, conectar parágrafos distantes e montar sentido no ar.',
    ],
  },
];
