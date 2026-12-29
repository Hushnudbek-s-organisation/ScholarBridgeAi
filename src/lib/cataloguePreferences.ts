import { supportsDegreeLevel } from "./degreeLevels";
import { subjectAffinity } from "./subjectAffinity";

/**
 * A field can recur across hundreds of schools, and in the filter, price
 * and deadline passes. Share its score only for this catalogue request.
 * Price and displayed programme can legitimately use different preferences.
 */
export function cataloguePreferences() {
  const levels = new Map<string, Map<string | null, boolean>>();
  const fits = new Map<string, Map<string, ReturnType<typeof subjectAffinity>>>();
  return {
    accepts(offered: string | null, degree?: string | null) {
      if (!degree || degree === "All") return true;
      let byLevel = levels.get(degree);
      if (!byLevel) levels.set(degree, byLevel = new Map());
      const known = byLevel.get(offered);
      if (known !== undefined) return known;
      const allowed = supportsDegreeLevel(offered, degree);
      byLevel.set(offered, allowed);
      return allowed;
    },
    fit(major: string, field: string) {
      let byField = fits.get(major);
      if (!byField) fits.set(major, byField = new Map());
      const known = byField.get(field);
      if (known) return known;
      const fit = subjectAffinity([major], field);
      byField.set(field, fit);
      return fit;
    },
  };
}
