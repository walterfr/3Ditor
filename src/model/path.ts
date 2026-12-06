// Caminho lógico de um nó (Documento › Pág › Parágrafo › …) para o breadcrumb do Inspetor.
import { LEVELS } from './levels';
import { siblingsOf, type Doc } from './doc';

/** `id` null = Documento; senão id de página ou de nó. */
export interface Crumb { id: string | null; label: string }

/** Cadeia página → raiz → … → nó. Número = posição na ordem lógica entre os irmãos. */
export function pathOf(doc: Doc, id: string | null): Crumb[] {
  const out: Crumb[] = [];
  for (let n = id ? doc.nodes[id] : undefined; n; n = n.parent ? doc.nodes[n.parent] : undefined) {
    out.unshift({ id: n.id, label: `${LEVELS[n.level].label} ${siblingsOf(doc, n.id).indexOf(n.id) + 1}` });
  }
  const pageId = id ? (doc.nodes[id]?.pageId ?? id) : null;
  const pi = doc.pages.findIndex((p) => p.id === pageId);
  if (pi >= 0) out.unshift({ id: pageId, label: `Pág ${pi + 1}` });
  return [{ id: null, label: 'Documento' }, ...out];
}

/** Menor ancestral comum da seleção (nó, página ou null = documento inteiro). */
export function ownerOf(doc: Doc, ids: string[]): string | null {
  const chains = ids.filter((id) => doc.nodes[id]).map((id) => pathOf(doc, id).map((c) => c.id));
  if (!chains.length) return null;
  let common = chains[0];
  for (const c of chains) {
    let k = 0;
    while (k < common.length && common[k] === c[k]) k++;
    common = common.slice(0, k);
  }
  return common.at(-1) ?? null;
}

/** Blocos visíveis (folhas) sob um nó ou página: é assim que um ancestral entra na seleção. */
export function leavesOf(doc: Doc, id: string): string[] {
  const n = doc.nodes[id];
  const kids = n ? n.children : doc.pages.find((p) => p.id === id)?.children;
  return kids ? kids.flatMap((k) => leavesOf(doc, k)) : n ? [id] : [];
}
