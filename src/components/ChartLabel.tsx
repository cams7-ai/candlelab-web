export function ChartLabel({
  symbol,
  interval,
}: {
  symbol: string;
  interval: string;
}) {
  return (
    <div className="chart-label" title={`${symbol} · ${interval}`}>
      {symbol} · {interval}
    </div>
  );
}
