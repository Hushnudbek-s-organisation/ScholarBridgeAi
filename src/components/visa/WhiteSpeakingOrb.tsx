"use client";

import { useEffect, useRef, type CSSProperties } from "react";

import type { SpeakerStyle } from "@/lib/daily-speaking";
import type { Pose } from "./speakingModel";

export function WhiteSpeakingOrb({
  mouthOpen = 0,
  speaking = false,
  preview = false,
  listening = false,
  thinking = false,
  temperament = "calm",
  synthetic = false,
}: Partial<Pose> & { preview?: boolean; temperament?: SpeakerStyle }) {
  const host = useRef<HTMLSpanElement>(null);
  const pose = useRef<Pose>({ mouthOpen, speaking, listening, thinking, temperament, synthetic });
  const draw = useRef<(() => void) | null>(null);
  useEffect(() => {
    pose.current = { mouthOpen, speaking, listening, thinking, temperament, synthetic };
    draw.current?.();
  }, [mouthOpen, speaking, listening, thinking, temperament, synthetic]);

  useEffect(() => {
    const target = host.current;
    if (!target) return;
    let done = false,
      dispose: (() => void) | undefined;
    async function start(el: HTMLSpanElement) {
      const [T, { createSpeakingModel }] = await Promise.all([import("three"), import("./speakingModel")]);
      if (done) return;
      const renderer = new T.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "low-power" });
      renderer.domElement.setAttribute("aria-hidden", "true");
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, preview ? 1.5 : 2));
      const scene = new T.Scene();
      const camera = new T.OrthographicCamera(-1.44, 1.44, 1.44, -1.44, 0.1, 10);
      camera.position.z = 4;
      const model = createSpeakingModel(scene);
      const media = matchMedia("(prefers-reduced-motion: reduce)");
      let frame = 0,
        last = 0,
        visible = false,
        lost = false,
        still = false;
      function render(now: number) {
        frame = 0;
        if (done || lost || !visible || document.hidden) return;
        if (!still) frame = requestAnimationFrame(render);
        if (!still && now - last < 1000 / (preview ? 20 : 30) - 1) return;
        last = now;
        model.update(still ? 0 : now / 1000, pose.current, still);
        renderer.render(scene, camera);
        el.dataset.rendering = "3d";
      }
      function wake() {
        cancelAnimationFrame(frame);
        still = media.matches || document.documentElement.hasAttribute("data-sb-still");
        if (!done && !lost && visible && !document.hidden) frame = requestAnimationFrame(render);
      }
      const resize = new ResizeObserver(([entry]) => {
        const edge = entry.contentRect.width;
        if (!edge || lost) return;
        renderer.setSize(edge, edge, false);
        wake();
      });
      const presence = new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        wake();
      });
      const motion = new MutationObserver(wake);
      const contextLost = (event: Event) => {
        event.preventDefault();
        lost = true;
        delete el.dataset.rendering;
        wake();
      };
      const restored = () => {
        lost = false;
        renderer.setSize(el.clientWidth, el.clientWidth, false);
        wake();
      };
      renderer.domElement.addEventListener("webglcontextlost", contextLost);
      renderer.domElement.addEventListener("webglcontextrestored", restored);
      el.appendChild(renderer.domElement);
      draw.current = () => {
        if (still) wake();
      };
      resize.observe(el);
      presence.observe(el);
      motion.observe(document.documentElement, { attributes: true, attributeFilter: ["data-sb-still"] });
      document.addEventListener("visibilitychange", wake);
      media.addEventListener("change", wake);
      dispose = () => {
        draw.current = null;
        cancelAnimationFrame(frame);
        resize.disconnect();
        presence.disconnect();
        motion.disconnect();
        document.removeEventListener("visibilitychange", wake);
        media.removeEventListener("change", wake);
        renderer.domElement.removeEventListener("webglcontextlost", contextLost);
        renderer.domElement.removeEventListener("webglcontextrestored", restored);
        renderer.domElement.remove();
        model.dispose();
        renderer.dispose();
        renderer.forceContextLoss();
        delete el.dataset.rendering;
      };
    }
    void start(target).catch(() => dispose?.());
    return () => {
      done = true;
      dispose?.();
    };
  }, [preview]);

  return (
    <span
      ref={host}
      data-temperament={temperament}
      className="sb-speaking-orb"
      data-preview={preview || undefined}
      data-speaking-orb
      aria-hidden="true"
    >
      <span className="sb-speaking-face-shell">
        <span className="sb-speaking-face-eye" data-eye="left" />
        <span className="sb-speaking-face-eye" data-eye="right" />
        <span
          className="sb-speaking-face-mouth"
          data-speaking={(speaking && mouthOpen >= 0.1) || undefined}
          style={{ "--sb-mouth-level": mouthOpen } as CSSProperties}
        />
      </span>
    </span>
  );
}
