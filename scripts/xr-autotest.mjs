// Autoteste AR (Quest 3 emulado pelo IWER) num Chrome headless, fora da janela do app: os quadros XR
// andam no ritmo normal (com a aba oculta eles quase param e o teste oscila).
// Sobe o preview do build, abre ?xr-emulador&xr-autoteste e sai com erro se algum item falhar.
// Uso: npm run build && npm run test:xr   (localmente usa o Chrome instalado; no CI, o Chromium do Playwright)
import { chromium } from 'playwright';
import { preview } from 'vite';

const server = await preview({ preview: { port: 4180, strictPort: true }, logLevel: 'warn' });
const browser = await chromium.launch({
  channel: process.env.CI ? undefined : 'chrome',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'], // WebGL sem GPU
});
let ok = false;
try {
  const page = await browser.newPage(); // contexto novo = localStorage vazio
  page.on('pageerror', (e) => console.error('erro na página:', e.message));
  await page.goto(`${server.resolvedUrls.local[0]}?xr-emulador&xr-autoteste`);
  const handle = await page.waitForFunction(() => window.xrTestReport, null, { timeout: 180_000 });
  const report = await handle.jsonValue();
  for (const c of report.checks) console.log(`${c.ok ? '✓' : '✗'} ${c.nome}${c.detalhe ? ` (${c.detalhe})` : ''}`);
  ok = report.ok;
  console.log(ok ? `\nAutoteste AR: ${report.checks.length}/${report.checks.length} ok` : '\nAutoteste AR falhou');
} finally {
  await browser.close();
  await server.close();
}
process.exit(ok ? 0 : 1);
