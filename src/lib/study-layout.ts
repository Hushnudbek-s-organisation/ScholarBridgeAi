import { STUDY_COLORS, STUDY_GROUPS, type StudyEdge, type StudyNode, type StudyNote } from "./study-map";

type Box = { x: number; y: number; width: number; height: number };
type Cluster = { id: string; title: string; color: string; children: StudyNode[] };
export type StudyPoint = {
  id: string; title: string; color: string; x: number; y: number; r: number; hub: boolean;
};
export type StudyLine = { a: StudyPoint; b: StudyPoint; membership: boolean };

const palette = ["#eb956c", "#73c9ec", "#e3ad67", "#d978a4", "#a7ce76", "#a29bec", "#da9e89", "#6691e3"];
function hash(value: string) {
  let code = 0;
  for (const char of value) code = (Math.imul(code, 31) + char.charCodeAt(0)) >>> 0;
  return code;
}

// Give larger folders more room. Split along the long side so portrait and
// landscape graphs both use the available space, without a running simulation.
function pack(clusters: Cluster[], box: Box, place: (cluster: Cluster, rect: Box) => void) {
  if (!clusters.length) return;
  if (clusters.length === 1) return place(clusters[0], box);
  const weights = clusters.map(c => 6 + Math.sqrt(c.children.length) * 3);
  const total = weights.reduce((a, b) => a + b, 0);
  let split = 1, weight = weights[0];
  while (split < clusters.length - 1 && weight + weights[split] / 2 < total / 2) weight += weights[split++];
  const ratio = weight / total;
  const { x, y, width, height } = box;
  const horizontal = width >= height;
  pack(clusters.slice(0, split), horizontal ? { ...box, width: width * ratio } : { ...box, height: height * ratio }, place);
  pack(clusters.slice(split), horizontal
    ? { ...box, x: x + width * ratio, width: width * (1 - ratio) }
    : { ...box, y: y + height * ratio, height: height * (1 - ratio) }, place);
}

export function studyLayout(nodes: StudyNode[], edges: StudyEdge[], notes: ReadonlyMap<string, StudyNote>,
  groups: readonly string[], width: number, height: number) {
  const clusters = new Map<string, Cluster>();
  const degree = new Map<string, number>();
  for (const { from, to } of edges) {
    degree.set(from, (degree.get(from) ?? 0) + 1);
    degree.set(to, (degree.get(to) ?? 0) + 1);
  }
  for (const node of nodes) {
    const folder = notes.get(node.id)?.folder;
    const index = STUDY_GROUPS.indexOf(node.group);
    const id = folder ? "folder:" + folder : "group:" + node.group;
    if (!clusters.has(id)) clusters.set(id, {
      id, title: folder || groups[index], children: [],
      color: folder ? palette[hash(folder) % palette.length] : STUDY_COLORS[index],
    });
    clusters.get(id)!.children.push(node);
  }
  const points = new Map<string, StudyPoint>();
  const lines: StudyLine[] = [];
  const sorted = [...clusters.values()].sort((a, b) => a.id.localeCompare(b.id));
  pack(sorted, { x: 0, y: 0, width, height }, ({ id, title, color, children }, box) => {
    const seed = hash(id);
    const x = box.x + box.width * (.43 + seed % 17 / 110);
    const y = box.y + box.height * (.46 + (seed >> 5 & 15) / 105);
    const span = Math.min(box.width, box.height);
    const r = Math.min(15, span * .11, 7 + Math.sqrt(children.length) * 1.6);
    const hub = { id, title, color, x, y, r, hub: true };
    points.set(id, hub);
    const radius = Math.min(span * .39, 52 + Math.sqrt(children.length) * 16);
    const stretch = Math.min(1.42, Math.sqrt(box.width / span));
    const tall = Math.min(1.32, Math.sqrt(box.height / span));
    children.sort((a, b) => (degree.get(b.id) ?? 0) - (degree.get(a.id) ?? 0) || hash(a.id) - hash(b.id));
    children.forEach((node, i) => {
      const angle = i * 2.39996323 + seed % 113;
      const fraction = Math.sqrt((i + .6) / children.length);
      const distance = Math.min(radius, r * 1.8) + Math.max(0, radius - r * 1.8) * fraction;
      const dot = {
        id: node.id, title: node.title, color, hub: false,
        r: Math.min(9, 3.8 + Math.sqrt(degree.get(node.id) ?? 0) * 1.1, Math.max(2, radius / Math.sqrt(children.length) * .34)),
        x: x + Math.cos(angle) * distance * stretch,
        y: y + Math.sin(angle) * distance * tall,
      };
      points.set(node.id, dot);
      lines.push({ a: hub, b: dot, membership: true });
    });
  });
  for (const { from, to } of edges) {
    const a = points.get(from), b = points.get(to);
    if (a && b) lines.push({ a, b, membership: false });
  }
  return { points, lines };
}
