# OPEN_INTEREST@1 — fontes e exemplo Mockoon

O indicador usa observações de interesse em aberto de contratos perpétuos USD-M. Cada observação contém `observed_at_ms` (timestamp UTC em milissegundos), `quantity` (quantidade em decimal string) e `value_usdt` (valor em USDT em decimal string). No fechamento de cada candle, o cálculo apresenta a última observação dentro daquele candle. Sem observação, o resultado permanece ausente; valores anteriores não são carregados para candles sem dados.

## Ambiente importável

Abra [mockoon/open-interest.json](mockoon/open-interest.json) no Mockoon Desktop e inicie o ambiente **CandleLab — OPEN_INTEREST@1 (MOCK)**. O endereço padrão é `http://127.0.0.1:3002`, separado do exemplo de consenso de analistas na porta 3001.

O exemplo usa Mockoon 9.11.0 e gera **dados inteiramente fictícios**. Ele simula uma API de observações e não acessa a Binance nem uma base financeira real. A biblioteca de fontes e os processamentos continuam sendo persistidos no MongoDB da aplicação.

Com o CLI instalado, execute na raiz de `candlelab-web`:

```sh
mockoon-cli start --data docs/mockoon/open-interest.json --disable-log-to-file --disable-admin-api
```

Se necessário, instale o CLI somente em uma pasta temporária:

```sh
mkdir -p /tmp/candlelab-mockoon
yarn --cwd /tmp/candlelab-mockoon add @mockoon/cli@9.11.0 --ignore-scripts
/tmp/candlelab-mockoon/node_modules/.bin/mockoon-cli start --data docs/mockoon/open-interest.json --disable-log-to-file --disable-admin-api
```

## Contrato da API de exemplo

O ambiente oferece `GET /health` e `GET /v1/open-interest`.

```sh
curl --get 'http://127.0.0.1:3002/v1/open-interest' \
  --data-urlencode 'symbol=BTCUSDT' \
  --data-urlencode 'start_time_ms=1781049600000' \
  --data-urlencode 'end_time_ms=1781052900000' \
  --data-urlencode 'interval_ms=300000' \
  --data-urlencode 'count=12'
```

As primeiras observações retornadas são:

```json
[
  {
    "observed_at_ms": 1781049600000,
    "quantity": "12500",
    "value_usdt": "875000000"
  },
  {
    "observed_at_ms": 1781049900000,
    "quantity": "12525",
    "value_usdt": "876750000"
  },
  {
    "observed_at_ms": 1781050200000,
    "quantity": "12550",
    "value_usdt": "878500000"
  }
]
```

| Parâmetro       | Efeito                                                                                                                                                                 |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `symbol`        | Identifica o contrato solicitado; o adaptador da aplicação vincula a fonte ao ativo da sessão. Os valores fictícios são iguais para qualquer ativo.                    |
| `start_time_ms` | Timestamp da primeira observação. Padrão: `1781049600000`.                                                                                                             |
| `interval_ms`   | Distância entre observações. Use `60000`, `300000` ou `3600000` para sessões de 1m, 5m ou 1h. Padrão: `300000`.                                                        |
| `count`         | Quantidade de observações geradas no cenário normal/constante. Padrão: `12`.                                                                                           |
| `end_time_ms`   | Enviado pelo adaptador para registrar o período solicitado. O template gera as datas com início, intervalo e quantidade; a API CandleLab rejeita datas fora da sessão. |
| `scenario`      | Seleciona um dos cenários abaixo.                                                                                                                                      |

| Cenário    | Resposta                                                                                                                                                             |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ausente    | Uma observação por candle, com quantidade `12500`, `12525`, `12550`, `12575`, reiniciando o ciclo. O valor fictício em USDT é a quantidade multiplicada por `70000`. |
| `constant` | Quantidade e valor constantes, com uma observação por candle.                                                                                                        |
| `gaps`     | Somente duas observações, nos índices 0 e 2. Os demais candles ficam sem observação. Use uma sessão com pelo menos três candles.                                     |
| `empty`    | HTTP 200 com `[]`; rejeitado como fonte de OI pelo CandleLab.                                                                                                        |
| `invalid`  | HTTP 200 com quantidade negativa; rejeitado pela validação.                                                                                                          |
| `error`    | HTTP 503 para testar indisponibilidade do provedor.                                                                                                                  |

Exemplo: `http://127.0.0.1:3002/v1/open-interest?scenario=gaps`.

O template é uma ferramenta local de teste: use quantidades pequenas nas consultas manuais. O adaptador da aplicação limita as sessões a 100000 candles e as respostas a 8 MiB, além dos limites do contrato de observações.

## Usar no formulário do indicador

Configure no processo da **API CandleLab**:

```sh
export CANDLELAB_OPEN_INTEREST_MOCK_URL=http://127.0.0.1:3002/v1/open-interest
```

Reinicie a API para carregar a configuração. Esse endereço pressupõe API e Mockoon no mesmo host. Em contêineres, configure um endereço acessível ao processo da API; `127.0.0.1` aponta para o próprio contêiner.

1. Em **Novo processamento → Análise de indicadores**, adicione `OPEN_INTEREST@1`.
2. Clique em **Carregar fonte → Buscar no Mockoon → Buscar Open Interest fictício**.
3. A API usa o ativo, o intervalo, a quantidade e as datas da sessão para consultar o Mockoon. As observações são validadas, cadastradas e selecionadas sem iniciar a análise.
4. Confira a identificação **MOCK de Open Interest ativo** e inicie o processamento quando desejar.

A integração usa `POST /api/v1/external-sources/open-interest/mockoon`, com:

```json
{ "dataset_id": "ID_DO_DATASET_DA_SESSAO" }
```

As fontes recebem origem `MOCK_OPEN_INTEREST@1`, atributo `synthetic: true` e proveniência `MOCKOON`, independentemente de marcadores na resposta do provedor. O processamento registra o diagnóstico `MOCK_OPEN_INTEREST:CHAVE_DO_INDICADOR`, e o formulário, o detalhe e o gráfico identificam os dados fictícios. A fonte pode ser reutilizada pela biblioteca; o processamento mantém seu próprio snapshot.

O mock pode simular o período histórico da sessão sem o limite de 30 dias da aquisição real na Binance. Isso não cria dados históricos reais. As opções **Buscar na Binance Futures** e **Enviar JSON** continuam disponíveis. Para importar manualmente uma resposta do exemplo, declare a origem como `MOCK_OPEN_INTEREST@1 — Mockoon, observações fictícias`.

## Verificação

Com o ambiente Mockoon iniciado:

```sh
node scripts/validate-mockoon-open-interest.cjs
```

Para outra porta, defina `MOCKOON_OI_BASE_URL`, por exemplo `http://127.0.0.1:13002`. O script verifica os seis cenários e os intervalos de 1m, 5m e 1h. Os testes da API cobrem a validação, a persistência, a deduplicação, os erros do provedor e o diagnóstico do worker. Os testes do formulário verificam a seleção e a preservação da fonte após uma falha.

A validação integrada foi executada com Mockoon 9.11.0, API, MongoDB e worker reais, em banco exclusivo de teste: 12 observações, 12 pontos processados, reutilização após recarga, diagnóstico MOCK e exportação PDF. Os layouts de 1440 e 390 pixels foram conferidos sem erros de JavaScript ou transbordamento horizontal. Os serviços temporários foram encerrados e o banco exclusivo foi removido ao final. Consulte os [resultados](evidencias_open_interest_mock_v0.4.0/results.json), o [modal no celular](evidencias_open_interest_mock_v0.4.0/mockoon-390.png) e o [PDF de exemplo](evidencias_open_interest_mock_v0.4.0/analysis-parameters.pdf).
