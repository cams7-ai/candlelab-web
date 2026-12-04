# Frontend 0.4.0 — ordens stop

Registro histórico desta etapa. O [estado atual com análise independente e exportação de séries](saidas_exportacao_v0.4.0.md) substitui as contagens e pendências abaixo.

Data: 24/11/2026. O catálogo atual tem 58 estratégias/componentes, incluindo sete opções novas com stop das fichas 02, 03, 04, 10, 15, 16 e 23. O catálogo técnico tem 25 cálculos.

As opções aparecem no seletor para execução direta e como configurações individuais. Não são oferecidas para grupos livres por votos, pois a combinação de ordens stop ainda não foi implementada. O demo respeita `combinable=false` e continua ilustrativo, sem motor financeiro no navegador.

O histórico e o PDF usam o mesmo adaptador de apresentação. Os eventos novos informam gatilho, eventual gatilho oposto, barra de validade e a distinção entre **execução na abertura** e **execução durante o candle, com horário exato indisponível**. Nesse segundo caso o horário mostrado é o fechamento de confirmação, não uma medição do instante real do toque. As notas têm quebra de texto e largura limitada para não alargar excessivamente o histórico. Eventos anteriores preservam sua apresentação.

## Validação

- **201 testes passaram**, dois live anteriores ignorados por padrão.
- TypeScript, Prettier e builds conectado/demo aprovados.
- Chrome real com API/worker e MongoDB/Redis reais, importação de 865 candles pela interface, políticas versionadas persistidas, 865 pontos por run, recarga, zoom, seleção por teclado e viewports de 1440/390 px.
- Channel Breakout confirma o cenário de toque intrabar; Bollinger confirma o cenário de abertura. O PDF de Bollinger foi baixado pelo navegador.

## Evidências

- [Channel Breakout desktop](evidencias_stop_v0.4.0/TV_CHANNEL_BREAKOUT-1440.png).
- [Channel Breakout celular](evidencias_stop_v0.4.0/TV_CHANNEL_BREAKOUT-390.png).
- [Histórico com resolução intrabar](evidencias_stop_v0.4.0/TV_CHANNEL_BREAKOUT-history.png).
- [Bollinger desktop](evidencias_stop_v0.4.0/TV_BOLLINGER_STOP-1440.png).
- [Bollinger celular](evidencias_stop_v0.4.0/TV_BOLLINGER_STOP-390.png).
- [Histórico com execução na abertura](evidencias_stop_v0.4.0/TV_BOLLINGER_STOP-history.png).
- [Resultados dos fluxos](evidencias_stop_v0.4.0/results.json).

O roteiro reproduzível é `scripts/validate-stop-strategies.cjs`. Usa a mesma preparação de ambiente da [validação da primeira etapa](expansao_v0.4.0.md): API e worker na porta 18004 com banco exclusivo, frontend conectado na 15175, `CANDLELAB_VISUAL_TEST=1`, Playwright externo e Chrome local. A saída pode ser definida por `CANDLELAB_VISUAL_OUTPUT`; o anexo por `CANDLELAB_VISUAL_FIXTURE`. O roteiro fecha seu Chrome, mas não administra servidores nem remove bancos.

O harness desta execução encerrou seus processos e removeu somente seu banco isolado. O anexo local de 865 candles é uma fixture cuja procedência na exchange não foi autenticada; a validação verifica o software, não retorno de mercado.

Veja [regras de execução, sete IDs e implementações restantes](../../candlelab-api/docs/ordens_stop_v0.4.0.md). A expansão ainda não conclui os 127 indicadores nem as quatro estratégias restantes das 23 fichas.
