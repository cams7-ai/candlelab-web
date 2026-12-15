# Indicadores no PDF de estratégias e backtests — 0.4.0

**Atualização de 15/12/2026 — volume junto aos candles:** quando o painel de volume está presente, o PDF permite encaixá-lo abaixo dos candles na mesma página mesmo com stops ou outros indicadores sobrepostos ao preço. As escalas permanecem independentes. As estatísticas dos indicadores sobrepostos são apresentadas depois das estatísticas do volume, com paginação própria quando necessário; a verificação de espaço mantém a quebra de página se o painel não couber.

**Refatoração de 10/12/2026 — tabelas e séries compartilhadas:** `src/pdfTable.ts` concentra normalização de células, quebra de texto, medição e paginação, preservando os estilos de cada tabela, os cabeçalhos repetidos e a divisão de linhas extensas do histórico. `src/runSeries.ts` concentra a leitura paginada usada pelos gráficos e pelas exportações PDF/CSV/JSON. Os indicadores destinados à exportação mantêm a ordem e eventuais duplicatas recebidas para que as validações existentes detectem dados inválidos; a preparação do gráfico continua deduplicando e ordenando os timestamps. Eventos são deduplicados por ID. A janela selecionada e os cálculos financeiros mantêm o comportamento anterior.

**Atualização de 10/12/2026 — janela de tempo nos gráficos:** em **Detalhe da sessão → Comparar processamentos → Exportar PDF**, uma janela de tempo ativa recorta os gráficos de candles, indicadores e patrimônio pelos horários de abertura, com limites inclusivos. Os painéis e suas estatísticas usam somente os pontos do recorte. As séries completas continuam sendo carregadas e validadas antes do recorte, preservando aquecimento, valores originais e a identificação do processamento. Resumo financeiro e histórico de sinais/execuções permanecem integrais. Sem janela ativa, os gráficos mostram o período completo. A seleção é capturada no clique; mudanças posteriores não alteram o PDF em geração. Uma janela sem candles da execução é informada como erro, sem gerar um documento de outro período.

Implementação inicial em 25/11/2026; comportamento de janela atualizado em 10/12/2026.

## Comportamento

A ação **Exportar PDF** nos backtests concluídos agora recarrega o processamento da linha, os eventos, o patrimônio e todas as páginas de indicadores. Busca o dataset do snapshot (ou o dataset da sessão para históricos sem snapshot) e recarrega todos os candles. Verifica identidade do processamento e vínculo à sessão. O gerador confere snapshot/hash quando existente, quantidade, período, ordem e alinhamento exato entre candles e indicadores; recusa valores inválidos e conjuntos incompletos.

O resumo financeiro, os parâmetros efetivos, os candles/operações e o histórico permanecem no documento. Ao final, acrescenta painéis vetoriais dos indicadores gravados, com escalas por painel/unidade, até quatro séries por painel e estatísticas originais (válidos, mínimo, máximo e último válido). Usa o mesmo modelo/renderizador das análises independentes em `analysisPdf.ts`, sem recalcular indicadores ou modificar a API, suas fórmulas e seus contratos. Origens `timestamp_ms` permanecem em tabelas separadas. Linhas preservam lacunas; histogramas mostram extremos por faixa, com zero como referência, sem somar valores.

## Compatibilidade e limites

- Nos backtests, saídas opcionais podem não existir em alguns candles. Essas ausências viram lacunas exclusivamente na cópia de apresentação, com aviso e contagem no PDF. Não são interpoladas nem gravadas de volta.
- Metadados persistidos têm prioridade. Históricos sem metadados usam o mapeamento legado existente, com aviso explícito. Saídas desconhecidas ficam em painéis individuais com unidade não classificada; não recebem unidade de preço por suposição.
- Históricos sem snapshot de dataset recebem aviso: período/alinhamento podem ser conferidos, mas não há hash histórico disponível para comprovar a origem.
- A validação estrita das análises independentes e de seus CSV/JSON foi preservada: não aceita saídas faltantes ou extras.
- O helper puro `buildRunPdf` ainda aceita a chamada antiga sem `indicators` para compatibilidade. A interface envia a coleção completa em toda exportação de backtest, inclusive quando vazia (nesse caso o gerador bloqueia o documento incompleto).
- Coordenadas gráficas usam `Number`; estatísticas mantêm as strings decimais originais e comparação decimal exata. Valores que excedam a capacidade do gráfico causam erro. Há até 240 faixas temporais por painel, sem depender do zoom da tela. O PDF é uma visão resumida, não uma planilha ponto a ponto.
- Desenhos e preenchimentos nativos especiais, perfis volumétricos e caixas de gaps continuam fora desta visualização genérica.

## Validação

**245 testes aprovados e dois ignorados**, em 29 arquivos aprovados e um ignorado. Casos novos cobrem séries opcionais, ausência de mutação, histórico legado, saídas desconhecidas, snapshot divergente, paginação incompleta, valores inválidos, desalinhamento, resumo financeiro com painéis e exportação paginada pela interface. A suíte existente de análises/PDF também passou. TypeScript, Prettier e builds conectado/demo aprovados.

Chrome 158, API/worker reais e MongoDB/Redis locais: execução `TV_MACD@1` com 1.200 candles horários da fixture de geometria. Download pela linha do histórico, com seis requisições paginadas de indicadores e seis de candles (páginas reais limitadas a 200). Documento A4 horizontal com 13 páginas: identificação, resumo/parâmetros, candles/patrimônio, histórico e MACD/sinal/histograma. Todas as páginas foram renderizadas por Poppler e inspecionadas; sem erros HTTP/JavaScript. Teste desta etapa em desktop de 1440 px. Processos próprios encerrados e banco temporário exclusivo removido, sem limpar Redis ou bancos de uso normal.

Nenhum código da API foi alterado; esta etapa não executou novamente sua suíte completa. A contagem anterior de 1.431 testes e oito integrações reais continua como registro da etapa anterior, não como nova execução.

- [Resultados do navegador](evidencias_backtest_pdf_v0.4.0/results.json).
- [Candles e patrimônio](evidencias_backtest_pdf_v0.4.0/pagina-03.png).
- [Painel MACD](evidencias_backtest_pdf_v0.4.0/pagina-13.png).
- PDF de amostra: `../../candlelab-docs/output/pdf/candlelab_backtest_indicadores_v0.4.0.pdf`.
- Reprodução: API/worker e banco exclusivos, frontend conectado em 15175, API em 18004; `CANDLELAB_VISUAL_TEST=1 node scripts/validate-backtest-pdf.cjs` com Playwright/Chrome disponíveis. A limpeza dos serviços e banco deve ser feita pelo responsável pelo ambiente de teste.
