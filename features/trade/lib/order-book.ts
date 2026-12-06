export interface OrderBookLevelInput {
  price: string;
  size: string;
}

export interface OrderBookLevel {
  price: string;
  size: string;
  cumulativeSize: string;
  depthPercent: number;
}

export interface NormalizedOrderBook {
  asks: OrderBookLevel[];
  bids: OrderBookLevel[];
  spread: string | null;
}

interface Decimal {
  units: bigint;
  scale: number;
}

function parseDecimal(value: string): Decimal | null {
  if (!/^\d+(?:\.\d+)?$/u.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  const units = BigInt(`${whole}${fraction}`);
  return units > 0n ? { units, scale: fraction.length } : null;
}

function align(left: Decimal, right: Decimal): [bigint, bigint] {
  const scale = Math.max(left.scale, right.scale);
  return [
    left.units * 10n ** BigInt(scale - left.scale),
    right.units * 10n ** BigInt(scale - right.scale),
  ];
}

function compare(left: Decimal, right: Decimal): number {
  const [leftUnits, rightUnits] = align(left, right);
  return leftUnits < rightUnits ? -1 : leftUnits > rightUnits ? 1 : 0;
}

function add(left: Decimal, right: Decimal): Decimal {
  const scale = Math.max(left.scale, right.scale);
  const [leftUnits, rightUnits] = align(left, right);
  return { units: leftUnits + rightUnits, scale };
}

function format(value: Decimal): string {
  if (value.scale === 0) return value.units.toString();
  const raw = value.units.toString().padStart(value.scale + 1, "0");
  return `${raw.slice(0, -value.scale)}.${raw.slice(-value.scale)}`.replace(/\.0+$/u, "");
}

function subtract(left: Decimal, right: Decimal): string {
  const scale = Math.max(left.scale, right.scale);
  const [leftUnits, rightUnits] = align(left, right);
  const raw = (leftUnits - rightUnits).toString().padStart(scale + 1, "0");
  if (scale === 0) return raw;
  return `${raw.slice(0, -scale)}.${raw.slice(-scale)}`.replace(/\.0+$/u, "");
}

function clean(
  level: OrderBookLevelInput
): { priceText: string; sizeText: string; price: Decimal; size: Decimal } | null {
  const price = parseDecimal(level.price);
  const size = parseDecimal(level.size);
  return price && size ? { priceText: level.price, sizeText: level.size, price, size } : null;
}

function levels(input: OrderBookLevelInput[], ascending: boolean): OrderBookLevel[] {
  const cleaned = input
    .map(clean)
    .filter((level): level is NonNullable<typeof level> => level !== null)
    .sort((left, right) =>
      ascending ? compare(left.price, right.price) : compare(right.price, left.price)
    );
  const total = cleaned.reduce((sum, level) => add(sum, level.size), { units: 0n, scale: 0 });
  let cumulative: Decimal = { units: 0n, scale: 0 };
  return cleaned.map((level) => {
    cumulative = add(cumulative, level.size);
    const [cumulativeUnits, totalUnits] = align(cumulative, total);
    return {
      price: level.priceText,
      size: level.sizeText,
      cumulativeSize: format(cumulative),
      depthPercent: total.units > 0n ? Number((cumulativeUnits * 10_000n) / totalUnits) / 100 : 0,
    };
  });
}

export function normalizeOrderBook(input: {
  asks: OrderBookLevelInput[];
  bids: OrderBookLevelInput[];
}): NormalizedOrderBook {
  const asks = levels(input.asks, true);
  const bids = levels(input.bids, false);
  const bestAsk = asks[0] ? parseDecimal(asks[0].price) : null;
  const bestBid = bids[0] ? parseDecimal(bids[0].price) : null;
  return {
    asks,
    bids,
    spread: bestAsk && bestBid ? subtract(bestAsk, bestBid) : null,
  };
}
