# Ponte da Aviasales

O site é público, então o token da Travelpayouts não pode ficar nele. Esta ponte, no Google Apps Script, guarda o token e devolve só os preços.

## Instalar
1. Em [script.google.com](https://script.google.com), crie um projeto e troque o conteúdo de `Código.gs` pelo de `Codigo.gs`.
2. Em **Configurações do projeto > Propriedades do script**, crie `TOKEN` (secreto) e `MARCADOR` (ID da conta).
3. No editor, execute `testar`, autorize e confira se o registro mostra "Funcionou".
4. **Implantar > Nova implantação > App da Web**. Executar como: **você**. Quem pode acessar: **qualquer pessoa**.
5. Copie o endereço que termina em `/exec` para `desenvolvimento/ponte.txt` e rode `node montar-site.js ..` dentro de `desenvolvimento`.

Nunca escreva o token no código nem neste repositório.

## Limites conhecidos
- Os preços vêm de buscas recentes de outras pessoas; não são ao vivo e valem por adulto.
- Cidades do interior quase não têm dados. Por isso o cademeuvoo mostra também o preço saindo de São Paulo.
- Sem a ponte, ou se ela falhar, a seção some e o cademeuvoo segue só com a Kiwi.
