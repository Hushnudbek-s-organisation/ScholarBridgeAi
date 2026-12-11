/**
 * The ScholarBridge website this mobile app opens by default.
 *
 * The Android app is a window onto the hosted ScholarBridge site: it opens
 * this address over the internet and keeps nothing locally, so the account and
 * every record are the site's own — the same ones the desktop app and the
 * browser show.
 *
 * To ship a build that opens a different deployment (a fork, a staging site):
 *
 *   SCHOLARBRIDGE_DEFAULT_SERVER=https://your-domain.example node scripts/build-mobile.mjs
 *
 * A user can always change the address inside the app (Change server) — the
 * value is not a secret, it is the app's public address, like a bookmark.
 */
export const DEFAULT_SERVER_URL = "https://scholarbridgeai-9bmd.onrender.com";
