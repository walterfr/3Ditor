import { LEVELS, type Level } from '../model/levels';
import type { Doc, TextNode, Vec3 } from '../model/doc';
import { FRAME_THEMES, type Layout, type Store, type View } from './store';

const KEY = '3ditor:doc';
const VERSION = 1;

export interface SaveFile { version: number; doc: Doc; prefs: Pick<View, 'layout' | 'dark' | 'frame' | 'labels'> }

export function serialize(doc: Doc, view: View): string {
  const file: SaveFile = { version: VERSION, doc, prefs: { layout: view.layout, dark: view.dark, frame: view.frame, labels: view.labels } };
  return JSON.stringify(file);
}

/** Valida JSON externo (arquivo importado ou localStorage). Lança Error com motivo legível. */
export function parseSave(json: string): SaveFile {
  const fail = (why: string): never => { throw new Error(`Arquivo inválido: ${why}`); };
  let raw: unknown;
  try { raw = JSON.parse(json); } catch { fail('não é JSON'); }
  const f = raw as Partial<SaveFile>;
  if (!f || typeof f !== 'object') fail('formato desconhecido');
  if (f.version !== VERSION) fail(`versão ${String(f.version)} não suportada (esperado ${VERSION})`);
  const doc = f.doc as Doc;
  if (!doc || !Array.isArray(doc.pages) || !doc.nodes || typeof doc.nodes !== 'object') fail('documento ausente');

  const isStr = (x: unknown): x is string => typeof x === 'string';
  const isVec = (v: unknown) => !!v && ['x', 'y', 'z'].every((k) => Number.isFinite((v as Vec3)[k as keyof Vec3]));
  const isIds = (a: unknown) => Array.isArray(a) && a.every(isStr);

  const seen = new Set<string>();
  const visit = (id: string, parent: string | null, pageId: string) => {
    const n = doc.nodes[id] as TextNode | undefined;
    if (!n) fail(`nó ${id} não existe`);
    if (seen.has(id)) fail(`nó ${id} aparece duas vezes`);
    seen.add(id);
    const ok = n!.id === id && (n!.level as Level) in LEVELS && isStr(n!.text) && n!.parent === parent
      && n!.pageId === pageId && typeof n!.anchored === 'boolean' && isVec(n!.offset) && isVec(n!.pos)
      && Number.isFinite(n!.scale) && (n!.children === null || (isIds(n!.children) && n!.children!.length > 0))
      && (n!.collapsed === undefined || (n!.collapsed === true && n!.children !== null)); // arquivo antigo: sem o campo
    if (!ok) fail(`nó ${id} malformado`);
    n!.children?.forEach((c) => visit(c, id, pageId));
  };

  for (const p of doc.pages) {
    if (!p || !isStr(p.id) || !isStr(p.title) || !isIds(p.children)) fail('página malformada');
    const pose = p.pose as Record<string, unknown> | undefined;
    if (pose !== undefined && !(pose && (isVec(pose.pos) || Number.isFinite(pose.shelf)))) fail('posição de página malformada');
    if ((p.stack !== undefined && !isStr(p.stack)) || (p.tall !== undefined && p.tall !== true)
      || (p.k !== undefined && !(Number.isFinite(p.k) && p.k > 0 && p.k <= 1))) fail('formato de página malformado');
    p.children.forEach((id) => visit(id, null, p.id));
  }
  if (seen.size !== Object.keys(doc.nodes).length) fail('há nós soltos fora da árvore');

  const prefs: Partial<SaveFile['prefs']> = f.prefs ?? {};
  const layout: Layout = (['stack', 'side', 'cascade'] as const).includes(prefs.layout!) ? prefs.layout! : 'stack';
  const frame = FRAME_THEMES.includes(prefs.frame!) ? prefs.frame! : 'lines';
  return { version: VERSION, doc, prefs: { layout, dark: prefs.dark !== false, frame, labels: prefs.labels !== false } };
}

export function loadLocal(): SaveFile | null {
  const json = localStorage.getItem(KEY);
  if (!json) return null;
  try {
    return parseSave(json);
  } catch (e) {
    console.warn('Salvamento local ignorado:', e);
    return null;
  }
}

/** Salva 500 ms após cada mudança e imediatamente ao fechar a aba. `current`: o que salvar (no tutorial, o trabalho guardado). */
export function autosave(store: Store, onError: (msg: string) => void, current: () => { doc: Doc; view: View } = () => store) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const save = () => {
    clearTimeout(timer);
    try {
      const { doc, view } = current();
      localStorage.setItem(KEY, serialize(doc, view));
    } catch (e) {
      onError(`Não foi possível salvar localmente: ${(e as Error).message}`);
    }
  };
  store.subscribe(() => { clearTimeout(timer); timer = setTimeout(save, 500); });
  addEventListener('pagehide', save);
}
