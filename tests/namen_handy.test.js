/* Handy: Rückfrage bei gleichem Namen (Server nachgebildet). Start (im Ordner tests/): node namen_handy.test.js */
'use strict';
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const DOCS = path.join(__dirname, '..', 'docs');
const SEITE = process.argv[2] || 'regelkreis.html';
const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/json' };
(async () => {
  const s = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(DOCS, p); if (!f.startsWith(DOCS) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': T[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); }).listen(0);
  const basis = `http://127.0.0.1:${s.address().port}/`;
  let ok = 0, nok = 0;
  const pruefe = (b, t) => { if (b) ok++; else { nok++; console.log('  ✗ ' + t); } };
  const b = await chromium.launch();
  const c = await b.newContext({ viewport: { width: 360, height: 740 } });
  const anfragen = [];
  await c.route('**/config.js', async (route) => {
    const a = await route.fetch();
    route.fulfill({ response: a, body: (await a.text()).replace(/FORTSCHRITT_URL:\s*'[^']*'/, "FORTSCHRITT_URL: 'https://melden.test'") });
  });
  await c.route('https://melden.test/**', (route) => {
    const d = JSON.parse(route.request().postData() || '{}'); anfragen.push(d);
    const kopf = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' };
    if (!d.bestaetigt && /^lena$/i.test(d.name)) return route.fulfill({ status: 409, headers: kopf, body: JSON.stringify({ ok: false, grund: 'name', vorhanden: 'Lena' }) });
    return route.fulfill({ status: 200, headers: kopf, body: JSON.stringify({ ok: true }) });
  });
  const p = await c.newPage();
  const fehler = [];
  p.on('pageerror', (e) => fehler.push(String(e)));
  await p.goto(basis + SEITE + '?raum=1234');
  await p.waitForSelector('#anmelde-name');
  await p.fill('#anmelde-name', 'lena');
  await p.click('.anmelde-los');
  await p.waitForSelector('.anmelde-frage');
  pruefe((await p.locator('.anmelde-frage').innerText()).includes('„Lena“ gibt es hier schon'), 'gleicher Name → „Sind Sie das?“');
  await p.click('.anmelde-nein');
  pruefe((await p.inputValue('#anmelde-name')) === 'lena ' && (await p.locator('#anmelde-fehler').innerText()).includes('ersten Buchstaben'), '„Nein“ → Hinweis auf den Nachnamen-Buchstaben');
  await p.click('.anmelde-los');
  await p.waitForSelector('.anmelde-frage');
  await p.click('.anmelde-ja');
  await p.waitForTimeout(300);
  pruefe(anfragen[anfragen.length - 1].bestaetigt === true && await p.locator('.anmelde-frage').count() === 0 && await p.locator('#anmelde-aendern').count() === 1, '„Ja“ → angemeldet, Meldungen mit bestaetigt');
  pruefe(fehler.length === 0, 'keine Fehler: ' + fehler.join(' | '));
  await b.close(); s.close();
  console.log(`${ok} Prüfungen bestanden, ${nok} fehlgeschlagen`);
  process.exit(nok ? 1 : 0);
})();
