# Componentes adicionais de momentum e médias — 0.4.0

Registro histórico desta etapa. Estado atual: [98 cálculos, tendências e sessões UTC](tendencias_sessoes_v0.4.0.md).

Atualizado em 25/11/2026. Implementados **dez registros novos**, elevando o catálogo de **74 para 84 cálculos**. Permanecem 62 estratégias/componentes e executores específicos para as 23 fichas. Os registros incluem versões e não correspondem diretamente a 84 fichas distintas dos 127.

## Entrega

Em **Novo processamento → Análise de indicadores**, estão disponíveis StochRSI, McGinley Dynamic, RCI, RCI Ribbon, Klinger, Stochastic Momentum Index, SMI Ergodic com histograma, Relative Vigor, Relative Volatility e mediana com EMA/bandas ATR.

Os formulários recebem defaults, títulos e limites do catálogo. Seleção de saídas, snapshots, recarga e exportação CSV/JSON utilizam os fluxos existentes, sem duplicação de fórmulas no frontend. O catálogo de demonstração foi regenerado; criar análises continua exigindo API/worker conectados. Nenhuma estratégia de trading passou a usar esses indicadores automaticamente.

A [documentação da API](../../candlelab-api/docs/componentes_avancados_v0.4.0.md) relaciona as fichas053/059/060/086/088/090/091/099/103/104/106 e registra as convenções.

## Apresentação e diferenças

- **StochRSI:** K/D em 0–100. O RSI interno preserva a convenção da edição local, sem alterar `RSI@1`. Faixa de RSI nula deixa valores ausentes. Com defaults, K pode começar no índice 29 e D no 31.
- **McGinley:** sobre o preço; semente no primeiro fechamento e sem fator k adicional. Estado zero ou módulo fora de 10^-100…10^100 faz a análise falhar com erro explícito. A média não é reiniciada nem limitada artificialmente ao preço.
- **RCI/Ribbon:** escala −100…100; Spearman com postos médios em empates. Série constante produz ausência. As linhas9/26/52 possuem aquecimentos independentes.
- **Klinger:** Volume Force calculada de OHLCV do anexo revisado, seguida de EMAs34/55 e sinal13. Empates de H+L+C usam tendência negativa. Não utiliza a antiga força senoidal hipotética nem se apresenta como paridade com toda variante nativa.
- **SMI de amplitude:** distância ao centro da amplitude H/L, com dupla suavização e escala −100…100.
- **SMI Ergodic:** razão de variações duplamente suavizadas, escala−1…1. Seu histograma fica separado em −2…2. Não é o SMI de amplitude nem o True Strength escalado em 100.
- **Relative Vigor:** razão de corpo/amplitude em −1…1, filtro simétrico e SMA. **Relative Volatility:** desvio do fechamento e direção, em 0–100. Os nomes e painéis distinguem os dois “RVI”.
- **Mediana/bandas:** HL2, janela par/ímpar, EMA da mediana e ATR. As quatro linhas ficam no preço.

A recuperação de valores ausentes e os aquecimentos seguem as políticas explícitas da versão; configurações degeneradas podem diferir da propagação de NaN dos scripts float. Não foram acrescentados todos os níveis horizontais, cores nativas ou painéis completos no PDF. O PDF mantém seleção/parâmetros e candles; CSV/JSON preservam as séries completas em strings decimais.

## Validação

- **1.144 testes da API**, **quatro integrações reais** e **221 testes do frontend** aprovados. As integrações usam MongoDB/Redis, bancos UUID e chaves exclusivos com limpeza automática. Dois testes HTTP antigos opt-in do frontend permanecem ignorados na suíte comum.
- **11 casos independentes para dez registros**, em 300 candles; SMI Ergodic tem casos separados para indicador/sinal e histograma. Nulls comparados exatamente; referências float com tolerância relativa 1e-9 e absoluta 1e-8. Arquivos e SHA-256 de origem preservados.
- Testes de causalidade, isolamento, precisão ambiente, empates, mediana par/ímpar, zeros, aquecimento, recuperação, magnitude McGinley e HTTP/worker. StochRSI foi persistido e reaberto com MongoDB real.
- Ruff, TypeScript, Prettier e builds normal/demo aprovados; fixture reextraída sem importar os cálculos do aplicativo e conferida byte a byte. Sem dependências novas; versão mantida em 0.4.0.
- Chrome 158 com API/worker reais: SMA2 de controle, McGinley14, StochRSI14/14/3/3(K), RCI14, Klinger34/55/13 e SMI10/3/3. Conferidos 865 pontos, recarga, zoom, desktop/celular, McGinley calculado independentemente, warmups e seleção de saídas. CSV/JSON percorreram cinco páginas reais de 200 pontos por formato; o CSV tem 865 linhas e nove colunas nesse cenário. PDF de parâmetros também baixado.

A fixture de 865 candles é um ensaio de integração, sem fonte ao vivo ou evidência de rentabilidade. Os processos e banco UUID temporários foram removidos ao terminar. Serviços existentes e dados principais foram preservados, sem flush do Redis.

## Reprodução e evidências

API/worker em `127.0.0.1:18004`, com banco **exclusivo de teste**, CORS para `http://127.0.0.1:15175` e frontend compilado com `VITE_API_BASE_URL=http://127.0.0.1:18004`, em preview em 15175. Com Chrome e Playwright disponíveis:

```sh
CANDLELAB_VISUAL_TEST=1 node scripts/validate-advanced-indicators.cjs
```

Use `PLAYWRIGHT_MODULE_PATH`, `CHROME_BIN`, `CANDLELAB_VISUAL_FIXTURE` e `CANDLELAB_VISUAL_OUTPUT` para configurar o ambiente. O roteiro cria dados/downloads; o responsável pelo ensaio deve encerrar seus processos e remover somente seu banco dedicado.

- [Resultados e seleções verificadas](evidencias_avancados_v0.4.0/results.json).
- [Gráfico desktop](evidencias_avancados_v0.4.0/analysis-1440.png).
- [Gráfico celular](evidencias_avancados_v0.4.0/analysis-390.png).

## Pendências

Demais fichas dos 127; pipeline intrabar completo; fontes externas/multiativos/derivativos; composição de ordens/proteções; políticas financeiras uniformes e sessões trimestrais; visualizações geométricas/deslocadas e painéis no PDF; grupo completo de Ratings e revisões versionadas de divergências anteriores. Os cinco indicadores que iniciaram esta etapa — StochRSI, McGinley, RCI, Klinger e Stochastic Momentum — deixaram de ser pendências de cálculo.
