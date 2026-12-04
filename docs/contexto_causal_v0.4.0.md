# Contexto causal: médias, regressão, volume por horário e sessões — 0.4.0

Registro histórico desta etapa. Estado atual: [109 cálculos e confirmações causais](confirmacoes_v0.4.0.md).

Atualizado em 25/11/2026. Acrescentados **seis registros**, de **98 para 104 cálculos**. Permanecem 62 estratégias/componentes, com executores específicos para as 23 fichas de estratégias. Registros e versões não equivalem a fichas distintas dos 127; o catálogo permanece incompleto.

## Entrega

Em **Novo processamento → Análise de indicadores**, estão disponíveis cruzamento de SMAs, faixa de quatro SMAs, canal de regressão OLS móvel, fractais Williams, volume relativo por horário e recortes analíticos UTC. Todos usam os schemas da API, seleção de saídas, snapshots, persistência, recarga, gráficos e exportação CSV/JSON existentes. O frontend não duplica fórmulas. O catálogo demonstrativo foi regenerado; processar análises no demo continua exigindo API/worker conectados.

A [documentação da API](../../candlelab-api/docs/contexto_causal_v0.4.0.md) relaciona as fichas 057/064/065/092/110/125, fórmulas, referências independentes e limites.

- Médias e canal ficam no preço. Cruzamento fica em histograma−1…1; não representa uma ordem executada. Ribbon contém quatro SMAs, sem preenchimento colorido.
- O canal OLS publica somente o ponto final causal de cada janela. Não desenha retrospectivamente a reta ajustada sobre todo o trecho passado do relatório.
- Fractais respeitam a confirmação após duas barras à direita e aceitam empates. O timestamp de origem é exportado e fica oculto nas linhas do gráfico. Marcadores especializados não foram acrescentados.
- Volume relativo oferece `regular` e `cumulative`, comparando a mesma posição temporal UTC dos dias anteriores. No acumulado, o primeiro dia parcial não é referência comparável. Não utiliza estimativas de candle aberto ou calendários de bolsa.
- Sessões são máscaras numéricas 0/1 para recortes UTC configuráveis, inclusive sobreposição e passagem pela meia-noite. Não são calendário oficial de bolsa, fundo colorido ou estatísticas OHLC por sessão.

O PDF mantém seleção, parâmetros e candles; CSV/JSON preservam as séries completas. Nenhuma estratégia de trading passou a usar automaticamente os registros novos. Versão mantida em 0.4.0, sem dependências novas.

## Validação

**1.295 testes da API**, **cinco integrações reais** e **223 testes do frontend** aprovados. Dois testes HTTP antigos opt-in continuam ignorados na suíte comum. Ruff, TypeScript, Prettier e builds normal/demo aprovados.

A referência congelada inclui séries/eventos dos anexos, recortes calculados a partir da configuração UTC e OLS móvel independente da biblioteca padrão Python. O ponto final da janela final também foi comparado ao anexo retrospectivo. Foram conferidos cálculos, aquecimento, causalidade, precisão, parâmetros e casos manuais. A quinta integração real grava e reabre 610 candles 5m com os seis componentes, seleção de saídas e ausência de finanças/ordens.

Chrome 158.0.8127.88 verificou 865 pontos com SMA2 de controle e os seis componentes novos, recarga, zoom e viewports 1440/390. O roteiro calculou independentemente os cruzamentos com preços em centavos inteiros, a SMA40 final, o ponto final OLS120, volumes acumulados por posição e limites de sessão. Os fractais foram conferidos contra máximas da janela e timestamps de origem, sem atraso antecipado. O timestamp de origem permaneceu exportável e fora das escalas numéricas do gráfico.

CSV/JSON percorreram cinco páginas reais de 200 pontos por formato. O CSV contém 865 linhas de dados e dez colunas nesse cenário, incluindo os dois timestamps principais e a origem de fractais; o JSON foi comparado ponto a ponto à API. O PDF de parâmetros também foi baixado. Não ocorreram erros de página ou respostas HTTP≥400. As capturas desktop/celular foram inspecionadas visualmente.

Os processos próprios e o banco UUID temporário foram removidos ao fim do ensaio. Serviços e dados existentes foram preservados, sem flush do Redis. A fixture é um ensaio de integração, sem aquisição ao vivo ou comprovação de rentabilidade.

## Reprodução e evidências

API/worker em `127.0.0.1:18004`, banco **exclusivo de teste**, CORS para `http://127.0.0.1:15175`. Frontend compilado com `VITE_API_BASE_URL=http://127.0.0.1:18004` e preview em 15175. Com Chrome e Playwright disponíveis:

```sh
CANDLELAB_VISUAL_TEST=1 node scripts/validate-context-indicators.cjs
```

Configure `PLAYWRIGHT_MODULE_PATH`, `CHROME_BIN`, `CANDLELAB_VISUAL_FIXTURE` e `CANDLELAB_VISUAL_OUTPUT` conforme o ambiente. O roteiro cria dados/downloads; o responsável pelo ensaio deve encerrar seus processos e remover somente seu banco dedicado.

- [Resultados e seleções verificadas](evidencias_contexto_v0.4.0/results.json).
- [Gráfico desktop](evidencias_contexto_v0.4.0/analysis-1440.png).
- [Gráfico celular](evidencias_contexto_v0.4.0/analysis-390.png).

## Pendências

Demais fichas dos 127, equivalências parciais e desenhos/marcadores especializados; sessões com calendários/estatísticas; pipeline intrabar; fontes externas/multiativos/derivativos; composição de ordens/proteções; políticas financeiras uniformes e sessões trimestrais; painéis completos no PDF; grupo completo de Ratings e revisões versionadas das divergências anteriores.
