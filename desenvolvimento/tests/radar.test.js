// Roda com: node --test tests/radar.test.js   (precisa do Playwright; a Kiwi é simulada, sem internet)
const {test, before, after} = require('node:test'), assert = require('node:assert'), path = require('node:path');
const {chromium} = require('playwright');
const URL_ = 'file://' + path.resolve(__dirname, '../index.html');
let browser;
before(async () => { browser = await chromium.launch(); });
after(() => browser.close());

const seg = (from, to, dep, arr, no) => ({from, to, fromCity: from, toCity: to, toCountry: 'X', departureTime: dep, arrivalTime: arr, carrier: no.slice(0, 2), carrierName: {LA: 'LATAM Airlines', AD: 'Azul'}[no.slice(0, 2)], flightNumber: no});
const leg = (...s) => ({departureTime: s[0].departureTime, arrivalTime: s.at(-1).arrivalTime, durationSeconds: 3600 * 6, stops: s.length - 1, route: [s[0].from, ...s.map(x => x.to)], segments: s});
const add = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
// noite=true: volta mais longa, dormindo em GRU
function trip(d, price, noite, t, al = 'LA') {
  const v = add(d, 7);
  return {price, totalDurationSeconds: t, bookingUrl: 'https://kiwi.com/u/x', baggage: {personalItem: 1, cabinBag: 0, checkedBag: 0},
    outbound: leg(seg('UDI', 'GRU', d + 'T09:15:00', d + 'T10:30:00', al + '1'), seg('GRU', 'MVD', d + 'T13:30:00', d + 'T16:25:00', al + '2')),
    inbound: noite ? leg(seg('MVD', 'GRU', v + 'T18:40:00', v + 'T21:20:00', al + '3'), seg('GRU', 'UDI', add(v, 1) + 'T07:20:00', add(v, 1) + 'T08:35:00', al + '4'))
      : leg(seg('MVD', 'GRU', v + 'T17:15:00', v + 'T20:00:00', al + '5'), seg('GRU', 'UDI', v + 'T22:30:00', v + 'T23:45:00', al + '6'))};
}
async function abrir({w = 390, h = 844, kiwi} = {}) {
  const c = await browser.newContext({viewport: {width: w, height: h}}), p = await c.newPage(), erros = [], pedidos = [];
  p.setDefaultTimeout(6000); p.on('pageerror', e => erros.push(e.message));
  await p.route('**/*', async r => {
    const u = r.request().url();
    if (u.startsWith('file:')) return r.continue();
    if (!u.includes('mcp.kiwi.com')) return r.abort();
    const a = JSON.parse(r.request().postData()).params.arguments; pedidos.push(a);
    const it = kiwi ? await kiwi(a, pedidos.length) : padrao(a);
    if (it === 'cai') return r.abort();
    return r.fulfill({headers: {'access-control-allow-origin': '*'}, contentType: 'text/event-stream', body: 'data: ' + JSON.stringify({result: {structuredContent: {itineraries: it, error: null}}}) + '\n\n'});
  });
  await p.goto(URL_, {waitUntil: 'domcontentloaded'});
  return {p, erros, pedidos};
}
const isoD = s => s.split('/').reverse().join('-');
let ordem = [];
// o 2º mês consultado é o mais barato; o 5º não tem oferta
function padrao(a) {
  const d = isoD(a.departureDate), k = d.slice(0, 7); if (!ordem.includes(k)) ordem.push(k), ordem.sort();
  const n = new Date(), i = (+k.slice(0, 4) - n.getFullYear()) * 12 + +k.slice(5) - n.getMonth() - 1;
  if (i === 5) return [];
  const p = i === 2 ? 3302 : 4000 + i * 10;
  return [trip(d, p + .1, true, 80000), trip(d, p + .4, false, 60000), ...Array.from({length: 7}, (_, x) => trip(d, p + 100 + x, false, 60000))];
}
const buscar = async (p, de = 'uberl', para = 'montev') => {
  await p.fill('#from', de); await p.keyboard.press('Enter'); await p.fill('#to', para); await p.keyboard.press('Enter'); await p.click('#go');
};
// comparações com outros sites ficam recolhidas na tela
const abre = p => p.evaluate(() => { document.getElementById('maisd').open = true; });
const fim = p => p.waitForFunction(() => !document.getElementById('go').disabled);
const topo = (p, s) => p.locator(s).first().evaluate(e => e.getBoundingClientRect().top);

test('no celular, buscar leva ao resultado e mostra andamento', async () => {
  let solta; const trava = new Promise(r => solta = r);
  const {p, erros} = await abrir({kiwi: async (a, n) => { if (n > 3) await trava; return padrao(a); }});
  await buscar(p); await p.waitForTimeout(900);
  assert.ok(await topo(p, '#head') < 300, 'título visível'); assert.ok(await p.locator('#pg').isVisible());
  assert.ok(await p.locator('#pg').evaluate(e => e.value) > 0);
  solta(); await fim(p); await p.waitForTimeout(100);
  assert.ok(await p.locator('#pg').isHidden()); assert.ok(await topo(p, '.pass') < 500, 'preço na primeira tela'); assert.deepEqual(erros, []);
});
test('empate de preço destaca a viagem mais curta e a noite em conexão é avisada', async () => {
  const {p} = await abrir(); await buscar(p); await fim(p);
  const c = await p.locator('.pass').innerText(); assert.match(c, /3\.302/); assert.match(c, /17:15 → 23:45/); assert.match(c, /por volta de/); assert.doesNotMatch(c, /Passa a noite/);
  assert.match(await p.locator('.fl').nth(1).innerText(), /Passa a noite em GRU \(10h\)/);
});
test('lista mostra 5 voos compactos e o resto sob pedido', async () => {
  const {p} = await abrir(); await buscar(p); await fim(p);
  assert.equal(await p.locator('.fl').count(), 5); assert.ok(await p.locator('.fl').first().evaluate(e => e.offsetHeight) < 200);
  await p.click('#moref'); assert.equal(await p.locator('.fl').count(), 9); assert.ok(await p.locator('#moref').isHidden());
  await p.locator('.fl summary').first().click();
  const u = new URL(await p.locator('.fl .act a').first().getAttribute('href')); assert.equal(u.hostname, 'www.latamairlines.com'); assert.equal(u.searchParams.get('origin'), 'UDI'); assert.equal(u.searchParams.get('trip'), 'RT');
});
test('cartão acompanha o mês escolhido e mês vazio leva à LATAM', async () => {
  const {p} = await abrir(); await buscar(p); await fim(p);
  assert.equal(await p.locator('#bars .none').count(), 1); assert.match(await p.locator('#bars .none').getAttribute('href'), /latamairlines.*origin=UDI.*destination=MVD/);
  await p.locator('#bars button').first().click(); assert.match(await p.locator('.pass').innerText(), /Menor preço de /); assert.doesNotMatch(await p.locator('.pass').innerText(), /3\.302/);
});
test('erros aparecem no campo, visíveis e com foco', async () => {
  const {p, pedidos} = await abrir(); await buscar(p, 'gru', 'gru');
  assert.equal(await p.locator('#ferr').innerText(), 'Origem e destino são iguais. Escolha outro destino.'); assert.equal(await p.evaluate(() => document.activeElement.id), 'to');
  const y = await topo(p, '#ferr'); assert.ok(y > 0 && y < 844); assert.equal(pedidos.length, 0);
  await p.fill('#to', 'recife'); assert.equal(await p.locator('#ferr').count(), 0); await p.keyboard.press('Enter');
  await p.click('[data-w=dates]'); await p.fill('#d1', add(new Date().toISOString().slice(0, 10), 40)); await p.fill('#d2', add(new Date().toISOString().slice(0, 10), 30)); await p.click('#go');
  assert.match(await p.locator('#ferr').innerText(), /depois da ida/); assert.equal(await p.evaluate(() => document.activeElement.id), 'd2');
  await p.click('[data-w=year]'); await p.selectOption('#dur', 'c'); await p.fill('#nmin', '9'); await p.fill('#nmax', '3'); await p.click('#go'); assert.match(await p.locator('#ferr').innerText(), /maior que o mínimo/);
});
test('queda de internet fala português, não finge consulta e permite repetir', async () => {
  let cai = true; const {p} = await abrir({kiwi: a => cai ? 'cai' : padrao(a)}); await buscar(p); await fim(p);
  const n = await p.locator('#note').innerText(); assert.match(n, /Confira sua internet/); assert.doesNotMatch(n, /fetch/i);
  assert.equal(await p.locator('#head').innerText(), 'Não deu para consultar'); assert.doesNotMatch(await p.locator('#sub').innerText(), /consultados/); assert.ok(await p.locator('#bars').isHidden());
  cai = false; await p.click('#again'); await fim(p); assert.match(await p.locator('.pass').innerText(), /3\.302/);
});
test('falha parcial avisa que a comparação está incompleta', async () => {
  const {p} = await abrir({kiwi: (a, n) => n === 4 ? 'cai' : padrao(a)}); await buscar(p); await fim(p);
  assert.match(await p.locator('#note').innerText(), /1 mês não respondeu/); assert.ok(await p.locator('.pass').isVisible());
});
test('duração e filtros chegam à Kiwi', async () => {
  const {p, pedidos} = await abrir(); await p.selectOption('#dur', '12-16'); await p.click('#more summary'); await p.fill('#ad', '2'); await p.check('#direct'); await p.check('#bag'); await p.selectOption('#air', 'LA,JJ');
  assert.equal(await p.locator('#moresum').innerText(), '2 adultos, só voo direto, com mala'); await buscar(p); await fim(p);
  const a = pedidos[0]; assert.deepEqual([a.flyFrom, a.flyTo, a.nights_in_dst_from, a.nights_in_dst_to, a.adults, a.max_sector_stopovers, a.adults_hold_bags.length, a.select_airlines], ['UDI', 'MVD', 12, 16, 2, 0, 2, 'LA,JJ']);
});
test('pontos: LATAM aberta, demais recolhidos, conta certa', async () => {
  const {p} = await abrir(); await buscar(p); await fim(p); assert.ok(await p.locator('#latam-m').isVisible()); assert.ok(await p.locator('#smiles-m').isHidden());
  await p.fill('#latam-c', '25'); assert.match(await p.locator('#latam-o').innerText(), /132\.000/); await p.fill('#latam-m', '100000'); await p.fill('#latam-t', '560');
  assert.match(await p.locator('#latam-o').innerText(), /3\.060/); assert.match(await p.locator('#verd').innerText(), /LATAM Pass sai R\$ 242 mais barato/);
});
test('rota salva guarda, reconsulta e mostra queda; dados sobrevivem ao recarregar', async () => {
  let menos = 0; const {p} = await abrir({kiwi: a => padrao(a).map(x => ({...x, price: x.price - menos}))}); await buscar(p); await fim(p); await p.click('#save'); await p.reload();
  assert.match(await p.locator('#saved').innerText(), /Uberlândia/); assert.match(await p.locator('#moresum').innerText(), /1 adulto/); menos = 200; await p.click('[data-r]'); await fim(p); assert.match(await p.locator('#saved').innerText(), /caiu R\$ 200/);
});
test('inverter, datas fixas e nenhuma rolagem lateral de 320 a 1280', async () => {
  for (const w of [320, 390, 700, 1280]) { const {p, erros} = await abrir({w}); await p.fill('#from', 'gru'); await p.keyboard.press('Enter'); await p.click('#swap'); assert.equal(await p.inputValue('#to'), 'São Paulo (GRU)');
    await p.fill('#from', 'recife'); await p.keyboard.press('Enter'); await p.click('[data-w=dates]'); const h = new Date().toISOString().slice(0, 10); await p.fill('#d1', add(h, 40)); await p.fill('#d2', add(h, 47)); await p.click('#go'); await fim(p);
    assert.match(await p.locator('#head').innerText(), /A partir de/); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth) <= w, 'largura ' + w); assert.deepEqual(erros, []); }
});
test('a volta começa a partir da ida', async () => {
  const {p} = await abrir(), h = new Date().toISOString().slice(0, 10), d1 = p.locator('#d1'), por = async (l, v) => { await l.fill(v); await l.dispatchEvent('change'); };
  await p.click('[data-w=dates]'); await por(d1, add(h, 60));
  assert.equal(await p.getAttribute('#d2', 'min'), add(h, 60)); assert.equal(await p.inputValue('#d2'), add(h, 61));
  await por(d1, add(h, 40)); assert.equal(await p.inputValue('#d2'), add(h, 41), 'acompanha enquanto não foi escolhida');
  await p.fill('#d2', add(h, 50)); await por(d1, add(h, 45)); assert.equal(await p.inputValue('#d2'), add(h, 50), 'mantém a escolha válida');
  await por(d1, add(h, 70)); assert.equal(await p.inputValue('#d2'), add(h, 71), 'corrige se ficou antes da ida');
  await p.reload(); assert.equal(await p.getAttribute('#d2', 'min'), add(h, 70));
});
test('campos vazios e data passada têm aviso próprio', async () => {
  const {p, pedidos} = await abrir(), h = new Date().toISOString().slice(0, 10), erro = async (id, re) => { await p.click('#go'); assert.match(await p.locator('#ferr').innerText({timeout: 3000}), re); assert.equal(await p.evaluate(() => document.activeElement.id), id); };
  await p.fill('#to', ''); await p.keyboard.press('Escape'); await erro('to', /para onde/); await p.fill('#to', 'recife'); await p.keyboard.press('Enter');
  await p.click('[data-w=dates]'); await erro('d1', /data de ida/); await p.fill('#d1', add(h, -5)); await erro('d1', /já passou/);
  await p.fill('#d1', add(h, 20)); await p.fill('#d2', ''); await erro('d2', /data de volta/); assert.equal(pedidos.length, 0);
});

// lê o tfs da URL do Google Flights de volta: [campo, valor]
function pb(b) { const o = []; let i = 0; const v = () => { let n = 0, s = 0, x; do { x = b[i++]; n |= (x & 127) << s; s += 7; } while (x > 127); return n; };
  while (i < b.length) { const k = v(); if ((k & 7) === 2) { const n = v(); o.push([k >> 3, b.subarray(i, i += n)]); } else o.push([k >> 3, v()]); } return o; }
test('link do Google Flights leva rota, datas, companhia e passageiros', async () => {
  const {p} = await abrir(); await p.click('#more summary'); await p.fill('#ad', '2'); await p.fill('#ch', '1'); await p.selectOption('#air', 'LA,JJ'); await buscar(p); await fim(p);
  const u = new URL(await p.locator('.pass a', {hasText: 'Google'}).getAttribute('href')), m = pb(Buffer.from(u.searchParams.get('tfs'), 'base64url')), g = n => m.filter(x => x[0] === n).map(x => x[1]);
  assert.equal(u.origin + u.pathname, 'https://www.google.com/travel/flights/search'); assert.equal(u.searchParams.get('curr'), 'BRL');
  const pernas = g(3).map(x => { const q = pb(x), f = n => q.find(y => y[0] === n)[1]; return [f(2) + '', f(6) + '', pb(f(13))[0][1] + '', pb(f(14))[0][1] + '']; });
  assert.equal(pernas.length, 2); assert.deepEqual(pernas.map(x => x.slice(1)), [['LA', 'UDI', 'MVD'], ['LA', 'MVD', 'UDI']]); assert.equal(pernas[1][0], add(pernas[0][0], 7));
  assert.deepEqual([...g(8)[0]], [1, 1, 2]); assert.deepEqual([g(9)[0], g(19)[0]], [1, 1]);
});

// Claude simulado: conector, pessoa e banco (este fica fora da página, compartilhado entre "aparelhos")
async function noClaude(banco, {local, recusa} = {}) {
  const c = await browser.newContext({viewport: {width: 390, height: 844}}), p = await c.newPage(), erros = []; p.setDefaultTimeout(6000); p.on('pageerror', e => erros.push(e.message));
  await p.route('http**', r => r.abort());
  await p.exposeFunction('__kiwi', a => ({itineraries: padrao(a).map(x => ({...x, price: x.price - (banco.menos || 0)}))}));
  await p.exposeFunction('__db', (op, id, d) => { if (recusa && op !== 'list') return 'nao'; if (op === 'set') banco.docs[id] = d; if (op === 'del') delete banco.docs[id]; return op === 'list' ? banco.docs : 'ok'; });
  await p.addInitScript(l => {
    if (l && !localStorage.getItem('rp-saved')) localStorage.setItem('rp-saved', JSON.stringify(l));
    const subs = [], avisa = async () => { const d = await __db('list'); subs.forEach(f => f({metadata: {fromCache: false}, docs: Object.entries(d).map(([id, v]) => ({id, exists: true, data: () => Object.freeze(v), metadata: {}}))})); };
    window.__avisa = avisa;
    const m = async (op, id, d) => { if (await __db(op, id, d) === 'nao') throw {code: 'invalid_argument'}; await avisa(); };
    const caps = {mcp: {callTool: async (s, t, a) => ({payload: await __kiwi(a)})}, user: {id: async () => 'u1'},
      db: {collection: path => { if (path !== 'data/users/u1') throw new TypeError(path); return {doc: id => ({set: d => m('set', id, JSON.parse(JSON.stringify(d))), delete: () => m('del', id)}), onSnapshot: f => { subs.push(f); f({metadata: {fromCache: true}, docs: []}); avisa(); }}; }}};
    window.claude = {use: async n => caps[n] || null};
  }, local);
  await p.goto(URL_, {waitUntil: 'domcontentloaded'}); return {p, erros};
}
const salvas = p => p.locator('#saved').innerText();
const espera = async (f, re) => { for (let n = 0; n < 60; n++) { if (re.test(await f())) return; await new Promise(r => setTimeout(r, 50)); } assert.match(await f(), re); };
test('rotas ficam na conta: outro aparelho vê, muda e remove', async () => {
  const banco = {docs: {}}, a = await noClaude(banco); await buscar(a.p); await fim(a.p); await a.p.click('#save'); await espera(() => a.p.locator('#where').innerText(), /na sua conta/);
  await espera(async () => String(Object.keys(banco.docs).length), /^1$/);
  const b = await noClaude(banco); await espera(() => salvas(b.p), /Uberlândia[\s\S]*3\.302/);
  await b.p.fill('[data-g]', '3400'); await b.p.keyboard.press('Tab'); await espera(() => salvas(b.p), /Atingiu/);
  await a.p.evaluate(() => __avisa()); await espera(() => salvas(a.p), /Atingiu/);
  banco.menos = 300; await b.p.click('[data-r]'); await fim(b.p); const d = Object.values(banco.docs)[0]; assert.equal(Math.round(d.h.at(-1).p), 3002);
  await b.p.click('[data-x]'); await espera(async () => String(Object.keys(banco.docs).length), /^0$/);
  await a.p.evaluate(() => __avisa()); await espera(() => salvas(a.p), /Nenhuma rota/); await a.p.reload(); await espera(() => a.p.locator('#where').innerText(), /na sua conta/); assert.match(await salvas(a.p), /Nenhuma rota/);
  assert.deepEqual([...a.erros, ...b.erros], []);
});
const antiga = [{q: {from: 'Uberlândia (UDI)', to: 'Montevidéu (MVD)', when: 'year', trip: 'rt', nmin: '7', nmax: '10', ad: '1', ch: '0', direct: false, bag: false, self: false, air: 'LA,JJ'}, prev: 3500, now: 3302, m: 'fevereiro de 2027', at: Date.now() - 864e5, goal: 3100}];
test('rota salva na versão anterior vai para a conta com histórico e alvo', async () => {
  const banco = {docs: {}}, {p, erros} = await noClaude(banco, {local: antiga}); await espera(async () => String(Object.keys(banco.docs).length), /^1$/);
  const d = Object.values(banco.docs)[0]; assert.deepEqual([d.goal, d.h.map(x => x.p)], [3100, [3500, 3302]]); assert.match(await salvas(p), /caiu R\$ 198/); assert.deepEqual(erros, []);
});
test('se a conta recusar, a rota continua no navegador e a pessoa é avisada', async () => {
  const {p, erros} = await noClaude({docs: {}}, {local: antiga, recusa: true}); await espera(() => p.locator('#where').innerText(), /Não consegui salvar/); await p.reload(); assert.match(await salvas(p), /Uberlândia/); assert.deepEqual(erros, []);
});

test('link do Airbnb leva destino, chegada, volta e hóspedes', async () => {
  const chegaDepois = a => padrao(a).map(x => ({...x, outbound: {...x.outbound, arrivalTime: add(x.outbound.arrivalTime.slice(0, 10), 1) + 'T06:20:00'}}));
  const {p} = await abrir({kiwi: chegaDepois}); await p.click('#more summary'); await p.fill('#ad', '2'); await p.fill('#ch', '1'); await buscar(p); await fim(p);
  const u = new URL(await p.locator('.pass a', {hasText: 'Airbnb'}).getAttribute('href')), g = k => u.searchParams.get(k);
  assert.equal(u.origin + decodeURIComponent(u.pathname), 'https://www.airbnb.com.br/s/MVD, X/homes'); assert.deepEqual([g('adults'), g('children')], ['2', '1']);
  assert.equal(add(g('checkin'), 6), g('checkout'), 'entra no dia da chegada, não no da partida');
  assert.equal(await p.locator('.fl a', {hasText: 'Airbnb'}).count(), 5);
});
test('só ida: Airbnb abre a cidade sem datas', async () => {
  const {p} = await abrir({kiwi: a => padrao(a).map(x => ({...x, inbound: null}))}); await p.selectOption('#trip', 'ow'); await buscar(p); await fim(p);
  const u = new URL(await p.locator('.pass a', {hasText: 'Airbnb'}).getAttribute('href')); assert.equal(u.searchParams.has('checkin'), false); assert.equal(u.searchParams.get('adults'), '1');
});

// Versão de site (rode antes: node montar-site.js)
const site = 'file://' + path.resolve(__dirname, '../site/index.html');
const naLatam = async op => { const c = await browser.newContext(op), p = await c.newPage(); p.setDefaultTimeout(6000); await p.route('http**', r => r.request().url().includes('latamairlines') ? r.fulfill({contentType: 'text/html', body: 'LATAM'}) : r.abort()); await p.goto(site, {waitUntil: 'domcontentloaded'}); return p; };
test('site no iPhone: botão da LATAM passa pela nossa página e chega com ida e volta', async () => {
  const p = await naLatam(require('playwright').devices['iPhone 13']), a = p.locator('.pass a', {hasText: 'LATAM'}); assert.match(await a.getAttribute('href'), /^latam\.html#/);
  const [nova] = await Promise.all([p.waitForEvent('popup'), a.click()]); await nova.route('http**', r => r.fulfill({contentType: 'text/html', body: 'LATAM'})); await nova.waitForURL(/latamairlines/);
  const u = new URL(nova.url()), g = k => u.searchParams.get(k); assert.equal(u.origin + u.pathname, 'https://www.latamairlines.com/br/pt/oferta-voos'); assert.equal(g('trip'), 'RT'); assert.ok(g('inbound') > g('outbound')); assert.match(g('inbound'), /^\d{4}-\d\d-\d\dT12:00:00\.000Z$/);
  await p.goto(site.replace('index', 'latam') + '#u=https://exemplo.com'); assert.match(await p.innerText('main'), /Link incompleto/); await p.waitForTimeout(1200); assert.match(p.url(), /latam\.html/);
});
test('site no computador: botão da LATAM continua direto', async () => { const p = await naLatam({}); assert.match(await p.locator('.pass a', {hasText: 'LATAM'}).getAttribute('href'), /^https:\/\/www\.latamairlines\.com\/.*inbound=/); });
test('conferência no Google: 3 meses mais baratos, preço anotado muda o vencedor e fica guardado', async () => {
  const {p, erros} = await abrir(); await buscar(p); await fim(p); await abre(p); assert.equal(await p.locator('.gr').count(), 3); assert.match(await p.innerText('.gr >> nth=0'), /3\.302/);
  assert.equal(await p.innerText('#ggv'), ''); await p.fill('#gg-0', '3400'); assert.match(await p.innerText('#ggv'), /Kiwi segue melhor: R\$ 3\.302/);
  await p.fill('#gg-1', '3000'); assert.match(await p.innerText('#ggv'), /R\$ 3\.000 no Google[\s\S]*R\$ 302 a menos/); assert.match(await p.innerText('#gpn'), /3\.400 no Google/);
  await p.reload(); await abre(p); assert.equal(await p.inputValue('#gg-1'), '3000'); assert.match(await p.innerText('#ggv'), /3\.000 no Google/);
  await p.fill('#gg-1', ''); assert.match(await p.innerText('#ggv'), /Kiwi segue melhor/); assert.deepEqual(erros, []);
});
const largo = p => p.waitForFunction(() => !document.getElementById('wide').hidden && !/Procurando/.test(document.getElementById('wide').textContent));
test('outras companhias mais baratas: avisa, troca, alerta do risco e volta', async () => {
  const {p, erros, pedidos} = await abrir({kiwi: a => padrao(a).map(x => ({...x, price: x.price - (a.allow_self_transfer ? 900 : 0)}))}); await p.selectOption('#air', 'LA,JJ'); await buscar(p); await fim(p); assert.equal(await p.locator('#maisd').evaluate(e => e.open), false);
  assert.match(await p.innerText('.pass .pr'), /3\.302/); await largo(p); await abre(p); assert.match(await p.innerText('#wide'), /R\$ 900 a menos[\s\S]*2\.402[\s\S]*bilhetes separados/);
  assert.ok(pedidos.some(a => a.allow_self_transfer && !a.select_airlines)); const n = pedidos.length;
  await p.click('#wgo'); assert.match(await p.innerText('.pass .pr'), /2\.402/); assert.match(await p.innerText('.pass'), /Pode ter bilhetes separados[\s\S]*Conexão de 2h30 em GRU/); assert.equal(await p.inputValue('#air'), ''); assert.equal(pedidos.length, n, 'troca sem consultar de novo');
  await p.reload(); assert.match(await p.innerText('.pass .pr'), /2\.402/); await p.click('#wgo'); assert.match(await p.innerText('.pass .pr'), /3\.302/); assert.equal(await p.inputValue('#air'), 'LA,JJ'); assert.doesNotMatch(await p.innerText('.pass'), /separados/); assert.deepEqual(erros, []);
});
test('mês sem LATAM ainda mostra a saída com outras companhias', async () => {
  const {p, erros} = await abrir({kiwi: a => a.allow_self_transfer ? padrao(a) : []}); await buscar(p); await fim(p); await largo(p); assert.match(await p.innerText('#wide'), /Há voos com outras companhias/); await p.click('#wgo'); assert.match(await p.innerText('.pass .pr'), /3\.302/); assert.deepEqual(erros, []);
});
test('mês cheio é refeito por semana e acha preço que a consulta do mês escondeu', async () => {
  const dias = a => (new Date(isoD(a.departureDateTo)) - new Date(isoD(a.departureDate))) / 864e5, cheio = a => { const b = padrao(a); return b.length ? [...b, ...Array.from({length: 6}, (_, x) => trip(isoD(a.departureDate), 5000 + x, false, 60000))] : b; };
  const {p} = await abrir({kiwi: a => dias(a) < 8 && +a.departureDate.slice(0, 2) === 15 ? [trip(isoD(a.departureDate), 3111, false, 60000)] : cheio(a)}); await buscar(p); await fim(p); assert.match(await p.innerText('.pass .pr'), /3\.111/);
});
test('datas fixas: também procura em todas as companhias', async () => {
  const {p, erros} = await abrir({kiwi: a => [trip(isoD(a.departureDate), a.allow_self_transfer ? 1000 : 1500, false, 60000)]}); const h = new Date().toISOString().slice(0, 10); await p.click('[data-w=dates]'); await p.fill('#d1', add(h, 40)); await p.fill('#d2', add(h, 47)); await buscar(p); await fim(p); await largo(p); await abre(p); 
  assert.match(await p.innerText('#wide'), /R\$ 500 a menos/); await p.click('#wgo'); assert.match(await p.innerText('#head'), /1\.000/); assert.deepEqual(erros, []);
});
test('data exata: consulta só o dia escolhido e oferece dias próximos se não houver voo', async () => {
  const h = new Date().toISOString().slice(0, 10), br = s => s.split('-').reverse().join('/'); let vazio = false;
  const {p, erros, pedidos} = await abrir({kiwi: a => vazio && a.departureDate === a.departureDateTo ? [] : [trip(isoD(a.departureDate), 1500, false, 60000)]});
  await p.click('[data-w=dates]'); assert.equal(await p.getAttribute('[data-w=dates]', 'aria-pressed'), 'true'); await p.fill('#d1', add(h, 40)); await p.fill('#d2', add(h, 47)); await buscar(p); await fim(p);
  assert.deepEqual([pedidos[0].departureDate, pedidos[0].departureDateTo, pedidos[0].returnDate, pedidos[0].returnDateTo], [br(add(h, 40)), br(add(h, 40)), br(add(h, 47)), br(add(h, 47))]);
  assert.ok(await p.locator('.fl').first().evaluate(e => e.open)); await p.reload(); assert.equal(await p.inputValue('#d1'), add(h, 40));
  vazio = true; await p.click('#go'); await fim(p); await p.waitForFunction(() => !/Consultando/.test(document.getElementById('cos').textContent)); await p.waitForTimeout(150); const n = pedidos.length; await p.click('#near'); await fim(p); assert.match(await p.innerText('#sub'), /± 3 dias/); assert.equal(pedidos[n].departureDate, br(add(h, 37))); assert.deepEqual(erros, []);
});
test('flexibilidade antiga guardada não atrapalha a data exata', async () => {
  const {p} = await abrir(); await p.evaluate(() => localStorage.setItem('rp-form', JSON.stringify({when: 'year', flex: '3'}))); await p.reload(); await p.click('[data-w=dates]'); assert.equal(await p.inputValue('#flex'), '0');
});
