import { useEffect, useState } from "react";
import { AsyncTtlCache } from "@/lib/asyncTtlCache";

export type School = { id: number; name: string; country?: string | null; city?: string | null;
  address?:string|null;site?:string|null;shortName?:string|null;image?:string|null;rank?:number|null;year?:number|null;
  priceExample?:string|null;priceEstimated?:boolean;fit?:number|null;fee?:number|null;tuition?:number|null;living?:number|null;grants?:number|null;subjects?:string[];
};
export type Atlas = {
  cities: Record<string, [number, number, string]>;
  locations?: Record<string, [number, number, string]>;
};

// Share only the two public map resources in this tab. A rejected fetch is
// evicted immediately. Closing one map must not cancel another map's load.
function resource<T>(url: string, ttl: number) {
  const cache = new AsyncTtlCache<string, T>(ttl, 1);
  return () =>
    cache.getOrCreate(url, async () => {
      const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
      if (!res.ok) throw new Error("Map data unavailable");
      return (await res.json()) as T;
    });
}

export const locations = resource<Atlas>("/campus-atlas.json", 15 * 60_000);
export const schools = resource<{ schools: School[] }>("/api/universities?view=atlas", 45_000);

export function startMap(full: boolean) {
  // Start code and data together only once the viewer actually needs them.
  void import("leaflet").catch(() => {});
  void import("./GeoMap").catch(() => {});
  void locations().catch(() => {});
  if (full) void schools().catch(() => {});
}

export function useMapData<T>(load: () => Promise<T>, active = true) {
  const [data, setData] = useState<T | null>();
  useEffect(() => {
    if (!active) return;
    let mounted = true;
    let failed = false;
    const fetchMap = () => {
      failed = false;
      load().then(
        (value) => { if (mounted) setData(value); },
        () => { if (mounted) { failed = true; setData(null); } },
      );
    };
    const recover = () => { if (failed) fetchMap(); };
    window.addEventListener("online", recover);
    fetchMap();
    return () => {
      window.removeEventListener("online", recover);
      mounted = false;
    };
  }, [load, active]);
  return data;
}
