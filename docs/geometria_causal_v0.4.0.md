# Referências geométricas causais, gaps e Chop Zone — 0.4.0

Atualização posterior: [o PDF de análises agora inclui painéis de indicadores](pdf_indicadores_v0.4.0.md). As limitações de PDF descritas abaixo registram o estado desta etapa.

Atualizado em 25/11/2026. Implementados **seis registros novos**, elevando o catálogo de **112 para 118 cálculos**. Permanecem 62 estratégias/componentes, com executores específicos para as 23 fichas. Registros e versões não equivalem a fichas distintas dos 127; a cobertura permanece incompleta.

## Entrega e limites

Em **Novo processamento → Análise de indicadores**, estão disponíveis extensão e retração Fibonacci por pivôs confirmados, projeções Pitchfork, reta por dois extremos confirmados, inclinação normalizada Chop Zone e detecção de gaps de amplitude. Os registros usam schemas, seleção de saídas, snapshots, worker, persistência, recarga, gráficos e CSV/JSON existentes. Os cálculos permanecem na API; o catálogo demonstrativo foi regenerado. O modo demo continua exigindo API/worker para processar análises.

A [documentação da API](../../candlelab-api/docs/geometria_causal_v0.4.0.md) relaciona as fichas 011/012/014/015/029/046, fórmulas, referências e diferenças.

- Fibonacci e Pitchfork usam três âncoras alternantes já confirmadas, com default 3/3. Um extremo consecutivo mais forte pode substituir a âncora atual; os pontos publicados anteriormente são preservados.
- A reta usa dois últimos fundos confirmados por padrão; o seletor permite topos. Preços iguais também são mantidos como dois pivôs brutos distintos.
- Níveis e projeções ficam no preço; não são desenhos nativos interativos. A seleção online difere do anexo que fixa suas últimas âncoras retrospectivamente. O mesmo ponto final foi comparado numericamente.
- Chop Zone é a adaptação de inclinação EMA/ATR do anexo, não o algoritmo completo de ângulos e cores nativo. Razão e zona ficam em painéis separados.
- Gaps detecta nova falta de sobreposição entre barras contíguas. Não acompanha cobertura de gaps antigos nem desenha caixas persistentes. Limites ausentes na barra seguinte não significam preenchimento.
- Timestamps das âncoras são preservados nos exports e omitidos das linhas numéricas do gráfico. Não foram acrescentados objetos geométricos ou painéis completos no PDF.

As 112 entradas anteriores do catálogo permanecem idênticas. Versão mantida em 0.4.0, sem dependências novas ou alterações nas regras de trading anteriores. Nenhuma referência nova foi incorporada automaticamente a ordens.

## Validação

**1.431 testes da API**, **oito integrações reais** e **228 testes do frontend** aprovados. Dois testes HTTP antigos opt-in continuam ignorados na suíte comum. Ruff, TypeScript, Prettier e builds normal/demo aprovados.

A referência congelada contém seis casos em 1.200 candles. Projeções online são reconstruídas independentemente dos eventos de pivôs do anexo 077; Chop Zone/gaps usam a série/eventos dos seus anexos. Uma janela final de 300 barras confere os pontos finais das quatro projeções com os anexos retrospectivos. O gap real do índice 2993 é verificado separadamente; o prefixo de 1.200 não possui ocorrência real de gap.

Há testes manuais de Fibonacci, garfo, reta, troca de âncoras, empates, topos/fundos, atrasos, ATR zero e gaps de alta/baixa/dados. A oitava integração real persiste e reabre valores e origens, sem séries financeiras. Hashes de origem e tipos de referência ficam registrados; a extração foi repetida byte a byte.

Chrome 158.0.8127.88 verificou 1.200 pontos com SMA2 de controle e os seis novos registros. Projeções, razão/estados e origens foram comparados ponto a ponto às referências online congeladas, distinguindo-as das séries retrospectivas. O atraso mínimo de três barras foi conferido para as origens das âncoras. Recarga, zoom, viewports 1440/390 e ausência de finanças/ordens também foram verificados.

CSV/JSON percorreram seis páginas reais de 200 pontos por formato. O CSV contém 1.200 linhas de dados e 14 colunas nesse cenário; o JSON foi comparado ponto a ponto à API. PDF de parâmetros também baixado. Não houve erros de página ou respostas HTTP≥400. As capturas desktop/celular foram inspecionadas visualmente.

Os processos próprios e o banco UUID temporário foram removidos; serviços e dados existentes foram preservados, sem flush do Redis. A fixture é um ensaio de integração, sem aquisição ao vivo ou demonstração de rentabilidade.

## Reprodução e evidências

API/worker em `127.0.0.1:18004`, banco **exclusivo de teste**, CORS para `http://127.0.0.1:15175`. Frontend compilado com `VITE_API_BASE_URL=http://127.0.0.1:18004` e preview em 15175. Com Chrome e Playwright disponíveis:

```sh
CANDLELAB_VISUAL_TEST=1 node scripts/validate-geometry-indicators.cjs
```

O roteiro lê `report_geometry_reference.json` da API e grava seus 1.200 candles em arquivo temporário para upload pela interface. Configure `PLAYWRIGHT_MODULE_PATH`, `CHROME_BIN` e `CANDLELAB_VISUAL_OUTPUT` conforme o ambiente. O responsável deve encerrar seus processos e remover somente seu banco dedicado.

- [Resultados e seleções verificadas](evidencias_geometria_v0.4.0/results.json).
- [Gráfico desktop](evidencias_geometria_v0.4.0/analysis-1440.png).
- [Gráfico celular](evidencias_geometria_v0.4.0/analysis-390.png).

## Pendências

Filtros/desenhos nativos completos, cobertura/caixas de gaps e cores nativas de Chop Zone; demais fichas dos 127 e equivalências parciais; vínculo intrabar entre datasets/execução; fontes externas/multiativos/derivativos; composição de ordens/proteções; políticas financeiras uniformes e sessões trimestrais; painéis completos no PDF; Ratings completo e revisões versionadas anteriores.
