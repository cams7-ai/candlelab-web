import { isAnalysis } from "../analysis";
import type { Run } from "../types";
import { Icon } from "./Icon";

export function ChartCredit({ run }: { run?: Run }) {
  if (isAnalysis(run)) return null;
  return (
    <div className="chart-credit">
      <details
        className="chart-legend"
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.currentTarget.open = false;
            event.currentTarget.querySelector("summary")?.focus();
          }
        }}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget))
            event.currentTarget.open = false;
        }}
      >
        <summary aria-label="Legenda do gráfico" title="Legenda do gráfico">
          <Icon name="details" standalone />
        </summary>
        <div className="chart-legend-content">
          <ul>
            <li>↑ Compra · ↓ Venda</li>
            <li>Seta simples: sinal</li>
            {run?.policy?.secondary_dataset_id && (
              <li>
                Sinais no secundário permanecem individuais quando há espaço
                seguro fora dos candles. Só são agrupados por direção e
                quantidade quando essa separação não cabe nas margens.
              </li>
            )}
            <li>Seta dentro do círculo: execução</li>
            <li>Sinais e compras: cinza</li>
            <li>
              Venda executada: verde = lucro líquido, vermelho = prejuízo, cinza
              = zero ou indisponível
            </li>
          </ul>
        </div>
      </details>
    </div>
  );
}
