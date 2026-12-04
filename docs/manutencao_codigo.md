# Organização e manutenção do código

Atualização: 26/11/2026. Refatoração interna da versão 0.4.0.

| Responsabilidade                                          | Módulo                                      |
| --------------------------------------------------------- | ------------------------------------------- |
| Leitura e validação de estudos persistidos                | `src/analysis.ts` — `analysisSelections`    |
| Leitura segura de listas JSON de parâmetros               | `src/analysis.ts` — `parseStringList`       |
| Contrato de execução e valores iniciais                   | `src/execution.ts`                          |
| Consulta paginada e cancelável de datasets para seletores | `src/datasetQueries.ts` — `useDatasets`     |
| Transporte e paginação HTTP                               | `src/api.ts`                                |
| Apresentação de Ratings por timeframe                     | `src/components/RatingsTimeframesTable.tsx` |

Componentes de gráfico, sazonalidade, Ratings e parâmetros de exportação usam o mesmo leitor do snapshot. Não replique `JSON.parse(run.parameters.indicators_json)` em novos componentes. O leitor retorna somente estudos com estrutura válida; snapshots corrompidos não interrompem a renderização. Não há nova validação matemática na interface: cálculos continuam pertencendo à API.

Tipos usados pelo cliente HTTP ficam em módulos independentes de React; o cliente não deve importar componentes visuais. O contrato `ExecutionProfile` saiu do componente de formulário para `execution.ts`.

Seletores de fontes e de intrabarras usam o mesmo hook paginado, com AbortSignal e tratamento de cursor já existente em `allPages`. Esse hook não é um cache global: cada instância mantém seu ciclo de consulta e cancelamento. A consulta de intrabarras agora inclui datasets além da primeira página de 100 itens.

O formatador numérico de Ratings é criado uma vez por módulo, preservando o arredondamento visual a quatro casas e os valores completos das exportações.

## Verificação

Use `yarn format:check`, `yarn build`, `yarn build:demo` e `yarn test --maxWorkers=2 --minWorkers=1`. Há testes específicos de snapshot corrompido, consumidores de estudos e seleção de intrabarras da segunda página. Veja o [relatório de refatoração](../../candlelab-docs/docs/refatoracao_v0.4.0.md).
