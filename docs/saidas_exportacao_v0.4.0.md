# Saídas de indicadores e arquivos completos — 0.4.0

Registro da etapa de saídas/exportação. A [continuação com 31 novos registros de cálculo](indicadores_mercado_v0.4.0.md) atualiza o catálogo, as validações e as pendências.

Atualizado em 25/11/2026. Implementadas seleção de saídas e exportação integral das séries de análises em CSV/JSON. Não foram acrescentadas fórmulas: permanecem **28 registros de cálculo**, **62 estratégias/componentes** e executores específicos para as **23 fichas**. A lista dos 127 indicadores continua parcialmente atendida.

## Utilização

Em **Novo processamento → Análise de indicadores**, adicione suas seleções e marque as saídas que deseja em cada grupo. Todas começam selecionadas; é necessário manter pelo menos uma por indicador. A interface bloqueia o envio se uma seleção ficar vazia. Parâmetros, versão e saídas escolhidas ficam no snapshot do processamento e aparecem nos parâmetros efetivos, inclusive no PDF.

Por exemplo, MACD pode publicar apenas `histogram`, enquanto DMI pode publicar apenas `adx`. As demais dependências são calculadas internamente pelo mesmo grafo. Análises anteriores continuam mostrando todas as saídas que publicaram; os registros existentes não são reescritos.

Após concluir a análise, a tabela da sessão oferece **Exportar CSV**, **Exportar JSON** e o PDF existente. CSV/JSON percorrem as séries completas, independentemente do zoom, do intervalo visível ou da quantidade de páginas. A seleção de outro processamento não altera o alvo do botão escolhido.

- **CSV:** uma linha por candle, colunas de abertura em milissegundos/ISO UTC e todas as saídas publicadas. UTF-8 com BOM, vírgulas e campos entre aspas. Strings decimais são escritas sem arredondamento; zero permanece zero e valor ausente fica vazio.
- **JSON:** contrato `INDICATOR_SERIES_EXPORT@1`, com os pontos completos, strings decimais, `nulls`, snapshot do processamento, política, parâmetros, metadados e descrição/hash do dataset.
- **PDF:** conserva seleção, parâmetros e candles; não incorpora as séries numéricas completas ou os painéis dos indicadores. Para esses valores, utilize CSV/JSON ou a API.

Os timestamps das linhas são âncoras de abertura; os cálculos ficam conhecidos no fechamento. Timestamps de origem dos pivôs podem ser selecionados e exportados, mas não são desenhados como preços. O JSON informa `availability=candle_close`.

Os arquivos são gerados após conferir dataset/hash, contagem de pontos, extremos temporais e correspondência com os metadados. Falha intermediária, cursor repetido ou séries truncadas não oferecem um arquivo parcial. A tela exibe o erro e permite tentar novamente. Mudança de sessão cancela a leitura; exclusão e exportação não são executadas simultaneamente. A exportação utiliza memória do navegador; não foi criado serviço de geração assíncrona para arquivos grandes.

O modo demonstração continua exigindo API/worker conectados para criar análises, sem inventar resultados. O [contrato da API](../../candlelab-api/docs/saidas_exportacao_v0.4.0.md) descreve compatibilidade e normalização do campo `outputs`.

## Validação

- **809 testes da API**, **quatro integrações reais** e **218 testes do frontend** aprovados. As integrações usam bancos UUID/chaves exclusivas com limpeza automática. Dois testes HTTP antigos opt-in do frontend permanecem ignorados na suíte comum.
- Ruff, TypeScript, Prettier, OpenAPI e builds normal/demo aprovados; versão mantida em 0.4.0, sem dependências novas.
- Seleção de saída validada para os 28 cálculos; snapshots antigos e idempotência preservados; publicação pelo worker e reconexão com MongoDB real verificadas.
- Testes de arquivo conferem precisão decimal extensa, `null`, zero, snapshot, metadados, páginas sucessivas, falha na segunda página, cursor repetido e conteúdo incompleto.
- Chrome 158 com API/worker reais: seis seleções, saídas restritas de MACD/DMI/pivôs, 865 pontos, recarga, desktop/celular e download de CSV/JSON/PDF. Para o ensaio de exportação, o roteiro reencaminha requisições de leitura para páginas reais de 200 pontos: cada formato percorreu **cinco páginas**, dez no total, sem substituir as respostas por dados fictícios. O JSON foi confrontado com os pontos da API; o CSV contém **865 linhas de dados e oito colunas** nesse cenário.

A fixture de 865 candles incluída na API é um ensaio de integração, sem comparação com fonte ao vivo ou demonstração de rentabilidade. Os processos e bancos dedicados foram removidos ao terminar. MongoDB/Redis existentes e dados principais foram preservados.

## Reprodução e evidências

Prepare API/worker em `127.0.0.1:18004` com banco **exclusivo de teste** e CORS para `http://127.0.0.1:15175`. Compile com `VITE_API_BASE_URL=http://127.0.0.1:18004` e faça preview em 15175. Com Playwright e Chrome disponíveis:

```sh
CANDLELAB_VISUAL_TEST=1 node scripts/validate-indicator-outputs.cjs
```

As variáveis `PLAYWRIGHT_MODULE_PATH`, `CHROME_BIN`, `CANDLELAB_VISUAL_FIXTURE` e `CANDLELAB_VISUAL_OUTPUT` configuram o ambiente. O roteiro cria dados e arquivos reais; o responsável pelo ensaio deve encerrar seus processos e remover somente seu banco dedicado.

- [Resultados e seleções verificadas](evidencias_saidas_v0.4.0/results.json).
- [Gráfico desktop](evidencias_saidas_v0.4.0/analysis-1440.png).
- [Gráfico celular](evidencias_saidas_v0.4.0/analysis-390.png).

## Pendências

Demais indicadores dos 127; composição de ordens/proteções; fontes externas e visualizações adicionais; política financeira uniforme, sessões trimestrais e revisões versionadas das divergências já registradas, inclusive Technical Ratings/Ichimoku. A exportação de séries e a seleção de saídas deixaram de ser pendências.
