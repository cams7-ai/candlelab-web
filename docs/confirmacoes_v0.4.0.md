# Divergências e pivôs com confirmação causal — 0.4.0

Registro histórico desta etapa. Estado atual: [112 cálculos e volume intrabar1m](intrabarras_v0.4.0.md).

Atualizado em 25/11/2026. Implementados **cinco registros novos**, elevando o catálogo de **104 para 109 cálculos**. Permanecem 62 estratégias/componentes e executores específicos para as 23 fichas de estratégias. Registros e versões não equivalem a fichas distintas dos 127; a cobertura ainda não está concluída.

## Entrega

Em **Novo processamento → Análise de indicadores**, estão disponíveis divergência RSI, divergência Knoxville, conjunção de reversão Rob Booker, pivô do bloco UTC anterior e pivô não tocado confirmado ao encerrar o bloco. Os schemas, seleção de saídas, snapshots, worker, persistência, recarga e CSV/JSON usam os fluxos existentes. Os cálculos permanecem na API. O catálogo demonstrativo foi regenerado; processar análises no demo continua exigindo API/worker conectados.

A [documentação da API](../../candlelab-api/docs/confirmacoes_v0.4.0.md) relaciona as fichas 093/094/095/096/098 e detalha fórmulas, disponibilidade e divergências. São adaptações independentes do pacote local, sem promessa de reproduzir integralmente scripts proprietários ou todos os modos nativos.

- Divergências são publicadas depois das barras à direita do pivô. Alta(+1) e baixa(−1) têm saídas separadas; simultaneidade não é perdida. O timestamp da barra central é exportável, mas não distorce o eixo numérico do gráfico.
- Knoxville compara momentum absoluto nos extremos e exige RSI extremo entre as barras centrais. As barras posteriores de confirmação não entram nesse filtro.
- Reversão exige cruzamento do MACD com zero junto a K estocástico extremo. Não usa MACD/sinal. O anexo não tem ocorrências dessa conjunção; isso não foi substituído por sinais inventados.
- Pivôs usam blocos UTC anteriores completos; o primeiro parcial é descartado. O pivô anterior pode ser exibido no bloco atual ainda parcial, pois já é conhecido.
- Pivô não tocado só é confirmado no último fechamento de um bloco completo. Toque inclusivo em qualquer barra, até a última, cancela essa marca. Não há coleção de níveis pendentes nem obrigação de retorno ao preço.

Preços de pivôs ficam no preço; RSI/K em 0–100; momentum/MACD em painéis próprios; condições em histogramas−1…1. Não foram acrescentadas conexões geométricas, marcadores nativos ou painéis completos no PDF. O PDF mantém parâmetros e candles; CSV/JSON preservam as séries completas. As regras de trading anteriores permanecem preservadas; referências novas não foram incorporadas automaticamente a elas. Versão mantida em 0.4.0, sem dependências novas.

## Validação

**1.345 testes da API**, **seis integrações reais** e **224 testes do frontend** aprovados. Dois testes HTTP antigos opt-in continuam ignorados na suíte comum. Ruff, TypeScript, Prettier e builds normal/demo aprovados.

Há cinco casos congelados dos anexos em 1.200 candles horários, com hashes de origem e extração independente reexecutada byte a byte. Foram reproduzidas 24 divergências RSI, três Knoxville e 14 pivôs não tocados. Reversão tem testes manuais de alta/baixa, inclusive com os kernels reais. A sexta integração real persistiu e reabriu os cinco registros e confrontou as condições com as referências, sem séries financeiras.

Chrome 158.0.8127.88 verificou 1.200 pontos com SMA2 de controle e os cinco registros, recarga, zoom e viewports 1440/390. As condições e níveis foram comparados ponto a ponto aos anexos: 24 divergências RSI, três Knoxville e 14 pivôs não tocados; o atraso de cinco barras do RSI foi conferido contra o timestamp central. A origem permaneceu fora das linhas numéricas do gráfico.

Os downloads CSV/JSON percorreram seis páginas reais de 200 pontos por formato. O CSV contém 1.200 linhas de dados e 12 colunas nesse cenário, incluindo os dois timestamps principais e a origem de divergência. O JSON foi comparado ponto a ponto à API. PDF de parâmetros também baixado. Não houve erros de página ou respostas HTTP≥400.

As capturas desktop/celular foram inspecionadas visualmente. Rótulos de divergência foram abreviados após identificar corte no celular; o ensaio foi repetido e os 40 testes específicos aprovados novamente. Os processos próprios e o banco UUID temporário foram removidos; serviços e dados existentes foram preservados, sem flush do Redis. A fixture é de integração, sem aquisição ao vivo ou demonstração de rentabilidade.

## Reprodução e evidências

API/worker em `127.0.0.1:18004`, banco **exclusivo de teste**, CORS para `http://127.0.0.1:15175`. Frontend compilado com `VITE_API_BASE_URL=http://127.0.0.1:18004` e preview em 15175. Com Chrome e Playwright disponíveis:

```sh
CANDLELAB_VISUAL_TEST=1 node scripts/validate-confirmed-indicators.cjs
```

O roteiro lê `report_confirmation_reference.json` da API e grava seus 1.200 candles horários em um arquivo temporário para upload pela interface. Configure `PLAYWRIGHT_MODULE_PATH`, `CHROME_BIN` e `CANDLELAB_VISUAL_OUTPUT` conforme o ambiente. O responsável pelo ensaio deve encerrar seus processos e remover somente seu banco dedicado.

- [Resultados e seleções verificadas](evidencias_confirmacoes_v0.4.0/results.json).
- [Gráfico desktop](evidencias_confirmacoes_v0.4.0/analysis-1440.png).
- [Gráfico celular](evidencias_confirmacoes_v0.4.0/analysis-390.png).

## Pendências

Demais fichas dos 127 e equivalências parciais; métodos nativos adicionais, desenhos/marcadores e coleção de níveis pendentes; calendários/estatísticas de sessão; pipeline intrabar; fontes externas/multiativos/derivativos; composição de ordens/proteções; políticas financeiras uniformes e sessões trimestrais; painéis completos no PDF; grupo completo de Ratings e revisões versionadas de divergências anteriores.
