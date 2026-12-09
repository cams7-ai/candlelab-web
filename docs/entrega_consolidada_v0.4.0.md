# Entrega consolidada 0.4.0

Estado atual: [fechamento das pendências 0.4.0](fechamento_pendencias_v0.4.0.md).

Atualização: 26/11/2026. O [relatório consolidado com 127 fichas, 23 estratégias, divergências e evidências](../../candlelab-docs/docs/entrega_consolidada_v0.4.0.md) substitui contagens e listas de pendências históricas desta versão.

Catálogo atual: **126 cálculos, 16 aliases de compatibilidade e 56 estratégias/componentes canônicos, com oito aliases de estratégias**. As 127 fichas têm suporte específico; **Price Target tem contrato de importação, mas o pacote ainda não contém consenso real de analistas**. Não há certificação de equivalência integral com algoritmos proprietários.

## API e dados

`AnalysisRequest.dataset_sources` vincula datasets carregados à correlação/amplitude. Snapshots são validados antes da fila e congelados com proveniência. Os indicadores externos expõem `source`/`snapshot_json`; alvo de analistas valida publicação, horizonte, moeda, fornecedor e URL, sem usar projeções antes da publicação. OI continua sendo contexto Futures, nunca OHLCV Spot.

Novos indicadores: `BREADTH_LINE@1`, `BREADTH_RATIO@1`, `BREADTH_CVI@1`, `OPEN_INTEREST@1`, `ANALYST_PRICE_TARGET@1`, `MOON_PHASES@1`, `TECHNICAL_RATINGS@2`, `PIVOTS_STANDARD@2`, `ANCHORED_VWAP@2`, `TWAP@2`, `MA_RIBBON@2` e `CORRELATION@2`.

`TECHNICAL_RATINGS@2`/`TV_TECHNICAL_RATINGS@2`: grupos all/mas/oscillators; 15 médias e 11 osciladores, média dos grupos. Tendência EMA50 explícita. Nuvem Ichimoku formada 26 barras antes, sem dados futuros; @1 mantém a regra histórica não deslocada.

`RunRequest.execution` é opcional e aceita `UNIFORM_SPOT@1`. Defaults: slippage 5bps, min_notional 5, allocation_pct 95, stop_loss_pct/take_profit_pct 0, end_policy liquidate. A comissão pertence à sessão. Uma posição sem pirâmide; o perfil substitui custos/proteções próprios da folha, não os sinais. Contratos multiativos atômicos não usam esse perfil.

`intrabar_dataset_id` deve conter 1m do mesmo símbolo, cobrindo/reconstruindo exatamente o principal. Indicadores decidem no fechamento principal; execução usa minutos seguintes. Dentro de cada minuto, a ambiguidade OHLC tem prioridade conservadora de stop.

`ORDER_COMBINATION@1` exige o perfil comum via HTTP, 2–8 membros em members_json, buy_rule/sell_rule all/any e sinaliza ORDER_CONFLICT para intenções incompatíveis.

`POST /api/v1/sessions/{id}/quarterly-runs`, com Idempotency-Key, cria sessões por trimestre UTC, capital reiniciado e liquidação final; recortes parciais são marcados. Combinações salvas compatíveis são aceitas. Fontes auxiliares agora são recortadas automaticamente, inclusive em combinações salvas/aninhadas; ver o fechamento atual.

## Interface e exportação

Em **Novo processamento**, use a seleção de fontes na análise. Para backtests compatíveis, habilite o perfil financeiro comum quando desejar seus custos/proteções ou a execução com intrabarras. A opção **Criar sessões trimestrais independentes** também funciona sem esse perfil, usando o motor nativo da estratégia e liquidação final explícita; estratégias que exigem livros, maker ou duas pernas devem usar esse motor, conforme o [fechamento atual](fechamento_pendencias_v0.4.0.md). No gráfico, desenhos retrospectivos e caixas UTC são opcionais; Heikin Ashi transforma somente a apresentação. CSV/JSON mantêm dados causais. O novo PDF da visualização captura o painel atual com desenhos; o PDF financeiro do processamento continua disponível.

## Seleção unificada de indicadores

Atualização de 08/12/2026: a seleção de novas análises oferece uma única opção para cada par abaixo, quando a API publica a versão substituta. O resolvedor mantém os identificadores históricos como aliases; seleções existentes mantêm seus parâmetros e saídas. APIs anteriores continuam oferecendo a opção antiga. Nenhum cálculo, histórico ou contrato da API foi removido.

| Contrato preservado    | Opção para novas análises | Configuração equivalente às saídas antigas                             |
| ---------------------- | ------------------------- | ---------------------------------------------------------------------- |
| `RETURN_CORRELATION@1` | `CORRELATION@2`           | `mode="returns"`, mesmos parâmetros e snapshot                         |
| `MA_RIBBON@1`          | `MA_RIBBON@2`             | `average_type="sma"`, mesmos períodos                                  |
| `ANCHORED_VWAP@1`      | `ANCHORED_VWAP@3`         | `anchor="dataset"`, `source="hlc3"`, `anchor_time_ms=0`, saída `value` |
| `PIVOTS_STANDARD@1`    | `PIVOTS_STANDARD@2`       | `method="traditional"`, `period="day"`, saídas `pivot`, `r1` e `s1`    |
| `DAILY_TWAP@1`         | `TWAP@2`                  | `anchor="day"`, `source="ohlc4"`, `anchor_time_ms=0`, saída `value`    |

Os defaults publicados das versões novas permanecem iguais. Em especial, o VWAP `@2` usa âncora diária por padrão e o TWAP `@2` usa HLC3; reproduzir o comportamento antigo exige as configurações da tabela. EMA, MACD, Donchian, Technical Ratings e VWAP periódico agora são opções configuráveis, conforme a tabela abaixo.

Verificação dos quatro pares adicionais: 1.230 candles reais por par, comparando as saídas antigas com as configurações equivalentes acima, sem diferenças. Isso é uma referência de regressão para esse conjunto; a preservação dos contratos anteriores mantém o comportamento histórico também fora dele.

No backend, `average_calculations.py` compartilha fontes, acumulação de médias/bandas e composição do Ribbon; `pivot_calculations.py` compartilha as fórmulas de pivôs. Os componentes de cada versão preservam relógios, âncoras, reinícios, saídas e políticas de acumulação decimal. Uma referência anterior à refatoração confere 106 configurações sobre 1.230 candles reais e 120 candles de casos extremos, além do catálogo público completo.

### Variantes configuráveis

Os contratos novos `@3` acrescentam configurações sem alterar os 137 contratos históricos. A seleção exibe apenas o contrato configurável quando ele está disponível na API. APIs anteriores continuam oferecendo as versões que suportam. Processamentos salvos mantêm seus identificadores, parâmetros e saídas.

| Família           | Opção para novas análises | Comportamento histórico                                                                                                                                                                                                                                           |
| ----------------- | ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| EMA               | `EMA@3`                   | `initialization="first_close"` reproduz `EMA@2`; `"sma_seed"` reproduz `EMA@1`, com o mesmo período.                                                                                                                                                              |
| MACD              | `MACD@3`                  | `initialization="first_close"` reproduz `MACD@2`; `"sma_seed"` e períodos 12/26/9 reproduzem `MACD@1`, nas saídas `macd` e `signal`.                                                                                                                              |
| Donchian          | `DONCHIAN@3`              | `window="including_current"` reproduz `@2`; `"previous_candles"` reproduz `@1`.                                                                                                                                                                                   |
| Technical Ratings | `TECHNICAL_RATINGS@3`     | `group="mas"`, `ma_rules="unshifted_cloud"` reproduzem `TECHNICAL_RATINGS_MA@1`; `ma_rules="confirmed_cloud"` conserva as regras de `@2`.                                                                                                                         |
| VWAP              | `ANCHORED_VWAP@3`         | `anchor="dataset_period"` e `period_days` reproduzem o reinício de `VWAP_PERIODIC@1` com os mesmos `days`; `source="hlc3"`, `anchor_time_ms=0` e saída `value` conservam o cálculo antigo. Âncoras `dataset` e `day` conservam os modos de VWAP inicial e diário. |

Technical Ratings por múltiplos timeframes permanece um estudo próprio (`TECHNICAL_RATINGS_MTF@1`). O código configurável reutiliza os kernels históricos e as políticas de inicialização, incluindo o contexto Decimal de construção de EMA/MACD. O VWAP usa o acumulador compartilhado e mantém a origem dos períodos no primeiro candle do dataset, mesmo com início explícito posterior.

A regressão congela os 137 contratos anteriores e as saídas de 12 contratos afetados sobre 1.230 candles reais e 120 candles de casos extremos. Testes também comparam cada modo novo com as saídas históricas correspondentes e verificam snapshot HTTP, worker, metadados e seleção da interface.

### Referências canônicas no banco

Novas análises recebidas com identificadores substituídos são normalizadas antes da gravação, incluindo modos, parâmetros e seleção das saídas originais. A proveniência é armazenada como deltas compactos, sem duplicar snapshots de comparação. Repetições de uma mesma solicitação continuam reconhecendo os hashes dos históricos, preservando conflitos para parâmetros ou saídas diferentes.

Nos históricos concluídos, `scripts/migrate_indicator_references.py` acrescenta uma projeção canônica em `indicator_normalization` após comparar os modos antigos e novos com as séries publicadas, candle por candle. Os parâmetros originais, hashes, políticas, metadados e resultados permanecem preservados. O comando faz auditoria por padrão, aceita `--apply` para gravar as projeções e `--rollback` para removê-las. A repetição verifica a proveniência e não repete as alterações. Tarefas não concluídas e registros divergentes são preservados.

### Remoção dos registros substituídos

Os 16 nomes antigos agora pertencem à tabela de aliases, fora dos 126 registros do catálogo. A validação dos parâmetros antigos continua estrita; o cálculo é encaminhado ao contrato canônico com os modos fixados e a projeção das saídas históricas. A normalização da persistência e o resolvedor usam a mesma tabela.

`GET /api/v1/indicators` publica `INDICATORS@2`, os registros canônicos em `items` e o mapa compacto de nomes antigos em `aliases`. A descrição de uma seleção histórica é consultada em `GET /api/v1/indicators/{indicator_id}` somente quando necessária para edição, submissão ou PDF. A interface também continua funcionando com APIs anteriores que ainda publicam os nomes antigos no catálogo.

Os comportamentos de acumulação e relógio necessários aos históricos são políticas pequenas dos aliases. Não há mais registradores independentes para esses 16 nomes. Os snapshots, hashes e resultados do banco permanecem preservados.

### Núcleos matemáticos compartilhados

SMA/EMA, Wilder, diferença entre EMAs, MACD, reduções de janela, canais de preço, desvio padrão populacional, True Range, RSI, ROC e os momentos/projeções de regressão linear passam a usar `candlelab/domain/indicators/kernels.py`. As classes históricas e os contratos configuráveis reutilizam as fórmulas, com políticas explícitas para inicialização, acumulação Decimal, valores ausentes e inclusão do candle atual. A soma incremental mantém sua ordem original de operações; a redução completa da janela mantém seu arredondamento histórico.

As referências anteriores às alterações verificam 444 cenários dos primeiros núcleos e mais 360 cenários de Wilder, desvio padrão, diferença entre EMAs e True Range, além de 24 séries do grafo sobre candles reais e casos extremos. O catálogo e as descrições dos aliases permanecem idênticos. Wilder mantém sua soma inicial; a variante contígua mantém o reinício após valores ausentes. Klinger e Chaikin compartilham a diferença entre EMAs, preservando suas fontes; ATR/ADX mantêm o tratamento original do primeiro candle. Não há alteração de registros, parâmetros, snapshots ou resultados persistidos.

RSI/SeriesRSI compartilham cálculo de variações, ganhos/perdas e normalização, mantendo suas sementes incremental e contígua e reutilizando a recorrência Wilder. ROC compartilha a fórmula e a janela com avanço antes ou depois da avaliação. LSMA, correlação temporal e canal de regressão compartilham média, produto cruzado e projeção, preservando a construção das coordenadas e suas variâncias. Mais 700 cenários congelados e 26 séries reais/sintéticas verificam esses comportamentos, inclusive em contextos Decimal diferentes.

### Auditoria abrangente de reuso

A revisão dos 46 módulos consolidou também movimento direcional/DX, estatísticas de correlação, fontes OHLC, retornos percentuais, normalização estocástica, janelas de média e produtos ponderados. As políticas explícitas preservam arredondamento, ordem de multiplicação, valores ausentes e primeiro candle.

A regressão cobre o catálogo inteiro em 852 cenários congelados: 126 registros e 16 aliases, dados reais e casos extremos, em três precisões de construção. O script `scripts/audit_indicator_reuse.py` da API permite repetir a busca estrutural por blocos de cálculo entre módulos; a revisão terminou sem ocorrências segundo o critério documentado no README da API. Regras próprias de calendário, pivôs, ranking, perfis e agregação permanecem nos indicadores correspondentes.

## Dependências e validação

Astronomy Engine 2.1.19 fixado em pyproject e locks; sincronize o ambiente Python e reconstrua os serviços em outras instalações. Sem dependência JS nova, migração destrutiva ou deploy automático. Testes, compatibilidade e capturas estão no relatório consolidado. Os 124 contratos antigos de indicadores, 62 de estratégias e 31.000 pontos históricos permaneceram idênticos.

## Estratégias canônicas e compatibilidade — 09/12/2026

O catálogo contém **56 estratégias/componentes canônicos** e **oito aliases de compatibilidade**, que preservam os 64 contratos anteriores. `TV_BOLLINGER_DIRECTED_STOP@1` aponta para `TV_BOLLINGER_STOP@1`; o schema antigo continua exigindo `direction=1`. `TV_PRICE_CHANNEL@1` aponta para `TV_CHANNEL_BREAKOUT@1`, preservando os defaults antigos de janela 20 e tick zero. Os defaults canônicos de Channel Breakout continuam sendo 5 e 0,01.

`GET /api/v1/strategies` publica `STRATEGIES@2`, com `items` canônicos e `aliases` separados. `GET /api/v1/strategies/{strategy_id}` descreve cada contrato, inclusive antigo. Novos seletores mostram somente os canônicos; configurações, processamentos, detalhes e exportações resolvem descrições antigas sob demanda. A compatibilidade com APIs anteriores permanece disponível.

Os aliases compartilham os cálculos e planejadores canônicos, mantendo seus schemas e os rótulos históricos dos eventos. Os IDs de processamentos e configurações salvos não são reescritos; a idempotência das solicitações antigas permanece preservada. As cinco famílias de regras corrigidas e Technical Ratings têm somente o registro @2; os contratos @1 são aliases com políticas históricas fixas. Estratégias legadas e do relatório com diferenças de aquecimento e validação mantêm suas identidades.

Predicados de cruzamento e leitura de features passaram a ser compartilhados em `strategy_rules.py`; o ramo repetido de `grid_orders` foi removido. A referência anterior à unificação congela 64 descrições e 146 execuções completas, incluindo sinais, ordens, preços, custos, patrimônio, ledger, motivos, políticas e metadados. `scripts/audit_strategy_reuse.py` da API verifica os registros canônicos e os aliases. O modo demo continua ilustrativo, sem motor financeiro no navegador.

As cinco famílias de regras corrigidas e Technical Ratings publicam somente @2; os seis IDs @1 são aliases com políticas históricas fixadas, preservando schemas, componentes, sinais e idempotência. As oito compatibilidades não são registros adicionais no catálogo.
