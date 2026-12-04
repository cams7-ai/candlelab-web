# Estratégias finais e interface de risco — 0.4.0

Registro da etapa de risco. A [continuação com análise independente e exportação](saidas_exportacao_v0.4.0.md) atualiza a lista de pendências e validações.

Atualizado em 24/11/2026. Catálogo: **62 estratégias/componentes**, **28 registros de cálculo**, executores específicos para **23/23 fichas**. Os 127 indicadores e a metodologia financeira integral ainda não estão concluídos. As regras e diferenças constam na [documentação da API](../../candlelab-api/docs/risco_v0.4.0.md).

## Entrega

Os seletores e formulários recebem Bar up/down, Greedy, ADX Breakout e Technical Ratings diretamente do catálogo. Orçamento, limite de entradas, limite diário de preenchimentos, tick, stop/alvo, perda diária, slippage, nocional mínimo, ATR/trailing e posição final têm parâmetros explícitos. As três estratégias com carteira protegida podem ser salvas individualmente; sua composição por votos não é oferecida. ADX Breakout aceita composição.

Metadados definem painéis, unidades, limites e limiares: ADX/DI, caixa, rating, ATR de entrada, proteção, preço médio, contagem de entradas, execuções do dia e pico/bloqueio diário. O histórico e o PDF compartilham a apresentação dos contratos `REPORT_MARKET_RISK@1`, `PROTECTIVE_STOP@1` e `TAKE_PROFIT@1`, com nível, validade e resolução temporal. A liquidação final informa execução no fechamento. Execuções intrabar não recebem horário exato inventado.

Armar ou atualizar uma proteção não gera seta de saída: seu nível já aparece nas séries e o evento permanece no histórico. Nos novos contratos de risco, setas de sinal e círculos de execução mantêm cores e controles, sem textos repetidos sobre o gráfico. Os marcadores dos contratos anteriores conservam sua apresentação. O histórico fornece a descrição textual e vínculo de cada evento.

O catálogo demo é regenerado pelo script da API; simulações demonstrativas continuam sendo dados fictícios, não reproduções financeiras do backend.

## Verificação

- API: **733 testes aprovados**, três testes de integração separados aprovados com MongoDB/Redis reais. A suíte comum deixa esses três testes sem configuração externa como ignorados.
- Frontend: **204 testes aprovados**, dois testes HTTP reais antigos opt-in ignorados. Os quatro fluxos novos também foram exercitados no navegador real.
- Ruff, TypeScript, Prettier e builds conectado/demo verificados.
- Chrome 158 com API e worker reais: quatro estratégias com **865 pontos cada**, snapshots, recarga, gráficos, zoom, ausência de transbordamento horizontal em 1440/390 px, histórico, navegação por teclado e download de PDF.
- DMI, Ichimoku, votos/rating, caixa e 51 preenchimentos foram comparados aos anexos independentes; ver limites e tolerâncias na documentação da API.

As capturas usam o arquivo de fixture de 865 candles incluído na API. Trata-se de um ensaio de integração; as imagens não são evidência de rentabilidade nem comparação com uma fonte ao vivo. Serviços de ensaio usam banco UUID exclusivo; são encerrados ao final e os bancos de teste são removidos. MongoDB/Redis existentes e dados principais são preservados.

## Reprodução

Suba API/worker em `127.0.0.1:18004` com um banco **exclusivo de teste**. Configure CORS para `http://127.0.0.1:15175`. Compile a interface com `VITE_API_BASE_URL=http://127.0.0.1:18004` e faça preview em 15175. Em seguida:

```sh
CANDLELAB_VISUAL_TEST=1 node scripts/validate-final-strategies.cjs
```

O roteiro importa a fixture e cria sessões/processamentos reais. Requer Playwright e Chrome já instalados; `PLAYWRIGHT_MODULE_PATH`, `CHROME_BIN`, `CANDLELAB_VISUAL_FIXTURE` e `CANDLELAB_VISUAL_OUTPUT` permitem configurar o ambiente. O roteiro não instala dependências nem remove dados: o responsável pelo ambiente deve encerrar os processos temporários e remover somente o banco de ensaio.

## Evidências

Resultados e capturas ficam em [evidencias_risco_v0.4.0](evidencias_risco_v0.4.0/results.json).

- [Bar up/down — desktop](evidencias_risco_v0.4.0/TV_BAR_UP_DOWN-1440.png) e [celular](evidencias_risco_v0.4.0/TV_BAR_UP_DOWN-390.png).
- [Greedy — desktop](evidencias_risco_v0.4.0/TV_GREEDY-1440.png) e [celular](evidencias_risco_v0.4.0/TV_GREEDY-390.png).
- [ADX Breakout — desktop](evidencias_risco_v0.4.0/TV_ADX_BREAKOUT-1440.png) e [celular](evidencias_risco_v0.4.0/TV_ADX_BREAKOUT-390.png).
- [Technical Ratings — desktop](evidencias_risco_v0.4.0/TV_TECHNICAL_RATINGS-1440.png) e [celular](evidencias_risco_v0.4.0/TV_TECHNICAL_RATINGS-390.png).

## Pendências conhecidas

Demais indicadores; análise independente; composição de ordens/proteções; fontes externas; visualizações como nuvem Ichimoku deslocada; política financeira uniforme e sessões trimestrais. O grupo MAs de Ratings conserva a regra Ichimoku da edição local, cujo voto fica neutro; o grupo completo de osciladores do TradingView não está implementado. Ter executor para cada ficha não elimina essas diferenças metodológicas.
