# Desenvolvimento

- `index.html`: fonte do cademeuvoo. Edite aqui, não no `index.html` da raiz.
- `node montar-site.js` gera a versão de teste em `site/`; `node montar-site.js ..` atualiza a raiz, que é o que o GitHub Pages publica.
- `node --test tests/*.test.js` roda os testes (precisa do Playwright; rode `node montar-site.js` antes).
- `ponte.txt` (opcional) guarda o endereço da ponte da Aviasales; veja `../ponte/LEIA-ME.md`. Sem ele, a segunda fonte fica desligada.
- `whatsapp.txt` (opcional) guarda o número da empresa parceira, só números com 55 e DDD. Sem ele, a cotação com pontos não aparece. `ZAP=demo node montar-site.js` monta uma prévia em que a pessoa escolhe o contato.
