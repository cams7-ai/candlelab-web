# Correções e validação integrada da 0.4.0

Data: 24/11/2026. Complemento à entrega estrutural, mantendo a versão do aplicativo 0.4.0. Consulte também o [estado consolidado](estado_v0.4.0.md), incluindo a aceitação posterior do anexo de 865 candles na API.

## Catálogo e configurações

O frontend conectado recebe os 39 itens da API. Foram acrescentadas versões `@2` corrigidas para recuperação Bollinger, Mean Reversion, RSI+Bollinger, confirmação de ranking e Momentum+Ranking. Os IDs `@1` permanecem históricos e seus avisos são apresentados nas limitações. Não há troca automática da versão em configurações salvas ou runs.

O catálogo demo foi atualizado com snapshots dos cinco itens novos e das limitações históricas, incluindo componentes das receitas e compatibilidade do filtro de ranking. O demo continua ilustrativo e não calcula resultados financeiros.

O formulário de combinações reconhece o requisito de dataset BTCUSDT para as duas versões do filtro de ranking. O teste de importação, salvamento e reabertura de JSON auxiliar cobre `@1` e `@2`.

## Resultados

- Suíte usual: **195 testes passaram; dois testes live foram ignorados por padrão**, em 22 arquivos.
- Suíte live executada explicitamente: **dois testes passaram**, usando os componentes reais `NewRun` e `SessionDetail`, cliente HTTP real, API Uvicorn em processo separado, worker em processo separado e MongoDB/Redis reais.
- As duas execuções integradas usaram `MEAN_REVERSION@2` e `MOMENTUM_RANKING@2`, candles sintéticos importados por HTTP e sessões novas no banco isolado da tarefa.
- Foram verificados seleção da versão, criação do processamento, conclusão pelo worker, retorno de todas as séries, metadados de apresentação e bloqueio da compra de BTC sem liquidez mínima (`rank: null`, zero compras).
- TypeScript, Prettier e builds conectado/demo aprovados. Os builds usaram `--configLoader runner` e saídas isoladas em `/tmp`, sem publicação ou substituição de um `dist` existente.
- A suíte real da API também passou: três testes de integração com MongoDB 7.0.16 e Redis 7.4.2, além dos 549 testes sem integração externa.

## Reproduzir o teste live

É necessário iniciar API e worker de teste apontando ambos para **um banco novo e isolado**. A API de teste deve atender em `127.0.0.1:18004`. O teste verifica essa porta para evitar atingir o endpoint padrão por engano. Não usar o banco da aplicação.

Com os dois processos e MongoDB/Redis disponíveis:

```bash
VITE_API_BASE_URL=http://127.0.0.1:18004 CANDLELAB_LIVE_API=1 \
  yarn vitest run src/test/liveApi.test.tsx
```

`liveApi.test.tsx` usa passthrough no MSW para o endpoint real. O gráfico é substituído por um componente de teste que verifica recebimento das séries/metadados; os demais componentes do fluxo permanecem reais. O harness desta execução removeu apenas seu banco `candlelab_validation_v040_<UUID>` após encerrar API e worker. Ao reproduzir manualmente, o responsável pelo ambiente deve limpar somente o banco de teste que criou.

## Limite visual da etapa inicial

Na etapa inicial, foi tentada a descoberta de um navegador pela ferramenta de inspeção. Ela retornou `The browser access host is unavailable`, sem navegador acessível. Portanto, **não houve inspeção visual real ou validação de canvas em navegador**. Os dois testes live comprovam integração funcional dos componentes via jsdom com o backend real; não substituem a inspeção visual. Essa verificação foi realizada posteriormente com Chrome e Playwright locais; veja [validação visual concluída](validacao_visual_v0.4.0.md).

Não foram alterados serviços Docker existentes nem dados do banco principal. Redis usou chaves próprias nos testes de cache; as entradas de cache de candles do fluxo HTTP têm TTL normal. Nenhuma ordem foi enviada a exchanges.
