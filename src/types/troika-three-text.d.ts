// Tipos mínimos: o pacote troika-three-text não traz declarações. Só o que o projeto usa.
declare module 'troika-three-text' {
  import type { BufferGeometry, Material, Mesh } from 'three';

  export interface TextRenderInfo {
    /** [minX, minY, maxX, maxY] no plano local do texto. */
    blockBounds: [number, number, number, number];
    /** Por caractere: [xInício, xFim, yBase, yTopo]. */
    caretPositions?: Float32Array;
  }

  export class Text extends Mesh<BufferGeometry, Material> {
    text: string;
    font: string | null;
    fontSize: number;
    color: string | number;
    fillOpacity: number;
    outlineWidth: number | string;
    outlineBlur: number | string;
    outlineColor: string | number;
    outlineOpacity: number;
    anchorX: number | 'left' | 'center' | 'right';
    anchorY: number | 'top' | 'middle' | 'bottom';
    textAlign: 'left' | 'right' | 'center' | 'justify';
    lineHeight: number | 'normal';
    maxWidth: number;
    whiteSpace: 'normal' | 'nowrap';
    overflowWrap: 'normal' | 'break-word';
    depthOffset: number;
    readonly textRenderInfo: TextRenderInfo | null;
    sync(callback?: () => void): void;
    dispose(): void;
  }

  /** Desenha vários Text numa só draw call; a matriz de cada membro é relativa ao lote. */
  export class BatchedText extends Text {
    addText(text: Text): void;
    removeText(text: Text): void;
  }

  export function preloadFont(options: { font: string; characters?: string | string[] }, callback: () => void): void;
}
