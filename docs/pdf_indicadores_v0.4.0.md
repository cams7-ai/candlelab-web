# Painéis de indicadores no PDF de análises — 0.4.0

**Atualização de 10/12/2026 — apresentação dos indicadores:** o relatório reconhece os grupos OHLC de volume (CVD Intrabar e Volume Delta Intrabar) e preserva seus candles individuais. Quando a camada **Desenhos retrospectivos** está ativa, a exportação reutiliza a geometria da aplicação para Ichimoku, Alligator, Zigzag, fractais, divergências, gaps, canais, pivôs, faixas de médias e fases lunares, ocultando as linhas causais substituídas. A preferência é capturada ao iniciar a exportação, junto da janela temporal e da opção de último pitchfork; desativar os desenhos mantém as séries causais. As estatísticas conservam os valores originais. O PDF também desenha os limiares configurados nos metadados, apresenta séries de estado em degraus e exporta o calendário de sazonalidade em barras e tabela dos 12 meses, usando a última observação persistida, independente do recorte do gráfico. As linhas mantêm a amostragem declarada para impressão; os histogramas preservam uma barra por candle, com sinal, zero e lacunas nas posições originais. A camada **Barras de volume** é capturada ao iniciar a exportação e controla a inclusão do volume original dos candles em análises e backtests, inclusive quando não há outro indicador de volume. Desativá-la não remove as saídas selecionadas dos indicadores. O relatório não é uma captura do zoom da tela.

**Refatoração de 10/12/2026 — tabelas e séries compartilhadas:** `src/pdfTable.ts` concentra normalização de células, quebra de texto, medição e paginação, preservando os estilos de cada tabela, os cabeçalhos repetidos e a divisão de linhas extensas do histórico. `src/runSeries.ts` concentra a leitura paginada usada pelos gráficos e pelas exportações PDF/CSV/JSON. Os indicadores destinados à exportação mantêm a ordem e eventuais duplicatas recebidas para que as validações existentes detectem dados inválidos; a preparação do gráfico continua deduplicando e ordenando os timestamps. Eventos são deduplicados por ID. A janela selecionada e os cálculos financeiros mantêm o comportamento anterior.

**Atualização de 10/12/2026 — janela de tempo nos gráficos:** em **Detalhe da sessão → Comparar processamentos → Exportar PDF**, uma janela de tempo ativa recorta os gráficos de candles, indicadores e patrimônio pelos horários de abertura, com limites inclusivos. Os painéis e suas estatísticas usam somente os pontos do recorte. As séries completas continuam sendo carregadas e validadas antes do recorte, preservando aquecimento, valores originais e a identificação do processamento. Resumo financeiro e histórico de sinais/execuções permanecem integrais. Sem janela ativa, os gráficos mostram o período completo. A seleção é capturada no clique; mudanças posteriores não alteram o PDF em geração. Uma janela sem candles da execução é informada como erro, sem gerar um documento de outro período.

Registro histórico da etapa de 25/11/2026. As contagens, validações e pendências abaixo descrevem aquela etapa. Para o estado atual, consulte o [fechamento da 0.4.0](fechamento_pendencias_v0.4.0.md), e o [guia de PDF de backtests](pdf_backtests_v0.4.0.md). Referências atualizadas em 26/11/2026.

Nesta etapa, o PDF de uma **análise independente concluída** passa a incluir os painéis de todas as saídas selecionadas, além de identificação, parâmetros e candles. O catálogo então continha **118 registros de cálculo e 62 estratégias/componentes**, com executores para as 23 fichas; esta etapa não acrescentou fórmulas e ainda não completava o suporte às 127 fichas.

## Uso e conteúdo

Na sessão, em **Comparar processamentos**, use **Exportar PDF** na linha da análise concluída. O documento inclui:

- identificação e snapshot efetivo da seleção/parâmetros;
- visão dos candles da janela ativa ou do período completo, com agregação OHLC explicitada;
- painéis vetoriais das séries selecionadas, separados por painel e unidade;
- tabelas com coluna, contagem de valores válidos, mínimo, máximo e último valor válido original;
- tabela separada de origens temporais, com valor em UTC ms e horário UTC, sem contaminar escalas de preço/volume;
- cabeçalhos, rodapés e paginação em todas as páginas, sem resumo financeiro ou legenda de ordens para análises.

Até quatro séries são desenhadas por página para manter a leitura. Um painel com mais séries é dividido; cada página identifica suas colunas e sua própria escala. Preço, volume, razão, índice, rating e estado são apresentados com suas unidades. Colunas temporais não são tratadas como preço. Séries sem valores válidos continuam listadas e recebem mensagem explícita; zero válido continua zero.

Os painéis de preço são apresentados em páginas de indicadores, com o mesmo período UTC; o gráfico de candles permanece em sua própria página. Não é uma captura do viewport da interface nem uma reprodução de objetos geométricos interativos.

## Leitura completa e falhas

A coleta e a validação abrangem o snapshot completo; a janela ativa é aplicada somente à apresentação dos gráficos, após essas conferências.

A exportação recarrega da API o processamento da linha escolhida, o dataset indicado pelo snapshot e **todas as páginas** de indicadores e candles. Não utiliza a série arredondada do gráfico, o processamento atualmente selecionado ou somente a área visível. Confere tipo/status, ID recebido, vínculo à sessão, dataset/hash, contagem, endpoints temporais, ordem, chaves e alinhamento entre candles e séries.

A validação das séries é compartilhada com CSV/JSON em `analysisExport.ts`; `loadAnalysisData` fornece o snapshot autoritativo. `analysisPdf.ts` prepara os painéis, estatísticas e representação vetorial, e `runPdf.ts` mantém a estrutura geral do relatório. Falha, cancelamento ou conteúdo incompleto não produz download parcial. Não foi necessário mudar endpoints, persistência ou contratos da API.

Esta etapa concluiu os painéis no PDF de análises independentes. Posteriormente, os painéis também foram implementados nos PDFs de estratégias/backtests; consulte o [comportamento atual e seus limites](pdf_backtests_v0.4.0.md).

## Redução visual, precisão e lacunas

O PDF usa até 240 faixas temporais por série. Nas linhas, preserva primeiro, mínimo, máximo e último ponto de cada faixa em ordem. Identificadores de segmentos impedem ligar pontos separados por valores ausentes; pontos isolados são desenhados. Nos histogramas, representa extremos positivo/negativo de cada faixa, **sem somar volumes**. Zero válido é marcado na linha de base. A legenda explica a redução visual.

Todas as séries completas são lidas antes da redução. As estatísticas usam todos os pontos: mínimos e máximos são comparados diretamente como strings decimais, inclusive quando diferenças ultrapassam a precisão de `Number`. As tabelas preservam os valores originais e usam ponto decimal; não reutilizam valores arredondados do gráfico. Eixos são formatados para leitura e usam notação científica quando necessário.

Somente as coordenadas gráficas usam `Number`. Valores fora dessa representação, escalas inválidas e timestamps inválidos interrompem a geração, com orientação para utilizar CSV/JSON quando aplicável. Esses formatos continuam preservando todas as linhas e strings decimais originais. O PDF é uma representação visual do período completo, **não uma tabela de todos os valores individuais**.

Cores são próprias para impressão e as tabelas identificam cada série. Textos e tabelas longos têm quebra de linha/paginação. A identificação de análises e a formatação de seleções sem parâmetros também foram corrigidas para evitar rótulo de estratégia e separadores duplicados.

## Validação desta etapa

**240 testes do frontend** aprovados; dois testes HTTP antigos opt-in permanecem ignorados na suíte comum. TypeScript, Prettier e builds normal/demo aprovados. Testes cobrem limites de amostragem, extremos, ordenação, lacunas, histogramas sem soma, agrupamento/unidades, divisão em páginas, dados ausentes, zero, origens, alinhamento, snapshots, dados incompletos, precisão decimal, enums/fluxos existentes e geração sem finanças. Testes HTTP simulados verificam recarga de todas as páginas e ausência de download parcial.

Chrome 158.0.8127.88 verificou uma análise real com 1.200 pontos e 12 colunas selecionadas. O PDF final tem **oito páginas**, incluindo cinco páginas de painéis e uma de origens temporais; todas as colunas foram verificadas por extração de texto. A exportação buscou **seis páginas reais de indicadores e seis de candles**, após os testes CSV/JSON, provando independência do viewport/cache.

As oito páginas finais foram renderizadas com Poppler e inspecionadas visualmente, incluindo cabeçalhos/rodapés, tabelas, séries com muitas casas decimais, histograma zero e origens. O SHA-256 do PDF e as páginas revisadas constam no resultado. Não houve erros de página ou respostas HTTP≥400 no ensaio final. Recarga, zoom e viewports 1440/390 também passaram.

As fórmulas e fontes de cálculo da API não foram alteradas; o catálogo 118/62 foi conferido. A validação com serviços reais cobre os endpoints já existentes utilizados pelo novo fluxo. Não houve dependências novas; versão mantida em 0.4.0.

## Reprodução e evidências

API/worker em `127.0.0.1:18004`, banco **exclusivo de teste**, CORS para `http://127.0.0.1:15175`. Frontend compilado com `VITE_API_BASE_URL=http://127.0.0.1:18004` e preview em 15175. Com Chrome e Playwright disponíveis:

```sh
CANDLELAB_VISUAL_TEST=1 node scripts/validate-analysis-pdf.cjs
```

O roteiro lê a referência geométrica de 1.200 candles da API, cria uma análise pela interface e baixa CSV/JSON/PDF. Configure `PLAYWRIGHT_MODULE_PATH`, `CHROME_BIN` e `CANDLELAB_VISUAL_OUTPUT` conforme o ambiente. Para revisar todas as páginas com Poppler:

```sh
mkdir -p tmp/pdfs
pdftoppm -scale-to 1400 -png analysis-panels.pdf tmp/pdfs/page
pdftotext -layout analysis-panels.pdf tmp/pdfs/analysis.txt
```

O responsável deve encerrar seus processos e remover somente seu banco dedicado. O ensaio executado removeu os processos próprios e o banco UUID; preservou serviços/dados existentes, sem flush do Redis. A fixture é de integração, sem aquisição ao vivo ou demonstração de rentabilidade.

- [PDF completo de exemplo](../../candlelab-docs/output/pdf/candlelab_analise_indicadores_v0.4.0.pdf).
- [Resultados do ensaio e verificação do documento](evidencias_pdf_v0.4.0/results.json).
- [Painel de preço e valores originais](evidencias_pdf_v0.4.0/page-3.png).
- [Histograma com zero válido](evidencias_pdf_v0.4.0/page-7.png).
- [Origens temporais](evidencias_pdf_v0.4.0/page-8.png).
- [Fórmulas geométricas usadas no ensaio](geometria_causal_v0.4.0.md).

## Pendências registradas nesta etapa

A lista abaixo é histórica. Painéis em PDFs de backtests, intrabarras, fontes externas, composição de ordens, políticas financeiras, sessões trimestrais e revisões de Ratings tiveram entregas posteriores, descritas na [entrega consolidada](entrega_consolidada_v0.4.0.md) e no [fechamento atual](fechamento_pendencias_v0.4.0.md). Para os limites atuais, consulte esses documentos.

Painéis de indicadores nos PDFs de estratégias/backtests; objetos/cores/desenhos nativos e tabelas por observação no PDF; demais fichas dos 127 e equivalências parciais; vínculo intrabar entre datasets e uso na execução; fontes externas/multiativos/derivativos; composição de ordens/proteções; políticas financeiras uniformes e sessões trimestrais; Ratings completo e revisões versionadas anteriores.
