"use client";

import { LazyMotion, MotionConfig } from "framer-motion";
import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from "react";
import { MOTION_TOKENS } from "@/components/ui/tokens";

/**
 * App-wide Framer Motion configuration.
 *
 * `reducedMotion="user"` is the important part: every animation in the app
 * (springs, layout transitions, the staggered reveals) is automatically
 * reduced to an instant state change for anyone who has asked their OS to
 * "reduce motion". Individual components additionally check `useReducedMotion()`
 * when they animate something that isn't a transform/opacity — e.g. the
 * counting numbers, which have no CSS equivalent to fall back on.
 *
 * `LazyMotion` keeps the 1.3 MB landing JS budget honest: components use the
 * lightweight `m` proxy and the feature bundle is fetched on demand. `strict`
 * makes any accidental `motion.*` import fail loudly instead of silently
 * pulling the full bundle back into the first load.
 */
function createMotionLoader() {
  let landing: Promise<void> | undefined;
  return {
    // LazyMotion starts its async loader on mount. The public page uses CSS
    // only. Release the pending import as soon as that page leaves the tree.
    defer() {
      let resume!: () => void;
      landing = new Promise<void>(resolve => { resume = resolve; });
      return () => {
        landing = undefined;
        resume();
      };
    },
    async load() {
      if (landing) await landing;
      return (await import("./features")).default;
    },
  };
}

const MotionLoader = createContext<ReturnType<typeof createMotionLoader> | null>(null);

export function useLandingMotion() {
  const loader = useContext(MotionLoader);
  useLayoutEffect(() => loader?.defer(), [loader]);
}

export function MotionProvider({ children }: { children: ReactNode }) {
  const [loader] = useState(createMotionLoader);
  return (
    <LazyMotion features={loader.load} strict>
      <MotionConfig
        reducedMotion="user"
        transition={{ duration: MOTION_TOKENS.duration.page, ease: MOTION_TOKENS.ease.out }}
      >
        <MotionLoader.Provider value={loader}>{children}</MotionLoader.Provider>
      </MotionConfig>
    </LazyMotion>
  );
}
