/** Both the post-auth read and the mounted dashboard use the same cache key.
 * A profile edit must still force a fresh request within the tab's GET TTL. */
export function dashboardUrl(profileId: number, profileVersion?: string | null) {
  const version = profileVersion ? `&v=${encodeURIComponent(profileVersion)}` : "";
  return `/api/dashboard?profileId=${profileId}${version}`;
}
