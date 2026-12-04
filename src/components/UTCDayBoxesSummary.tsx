import { format } from "../utils";
import { UTC_DAY_MS, type UTCDayBox } from "../utcDayBoxes";
export function UTCDayBoxesSummary({
  boxes,
  period = "day",
  heikinAshi = false,
}: {
  boxes: UTCDayBox[];
  period?: string;
  heikinAshi?: boolean;
}) {
  const last = boxes.at(-1),
    partial = boxes.filter((box) => !box.complete).length;
  return (
    <div className="daily-boxes-summary">
      <output
        aria-label="Resumo das caixas diárias UTC"
        data-total={boxes.length}
        data-partial={partial}
        data-last-day={last?.day}
        data-last-open={last?.open}
        data-last-high={last?.high}
        data-last-low={last?.low}
        data-last-close={last?.close}
        data-last-complete={last?.complete}
      >
        {last
          ? `${boxes.length} ${period === "day" ? "dias" : "períodos"} UTC no dataset · ${partial} parciais. Último período: ${new Date(last.day * UTC_DAY_MS).toISOString().slice(0, 10)} · ${last.complete ? "completo" : "parcial"} · O ${format(last.open)} · H ${format(last.high)} · L ${format(last.low)} · C ${format(last.close)}`
          : "Sem períodos válidos para desenhar."}
      </output>
      {heikinAshi && (
        <p>
          OHLC transformado em Heikin Ashi somente nesta sobreposição; a série
          de preço e as execuções usam os candles originais.
        </p>
      )}
      <p className="muted">
        Contornos tracejados indicam períodos parciais nos dados carregados.
        Desenho retrospectivo: os extremos de um período completo só eram
        conhecidos no seu encerramento.
      </p>
    </div>
  );
}
