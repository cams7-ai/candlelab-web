import type { SceneShape } from "./reportScene";
/** Static interval tree: skip entire invisible branches, including long-lived gap boxes. */
export function sceneIndex(shapes: SceneShape[]) {
  const entries = shapes
    .map((shape) => ({
      shape,
      from: Math.min(shape.x1, shape.x2),
      to: Math.max(shape.x1, shape.x2),
    }))
    .sort((a, b) => a.from - b.from);
  let size = 1;
  while (size < entries.length) size *= 2;
  const maximum = new Float64Array(size * 2).fill(-Infinity);
  entries.forEach((entry, i) => (maximum[size + i] = entry.to));
  for (let i = size - 1; i > 0; i--)
    maximum[i] = Math.max(maximum[i * 2], maximum[i * 2 + 1]);
  return (from: number, to: number) => {
    const visible: SceneShape[] = [];
    if (!Number.isFinite(from) || !Number.isFinite(to) || from > to)
      return visible;
    function visit(node: number, left: number, right: number) {
      if (
        left >= entries.length ||
        entries[left].from > to ||
        maximum[node] < from
      )
        return;
      if (right - left === 1) {
        visible.push(entries[left].shape);
        return;
      }
      const middle = (left + right) >>> 1;
      visit(node * 2, left, middle);
      visit(node * 2 + 1, middle, right);
    }
    visit(1, 0, size);
    return visible;
  };
}
