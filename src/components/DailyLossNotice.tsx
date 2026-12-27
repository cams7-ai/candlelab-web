/** The daily close-based loss policy used by Bar up/down. */
export function DailyLossNotice() {
  return (
    <p className="muted">
      O limite de perda diária é medido em relação ao pico patrimonial do dia
      UTC e verificado no fechamento do candle usado no processamento. Ao
      atingir o limite, bloqueia novas compras até o próximo dia UTC e agenda a
      saída para a próxima abertura do intervalo de execução. Variações de
      preço, taxas e slippage podem levar a uma perda superior ao limite
      configurado; ele não limita a perda acumulada de todo o período.
    </p>
  );
}
