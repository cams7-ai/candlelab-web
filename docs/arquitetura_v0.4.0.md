# Frontend 0.4.0

Escopo: migração estrutural dos recursos atuais para apresentação por metadados, preparando os novos indicadores e estratégias. Não há nesta versão um seletor independente dos 127 indicadores nem implementação das 23 estratégias no navegador.

## Contrato de apresentação

`Run.series_metadata` é opcional para compatibilidade. Cada chave descreve `label`, `unit`, `pane`, `style` (`line`/`histogram`), `bounds` e `threshold_parameters`. A API grava o snapshot na criação da run. Valores e eventos continuam vindo dos endpoints paginados existentes; o frontend não recalcula indicadores ou P&L.

`seriesPresentation.ts` resolve primeiro o snapshot exato. Para runs antigas, `legacySeriesMetadata.ts` mantém a descrição explícita das chaves históricas. Uma chave desconhecida sem metadados é mostrada como linha sobre o preço, sem inferir sua apresentação por conter palavras como `volume` ou `macd`.

`Chart.tsx` escolhe painéis, agrupamento, estilo, escala e limiares a partir do descritor. O contexto de cada membro aninhado determina o prefixo do painel e seus parâmetros efetivos. Dois membros não misturam limiares ou escalas; séries do mesmo membro podem compartilhar um painel declarado.

Para acrescentar um indicador, a API deve publicar metadados coerentes. Nuvens, deslocamentos, objetos geométricos, marcadores de confirmação ou novos tipos de parâmetro ainda exigem extensão explícita do contrato/renderizador. O catálogo técnico `GET /api/v1/indicators` não é apresentado como recurso de análise independente nesta entrega.

## Reutilização de componentes

`AuxiliaryData.tsx` concentra a contagem e a apresentação de JSON auxiliar. Configurações mantêm a visualização expansível existente. O detalhe de processamento usa `summaryOnly` para mostrar a quantidade de observações, preservando a ocultação do conteúdo bruto. Comparação e exportação PDF continuam sem despejar o JSON auxiliar.

## Compatibilidade e execução

O modo conectado recebe metadados da API 0.4.0. O modo demo continua ilustrativo e usa a compatibilidade das chaves históricas; não existe motor financeiro no navegador. Versão da interface e `package.json`: 0.4.0. Não foram acrescentadas dependências.

Validação: TypeScript, Vitest, builds normal/demo e Prettier; veja `validacao_v0.4.0.md` para resultados e limites.

## Dimensionamento dos painéis

O gráfico atribui fatores proporcionais aos painéis: 350 para preço e 120 para cada painel auxiliar. `setStretchFactor` distribui a altura disponível e acompanha o redimensionamento observado por `autoSize`, sem definir alturas sucessivas que comprimam um painel intermediário. Os controles de zoom e os marcadores continuam usando a mesma instância do gráfico. A [validação visual](validacao_visual_v0.4.0.md) mede os canvases reais e verifica a legibilidade dos painéis em desktop/celular.
