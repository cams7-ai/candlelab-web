# Validação visual da versão 0.4.0

Data: 24/11/2026. Pendência de inspeção em navegador concluída usando Playwright e Google Chrome locais, alternativa autorizada depois da indisponibilidade do host da ferramenta integrada.

## Ambiente e resultado

- Chrome `158.0.8127.88`, Playwright `1.62.1`, Linux; perfil temporário, sem acesso ao perfil pessoal.
- Viewports: desktop **1440 × 1000** e celular **390 × 844**. O teste de celular redimensiona a viewport; não representa ensaio em aparelho físico.
- Builds demo e conectado de produção, servidos em loopback nas portas 15174 e 15175. A API/worker temporários usam MongoDB e Redis reais e banco exclusivo `candlelab_visual_v040_<UUID>`.
- **12 fluxos aprovados**, sem erros JavaScript nem respostas HTTP de erro observadas na execução final.
- **195 testes do frontend aprovados**, dois live ignorados por padrão. A primeira execução com alta concorrência teve um timeout de 5 segundos e uma falha subsequente no mesmo arquivo; a suíte completa passou ao limitar a concorrência a dois workers. Os testes e seus tempos limite não foram alterados para aceitar a falha.
- TypeScript, Prettier e builds conectado/demo aprovados. O frontend continua na versão 0.4.0 e não recebeu dependências novas.

A inspeção também foi realizada durante o desenvolvimento. Na cópia temporária com dependências por symlink, o Vite bloqueou as fontes de ícones fora da raiz; a conferência final usa os builds, com assets/fontes servidos pelo mesmo servidor. O limite de duração encerrou uma API temporária durante uma tentativa; ela foi reiniciada no mesmo banco isolado e o roteiro final foi executado integralmente. Essas tentativas não foram contabilizadas como aprovação.

## Correção encontrada e aplicada

A atribuição sucessiva de alturas com `setHeight` comprimira o painel RSI até aproximadamente 30 pixels. `Chart.tsx` agora usa `setStretchFactor`: peso 350 para preço e 120 para cada painel auxiliar. A biblioteca distribui a altura disponível e acompanha o redimensionamento.

Na medição de três painéis, os canvases de dados ficaram com aproximadamente **326/112/112 px** em desktop e **291/100/99 px** em celular. O roteiro verifica altura mínima dos painéis, excluindo o eixo temporal e os canvases dos eixos laterais. O caso Momentum verifica quatro painéis, incluindo volume em histograma. Não houve alteração nas séries numéricas, regras, ordens ou resultados financeiros.

## Roteiro aprovado

| #   | Fluxo                                                                                                                |
| --- | -------------------------------------------------------------------------------------------------------------------- |
| 1   | Demo desktop: candles, RSI e patrimônio em canvases reais e sem transbordamento da página.                           |
| 2   | Abertura do seletor, busca e troca de processamento usando Enter/Tab.                                                |
| 3   | Zoom, arrasto no canvas, ocultação/restauração de sinais e execuções e preservação da instância do gráfico.          |
| 4   | Demo em celular: painéis legíveis, layout e seletor.                                                                 |
| 5   | Abas Buscar na Binance/Enviar JSON em celular e ativação por teclado. A chamada externa à Binance não foi disparada. |
| 6   | Seletor de estratégia corrigida em celular; Escape fecha e devolve foco ao acionador.                                |
| 7   | Importação do anexo local de 865 candles pela interface conectada, via multipart real.                               |
| 8   | Criação de sessão e processamento `RSI_BOLLINGER@2`; conclusão pelo worker e gráfico com dados reais da API.         |
| 9   | Recarga preservando a versão e apresentação das séries/metadados.                                                    |
| 10  | Novo processamento `MOMENTUM@1`, volume em histograma e quatro painéis.                                              |
| 11  | Troca entre processamentos, seletor aberto e download de PDF.                                                        |
| 12  | Interface conectada em celular: zoom, troca de processamento, seletores e ausência de transbordamento global.        |

As tabelas largas mantêm rolagem horizontal dentro de seus contêineres. A composição foi conferida com a referência `images/07-resultados-sma-rsi.png`; a interface usa os mesmos blocos de navegação, gráfico e resumo, sem prometer reprodução pixel a pixel do PNG. As capturas demonstram dados locais/de teste e não comprovam procedência de mercado ou rentabilidade.

## Evidências

- [Demo desktop e painéis](evidencias_v0.4.0/demo-desktop.png).
- [Seletor em celular](evidencias_v0.4.0/demo-selector-mobile.png).
- [RSI+Bollinger corrigida com 865 candles](evidencias_v0.4.0/connected-v2-desktop.png).
- [Mesmo processamento em celular](evidencias_v0.4.0/connected-v2-mobile.png).
- [Momentum, ROC e volume](evidencias_v0.4.0/connected-volume-desktop.png).
- [Resultados e medidas dos 12 fluxos](evidencias_v0.4.0/results.json).

## Reprodução

O roteiro está em `scripts/validate-visual.cjs`. Ele exige `CANDLELAB_VISUAL_TEST=1` para deixar explícito o uso de um ambiente de teste. Importa dados e cria sessões/processamentos; portanto, use somente uma API/worker com banco exclusivo e descartável. Não use a API principal.

1. Iniciar API em `127.0.0.1:18004` e worker com o mesmo `CANDLELAB_MONGO_DATABASE=candlelab_visual_v040_<UUID>`; habilitar CORS somente para `http://127.0.0.1:15175`. MongoDB/Redis devem estar disponíveis.
2. Servir demo em `http://127.0.0.1:15174` e conectado em `http://127.0.0.1:15175`; configurar o build/servidor conectado com `VITE_API_BASE_URL=http://127.0.0.1:18004`. Na execução registrada foram usados builds de produção e `vite preview`, cada um com seu diretório de saída.
3. Usar uma instalação externa do Playwright e um Chrome local. Não é necessário adicioná-los às dependências do aplicativo.
4. Executar, a partir de `candlelab-web`:

```bash
CANDLELAB_VISUAL_TEST=1 \
PLAYWRIGHT_MODULE_PATH=/caminho/para/node_modules/playwright \
CHROME_BIN=/usr/bin/google-chrome \
node scripts/validate-visual.cjs
```

O anexo padrão vem de `../candlelab-api/tests/fixtures/`; `CANDLELAB_VISUAL_FIXTURE` permite indicar outro caminho. A saída usa um diretório temporário novo, ou o caminho de `CANDLELAB_VISUAL_OUTPUT`. O script fecha seu Chrome ao terminar, mas não administra servidores nem remove banco. Ao reproduzir, encerrar somente os processos de teste e remover somente o banco exclusivo criado para esse ensaio.

O harness desta tarefa encerrou seus processos temporários e removeu apenas seu banco isolado. Serviços Docker existentes e banco principal foram preservados. As entradas de cache HTTP expiram pelo TTL normal; não houve flush do Redis nem ordens em exchanges.

Não há pendência conhecida no roteiro de validação aprovado da 0.4.0. A expansão integral dos 127 indicadores/23 estratégias continua fora do escopo desta entrega.
