// Local examples shared between the initial HTML and interactive sliders.
export const PRESETS = {
  aziza: { gpa: 4.8, ielts: 7.5, budget: 8 },
  jasur: { gpa: 4.5, ielts: 7.0, budget: 0 },
  madina: { gpa: 4.9, ielts: 8.0, budget: 15 }
};

const CATALOGUE_PROGRAMMES: Array<{
  name: string; subKey: string; minGpa: number; minIelts: number;
  cost: number; isFullGrant?: boolean; badgeType: string;
}> = [
  {
    name: "Alpine Institute",
    subKey: 'match_informatics',
    minGpa: 4.3, minIelts: 6.5, cost: 2, badgeType: "emerald"
  },
  {
    name: "Danube Scholarship",
    subKey: 'match_scholarship_example',
    minGpa: 4.0, minIelts: 6.0, cost: 0, isFullGrant: true, badgeType: "gold"
  },
  {
    name: "Helvetia Tech",
    subKey: 'match_computer_science',
    minGpa: 4.7, minIelts: 7.5, cost: 4, badgeType: "cyan"
  },
  {
    name: "Seoul Science Fellowship",
    subKey: 'match_ai_computing',
    minGpa: 4.4, minIelts: 6.5, cost: 0, isFullGrant: true, badgeType: "gold"
  },
  {
    name: "Pacific Computing College",
    subKey: 'match_computing',
    minGpa: 4.8, minIelts: 7.5, cost: 12, badgeType: "emerald"
  }
];

export function calculateFit(
  { gpa, ielts, budget }: typeof PRESETS.aziza,
  dict: Record<string, string | string[]>,
) {
  const budgetLabel = budget === 0 ? dict.budget_zero : `≤ $${budget}k/${dict.budget_unit}`;
  const gpaNorm = Math.min(1, Math.max(0, (gpa - 3.0) / 2.0));
  const ieltsNorm = Math.min(1, Math.max(0, (ielts - 5.0) / 3.5));
  const budgetBonus = budget >= 12 ? 0.14 : budget >= 6 ? 0.115 : 0.09;
  const overallFit = Math.min(98, Math.max(70, Math.round((gpaNorm * 0.50 + ieltsNorm * 0.495 + budgetBonus) * 100)));

  const scored = CATALOGUE_PROGRAMMES.map((p) => {
    let score = 86 + Math.round((gpa - p.minGpa) * 14) + Math.round((ielts - p.minIelts) * 8);
    if (budget < p.cost) score -= 14;
    return { ...p, fit: Math.min(97, Math.max(72, score)) };
  }).sort((a, b) => b.fit - a.fit).slice(0, 3);

  const rows = scored.map((item) => {
    const badgeLabel = item.isFullGrant ? `${dict.match_grant_badge} · ${item.fit}%` : `${item.fit}% ${dict.match_fit_suffix}`;
    const badgeStyle = item.badgeType === "gold"
      ? "background:var(--gold-soft);color:var(--gold);border:1px solid rgba(245,208,138,0.35)"
      : item.badgeType === "cyan"
        ? "background:var(--accent-soft);color:var(--accent);border:1px solid rgba(56,189,248,0.35)"
        : "background:var(--emerald-soft);color:var(--emerald);border:1px solid rgba(52,211,153,0.35)";
    const subText = budget < item.cost
      ? `${dict[item.subKey]} · ${dict.match_over_budget}`
      : dict[item.subKey];
    return `
      <div class="match-row">
        <div>
          <span class="match-row__title">${item.name}</span>
          <span class="match-row__sub">${subText}</span>
        </div>
        <span class="match-badge" style="${badgeStyle}">${badgeLabel}</span>
      </div>
    `;
  }).join("");
  return { overallFit, budgetLabel: String(budgetLabel), rows };
}
