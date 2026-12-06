// Z em 3 camadas por página: tamanho aparente do bloco visto da câmera padrão (1 = no papel).
export const LAYERS = [
  { label: 'Frente', size: 1.2 },
  { label: 'Papel', size: 1 },
  { label: 'Fundo', size: 0.85 },
] as const;

/** Faixa do ímã em volta de cada camada (em tamanho). */
export const SNAP_BAND = 0.06;

/** Ímã: perto de uma camada, gruda nela; fora da faixa ou `free` (Alt), fica onde está. */
export const snapSize = (s: number, free = false) =>
  free ? s : LAYERS.find((l) => Math.abs(s - l.size) <= SNAP_BAND)?.size ?? s;
