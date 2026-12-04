# Novos indicadores de mercado — 0.4.0

Registro da etapa de indicadores de mercado. A [continuação com osciladores e médias adaptativas](osciladores_risco_v0.4.0.md) atualiza o catálogo para 74 registros e as validações/pendências.

Atualizado em 25/11/2026. Disponíveis **31 novos registros**, elevando o catálogo de **28 para 59 cálculos**. Permanecem 62 estratégias/componentes e executores específicos para as 23 fichas. O catálogo de 127 indicadores ainda não está concluído; registros, versões e fichas não são contagens equivalentes.

## Funcionalidades

Os registros novos aparecem em **Novo processamento → Análise de indicadores**, com seus parâmetros publicados pela API. Podem ser combinados com os cálculos anteriores, até oito seleções, escolhendo saídas e períodos distintos. Reabertura, metadados persistidos, gráficos e exportação CSV/JSON utilizam o fluxo já existente. Os novos cálculos não são automaticamente inseridos nas regras das estratégias de trading.

A expansão inclui ADL, CMF, Chaikin, OBV, PVT, Net Volume, NVI/PVI, MFI, volume/média, volume financeiro de 24h, delta e CVD por agressor, Awesome, BOP, CMO, Williams %R, Bollinger %B/largura, DEMA/TEMA, envelope, EFI, PPO/PVO, Performance, Bull/Bear Power, SMMA, Aroon, DPO, TRIX e ALMA.

A [tabela por ficha e as convenções da API](../../candlelab-api/docs/indicadores_mercado_v0.4.0.md) detalham defaults e limitações. Os parâmetros são fornecidos pelo schema; o frontend não duplica fórmulas. O catálogo de demonstração também foi regenerado. Criar análises continua exigindo API/worker conectados no modo demonstração.

## Apresentação e limitações

Médias, ALMA e envelope ficam no preço. Volume, força, retorno e osciladores têm unidades/painéis apropriados. MFI utiliza 0–100; Williams −100–0; CMO −100–100. Aroon Up/Down e seu oscilador têm escalas separadas. Bollinger %B e largura usam painéis distintos, sem limitar artificialmente %B a 0–1. Volume atual e Awesome podem usar histogramas.

Volume 24h soma o volume financeiro informado nos candles e respeita a duração real do intervalo: 24 barras de 1h, 288 de 5m ou 1.440 de 1m. Não publica uma janela incompleta.

`TAKER_VOLUME@1` e `CVD@1` usam o volume agressor comprador do kline. Vendedor aparece negativo e o delta é comprador menos vendedor. **Isso não reproduz a classificação de intrabarras de 1m, o OHLC do delta ou o reinício diário dos exemplos revisados 034/116/120.** Essas fichas têm equivalência parcial. CVD acumula desde o início do dataset. Campos de agressor inconsistentes provocam erro desses cálculos, sem alterar as regras dos demais indicadores.

Performance mostra retorno simples desde o primeiro fechamento, sem carteira ou custos: não é um resultado de backtest. Permanecem ausentes as métricas financeiras e as ordens nas análises. Os exports preservam as strings decimais; os gráficos usam representação numérica para desenho. O PDF continua registrando parâmetros/seleções e candles, sem todos os painéis.

## Validação

- **985 testes da API** aprovados. As quatro integrações externas ficam ignoradas na suíte comum e passaram separadamente com MongoDB/Redis reais. O ensaio direcionado de mercado e integrações teve 114 testes aprovados.
- **219 testes do frontend** aprovados; dois testes HTTP antigos opt-in permanecem ignorados.
- Ruff, TypeScript, Prettier e builds normal/demo aprovados. A versão continua 0.4.0, sem dependências novas.
- **31 casos extraídos dos anexos independentes**, cobrindo 29 registros novos em 300 candles. Ausência de valor exata; números float comparados com tolerância relativa 1e-9 e absoluta 1e-8. Os dois registros por agressor têm cenários manuais conhecidos, sem declarar equivalência com os anexos intrabar.
- HTTP/worker verificados para os 31 registros; causalidade, isolamento, zeros, limites, precisão ambiente e janelas de 24h em minutos cobertos. Persistência/reconexão real com MFI e ALMA verificadas.
- Chrome 158 com API/worker reais: SMA2 de controle, ALMA10 com offset 0,7, MFI14, Aroon Oscillator, volume/SMA e delta agressor; 865 pontos, recarga, zoom e gráficos em desktop/celular. ALMA foi comparada com pesos gaussianos independentes no roteiro; o delta foi confrontado com os campos do arquivo. CSV/JSON percorreram cinco páginas reais de 200 pontos cada, com 865 linhas e nove colunas no CSV deste cenário. PDF de parâmetros também baixado.

A fixture de 865 candles é um ensaio de integração, sem fonte ao vivo ou evidência de rentabilidade. Os processos e banco UUID temporários foram removidos ao final; serviços existentes e dados principais foram preservados, sem flush do Redis.

## Reprodução

API/worker em `127.0.0.1:18004`, com banco **exclusivo de teste** e CORS para `http://127.0.0.1:15175`. Compile o frontend com `VITE_API_BASE_URL=http://127.0.0.1:18004` e faça preview em 15175. Com Playwright e Chrome disponíveis:

```sh
CANDLELAB_VISUAL_TEST=1 node scripts/validate-market-indicators.cjs
```

Use `PLAYWRIGHT_MODULE_PATH`, `CHROME_BIN`, `CANDLELAB_VISUAL_FIXTURE` e `CANDLELAB_VISUAL_OUTPUT` para configurar o ambiente. O roteiro cria dados e downloads; o responsável pelo ambiente deve encerrar seus processos e remover somente seu banco dedicado.

- [Resultados, seleções e política](evidencias_mercado_v0.4.0/results.json).
- [Gráfico desktop](evidencias_mercado_v0.4.0/analysis-1440.png).
- [Gráfico celular](evidencias_mercado_v0.4.0/analysis-390.png).

## Pendências

Demais fichas dos 127; pipeline intrabar completo; fontes externas/multiativos/derivativos; composição de ordens/proteções; políticas financeiras uniformes e sessões trimestrais; visualizações geométricas/deslocadas e painéis no PDF; grupo completo de Ratings e revisões versionadas das divergências existentes.
