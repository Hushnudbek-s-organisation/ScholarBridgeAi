import { resolveBranding } from "@/lib/branding";
import { publicCacheJson } from "@/lib/apiResponse";
import { DEFAULT_HIDDEN_NAV_ITEMS, parseHiddenNav } from "@/lib/navSections";
import { parseSectionHelp } from "@/lib/growth/defaults";

export const dynamic = "force-dynamic";

/**
 * GET /api/config/boot — the three session-independent configuration payloads
 * the app shell needs, in ONE request.
 *
 * Before this route the shell asked three times (`/api/config/branding`,
 * `/api/config/nav`, `/api/config/guide`) — three round trips on a mobile
 * connection before the navbar knew which sections to hide, and three database
 * reads of the same `app_config` table. The individual routes stay (they are
 * public, reviewed reads, and the admin screens use them to refresh one thing
 * at a time), but the boot path uses this one.
 *
 * No user data is involved: branding assets, hidden sidebar ids and intro copy.
 */
export async function GET() {
  const [logo, favicon, navRaw, guideRaw] = await import("@/lib/config")
    .then(({ getConfigValues }) => getConfigValues([
      "branding_logo_url", "branding_favicon_url", "nav_hidden_items", "section_help",
    ]))
    .catch(() => [undefined, undefined, null, null] as const);

  return publicCacheJson({
    branding: resolveBranding(logo, favicon),
    nav: { hidden: navRaw === null ? DEFAULT_HIDDEN_NAV_ITEMS : parseHiddenNav(navRaw) },
    guide: { help: parseSectionHelp(guideRaw) },
  });
}
