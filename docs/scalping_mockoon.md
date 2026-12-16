# Fonte de Scalping — APIs Binance Spot

Em **Novo processamento → Scalping → Carregar fonte → Consultar fonte**, escolha
**Binance oficial · Spot** ou **Demonstração — APIs Binance Spot**. As duas opções
usam o coletor REST/WebSocket e exigem cobertura de todas as aberturas da sessão.
A alternativa **Enviar JSON** permite importar observações de outra fonte.

A opção **Binance oficial · Spot**, no campo **Fonte da consulta** do modal,
usa dados reais atuais e não exige chave de API. Após carregar as observações,
o formulário identifica **Fonte oficial ativa**.

As fontes ficam na biblioteca persistente da API. O snapshot selecionado acompanha
o processamento em `parameters.auxiliary_json`; carregar uma fonte não inicia o
processamento. As observações possuem `open_time_ms`, `bid`, `ask`, `flow` e
`capacity_base`, com decimais em strings. São aceitas até 100000 observações e
8 MiB. Importações usam `POST /api/v1/external-sources` com
`indicator_id=SCALPING@1`, `symbol`, `currency`, `name`, `source` e `snapshot_json`.
A API valida ativo, estrutura e cobertura temporal. Falhas preservam a seleção
anterior.

## Replay REST/WebSocket do tutorial 07

Para reproduzir as 66 observações sintéticas do tutorial 07 em
**Demonstração — APIs Binance Spot**, utilize o servidor de replay integrado. O ambiente
Mockoon descrito abaixo continua gerando dados no horário atual; ele não anuncia
esse replay e não cobre automaticamente o tutorial histórico.

Na raiz de `candlelab-docs`, com as dependências da API instaladas (`uv sync --frozen`
em `candlelab-api`), execute:

```bash
../candlelab-api/.venv/bin/python scripts/serve-scalping-spot-replay.py --port 3303
```

Configure no processo da API e reinicie-o:

```dotenv
CANDLELAB_SCALPING_SPOT_MOCK_REST_URL=http://127.0.0.1:3303
CANDLELAB_SCALPING_SPOT_MOCK_WS_URL=ws://127.0.0.1:3303
```

A porta 3303 permite manter o Mockoon existente na 3003. Se preferir preservar as
URLs da porta 3003, pare o ambiente que ocupa essa porta e execute o servidor com
`--port 3003`. Em contêineres, utilize o endereço alcançável a partir da API.

Na sessão BTCUSDT/1h do tutorial (12/01/2026 00h a 14/01/2026 17h UTC), selecione
**Demonstração — APIs Binance Spot** e clique em **Iniciar coleta (3 minutos)**.
O replay é acelerado, termina antes desse limite e publica 66 observações. Após
atualizar automaticamente ou clicar em **Atualizar cobertura**, a cobertura será
**66 de 66** e **Carregar observações coletadas** ficará habilitado. O modal
identifica a reprodução histórica sintética. Outros períodos permanecem sujeitos
à cobertura exata; as datas do tutorial não são deslocadas.

O manifesto `GET /v1/mock-info` declara explicitamente `SPOT_REPLAY@1`,
`SCALPING_07`, as aberturas e o SHA-256 da fixture. Somente o modo `mock` aceita
esse protocolo. O coletor usa relógio simulado por abertura, consulta os três
endpoints REST e recebe os três streams WebSocket. As quantidades compradora e
vendedora são derivadas do fluxo da fixture; livro e ticker preservam os preços e
a capacidade. Os eventos dos 60 segundos anteriores são processados pelo mesmo
`SpotState` da coleta ao vivo. A biblioteca recebe as observações calculadas
a partir dos eventos REST/WebSocket. A série calculada deve coincidir com o hash do manifesto e os dados
REST/WebSocket devem concordar antes da persistência. A proveniência registra o
replay e o relógio simulado. A fonte oficial permanece em tempo real.

As rotas de mercado deste servidor exigem parâmetros adicionais do protocolo de
replay (`openTime` e `sha256` no REST; `replay` e `sha256` nos streams). Elas servem
para a aquisição determinística pelo CandleLab, não substituem um serviço Binance
completo nem o Mockoon ao vivo.

O servidor está em `candlelab-docs/scripts/serve-scalping-spot-replay.py` e carrega
`tutorial_estrategias_cripto_candles/data/scalping-data-01.json` a partir da própria
localização. A execução não depende da pasta atual do terminal.

Validação integrada a partir da raiz de `candlelab-web` (exige os repositórios
irmãos `candlelab-docs` e `candlelab-api`; servidor real em porta temporária,
MongoDB em memória):

```bash
../candlelab-api/.venv/bin/python -m pytest scripts/test_scalping_spot_replay.py -q
```

O teste compara as 66 observações com o JSON de referência do tutorial e compara o resultado do
motor com o mesmo dataset e parâmetros. Também verifica repetição sem duplicatas,
isolamento da fonte oficial, manifesto inválido e divergência de dados sem
persistência parcial da série recebida.

## Simulação Binance Spot REST e WebSocket

O ambiente `scalping.json` oferece estes endpoints sintéticos na porta 3003, com formatos compatíveis com o subconjunto documentado da API Binance Spot:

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


Para validar, com Node.js 22 ou superior, na pasta `candlelab-web`:

```bash
node scripts/validate-mockoon-scalping.cjs
```

Para uma porta diferente:

```bash
MOCKOON_SPOT_BASE_URL=http://127.0.0.1:3303 node scripts/validate-mockoon-scalping.cjs
```

O teste verifica os três endpoints e streams, os IDs e a aplicação do snapshot, a igualdade entre negócios REST/WebSocket, filtros inclusivos, paginação, erros de parâmetros e o estado compartilhado entre REST e WebSocket.

Referência dos formatos: [Binance Spot — Market Data](https://developers.binance.com/docs/binance-spot-api-docs/rest-api/market-data-endpoints).

## Carregar dados das APIs Spot pelo formulário

O modal **Carregar Scalping → Consultar fonte** oferece duas fontes:

- **Binance oficial · Spot**: coleta pública oficial e observações oficiais já armazenadas.
- **Demonstração — APIs Binance Spot**: o mesmo adaptador REST/WebSocket, apontando para o mock integrado da porta 3003.

Para usar as APIs do mock, configure na API:

```dotenv
CANDLELAB_SCALPING_SPOT_MOCK_REST_URL=http://127.0.0.1:3003
CANDLELAB_SCALPING_SPOT_MOCK_WS_URL=ws://127.0.0.1:3003
```

REST e WebSocket precisam apontar para **o mesmo ambiente**. A versão oficial usa os endereços públicos fixos `https://data-api.binance.vision` e `wss://data-stream.binance.vision`; não requer chave de API. As duas variáveis acima são exclusivas da alternativa mock. Em Docker, use endereços alcançáveis a partir do contêiner e reconstrua a imagem para instalar a dependência `websockets`.

Instalação local da API:

```bash
uv sync --frozen
```

Reinicie a API após atualizar as dependências e a configuração. O Compose também repassa as duas variáveis de Scalping aos serviços.

### Coleta e cobertura

Clique em **Iniciar coleta (3 minutos)**. A coleta roda na API e continua por até três minutos mesmo após fechar o modal. **Interromper coleta** encerra a coleta sem remover os dados registrados. A UI atualiza o estado e a cobertura a cada três segundos enquanto a coleta está ativa; **Atualizar cobertura** permite nova consulta manual.

São conectados os streams de depth, aggTrade e bookTicker. O livro é inicializado com snapshot REST enquanto os eventos são bufferizados. Os negócios recentes são carregados por REST, com paginação, e deduplicados por ID com os eventos do stream. Lacunas de sequência, queda de conexão, dados malformados e indisponibilidade levam à ressincronização, com até três novas tentativas. A janela de aquecimento reinicia em cada conexão; não são criadas observações para preencher a interrupção. O coletor trata limites HTTP e `Retry-After`, com esperas limitadas pela configuração da API.

Cada coleta tem aquecimento de **60 segundos** e registra observações nas aberturas UTC de minuto posteriores. Uma observação de minuto pode ser usada na mesma abertura de datasets de 1m, 5m ou 1h. Colete primeiro e depois crie/importe uma sessão cujo período esteja integralmente coberto. Uma coleta de três minutos não cobre uma sessão com várias horas ou dias; a API aceita durações de 120 a 3600 segundos por chamada e novas coletas podem ampliar o histórico. Encerrar a API encerra as coletas locais; os snapshots já salvos permanecem no MongoDB. Há exclusão mútua por fonte, ativo e metodologia, com token de propriedade e expiração do registro de coleta.

**Carregar observações coletadas** é habilitado somente quando a cobertura consultada inclui todas as aberturas da sessão. O servidor verifica a cobertura novamente antes de publicar a fonte. Fontes oficiais e mock são isoladas entre si e também pela identidade dos endpoints configurados. Uma coleta em tempo real nunca é aplicada retroativamente aos candles de janeiro de 2026; para o tutorial histórico, use o servidor de replay integrado descrito acima ou importe o JSON correspondente.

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
