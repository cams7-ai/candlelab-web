/** Fixed scale shared by retrospective views; backend candle prices have at most 12 places. */
export const CANDLE_PRICE_SCALE = 10n ** 12n;
export function scaledCandlePrice(price: string): bigint | null {
  if (
    typeof price !== "string" ||
    price.length > 40 ||
    !/^(?:0|[1-9]\d*)(?:\.\d{1,12})?$/.test(price)
  )
    return null;
  const [integer, fraction = ""] = price.split(".");
  const value =
    BigInt(integer) * CANDLE_PRICE_SCALE + BigInt(fraction.padEnd(12, "0"));
  return value > 0n && value <= 10n ** 12n * CANDLE_PRICE_SCALE ? value : null;
}
