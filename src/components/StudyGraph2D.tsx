"use client";

import { useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { studyLayout, type StudyPoint } from "@/lib/study-layout";
import type { StudyEdge, StudyNode, StudyNote } from "@/lib/study-map";
import type { GraphCommand } from "./StudyGraph3D";

type Props = {
  nodes: StudyNode[]; edges: StudyEdge[]; notes: ReadonlyMap<string, StudyNote>;
  title: string; groupLabels: readonly string[]; labels: boolean; selected: string;
  command: GraphCommand | null; onSelect: (id: string) => void;
};
type XY = { x: number; y: number };
type Camera = XY & { scale: number };
const home = { x: 0, y: 0, scale: 1 };

function zoom(cam: Camera, multiplier: number, anchor: XY) {
  const scale = Math.max(.6, Math.min(9, cam.scale * multiplier));
  return { scale, x: anchor.x - (anchor.x - cam.x) * scale / cam.scale,
    y: anchor.y - (anchor.y - cam.y) * scale / cam.scale };
}

// Labels stay readable when zoomed. Give the active topic first choice, then
// folder names, then linked notes. Never truncate the accessible name.
function placeLabels(dots: StudyPoint[], active: string, enabled: boolean, scale: number, width: number, height: number) {
  const boxes: { x: number; y: number; half: number }[] = [];
  const labels = new Map<string, { x: number; y: number; text: string; size: number }>();
  const ranked = [...dots].sort((a,b) => Number(b.id === active) - Number(a.id === active)
    || Number(b.hub) - Number(a.hub) || b.r - a.r);
  for (const dot of ranked) {
    const focused = dot.id === active;
    if (!focused && (!enabled || (!dot.hub && scale < 1.6 && dots.length > 18))) continue;
    if (dot.x < 0 || dot.x > width || dot.y < 0 || dot.y > height) continue;
    const size = dot.hub || focused ? Math.min(19, Math.max(13, width / 61)) : 12;
    const chars = Array.from(dot.title);
    const maxChars = Math.floor(Math.min(width - 26, focused ? 350 : Math.max(115, width * .31)) / (size * .61));
    const text = chars.length > maxChars ? chars.slice(0, maxChars - 1).join("") + "…" : dot.title;
    const half = Math.min(width / 2 - 3, (text.length * size * .32) + 6);
    const x = Math.max(half, Math.min(width - half, dot.x));
    for (const dir of [-1, 1]) {
      const y = dot.y + dir * (dot.r + size * .93);
      if (y < size / 2 + 2 || y > height - size / 2 - 2) continue;
      if (boxes.some(b => Math.abs(b.x - x) < half + b.half && Math.abs(b.y - y) < size + 7)) continue;
      boxes.push({ x, y, half });
      labels.set(dot.id, { x, y, text, size });
      break;
    }
  }
  return labels;
}

export function StudyGraph2D({ nodes, edges, notes, title, groupLabels, labels, selected, command, onSelect }: Props) {
  const host = useRef<SVGSVGElement>(null);
  const [{ width, height }, resize] = useState({ width: 800, height: 540 });
  const [camera, setCamera] = useState(home);
  const [hover, setHover] = useState("");
  const pointers = useRef(new Map<number, XY>());
  const drag = useRef({ moved: false, start: { x: 0, y: 0 } });
  const scene = useMemo(() => studyLayout(nodes, edges, notes, groupLabels, width, height),
    [nodes, edges, notes, groupLabels, width, height]);
  const active = scene.points.has(hover) ? hover : scene.points.has(selected) ? selected : "";
  const nearby = new Set([active]);
  for (const { a,b } of scene.lines) {
    if (a.id === active) nearby.add(b.id);
    if (b.id === active) nearby.add(a.id);
  }
  const cx = width / 2, cy = height / 2;
  const dots = [...scene.points.values()].map(dot => ({ ...dot,
    x: (dot.x - cx) * camera.scale + camera.x + cx,
    y: (dot.y - cy) * camera.scale + camera.y + cy,
    r: dot.r * Math.min(1.8, Math.sqrt(camera.scale)),
  }));
  const captions = placeLabels(dots, active, labels, camera.scale, width, height);

  useLayoutEffect(() => {
    const svg = host.current!;
    resize({ width: svg.clientWidth, height: svg.clientHeight });
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width && height) resize({ width, height });
    });
    observer.observe(svg);
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = svg.getBoundingClientRect();
      const anchor = { x: event.clientX - rect.left - rect.width / 2, y: event.clientY - rect.top - rect.height / 2 };
      setCamera(prev => zoom(prev, Math.exp(-event.deltaY * .0016), anchor));
    };
    svg.addEventListener("wheel", wheel, { passive: false });
    return () => { observer.disconnect(); svg.removeEventListener("wheel", wheel); };
  }, []);

  // Consume each toolbar command once. When a filter or the viewport changes,
  // bring the new set of topics back into view.
  const frame = useMemo(() => width + ":" + height + ":" + nodes.map(node => node.id).join("|"), [width, height, nodes]);
  const [previous, setPrevious] = useState({ frame, command });
  if (previous.command !== command || previous.frame !== frame) {
    setPrevious({ frame, command });
    if (previous.frame !== frame) setCamera(home);
    if (command && previous.command !== command) {
      if (command.action === "reset") setCamera(home);
      if (command.action === "zoom-in" || command.action === "zoom-out")
        setCamera(prev => zoom(prev, command.action === "zoom-in" ? 1.3 : 1 / 1.3, home));
      if (command.action === "focus" && command.id) {
        const dot = scene.points.get(command.id);
        if (dot) setCamera({ scale: 2.2, x: (cx - dot.x) * 2.2, y: (cy - dot.y) * 2.2 });
      }
    }
  }

  function pointer(event: PointerEvent<SVGSVGElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left - cx, y: event.clientY - rect.top - cy };
  }
  function down(event: PointerEvent<SVGSVGElement>) {
    if (event.button !== 0) return;
    const start = pointer(event);
    if (!pointers.current.size) drag.current = { start, moved: false };
    else drag.current.moved = true;
    pointers.current.set(event.pointerId, start);
    const target = (event.target as Element).closest(".sb-study-node") ?? event.currentTarget;
    target.setPointerCapture(event.pointerId);
  }
  function move(event: PointerEvent<SVGSVGElement>) {
    const prev = pointers.current.get(event.pointerId);
    if (!prev) return;
    const next = pointer(event);
    const { start, moved } = drag.current;
    if (!moved && Math.hypot(next.x - start.x, next.y - start.y) < 4) return;
    drag.current.moved = true;
    pointers.current.set(event.pointerId, next);
    const other = [...pointers.current.values()].find(p => p !== next);
    const delta = other ? Math.hypot(next.x - other.x, next.y - other.y) / Math.max(1, Math.hypot(prev.x - other.x, prev.y - other.y)) : 1;
    setCamera(cam => other ? zoom(cam, delta, other) : { ...cam, x: cam.x + next.x - prev.x, y: cam.y + next.y - prev.y });
  }
  function end(event: PointerEvent<SVGSVGElement>) {
    pointers.current.delete(event.pointerId);
  }

  return <svg ref={host} aria-label={title} className="sb-study-map-svg"
    onPointerDown={down} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}>
    <g transform={`translate(${cx + camera.x} ${cy + camera.y}) scale(${camera.scale}) translate(${-cx} ${-cy})`} pointerEvents="none">
      {scene.lines.map(({ a, b, membership }) => {
        const linked = a.id === active || b.id === active;
        return <line key={a.id + "/" + b.id} x1={a.x} y1={a.y} x2={b.x} y2={b.y}
          stroke={linked ? a.color : membership ? b.color : "var(--study-edge)"}
          strokeOpacity={linked ? .83 : active ? .07 : membership ? .28 : .17}
          strokeWidth={linked ? 1.6 : 1} vectorEffect="non-scaling-stroke" />;
      })}
    </g>
    {dots.map(dot => {
      const { id, x, y, r, color, hub } = dot;
      const focused = id === active;
      return <g key={id} role="button" className="sb-study-node" tabIndex={0}
        data-hub={hub || undefined} aria-label={dot.title} aria-pressed={hub ? undefined : selected === id}
        opacity={active && !nearby.has(id) ? .45 : 1}
        onPointerEnter={event => { if (event.pointerType === "mouse" && !pointers.current.size) setHover(id); }}
        onPointerLeave={() => setHover("")}
        onFocus={() => setHover(id)} onBlur={() => setHover("")}
        onClick={event => { if (!drag.current.moved || event.detail === 0) onSelect(id); }}
        onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onSelect(id); } }}>
        <title>{dot.title}</title>
        <circle cx={x} cy={y} r={Math.max(11, r + 4)} fill="transparent" />
        {(hub || focused || selected === id) && <circle cx={x} cy={y} r={r + 3.5} fill="var(--study-canvas)"
          stroke={focused ? "var(--study-highlight)" : color} strokeOpacity={focused || id === selected ? 1 : .52} strokeWidth={1.5} />}
        <circle cx={x} cy={y} r={r} fill={color} opacity={focused || hub ? 1 : .83} />
      </g>;
    })}
    {[...captions].map(([id, caption]) => <text key={id} aria-hidden="true"
      x={caption.x} y={caption.y} fontSize={caption.size} textAnchor="middle" dominantBaseline="central"
      fontWeight={scene.points.get(id)?.hub || id === active ? 700 : 500}
      opacity={active && !nearby.has(id) ? .6 : 1} pointerEvents="none">{caption.text}</text>)}
  </svg>;
}
