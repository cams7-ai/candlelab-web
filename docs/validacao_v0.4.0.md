# Validação 0.4.0

Data: 24/11/2026. Escopo: migração estrutural da apresentação e manutenção dos recursos existentes. Preparação isolada em `/tmp/candlelab-v040/web`, usando as dependências locais já instaladas. Não houve novas dependências.

## Estado atual

A integração com serviços reais foi aprovada posteriormente. Consulte [estado consolidado](estado_v0.4.0.md) e [validação integrada](validacao_integrada_v0.4.0.md). Os números e limites da seção inicial abaixo registram a primeira etapa da migração.

## Resultado da migração inicial

- Vitest: **194 testes passaram em 21 arquivos**.
- TypeScript: aprovado com `tsc --noEmit`.
- Build conectado à API: aprovado.
- Build demonstração: aprovado.
- Prettier: aprovado para os arquivos do comando `format:check` do projeto.
- Novos testes verificam apresentação de indicador desconhecido por metadados, painel compartilhado explícito, histograma sem dependência do nome e compatibilidade das chaves históricas.
- A falha anterior de contagem de observações auxiliares foi corrigida: o detalhe mostra somente o resumo, preservando a ocultação do JSON bruto no detalhe, na comparação e no PDF. Os testes dos dois comportamentos passaram conjuntamente.

## Comandos e ambiente

Vitest usou configuração temporária equivalente à do projeto (jsdom, JSX automático, mesmo setup e restoreMocks), com raiz na cópia e cache em `/tmp`. Isso evita escrever no diretório compartilhado de dependências, disponível somente para leitura durante a preparação.

Os builds usaram os mesmos modos e configuração de produção do projeto, com `--configLoader runner` e saídas separadas em `/tmp/candlelab-v040-build-real` e `/tmp/candlelab-v040-build-demo`. TypeScript foi verificado separadamente. Não foram copiados builds gerados ao repositório nem publicados sites.

Para desenvolvimento normal, os comandos do projeto continuam sendo:

```bash
yarn test
yarn build
yarn build:demo
yarn format:check
```

## Limites

Os testes gráficos usam mocks da biblioteca de gráficos. Na etapa inicial registrada acima, não houve inspeção visual em navegador nem validação conjunta com MongoDB/Redis reais. A integração funcional real foi aprovada depois; a inspeção visual foi concluída posteriormente com Playwright e Chrome locais, conforme o [relatório visual](validacao_visual_v0.4.0.md). O modo demo permanece ilustrativo, sem motor financeiro no navegador. Esta versão não apresenta um seletor independente dos 127 indicadores ou as 23 estratégias completas.

## Validação posterior das correções

A integração funcional com API/worker e MongoDB/Redis reais foi executada depois da validação estrutural inicial. Veja [resultados atualizados e limite de inspeção visual](validacao_integrada_v0.4.0.md).
