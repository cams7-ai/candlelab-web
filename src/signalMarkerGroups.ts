import type { TradeMarker } from "./tradeMarkersPrimitive";

export interface SignalPoint {
  marker: TradeMarker;
  x: number;
  logical: number;
  candleIndex: number;
  barWidth: number;
}

export interface SignalMarkerGroup {
  id: string;
  markers: TradeMarker[];
  x: number;
  width: number;
  firstCandle: number;
  lastCandle: number;
  logicalOffset: number;
}

export interface SignalGeometry {
  x: number;
  width: number;
  height: number;
  firstCandle: number;
  lastCandle: number;
  logicalOffset: number;
  position: "aboveBar" | "belowBar";
}

export interface PlacedSignalGroup {
  group: SignalMarkerGroup;
  y: number;
  height: number;
}

interface LayoutItem extends SignalGeometry {
  y: number;
  members: Set<SignalPoint>;
  first: SignalPoint;
  last: SignalPoint;
  cells: string[];
}

/** Keep every arrow that fits; absorb only actual local obstacles when grouping is unavoidable. */
export function layoutSignalMarkers(
  points: SignalPoint[],
  paneWidth: number,
  locate: (geometry: SignalGeometry) => number | null,
): PlacedSignalGroup[] {
  const order = new Map(points.map((point, index) => [point, index]));
  const compare = (a: SignalPoint, b: SignalPoint) =>
    a.x - b.x || a.candleIndex - b.candleIndex || order.get(a)! - order.get(b)!;
  const sorted = points
    .filter(
      (point) =>
        !point.marker.execution &&
        (point.marker.position === "aboveBar" ||
          point.marker.position === "belowBar") &&
        Number.isFinite(point.x),
    )
    .sort(compare);
  const items = new Set<LayoutItem>();
  const grid = new Map<string, Set<LayoutItem>>();
  const cellSize = 16;
  const keys = (item: SignalGeometry & { y: number }, padding = 0) => {
    const result: string[] = [];
    for (
      let x = Math.floor((item.x - item.width / 2 - padding) / cellSize);
      x <= Math.floor((item.x + item.width / 2 + padding) / cellSize);
      x++
    ) {
      for (
        let y = Math.floor((item.y - item.height / 2 - padding) / cellSize);
        y <= Math.floor((item.y + item.height / 2 + padding) / cellSize);
        y++
      )
        result.push(`${x}:${y}`);
    }
    return result;
  };
  const collisions = (item: SignalGeometry & { y: number }) => {
    const found = new Set<LayoutItem>();
    for (const key of keys(item, 2)) {
      for (const other of grid.get(key) ?? []) {
        if (other.position !== item.position) continue;
        const gap = Math.min(2, Math.min(item.width, other.width) / 4);
        if (
          Math.abs(item.x - other.x) < (item.width + other.width) / 2 + gap &&
          Math.abs(item.y - other.y) < (item.height + other.height) / 2 + gap
        )
          found.add(other);
      }
    }
    return [...found];
  };
  const add = (item: LayoutItem) => {
    item.cells = keys(item);
    for (const key of item.cells) {
      const cell = grid.get(key) ?? new Set<LayoutItem>();
      cell.add(item);
      grid.set(key, cell);
    }
    items.add(item);
  };
  const remove = (item: LayoutItem) => {
    for (const key of item.cells) {
      const cell = grid.get(key);
      cell?.delete(item);
      if (!cell?.size) grid.delete(key);
    }
    items.delete(item);
  };
  const geometry = (
    first: SignalPoint,
    last: SignalPoint,
    count: number,
  ): SignalGeometry => {
    const width =
      count === 1
        ? Math.max(2, Math.min(10, first.barWidth * 0.8))
        : 22 + String(count).length * 7;
    const height = count === 1 ? (width < 6 ? 6 : 10) : 20;
    const middle = (first.x + last.x) / 2;
    const edge = width / 2 + (count > 1 ? 2 : 0);
    return {
      x:
        paneWidth >= edge * 2
          ? Math.max(edge, Math.min(middle, paneWidth - edge))
          : paneWidth / 2,
      width,
      height,
      firstCandle: first.candleIndex,
      lastCandle: last.candleIndex,
      logicalOffset: first.logical - first.candleIndex,
      position: first.marker.position as "aboveBar" | "belowBar",
    };
  };
  for (const point of sorted) {
    let shape = geometry(point, point, 1);
    const initialY = locate(shape);
    if (initialY == null || !Number.isFinite(initialY)) continue;
    const direction = shape.position === "belowBar" ? 1 : -1;
    let individual: LayoutItem | undefined;
    // Compact arrows can use three small rows; all rows stay inside a 32 px margin.
    for (
      let offset = 0;
      offset + shape.height + 6 <= 32;
      offset += shape.height + 2
    ) {
      const y = initialY + direction * offset;
      if (!collisions({ ...shape, y }).length) {
        individual = {
          ...shape,
          y,
          first: point,
          last: point,
          members: new Set([point]),
          cells: [],
        };
        break;
      }
    }
    if (individual) {
      add(individual);
      continue;
    }

    let members = new Set([point]),
      first = point,
      last = point,
      y = initialY;
    // A failed arrow only consumes obstacles its own badge actually intersects.
    // Union by size and a spatial index avoid copying/scanning a whole dense history.
    while (true) {
      const obstacles = collisions({ ...shape, y });
      if (!obstacles.length) break;
      for (const other of obstacles) {
        remove(other);
        const larger =
          members.size >= other.members.size ? members : other.members;
        const smaller =
          members.size >= other.members.size ? other.members : members;
        for (const member of smaller) larger.add(member);
        members = larger;
        if (compare(other.first, first) < 0) first = other.first;
        if (compare(other.last, last) > 0) last = other.last;
      }
      shape = geometry(first, last, members.size);
      const anchor = locate(shape);
      if (anchor != null && Number.isFinite(anchor)) y = anchor;
    }
    add({ ...shape, y, first, last, members, cells: [] });
  }
  return [...items]
    .sort((a, b) => a.x - b.x)
    .map((item) => {
      const members = [...item.members].sort(compare);
      const first = members[0],
        last = members.at(-1)!;
      const id =
        members.length === 1 && first.marker.id
          ? first.marker.id
          : `signal-group:${JSON.stringify([item.position, first.marker.id ?? first.marker.time, last.marker.id ?? last.marker.time, members.length])}`;
      return {
        group: {
          id,
          markers: members.map((member) => member.marker),
          x: item.x,
          width: item.width,
          firstCandle: first.candleIndex,
          lastCandle: last.candleIndex,
          logicalOffset: item.logicalOffset,
        },
        y: item.y,
        height: item.height,
      };
    });
}
