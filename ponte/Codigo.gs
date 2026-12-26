/**
 * Ponte entre o Radar de passagens e a Aviasales (Travelpayouts). Roda no Google Apps Script.
 * Existe para o token não aparecer no site. Configure em: Configurações do projeto > Propriedades do script
 *   TOKEN     = token da API da Travelpayouts (secreto)
 *   MARCADOR  = ID da conta, que identifica as comissões (opcional)
 * Só aceita rota e datas, só consulta a Aviasales e nunca devolve o token.
 */
var API = 'https://api.travelpayouts.com/aviasales/v3/';
var MEIA_HORA = 1800;

function doGet(e) {
  var r;
  try { r = consultar((e && e.parameter) || {}); } catch (x) { r = {ok: false, erro: 'interno'}; }
  return ContentService.createTextOutput(JSON.stringify(r)).setMimeType(ContentService.MimeType.JSON);
}

/** Rode uma vez no editor para autorizar e conferir. Deve mostrar "Funcionou". */
function testar() {
  var r = consultar({de: 'SAO', para: 'LIS', nmin: '5', nmax: '12'});
  Logger.log(r.ok ? 'Funcionou: ' + r.voos.length + ' preços encontrados.' : r.erro === 'token' ? 'O TOKEN está faltando ou errado nas Propriedades do script.' : 'Não funcionou: ' + r.erro);
}

function consultar(p) {
  var caminho = montar(p);
  if (!caminho) return {ok: false, erro: 'pedido'};
  var cache = CacheService.getScriptCache(), pronto = cache.get(caminho);
  if (pronto) return JSON.parse(pronto);
  var ps = PropertiesService.getScriptProperties(), token = (ps.getProperty('TOKEN') || '').trim(), marca = (ps.getProperty('MARCADOR') || '').trim();
  if (!token) return {ok: false, erro: 'token'};
  var resp = UrlFetchApp.fetch(API + caminho, {headers: {'X-Access-Token': token}, muteHttpExceptions: true}), c = resp.getResponseCode();
  if (c === 401 || c === 403) return {ok: false, erro: 'token'};
  if (c !== 200) return {ok: false, erro: c === 429 ? 'limite' : 'fonte'};
  var j = JSON.parse(resp.getContentText());
  if (!j.success) return {ok: false, erro: 'fonte'};
  marca = /^\d+$/.test(marca) ? marca : '';
  var d = j.data || [], lista = Array.isArray(d) ? d : Object.keys(d).map(function (k) { return d[k]; });
  var r = {ok: true, comissao: !!marca, voos: lista.map(function (x) { return resumir(x, marca); }).filter(Boolean).sort(function (a, b) { return a.p - b.p; }).slice(0, 12)};
  cache.put(caminho, JSON.stringify(r), MEIA_HORA);
  return r;
}

/** Transforma o pedido do site no endereço da API. null = pedido inválido. */
function montar(p) {
  var iata = /^[A-Z]{3}$/, data = /^\d{4}-\d{2}-\d{2}$/, noite = /^\d{1,2}$/;
  if (!iata.test(p.de) || !iata.test(p.para) || p.de === p.para) return null;
  var fim = '&origin=' + p.de + '&destination=' + p.para + '&currency=brl&market=br' + (p.direto === '1' ? '&direct=true' : '');
  if (p.ida) {
    if (!data.test(p.ida) || (p.volta && (!data.test(p.volta) || p.volta < p.ida))) return null;
    return 'prices_for_dates?sorting=price&limit=5&departure_at=' + p.ida + (p.volta ? '&return_at=' + p.volta + '&one_way=false' : '&one_way=true') + fim;
  }
  if (!p.nmin && !p.nmax) return 'grouped_prices?group_by=month' + fim;
  if (!noite.test(p.nmin) || !noite.test(p.nmax) || +p.nmin > +p.nmax) return null;
  return 'grouped_prices?group_by=month&min_trip_duration=' + p.nmin + '&max_trip_duration=' + p.nmax + fim;
}

function resumir(x, marca) {
  if (!(x.price > 0) || !x.departure_at || !/^\/search\/[^\s"'<>]+$/.test(x.link || '')) return null;
  var v = /[?&]search_date=(\d{2})(\d{2})(\d{4})/.exec(x.link);
  return {p: x.price, cia: x.airline, de: x.origin_airport, para: x.destination_airport, sai: x.departure_at, volta: x.return_at || '', esc: x.transfers || 0, escv: x.return_transfers || 0,
    visto: v ? v[3] + '-' + v[2] + '-' + v[1] : '', url: 'https://www.aviasales.com' + x.link + (marca ? '&marker=' + marca : '')};
}
