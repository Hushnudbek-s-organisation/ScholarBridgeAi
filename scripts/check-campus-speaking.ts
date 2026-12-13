// Run with npx tsx scripts/check-campus-speaking.ts. No network or student records.
import { clusterPins } from "../src/components/tools/mapClusters";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Scene } from "three";
import { createSpeakingModel, type Pose } from "../src/components/visa/speakingModel";
import { styleFor } from "../src/lib/speakingPractice";
import { tools, takeTool, toolDestination } from "../src/lib/toolIndex";

type Point = [number, number, string];
const { locations, cities } = JSON.parse(readFileSync("public/campus-atlas.json", "utf8")) as {
  locations: Record<string, Point>;
  cities: Record<string, Point>;
};
assert.ok(Object.keys(locations).length >= 358);
for (const [id, [lat, lng, source]] of Object.entries(locations)) {
  assert.match(id, /^[1-9]\d*$/);
  assert.ok(Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) < 85.05 && Math.abs(lng) <= 180, id);
  assert.match(source, /^(?:Q\d+|wiki:[^\s]+|osm:W?\d+)$/);
}
assert.equal(locations[1][2], "Q49108");
assert.equal(locations[3][2], "Q41506");
assert.notDeepEqual(locations[1].slice(0, 2), cities["United States|Cambridge, MA"].slice(0, 2));
for (const zone of new Set(Object.values(cities).map(([, , zone]) => zone)))
  new Intl.DateTimeFormat("en", { timeZone: zone });

// A point near a cell boundary must merge with its neighbour on either
// side. At campus zoom, each actual pin remains selectable.
const pins = Object.entries(locations).map(([id, [lat, lng]]) => ({
  id: Number(id),
  lat,
  lng,
  cityOnly: false,
  name: id,
}));
const pair = pins.slice(0, 2);
const across = clusterPins(pair, (p) => ({ x: p === pair[0] ? 41 : 43, y: 12 }), false);
assert.equal(across.length, 1);
assert.equal(across[0].x, 42);
assert.equal(clusterPins(pair, () => ({ x: 40, y: 0 }), true).length, 2);
for (const factor of [1, 4, 16, 64]) {
  const groups = clusterPins(pins, (p) => ({ x: p.lng * factor, y: p.lat * factor }), false);
  assert.deepEqual(groups.flatMap((g) => g.items.map((p) => p.id)).sort(), pins.map((p) => p.id).sort());
  for (const [i, g] of groups.entries()) {
    for (const other of groups.slice(i + 1)) assert.ok(Math.hypot(g.x - other.x, g.y - other.y) >= 42);
  }
}
const { labels, borders } = JSON.parse(readFileSync("src/components/tools/mapOverview.json", "utf8"));
assert.ok(labels.length > 90 && borders.length > 300);
for (const [code, lat, lng] of labels) {
  assert.match(code, /^[A-Z]{2}$/);
  assert.ok(Math.abs(lat) <= 85.05 && Math.abs(lng) <= 180);
}
for (const [lat, lng] of borders.flat()) assert.ok(Math.abs(lat) <= 85.05 && Math.abs(lng) <= 180);

const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
try {
  Object.defineProperty(globalThis, "window", { value: new EventTarget(), configurable: true });
  for (const [id, route] of tools) {
    assert.equal(toolDestination("tool:" + id), route);
    assert.equal(takeTool("unknown"), undefined);
    assert.equal(takeTool(route), id);
    assert.equal(takeTool(route), undefined);
  }
} finally {
  if (previous) Object.defineProperty(globalThis, "window", previous);
  else Reflect.deleteProperty(globalThis, "window");
}

const scene = new Scene();
const model = createSpeakingModel(scene);
const pose: Pose = {
  temperament: "calm",
  speaking: false,
  mouthOpen: 0,
  listening: true,
  thinking: false,
  synthetic: false,
};
const frame = (t: number, p: Pose) => {
  model.update(t, p, false);
  scene.updateMatrixWorld(true);
  let visible = 0;
  scene.traverseVisible((node) => {
    visible++;
    assert.ok(node.matrixWorld.elements.every(Number.isFinite));
  });
  return visible;
};
assert.equal(styleFor("part1", "irritated"), "calm");
assert.equal(styleFor("daily", "irritated"), "irritated");
const normal = frame(0, pose);
const angry = frame(1, { ...pose, temperament: "irritated", speaking: true, mouthOpen: 0.6 });
assert.ok(angry > normal);
assert.equal(frame(2, pose), normal);
model.dispose();
assert.equal(scene.children.length, 0);
console.log(
  Object.keys(locations).length,
  "campus references,",
  tools.length,
  "tool routes and speaking state transitions passed.",
);
