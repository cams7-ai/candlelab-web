# Tendências, stops de referência e sessões UTC — 0.4.0

Registro histórico desta etapa. Estado atual: [104 cálculos e contexto causal](contexto_causal_v0.4.0.md).

Atualizado em 25/11/2026. Implementados **14 novos registros**, elevando o catálogo de **84 para 98 cálculos**. Permanecem **62 estratégias/componentes** e executores específicos para as **23 fichas de estratégias**. Registros, variantes e fichas não são contagens equivalentes; o catálogo dos127 ainda não está concluído.

## Entrega e limites

Em **Novo processamento → Análise de indicadores**, estão disponíveis BBTrend, CCI Woodies, Chande Kroll, Chandelier Exit, PMO, Pring Special K, Williams Alligator, Volatility Stop, VWAP inicial, VWAP periódico, ADR diário, pivôs tradicionais P/R1/S1, TWAP diário e pivô diário em formação.

Os formulários recebem títulos, defaults, limites e saídas da API. Os cálculos permanecem no backend; snapshots, recarga, worker, gráficos e CSV/JSON usam os fluxos existentes. O catálogo demonstrativo foi regenerado da API. Análises no modo demo continuam exigindo API/worker conectados. Nenhuma estratégia de trading foi modificada para usar automaticamente essas linhas de referência.

A [documentação da API](../../candlelab-api/docs/tendencias_sessoes_v0.4.0.md) relaciona os14 registros às fichas006/022/023/026/028/078/080/081/085/097/109/118/122/124 e descreve fórmulas, sementes e divergências.

- **BBTrend:** histograma em painel próprio; Woodies, PMO e Special K em painéis de índice. ADR diário tem painel próprio em preço. As demais linhas ficam sobre o preço.
- **Special K:** exige histórico longo. Com defaults, o primeiro valor é no índice724 e o primeiro sinal no922. Amostras menores podem mostrar somente parte das saídas ou nenhuma. Não há soma parcial nem preenchimento de aquecimento.
- **Alligator:** médias Wilder de HL2 com atrasos positivos, sem leitura futura. Deslocamento zero é configurável; negativo é inválido. Não estende linhas além da última barra.
- **ADR e pivôs:** usam dias anteriores UTC completos; descartam o primeiro dia parcial. TWAP e pivô em formação usam apenas o dia atual observado, inclusive se a amostra começar no meio do dia.
- **VWAP:** preço típico ponderado pelo volume-base. A variante inicial acumula desde a primeira barra; a periódica reinicia após N dias desde essa abertura, não à meia-noite do calendário.
- **Equivalências parciais:** Woodies contém dois CCIs, sem o sistema de padrões; pivôs contêm apenas o método tradicional diário P/R1/S1; o pivô em formação reproduz a projeção ilustrativa do anexo, sem implementar o sistema completo Rob Booker; VWAP periódico não implementa todas as âncoras automáticas. Stops são valores de referência e não novas políticas de execução.

O PDF mantém seleção, parâmetros e candles; não contém os painéis completos dos indicadores. CSV/JSON exportam todas as séries selecionadas, com precisão e valores ausentes preservados.

## Validação

Regressão final: **1.240 testes da API**, **quatro integrações reais** e **222 testes do frontend** aprovados. Dois testes HTTP antigos opt-in do frontend permanecem ignorados na suíte comum. Ruff, TypeScript, Prettier e builds normal/demo aprovados. Chrome 158 verificou 865 pontos, recarga, desktop/celular e downloads CSV/JSON/PDF. O ensaio também calculou independentemente SMA2, primeira linha dos lábios do Alligator e pivô do dia anterior. Os processos próprios e o banco temporário foram removidos.

Há 14 casos independentes congelados dos anexos em 1.200 candles horários contínuos, incluindo sinal válido do Special K; hashes e origem ficam na fixture. Referências float usam tolerância relativa 1e-9 e absoluta 1e-8; nulls são comparados exatamente. A extração foi repetida e conferida byte a byte, sem importar os cálculos da aplicação. Testes adicionais cobrem períodos, causalidade, precisão, deslocamentos, estados de stop, PMO manual e sessões completas em 1m/5m/1h. A integração real persistiu e reabriu Alligator com seleção restrita de saída e TWAP.

No Chrome 158.0.8127.88, foram selecionados SMA2 de controle, Chandelier22/22×3(somente long_stop), BBTrend20/50, Special K(somente valor), Alligator(somente lábios) e pivô diário(somente P). Foram verificados aquecimentos, metadados, seleção, ausência de finanças/ordens, recarga, zoom e viewports 1440/390. SMA2, primeiro valor dos lábios e pivô do primeiro dia encerrado foram calculados independentemente no roteiro. Pivôs permaneceram constantes durante o dia seguinte.

CSV e JSON percorreram cinco páginas reais de 200 pontos por formato. O CSV contém 865 linhas de dados e oito colunas, contando os dois timestamps; o JSON foi comparado ponto a ponto à API. O PDF de parâmetros também foi baixado. Nenhum erro de página ou resposta HTTP≥400 ocorreu. Os gráficos desktop e celular foram inspecionados visualmente.

Os processos e o banco UUID criados pelo ensaio foram removidos. Serviços e dados existentes foram preservados, sem flush do Redis. A fixture é um ensaio de integração, sem aquisição ao vivo ou evidência de rentabilidade.

## Reprodução e evidências

API/worker em `127.0.0.1:18004`, banco **exclusivo de teste**, CORS para `http://127.0.0.1:15175`. Frontend compilado com `VITE_API_BASE_URL=http://127.0.0.1:18004` e preview em 15175. Com Chrome e Playwright disponíveis:

```sh
CANDLELAB_VISUAL_TEST=1 node scripts/validate-trend-indicators.cjs
```

Configure `PLAYWRIGHT_MODULE_PATH`, `CHROME_BIN`, `CANDLELAB_VISUAL_FIXTURE` e `CANDLELAB_VISUAL_OUTPUT` conforme o ambiente. O roteiro cria dados e downloads; o responsável deve encerrar seus processos e remover somente seu banco dedicado.

- [Resultados e seleções verificadas](evidencias_tendencias_v0.4.0/results.json).
- [Gráfico desktop](evidencias_tendencias_v0.4.0/analysis-1440.png).
- [Gráfico celular](evidencias_tendencias_v0.4.0/analysis-390.png).

## Pendências

Demais fichas dos 127; completar equivalências parciais atuais e anteriores; pipeline intrabar; fontes externas/multiativos/derivativos; composição de ordens/proteções; políticas financeiras uniformes e sessões trimestrais; visualizações adicionais e painéis completos no PDF; grupo completo de Ratings e revisões versionadas de divergências anteriores. Os14 registros desta etapa estão implementados para análise independente.
