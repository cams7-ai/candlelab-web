# Fontes auxiliares para análises de indicadores

Atualizado em 08/12/2026.

Em Novo processamento → Análise de indicadores, o carregamento de fontes de candles usa o mesmo formulário da tela Candles, em um modal com as abas **Buscar na Binance** e **Enviar JSON**. Ativo, intervalo e período inicial são definidos pelo estudo. Após carregar, a fonte é selecionada no indicador, sem iniciar o processamento nem perder os parâmetros. A fonte pode ser escolhida também entre datasets já carregados.

## Requisitos por indicador

| Indicadores                                                       | Fonte                                                                   | Sessão principal                                         |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------- | -------------------------------------------------------- |
| `PRIOR_DAY_VOLUME_PROFILE@1`                                      | 1m do mesmo ativo, cobrindo cada dia UTC anterior completo              | Intervalos cujos candles permaneçam dentro de um dia UTC |
| `UP_DOWN_INTRABAR@1`, `VOLUME_DELTA_INTRABAR@1`, `CVD_INTRABAR@1` | 1m do mesmo ativo, cobrindo todos os minutos até o fechamento principal | 1m, 5m ou 1h                                             |
| `RETURN_CORRELATION@1`, `CORRELATION@2`                           | Candles do ativo de comparação                                          | Mesmo intervalo e timestamps da sessão                   |
| `BREADTH_LINE@1`, `BREADTH_RATIO@1`, `BREADTH_CVI@1`              | Uma fonte para cada ativo de `universe_json`                            | Mesmo intervalo e timestamps da sessão                   |

## Terminologia da interface

A interface apresenta **Demonstração** e **Carregar dados de demonstração** para a fonte de consenso de analistas. O aviso **Demonstração ativa** identifica os dados simulados. Mockoon é o nome da ferramenta nas instruções técnicas, não o nome da opção da aplicação. Os marcadores `MOCK_*` e metadados históricos permanecem para compatibilidade. Open Interest mantém a busca oficial Binance Futures; seus avisos de fontes antigas de demonstração distinguem simulação de reprodução histórica pela origem declarada.

## Observações externas e apresentação uniforme

Os indicadores de correlação, amplitude, intrabarras e perfil diário mostram a seção de fontes aberta, com cartão de seleção e indicação da fonte utilizada. A correlação exige uma fonte selecionada ou fechamentos manuais antes de habilitar o processamento. O JSON de comparação permanece nas configurações avançadas.

`OPEN_INTEREST@1` e `ANALYST_PRICE_TARGET@1` também apresentam um cartão de fonte e o botão **Carregar fonte**, com um modal para importar observações JSON e declarar a origem. A importação valida a estrutura antes da seleção e não inicia a análise. Os arquivos importados são cadastrados na biblioteca persistente da API e ficam disponíveis para outras seleções e sessões compatíveis; a identidade considera indicador, ativo, moeda, origem e hash do conteúdo normalizado. A listagem é paginada e carrega os snapshots completos somente na seleção. Os parâmetros `source` e `snapshot_json` selecionados são enviados e persistidos com o processamento pela API existente.

- Open Interest exige uma lista não vazia de `observed_at_ms`, `quantity` e `value_usdt`, com timestamps crescentes e valores decimais em string. O contrato USD-M deve corresponder ao ativo da sessão. O seletor não utiliza candles Spot como observações de derivativos.
- Consenso de analistas exige `published_at_ms`, `horizon_end_ms`, `symbol`, `currency` (padrão USDT), `low`, `mean`, `high`, `analyst_count`, `provider` e `source_url` HTTPS. Ativo e moeda devem coincidir com a sessão e a configuração; o horizonte deve terminar após a publicação. Uma lista vazia continua registrando indisponibilidade. O exemplo fictício permanece identificado como MOCK.
- O modal aceita arquivos de até 8 MiB e listas de até 100000 observações, respeitando também o tamanho publicado pelo catálogo. Erros e cancelamentos preservam a fonte anteriormente selecionada. Durante a leitura, o processamento fica bloqueado; sair da análise descarta a leitura pendente.

A API oferece aquisição de Open Interest pela Binance USD-M Futures, limitada aos últimos 30 dias, com paginação e tratamento de limites/indisponibilidade. Períodos anteriores continuam dependendo de arquivos históricos. O formulário de Open Interest abre na aba **Buscar na Binance Futures**, com intervalo e datas UTC; o seletor **Fonte da consulta** oferece a reprodução histórica da ficha 074 com identificação de demonstração. O [guia de Open Interest](open_interest_v0.4.0.md) também preserva o ambiente Mockoon legado para testes independentes. Para consenso de analistas, há uma integração explicitamente fictícia com o [exemplo Mockoon do ANALYST_PRICE_TARGET@1](analyst_price_target_v0.4.0.md), configurada por `CANDLELAB_ANALYST_MOCK_URL`. Os modais também preservam a importação JSON. A validação definitiva e a associação temporal das observações continuam no servidor; lacunas de OI e períodos sem consenso não são preenchidos artificialmente.

Os demais indicadores calculados sobre OHLCV continuam usando a fonte principal da sessão. Parâmetros JSON que representam configuração, como listas de timeframes, não são fontes de observações.

## Indicadores intrabar

Em uma sessão de 5m ou 1h, a duração agregada deve ser, respectivamente, 5 ou 60 minutos. Ao adicionar o indicador, a interface configura esse valor e bloqueia o envio em caso de incompatibilidade. Outros intervalos principais permanecem indisponíveis. Em sessões de 1m, continua possível escolher agregação de 5 ou 60 minutos e usar os próprios candles, sem fonte auxiliar.

A fonte de CVD precisa iniciar à meia-noite UTC do primeiro dia da sessão ou antes. Os demais intrabar precisam cobrir o início do bloco agregado. A aquisição já preenche esses limites. O servidor valida o relógio, a continuidade e a cobertura antes de enfileirar. O worker verifica o hash salvo e lê os minutos em ordem até o fechamento de cada candle principal. O resultado é associado à abertura do candle principal e disponibilizado no fechamento. Não há utilização de minutos futuros, preenchimento de lacunas ou substituição por volume por agressor.

A fórmula original permanece inalterada. Quando a fonte contém histórico anterior adicional, ele também é consumido em ordem, preservando a direção anterior dos dojis e o estado diário do CVD. `bar_open_time_ms` identifica o bloco agregado. As saídas selecionadas, a precisão Decimal50 e o fluxo de exportação são preservados.

```json
{
  "indicators": [
    {
      "key": "delta",
      "indicator_id": "VOLUME_DELTA_INTRABAR@1",
      "parameters": { "aggregate_minutes": 60 }
    }
  ],
  "dataset_sources": { "delta": { "BTCUSDT": "ID_DATASET_1M" } }
}
```

## Correlação e breadth

Cada seletor oferece **Carregar candles de ATIVO**, abrindo o modal com aquele símbolo e o intervalo da sessão fixos. Carregar um segundo ativo preserva o primeiro vínculo. Alterar o ativo de comparação ou o universo remove vínculos anteriores para evitar reutilizar fontes incompatíveis.

O servidor recorta datasets vinculados aos timestamps da sessão antes de persistir os snapshots. Assim, uma fonte já carregada pode conter candles anteriores ou posteriores adicionais. Os candles necessários devem coincidir exatamente em abertura e fechamento; dados ausentes são rejeitados. O contrato dos snapshots JSON manuais permanece exigindo cobertura exata.

No modo de fontes vinculadas, todas as fontes do universo precisam ser selecionadas; não se mistura universo parcialmente vinculado com snapshot manual. Um JSON importado pelo modal é um arquivo de candles Binance de 12 campos por linha, diferente dos snapshots manuais de comparação ou universo.

`policy.analysis_sources` registra ID, ativo, intervalo e hash das fontes. Essa política participa da chave de cache. Datasets vinculados não podem ser excluídos enquanto forem referenciados por análises.

## Verificação

Os testes `test_intrabar_sources.py` da API comparam os três indicadores com o grafo original em 1m, nos fechamentos de 5m e 1h. Verificam prefixos sem dados futuros, lacunas, duplicatas, cobertura, CVD desde meia-noite, agregação incompatível, hashes, API/worker e recorte multiativos. No frontend, `profileSources.test.tsx` cobre os modais, aquisição/importação, seleção automática e preservação de múltiplos vínculos.

## Apresentação dos exemplos 003 e 004

As fontes de `BREADTH_LINE@1` e `BREADTH_RATIO@1` são exibidas abertas por padrão, com um cartão por ativo, seletor de dataset, situação do vínculo e botão Carregar fonte. O modal permite Buscar na Binance ou Enviar JSON. O contador mostra quantas fontes foram selecionadas. Para usar datasets, todos os ativos do universo devem estar vinculados antes de iniciar; também é possível fornecer observações manuais na seção de configurações avançadas. Os campos JSON ficam recolhidos para priorizar o carregamento de candles. A API mantém a verificação de cobertura e sincronização antes de enfileirar.

O universo padrão corresponde aos exemplos do relatório: BTCUSDT, ETHUSDT, BNBUSDT, SOLUSDT e XRPUSDT. Os exemplos usam candles de 1h; a aquisição acompanha o intervalo da sessão escolhida. Ambos classificam cada ativo pelo fechamento atual comparado ao anterior e contam os estáveis separadamente. A Linha A/D acumula altas menos baixas, começando em zero; a Razão A/D divide altas por baixas e permanece ausente quando o denominador é zero. Esse resultado ausente não é tratado como falta de fontes. Alterar a composição do universo ou o início do histórico pode alterar os valores, especialmente o nível acumulado da linha.

## Reutilização de fontes existentes

No modal, ao buscar um período já coberto por uma fonte carregada do mesmo ativo e intervalo, a interface oferece **Usar fonte existente**. Essa opção seleciona o dataset sem consultar novamente a Binance. **Buscar novamente na Binance** permite uma atualização intencional. Um dataset que cobre um período maior também pode ser reutilizado; a cobertura não é tratada como prova de igualdade de conteúdo.

Depois de uma busca ou importação JSON, se a API devolver o ID de um dataset já conhecido pelo seletor, a tela informa que a fonte existente foi reutilizada. O nome do arquivo e a igualdade das datas não são usados como prova de duplicidade. A API permanece responsável pela identificação por conteúdo normalizado, com índices únicos para datasets e candles; dados diferentes ou períodos parcialmente sobrepostos continuam permitidos. A lista de fontes mantém cada ID uma única vez.

Os testes da API em `tests/test_dataset_deduplication.py` verificam a equivalência entre JSON normalizados e entre aquisições Binance/JSON, a publicação concorrente e a preservação de datasets com conteúdo ou períodos diferentes. Os testes de interface verificam a reutilização sem nova busca, a atualização explícita e as mensagens de reimportação.

## Limite total de aquisição

O padrão de `CANDLELAB_MAX_CANDLES` é 300.000, incluindo `.env.example` e Compose. O período de 10/06/2026 00:00 a 23/11/2026 23:59 UTC, em 1m, exige 240.480 candles e cabe nesse limite. O limite por requisição continua separado: no máximo 1.000 candles por página da Binance, com padrão de até 500.

`GET /api/v1/instruments` publica `acquisition_limits`, com o limite total configurado, o máximo por requisição e a duração de cada intervalo em milissegundos. O formulário compartilhado mostra a estimativa do período e bloqueia uma busca que exceda o limite da API. A estimativa considera as aberturas UTC inclusivas, o alinhamento à grade e somente candles já fechados. A mesma validação é executada na API antes da primeira chamada à Binance; a verificação acumulada durante o download é mantida como proteção adicional.

Uma fonte já carregada pode ser reutilizada mesmo que ultrapasse o teto de uma nova aquisição. Nesse caso, o novo download permanece bloqueado. Após alterar a configuração de limite, recarregue a API e o worker e atualize a página para obter os valores atuais. O limite de tamanho de arquivo JSON permanece independente do limite de candles.

## Reprodução histórica 074 pelo fluxo Binance Futures

O seletor **Fonte da consulta** na aba **Buscar na Binance Futures** oferece a fonte oficial (padrão) ou **Demonstração — reprodução histórica 074**. O replay usa um endpoint configurado na API por `CANDLELAB_OPEN_INTEREST_REPLAY_URL`, com formato Binance e dados reais preservados; não é uma consulta online. Consulte o [guia de configuração e validação](binance_futures_replay_074.md). A fonte e o processamento mantêm identificação de demonstração. A reprodução não aplica a retenção de 30 dias, mas só cobre as observações incorporadas e exige BTCUSDT/1h.
