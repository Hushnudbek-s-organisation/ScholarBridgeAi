// Run with npx tsx scripts/check-campus-speaking.ts. No network or student records.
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
