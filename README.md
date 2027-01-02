# CandleLab Web 0.5.0

[Uso dos candles auxiliares e gráfico secundário](docs/candles_auxiliares.md).

[Organização e manutenção do código](docs/manutencao_codigo.md).

Referência histórica: [fechamento das pendências 0.4.0](docs/fechamento_pendencias_v0.4.0.md).

Cobertura de referência da 0.4.0: [entrega consolidada](docs/entrega_consolidada_v0.4.0.md) — **126 cálculos canônicos, 16 aliases de indicadores, 56 estratégias/componentes canônicos e oito aliases de estratégias**, suporte às 127 fichas e executores das 23 estratégias; consenso real de analistas depende de fonte externa.
Versão atual: **0.5.0**. [análise independente e painéis PDF](docs/pdf_indicadores_v0.4.0.md).

A versão **0.5.0** inclui gestão de candles secundários, gráficos com controles
compartilhados e processamento opcional no intervalo secundário, com filtros e snapshot
por processamento. Consulte o [guia atual](../candlelab-docs/docs/candles_auxiliares.md)
e as [evidências de validação](../candlelab-docs/docs/validacao_candles_auxiliares.md).
Não exige migração obrigatória do banco nem reescrita de resultados antigos. Os documentos
e contratos versionados conservam seus identificadores e referências históricos.

Interface em português para um laboratório local de backtest histórico Binance Spot, feita com React, TypeScript, Vite e **lightweight-charts 5.2.0** (versão fixada no manifesto e em `yarn.lock`). Consome o contrato HTTP v1 descrito em [docs/prompt_261114.md](docs/prompt_261114.md).

## Exportar processamento

No detalhe da sessão, cada processamento concluído em **Comparar processamentos**
oferece **Exportar PDF**. O download contém identificação da sessão e do conjunto,
resumo financeiro, parâmetros, gráfico de candles com compras e vendas executadas,
curva de patrimônio e histórico de sinais e execuções. Com uma **janela de tempo ativa**,
os gráficos de candles, indicadores e patrimônio exibem somente os candles cujas
aberturas estão no intervalo selecionado (limites inclusivos). Sem janela ativa,
usam o período completo do processamento. Históricos longos são agrupados em até
160 barras OHLC, indicando a agregação no relatório. Os indicadores mantêm o
aquecimento e os valores originais; o resumo financeiro e a tabela de eventos
continuam correspondendo ao processamento completo. A janela usada é a do instante
do clique em **Exportar PDF**. Se ela não contiver candles da execução escolhida,
a exportação informa o motivo e não produz um relatório de outro período. Os valores das tabelas mantêm a precisão
recebida da API. A exportação usa os dados da linha escolhida e funciona no navegador.

Quando o processamento utiliza candles secundários, o PDF inclui uma página vetorial dedicada ao intervalo salvo, com setas dos sinais registrados e linhas verticais tracejadas das execuções nas cores do principal. A fonte e seu hash são conferidos antes da exportação; candles incompletos ou que não cubram a janela impedem o download. O recorte secundário cobre todo o último candle principal selecionado. A agregação OHLC para impressão preserva as posições temporais dos sinais e das execuções, sem recalculá-los. Processamentos somente com o principal mantêm o relatório anterior.

Nas análises com fontes de ativos, como `BREADTH_LINE@1`, o PDF identifica os datasets registrados, seus hashes e os indicadores que os utilizam. Cada fonte distinta do principal ganha uma página de candles no mesmo recorte UTC do gráfico principal, incluindo todo o último candle selecionado. A fonte que reutiliza o dataset principal permanece na tabela e no cálculo, sem repetir o gráfico. A exportação relê todas as páginas das fontes e bloqueia o download se houver identidade divergente, lacunas ou cobertura insuficiente. O universo aparece como lista de ativos, e as observações geradas pelos datasets não são apresentadas como JSON manual. Fontes de 1m usadas apenas no cálculo de indicadores intrabar ou de perfil continuam identificadas no relatório, sem exigir candles no período do gráfico quando o cálculo utiliza dias anteriores.

## Executar

Requisitos: Node.js 18.19 ou superior e Yarn Classic 1.22.22. Para novas instalações, prefira uma versão LTS mantida do Node.

```bash
yarn install --frozen-lockfile
cp .env.example .env.local
yarn dev
```

Abra <http://localhost:5173>. O modo normal utiliza a API real em `http://localhost:8000/api/v1`; não há troca automática para dados fictícios em caso de erro. Configure `VITE_API_BASE_URL` em `.env.local` com a **origem**, sem o sufixo `/api/v1`, e reinicie o Vite após mudanças.

A API fica em outro repositório. Autorize a origem `http://localhost:5173` no CORS do backend, incluindo os métodos GET/POST/PUT/DELETE e os cabeçalhos `Content-Type` e `Idempotency-Key`. No desenvolvimento, a porta é fixa para que a origem não mude silenciosamente. A aplicação não precisa de chaves Binance: a aquisição externa é feita pela API.

## Demonstração independente da API

```bash
yarn demo
```

O modo `demo` ativa explicitamente o MSW, que intercepta as chamadas HTTP do mesmo cliente usado em produção. Exige navegador com Service Worker (localhost ou HTTPS). O banner identifica os dados sintéticos. Nenhuma chamada Binance real é realizada. Os mocks só são carregados com `VITE_DEMO_MODE=true`, definido em `.env.demo`.

Há uma sessão com 180 candles sintéticos e dois resultados ilustrativos (SMA + RSI e EMA). O catálogo HTTP simulado contém 56 estratégias/componentes canônicos e oito aliases, incluindo componentes, estratégias dos relatórios e versões corrigidas `@2`. A análise independente exige API e worker conectados; o modo demo não calcula os indicadores selecionados. A demonstração permite buscar dados sintéticos, importar JSON, criar sessões e acompanhar um novo processamento de `queued`/`running` até `completed`. Novos processamentos retornam um resumo neutro e séries ilustrativas; o mock **não implementa um motor financeiro** nem avalia a rentabilidade dos parâmetros escolhidos. As duas execuções de exemplo contêm sinais e fills ilustrativos para conferir a apresentação.

Os dados criados no modo demo persistem no `localStorage`, sob a chave `candlelab-demo-v1`. Para reiniciar a amostra, apague essa chave nas ferramentas do navegador e recarregue. Para testar o envio de JSON, selecione [public/candles-sinteticos.json](public/candles-sinteticos.json), com 40 candles e os 12 campos Binance originais.

## Fluxo

1. Em **Candles**, clique em **Novos candles** para abrir a tela de cadastro e escolha **Buscar na Binance** ou **Enviar JSON**. Símbolos e intervalos vêm de `/instruments`.
2. Depois da aquisição, confira origem, quantidade e período UTC e clique em **Criar sessão**. Também é possível escolher qualquer dataset já publicado em **Nova sessão**.
3. Informe nome, caixa inicial em USDT e taxa por preenchimento em percentual, usando ponto ou vírgula decimal, sem separador de milhares. `0,1%` é enviado exatamente como `"fee_rate":"0.001"`.
4. Abra a sessão e escolha **Novo processamento**. Os campos são construídos a partir de `parameters_schema` e `defaults` de `/strategies`.
5. No detalhe, selecione uma execução acima do gráfico, use a busca por estratégia e compare os resultados concluídos. Cada opção informa estratégia, versão, ID e estado. A URL com hash conserva a sessão e a execução selecionadas ao recarregar.

Sinais e preenchimentos são conceitos distintos: setas representam sinais; círculos representam execuções. Há controles independentes para cada tipo. O histórico mostra a âncora do candle, a disponibilidade/ocorrência, o preço, a quantidade, o vínculo com o sinal e os motivos de ausência de execução. Os eventos são ordenados por âncora e sequência. Essa distinção segue o modelo de apresentação e causalidade do [ReplayQuant](https://github.com/cams7-ai/replayquant).

O resumo apresenta patrimônio, caixa, posição, retorno, taxas, P&L realizado e não realizado, contagens, acerto e drawdown. Acerto `null` aparece como **Indisponível**. Valores financeiros são preservados como strings decimais, inclusive todos os dígitos recebidos. A conversão para `Number` de preços e indicadores ocorre somente na fronteira gráfica; os cálculos de backtest pertencem à API. Para apresentação, o histórico reconstrói o P&L líquido de cada venda pelo custo médio, incluindo taxas de entrada e saída, e o patrimônio após vendas que encerram todas as posições, incluindo caixa residual. Essa reconstrução usa aritmética racional exata, antes dos filtros e da paginação, com arredondamento apenas na exibição (até 12 casas decimais). Dados insuficientes aparecem como `—`; os detalhes da venda incluem custo, recebimento líquido e caixa após execução.

## Consulta Binance e UTC

Somente `symbol` e `interval` são obrigatórios. Datas e limite começam vazios; campos vazios são omitidos. Sem datas, a API consulta os candles mais recentes, com padrão de até 500 por requisição quando o limite está vazio. O limite informado deve ser inteiro de 1 a 1000. A seleção temporal considera a abertura dos candles. O início deve ser anterior ou igual ao fim.

O formulário usa UTC, independentemente do fuso do computador. Datas são enviadas com segundos e `Z`. Exemplos do corpo de `POST /api/v1/datasets/binance`:

```json
{ "symbol": "BTCUSDT", "interval": "5m" }
```

```json
{
  "symbol": "BTCUSDT",
  "interval": "5m",
  "startTime": "2026-08-19T00:00:00Z",
  "endTime": "2026-08-22T00:00:00Z",
  "limit": 1000
}
```

O upload usa `multipart/form-data` com `file`, `symbol` e `interval`. O frontend envia o arquivo original, sem interpretar nem recodificar seus 12 campos. Erros de linha/campo enviados pela API são apresentados junto ao formulário.

## Gráficos e evolução do catálogo

O gráfico utiliza `chart.addSeries(CandlestickSeries, ...)` e `createSeriesMarkers` da versão 5.2.0, com atribuição visível ao TradingView. As séries SMA/EMA ficam sobre o preço; RSI usa painel próprio de 0 a 100 e limiares efetivos. O patrimônio tem painel separado. Os painéis compartilham o eixo temporal e o cursor. Há zoom, navegação e redimensionamento.

Ao abrir **Detalhe da sessão**, os gráficos começam com **Ver tudo**: todos os candles disponíveis no recorte ativo são enquadrados automaticamente. Zoom e deslocamento de uma visita anterior não são reaplicados. Durante a visita, a navegação é preservada ao alterar as camadas e sincronizada com o gráfico secundário. O principal publica seu intervalo somente após o enquadramento ser aplicado pelo navegador. A sincronização considera os limites visuais dos candles e inclui todo o último período principal no secundário.

No cadastro dos indicadores `BREADTH_*`, todas as fontes do universo são obrigatórias. O ativo principal da sessão é preenchido automaticamente quando pertence ao universo e seus candles são compatíveis. Em uma sessão BTCUSDT com o universo BTC, ETH, BNB, SOL e XRP, as outras quatro fontes precisam ser selecionadas; o processamento fica bloqueado enquanto faltar qualquer vínculo. O campo **Observações externas (JSON)** e seu upload foram removidos desse cadastro: as observações são geradas a partir dos candles vinculados. O universo aparece como lista de ativos em **Configurações do indicador**, com `universe_json` preenchido internamente. No modal de carregamento de fontes, **Início (UTC)** e **Fim (UTC)** são calculados a partir dos candles principais e dos requisitos do indicador e ficam desabilitados. Para os indicadores de amplitude, correspondem à abertura do primeiro e do último candle principal; indicadores intrabar e de perfil mantêm sua cobertura específica.

Análises concluídas que registram fontes de candles exibem os gráficos das fontes abaixo do principal, no mesmo formato dos candles secundários, com o ativo e o intervalo identificados no canto de cada gráfico. No `BREADTH_LINE@1`, as fontes distintas do dataset principal têm seu próprio gráfico. Uma fonte que reutiliza o dataset principal, com o mesmo ativo, intervalo e conteúdo registrado, permanece no cálculo e não gera um gráfico duplicado; em uma sessão BTCUSDT, são exibidos os painéis adicionais de ETHUSDT, BNBUSDT, SOLUSDT e XRPUSDT. O zoom, a navegação e o recorte de período são sincronizados com o principal. A exibição usa os datasets registrados no processamento e confere ativo, intervalo, conteúdo e cobertura. Uma fonte indisponível ou incompatível mostra um erro apenas no respectivo painel. Fontes compartilhadas por vários indicadores aparecem uma única vez; análises com observações manuais, sem datasets registrados, não criam gráficos adicionais.

A regressão de navegador [validate-chart-fit.cjs](scripts/validate-chart-fit.cjs) usa apenas dados sintéticos, sem acessar a API: testa 45/540 e 285/3.420 candles nas larguras 1310 e 390, verifica a primeira e a última barra, alinha guias UTC e confirma que clicar em **Ver tudo** não muda a visualização inicial. Execute com o Vite ativo usando `CANDLELAB_WEB_URL=http://localhost:5173 node scripts/validate-chart-fit.cjs`; `PLAYWRIGHT_MODULE_PATH`, `CHROME_BIN` e `CANDLELAB_VISUAL_OUTPUT` podem ser configurados conforme o ambiente.

No gráfico secundário, os sinais permanecem individuais sempre que puderem ser posicionados sem sobreposição e sem cobrir os candles. O tamanho das setas acompanha o zoom e pequenos deslocamentos aproveitam as margens existentes; somente colisões locais que não cabem nesse espaço seguro geram grupos por direção e quantidade. Sinais vizinhos que continuam legíveis permanecem individuais. Os grupos mostram a quantidade de sinais; ao passar o mouse, exibem os horários das ocorrências. Zoom, navegação e redimensionamento refazem somente essa apresentação: os marcadores se separam quando há espaço e permanecem agrupados quando a separação exigiria mais espaço que as margens permitem. As margens dos sinais têm altura limitada e os grupos ficam fora da região dos candles que cobrem, evitando que o empilhamento comprima a escala de preços. O PDF reutiliza essa regra com as dimensões da página e os extremos das barras OHLC impressas; grupos trazem seta e quantidade. Os eventos registrados e as guias das execuções são preservados.

Em **Detalhe da sessão**, a barra agrupa navegação temporal, zoom e enquadramento, configuração e exportação. Em telas menores, os grupos ocupam linhas próprias. **Editar período** abre os campos de início e fim em UTC. **Iniciar janela** exibe somente os candles cuja abertura pertence ao intervalo (limites inclusivos), junto dos indicadores, patrimônio e eventos desse período. Os indicadores preservam os valores calculados na série completa. **Atualizar janela** aplica um novo intervalo. **Ocultar edição** mantém o recorte, os campos e a seleção de janela salva; **Editar período** reabre a edição. O resumo do recorte permanece visível durante a edição, e **Remover recorte**, junto das datas, restaura todos os dados e o enquadramento anterior. Intervalos invertidos ou sem candles exibem uma mensagem sem alterar a visualização atual.

As páginas de candles, indicadores, eventos e patrimônio são integralmente percorridas; duplicatas são removidas por timestamp ou ID antes da ordenação. Aquecimento `null` vira dado ausente, sem preencher valores. Na troca de processamento, as séries anteriores e seus marcadores são removidos. Requisições e polling usam `AbortController`; estados terminais encerram o acompanhamento. Falhas de consulta oferecem retentativa.

O campo `auxiliary_json` permite importar/editar observações JSON de estratégias com dados adicionais. Ao importar um arquivo, seu nome aparece no formulário e é persistido no campo opcional `auxiliary_filename` do processamento, exibido em **Ver detalhes**, na lista **Comparar processamentos** do detalhe da sessão. O conteúdo continua em `parameters.auxiliary_json`. Processamentos anteriores e JSON digitado manualmente podem não ter nome de arquivo. Novas estratégias com parâmetros numéricos dos tipos `integer`, `number` e `string` decimal aparecem a partir do catálogo sem alteração no frontend. Indicadores adicionais são apresentados pelo snapshot `Run.series_metadata`, que define rótulo, unidade, painel, linha ou histograma, escala e limiares. Runs antigas usam uma tabela explícita de compatibilidade; nomes contendo `volume` não determinam a apresentação de indicadores novos. Canais como Donchian podem usar séries de preço. Tipos futuros de parâmetro ou indicadores com outras escalas exigirão uma extensão explícita do contrato e do renderizador. Nenhuma estratégia futura é anunciada antes de aparecer na API.

## Referências visuais

Os nove PNGs estão em [images/](images/). O prompt usa caminhos `../images/` porque a especificação está em `docs/`; na raiz do repositório, o caminho é `images/`.

A composição segue a navegação lateral, o tema escuro e turquesa, os formulários em duas colunas, as tabelas e o seletor acima do gráfico. Foram priorizadas as referências `07-resultados-sma-rsi.png` a `09-seletor-de-processamentos-aberto.png`, com adaptação para telas menores. Os controles usam elementos nativos acessíveis por teclado. Os PNGs não são utilizados como telas estáticas.

## Código e verificações

- `src/types.ts`: contrato HTTP tipado.
- `src/api.ts`: cliente central, multipart, paginação e erros.
- `src/runSeries.ts`: leitura paginada e tipada de indicadores, patrimônio e eventos, compartilhada pelos gráficos e exportações.
- `src/pdfTable.ts`: normalização, quebra de texto, medição e paginação das tabelas dos relatórios.
- `src/components/`: telas, resumo e gráfico.
- `src/mocks/`: fixtures, handlers HTTP e persistência exclusiva do demo.
- `src/test/`: testes de integração com MSW e testes do adaptador de gráficos.

A consolidação de tabelas e séries de 10/12/2026 passou em 605 testes (dois testes de API real ignorados). Três PDFs de amostra preservaram texto e layout em 39 páginas, com diferença somente no horário de emissão.

```bash
yarn test
yarn build
yarn build:demo
yarn preview
yarn format:check
```

`yarn build` gera `dist/` integrado à API real. `yarn build:demo` gera uma distribuição com mocks explícitos. `yarn preview` serve o último build. Não execute os dois builds simultaneamente, pois ambos escrevem em `dist/`.

A suíte cobre multipart sem recodificação, aquisição mínima, UTC, omissão de opcionais, limites inválidos, erros por campo, criação de sessão, catálogo extensível, polling e seu cancelamento, troca de execução, reabertura de sessão, precisão do resumo, histórico, marcadores em candles distintos, aquecimento, RSI e descarte do gráfico. O jsdom não renderiza canvas: os testes do gráfico verificam as chamadas para a API do Lightweight Charts, sem substituir a necessidade de inspeção em navegador.

Registro do fechamento da 0.4.0: [fechamento das pendências](docs/fechamento_pendencias_v0.4.0.md) e [entrega consolidada](docs/entrega_consolidada_v0.4.0.md). O [estado da 0.4.0](docs/estado_v0.4.0.md) é um registro histórico. O [registro de 14/11/2026](docs/validacao.md) é histórico e não representa o estado atual da integração.

A integração funcional com API, worker, MongoDB e Redis reais foi aprovada; veja a [validação integrada](docs/validacao_integrada_v0.4.0.md). O anexo local de **865 candles**, com última abertura **2026-08-22T00:00:00Z**, foi localizado e a aceitação HTTP na API foi aprovada. Sua cópia e procedência estão documentadas em [fixtures da API](../candlelab-api/tests/fixtures/README.md). A inspeção visual foi concluída com Playwright e Chrome locais nos builds demo/conectado, incluindo desktop, celular, teclado, abas de aquisição, seletores e canvas. Consulte o [relatório visual da 0.4.0](docs/validacao_visual_v0.4.0.md).

## Atribuição

[TradingView Lightweight Charts™](https://www.tradingview.com/) é distribuído sob Apache 2.0. O aviso e a licença completos acompanham o build em `public/THIRD_PARTY_NOTICES.txt` e `public/LICENSE-lightweight-charts.txt`. O logo de atribuição do gráfico permanece habilitado.

## Versão 0.2.0

O [prompt desta versão](docs/prompt_261116_v0.2.0.md) foi criado antes das alterações e executado neste projeto. Consulte o [guia de estratégias e importação](docs/estrategias_v0.2.0.md) para as 18 novas opções, regras, padrões e hipóteses de execução. As quatro opções anteriores permanecem disponíveis. A entrada auxiliar é importada por processamento, com snapshot persistido e validação de cobertura temporal; não há dados externos fabricados automaticamente. Suporte adicional a candles de 1 hora.

Veja os [resultados de validação 0.2.0](docs/validacao_v0.2.0.md).

## Combinações reutilizáveis — 0.3.0

O [prompt desta atualização](docs/prompt_261119_v0.3.0.md) foi escrito após analisar Web e API e antes de implementar. Resultados em [validação 0.3.0](docs/validacao_v0.3.0.md).

Em **Estratégias → Combinações**, cadastre um nome e escolha:

- **Combinação livre**: de 2 a 8 estratégias distintas compatíveis, com parâmetros próprios e regras independentes de compra e venda: **Todas** ou **Qualquer uma**.
- **Configuração de combinação existente**: escolha uma combinação publicada no catálogo (oito versões de receitas na 0.4.0) e salve seus parâmetros. Quando exigidos, informe os dados auxiliares JSON correspondentes ao dataset que será usado.

Os sinais da composição livre precisam ocorrer no mesmo candle, após o aquecimento de todos os componentes. Em conflito, venda tem prioridade. Stops dos componentes participam da regra de venda escolhida. Todos os componentes observam os fills de uma única carteira Spot, com execução na abertura seguinte. Combinações com Grid Trading ou Grid + ADX + ATR preservam ordens limitadas e o dimensionamento da grade. É permitida uma única grade em toda a composição, incluindo grupos internos; filtros controlam as compras e saídas a mercado não herdam limites de venda da grade. Stops e desativação da própria grade têm prioridade sobre a regra de venda e o aquecimento dos demais componentes. DCA e estratégias com dados externos ou carteiras especiais não participam da composição livre; a elegibilidade vem de `combinable` no catálogo da API.

Abra uma sessão, clique em **Novo processamento**, marque **Configuração ou combinação salva**, abra o seletor com busca, confirme em **Usar configuração** e inicie. Para ajustar valores antes de executar, clique em **Editar parâmetros para esta execução**. O formulário permite editar parâmetros individuais, compartilhados e de grupos internos; **Restaurar parâmetros salvos** descarta os ajustes. As alterações afetam somente a nova execução, sem modificar o cadastro de origem. O link **Cadastrar ou gerenciar combinações** retorna ao processamento com a combinação recém-salva selecionada. É possível editar ou excluir cadastros com confirmação. Os nomes, regras, componentes e parâmetros históricos ficam no snapshot da execução e são usados no detalhe, comparação e PDF, mesmo depois de alterar ou excluir o cadastro.

Requer a API 0.3.0 e o worker atualizado. O frontend consome `/api/v1/strategy-combinations` e envia `{ "combination_id": "..." }` quando os parâmetros salvos são mantidos. Quando houver ajustes para a execução, envia a estratégia base com seus parâmetros; composições livres usam `CUSTOM_COMBINATION@1` com a definição completa em `parameters.definition_json`, incluindo grupos internos. O histórico, os indicadores e o PDF usam essa definição persistida. Os cadastros reais ficam no MongoDB. O demo persiste seus próprios cadastros no navegador e continua oferecendo apenas resultados sintéticos. Reinicie API, worker e Vite após atualizar ambos os projetos.

Para reproduzir **Grid + ADX + ATR** com componentes individuais, selecione **Por ATR** no modo de espaçamento de Grid Trading e **Desativar grade** na ação do Regime de grade ADX, usando os mesmos valores da receita. Esses campos também podem ser editados nas combinações existentes. Os padrões antigos continuam válidos. Veja a [revisão das receitas e seus componentes](docs/revisao_combinacoes.md).

### Componentes reutilizáveis e grupos

As receitas existentes agora compartilham componentes individuais de sinal, filtro e saída. Em **Estratégias → Combinações**, use **Adicionar estratégia** para escolher componentes e a categoria **Combinações cadastradas** no mesmo painel para incorporar uma cópia de outra combinação compatível com suas regras internas. Editar ou excluir a origem não altera o grupo incorporado. O catálogo e os cadastros anteriores continuam válidos; as restrições de execução Spot são mantidas.

Consulte o [guia de composição](docs/composicao_estrategias.md) para os papéis dos componentes, parâmetros, limites, compatibilidade e validação. Reinicie API, worker e frontend após atualizar os dois projetos.

### Catálogo e detalhes das estratégias

O menu **Estratégias** abre diretamente o catálogo em `#/strategies`. O botão **Nova combinação** abre a tela **Combinações** em `#/strategies/combinations`, com o formulário de cadastro e edição e o link **← Estratégias** para retornar. O catálogo reúne todas as estratégias e configurações salvas. A busca exige a sequência completa no nome, ignorando maiúsculas, acentos e espaços extras; o filtro separa estratégias individuais, combinações prontas e cadastros. No Catálogo, clique no nome da estratégia para consultar regras, limitações, parâmetros padrão, dados auxiliares necessários e componentes da receita. A coluna **Ações** aparece apenas quando os resultados visíveis contêm cadastros que podem ser excluídos. O retorno é contextual: **Voltar à lista de estratégias** mantém os filtros da origem; ao abrir um componente a partir de outro detalhe, **Voltar aos detalhes de [nome]** retorna à estratégia ou combinação anterior, inclusive após recarregar a página. Os detalhes de uma combinação cadastrada exibem os parâmetros salvos e os grupos incorporados com suas regras.

Combinações cadastradas podem ser editadas e excluídas a partir dos detalhes, ou excluídas diretamente na lista. A tela **Combinações** concentra o formulário de criação e edição; os cadastros são listados apenas no Catálogo. A exclusão segue a mesma validação das configurações personalizadas: a confirmação fica desabilitada durante a consulta, em caso de falha e enquanto houver processamentos vinculados, uso em outros grupos ou cópias sem origem confirmada. Os vínculos são verificados novamente antes de enviar DELETE; o histórico e as cópias existentes são preservados. A API e o demo também bloqueiam chamadas diretas com HTTP 409: `COMBINATION_IN_USE` para combinações cadastradas e `CONFIGURATION_IN_USE` para configurações personalizadas. Os padrões publicados do catálogo são preservados; use **Criar configuração personalizada** para salvar seus próprios valores.

### Configurações personalizadas de estratégias

Em **Estratégias → Detalhes**, clique em **Criar configuração personalizada**. Informe um nome, ajuste os parâmetros e salve. A ação **Restaurar padrões** repõe os valores do catálogo no formulário; o catálogo permanece inalterado. Configurações salvas podem ser reabertas, editadas e excluídas. O filtro **Configurações personalizadas** permite encontrá-las na lista.

No **Novo processamento**, escolha **Configuração ou combinação salva** e abra o painel de seleção. Busque por nome, estratégia base ou identificador, filtre por configurações personalizadas, receitas ou combinações livres e confirme em **Usar configuração**. Cancelar preserva o cadastro anterior; os dados auxiliares JSON aparecem como contagem de observações e podem ser inspecionados em **Ver dados auxiliares**, inicialmente recolhidos. Configurações de filtros e saídas são reutilizáveis no painel **Adicionar estratégia → Configurações personalizadas**, quando compatíveis; não são oferecidas para execução individual. Dados auxiliares JSON continuam específicos dos timestamps do dataset.

Os valores são persistidos pela API e cada processamento guarda seu snapshot, preservado após edição ou exclusão. O contrato `/strategy-combinations` aceita o tipo adicional `strategy` para estratégias individuais/clássicas, mantendo `preset` para receitas publicadas e `custom` para combinações livres. Atualize e reinicie API, worker e frontend juntos; cadastros anteriores não exigem migração.

A tela de combinações tem endereço `#/strategies/combinations`. Os atalhos de edição e de retorno ao novo processamento abrem essa tela com seus parâmetros. Os endereços anteriores `#/strategies?tab=combinations` e `#/combinations` continuam aceitos e são atualizados automaticamente, preservando filtros, edição e retorno ao processamento. A navegação entre catálogo e cadastro preserva os filtros e o rascunho da combinação em preenchimento.

## Ícones da interface

A interface usa [Bootstrap Icons](https://icons.getbootstrap.com/) 1.13.2, gratuito sob a [licença MIT](https://github.com/twbs/icons/blob/main/LICENSE), sem depender do framework Bootstrap. O CSS e as fontes são distribuídos localmente pelo Vite, sem CDN. A licença acompanha o build em `public/licenses/bootstrap-icons.txt`.

Use o componente `Icon` de `src/components/Icon.tsx` com um nome semântico (por exemplo, `add`, `delete`, `parameters` ou `run`) para manter a mesma ação reconhecível em todas as telas. Os ícones decorativos usam `aria-hidden`, os controles preservam seus rótulos e a animação de carregamento respeita a preferência por movimento reduzido.

## Listagem e exclusão de candles

A tela **Candles** abre diretamente a lista de conjuntos carregados. O botão **Novos candles** leva a `#/candles/new`, com as abas **Buscar na Binance** e **Enviar JSON**, breadcrumb e retorno à lista. Após carregar dados, é possível criar uma sessão ou voltar à lista. A tabela ocupa toda a largura disponível até selecionar um conjunto; o painel **Conjunto selecionado** aparece ao lado em telas maiores e abaixo da lista em telas menores. A listagem oferece busca por nome, par ou identificador, filtro por intervalo, contagem de resultados e ações no mesmo padrão do Catálogo de estratégias. Clique no nome do conjunto para selecioná-lo e criar uma sessão. A coluna **Ações** oferece somente a exclusão.

O popup de exclusão consulta todas as páginas de sessões e desabilita a confirmação enquanto verifica, quando há vínculos ou se a consulta falha. A checagem é repetida antes de enviar DELETE. A API e o modo demo também rejeitam conjuntos vinculados com HTTP 409 `DATASET_IN_USE`; excluir candles não remove sessões ou processamentos em cascata.

## Exclusão de sessões

Antes de excluir uma sessão, o popup consulta todos os seus processamentos, incluindo as páginas seguintes, e mantém a confirmação desabilitada durante a consulta, em caso de falha ou quando há vínculos. Os IDs encontrados aparecem na advertência. A verificação é repetida antes de enviar DELETE.

A API e o modo demo também rejeitam a exclusão com HTTP 409 `SESSION_IN_USE` enquanto houver qualquer processamento vinculado. Remova os processamentos por suas ações próprias antes de excluir a sessão; não há exclusão em cascata de processamentos e resultados a partir da sessão.

## Versão 0.4.0 — estrutura reutilizável

Refatoração e migração dos recursos atuais para separar cálculo, regras, execução e apresentação. Consulte a [arquitetura 0.4.0](docs/arquitetura_v0.4.0.md) e a [validação](docs/validacao_v0.4.0.md). Esta entrega prepara a expansão; não implementa integralmente as 23 estratégias e os 127 indicadores dos relatórios.

## Correções versionadas e integração — 0.4.0

Na entrega 0.4.0, o catálogo passou a incluir 39 itens: os 34 anteriores e cinco versões corrigidas `@2`, preservando `@1` para histórico. Ranking exige BTC no universo líquido; a recuperação Bollinger exige fechamento dentro das bandas. Configurações existentes não são migradas automaticamente.

Consulte [correções e validação integrada](docs/validacao_integrada_v0.4.0.md).

Registro histórico da entrega: [0.4.0 — validações e pendências](docs/estado_v0.4.0.md). O fechamento daquela entrega está no [registro da 0.4.0](docs/fechamento_pendencias_v0.4.0.md).

### Painéis dos indicadores no PDF de backtests — 0.4.0

A exportação dos backtests inclui agora as séries persistidas em painéis vetoriais, com busca completa de candles/indicadores e conferência do snapshot. Veja [comportamento, compatibilidade e validação](docs/pdf_backtests_v0.4.0.md).

### Sazonalidade mensal UTC — 0.4.0

A análise independente agora oferece `SEASONALITY_MONTH@1`: retornos de meses completos, média, desvio amostral e contagem por mês escolhido. Veja [fórmulas, disponibilidade, limites e validação](docs/sazonalidade_v0.4.0.md).

### Perfil do dia UTC anterior — 0.4.0

A análise independente oferece `PRIOR_DAY_VOLUME_PROFILE@1`, aproximação de POC/área de valor por HLC3 de candles reais de 1m. Veja [fórmulas, requisitos, limites e validação](docs/perfil_diario_v0.4.0.md).

### Tabela sazonal dos 12 meses — 0.4.0

A análise independente oferece `SEASONALITY_CALENDAR@1`: tabela dos 12 meses com média, desvio amostral e contagem em uma seleção. Veja [contrato, compatibilidade, qualidade do histórico e validação](docs/calendario_sazonal_v0.4.0.md).

### Razão de candles de alta/baixa — 0.4.0

A análise independente oferece `ADVANCE_DECLINE_BARS@1`: razão e contagens em janela de candles, com dojis sem voto. Veja [fórmula, aquecimento, limites e validação](docs/razao_candles_v0.4.0.md).

### Zigzag na confirmação dos pivôs — 0.4.0

A análise independente oferece `ZIGZAG_CONFIRMED@1`: estado e eventos aceitos por desvio percentual, publicados na confirmação. Consulte [fórmula, disponibilidade e diferença do desenho retrospectivo](docs/zigzag_v0.4.0.md).

### Média dos fechamentos visíveis — 0.4.0

O controle **Média visível** foi removido da interface. A [documentação da ficha 117](docs/media_visivel_v0.4.0.md) permanece como referência histórica.

### Barras de Bollinger — 0.4.0

O modo **Barras de Bollinger** foi removido da interface, que utiliza candles tradicionais. A [documentação anterior](docs/barras_bollinger_v0.4.0.md) permanece como referência histórica.

### Caixas diárias UTC — 0.4.0

As **Caixas de períodos UTC** foram removidas da interface, incluindo seus controles de período e Heikin Ashi. A [documentação anterior](docs/caixas_diarias_v0.4.0.md) permanece como referência histórica.

### Correlação de retornos entre ativos — 0.4.0

Novas análises oferecem somente `CORRELATION@2`, que calcula Pearson sobre retornos sincronizados (padrão) ou preços, com comparação por dataset carregado ou snapshot explícito. `RETURN_CORRELATION@1` permanece aceito para preservar os processamentos antigos, sem aparecer como opção duplicada quando a API oferece `CORRELATION@2`. Consulte [formato, disponibilidade, limites e validação](docs/correlacao_retornos_v0.4.0.md).

A seleção também unifica Ribbon, VWAP ancorado, pivôs tradicionais e TWAP nas versões `MA_RIBBON@2`, `ANCHORED_VWAP@3`, `PIVOTS_STANDARD@2` e `TWAP@2`. Os nomes anteriores continuam aceitos por aliases para processamentos existentes e permanecem selecionáveis quando a API não oferece a substituta. Os parâmetros padrão de `@2` são preservados; para reproduzir VWAP desde o início do dataset, use `anchor="dataset"`, `source="hlc3"`; para TWAP diário de OHLC4, use `anchor="day"`, `source="ohlc4"`. Veja [compatibilidade e configurações equivalentes](docs/entrega_consolidada_v0.4.0.md#seleção-unificada-de-indicadores).

O catálogo da API contém 126 registros canônicos e um mapa separado de 16 aliases, descritos sob demanda para seleções históricas. EMA, MACD, Donchian e Technical Ratings agora aparecem como uma opção configurável por família (`@3`). Escolha a inicialização, a janela ou a regra de Ichimoku nos parâmetros. O VWAP `@3` também oferece reinício por períodos contados desde o início do dataset. Os contratos anteriores continuam aceitos para processamentos salvos e APIs anteriores.

As janelas de tempo também podem ser cadastradas por sessão: informe o **Nome da janela** e clique em **Salvar janela** para persistir o intervalo dos campos na API/MongoDB, mesmo sem ativar o recorte. Em **Janelas salvas**, selecione um cadastro e clique em **Utilizar janela salva** para aplicá-lo. **Excluir janela salva** pede confirmação e remove somente o cadastro; a visualização atual permanece até fechar ou atualizar a janela. Reabrir a sessão mantém o gráfico completo e a janela oculta. No modo demo, esses cadastros seguem a persistência local dos demais dados simulados.

Contrato da API: `GET` e `POST /api/v1/sessions/{session_id}/time-windows`, e `DELETE /api/v1/sessions/{session_id}/time-windows/{window_id}`. O cadastro recebe `name`, `start_time_ms` e `end_time_ms`; a listagem usa a paginação padrão. Requer a versão correspondente do projeto `candlelab-api`.

Janelas com o mesmo início e fim na mesma sessão não podem ser cadastradas novamente, mesmo com nomes diferentes. A interface seleciona o cadastro existente e informa o conflito; a API também rejeita duplicações com HTTP 409 (`TIME_WINDOW_EXISTS`), incluindo requisições simultâneas. Intervalos sobrepostos com limites diferentes e intervalos iguais em sessões distintas são permitidos. Cadastros duplicados antigos são preservados e impedem novas repetições.

Na interface, o exemplo de consenso usa a aba **Demonstração**, o botão **Carregar dados de demonstração** e avisos de dados simulados. Mockoon permanece apenas como nome técnico da ferramenta; os códigos `MOCK_*` continuam compatíveis.

O `ANALYST_PRICE_TARGET@1` inclui um [exemplo importável no Mockoon, com configuração e contrato documentados](docs/analyst_price_target_v0.4.0.md).

O `OPEN_INTEREST@1` usa a busca oficial na Binance Futures. O [guia de Open Interest](docs/open_interest_v0.4.0.md) também documenta o ambiente legado de teste, com reprodução histórica e cenários simulados, servido tecnicamente pelo Mockoon.

## Estratégias canônicas e compatibilidade — 09/12/2026

O catálogo contém **56 estratégias/componentes canônicos** e **oito aliases de compatibilidade**, que preservam os 64 contratos anteriores. `TV_BOLLINGER_DIRECTED_STOP@1` aponta para `TV_BOLLINGER_STOP@1`; o schema antigo continua exigindo `direction=1`. `TV_PRICE_CHANNEL@1` aponta para `TV_CHANNEL_BREAKOUT@1`, preservando os defaults antigos de janela 20 e tick zero. Os defaults canônicos de Channel Breakout continuam sendo 5 e 0,01. As cinco famílias de regras corrigidas e Technical Ratings agora publicam somente @2. Os seis IDs @1 adicionais são aliases que fixam suas regras históricas; não são substituições automáticas das regras antigas pelas corrigidas.

`GET /api/v1/strategies` publica `STRATEGIES@2`, com `items` canônicos e `aliases` separados. `GET /api/v1/strategies/{strategy_id}` descreve cada contrato, inclusive antigo. Novos seletores mostram somente os canônicos; configurações, processamentos, detalhes e exportações resolvem descrições antigas sob demanda. A compatibilidade com APIs anteriores permanece disponível.

Os aliases compartilham os cálculos e planejadores canônicos, mantendo seus schemas e os rótulos históricos dos eventos. Os IDs de processamentos e configurações salvos não são reescritos; a idempotência das solicitações antigas permanece preservada. As cinco famílias de regras corrigidas e Technical Ratings têm somente o registro @2; os contratos @1 são aliases com políticas históricas fixas. Estratégias legadas e do relatório com diferenças de aquecimento e validação mantêm suas identidades.

Predicados de cruzamento e leitura de features passaram a ser compartilhados em `strategy_rules.py`; o ramo repetido de `grid_orders` foi removido. A referência anterior à unificação congela 64 descrições e 146 execuções completas, incluindo sinais, ordens, preços, custos, patrimônio, ledger, motivos, políticas e metadados. `scripts/audit_strategy_reuse.py` da API verifica os registros canônicos e os aliases. O modo demo continua ilustrativo, sem motor financeiro no navegador.

## Reprodução histórica de Open Interest (ficha 074)

O fluxo **Buscar na Binance Futures** permite escolher a fonte oficial ou **Demonstração — reprodução histórica 074**. O [guia do replay](docs/binance_futures_replay_074.md) inclui o exemplo Mockoon com endpoint compatível, a configuração da API, o curl e a comparação das 240 barras com o relatório. A escolha é explícita e os dados ficam identificados como reprodução histórica.

Em **Novo processamento → Scalping**, use **Fonte de Scalping → Carregar fonte** para coletar observações da Binance Spot oficial, consultar a demonstração REST/WebSocket ou importar JSON. As fontes ficam na biblioteca persistente da API. O [guia de Scalping](docs/scalping_mockoon.md) descreve as variáveis `CANDLELAB_SCALPING_SPOT_MOCK_REST_URL` e `CANDLELAB_SCALPING_SPOT_MOCK_WS_URL`, o mock ao vivo e o replay histórico sintético do tutorial 07.

Em **Novo processamento → ARBITRAGE@1 → Fonte de BTCUSDT → Carregar fonte → Consultar fonte**, escolha **Binance + OKX oficiais · Spot** para mercados reais ou **Demonstração — Mockoon Arbitragem 08** para o replay HTTP/WebSocket. O mock usa `arbitragem-data-03.json` e reproduz a operação ilustrada do tutorial. O [guia de Arbitragem](docs/arbitragem_mockoon.md) descreve a configuração, os endpoints e os resultados esperados.

Em **Novo processamento → MARKET_MAKING@1**, o campo JSON é substituído por **Fonte de Market Making → Fonte de BTCUSDT → Carregar fonte → Enviar JSON**. As fontes ficam na biblioteca da API e são filtradas por estratégia, ativo, moeda e cobertura dos timestamps. A importação exige `bid`, `ask`, `capacity_base` e confirmações booleanas `maker_buy_filled`/`maker_sell_filled` por `open_time_ms`; ambos os booleanos podem ser `false`. A fonte selecionada acompanha o processamento em `parameters.auxiliary_json`. A aba **Consultar fonte → Demonstração — Mockoon Market Making 10 → Consultar e carregar fonte** consulta os quotes e as execuções HTTP/WebSocket pelo servidor CandleLab e salva o snapshot na biblioteca. A fonte é sintética; consulta pública de preços não comprova preenchimentos passivos de uma conta real. Configure na API `CANDLELAB_MARKET_MAKING_MOCK_REST_URL` e `CANDLELAB_MARKET_MAKING_MOCK_WS_URL`; veja o [guia](../candlelab-docs/docs/market_making_mockoon.md).

Em **Novo processamento → PAIRS_TRADING@1 → Fonte de Pairs Trading → Fonte de BTCUSDT → Carregar fonte → Consultar fonte**, selecione **Binance oficial · ETHUSDT** para candles históricos reais encerrados ou **Demonstração — Mockoon Pairs Trading 11** para o replay HTTP/WebSocket. A fonte fica salva na biblioteca e seu snapshot é enviado em `parameters.auxiliary_json`. São exigidos `eth_price` (abertura) e `eth_close` (fechamento) por abertura da sessão BTCUSDT. Configure `CANDLELAB_PAIRS_TRADING_MOCK_REST_URL` e `CANDLELAB_PAIRS_TRADING_MOCK_WS_URL` na API. Consulte o [guia de Pairs Trading](../candlelab-docs/docs/pairs_trading_mockoon.md), incluindo a distinção entre o retorno do par completo e a ilustração de BTC isolado.

Em **Novo processamento → MACHINE_LEARNING@1**, use **Fonte de Machine Learning → Fonte de BTCUSDT → Carregar fonte** para consultar **Demonstração — Mockoon Machine Learning 12**, importar JSON ou selecionar uma fonte da biblioteca. O símbolo acompanha o dataset; as previsões exigem `probability`, `trained_until_ms` anterior à abertura e `model_id`. A consulta HTTP/WebSocket é feita pelo servidor CandleLab e preserva as 66 observações sintéticas do tutorial. A opção **Provedor oficial de previsões** apresenta os requisitos, com consulta desativada até existir um provedor integrado. Configure na API `CANDLELAB_MACHINE_LEARNING_MOCK_REST_URL` e `CANDLELAB_MACHINE_LEARNING_MOCK_WS_URL`. Veja o [guia de Machine Learning](../candlelab-docs/docs/machine_learning_mockoon.md), que distingue o resultado do motor da ilustração hipotética.

Em **Novo processamento → MOMENTUM_RANKING@2**, use **Fonte de Momentum + Ranking de moedas → Fonte de BTCUSDT → Carregar fonte** para consultar **Binance oficial · BTCUSDT + ETHUSDT**, **Demonstração — Mockoon Momentum Ranking 18**, importar JSON ou reutilizar fontes salvas. A consulta oficial usa as janelas `roc_period`/`volume_period` do formulário para ROC/liquidez; consulte novamente após alterá-las. O replay HTTP/WebSocket preserva o auxiliar original. As consultas integradas têm universo fixo BTC/ETH; outros universos podem ser importados. Configure na API `CANDLELAB_MOMENTUM_RANKING_MOCK_REST_URL` e `CANDLELAB_MOMENTUM_RANKING_MOCK_WS_URL`. Veja o [guia do exemplo 18](../candlelab-docs/docs/momentum_ranking_mockoon.md), com resultado reproduzível em @2 e distinção da ilustração hipotética.

No cadastro de **Combinações**, o componente `RANKING_CONFIRMATION@2` oferece o mesmo seletor e a biblioteca de fontes de Momentum + Ranking de moedas. Use os candles da sessão de origem ou selecione **Candles de referência do ranking** no cadastro independente. A fonte oficial permite configurar as janelas de ROC/liquidez; Mockoon e JSON usam o mesmo fluxo de importação. O snapshot e o nome da fonte são salvos no membro, inclusive em grupos internos. Em Novo processamento, a fonte deve cobrir exatamente os candles da sessão e os ajustes não alteram o cadastro original. Não há novas variáveis ou rotas; o [guia de fontes de ranking](../candlelab-docs/docs/momentum_ranking_mockoon.md#seleção-por-ranking-nas-combinações) detalha o fluxo.

Em **Nova configuração personalizada → SCALPING@1**, use **Fonte de Scalping** para consultar a Binance oficial, a demonstração REST/WebSocket, importar JSON ou reutilizar a biblioteca. Os candles da sessão de origem são usados como referência; sem sessão, selecione um dataset em USDT. O snapshot e o nome da fonte são preservados no cadastro e nas execuções. As rotas e variáveis de Scalping existentes são reutilizadas. Veja o [guia da configuração personalizada](../candlelab-docs/docs/scalping_mockoon.md#nova-configuração-personalizada).

Em **Nova configuração personalizada → ARBITRAGE@1**, use **Fonte de Arbitragem** e o modal padrão **Carregar Arbitragem**, com Binance + OKX oficiais, Mockoon Arbitragem 08, importação JSON e biblioteca. O replay preenche o período pelos metadados do provedor; as referências ficam dentro do modal e os snapshots são preservados ao salvar e editar. A fonte de Arbitragem compartilha o componente de configurações Spot com Scalping. Veja o [guia](../candlelab-docs/docs/arbitragem_mockoon.md#nova-configuração-personalizada).

Em **Nova configuração personalizada → MARKET_MAKING@1**, use **Fonte de Market Making** e o modal padrão **Carregar Market Making**, com Mockoon HTTP/WebSocket, importação JSON e biblioteca. O replay preenche símbolo, intervalo e período; os candles de referência são escolhidos no mesmo modal quando necessário. O snapshot e o nome da fonte são preservados na criação, edição e detalhes. A opção **Binance oficial · Spot (conta)** mantém os requisitos e a consulta desativada, como em Novo processamento: a integração autenticada ainda não foi implementada. Não há novas variáveis. Veja o [guia](../candlelab-docs/docs/market_making_mockoon.md#nova-configuração-personalizada).

Em **Nova configuração personalizada → PAIRS_TRADING@1**, use **Fonte de Pairs Trading** e o modal padrão **Carregar Pairs Trading**, com Binance oficial ETHUSDT, Mockoon HTTP/WebSocket, JSON e biblioteca. Sem sessão, os metadados do replay preenchem símbolo, intervalo e período ao escolher a demonstração; os candles de referência ficam no mesmo modal. O cadastro preserva o snapshot e o nome da fonte na criação e edição; os detalhes mostram nome e contagem. A consulta oficial usa candles reais encerrados e não garante o resultado sintético do tutorial. Não há novas variáveis. Veja o [guia](../candlelab-docs/docs/pairs_trading_mockoon.md#nova-configuração-personalizada).

Em **Nova configuração personalizada → MACHINE_LEARNING@1**, use **Fonte de Machine Learning** e o modal padrão **Carregar Machine Learning**, com Mockoon HTTP/WebSocket, JSON e biblioteca. O replay preenche símbolo, intervalo e período sem sessão; os candles de referência são escolhidos dentro do modal quando necessário. O snapshot e o nome da fonte são preservados na criação, edição e detalhes. **Provedor oficial de previsões** mantém os requisitos e a consulta desativada até existir integração; não foi adicionado um provedor oficial. Não há novas variáveis. Veja o [guia](../candlelab-docs/docs/machine_learning_mockoon.md#nova-configuração-personalizada).

Nos detalhes de Scalping, Arbitragem, Market Making, Pairs Trading e Machine Learning, **Parâmetros padrão** apresenta os parâmetros escalares. A antiga linha **Dados auxiliares JSON** é substituída por uma seção **Fonte de [estratégia]**, com opções da consulta, candles de referência, necessidade de selecionar uma fonte e disponibilidade dos provedores. Os campos exigidos das observações continuam em **Dados necessários**. A configuração personalizada preserva o snapshot da fonte.

## Contrato de sinais secundários @4 — 31/12/2026

Sem reação rápida, novos processamentos usam `SECONDARY_SIGNALS@4`. Os contratos `@1`, `@2` e `@3`
continuam reproduzíveis; não há migração nem reescrita dos resultados salvos.

- A pausa é o intervalo mínimo entre **compras executadas**, contado no tempo do
  intervalo secundário. O limite exato é permitido: 12 candles de 5m equivalem a
  60 minutos entre compras. Cancelamentos, gatilhos não alcançados e rejeições
  não iniciam nem reiniciam a pausa.
- Adições de posição são permitidas somente quando a estratégia declara essa
  capacidade (Greedy e DCA), respeitando caixa, orçamento e limites de risco.
  Sinais repetidos ainda não duplicam uma intenção já pendente.
- A identidade do pivô é congelada na ordem aceita. Com posição aberta, o pivô
  de saída fica elegível até o preenchimento, inclusive após expiração de uma
  ordem sem gatilho na abertura. Enquanto em caixa, permanece a regra nativa de
  invalidação do pivô de venda por toque. Saídas de risco atualizam a posição
  sem consumir o pivô de uma ordem de estratégia diferente.
- Sinais e saídas de risco continuam aguardando a próxima abertura principal.
  Stops exigem que essa abertura satisfaça o gatilho; não se usa o extremo futuro
  do candle principal. A liquidação final usa a última abertura principal.
- O alinhamento converte somente o aquecimento explícito. Períodos de médias,
  ATR e outros indicadores continuam contando candles da fonte escolhida.
- A cobertura e o OHLC agregado continuam obrigatórios. O volume base agregado
  também é validado, com tolerância absoluta de `0.00000001` por candle principal.

O resumo mantém `max_drawdown_pct` nos fechamentos secundários e inclui, para
`@4`, `max_drawdown_primary_pct` nos fechamentos principais. A série `equity`
continua adequada ao gráfico principal. A série completa é preservada em
`GET /api/v1/runs/{id}/series?kind=equity_secondary`, com a paginação usual.
O resumo financeiro permite baixar essa curva em CSV, sem arredondar os valores.
O histórico e o PDF descrevem a liquidação conforme a resolução efetiva do evento.

As novas regras podem mudar trades, exposição e lucro. Repetir comparações
relevantes em novas execuções, preservando os snapshots antigos; maior lucro em
uma grade histórica não comprova estabilidade nem rentabilidade futura.

## Reação rápida opcional nos candles secundários

Em **Novo processamento → Intervalos dos sinais e das execuções**, a opção
**Executar na próxima abertura secundária (reação rápida)** começa desmarcada.
Ela fica disponível após habilitar os sinais secundários e selecionar uma fonte.

- Desmarcada: `SECONDARY_SIGNALS@4`, execução na próxima abertura principal.
- Marcada: `SECONDARY_SIGNALS@5` + `SECONDARY_NEXT_OPEN@1`, execução na próxima
  abertura secundária, inclusive saídas de risco agendadas após o fechamento.
- O contexto usa somente candles principais fechados e o aquecimento alinhado
  continua baseado no intervalo principal. Os períodos dos indicadores continuam
  no secundário.
- Quando solicitada, a liquidação final do modo rápido usa a última abertura
  secundária e bloqueia novas entradas nessa janela. Isso também vale para o
  perfil comum e recortes trimestrais.
- Stop/limit precisa satisfazer a condição nessa abertura; não há preenchimento
  intrabar nem criação de uma abertura futura inexistente.

Na API, envie `secondary_signals.execute_on_secondary: true`. Ausência ou `false`
mantém o contrato padrão e o campo falso é omitido do snapshot, preservando a
representação anterior. O relógio e o contrato entram na configuração imutável
por processamento e distinguem pedidos idempotentes. Resultados @1–@4 não são
convertidos para o modo rápido. Detalhes, PDF e curva detalhada preservam o relógio
selecionado. O modo rápido pode melhorar ou piorar retorno, drawdown e custos.
