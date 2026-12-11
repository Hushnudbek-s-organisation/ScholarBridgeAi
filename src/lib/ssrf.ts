/**
 * SSRF guard for outbound fetches made on behalf of a user/admin (research
 * agent, web-search fallback, webhook previews).
 *
 * Server-side fetchers must never be pointed at the app's own network:
 * localhost, the cloud metadata endpoint (169.254.169.254), link-local or
 * private ranges. `assertSafeOutboundUrl` rejects those before any request is
 * made and is called on every URL the research agent follows.
 */

/** Hosts that must never be fetched, whatever they resolve to. */
const BLOCKED_HOSTS = new Set([
  "localhost",
  "metadata.google.internal",
  "metadata",
  "instance-data",
  "kubernetes.default.svc",
]);

/** Literal IP literals that are internal / reserved. */
function isInternalLiteralIp(hostname: string): boolean {
  // Strip IPv6 brackets.
  const host = hostname.replace(/^\[|\]$/g, "").toLowerCase();

  if (host.includes(":")) {
    // IPv6 (possibly compressed).
    if (host === "::" || host === "::1") return true;
    if (host.startsWith("fc") || host.startsWith("fd")) return true; // unique local
    if (host.startsWith("fe80")) return true; // link-local
    // IPv4-mapped addresses carry a plain IPv4 address in the last 32 bits, so
    // `::ffff:127.0.0.1` and `::ffff:169.254.169.254` are loopback and the cloud
    // metadata endpoint respectively — and both must be refused.
    //
    // The hex form matters: WHATWG URL parsing (what Node and every browser do)
    // NORMALISES `http://[::ffff:127.0.0.1]/` to the host `::ffff:7f00:1`, so a
    // check that only understands the dotted spelling never fires and the
    // address sails through as "safe" while still connecting to loopback.
    const mappedDotted = /::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(host);
    if (mappedDotted) return isInternalLiteralIp(mappedDotted[1]);
    const mappedHex = /::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(host);
    if (mappedHex) {
      const hi = parseInt(mappedHex[1], 16);
      const lo = parseInt(mappedHex[2], 16);
      const dotted = `${hi >>> 8}.${hi & 255}.${lo >>> 8}.${lo & 255}`;
      return isInternalLiteralIp(dotted);
    }
    return false;
  }

  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  if (a > 255 || b > 255) return false;
  if (a === 127) return true; // loopback
  if (a === 10) return true; // private
  if (a === 0) return true; // "this network"
  if (a === 169 && b === 254) return true; // link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // private
  if (a === 192 && b === 168) return true; // private
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a >= 224) return true; // multicast / reserved
  return false;
}

/**
 * True when a *resolved* IP address is private/loopback/link-local/reserved.
 * `unsafeOutboundReason` only sees the literal hostname, so a public domain
 * whose DNS answer is 127.0.0.1 (or a rebinding answer) would otherwise pass.
 * The official-source adapter resolves first and checks EVERY returned address.
 */
export function isInternalIpAddress(rawIp: string): boolean {
  const ip = String(rawIp ?? "").trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!ip) return true; // an empty answer is not proof of a public address
  // IPv4-mapped IPv6 such as ::ffff:169.254.169.254. DNS resolvers may
  // return either dotted form or canonical hexadecimal form (for example
  // ::ffff:7f00:1 for 127.0.0.1); classify the embedded IPv4 in both cases.
  const mappedDotted = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(ip);
  if (mappedDotted) return isInternalLiteralIp(mappedDotted[1]);
  const mappedHex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(ip);
  if (mappedHex) {
    const hi = parseInt(mappedHex[1], 16);
    const lo = parseInt(mappedHex[2], 16);
    const dotted = `${hi >>> 8}.${hi & 255}.${lo >>> 8}.${lo & 255}`;
    return isInternalLiteralIp(dotted);
  }
  if (ip.includes(":")) {
    if (ip === "::" || ip === "::1") return true;
    if (ip.startsWith("fc") || ip.startsWith("fd") || ip.startsWith("fe80")) return true;
    return false; // global unicast IPv6; literal special cases handled above
  }
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  if (!m) return true; // unparseable address → refuse, never allow
  const [a, b] = [Number(m[1]), Number(m[2])];
  if (a > 255 || b > 255) return true;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true;
  return false;
}

/** Refuse if any DNS answer is internal. Safe to call with an empty answer. */
export function assertPublicResolvedAddresses(addresses: { address: string }[]): void {
  if (!addresses.length) throw new Error("Refusing to fetch: DNS returned no addresses");
  for (const { address } of addresses) {
    if (isInternalIpAddress(address)) {
      throw new Error(`Refusing to fetch: DNS resolved to an internal/reserved address`);
    }
  }
}

/** Reason a URL must not be fetched, or null when it is safe to fetch. */
export function unsafeOutboundReason(rawUrl: string): string | null {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return "not a valid URL";
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return `protocol not allowed (${url.protocol})`;
  }
  const hostname = url.hostname.toLowerCase();
  if (!hostname) return "missing host";
  if (BLOCKED_HOSTS.has(hostname)) return `blocked host (${hostname})`;
  if (hostname.endsWith(".local") || hostname.endsWith(".internal")) {
    return `blocked host (${hostname})`;
  }
  if (isInternalLiteralIp(hostname)) return "internal/reserved IP address";
  // Decimal / hex encoded IPs (e.g. http://2130706433/) bypass dotted checks.
  if (/^\d+$/.test(hostname)) {
    const n = Number(hostname);
    if (Number.isFinite(n)) {
      const dotted = [
        (n >>> 24) & 255,
        (n >>> 16) & 255,
        (n >>> 8) & 255,
        n & 255,
      ].join(".");
      if (isInternalLiteralIp(dotted)) return "internal/reserved IP address";
    }
  }
  if (/^0x[0-9a-f]+$/i.test(hostname)) return "internal/reserved IP address";
  return null;
}

/** True when the URL is safe for a server-side fetch. */
export function isSafeOutboundUrl(rawUrl: string): boolean {
  return unsafeOutboundReason(rawUrl) === null;
}

/** Throw a descriptive Error for an unsafe URL (call sites that must abort). */
export function assertSafeOutboundUrl(rawUrl: string): URL {
  const reason = unsafeOutboundReason(rawUrl);
  if (reason) throw new Error(`Refusing to fetch ${rawUrl}: ${reason}`);
  return new URL(rawUrl);
}
