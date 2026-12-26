# Preço automático do Google Flights (experimento)

**Situação: desligado.** O site funciona no modo de anotar o preço.

- `Codigo.gs`: ponte em Google Apps Script que lê `/travel/flights` e devolve os preços em JSON.
- O Radar já sabe usar a ponte: basta pôr o endereço dela em `desenvolvimento/ponte.txt` e rodar `node montar-site.js ..` dentro de `desenvolvimento`.

## O que os testes mostraram (26/12/2026)

Consultas simples, sem se passar por navegador, a `/travel/flights` (endereço que o robots.txt permite):

| Resultado | Consultas |
|---|---|
| Preços completos | 2 |
| Página vazia, sem dados ou sem preço | 15 |
| Bloqueada como robô (`/sorry`) | 1 |
| **Total** | **18** |

Bibliotecas como a Fast-Flights se passam pelo Chrome. Não fizemos isso: seria contornar a proteção do Google.

A resposta esperada pelo Radar é `{ok: true, em, voos: [{p, cias, sai, chega, esc, n}]}`. Uma fonte autorizada pode ocupar o lugar da ponte sem mudar a tela.
