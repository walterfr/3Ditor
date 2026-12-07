// Importar PDF: texto digital direto (pdf.js); página escaneada passa por OCR em português (tesseract.js).
// As duas bibliotecas só baixam quando um PDF é aberto; os arquivos do OCR são servidos pelo próprio site.
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import ocrWorkerUrl from 'tesseract.js/dist/worker.min.js?url';
import ocrCoreUrl from 'tesseract.js-core/tesseract-core-simd-lstm.wasm.js?url';
import { importSections, joinLines, paginate, type PdfMode } from '../model/doc';
import { store, toast } from '../app';
import { garbled, pageText } from './pdf-text';

type Row = { s: 'wait' | 'run' | 'text' | 'ocr'; pct?: number };

const $ = (id: string) => document.getElementById(id)!;
const abs = (url: string) => new URL(url, location.href).href; // o worker do OCR roda a partir de um blob: precisa de URL absoluta
const MODE_KEY = '3ditor:pdf-modo'; // última escolha; padrão = folhas grampeadas
const MODES: PdfMode[] = ['folhas', 'alongada', 'menor'];
const MIN_CHARS = 20; // menos que isso de texto digital = página escaneada (texto corrompido também vai para o OCR)

export async function importPdf(file: File) {
  const panel = $('pdf-panel');
  if (panel.style.display !== 'none') return toast('Espere terminar o PDF que está sendo lido (ou cancele).');
  const rows: Row[] = [];
  let ocrPages = 0;
  const render = () => {
    const done = rows.filter((r) => r.s === 'text' || r.s === 'ocr').length;
    const cur = rows.find((r) => r.s === 'run')?.pct ?? 0;
    $('pdf-bar').style.width = `${rows.length ? ((done + cur) / rows.length) * 100 : 0}%`;
    const wait = rows.findIndex((r) => r.s === 'wait');
    const label = (i: number) => (i === rows.length - 1 || wait < 0 || i < wait ? `Página ${i + 1}` : `Páginas ${i + 1}–${rows.length}`);
    $('pdf-rows').innerHTML = rows.slice(0, wait < 0 ? rows.length : wait + 1).map((r, i) => {
      const [cls, txt] = r.s === 'text' ? ['text-emerald-400', 'texto digital ✓']
        : r.s === 'ocr' ? ['text-emerald-400', `OCR ✓ (confiança ${r.pct}%)`]
        : r.s === 'run' ? ['text-sky-400', r.pct === undefined ? 'lendo…' : `OCR… ${Math.round(r.pct * 100)}%`]
        : ['text-slate-500', 'aguardando'];
      return `<div class="flex justify-between py-1 border-b border-slate-800"><span>${label(i)}</span><span class="${cls}">${txt}</span></div>`;
    }).join('');
  };

  let cancel!: () => void;
  const cancelled = new Promise<never>((_, rej) => (cancel = () => rej(new Error('cancelado'))));
  cancelled.catch(() => {});
  const step = <T>(p: Promise<T>) => Promise.race([p, cancelled]);
  $('btn-pdf-cancel').onclick = () => cancel();

  $('pdf-title').textContent = `Lendo "${file.name}"…`;
  $('pdf-rows').innerHTML = '';
  $('pdf-bar').style.width = '0';
  // Modo escolhido no próprio painel enquanto o PDF é lido; vale o que estiver marcado no fim.
  const saved = localStorage.getItem(MODE_KEY) as PdfMode;
  const radios = [...document.querySelectorAll<HTMLInputElement>('input[name="pdf-mode"]')];
  for (const r of radios) {
    r.checked = r.value === (MODES.includes(saved) ? saved : 'folhas');
    r.onchange = () => localStorage.setItem(MODE_KEY, r.value);
  }
  panel.style.display = 'block';

  let ocr: import('tesseract.js').Worker | undefined;
  let task: import('pdfjs-dist').PDFDocumentLoadingTask | undefined;
  try {
    const pdfjs = await step(import('pdfjs-dist'));
    pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
    task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
    const pdf = await step(task.promise);
    const n = pdf.numPages;
    $('pdf-title').textContent = `Lendo "${file.name}" — ${n} ${n === 1 ? 'página' : 'páginas'}`;
    rows.push(...Array.from({ length: n }, (): Row => ({ s: 'wait' })));
    render();

    const base = file.name.replace(/\.[^.]+$/, '') || 'PDF';
    const sections: { title: string; paras: string[] }[] = [];
    for (let i = 0; i < n; i++) {
      const row = rows[i];
      row.s = 'run';
      render();
      const page = await step(pdf.getPage(i + 1));
      let text = pageText((await step(page.getTextContent())).items);
      if (text.replace(/\s/g, '').length >= MIN_CHARS && !garbled(text)) row.s = 'text';
      else {
        row.pct = 0;
        render();
        if (!ocr) {
          const { createWorker } = await step(import('tesseract.js'));
          ocr = await step(createWorker('por', 1, {
            workerPath: abs(ocrWorkerUrl),
            corePath: abs(ocrCoreUrl),
            langPath: abs(import.meta.env.BASE_URL + 'ocr'),
            logger: (m) => { const r = rows.find((x) => x.s === 'run'); if (r && m.status === 'recognizing text') { r.pct = m.progress; render(); } },
          }));
        }
        const viewport = page.getViewport({ scale: 2 });
        const canvas = document.createElement('canvas');
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        await step(page.render({ canvas, viewport }).promise);
        const { data } = await step(ocr.recognize(canvas));
        text = data.text;
        Object.assign(row, { s: 'ocr', pct: Math.round(data.confidence) });
        ocrPages++;
      }
      page.cleanup();
      render();
      const paras = joinLines(text);
      if (paras.length) sections.push({ title: `${base} — pág. ${i + 1}`, paras });
    }

    const first = store.doc.pages.length;
    // Alguma página não cabe numa folha: o modo faz diferença — espera a escolha (PDF digital lê rápido demais).
    if (sections.some((s) => paginate(s.paras).length > 1)) {
      $('pdf-title').textContent = `"${file.name}" lido — ${n} ${n === 1 ? 'página' : 'páginas'}. Escolha o formato e importe.`;
      const ok = $('btn-pdf-ok');
      ok.style.display = '';
      ok.focus();
      await step(new Promise((res) => (ok.onclick = res)));
    }
    const mode = (radios.find((x) => x.checked)?.value ?? 'folhas') as PdfMode;
    const r = store.commit((d) => importSections(d, sections, file.name, mode));
    if ('error' in r) return toast(r.error, true);
    store.setView({ activePage: first });
    const paras = sections.reduce((s, x) => s + x.paras.length, 0);
    toast(`✓ "${file.name}": ${n} ${n === 1 ? 'página' : 'páginas'}${ocrPages ? ` (${ocrPages} por OCR)` : ''}, ${paras} ${paras === 1 ? 'parágrafo' : 'parágrafos'} importados. Ctrl+Z desfaz.`);
  } catch (err) {
    const e = err as Error;
    const msg = e?.message ?? String(err); // o tesseract rejeita com string
    toast(msg === 'cancelado' ? `Importação de "${file.name}" cancelada.`
      : e?.name === 'PasswordException' ? `"${file.name}": PDF protegido por senha.`
      : `"${file.name}": não foi possível ler o PDF (${msg}).`);
  } finally {
    panel.style.display = 'none';
    $('btn-pdf-ok').style.display = 'none';
    ocr?.terminate();
    task?.destroy();
  }
}
