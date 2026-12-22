/** A web client ID is public. Never use an OAuth secret in the browser. */
export function googleClientId(): string | null {
  const id = process.env.GOOGLE_CLIENT_ID?.trim();
  return id && /^[0-9]+-[a-z0-9_-]+\.apps\.googleusercontent\.com$/i.test(id) ? id : null;
}

export interface GoogleSignup {
  proof: string;
  email: string;
  name: string;
}
