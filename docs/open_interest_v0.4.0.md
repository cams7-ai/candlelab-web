# OPEN_INTEREST@1 — fontes e demonstração histórica

O indicador usa observações de interesse em aberto de contratos perpétuos USD-M. Cada observação contém `observed_at_ms` (timestamp UTC em milissegundos), `quantity` (quantidade em decimal string) e `value_usdt` (valor em USDT em decimal string). No fechamento de cada candle, o cálculo apresenta a última observação dentro daquele candle. Sem observação, o resultado permanece ausente; valores anteriores não são carregados para candles sem dados.

## Reprodução automática da ficha 074

Na aba **Buscar na Binance Futures**, o seletor **Fonte da consulta** permite escolher **Binance Futures oficial** (padrão) ou **Demonstração — reprodução histórica 074**. A reprodução usa o Mockoon com o formato do endpoint oficial, sem se apresentar como uma consulta online. Consulte [configuração, curl e validação do replay 074](binance_futures_replay_074.md).


## Nomes e origem dos dados de demonstração

Na interface, **Fonte de demonstração** é o nome genérico para dados servidos pelo ambiente de teste. Os avisos de Open Interest orientam a conferir a origem para distinguir valores simulados de reproduções históricas, sem afirmar que todos os dados de demonstração são fictícios. A fonte de demonstração não consulta o provedor em tempo real.

Mockoon continua sendo o nome da ferramenta nas instruções técnicas. Os códigos `MOCK_OPEN_INTEREST@1` e `MOCK_OPEN_INTEREST`, as rotas e as variáveis de ambiente permanecem para compatibilidade; os snapshots antigos não são reescritos. A aba padrão de Open Interest continua sendo **Buscar na Binance Futures**, sem uma aba separada de demonstração; a reprodução histórica é escolhida em **Fonte da consulta**.

## Buscar na Binance Futures (fluxo atual)

Em **Novo processamento → Análise de indicadores → OPEN_INTEREST@1 → Carregar fonte**, a aba padrão é **Buscar na Binance Futures**. Ela consulta a fonte oficial `https://fapi.binance.com/futures/data/openInterestHist` por meio da API CandleLab; não requer Mockoon nem chave de API.

- **Símbolo:** contrato perpétuo USD-M vinculado ao ativo da sessão.
- **Intervalo das observações:** `5m`, `15m`, `30m`, `1h`, `2h`, `4h`, `6h`, `12h` ou `1d`. O formulário sugere o intervalo da sessão quando suportado; em sessões de 1m, sugere 5m.
- **Início e fim (UTC):** preenchidos com as datas da sessão e editáveis dentro dela. A API valida a disponibilidade nos últimos 30 dias, até o momento atual.
- **Buscar Open Interest:** carrega e cadastra a fonte oficial na biblioteca, selecionando-a sem iniciar o processamento. A API pagina automaticamente com até 500 observações por requisição.

A aba **Enviar JSON** continua disponível para histórico preservado e períodos anteriores à retenção da Binance. A aba separada de demonstração foi retirada; a reprodução da ficha 074 agora está disponível pelo seletor **Fonte da consulta** na aba Binance Futures. Fontes antigas e seus snapshots continuam identificados conforme sua origem.

O endpoint da aplicação é `POST /api/v1/external-sources/open-interest/binance`, com `symbol`, `period`, `start_time_ms` e `end_time_ms`. A origem persistida é `Binance USD-M Futures — Open Interest Statistics`, com proveniência `BINANCE_FUTURES`.

Selecionar o mesmo período do relatório não garante os mesmos pontos: a ficha 074 usou a última observação disponível dentro de cada hora. Para uma reprodução exata, importe o histórico preservado usado pela ficha.

## Ambiente Mockoon legado (teste independente)

As instruções abaixo documentam o ambiente local de testes, que não faz parte do fluxo atual da interface de Open Interest.

Abra [mockoon/open-interest.json](mockoon/open-interest.json) no Mockoon Desktop e inicie o ambiente **CandleLab — OPEN_INTEREST@1 (MOCK)**. O endereço padrão é `http://127.0.0.1:3002`, separado do exemplo de consenso de analistas na porta 3001.

O exemplo usa Mockoon 9.11.0. O cenário padrão reproduz **observações históricas reais da Binance USD-M usadas na ficha 074**, incorporadas ao ambiente como um data bucket. Não consulta a Binance em tempo real. Os cenários artificiais continuam disponíveis por `scenario`. A biblioteca de fontes e os processamentos continuam sendo persistidos no MongoDB da aplicação.

O replay contém **2896 observações de BTCUSDT**, de **14/11/2026 00:00 UTC a 24/11/2026 15:00 UTC**, com timestamps e strings decimais originais preservados. Ele não desloca datas, interpola ou preenche períodos sem cobertura. Na janela gráfica da ficha 074 (14/11 às 16h até 24/11 às 15h UTC), a última observação dentro de cada hora reproduz as **240 quantidades** do relatório, terminando em **97289.23**.

O arquivo de origem é `../candlelab-docs/relatorio_127_indicadores_tradingview/data/BTCUSDT-USD-M-open-interest.json`. Seu SHA-256 fica registrado na documentação do data bucket. Para reconstruir o ambiente após uma atualização dessa origem:

```sh
node scripts/update-mockoon-open-interest-history.cjs
```

O JSON do ambiente é autossuficiente: depois de gerado, pode ser importado em outro computador sem o repositório de documentação.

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
  --data-urlencode 'start_time_ms=1794614400000' \
  --data-urlencode 'end_time_ms=1795532400000'
```

No replay, `symbol` aceita somente `BTCUSDT` (padrão). Outro ativo retorna `[]`. `start_time_ms` e `end_time_ms` filtram inclusivamente os timestamps reais; quando omitidos, retornam todo o histórico. `count` e `interval_ms` não alteram o replay. O adaptador envia o início do último candle como `end_time_ms`, e esse limite também é respeitado.

Nos cenários artificiais `synthetic`, `constant` e `gaps`, continuam valendo os parâmetros anteriores: `start_time_ms` define a primeira observação (padrão `1781049600000`), `interval_ms` define o espaçamento (padrão `300000`) e `count` define a quantidade (padrão `12`, nos cenários `synthetic` e `constant`). Esses cenários podem gerar valores para qualquer ativo; `end_time_ms` não altera sua geração.

| Cenário    | Resposta                                                                                                                                                             |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ausente    | Replay histórico da ficha 074, com datas e valores originais. |
| `synthetic` | Uma observação por candle, com quantidade `12500`, `12525`, `12550`, `12575`, reiniciando o ciclo. O valor fictício em USDT é a quantidade multiplicada por `70000`. |
| `constant` | Quantidade e valor constantes, com uma observação por candle.                                                                                                        |
| `gaps`     | Somente duas observações, nos índices 0 e 2. Os demais candles ficam sem observação. Use uma sessão com pelo menos três candles.                                     |
| `empty`    | HTTP 200 com `[]`; rejeitado como fonte de OI pelo CandleLab.                                                                                                        |
| `invalid`  | HTTP 200 com quantidade negativa; rejeitado pela validação.                                                                                                          |
| `error`    | HTTP 503 para testar indisponibilidade do provedor.                                                                                                                  |

Exemplo: `http://127.0.0.1:3002/v1/open-interest?scenario=gaps`.

Os cenários artificiais são ferramentas locais de teste: use quantidades pequenas nas consultas manuais. O adaptador da aplicação limita as sessões a 100000 candles e as respostas a 8 MiB, além dos limites do contrato de observações.

## Compatibilidade com snapshots antigos

O ambiente legado permanece em `docs/mockoon/open-interest.json`, com seus scripts de geração e validação, para testes independentes. A rota legada da API e as fontes antigas não são removidas por esta alteração de interface. A integração de consenso de analistas continua separada: a Binance Futures não fornece `ANALYST_PRICE_TARGET@1`.

O processamento `5acab946b34d40008fe781f7ff8807af` mantém seu snapshot fictício anterior. Para usar a Binance oficial, abra um novo processamento e carregue uma nova fonte pela aba **Buscar na Binance Futures**. Não reutilize a fonte fictícia da biblioteca.

## Verificação

Com o ambiente Mockoon iniciado:

```sh
node scripts/validate-mockoon-open-interest.cjs
```

Para outra porta, defina `MOCKOON_OI_BASE_URL`, por exemplo `http://127.0.0.1:13002`. O script verifica os sete cenários, os intervalos artificiais de 1m, 5m e 1h, todas as 2896 observações do replay, filtros de datas e ativo e, quando o relatório está disponível no diretório irmão, as quantidades e os valores em USDT das 240 barras da figura. Os testes da API cobrem a validação, a persistência, a deduplicação, os erros do provedor e o diagnóstico do worker. Os testes do formulário verificam a seleção e a preservação da fonte após uma falha.

A validação integrada anterior, com o cenário inteiramente fictício, foi executada com Mockoon 9.11.0, API, MongoDB e worker reais, em banco exclusivo de teste: 12 observações, 12 pontos processados, reutilização após recarga, diagnóstico MOCK e exportação PDF. Os layouts de 1440 e 390 pixels foram conferidos sem erros de JavaScript ou transbordamento horizontal. Os serviços temporários foram encerrados e o banco exclusivo foi removido ao final. Consulte os [resultados](evidencias_open_interest_mock_v0.4.0/results.json), o [modal no celular](evidencias_open_interest_mock_v0.4.0/mockoon-390.png) e o [PDF de exemplo](evidencias_open_interest_mock_v0.4.0/analysis-parameters.pdf).
