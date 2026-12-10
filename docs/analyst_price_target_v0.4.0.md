# ANALYST_PRICE_TARGET@1 — fontes e demonstração

O indicador usa observações publicadas de consenso de analistas. Cada observação informa ativo, moeda, preços mínimo/médio/máximo, quantidade de analistas, fornecedor, URL da fonte, publicação e horizonte. Os resultados só ficam disponíveis após a publicação, até o fim do horizonte. Uma lista vazia registra indisponibilidade; os preços não são estimados dos candles.

## Nomes na aplicação

A interface usa o nome genérico **Demonstração**, com o botão **Carregar dados de demonstração**. Após a seleção, mostra **Demonstração ativa** e informa que os dados são simulados para teste e não representam consenso real de mercado. O botão **Usar dados de demonstração** oferece o exemplo local sem consultar o serviço externo.

**Mockoon** é a ferramenta usada para servir o exemplo externo e aparece somente nas instruções técnicas. Rotas, variáveis de ambiente e marcadores `MOCK_PRICE_TARGET@1`/`MOCK_PRICE_TARGET` permanecem para compatibilidade; fontes e processamentos já salvos preservam seus metadados originais. Na biblioteca, os nomes antigos são apresentados com o rótulo Demonstração.

## Configuração técnica do exemplo no Mockoon

Arquivo: [mockoon/analyst-price-target.json](mockoon/analyst-price-target.json).

Este ambiente foi preparado para Mockoon 9.11.0. Todos os preços, analistas e consensos são **fictícios**. O exemplo não consulta um provedor financeiro e não representa uma projeção para o ativo escolhido.

1. No Mockoon Desktop, abra o arquivo JSON como um ambiente local (**Open local environment**, no menu de arquivos).
2. Inicie o ambiente **CandleLab — ANALYST_PRICE_TARGET@1 (MOCK)**.
3. O endereço padrão é `http://127.0.0.1:3001`. O ambiente oferece `GET /health` e `GET /v1/analyst-consensus`.

Com o Mockoon CLI instalado, execute na raiz de `candlelab-web`:

```sh
mockoon-cli start --data docs/mockoon/analyst-price-target.json --disable-log-to-file --disable-admin-api
```

Para instalar somente em uma pasta temporária, usando Yarn:

```sh
mkdir -p /tmp/candlelab-mockoon
yarn --cwd /tmp/candlelab-mockoon add @mockoon/cli@9.11.0 --ignore-scripts
/tmp/candlelab-mockoon/node_modules/.bin/mockoon-cli start --data docs/mockoon/analyst-price-target.json --disable-log-to-file --disable-admin-api
```

## Contrato do exemplo

```sh
curl --get 'http://127.0.0.1:3001/v1/analyst-consensus' \
  --data-urlencode 'symbol=BTCUSDT' \
  --data-urlencode 'currency=USDT' \
  --data-urlencode 'published_at_ms=1781049600000' \
  --data-urlencode 'horizon_end_ms=1812585600000'
```

Resposta:

```json
[
  {
    "published_at_ms": 1781049600000,
    "horizon_end_ms": 1812585600000,
    "symbol": "BTCUSDT",
    "currency": "USDT",
    "low": "60000",
    "mean": "70000",
    "high": "80000",
    "analyst_count": 3,
    "provider": "MOCK — três analistas fictícios (Mockoon)",
    "source_url": "https://example.invalid/candlelab/price-target-mock"
  }
]
```

O parâmetro `symbol` apenas identifica o exemplo; os preços permanecem os mesmos para qualquer ativo. As datas são timestamps UTC em milissegundos. Para testar sua sessão manualmente, ajuste a publicação e o horizonte para que incluam o período desejado. Os helpers `queryParam` montam a resposta com os parâmetros recebidos; não há consulta real de mercado.

| Query `scenario` | Resposta                                 | Uso                                        |
| ---------------- | ---------------------------------------- | ------------------------------------------ |
| Ausente          | HTTP 200, uma observação fictícia válida | Fluxo normal                               |
| `empty`          | HTTP 200, lista `[]`                     | Consenso indisponível                      |
| `invalid`        | HTTP 200, `low > mean`                   | Rejeição da observação pelo carregador/API |
| `error`          | HTTP 503                                 | Preservação da seleção anterior após falha |

Exemplo de falha: `http://127.0.0.1:3001/v1/analyst-consensus?scenario=error`.

## Usar pelo formulário de processamento

Com a API atualizada, configure **no processo da API**:

```sh
export CANDLELAB_ANALYST_MOCK_URL=http://127.0.0.1:3001/v1/analyst-consensus
```

Reinicie a API para carregar a configuração. A URL é configuração do servidor; não há chaves ou URLs de provedor no navegador. O exemplo acima pressupõe que a API e o Mockoon executem no mesmo host. Dentro de um contêiner, `127.0.0.1` aponta para o próprio contêiner: configure um endereço acessível ao processo da API.

Em **Novo processamento → Análise de indicadores → ANALYST_PRICE_TARGET@1**:

1. Clique em **Carregar fonte**.
2. Escolha **Demonstração** e clique em **Carregar dados de demonstração**.
3. A API consulta o Mockoon com o ativo, a moeda e datas compatíveis com a sessão, valida e cadastra a fonte. A fonte é selecionada sem iniciar o processamento.
4. Confira a indicação **Demonstração ativa** antes de processar.

O endpoint da integração é `POST /api/v1/external-sources/analyst-mock`, com `dataset_id` e `currency`. Toda fonte obtida por ele recebe origem `MOCK_PRICE_TARGET@1`, mesmo se a resposta do Mockoon omitir o marcador. A biblioteca persiste no MongoDB e permite reutilização entre sessões; cada processamento salva seu próprio snapshot dos parâmetros.

O botão **Usar dados de demonstração** continua disponível como exemplo local independente do Mockoon. Ele preenche os parâmetros da análise e não cadastra uma fonte na biblioteca.

Também é possível salvar a resposta do Mockoon em um arquivo e usar **Enviar JSON**, declarando a origem como `MOCK_PRICE_TARGET@1 — Mockoon, sem consenso real`.

## Validação e precisão

Os campos de preço são strings decimais com até 12 casas, limite de `10^12`, preços positivos e `low <= mean <= high`. O frontend compara inteiros escalados com `BigInt`; a API valida com `Decimal`. São verificados ativo, moeda, ordem temporal, horizonte, quantidade de analistas, fornecedor e URL HTTPS. O importador aceita até 8 MiB e 100000 observações, respeitando também o limite do catálogo.

Se o Mockoon estiver parado, a API estiver sem configuração, ou a resposta for inválida, o modal mostra o erro e mantém a fonte anteriormente selecionada.

Referências: [ambientes locais do Mockoon](https://mockoon.com/docs/latest/mockoon-data-files/data-files-location/), [query parameters](https://mockoon.com/docs/latest/requests/query-parameters/) e [request helpers](https://mockoon.com/docs/latest/templating/mockoon-request-helpers/).

## Verificação do exemplo

Com o ambiente Mockoon iniciado, execute:

```sh
node scripts/validate-mockoon-example.cjs
```

Se usar outra porta, configure `MOCKOON_BASE_URL`, por exemplo `http://127.0.0.1:13001`. O script faz apenas consultas aos quatro cenários do exemplo.

A validação integrada foi executada com Mockoon 9.11.0, API, worker e MongoDB reais, em banco exclusivo de teste: aquisição de consenso fictício, persistência e reutilização após recarga, importação de OI, processamento, séries e PDF. Os layouts de 1440 e 390 pixels foram verificados sem erros de JavaScript ou transbordamento horizontal. Consulte os [resultados](evidencias_fontes_externas_v0.4.0/results.json), o [modal no celular](evidencias_fontes_externas_v0.4.0/mockoon-390.png) e o [formulário no desktop](evidencias_fontes_externas_v0.4.0/sources-1440.png). Uma consulta pública separada à Binance Futures também retornou 12 observações reais de OI; os cenários de erro e paginação são cobertos com respostas controladas nos testes da API.
