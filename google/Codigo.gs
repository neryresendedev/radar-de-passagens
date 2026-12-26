/**
 * Ponte entre o Radar de passagens e o Google Flights (Google Apps Script).
 * Recebe rota e datas, lê a página pública /travel/flights e devolve os preços em JSON.
 *
 * SITUAÇÃO: desligada. Nos testes o Google só mandou os preços em 2 de 18 consultas (veja LEIA-ME.md).
 *
 * Cuidados: só monta endereços de voos; confere o robots.txt uma vez por dia; não se disfarça de
 * navegador; guarda cada resposta por 6 horas; tem limite diário; e para por 6 horas se o Google recusar.
 */
var LIMITE_DIARIO = 150;
var SEIS_HORAS = 21600;
var PAGINA = '/travel/flights';

function doGet(e) {
  var r;
  try { r = consultar((e && e.parameter) || {}); } catch (x) { r = {ok: false, erro: 'interno'}; }
  return ContentService.createTextOutput(JSON.stringify(r)).setMimeType(ContentService.MimeType.JSON);
}

/** Rode esta função uma vez no editor, para autorizar e ver se funciona. */
function testar() {
  var d = function (n) { return Utilities.formatDate(new Date(Date.now() + n * 864e5), 'America/Sao_Paulo', 'yyyy-MM-dd'); };
  Logger.log(JSON.stringify(consultar({de: 'GRU', para: 'LIS', ida: d(60), volta: d(68), adultos: '1'})));
}

function consultar(p) {
  var q = validar(p);
  if (!q) return {ok: false, erro: 'pedido'};
  var cache = CacheService.getScriptCache(), tfs = montarTfs(q), chave = 'v1' + tfs, pronto = cache.get(chave);
  if (pronto) return JSON.parse(pronto);
  if (cache.get('pausa')) return {ok: false, erro: 'pausa'};
  if (!permitido(cache)) return {ok: false, erro: 'robots'};
  if (!contar()) return {ok: false, erro: 'limite'};
  var url = 'https://www.google.com' + PAGINA + '?tfs=' + encodeURIComponent(tfs) + '&hl=pt-BR&gl=BR&curr=BRL';
  var resp = UrlFetchApp.fetch(url, {muteHttpExceptions: true, followRedirects: false});
  if (resp.getResponseCode() !== 200) { cache.put('pausa', '1', SEIS_HORAS); return {ok: false, erro: 'recusado'}; }
  var voos = lerVoos(resp.getContentText());
  if (!voos) return {ok: false, erro: 'formato'};
  // página vazia não quer dizer "sem voos": o Google costuma mandar a página sem os dados
  if (!voos.length) return {ok: false, erro: 'incompleto'};
  var r = {ok: true, em: Date.now(), voos: voos.slice(0, 8)};
  cache.put(chave, JSON.stringify(r), SEIS_HORAS);
  return r;
}

function validar(p) {
  var iata = /^[A-Z]{3}$/, data = /^\d{4}-\d{2}-\d{2}$/, a = Number(p.adultos || 1), c = Number(p.criancas || 0);
  if (!iata.test(p.de) || !iata.test(p.para) || p.de === p.para || !data.test(p.ida)) return null;
  if (p.volta && (!data.test(p.volta) || p.volta < p.ida)) return null;
  if (p.cia && !/^[A-Z0-9]{2}$/.test(p.cia)) return null;
  if (!Number.isInteger(a) || !Number.isInteger(c) || a < 1 || c < 0 || a + c > 9) return null;
  return {de: p.de, para: p.para, ida: p.ida, volta: p.volta || '', cia: p.cia || '', direto: p.direto === '1', a: a, c: c};
}

/** O endereço da busca vai codificado no parâmetro tfs (protobuf em base64). */
function montarTfs(q) {
  function vi(n) { return n > 127 ? [n & 127 | 128].concat(vi(n >> 7)) : [n]; }
  function num(k, v) { return vi(k << 3).concat(vi(v)); }
  function bloco(k, v) { var b = typeof v === 'string' ? v.split('').map(function (c) { return c.charCodeAt(0); }) : v; return vi(k << 3 | 2).concat(vi(b.length), b); }
  function perna(d, de, para) {
    return bloco(3, bloco(2, d).concat(q.direto ? num(5, 0) : [], q.cia ? bloco(6, q.cia) : [], bloco(13, bloco(2, de)), bloco(14, bloco(2, para))));
  }
  var gente = []; for (var i = 0; i < q.a; i++) gente.push(1); for (i = 0; i < q.c; i++) gente.push(2);
  var m = perna(q.ida, q.de, q.para).concat(q.volta ? perna(q.volta, q.para, q.de) : [], bloco(8, gente), num(9, 1), num(19, q.volta ? 1 : 2));
  return Utilities.base64EncodeWebSafe(m.map(function (b) { return b > 127 ? b - 256 : b; }));
}

/** Voos de ida, com o preço total (ida e volta quando houver), do menor para o maior. null = página mudou. */
function lerVoos(html) {
  var i = html.indexOf("AF_initDataCallback({key: 'ds:1'"); if (i < 0) return null;
  i = html.indexOf('data:', i); var f = html.indexOf(', sideChannel', i); if (i < 0 || f < 0) return null;
  var d; try { d = JSON.parse(html.slice(i + 5, f)); } catch (x) { return null; }
  var o = [], vistos = 0;
  [2, 3].forEach(function (n) {
    ((d[n] && d[n][0]) || []).forEach(function (it) {
      vistos++;
      try {
        var v = it[0], p = it[1][0][it[1][0].length - 1], s = v[2], u = s[s.length - 1];
        if (!(typeof p === 'number' && p > 0)) return;
        o.push({p: p, cias: v[1].slice(0, 4), sai: quando(s[0][20], s[0][8]), chega: quando(u[21], u[10]), esc: s.length - 1, n: s.map(function (g) { return g[22][0] + g[22][1]; }).join(', ')});
      } catch (x) {}
    });
  });
  if (vistos && !o.length) return null;
  return o.sort(function (a, b) { return a.p - b.p; });
}
function dois(n) { return (n < 10 ? '0' : '') + n; }
function quando(d, h) { h = h || []; return d[0] + '-' + dois(d[1]) + '-' + dois(d[2]) + 'T' + dois(h[0] || 0) + ':' + dois(h[1] || 0); }

/** Respeita o robots.txt: se o Google passar a proibir a página, a ponte para sozinha. */
function permitido(cache) {
  var v = cache.get('robots'); if (v) return v === 'sim';
  var r = UrlFetchApp.fetch('https://www.google.com/robots.txt', {muteHttpExceptions: true}), ok = r.getResponseCode() === 200 && liberado(r.getContentText(), PAGINA + '?tfs=x');
  cache.put('robots', ok ? 'sim' : 'nao', SEIS_HORAS);
  return ok;
}
function liberado(txt, alvo) {
  var regras = [], nosso = false, lendoNomes = false;
  txt.split('\n').forEach(function (l) {
    var m = /^\s*([a-z-]+)\s*:\s*([^#]*)/i.exec(l); if (!m) return;
    var k = m[1].toLowerCase(), v = m[2].trim();
    if (k === 'user-agent') { if (!lendoNomes) nosso = false; lendoNomes = true; if (v === '*') nosso = true; return; }
    lendoNomes = false;
    if (nosso && v && (k === 'disallow' || k === 'allow')) regras.push([k, v]);
  });
  var melhor = null;
  regras.forEach(function (r) {
    var re = new RegExp('^' + r[1].replace(/[.+?^{}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\$(?!$)/g, '\\$'));
    if (re.test(alvo) && (!melhor || r[1].length > melhor[1].length || (r[1].length === melhor[1].length && r[0] === 'allow'))) melhor = r;
  });
  return !melhor || melhor[0] === 'allow';
}

function contar() {
  var trava = LockService.getScriptLock(); trava.waitLock(5000);
  try {
    var ps = PropertiesService.getScriptProperties(), hoje = Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyy-MM-dd'), u = (ps.getProperty('uso') || '').split(' '), n = u[0] === hoje ? Number(u[1]) : 0;
    if (n >= LIMITE_DIARIO) return false;
    ps.setProperty('uso', hoje + ' ' + (n + 1)); return true;
  } finally { trava.releaseLock(); }
}
