import { SpotCollectionControls } from "./SpotCollectionControls";
import {
  validateStrategyCoverage,
  type ObservationStrategy,
} from "../strategyObservations";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AuxiliaryObservationSourceDialog } from "./AuxiliaryObservationSourceDialog";
import type { Dataset } from "../types";
import type { ExternalObservationSource } from "../externalObservationSources";
import {
  acquireExternalSource,
  listExternalSources,
  loadExternalSource,
  saveExternalSource,
} from "../externalSourceApi";
import { Icon } from "./Icon";

export function StrategyObservationSources({
  dataset,
  indicatorId = "SCALPING@1",
  compact = false,
  referenceControl,
  observationContext,
  onProviderModeChange,
  rankingRocPeriod = 5,
  rankingLiquidityPeriod = 20,
  value,
  filename,
  onChange,
  onBusyChange,
}: {
  dataset?: Dataset;
  indicatorId?: ObservationStrategy;
  compact?: boolean;
  referenceControl?: ReactNode;
  observationContext?: Pick<
    Dataset,
    "symbol" | "interval" | "first_open_time_ms" | "last_open_time_ms"
  >;
  onProviderModeChange?: (mode: "official" | "mock") => void;
  rankingRocPeriod?: number;
  rankingLiquidityPeriod?: number;
  value: string;
  filename?: string;
  onChange: (raw: string, name: string) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const ranking = indicatorId === "MOMENTUM_RANKING@2";
  const ml = indicatorId === "MACHINE_LEARNING@1";
  const pairs = indicatorId === "PAIRS_TRADING@1";
  const marketMaking = indicatorId === "MARKET_MAKING@1";
  const arbitrage = indicatorId === "ARBITRAGE@1";
  const validateCoverage = (raw: string, dataset: Dataset) =>
    validateStrategyCoverage(raw, dataset, indicatorId);
  const [providerMode, setProviderMode] = useState<"official" | "mock">(
    marketMaking || ml ? "mock" : "official",
  );
  const [hasCoverage, setHasCoverage] = useState(false);
  const [sources, setSources] = useState<ExternalObservationSource[]>([]);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const controller = useRef<AbortController>();
  const revision = useRef(0);
  const busyCallback = useRef(onBusyChange);
  busyCallback.current = onBusyChange;
  useEffect(
    () => () => {
      revision.current++;
      controller.current?.abort();
      busyCallback.current(false);
    },
    [],
  );
  async function perform(
    work: (signal: AbortSignal, current: () => boolean) => Promise<void>,
  ) {
    controller.current?.abort();
    const request = new AbortController();
    controller.current = request;
    const version = ++revision.current;
    const current = () =>
      version === revision.current && !request.signal.aborted;
    setBusy(true);
    busyCallback.current(true);
    setError("");
    try {
      await work(request.signal, current);
    } catch (e) {
      if (current())
        setError(e instanceof Error ? e.message : "Falha ao carregar a fonte.");
    } finally {
      if (current()) {
        setBusy(false);
        busyCallback.current(false);
      }
    }
  }
  function refresh() {
    void perform(async (signal, current) => {
      const items = await listExternalSources(signal);
      if (current()) setSources(items);
    });
  }
  useEffect(() => {
    setHasCoverage(false);
    refresh();
  }, [dataset?.id]);
  function useSource(source: ExternalObservationSource) {
    if (
      !dataset ||
      source.indicatorId !== indicatorId ||
      source.symbol !== dataset.symbol ||
      source.currency !== dataset.quote_asset
    )
      throw new Error("Fonte incompatível com o ativo da sessão.");
    validateCoverage(source.snapshot ?? "[]", dataset);
    setSources((items) => [
      ...items.filter((item) => item.id !== source.id),
      source,
    ]);
    onChange(source.snapshot!, source.name);
    setOpen(false);
  }
  const selected = sources.find(
    (s) =>
      s.indicatorId === indicatorId &&
      s.symbol === dataset?.symbol &&
      s.currency === dataset?.quote_asset &&
      s.snapshot === value,
  );
  let count = 0;
  try {
    if (dataset) count = validateCoverage(value, dataset);
  } catch {
    /* An empty/default snapshot is pending. */
  }
  return (
    <section className="breadth-sources">
      <h3>
        {ranking
          ? "Fonte de Momentum + Ranking de moedas"
          : ml
            ? "Fonte de Machine Learning"
            : pairs
              ? "Fonte de Pairs Trading"
              : marketMaking
                ? "Fonte de Market Making"
                : arbitrage
                  ? "Fonte de Arbitragem"
                  : "Fonte de Scalping"}
      </h3>
      <p>
        {ranking
          ? compact
            ? "Escolha uma fonte oficial, consulte a demonstração ou importe seu universo de moedas."
            : "Carregue ROC e liquidez por ativo do universo, disponíveis antes de cada abertura. A consulta usa BTCUSDT e ETHUSDT; importe JSON para outros universos."
          : ml
            ? "Carregue previsões por abertura, com probabilidade, identificação do modelo e data limite do treinamento anterior à observação. O modelo, treino e calibração são externos."
            : pairs
              ? "Carregue a abertura e o fechamento de ETHUSDT para cada candle da sessão BTCUSDT. A abertura de ETH é usada na execução; o fechamento fica disponível ao encerrar o candle."
              : marketMaking
                ? "Carregue bid, ask, capacidade e confirmações de preenchimento passivo para cada abertura do dataset. As flags confirmam as ordens cotadas no fechamento anterior; cotações públicas não comprovam preenchimentos."
                : arbitrage
                  ? "Carregue bid e ask dos mercados A e B e a menor capacidade executável das duas pernas para cada abertura do dataset."
                  : "Carregue bid, ask, fluxo e capacidade executável para cada abertura do dataset."}{" "}
        {!compact && (
          <>
            As fontes são salvas na biblioteca e o snapshot selecionado
            acompanha o processamento.
          </>
        )}
      </p>
      <button type="button" disabled={busy} onClick={refresh}>
        Atualizar fontes
      </button>
      <div className="breadth-source-card">
        <label>
          {dataset
            ? `Fonte de ${dataset?.symbol ?? "Scalping"}`
            : "Fonte de Scalping"}
          <select
            aria-label={
              arbitrage || marketMaking || pairs || ml || ranking
                ? `Fonte de ${dataset?.symbol ?? "Scalping"}`
                : "Fonte de Scalping"
            }
            disabled={busy || !dataset}
            value={selected?.id ?? ""}
            onChange={(e) => {
              const source = sources.find((s) => s.id === e.target.value);
              if (source)
                void perform(async (signal, current) => {
                  const full =
                    source.snapshot === undefined
                      ? await loadExternalSource(source.id, signal)
                      : source;
                  if (current()) useSource(full);
                });
            }}
          >
            <option value="">
              {count || (!dataset && filename)
                ? (filename ?? "Observações fornecidas")
                : "Selecione uma fonte de observações"}
            </option>
            {sources
              .filter(
                (s) =>
                  s.indicatorId === indicatorId &&
                  s.symbol === dataset?.symbol &&
                  s.currency === dataset?.quote_asset,
              )
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} · {s.count} observações
                </option>
              ))}
          </select>
        </label>
        <small className="muted">
          {count
            ? `${count} observações selecionadas · ${filename ?? "snapshot"}`
            : !dataset && filename
              ? `Fonte salva: ${filename}`
              : "Fonte pendente"}
        </small>
        {filename?.includes("Demonstração") && (
          <p role="status">Demonstração ativa — dados sintéticos.</p>
        )}
        {selected?.source.startsWith("BINANCE_SPOT@1") && (
          <p role="status">
            Fonte oficial ativa — dados reais da Binance Spot.
          </p>
        )}
        {selected?.source.startsWith("BINANCE_MOMENTUM_RANKING@2") && (
          <p role="status">
            Fonte oficial ativa — ranking calculado com candles reais BTCUSDT e
            ETHUSDT da Binance.
          </p>
        )}
        {selected?.source.startsWith("BINANCE_PAIRS_TRADING@1") && (
          <p role="status">
            Fonte oficial ativa — candles reais de ETHUSDT da Binance.
          </p>
        )}
        {selected?.source.startsWith("BINANCE_OKX_SPOT@1") && (
          <p role="status">
            Fontes oficiais ativas — Binance Spot (A) e OKX Spot (B), dados
            reais.
          </p>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setError("");
            setOpen(true);
          }}
        >
          <Icon name="upload" /> Carregar fonte
        </button>
      </div>
      {error && !open && <p role="alert">{error}</p>}
      {open && (
        <AuxiliaryObservationSourceDialog
          sourceName={
            ranking
              ? "Momentum + Ranking de moedas"
              : ml
                ? "Machine Learning"
                : pairs
                  ? "Pairs Trading"
                  : marketMaking
                    ? "Market Making"
                    : arbitrage
                      ? "Arbitragem"
                      : "Scalping"
          }
          marketLabel="Spot"
          requiredFields={
            ranking
              ? ["open_time_ms", "universe (roc e liquidity por ativo)"]
              : ml
                ? [
                    "open_time_ms",
                    "probability",
                    "trained_until_ms",
                    "model_id",
                  ]
                : pairs
                  ? ["open_time_ms", "eth_price", "eth_close"]
                  : [
                      "open_time_ms",
                      "bid",
                      "ask",
                      ...(arbitrage
                        ? ["bid_b", "ask_b"]
                        : marketMaking
                          ? ["maker_buy_filled", "maker_sell_filled"]
                          : ["flow"]),
                      "capacity_base",
                    ]
          }
          providerOptions={
            ranking
              ? [
                  {
                    id: "official",
                    name: "Binance oficial · BTCUSDT + ETHUSDT",
                  },
                  {
                    id: "mock",
                    name: "Demonstração — Mockoon Momentum Ranking 18",
                  },
                ]
              : ml
                ? [
                    { id: "official", name: "Provedor oficial de previsões" },
                    {
                      id: "mock",
                      name: "Demonstração — Mockoon Machine Learning 12",
                    },
                  ]
                : pairs
                  ? [
                      { id: "official", name: "Binance oficial · ETHUSDT" },
                      {
                        id: "mock",
                        name: "Demonstração — Mockoon Pairs Trading 11",
                      },
                    ]
                  : marketMaking
                    ? [
                        {
                          id: "official",
                          name: "Binance oficial · Spot (conta)",
                        },
                        {
                          id: "mock",
                          name: "Demonstração — Mockoon Market Making 10",
                        },
                      ]
                    : [
                        {
                          id: "official",
                          name: arbitrage
                            ? "Binance + OKX oficiais · Spot"
                            : "Binance oficial · Spot",
                        },
                        {
                          id: "mock",
                          name: arbitrage
                            ? "Demonstração — Mockoon Arbitragem 08"
                            : "Demonstração — APIs Binance Spot",
                        },
                      ]
          }
          providerValue={providerMode}
          onProviderChange={(value) => {
            if (value === providerMode) return;
            setHasCoverage(false);
            setError("");
            setProviderMode(value as "official" | "mock");
            onProviderModeChange?.(value as "official" | "mock");
          }}
          providerDisabled={
            !dataset ||
            (ranking
              ? providerMode === "official" &&
                (!Number.isInteger(rankingRocPeriod) ||
                  rankingRocPeriod < 1 ||
                  rankingRocPeriod > 10000 ||
                  !Number.isInteger(rankingLiquidityPeriod) ||
                  rankingLiquidityPeriod < 1 ||
                  rankingLiquidityPeriod > 10000)
              : ml
                ? providerMode === "official"
                : pairs
                  ? false
                  : marketMaking
                    ? providerMode === "official"
                    : !hasCoverage)
          }
          providerContent={
            ranking ? (
              <p className="muted">
                {providerMode === "official"
                  ? `Universo fixo BTCUSDT/ETHUSDT. ROC de ${rankingRocPeriod} candles; liquidez pela soma do volume em USDT dos ${rankingLiquidityPeriod} candles anteriores. Usa histórico encerrado antes de cada abertura, com aquecimento completo. As janelas acompanham roc_period e volume_period do formulário.`
                  : "Replay sintético do exemplo 18: 66 observações do universo BTC/ETH, preservadas por HTTP/WebSocket. O auxiliar permanece fixo ao alterar parâmetros; use os padrões para reproduzir o exemplo."}
              </p>
            ) : ml ? (
              <p
                className="muted"
                role={providerMode === "official" ? "status" : undefined}
              >
                {providerMode === "official"
                  ? "Fonte oficial não configurada. Requer um provedor de previsões com probability, trained_until_ms e model_id, disponível antes de cada abertura. Candles da Binance não substituem previsões de um modelo validado."
                  : "Replay sintético do exemplo 12, com 66 previsões por HTTP e WebSocket. O identificador informa modelo não treinado; a validação temporal não comprova treino ou calibração reais."}
              </p>
            ) : pairs ? (
              <p className="muted">
                Use uma sessão BTCUSDT. A fonte consulta candles de ETHUSDT no
                mesmo intervalo e exige cobertura completa e candles encerrados.
                O replay reproduz os dados do exemplo 11; o resultado inclui as
                duas pernas e o empréstimo de ETH.
              </p>
            ) : marketMaking ? (
              <p
                className="muted"
                role={providerMode === "official" ? "status" : undefined}
              >
                {providerMode === "official"
                  ? "Consulta oficial indisponível nesta etapa. Requer acesso autenticado à conta Binance em modo somente leitura, quotes previamente coletados e confirmações maker correlacionadas às ordens e aos timestamps da sessão."
                  : "A consulta usa HTTP e WebSocket do Mockoon para validar as duas execuções e reconstruir as 66 observações do tutorial. Cenário: 1000 USDT, taxa 0.001, passo 0.000001 e stop 3%."}
              </p>
            ) : dataset ? (
              <SpotCollectionControls
                key={providerMode}
                dataset={dataset}
                strategy={arbitrage ? "arbitrage" : "scalping"}
                mode={providerMode}
                onCoverageChange={setHasCoverage}
              />
            ) : null
          }
          provider={{
            label: "Consultar fonte",
            name: ranking
              ? providerMode === "official"
                ? "Binance oficial · BTCUSDT + ETHUSDT"
                : "Demonstração — Mockoon Momentum Ranking 18"
              : ml
                ? providerMode === "official"
                  ? "Provedor oficial de previsões"
                  : "Demonstração — Mockoon Machine Learning 12"
                : pairs
                  ? providerMode === "official"
                    ? "Binance oficial · ETHUSDT"
                    : "Demonstração — Mockoon Pairs Trading 11"
                  : marketMaking
                    ? providerMode === "official"
                      ? "Binance oficial · Spot (conta)"
                      : "Demonstração — Mockoon Market Making 10"
                    : providerMode === "official"
                      ? arbitrage
                        ? "Binance + OKX oficiais · Spot"
                        : "Binance oficial · Spot"
                      : arbitrage
                        ? "Demonstração — Mockoon Arbitragem 08"
                        : "Demonstração — APIs Binance Spot",
            description: ranking
              ? providerMode === "official"
                ? "Consulta histórica pela API pública da Binance, sem chave. O CandleLab calcula o universo a partir dos candles reais dos dois pares, com paginação e cobertura completa."
                : "Consulte o universo sintético do exemplo 18 e confira as mesmas observações em eventos WebSocket antes de salvar na biblioteca."
              : ml
                ? providerMode === "official"
                  ? "A opção oficial apresenta os requisitos de integração de um serviço externo de previsões. A consulta fica desativada até existir um provedor integrado."
                  : "Consulte as probabilidades sintéticas do exemplo 12. As observações HTTP e WebSocket devem coincidir antes de salvar a fonte na biblioteca."
                : pairs
                  ? providerMode === "official"
                    ? "Consulte candles reais de ETHUSDT na API pública da Binance, sem chave de API. A fonte auxiliar é alinhada às aberturas e aos fechamentos dos candles BTCUSDT da sessão."
                    : "Consulte o replay ETHUSDT do exemplo 11 via HTTP e WebSocket do Mockoon. Os dados são sintéticos e os timestamps originais são preservados."
                  : marketMaking
                    ? providerMode === "official"
                      ? "Cotações oficiais e execuções passivas da conta Binance. Esta opção apresenta os requisitos; a conexão autenticada ainda não está habilitada."
                      : "Consulte os quotes, o histórico de negociações maker e os eventos de execução sintéticos do exemplo 10. A fonte é validada e salva na biblioteca; carregar a fonte não inicia o processamento."
                    : providerMode === "official"
                      ? arbitrage
                        ? "Fontes oficiais: Binance Spot no mercado A e OKX Spot no mercado B. Livros reais de BTC/USDT via HTTP e WebSocket, sem chave de API. Não são criadas diferenças artificiais entre mercados."
                        : "Fonte oficial da Binance Spot: dados reais do livro de ofertas e dos negócios, sem chave de API. Inicie a coleta ou carregue observações oficiais já coletadas."
                      : arbitrage
                        ? "Colete os mercados A e B sintéticos do Mockoon via HTTP e WebSocket. O replay Arbitragem 08 preserva as 66 observações originais do tutorial."
                        : "Colete dados sintéticos das APIs REST e WebSocket da mesma fonte de demonstração. O servidor de replay Scalping 07 reproduz o tutorial histórico.",
            note: ranking
              ? "O ranking é limitado ao universo informado. A fonte oficial pode produzir resultados diferentes dos dados sintéticos do tutorial."
              : ml
                ? "Exige cobertura completa, probabilidade entre 0 e 1 e trained_until_ms anterior a open_time_ms. Os limiares de compra e venda usam comparações estritas."
                : pairs
                  ? "A fonte deve cobrir todas as aberturas da sessão. Candles de ETH ainda abertos são rejeitados. O retorno ilustrado de BTC isolado não é o retorno da carteira BTC/ETH."
                  : "O carregamento exige cobertura de todas as aberturas do dataset. Períodos históricos sem coleta permanecem indisponíveis.",
            actionLabel: ranking
              ? "Consultar e carregar fonte"
              : ml
                ? providerMode === "official"
                  ? "Fonte oficial não configurada"
                  : "Consultar e carregar fonte"
                : pairs
                  ? "Consultar e carregar fonte"
                  : marketMaking
                    ? providerMode === "official"
                      ? "Consulta oficial indisponível"
                      : "Consultar e carregar fonte"
                    : "Carregar observações coletadas",
          }}
          dataset={dataset}
          referenceControl={referenceControl}
          observationContext={observationContext}
          busy={busy}
          error={error}
          onClose={() => setOpen(false)}
          onLoadProvider={() => {
            if (!dataset) return;
            if ((marketMaking || ml) && providerMode === "official") return;
            void perform(async (signal, current) => {
              const source = await acquireExternalSource(
                ranking
                  ? providerMode === "official"
                    ? "momentum-ranking/binance"
                    : "momentum-ranking/mockoon"
                  : ml
                    ? "machine-learning/mockoon"
                    : pairs
                      ? providerMode === "official"
                        ? "pairs-trading/binance"
                        : "pairs-trading/mockoon"
                      : marketMaking
                        ? "market-making/mockoon"
                        : arbitrage
                          ? "arbitrage/spot"
                          : "scalping/spot",
                ranking
                  ? providerMode === "official"
                    ? {
                        dataset_id: dataset.id,
                        roc_period: rankingRocPeriod,
                        liquidity_period: rankingLiquidityPeriod,
                      }
                    : { dataset_id: dataset.id }
                  : marketMaking || pairs || ml
                    ? { dataset_id: dataset.id }
                    : { dataset_id: dataset.id, mode: providerMode },
                signal,
              );
              if (current()) useSource(source);
            });
          }}
          onFile={(file, origin) => {
            if (!dataset) return;
            void perform(async (signal, current) => {
              if (file.size > 8 * 1024 * 1024)
                throw new Error("Arquivo auxiliar excede 8 MiB.");
              const raw = await file.text();
              if (!current()) return;
              const count = validateCoverage(raw, dataset);
              const source = await saveExternalSource(
                {
                  id: "",
                  indicatorId,
                  symbol: dataset.symbol,
                  currency: dataset.quote_asset,
                  name: file.name.slice(0, 200),
                  source: origin,
                  snapshot: raw,
                  count,
                },
                signal,
              );
              if (current()) useSource(source);
            });
          }}
        />
      )}
    </section>
  );
}
