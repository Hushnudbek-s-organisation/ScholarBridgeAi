export type Pin = { id: number; name: string; lat: number; lng: number; cityOnly: boolean; country?:string|null; site?:string|null; saved?:boolean; cost?:number|null; grant?:boolean };
type Pixel = { x: number; y: number };
type Cluster = Pixel & { items: Pin[] };
const distance = 42;

// Bucket projected points in world pixels (stable on pan). A possible
// neighbour is at most one cell away, even on opposite sides of a tile.
export function clusterPins(points: Pin[], project: (point: Pin) => Pixel, separate: boolean): Cluster[] {
  if (separate)
    return points.map((point) => {
      const { x, y } = project(point);
      return { x, y, items: [point] };
    });
  const cells = new Map<string, Set<Cluster>>();
  function neighbour(x: number, y: number) {
    const col = Math.floor(x / distance),
      row = Math.floor(y / distance);
    for (let i = col - 1; i <= col + 1; i++) {
      for (let j = row - 1; j <= row + 1; j++) {
        const key = i + ":" + j;
        const bucket = cells.get(key);
        if (!bucket) continue;
        for (const other of bucket) {
          if ((other.x - x) ** 2 + (other.y - y) ** 2 >= distance ** 2) continue;
          bucket.delete(other);
          if (!bucket.size) cells.delete(key);
          return other;
        }
      }
    }
  }
  for (const point of points) {
    let { x, y } = project(point);
    let items = [point];
    let other;
    while ((other = neighbour(x, y))) {
      const n = items.length,
        m = other.items.length;
      x = (x * n + other.x * m) / (n + m);
      y = (y * n + other.y * m) / (n + m);
      if (n < m) {
        other.items.push(...items);
        items = other.items;
      } else items.push(...other.items);
    }
    const key = Math.floor(x / distance) + ":" + Math.floor(y / distance);
    let bucket = cells.get(key);
    if (!bucket) cells.set(key, (bucket = new Set()));
    bucket.add({ x, y, items });
  }
  return Array.from(cells.values()).flatMap((bucket) => Array.from(bucket));
}
