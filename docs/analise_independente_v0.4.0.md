# Análise independente na interface — 0.4.0

Registro da primeira etapa de análise independente. A [continuação com seleção de saídas e CSV/JSON](saidas_exportacao_v0.4.0.md) atualiza as funcionalidades, validações e pendências.

Atualizado em 25/11/2026. A análise independente permite usar os **28 registros de cálculo existentes** sem escolher uma estratégia de trading. O catálogo permanece em **62 estratégias/componentes**, com executores específicos para as **23 fichas**. Esta etapa não acrescenta fórmulas do catálogo de 127.

## Como utilizar

1. Importe candles e crie ou abra uma sessão.
2. Abra **Novo processamento** e escolha **Análise de indicadores**.
3. Escolha um indicador pelo nome e versão e clique em **Adicionar indicador**.
4. Configure seus parâmetros. A mesma fórmula pode ser adicionada com períodos distintos. Selecione entre um e oito indicadores; remova os que não desejar.
5. Inicie o processamento. A interface acompanha o worker e mostra os resultados persistidos. Reabrir a URL preserva a seleção efetiva e seus valores.

As análises usam os mesmos candles da sessão, mas não usam seu caixa ou taxa para gerar compras/vendas. A seleção tem identificadores como `indicador_1`, preservados nas séries e nos parâmetros para distinguir configurações da mesma fórmula.

## Resultado apresentado

Médias e canais ficam no painel de preço. Osciladores recebem escalas próprias por seleção; ATR, estados e votos são separados quando necessário. O histograma MACD mantém seu estilo. Valores indisponíveis por aquecimento continuam ausentes. Uma seleção sem nenhum valor válido recebe uma mensagem para verificar aquecimento e condições dos dados.

Pivôs aparecem na barra em que se tornam conhecidos. O timestamp de origem permanece na API e não é desenhado como preço. Ichimoku conserva valores causais sem nuvem projetada. Não há deslocamento retroativo das séries.

Análises não exibem resumo de rentabilidade ou controles de sinais/execuções. A tabela da sessão identifica métricas financeiras como **Não se aplica**. A API retorna `kind=analysis`, `summary=null` e séries vazias de eventos/patrimônio. A análise pode ser excluída pelos mesmos controles de processamentos existentes.

O PDF registra a seleção, os parâmetros e os candles, sem resumo financeiro. **Séries numéricas completas e painéis dos indicadores não são exportados nesse PDF**: continuam na interface e em `GET /api/v1/runs/{id}/series?kind=indicators`, com paginação. O modo demonstração informa que a análise exige API/worker conectados; não inventa resultados para as seleções.

O [contrato e a arquitetura da API](../../candlelab-api/docs/analise_independente_v0.4.0.md) descrevem parâmetros, idempotência, snapshots, causalidade e compatibilidade.

## Validação

- **774 testes da API** aprovados e **quatro integrações reais** com MongoDB/Redis aprovadas. As integrações usam bancos UUID e chaves exclusivas e fazem sua própria limpeza.
- **209 testes do frontend** passaram na suíte completa. A cobertura adicional do timestamp de pivô e as revalidações direcionadas completam **210 testes distintos aprovados**. Dois testes HTTP reais antigos opt-in permanecem ignorados na suíte comum.
- Ruff, TypeScript, Prettier e builds normal/demo aprovados. Nenhuma dependência foi acrescentada; versão mantida em 0.4.0.
- Chrome real com API/worker: SMA2, SMA10, RSI14, MACD@2, DMI@1 e PIVOTS@1, **865 pontos**, comparação da SMA2 com os candles-fonte, recarga, zoom, desktop/celular, ausência de finanças/ordens e download de PDF.

A fixture de 865 candles já incluída na API serve para ensaio de integração; não é comparação com uma fonte ao vivo nem demonstração de rentabilidade. Os processos e o banco UUID do ensaio foram removidos após a validação. Os serviços MongoDB/Redis existentes e os dados principais foram preservados.

## Reprodução e evidências

Configure API/worker em `127.0.0.1:18004` usando um banco **exclusivo de teste**, e CORS para `http://127.0.0.1:15175`. Compile com `VITE_API_BASE_URL=http://127.0.0.1:18004` e faça preview em 15175. Com Playwright e Chrome já disponíveis:

```sh
CANDLELAB_VISUAL_TEST=1 node scripts/validate-indicator-analysis.cjs
```

As variáveis `PLAYWRIGHT_MODULE_PATH`, `CHROME_BIN`, `CANDLELAB_VISUAL_FIXTURE` e `CANDLELAB_VISUAL_OUTPUT` configuram as dependências e os arquivos. O roteiro cria dados de teste; o responsável pelo ambiente deve encerrar seus processos temporários e remover somente seu banco dedicado.

- [Resultados e política verificada](evidencias_analise_v0.4.0/results.json).
- [Gráfico desktop](evidencias_analise_v0.4.0/analysis-1440.png).
- [Gráfico celular](evidencias_analise_v0.4.0/analysis-390.png).

## Pendências

Demais indicadores dos 127; seleção individual de saídas e exportação integral de séries em arquivo pela interface; composição de estratégias com ordens/proteções; políticas financeiras e sessões trimestrais; fontes externas e visualizações adicionais. Permanecem as divergências das fórmulas existentes, inclusive o grupo MAs local de Ratings e a condição Ichimoku documentada na etapa de risco.
