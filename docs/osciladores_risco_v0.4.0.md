# Osciladores, médias adaptativas e risco de preço — 0.4.0

Registro da etapa de osciladores/médias adaptativas. A [continuação com componentes adicionais](componentes_avancados_v0.4.0.md) atualiza o catálogo para 84 registros e as validações/pendências.

Atualizado em 25/11/2026. Disponíveis **15 novos registros**, elevando o catálogo de **59 para 74 cálculos**. Permanecem 62 estratégias/componentes e executores específicos para as 23 fichas. Registros e versões não correspondem diretamente à contagem das 127 fichas, que permanece parcialmente implementada.

## Entrega

KAMA, Fisher Transform, Connors RSI, Ulcer Index, Ultimate Oscillator, Vortex, Choppiness, Coppock, Ease of Movement, KST, LSMA, Mass Index, True Strength, Trend Strength e volatilidade histórica anualizada estão disponíveis em **Novo processamento → Análise de indicadores**.

Os formulários recebem períodos e fatores diretamente do schema, com títulos e validação. Seleção de saídas, snapshots, reabertura, gráficos e exportação CSV/JSON usam os fluxos já existentes. O catálogo de demonstração foi atualizado; criar análises continua exigindo API/worker conectados. Não há cálculos duplicados no frontend nem inserção automática dos novos indicadores em estratégias de trading.

A [tabela por ficha e as convenções da API](../../candlelab-api/docs/osciladores_risco_v0.4.0.md) detalham fórmulas, defaults, aquecimento e casos degenerados.

## Apresentação e diferenças importantes

KAMA e LSMA ficam no painel de preço. Connors e Ultimate usam 0–100; True Strength usa −100–100; Trend Strength usa −1–1. Os dois últimos possuem nomes distintos: **dupla suavização** versus **correlação com o tempo**. Os demais têm painéis e unidades próprios, incluindo volatilidade em percentual anualizado.

- Fisher inicia em zero e usa normalização zero durante aquecimento/amplitude nula, conforme o anexo; o primeiro sinal é ausente.
- Connors compara o retorno atual com retornos anteriores estritamente menores. Com defaults, começa no índice 101. Em preços constantes, os dois RSIs são 50 e o rank 0, produzindo 100/3; não se força um valor neutro 50.
- Ulcer usa máximos móveis de fechamento e uma segunda janela de recuos: período14 começa no índice 26. É risco do preço, não drawdown de uma carteira de trading.
- KAMA usa fechamento como semente no índice do período; movimento total zero usa eficiência zero. LSMA mostra o término da regressão atual, sem previsão futura.
- A volatilidade usa retornos logarítmicos, desvio populacional e 365 dias, ajustando o fator à duração real dos candles. Não usa automaticamente calendário252 de pregões.

Entradas indisponíveis por aquecimento/denominador nulo permanecem ausentes, salvo as sementes explícitas acima. Gráficos usam números para desenho; API e arquivos mantêm as strings decimais. Os níveis horizontais fixos e recursos visuais completos dos scripts nativos não foram acrescentados nesta etapa. O PDF continua registrando seleção/parâmetros e candles, sem todos os painéis.

## Validação

- **1.075 testes da API**, **quatro integrações reais** e **220 testes do frontend** aprovados. As integrações ficam ignoradas na suíte sem configuração externa e foram executadas separadamente com MongoDB/Redis. Dois testes HTTP antigos opt-in do frontend permanecem ignorados na suíte comum.
- **15 casos de anexos independentes**, um por registro, em 300 candles contínuos. Nulls comparados exatamente; números float com tolerância relativa 1e-9 e absoluta 1e-8 contra Decimal. Arquivos e SHA-256 de origem preservados.
- Testes de causalidade, isolamento, contexto decimal, aquecimento, zeros, regressão, correlação, anualização, validação e HTTP/worker para os 15 registros. A persistência de KAMA, Connors e volatilidade após reconexão foi verificada em MongoDB real.
- Ruff, TypeScript, Prettier e builds normal/demo aprovados. Extração da fixture reproduzida sem importar os cálculos do aplicativo e conferida byte a byte. Versão mantida em 0.4.0, sem dependências novas.
- Chrome 158 com API/worker reais: SMA2 de controle, KAMA10, Fisher10, Connors3/2/100, Ulcer14 e Vortex14; 865 pontos, recarga, zoom, desktop/celular e CSV/JSON/PDF. KAMA foi confrontada com cálculo independente no roteiro; aquecimento de KAMA/Connors/Ulcer e seleção de saídas também foram conferidos. Cada export de séries percorreu cinco páginas reais de 200 pontos; o CSV desse cenário tem 865 linhas e nove colunas.

A fixture de 865 candles incluída na API é um ensaio de integração, sem fonte ao vivo ou evidência de rentabilidade. Serviços temporários e banco UUID foram removidos ao terminar. Os serviços existentes e os dados principais foram preservados, sem flush do Redis.

## Reprodução e evidências

API/worker em `127.0.0.1:18004`, com banco **exclusivo de teste** e CORS para `http://127.0.0.1:15175`. Compile com `VITE_API_BASE_URL=http://127.0.0.1:18004` e faça preview em 15175. Com Playwright e Chrome disponíveis:

```sh
CANDLELAB_VISUAL_TEST=1 node scripts/validate-oscillator-indicators.cjs
```

`PLAYWRIGHT_MODULE_PATH`, `CHROME_BIN`, `CANDLELAB_VISUAL_FIXTURE` e `CANDLELAB_VISUAL_OUTPUT` configuram o ambiente. O roteiro cria dados/downloads; o responsável pelo ensaio deve encerrar seus processos e remover somente seu banco dedicado.

- [Resultados, seleção e política](evidencias_osciladores_v0.4.0/results.json).
- [Gráfico desktop](evidencias_osciladores_v0.4.0/analysis-1440.png).
- [Gráfico celular](evidencias_osciladores_v0.4.0/analysis-390.png).

## Pendências

Demais fichas dos 127; pipeline intrabar; fontes externas/multiativos/derivativos; composição de ordens/proteções; políticas financeiras uniformes e sessões trimestrais; visualizações geométricas/deslocadas e painéis completos no PDF; grupo completo de Ratings e revisões versionadas das divergências anteriores. KAMA, Fisher, Connors, Ulcer, Ultimate e Vortex deixaram de ser pendências de cálculo.
