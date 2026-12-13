import * as T from "three";
import type { SpeakerStyle } from "@/lib/daily-speaking";

export type Pose = {
  mouthOpen: number;
  speaking: boolean;
  listening: boolean;
  thinking: boolean;
  temperament: SpeakerStyle;
  synthetic: boolean;
};
const { PI, sin, cos, pow } = Math;

// A continuous skirt around the silhouette. Vary the height, tangential drift and
// depth of each ridge rather than spinning a flat flame image behind the face.
function corona(parent: T.Group) {
  const slices = 192;
  const rows = 6;
  const position = new T.BufferAttribute(new Float32Array((slices + 1) * rows * 3), 3);
  position.setUsage(T.DynamicDrawUsage);
  const colors: number[] = [],
    indices: number[] = [];
  const palette = [0xfffbaf, 0xffe562, 0xffad22, 0xff5315, 0xfa3331, 0xf62c4a].map((c) => new T.Color(c));
  for (let i = 0; i <= slices; i++) {
    for (let j = 0; j < rows; j++) {
      const a = i * rows + j;
      colors.push(...palette[j].toArray(), j === 5 ? 0 : j === 4 ? 0.76 : 1);
      if (i < slices && j < rows - 1) indices.push(a, a + 1, a + rows, a + 1, a + rows + 1, a + rows);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", position);
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 4));
  geometry.setIndex(indices);
  const fire = new T.Mesh(
    geometry,
    new T.MeshBasicMaterial({ vertexColors: true, transparent: true, side: T.DoubleSide, depthWrite: false }),
  );
  fire.frustumCulled = false;
  parent.add(fire);
  return (time: number, intensity: number) => {
    for (let i = 0; i <= slices; i++) {
      const a = (i * 2 * PI) / slices;
      const x = sin(a),
        y = cos(a),
        lift = 0.5 + 0.5 * y;
      const drift = sin(4 * a + time * 2.4);
      const peak = pow(0.5 + 0.5 * cos(a * 15 + drift * 1.15 + sin(7 * a - time * 2)), 2);
      const flicker = pow(0.5 + 0.5 * sin(23 * a + time * 4.1), 3);
      const height = (0.17 + 0.24 * peak + 0.12 * flicker + 0.035 * drift) * (0.64 + lift * 0.58) * intensity;
      for (let j = 0; j < rows; j++) {
        const u = j / (rows - 1),
          curl = 0.06 * sin(9 * a + time * 3 + u * 4) * u * u;
        const radius = 0.91 + u * (0.13 + height);
        position.setXYZ(
          i * rows + j,
          x * radius + y * curl,
          y * radius - x * curl + u * u * (0.08 + 0.09 * lift),
          -0.13 + 0.12 * sin(a * 9 - time * 3) * u,
        );
      }
    }
    position.needsUpdate = true;
  };
}

export function createSpeakingModel(scene: T.Scene) {
  const face = new T.Group(),
    fire = new T.Group();
  scene.add(face, fire);
  const animateFire = corona(fire);
  const sphere = new T.SphereGeometry(1, 40, 28);
  const flat = (color: number) => new T.MeshBasicMaterial({ color });
  const gloss = (color: number, roughness = 0.38) =>
    new T.MeshStandardMaterial({ color, roughness, metalness: 0.04 });
  const porcelain = gloss(0xfff9ff, 0.62);
  const ink = flat(0x152044),
    blue = gloss(0x4766ef),
    shell = gloss(0x292975),
    mint = flat(0x65f7ed),
    white = flat(0xffffff);
  const iris = flat(0x28438c),
    lower = flat(0x579dff),
    blush = flat(0xff96aa),
    tongue = flat(0xff7384);
  const sun = flat(0xffed92),
    amber = flat(0xff9934);
  const blob = (
    parent: T.Object3D,
    material: T.Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) => {
    const m = new T.Mesh(sphere, material);
    m.scale.set(w, h, d);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };
  function stroke(parent: T.Object3D, material: T.Material, path: number[][], size: number) {
    const curve = new T.CatmullRomCurve3(path.map(([x, y, z]) => new T.Vector3(x, y, z)));
    const mesh = new T.Mesh(new T.TubeGeometry(curve, 22, size, 8, false), material);
    parent.add(mesh);
    for (const v of [curve.getPoint(0), curve.getPoint(1)]) blob(mesh, material, v.x, v.y, v.z, size, size, size);
    return mesh;
  }
  blob(face, porcelain, 0, 0, 0, 1, 0.96, 0.94);
  const eyes: T.Group[] = [],
    brows: T.Mesh[] = [];
  const arc = new T.Mesh(new T.TorusGeometry(0.975, 0.065, 12, 60, PI), shell);
  arc.position.z = -0.06;
  face.add(arc);
  for (const s of [-1, 1]) {
    const ear = new T.Group();
    ear.position.set(s * 0.97, -0.035, 0);
    ear.rotation.z = s * 0.1;
    face.add(ear);
    blob(ear, shell, 0, 0, 0, 0.142, 0.315, 0.28);
    blob(ear, blue, 0.061 * s, 0, 0.032, 0.136, 0.286, 0.267);
    blob(ear, mint, 0.147 * s, 0.017, 0.11, 0.046, 0.161, 0.123);
    const socket = new T.Group();
    socket.position.set(s * 0.336, 0.077, 0.862);
    socket.rotation.y = s * 0.31;
    socket.rotation.x = -0.085;
    face.add(socket);
    const eye = new T.Group();
    socket.add(eye);
    eyes.push(eye);
    blob(eye, ink, 0, 0, 0, 0.141, 0.196, 0.069);
    blob(eye, iris, 0, -0.037, 0.025, 0.119, 0.141, 0.054);
    blob(eye, lower, 0, -0.098, 0.046, 0.088, 0.063, 0.023);
    blob(eye, ink, 0, 0.016, 0.052, 0.112, 0.134, 0.042);
    blob(eye, white, -0.044, 0.075, 0.091, 0.045, 0.048, 0.013);
    blob(eye, white, 0.058, -0.066, 0.084, 0.019, 0.021, 0.011);
    const brow = stroke(
      face,
      ink,
      [
        [-0.108, 0, 0],
        [0, 0.032, 0.009],
        [0.108, 0.003, 0],
      ],
      0.023,
    );
    brow.position.set(s * 0.355, 0.366, 0.82);
    brow.rotation.y = s * 0.38;
    brows.push(brow);
    const cheek = blob(face, blush, s * 0.53, -0.163, 0.782, 0.138, 0.067, 0.024);
    cheek.rotation.y = s * 0.59;
    cheek.rotation.x = 0.15;
    blob(face, white, s * 0.515, -0.147, 0.809, 0.023, 0.013, 0.009);
  }
  const smile = stroke(
    face,
    ink,
    [
      [-0.144, -0.12, 0.929],
      [-0.083, -0.18, 0.932],
      [0, -0.201, 0.93],
      [0.083, -0.18, 0.932],
      [0.144, -0.12, 0.929],
    ],
    0.023,
  );
  const frown = stroke(
    face,
    ink,
    [
      [-0.121, -0.21, 0.922],
      [0, -0.16, 0.943],
      [0.121, -0.21, 0.922],
    ],
    0.025,
  );
  const mouth = new T.Group();
  face.add(mouth);
  mouth.position.set(0, -0.19, 0.925);
  blob(mouth, ink, 0, 0, 0, 1, 1, 0.036);
  blob(mouth, tongue, 0, -0.46, 0.031, 0.64, 0.38, 0.012);
  // A small asymmetric two-leaf crest, in the same colours as the headset.
  const crest = new T.Group();
  face.add(crest);
  crest.position.set(-0.07, 0.905, 0.28);
  blob(crest, blue, -0.09, 0.021, 0, 0.1, 0.208, 0.092).rotation.z = 0.89;
  blob(crest, mint, 0.063, 0.084, 0.01, 0.078, 0.17, 0.077).rotation.z = -0.68;
  const sparks = Array.from({ length: 14 }, (_, i) => blob(fire, i % 2 ? sun : amber, 0, 0, 0, 0.02, 0.037, 0.016));
  const key = new T.DirectionalLight(0xfff6ec, 1.65);
  key.position.set(-3, 4, 5);
  const rim = new T.DirectionalLight(0x7cbdff, 2.6);
  rim.position.set(4, 1, -3);
  const hot = new T.PointLight(0xff7223, 0, 5);
  hot.position.set(0.62, 1.7, 1);
  scene.add(new T.HemisphereLight(0xffffff, 0x909fe6, 1.85), key, rim, hot);
  function update(t: number, p: Pose, still: boolean) {
    const angry = p.temperament === "irritated",
      fast = p.temperament === "fast";
    const time = t * (fast ? 1.33 : 1);
    const audio = Number.isFinite(p.mouthOpen) ? Math.max(0, Math.min(1, p.mouthOpen)) : 0;
    const level = !p.speaking
      ? 0
      : still
        ? 0.43
        : p.synthetic
          ? 0.51 + 0.32 * sin(13 * time) + 0.13 * cos(23 * time)
          : audio;
    const beat = still ? 0 : sin(time * 2.65) * 0.5 + 0.5;
    face.position.y = (angry ? -0.115 : -0.038) + beat * 0.049 - level * 0.023;
    face.scale.setScalar(angry ? 0.86 : 1.02);
    face.rotation.y = 0.09 * sin(time * 1.53) + (p.thinking ? 0.2 : 0);
    face.rotation.x = 0.034 * cos(time * 1.91) + (p.listening ? 0.09 : p.thinking ? -0.135 : 0) + 0.054 * level;
    face.rotation.z =
      (p.listening ? -0.115 : 0.024) + 0.038 * sin(time * 2.04) + (angry ? 0.027 * sin(time * 5.9) : 0);
    const blink = still ? 1 : 1 - 0.94 * Math.pow(Math.max(0, cos(time * 1.72 + 1.3)), 130);
    eyes.forEach((eye, i) => {
      const side = i ? 1 : -1;
      eye.scale.y = blink * (angry ? 0.82 : p.listening ? 1.08 : 1);
      eye.rotation.z = angry ? side * 0.17 : 0;
      eye.position.y = p.thinking ? 0.045 : 0;
      brows[i].position.y = angry ? 0.291 - level * 0.045 : 0.355 + level * 0.042 + (p.thinking && i ? 0.07 : 0);
      brows[i].rotation.z = side * (angry ? 0.46 : -0.09);
    });
    crest.rotation.z = 0.11 * sin(time * 2.65) - level * 0.11;
    mouth.visible = level > 0.09;
    smile.visible = !mouth.visible && !angry;
    frown.visible = !mouth.visible && angry;
    mouth.scale.set(0.122 + 0.025 * level, 0.038 + 0.102 * level, 1);
    fire.visible = angry;
    hot.intensity = angry ? 1.4 + beat + 0.8 * level : 0;
    if (!angry) return;
    fire.position.copy(face.position);
    fire.scale.copy(face.scale);
    animateFire(time, 0.89 + 0.23 * level);
    sparks.forEach((m, i) => {
      const u = (i * 0.618 + t * (0.4 + (i % 4) * 0.085)) % 1;
      const a = i * 4.3;
      m.position.set((1.07 + 0.31 * u) * sin(a) + 0.046 * sin(a + 5 * u), 1.06 * cos(a) + 0.49 * u, -0.21);
      m.scale.setScalar(0.027 * sin(u * PI));
      m.scale.y *= 1.85;
      m.rotation.z = 0.34 * sin(a + t);
    });
  }
  return {
    update,
    dispose() {
      const shapes = new Set<T.BufferGeometry>(),
        paints = new Set<T.Material>();
      scene.traverse((child) => {
        if (child instanceof T.Mesh) {
          shapes.add(child.geometry);
          paints.add(child.material);
        }
      });
      shapes.forEach((g) => g.dispose());
      paints.forEach((m) => m.dispose());
      scene.clear();
    },
  };
}
