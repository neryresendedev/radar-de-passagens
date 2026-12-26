// Gera a versão para site (sem Claude) a partir do index.html:  node montar-site.js
const fs = require('fs'), path = require('path'), {chromium} = require('playwright');
const de = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8'), out = path.resolve(process.argv[2] || path.join(__dirname, 'site'));
const troca = (s, a, b) => { if (s.split(a).length !== 2) throw new Error('trecho não encontrado: ' + a); return s.replace(a, () => b); };
let s = de.replace(/<meta name="claude:[^>]*>\n?/g, '');
s = troca(s, '<title>cademeuvoo: passagens aéreas mais baratas</title>', `<title>cademeuvoo: passagens aéreas mais baratas</title>
<meta name="description" content="Compare os próximos 12 meses e descubra quando a passagem aérea fica mais barata.">
<meta name="robots" content="noindex"><!-- fase de teste: fora do Google; apagar ao lançar -->
<link rel="icon" href="icone.png"><link rel="apple-touch-icon" href="icone.png"><meta name="apple-mobile-web-app-title" content="cademeuvoo">`);
s = troca(s, '</div></section></main>', `<p style="margin-top:32px;color:var(--mute);font-size:14px">Site independente, sem vínculo com Kiwi.com, LATAM, Azul, Gol, Google ou Airbnb. Não vendemos passagens: a compra e o preço final são no site escolhido. Suas buscas vão para a Kiwi.com, que fornece os preços; as rotas salvas ficam só neste navegador.</p></div></section></main>`);
// endereço da ponte da Aviasales (ponte/Codigo.gs implantado); sem o arquivo, a segunda fonte fica desligada
const arq = path.join(__dirname, 'ponte.txt'), ponte = fs.existsSync(arq) ? fs.readFileSync(arq, 'utf8').trim() : '';
if (ponte && !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(ponte)) throw new Error('ponte.txt: use o endereço que termina em /exec');
s = troca(s, "const AVIA=''", `const AVIA='${ponte}'`);
if (ponte) s = troca(troca(s, 'sem vínculo com Kiwi.com, LATAM', 'sem vínculo societário com Kiwi.com, Aviasales, LATAM'), 'Suas buscas vão para a Kiwi.com, que fornece os preços;', 'Suas buscas vão para a Kiwi.com e, por um serviço nosso no Google, para a Aviasales, que fornecem os preços;');
// WhatsApp da empresa parceira, só números com 55 e DDD; sem o arquivo, a cotação com pontos fica desligada
const arz = path.join(__dirname, 'whatsapp.txt'), zap = process.env.ZAP || (fs.existsSync(arz) ? fs.readFileSync(arz, 'utf8').trim() : '');
if (zap && zap !== 'demo' && !/^55\d{10,11}$/.test(zap)) throw new Error('whatsapp.txt: use só números, como 5534999999999');
s = troca(s, "const ZAP=''", `const ZAP='${zap}'`);
s = troca(s, "const VIA=''", "const VIA='latam.html'");
fs.mkdirSync(out, {recursive: true}); fs.writeFileSync(path.join(out, 'index.html'), s);
fs.copyFileSync(path.join(__dirname, 'latam.html'), path.join(out, 'latam.html'));
(async () => {
  const b = await chromium.launch(), p = await b.newPage({viewport: {width: 180, height: 180}});
  const svg = de.slice(de.indexOf('<svg'), de.indexOf('</svg>') + 6);
  await p.setContent(`<body style="margin:0;background:#ffcd00;color:#16171a;display:grid;place-items:center;height:180px"><style>svg{width:140px!important;height:140px!important}</style>${svg}</body>`);
  await p.screenshot({path: path.join(out, 'icone.png')}); await b.close();
})();
