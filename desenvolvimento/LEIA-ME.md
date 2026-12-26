# Desenvolvimento

- `index.html`: fonte do Radar. Edite aqui, não no `index.html` da raiz.
- `node montar-site.js` gera a versão de teste em `site/`; `node montar-site.js ..` atualiza a raiz, que é o que o GitHub Pages publica.
- `node --test tests/*.test.js` roda os testes (precisa do Playwright; rode `node montar-site.js` antes).
