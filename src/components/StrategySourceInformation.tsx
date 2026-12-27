import { useId } from "react";

type SourceInformation = {
  name: string;
  official: string;
  demonstration: string;
  reference: string;
  availability: string;
};

const sources: Partial<Record<string, SourceInformation>> = {
  "SCALPING@1": {
    name: "Scalping",
    official: "Binance oficial · Spot",
    demonstration: "Demonstração — APIs Binance Spot",
    reference:
      "Candles em USDT que definem o ativo, o intervalo e o período das observações.",
    availability:
      "A fonte oficial exige coleta prévia de quotes e fluxo para cobrir o período. A demonstração pode reproduzir o exemplo 07 com o replay configurado.",
  },
  "ARBITRAGE@1": {
    name: "Arbitragem",
    official: "Binance + OKX oficiais · Spot",
    demonstration: "Demonstração — Mockoon Arbitragem 08",
    reference:
      "Candles em USDT que definem o ativo, o intervalo e o período dos mercados A e B.",
    availability:
      "A fonte oficial usa Binance no mercado A e OKX no mercado B, com quotes previamente coletados. A demonstração reproduz o exemplo 08 com mercados sintéticos.",
  },
  "MARKET_MAKING@1": {
    name: "Market Making",
    official: "Binance oficial · Spot (conta)",
    demonstration: "Demonstração — Mockoon Market Making 10",
    reference:
      "Candles em USDT que definem o ativo, o intervalo e o período dos quotes e das confirmações de preenchimento.",
    availability:
      "A consulta oficial está desativada até existir integração autenticada à conta. Cotações públicas não comprovam preenchimentos maker. A demonstração consulta quotes e execuções sintéticas por HTTP/WebSocket.",
  },
  "PAIRS_TRADING@1": {
    name: "Pairs Trading",
    official: "Binance oficial · ETHUSDT",
    demonstration: "Demonstração — Mockoon Pairs Trading 11",
    reference:
      "Candles BTCUSDT que definem o intervalo e o período das aberturas e dos fechamentos de ETHUSDT.",
    availability:
      "A fonte oficial consulta candles reais de ETHUSDT já encerrados. A demonstração consulta o replay sintético do exemplo 11 por HTTP/WebSocket.",
  },
  "MACHINE_LEARNING@1": {
    name: "Machine Learning",
    official: "Provedor oficial de previsões",
    demonstration: "Demonstração — Mockoon Machine Learning 12",
    reference:
      "Candles que definem o ativo, o intervalo e o período das previsões. O replay do exemplo 12 usa BTCUSDT/1h.",
    availability:
      "A consulta oficial está desativada até existir um provedor de previsões integrado. A demonstração consulta probabilidades sintéticas por HTTP/WebSocket; o modelo é declarado não treinado.",
  },
};

export function sourceInformation(strategyId: string) {
  return sources[strategyId];
}

export function StrategySourceInformation({
  strategyId,
}: {
  strategyId: string;
}) {
  const titleId = useId();
  const source = sourceInformation(strategyId);
  if (!source) return null;
  return (
    <section className="panel" aria-labelledby={titleId}>
      <h2 id={titleId}>Fonte de {source.name}</h2>
      <p>
        Em Criar configuração personalizada ou Novo processamento, use Carregar
        fonte para consultar o provedor, enviar JSON ou selecionar observações
        da biblioteca.
      </p>
      <dl className="strategy-parameter-values">
        <div>
          <dt>Fonte da consulta</dt>
          <dd>
            <p>{source.official}</p>
            <p>{source.demonstration}</p>
          </dd>
        </div>
        <div>
          <dt>Candles de referência</dt>
          <dd>{source.reference}</dd>
        </div>
        <div>
          <dt>Fonte selecionada</dt>
          <dd>
            Sem fonte padrão. Selecione observações com cobertura de todas as
            aberturas dos candles de referência.
          </dd>
        </div>
      </dl>
      <p className="muted">{source.availability}</p>
      <p className="muted">
        O nome e o snapshot da fonte são preservados na configuração e no
        processamento. Carregar uma fonte não inicia a execução.
      </p>
    </section>
  );
}
