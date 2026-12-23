# Gestão de frotas

Registro de viagens e abastecimentos, gestão de veículos e exportação de dados operacionais.

**Estado:** Aplicação em evolução.

## Tecnologias

TypeScript, Deno, Hono, MongoDB.

## Como o projeto está organizado

- [`src/server.ts`](src/server.ts)
- [`src/db.ts`](src/db.ts)
- [`public/js/app.js`](public/js/app.js)

## Exploração e execução

Dependências e comandos estão definidos em [`deno.json`](deno.json), [`flake.nix`](flake.nix).

As instruções técnicas anteriores foram preservadas em [Documentação anterior](https://github.com/GabeMCM/GestaoDeFrota/blob/aa39ab0cae7a4cb89e1cd38a1819c1659bbff015/README.md). Elas podem conter referências específicas do ambiente original.

Esta apresentação foi preparada a partir de leitura estática do código. A execução, as integrações externas e os testes da aplicação não foram validados nesta revisão.

## Escopo e limitações

Modo de demonstração em memória e acessos padrão devem ser separados da operação real.
