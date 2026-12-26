// Radar ligado à ponte (simulada). Roda com: node --test tests/google.test.js
const {test, before, after} = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), {chromium} = require('playwright');
const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8').replace("const GOOGLE=''", "const GOOGLE='https://ponte.exemplo/exec'"); let b;
before(async () => { b = await chromium.launch(); }); after(() => b.close());
const add = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }, H = {'access-control-allow-origin': '*'};
async function abrir(resp, w = 390) {
  const p = await (await b.newContext({viewport: {width: w, height: 844}})).newPage(), erros = [], idas = []; p.setDefaultTimeout(6000); p.on('pageerror', e => erros.push(e.message));
  await p.route('**/*', async r => { const u = new URL(r.request().url()); if (u.host === 'radar.exemplo') return r.fulfill({contentType: 'text/html', body: html});
    if (u.host === 'ponte.exemplo') { const q = Object.fromEntries(u.searchParams); idas.push(q); const j = resp(q, idas.length); return j ? r.fulfill({headers: H, json: j}) : r.abort(); }
    if (u.host !== 'mcp.kiwi.com') return r.abort(); const a = JSON.parse(r.request().postData()).params.arguments, d = a.departureDate.split('/').reverse().join('-'), m = +d.slice(5, 7), v = add(d, 7);
    const L = (f, t, x, n) => ({departureTime: x + 'T09:15:00', arrivalTime: x + 'T16:25:00', durationSeconds: 25800, stops: 0, route: [f, t], segments: [{from: f, to: t, fromCity: f, toCity: t, departureTime: x + 'T09:15:00', arrivalTime: x + 'T16:25:00', carrier: 'LA', carrierName: 'LATAM Airlines', flightNumber: n}]});
    return r.fulfill({headers: H, json: {result: {structuredContent: {itineraries: [{price: 3500 + m * 10, totalDurationSeconds: 5e4, bookingUrl: 'https://kiwi.com/x', outbound: L('UDI', 'MVD', d, 'LA1'), inbound: L('MVD', 'UDI', v, 'LA2')}]}}}}); });
  await p.goto('https://radar.exemplo/'); return {p, erros, idas};
}
const buscar = async p => { await p.fill('#from', 'udi'); await p.keyboard.press('Enter'); await p.fill('#to', 'mvd'); await p.keyboard.press('Enter'); await p.click('#go'); await p.waitForFunction(() => document.getElementById('go').disabled === false); await p.waitForFunction(() => !/Consultando/.test(document.getElementById('gg').innerText)); };
const voo = (q, p, n, cias = ['LATAM']) => ({p, cias, sai: q.ida + 'T19:00', chega: add(q.ida, 1) + 'T10:55', esc: 1, n});
test('preço do Google entra sozinho nos 3 meses e aponta o melhor', async () => {
  for (const w of [320, 390, 1280]) { const {p, erros, idas} = await abrir(q => ({ok: true, em: Date.now(), voos: [voo(q, 2822, 'LA9'), voo(q, 3145, 'LA1')]}), w); await p.waitForTimeout(300); assert.equal(idas.length, 0, 'não consulta ao abrir');
    await buscar(p); assert.equal(idas.length, 3); assert.deepEqual([idas[0].de, idas[0].para, idas[0].cia, idas[0].volta], ['UDI', 'MVD', 'LA', add(idas[0].ida, 7)]);
    assert.match(await p.innerText('.gr >> nth=0'), /2\.822 no Google[\s\S]*19:00 → 10:55 \([\s\S]*mesma ida da Kiwi: R\$ 3\.145/); assert.match(await p.innerText('#ggv'), /Melhor preço: R\$ 2\.822 no Google/); assert.match(await p.innerText('#gpn'), /2\.822 no Google/); assert.equal(await p.locator('#ggl input').count(), 0);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth) <= w); await p.reload(); assert.match(await p.innerText('.gr >> nth=0'), /2\.822 no Google/); assert.equal(idas.length, 3, 'recarregar não consulta de novo'); assert.deepEqual(erros, []); }
});
test('ponte fora do ar, limite ou bloqueio: volta para o modo de anotar', async () => {
  for (const f of [() => null, () => ({ok: false, erro: 'limite'})]) { const {p, erros} = await abrir(f); await buscar(p); assert.equal(await p.locator('#ggl input').count(), 3); assert.match(await p.innerText('#ggs'), /abra e anote/); await p.fill('#gg-0', '3000'); assert.match(await p.innerText('#ggv'), /3\.000 no Google/); assert.deepEqual(erros, []); }
});
test('resposta vazia da ponte não vira "sem voo", e texto malicioso da ponte', async () => {
  const {p, erros} = await abrir((q, n) => n === 1 ? {ok: true, voos: []} : {ok: true, em: Date.now(), voos: [voo(q, 9000, 'LA1', ['<img src=x onerror=alert(1)>'])]}); await buscar(p); assert.equal(await p.locator('#ggl input').count(), 1); assert.equal(await p.locator('#ggl img').count(), 0); assert.match(await p.innerText('#ggv'), /Kiwi segue melhor/); assert.deepEqual(erros, []);
});
