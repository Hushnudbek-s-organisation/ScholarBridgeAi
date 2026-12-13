# Student guidance and campus release

The dashboard offers one next action. The search palette also finds the seven tasks in studentTools by their labels or keywords. Existing destinations stay in place. The following is a scope and verification guide, including the parts that still depend on external data or a reviewed integration.

| Request | Where to find it | Scope and limits |
| --- | --- | --- |
| 1–3, 6, 9–11 | University map, select a campus, then 3D · Nearby | USGS aerial tiles for US campuses, NASA overview and OSM streets. A link opens other aerial views. Site icons fall back to initials. Overpass runs on demand for campus points. Extrusion assumes heights where missing. Only matched mapped boundaries can show. No worldwide HD guarantee. |
| 4–5, 7–8, 12–15 | Map filters and selection card | Costs are USD, confirmed living estimates colour the map, award counts exclude closed awards. Filters do not infer missing costs or individual eligibility. Distances are straight line with an illustrative 40 km/h time. Open the directions link to check actual travel. Address search is restricted to the catalogue. Camera and filters stay in profile-scoped browser storage. |
| 16–23, 25 | Explorer, settings and admin performance | Reuse catalogue warmup, revision invalidation and navigation prefetch. First render the small atlas, then fetch details. Reconnect retries discovery reads. Lite images are optional. Query and route timings are in-process diagnostics, not permanent analytics. Validate latency under production load before claiming an improvement. |
| 24 | GitHub Actions, Supabase schema verify | Separate post-merge read-only workflow. An invalid database credential requires a repository secret update. Never commit a pooler password. No schema mutation in this release. |
| 26–35 | Dashboard, search, study screens, comparison and Back | Keep the existing journey and resume controls. Add a goal-specific shortcut, focus toggle, searchable tasks, recovery states, comparison bars and recent explorer state. Use the existing modal, controls, light and dark themes. |
| 36–45 | My next step, profile, goals, weekly report | Existing onboarding, recommendations, readiness and weekly activity combine with a profile input checklist and a rolling suggested plan. Dates are suggestions. Use the actual programme deadlines. The input count is not a predicted acceptance probability. |
| 46–60 | Start with my budget, financial plan, fee waivers, awards and courses | Search by verified costs or browse sourced full funding independently of missing school prices. Family gap, pre-departure extras, exchange rate and possible additional awards are scenarios. Stacking and renewal depend on written terms. Check those with the issuer. |
| 61–75 | Forms and documents, application workspace, vault, requirements, essays | Reuse application checklists, documents and references. English screenshot OCR runs locally. Compare labelled names, birth dates and grades. Receipt clues and draft explanations cannot confirm an external submission. There is no automatic filing, portal login or certified translation. |
| 76–85 | Explore my story, essay studio and profile activities | Interview, export, feedback, project prompt and evidence tracker. Compare pasted texts for labelled discrepancies. Do not treat the check as complete detection of factual contradictions. |
| 86–95 | Offer and aid, offers, visa, departure and first month | Extract offer lines locally. Optional draft appeal and review. Existing offer and visa screens remain the decision record. Housing is a map search and checklist, not live availability. |
| 96–110 | Local education and family, community, check a suspicious offer, settings | Use an explicit grade lookup and credit weights, a supplied minimum duration, and a link to the institution policy. No automated policy validation. Regional funding search matches country mentions. Extra languages are for consultation replies only. Existing family sharing remains permissioned. Community stories require moderation. Offline downloads are local. Scam signals cannot prove authenticity. |
| 111–120 | Scholly, weekly report, official references and guidance | Reuse permissioned memory, page context, confirmations and weekly reports. Keep recent messages and opted-in relevant fields compact. Local reference answers cover reviewed FAQs and unambiguous tuition requests. Escalation links depend on available mentor services. |

## Operating boundaries

- No subscription prices, paid plans, API credentials or database schema were changed.
- Ordinary Google speaking turns can use Flash-Lite with the default Google configuration. Explicit model and provider choices still apply. Interview and detailed review use the existing higher-capability path.
- New practice voice uses the device by default. Review provider audience terms, privacy, pricing and budgets before opting into GEMINI_PRACTICE_TTS_ENABLED. The Gemini Developer API has restrictions for services likely to be accessed by minors. The existing visa speech configuration is separate.
- Metering prefers returned token counts. The PCM fallback estimates cost from duration. Rates in speechCost are estimates for standard pricing, including a scheduled January 2027 change.
- No private questions or personal replies enter the shared FAQ cache. Local plan downloads may include personal information. Remove private details before choosing to submit text to a model.

## Verification

Run `npx tsx scripts/check-connected-journey.ts`, `npx tsx scripts/check-campus-speaking.ts`, `npm run typecheck`, `npm run audit:ui`, `npm run test:responsive` and `npm run test:dark`. Check the pull request workflows and confirm the deployed commit separately. No paid audio or AI call is required for these checks.
