import { readFileSync } from "node:fs";
import { join } from "node:path";
import { codeMessage } from "../src/lib/codeMessage";
import { buildResetEmail, resetLinkFor } from "../src/lib/passwordReset";

/** Produce a deployable Apps Script with a public verifier and exactly six
 * permitted messages. The script source never contains the delivery key. */
export function accountMailSource(origin: string, digest: string): string {
  if (!/^[a-f0-9]{64}$/.test(digest)) throw Error("Expected the SHA-256 digest of the delivery key");
  if (new URL(origin).origin !== origin || !origin.startsWith("https://")) throw Error("Expected the public HTTPS origin");
  const token = "X".repeat(43);
  const link = resetLinkFor(origin, token)!;
  const templates = ["en", "uz", "ru"].flatMap(locale => {
    const code = codeMessage("{value}", locale);
    const reset = buildResetEmail({ link, locale, appName: "ScholarBridge" });
    return [
      { ...code, code: true },
      { subject: reset.subject, text: reset.text.replace(token, "{value}"), code: false },
    ];
  });
  return readFileSync(join(__dirname, "account-mail.gs"), "utf8")
    .replace("REPLACE_KEY_DIGEST", digest)
    .replace("/* TEMPLATES */ []", () => JSON.stringify(templates, null, 2));
}

if (require.main === module) {
  process.stdout.write(accountMailSource(process.argv[2], process.argv[3]));
}
