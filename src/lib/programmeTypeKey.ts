export function programmeTypeKey(degree?: string | null) {
  switch (degree?.trim().toLowerCase()) {
    case "joint degree": return "guide.joint";
    case "minor": return "guide.minor";
    case "phd minor": return "guide.phdMinor";
    case "interdisciplinary honors": return "guide.honors";
    case "engineer": return "guide.engineer";
    default: return null;
  }
}
