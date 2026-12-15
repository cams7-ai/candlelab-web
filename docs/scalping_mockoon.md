# Fonte de Scalping — demonstração do tutorial 07

O Novo processamento de `SCALPING@1` apresenta **Fonte de Scalping**, com seleção da biblioteca e botão **Carregar fonte**. O modal oferece **Demonstração** e **Enviar JSON**. Os dados selecionados continuam no contrato `parameters.auxiliary_json`; o nome da fonte acompanha o processamento no metadado auxiliar já existente. Carregar uma fonte não inicia o processamento.

## Configurar

1. Importe no Mockoon o ambiente `candlelab-docs/docs/mockoon/scalping.json`.
2. Inicie o ambiente na porta 3003. A rota é `GET /v1/scalping`.
3. Configure na API e reinicie o serviço:

   ```dotenv
   CANDLELAB_SCALPING_MOCK_URL=http://127.0.0.1:3003/v1/scalping
   ```

   Se a API estiver em um contêiner, utilize o endereço pelo qual ela alcança o Mockoon no host, em vez do loopback do contêiner.

4. Importe `tutorial_estrategias_cripto_candles/data/scalping-binance-klines.json` como BTCUSDT/1h e crie uma sessão com esse dataset.
5. Em **Novo processamento → Scalping → Carregar fonte → Demonstração**, clique em **Carregar dados de demonstração**.

A alternativa **Enviar JSON** aceita diretamente `scalping-data-01.json`, sem precisar executar o Mockoon.

## Dados e persistência

A rota devolve exatamente as 66 observações originais de `scalping-data-01.json`, sem alterar timestamps, preços, fluxo ou capacidade. São dados sintéticos, sem origem Binance. A interface identifica **Demonstração ativa**, e a biblioteca da API registra a origem `MOCK_SCALPING@1`, o indicador de dados sintéticos e a proveniência do tutorial.

`POST /api/v1/external-sources/scalping-mock`, com `dataset_id`, consulta o endpoint configurado no servidor, valida campos, instrumento, intervalo e cobertura e publica o snapshot imutável na biblioteca existente. Importações JSON usam `POST /api/v1/external-sources` com `indicator_id=SCALPING@1`, `symbol`, `currency`, `name`, `source` e `snapshot_json`. Fontes idênticas são deduplicadas pela identidade e conteúdo, como nas demais fontes externas. Não há nova coleção nem mudança no motor de ordens.

Cada observação deve ter `open_time_ms`, `bid`, `ask`, `flow` e `capacity_base`. Exige-se uma observação por abertura do dataset, em ordem e sem lacunas. Valores decimais permanecem strings. A API valida definitivamente a estrutura e, ao executar, a cobertura exata dos candles. O arquivo é limitado a 8 MiB e 100000 observações. Falhas e cancelamentos preservam a seleção anterior.

O mock é fixo para o exemplo 07. Ele não gera observações para períodos arbitrários e o resultado do simulador não é garantido igual ao retorno didático do gráfico. Não há consulta oficial de livro histórico ou aquisição de dados reais implementada nesse fluxo.


## Simulação Binance Spot REST e WebSocket

O mesmo `scalping.json` também oferece estes endpoints sintéticos na porta 3003, com formatos compatíveis com o subconjunto documentado da API Binance Spot:

| Endpoint REST | Resposta |
| --- | --- |
| `GET /api/v3/ticker/bookTicker?symbol=BTCUSDT` | `symbol`, `bidPrice`, `bidQty`, `askPrice`, `askQty` |
| `GET /api/v3/depth?symbol=BTCUSDT&limit=100` | `lastUpdateId`, `bids`, `asks` |
| `GET /api/v3/aggTrades?symbol=BTCUSDT&limit=500` | Array de negócios com `a`, `p`, `q`, `f`, `l`, `T`, `m`, `M` |

Os streams correspondentes estão no **mesmo ambiente**, compartilhando estado:

```text
ws://127.0.0.1:3003/ws/btcusdt@bookTicker
ws://127.0.0.1:3003/ws/btcusdt@depth
ws://127.0.0.1:3003/ws/btcusdt@aggTrade
```

Inicie o ambiente a partir de `candlelab-docs`:

```bash
mockoon-cli start \
  --data docs/mockoon/scalping.json \
  --disable-log-to-file \
  --disable-admin-api
```

O snapshot REST de depth e o stream de depth usam o mesmo contador de atualizações. bookTicker REST e WebSocket leem esse mesmo estado de preços e quantidades. Os streams são broadcast de 1000 ms; a entrega das diferentes rotas não é atômica, e bookTicker pode informar o último estado anterior ao próximo tick de depth.

`aggTrades` consulta os últimos **1000 negócios emitidos** pelo stream deste ambiente, em memória. Pode retornar `[]` antes da emissão de negócios. O histórico é apagado ao reiniciar o Mockoon. Os filtros `fromId`, `startTime` e `endTime` são inclusivos; `limit` aceita de 1 a 1000, com padrão 500. Sem filtros, são retornados os negócios mais recentes; com filtros, os primeiros resultados correspondentes, em ordem crescente de ID, até o limite. A continuação pode usar `fromId=ultimo_id+1`. A resposta REST remove `e`, `E` e `s` do evento WebSocket e preserva os demais campos exatamente.

Este é um mock BTCUSDT: os três endpoints exigem `symbol=BTCUSDT`; outro símbolo retorna HTTP 400. Parâmetros numéricos não vazios malformados ou limites fora das faixas do mock retornam HTTP 400. depth aceita `limit` de 1 a 7500, mas sempre contém o livro simplificado de um nível por lado. Não implementa consulta multissímbolo de bookTicker, histórico ilimitado, regras completas de validação da exchange nem negociação de ordens. Os campos numéricos e booleanos seguem os tipos JSON da Binance; preços e quantidades são strings decimais.

**Use REST e WebSocket da porta 3003 para testes integrados.** O ambiente `binance-spot-streams.json`, da porta 3004, permanece independente e não compartilha contadores nem histórico com `scalping.json`.

A rota `/v1/scalping` continua devolvendo exatamente as 66 observações originais do tutorial. Ela é um snapshot separado; os novos endpoints usam relógio atual e dados de teste gerados, sem representar a evolução dos 66 candles. A configuração `CANDLELAB_SCALPING_MOCK_URL` continua apontando para `/v1/scalping`. O fluxo de coleta REST/WebSocket está descrito na seção seguinte.

Para validar, com Node.js 22 ou superior, na pasta `candlelab-web`:

```bash
node scripts/validate-mockoon-scalping.cjs
```

Para uma porta diferente:

```bash
MOCKOON_SPOT_BASE_URL=http://127.0.0.1:3303 node scripts/validate-mockoon-scalping.cjs
```

O teste verifica os três endpoints e streams, os IDs e a aplicação do snapshot, a igualdade entre negócios REST/WebSocket, filtros inclusivos, paginação, erros de parâmetros e a preservação das 66 observações originais.

Referência dos formatos: [Binance Spot — Market Data](https://developers.binance.com/docs/binance-spot-api-docs/rest-api/market-data-endpoints).

## Carregar dados das APIs Spot pelo formulário

O modal **Carregar Scalping → Consultar fonte** oferece três fontes:

- **Binance oficial · Spot**: coleta pública oficial e observações oficiais já armazenadas.
- **Demonstração — APIs Binance Spot**: o mesmo adaptador REST/WebSocket, apontando para o mock integrado da porta 3003.
- **Demonstração — Scalping 07**: mantém a consulta `/v1/scalping` para o dataset didático histórico.

Para usar as APIs do mock, configure na API:

```dotenv
CANDLELAB_SCALPING_SPOT_MOCK_REST_URL=http://127.0.0.1:3003
CANDLELAB_SCALPING_SPOT_MOCK_WS_URL=ws://127.0.0.1:3003
CANDLELAB_SCALPING_MOCK_URL=http://127.0.0.1:3003/v1/scalping
```

REST e WebSocket precisam apontar para **o mesmo ambiente**. A versão oficial usa os endereços públicos fixos `https://data-api.binance.vision` e `wss://data-stream.binance.vision`; não requer chave de API. As variáveis acima são exclusivas da alternativa mock. Em Docker, use endereços alcançáveis a partir do contêiner, e reconstrua a imagem para instalar a nova dependência `websockets`.

Instalação local da API:

```bash
uv sync --frozen
```

Reinicie a API após atualizar as dependências e a configuração. O Compose também repassa as três variáveis de Scalping aos serviços.

### Coleta e cobertura

Clique em **Iniciar coleta (3 minutos)**. A coleta roda na API e continua por até três minutos mesmo após fechar o modal. **Interromper coleta** encerra a coleta sem remover os dados registrados. A UI atualiza o estado e a cobertura a cada três segundos enquanto a coleta está ativa; **Atualizar cobertura** permite nova consulta manual.

São conectados os streams de depth, aggTrade e bookTicker. O livro é inicializado com snapshot REST enquanto os eventos são bufferizados. Os negócios recentes são carregados por REST, com paginação, e deduplicados por ID com os eventos do stream. Lacunas de sequência, queda de conexão, dados malformados e indisponibilidade levam à ressincronização, com até três novas tentativas. A janela de aquecimento reinicia em cada conexão; não são criadas observações para preencher a interrupção. O coletor trata limites HTTP e `Retry-After`, com esperas limitadas pela configuração da API.

Cada coleta tem aquecimento de **60 segundos** e registra observações nas aberturas UTC de minuto posteriores. Uma observação de minuto pode ser usada na mesma abertura de datasets de 1m, 5m ou 1h. Colete primeiro e depois crie/importe uma sessão cujo período esteja integralmente coberto. Uma coleta de três minutos não cobre uma sessão com várias horas ou dias; a API aceita durações de 120 a 3600 segundos por chamada e novas coletas podem ampliar o histórico. Encerrar a API encerra as coletas locais; os snapshots já salvos permanecem no MongoDB. Há exclusão mútua por fonte, ativo e metodologia, com token de propriedade e expiração do registro de coleta.

**Carregar observações coletadas** é habilitado somente quando a cobertura consultada inclui todas as aberturas da sessão. O servidor verifica a cobertura novamente antes de publicar a fonte. Fontes oficiais e mock são isoladas entre si e também pela identidade dos endpoints configurados. Uma coleta atual nunca é aplicada retroativamente aos candles de janeiro de 2026; para o tutorial histórico, selecione a opção Scalping 07 ou importe o JSON correspondente.

### Metodologia `SPOT_TOP_BOOK_FLOW60S@1`

- `bid` e `ask`: melhores preços do livro sincronizado, conhecidos até a abertura indicada.
- `flow`: `(compras agressoras - vendas agressoras) / volume total`, com quantidades base dos negócios dos 60 segundos anteriores à abertura, sem incluir negócios futuros ou recebidos depois dela. `m=false` identifica compra agressora. Uma janela acompanhada sem negócios usa fluxo zero.
- `capacity_base`: menor quantidade entre o melhor bid e o melhor ask. É uma estimativa da liquidez exibida, não uma garantia de preenchimento.
- A última observação do livro e a última confirmação de bookTicker precisam ter no máximo 2000 ms na abertura; caso contrário, aquela abertura permanece sem observação.
- A aritmética usa Decimal com 50 dígitos; o fluxo é arredondado para 12 casas. Preços, fluxo e capacidade são salvos como strings.

O MongoDB persiste snapshots imutáveis em `spot_observations`, com evidências como ID do livro, horário de disponibilidade, janela e volumes do fluxo. `spot_collections` armazena o estado das coletas. Ao selecionar uma fonte, a biblioteca existente `external_sources` recebe o array, origem, identificação de dados sintéticos, metodologia e hash das evidências. O processamento continua recebendo `parameters.auxiliary_json`, com o nome da fonte e a versão da metodologia no metadado auxiliar existente. Os streams brutos não são arquivados integralmente.

### Contrato HTTP do CandleLab

| Operação | Endpoint |
| --- | --- |
| Iniciar coleta | `POST /api/v1/external-sources/scalping/collection` com `symbol`, `mode` (`official` ou `mock`) e `duration_seconds` |
| Consultar coleta | `GET /api/v1/external-sources/scalping/collection?symbol=BTCUSDT&mode=official` |
| Interromper coleta | `POST /api/v1/external-sources/scalping/collection/stop` com `symbol` e `mode` |
| Consultar cobertura | `GET /api/v1/external-sources/scalping/coverage?dataset_id=ID&mode=official` |
| Publicar fonte coletada | `POST /api/v1/external-sources/scalping/spot` com `dataset_id` e `mode` |

A publicação exige cobertura completa; ausência de histórico resulta em `SPOT_COVERAGE_MISSING`, HTTP 422, com contagem e primeira abertura ausente. Mock sem configuração retorna HTTP 503. Uma coleta já ativa para a mesma fonte e ativo retorna HTTP 409. No frontend de demonstração sem API real, a coleta é identificada como indisponível; o modo demo não inventa observações oficiais.
