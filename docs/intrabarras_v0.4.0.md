# Volume por intrabarras de 1 minuto — 0.4.0

Registro histórico desta etapa. Estado atual: [118 cálculos e referências geométricas causais](geometria_causal_v0.4.0.md).

Atualizado em 25/11/2026. Implementados **três registros novos**, de **109 para 112 cálculos**. Permanecem 62 estratégias/componentes, com executores específicos para as 23 fichas. Registros e versões não equivalem a fichas distintas dos 127; o catálogo permanece incompleto.

## Atualização em 05/12/2026

Também é possível vincular fontes auxiliares de 1m a sessões de 5m ou 1h, com duração agregada igual à sessão. O modal aceita busca na Binance e envio de JSON. Consulte [fontes auxiliares de indicadores](fontes_auxiliares_indicadores.md) para os requisitos atuais. As restrições de sessão de 1m descritas abaixo registram o comportamento original desta etapa.

## Como utilizar

Crie uma sessão com um conjunto de **candles 1m**. Em **Novo processamento → Análise de indicadores**, selecione Up/Down Volume, Volume Delta OHLC ou CVD diário OHLC por intrabarras. Escolha agregação de 5 ou 60 minutos e as saídas desejadas. É possível selecionar CVD mais de uma vez com durações diferentes.

A interface informa a exigência e impede adicionar esses indicadores em sessões de 5m/1h. O envio revalida o catálogo; a API também rejeita intervalo incompatível antes de enfileirar. Não se utiliza volume por agressor como substituto para minutos ausentes. Os indicadores comuns continuam disponíveis nos intervalos anteriores.

A [documentação da API](../../candlelab-api/docs/intrabarras_v0.4.0.md) relaciona as fichas034/116/120, fórmulas, fonte, disponibilidade e limites. As estimativas usam direção dos candles de 1m, não dados de negócios individuais. Os registros anteriores por taker, como `CVD@1`, conservam sua semântica.

## Disponibilidade e limites

- Só há saída após fechar todos os minutos da barra agregada. Valores intermediários e blocos parciais ficam ausentes; volume zero em barra completa continua zero.
- O ponto conserva a abertura do minuto que encerra a agregação. O timestamp exportável `bar_open_time_ms` identifica o início da barra agregada e fica fora das linhas numéricas do gráfico.
- CVD reinicia à meia-noite UTC. O primeiro dia parcial não é publicado como CVD completo. A direção dos dojis pode carregar entre barras/dias, conforme a regra documentada.
- Up/Down considera empate com fechamento anterior como alta; Delta conserva a polaridade no empate. Por isso, os dois saldos podem diferir.
- Histogramas de Up/Down e linhas OHLC de Delta/CVD ficam em painéis de volume. O preço continua em 1m. Não há renderer de candles OHLC de volume, vínculo a dataset principal1h, trajetória intrabar de ordens ou painéis completos no PDF.

Schemas, seleção de saídas, snapshots, worker, recarga, paginação e CSV/JSON utilizam os fluxos existentes. O catálogo demonstrativo foi regenerado; processar análises no modo demo continua exigindo API/worker. Versão mantida em 0.4.0, sem dependências novas.

O formulário compartilhado passou a aceitar enums numéricos preservando seu tipoJSON: 5/60 são inteiros, enquanto opções textuais continuam strings. Isso resolveu o impedimento detectado no teste e no primeiro ensaio de navegador, sem código especial para uma fórmula. As 109 entradas anteriores do catálogo foram comparadas e permanecem idênticas.

## Validação

**1.379 testes da API**, **sete integrações reais** e **227 testes do frontend** aprovados. Dois testes HTTP antigos opt-in continuam ignorados na suíte comum. Ruff, TypeScript, Prettier e builds normal/demo aprovados.

A referência independente contém 1.500 candles de 1m e 25 barras de 1h reais, incluindo a meia-noite. Séries e OHLC vêm dos anexos034/116/120; OHLC e volume das barras horárias também foram reconciliados com os minutos. Hashes preservados e extração repetida byte a byte. Testes cobrem regras de doji, caminho cumulativo, reinício, dia parcial, ausência/zero, fonte incorreta, causalidade e precisão. A sétima integração MongoDB/Redis grava e reabre os três registros sem séries financeiras.

Chrome 158.0.8127.88 verificou 1.500 pontos com SMA2 de controle, Up/Down60, Delta OHLC60 e CVD60/5 em estados separados. Conferiu as 25 barras horárias contra os anexos, os 300 fechamentos CVD5 com cálculo independente de polaridade no roteiro e a igualdade dos fechamentos 5/60 na mesma hora. A origem das barras agregadas permaneceu exportável e fora das linhas numéricas do gráfico. Recarga, zoom e viewports 1440/390 foram verificados.

CSV/JSON percorreram oito páginas reais de 200 pontos por formato. O CSV contém 1.500 linhas de dados e 14 colunas nesse cenário; o JSON foi comparado ponto a ponto à API. PDF de parâmetros também baixado. Não houve erros de página ou respostas HTTP≥400 no ensaio final. As capturas desktop/celular foram inspecionadas visualmente.

Os processos próprios e o banco UUID temporário foram removidos; serviços e dados existentes foram preservados, sem flush do Redis. A fixture é um ensaio de integração, sem aquisição ao vivo ou demonstração de rentabilidade.

## Reprodução e evidências

API/worker em `127.0.0.1:18004`, banco **exclusivo de teste**, CORS para `http://127.0.0.1:15175`. Frontend compilado com `VITE_API_BASE_URL=http://127.0.0.1:18004` e preview em 15175. Com Chrome e Playwright disponíveis:

```sh
CANDLELAB_VISUAL_TEST=1 node scripts/validate-intrabar-indicators.cjs
```

O roteiro lê `report_intrabar_reference.json` da API e grava seus 1.500 minutos em arquivo temporário para upload pela interface. Configure `PLAYWRIGHT_MODULE_PATH`, `CHROME_BIN` e `CANDLELAB_VISUAL_OUTPUT` conforme o ambiente. O responsável deve encerrar seus processos e remover somente seu banco dedicado.

- [Resultados e seleções verificadas](evidencias_intrabarras_v0.4.0/results.json).
- [Gráfico desktop](evidencias_intrabarras_v0.4.0/analysis-1440.png).
- [Gráfico celular](evidencias_intrabarras_v0.4.0/analysis-390.png).

## Pendências

Vínculo a dataset de preço em outro intervalo, utilização intrabar na execução de ordens, ticks/fontes externas, renderer OHLC de volume e painéis completos no PDF. Permanecem demais fichas dos 127, equivalências parciais, visualizações especializadas, multiativos/derivativos, composição de ordens/proteções, políticas financeiras uniformes, sessões trimestrais, Ratings completo e revisões versionadas anteriores.
