# Mockoon — streams WebSocket Binance Spot

O ambiente `candlelab-docs/docs/mockoon/binance-spot-streams.json` simula três streams nativos de BTCUSDT, com mensagens no formato Binance Spot. Requer Mockoon/CLI 9 ou superior. Validado com Mockoon CLI 9.11.0 e Node.js 24.

Todos os dados são **sintéticos**. O ambiente usa os preços da primeira observação do tutorial 07 como referência fixa e gera quantidades, identificadores e timestamps para testes. Não é uma conexão à Binance e não reproduz as 66 observações de `scalping-data-01.json`.

## Iniciar

Na pasta `candlelab-docs`:

```bash
mockoon-cli start \
  --data docs/mockoon/binance-spot-streams.json \
  --disable-log-to-file \
  --disable-admin-api
```

O ambiente usa `127.0.0.1:3004`. Também pode ser incluído no comando dos demais ambientes:

```bash
mockoon-cli start \
  --data docs/mockoon/open-interest.json docs/mockoon/analyst-price-target.json docs/mockoon/scalping.json docs/mockoon/binance-spot-streams.json \
  --disable-log-to-file \
  --disable-admin-api
```

## Rotas

| Protocolo | URL | Conteúdo |
| --- | --- | --- |
| WebSocket | `ws://127.0.0.1:3004/ws/btcusdt@bookTicker` | Melhor bid/ask e suas quantidades: `u`, `s`, `b`, `B`, `a`, `A` |
| WebSocket | `ws://127.0.0.1:3004/ws/btcusdt@depth` | Atualização incremental: `e`, `E`, `s`, `U`, `u`, `b`, `a` |
| WebSocket | `ws://127.0.0.1:3004/ws/btcusdt@aggTrade` | Negócio agregado: `e`, `E`, `s`, `a`, `p`, `q`, `f`, `l`, `T`, `m`, `M` |
| HTTP | `http://127.0.0.1:3004/api/v3/depth?symbol=BTCUSDT&limit=100` | Snapshot do livro com `lastUpdateId`, `bids` e `asks` |
| HTTP | `http://127.0.0.1:3004/v1/mock-info` | Identificação explícita de fonte sintética |

Conecte diretamente às URLs WebSocket. Não é necessário enviar uma mensagem para começar a receber eventos. O modo é **Broadcast Streaming**, com intervalo de 1000 ms: clientes da mesma rota recebem as mesmas atualizações.

## Comportamento dos dados

- Bid fixo em `94922.26` e ask fixo em `94927.26`, em USDT. As quantidades do topo do livro alternam entre `0.01` e `0.02` BTC.
- IDs de cada stream são crescentes e independentes. Os contadores são globais ao ambiente e reiniciam ao reiniciar o servidor. Não há sincronização atômica entre as três rotas.
- Os eventos de depth usam `U = u`; as quantidades são valores absolutos que substituem o nível, não deltas para somar. O snapshot HTTP usa o contador do depth e fornece o estado correspondente. Outros símbolos retornam HTTP 400. O parâmetro `limit` não muda o livro simplificado de um nível por lado.
- Os negócios alternam compra agressora de `0.006` BTC no ask (`m=false`) e venda agressora de `0.004` BTC no bid (`m=true`). Uma janela com pares completos produz o fluxo ilustrativo `(compras - vendas) / (compras + vendas) = 0.2`. Esta é uma regra do mock, não um campo calculado pela Binance.
- Timestamps `E` e `T` usam o relógio atual em milissegundos; preços e quantidades são strings decimais. O bookTicker Spot mantém seu formato sem timestamp adicional.

Este ambiente testa recepção e interpretação de mensagens. Não implementa o protocolo completo da Binance: não há `/ws` com `SUBSCRIBE`/`UNSUBSCRIBE`, streams combinados `/stream`, sufixo `@depth@100ms`, restrições de conexão da exchange nem motor de casamento de ordens. A conexão pode ser encerrada e reaberta pelo cliente.

O mock HTTP existente `/v1/scalping` continua separado. O CandleLab agora oferece coleta oficial e mock pelo modal de Scalping, com persistência e cobertura exata. Consulte o [guia do coletor](scalping_mockoon.md#carregar-dados-das-apis-spot-pelo-formulário).

## Validar

Com Node.js 22 ou superior, na pasta `candlelab-web`:

```bash
node scripts/validate-mockoon-binance-streams.cjs
```

Para outra porta:

```bash
MOCKOON_SPOT_BASE_URL=http://127.0.0.1:3304 node scripts/validate-mockoon-binance-streams.cjs
```

O validador usa conexões WebSocket reais, recebe quatro mensagens de cada stream e verifica os tipos JSON, progressão dos IDs, correspondência entre trade e lado agressor, fluxo sintético, snapshot e aplicação das atualizações no livro. Também verifica a rejeição de símbolo não suportado.

Referências: [WebSockets do Mockoon](https://mockoon.com/docs/latest/api-endpoints/websockets/) e [streams oficiais Binance Spot](https://developers.binance.com/docs/binance-spot-api-docs/web-socket-streams).


## Testar REST e WebSocket juntos

O ambiente `scalping.json` agora inclui os três streams e os endpoints REST `bookTicker`, `depth` e `aggTrades`, compartilhando estado na porta **3003**. Para testes integrados, utilize as URLs REST e WebSocket desse mesmo ambiente, conforme o [guia de Scalping](scalping_mockoon.md#simulação-binance-spot-rest-e-websocket).

O ambiente separado descrito neste documento, na porta **3004**, continua disponível e não compartilha contadores ou histórico com a porta 3003.
