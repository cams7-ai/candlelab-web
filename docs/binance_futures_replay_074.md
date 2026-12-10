# Demonstração — reprodução histórica da ficha 074

Atualizado em **10/12/2026**.

Este exemplo usa o Mockoon como servidor local para testar o fluxo **Buscar na Binance Futures**. Os valores vêm do histórico Binance preservado na ficha 074; não são inventados e não são uma consulta ao provedor online.

## Configurar e usar

1. Importe [mockoon/open-interest.json](mockoon/open-interest.json) no Mockoon Desktop e inicie o ambiente na porta 3002. Alternativamente, execute na raiz deste projeto:

```sh
mockoon-cli start --data docs/mockoon/open-interest.json --disable-log-to-file --disable-admin-api
```

2. Configure no processo da **API CandleLab** e reinicie a API:

```sh
export CANDLELAB_OPEN_INTEREST_REPLAY_URL=http://127.0.0.1:3002/futures/data/openInterestHist
```

O endereço deve ser acessível ao processo da API. Em contêineres, `127.0.0.1` aponta para o próprio contêiner; configure um endereço acessível ao serviço. O Compose da API encaminha essa variável quando definida.

3. Na sessão BTCUSDT de 1h do exemplo, abra **Novo processamento → Análise de indicadores → OPEN_INTEREST@1 → Carregar fonte → Buscar na Binance Futures**.
4. Em **Fonte da consulta**, selecione **Demonstração — reprodução histórica 074**. O intervalo passa a `1h`. Confira as datas da sessão e clique em **Carregar reprodução histórica**.
5. Confira o aviso de reprodução histórica e inicie um novo processamento. Para comparar a figura, use a janela de **14/11/2026 16:00 UTC a 24/11/2026 15:00 UTC**. O valor final de quantidade é **97289.23**.

A opção **Binance Futures oficial** continua sendo o padrão e consulta `https://fapi.binance.com`; configurar a URL de reprodução não redireciona consultas oficiais. A reprodução permite datas históricas sem aplicar a retenção de 30 dias do serviço online. Ela não fornece dados além da cobertura incorporada: candles anteriores a 14/11/2026 ficam sem observação. Outro ativo ou intervalo de consulta é rejeitado. O intervalo do candle da sessão permanece separado; para reproduzir a ficha, a sessão deve ser de 1h.

## Endpoint compatível com o formato Binance

```sh
curl --fail-with-body --get \
  'http://127.0.0.1:3002/futures/data/openInterestHist' \
  --data-urlencode 'symbol=BTCUSDT' \
  --data-urlencode 'period=1h' \
  --data-urlencode 'startTime=1794672000000' \
  --data-urlencode 'endTime=1795532400000' \
  --data-urlencode 'limit=500'
```

Campos retornados: `symbol`, `timestamp`, `sumOpenInterest` e `sumOpenInterestValue`. `startTime` e `endTime` filtram inclusivamente os timestamps originais; `limit` limita a página, com padrão e teto de 500. A próxima página pode usar o último `timestamp` mais 1. Sem limites de datas, retorna a primeira página do histórico incorporado, diferentemente da consulta online, que pode retornar dados mais recentes. Somente `symbol=BTCUSDT` e `period=1h` são suportados neste exemplo.

O endpoint é compatível com o contrato utilizado pela aplicação, mas **não imita a seleção de amostras do `period=1h` online**. Serve uma série pré-agregada para reproduzir a ficha: a última observação real dentro de cada hora, mantendo o timestamp original (que pode estar no minuto 55), sem interpolação nem preenchimento. São **256 observações horárias** na cobertura total; as últimas 240 correspondem à figura do relatório. Casas decimais terminadas em zero são removidas sem arredondar os valores.

Os dados completos de origem estão em `relatorio_127_indicadores_tradingview/data/BTCUSDT-USD-M-open-interest.json`, no projeto `candlelab-docs`, com 2896 observações. O SHA-256 desse arquivo e a regra de agregação ficam registrados no data bucket `oi-binance-report-074` do ambiente. O JSON é autossuficiente depois da geração.

## Contrato da aplicação e identificação

O frontend usa o mesmo `POST /api/v1/external-sources/open-interest/binance`, acrescentando `mode: "replay"` à consulta. Sem esse campo, o modo é `official`. A URL de demonstração é definida apenas no servidor, não pelo navegador.

A fonte é cadastrada com nome **Demonstração — reprodução histórica 074**, origem `MOCK_OPEN_INTEREST@1 — reprodução histórica ficha 074` e proveniência `BINANCE_FUTURES_REPLAY`, `fixture: REPORT_074`, `data_kind: historical_replay`. O marcador `synthetic: true` identifica o caminho de demonstração por compatibilidade; neste caso os valores são cópias históricas reais. O processamento preserva o diagnóstico `MOCK_OPEN_INTEREST` e o seu próprio snapshot. Fontes antigas não são substituídas.

O endpoint normalizado legado `/v1/open-interest` continua disponível no mesmo ambiente para seus testes anteriores. O endpoint novo e o novo data bucket são iguais nos exemplos de `candlelab-web` e `candlelab-docs`; o cenário legado padrão pode diferir entre esses pacotes.

## Gerar e verificar

Com o histórico do relatório disponível e o ambiente parado, execute na raiz do projeto:

```sh
node scripts/generate-binance-open-interest-replay.cjs
```

Reimporte o ambiente ou reinicie o CLI após regenerá-lo. Com o Mockoon iniciado:

```sh
node scripts/validate-binance-open-interest-replay.cjs
```

Para outra porta, use `MOCKOON_OI_BASE_URL`, por exemplo `http://127.0.0.1:13002`. O validador percorre páginas de 37 registros, verifica os limites de datas e o contrato e compara as 240 barras de quantidade e USDT com os anexos do relatório. Em `candlelab-web`, o relatório deve estar no diretório irmão `candlelab-docs`.

## Verificação executada

O novo endpoint foi exercitado em Mockoon 9.11.0 real, em porta temporária. A aquisição pelo endpoint da API, a persistência em biblioteca isolada em memória e o motor de análise reproduziram **240/240 barras**, em quantidade e USDT, com origem de demonstração preservada. Os testes da API verificam paginação, isolamento da fonte oficial, configuração ausente, falha do provedor e proveniência persistida. O teste do formulário verifica a escolha explícita do replay, o intervalo fixado, o corpo da requisição e o aviso após carregar.

A verificação não alterou o banco habitual do usuário nem os cálculos/anexos históricos. Não houve nova conferência visual no navegador nesta etapa.
