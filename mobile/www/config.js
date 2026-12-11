/**
 * Default ScholarBridge website for this Android build.
 *
 * The APK is a window onto the ScholarBridge site: it opens this address and
 * uses the site's own account/data (same as the browser and desktop app).
 * The session is remembered by the WebView, so sign-in is needed once.
 *
 * Source of truth: mobile/server-default.mjs (DEFAULT_SERVER_URL).
 * Override for a fork/staging build:
 *   SCHOLARBRIDGE_DEFAULT_SERVER=https://your-domain.example npm run mobile:apk
 *
 * A user can still change the address inside the app (Change server). The
 * value is not a secret — it is the app's public website address.
 */
window.SCHOLARBRIDGE_DEFAULT_SERVER = "https://scholarbridgeai-9bmd.onrender.com";
