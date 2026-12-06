// Regras puras dos avisos 3D no Quest (testáveis sem cena).

/** Tempo na tela: 2 s + 40 ms por letra, no máximo 6 s. */
export const noteMs = (msg: string) => Math.min(6000, 2000 + 40 * msg.length);

/** No Quest não há teclado para Ctrl+Z: o atalho vira o botão B. */
export const forXR = (msg: string) => msg.replace(/Ctrl\+Z/g, 'B');
