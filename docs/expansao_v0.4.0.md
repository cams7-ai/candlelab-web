# Estado atual

Estado atual: [fechamento das pendências 0.4.0](fechamento_pendencias_v0.4.0.md).

Veja a [entrega consolidada](entrega_consolidada_v0.4.0.md). As contagens e pendências abaixo são históricas.

# Frontend 0.4.0 — primeira etapa da expansão

Registro histórico desta etapa. O [estado atual com análise independente e exportação de séries](saidas_exportacao_v0.4.0.md) substitui as contagens e pendências abaixo.

Registro histórico da primeira etapa (51 itens/24 cálculos). A [continuação com ordens stop](ordens_stop_v0.4.0.md) atualiza o catálogo para 58 itens/25 cálculos e a lista de pendências.

Data: 24/11/2026.

O catálogo passa a ter 51 itens, incluindo 12 estratégias `TV_*@1` das fichas 05, 07, 08, 09, 11, 12, 13, 14, 18, 19, 20 e 22. Formulários, configurações salvas, parâmetros por processamento e combinações livres usam o contrato da API. As versões anteriores permanecem disponíveis.

O campo **Aquecimento (candles)** usa 240 por padrão. Os cálculos são atualizados desde a primeira barra, mas não geram entradas durante esse período. Um dataset menor pode concluir sem operações. Cada indicador também preserva seu aquecimento próprio.

K e D do Estocástico compartilham painel de 0 a 100; limiares repetidos entre séries do mesmo painel aparecem uma vez. MACD mostra linhas e histograma juntos. Os metadados são persistidos pela API e continuam funcionando após recarga.

## Validação

- 198 testes passaram, dois live da etapa anterior ignorados por padrão.
- TypeScript, Prettier e builds conectado/demo aprovados.
- Fluxos Estocástico/MACD em Chrome real, com API/worker e MongoDB/Redis reais, 865 candles importados pela interface, recarga, 865 pontos de indicador por run, zoom, troca pelo teclado e viewports de 1440/390 px.
- [Estocástico desktop](evidencias_expansao_v0.4.0/TV_STOCHASTIC_SLOW-1440.png).
- [Estocástico celular](evidencias_expansao_v0.4.0/TV_STOCHASTIC_SLOW-390.png).
- [MACD desktop](evidencias_expansao_v0.4.0/TV_MACD-1440.png).
- [MACD celular](evidencias_expansao_v0.4.0/TV_MACD-390.png).
- [Resultados dos fluxos](evidencias_expansao_v0.4.0/results.json).

O roteiro reproduzível é `scripts/validate-report-expansion.cjs`. Requer `CANDLELAB_VISUAL_TEST=1`, Playwright externo em `PLAYWRIGHT_MODULE_PATH`, Chrome local, API/worker de teste na porta 18004 e frontend conectado na 15175. O banco deve ser exclusivo e descartável. O roteiro cria dados de teste e fecha seu Chrome, mas não administra servidores nem remove o banco. A tarefa encerrou seus processos e removeu somente o banco que criou.

A estrutura de execução e limpeza é a mesma descrita na [validação visual da 0.4.0](validacao_visual_v0.4.0.md#reprodução). Para indicar outro anexo, usar `CANDLELAB_VISUAL_FIXTURE`; para escolher a saída, `CANDLELAB_VISUAL_OUTPUT`.

## Catálogo demo e limites

`src/mocks/reportCatalog.ts` é exportado pelo script da API `scripts/export_report_demo_catalog.py`. Mantém schemas, padrões, disponibilidade de composição e metadados dos IDs novos, além do catálogo técnico de 24 cálculos. Não se editam os schemas manualmente.

O modo demo continua sem motor financeiro e sem cálculo real dos indicadores novos; algumas séries novas só aparecem no modo conectado. Esta entrega não oferece ainda um seletor independente dos 127 indicadores nem todas as 23 estratégias.

Veja o [escopo numérico, execução e lista de implementações restantes](../../candlelab-api/docs/expansao_v0.4.0.md). Em particular, as novas regras usam a política de mercado da aplicação, sem prometer os mesmos resultados do backtest documental com slippage, alocação e encerramentos diferentes.
