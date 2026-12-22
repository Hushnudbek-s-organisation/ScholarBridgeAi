-- ScholarBridge Google sign-in and email verification, additive and idempotent.
-- Apply as the app database owner. Keep this schema out of the Data API.
-- Nothing is added to the student profile projection.
BEGIN;
CREATE SCHEMA IF NOT EXISTS scholarbridge_auth;
REVOKE ALL ON SCHEMA scholarbridge_auth FROM PUBLIC;

CREATE TABLE IF NOT EXISTS scholarbridge_auth.google_identities (
  subject text PRIMARY KEY CHECK (length(subject) BETWEEN 1 AND 255),
  profile_id integer NOT NULL UNIQUE REFERENCES public.student_profiles(id) ON DELETE CASCADE,
  linked_at timestamptz NOT NULL DEFAULT now()
);

-- An unverified challenge has no identity data. Only the server can promote
-- it to a short-lived proof for registration or explicit password linking.
CREATE TABLE IF NOT EXISTS scholarbridge_auth.google_flows (
  id text PRIMARY KEY,
  browser_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  subject text,
  email text,
  link_profile_id integer REFERENCES public.student_profiles(id) ON DELETE CASCADE,
  CHECK ((subject IS NULL) = (email IS NULL)),
  CHECK (subject IS NOT NULL OR link_profile_id IS NULL)
);
CREATE INDEX IF NOT EXISTS google_flows_expiry_idx ON scholarbridge_auth.google_flows(expires_at);
CREATE INDEX IF NOT EXISTS google_flows_profile_idx ON scholarbridge_auth.google_flows(link_profile_id)
  WHERE link_profile_id IS NOT NULL;

REVOKE ALL ON scholarbridge_auth.google_identities, scholarbridge_auth.google_flows FROM PUBLIC;
ALTER TABLE scholarbridge_auth.google_identities ENABLE ROW LEVEL SECURITY;
ALTER TABLE scholarbridge_auth.google_flows ENABLE ROW LEVEL SECURITY;

-- Store a keyed digest of the email and code, never the digits or password.
-- An address has at most one live challenge. Resending replaces that row.
CREATE TABLE IF NOT EXISTS scholarbridge_auth.email_challenges (
  email_key text PRIMARY KEY,
  request_id text NOT NULL UNIQUE,
  code_hash text,
  proof_hash text,
  attempts_left integer NOT NULL DEFAULT 5 CHECK (attempts_left BETWEEN 0 AND 5),
  sent_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  CHECK (code_hash IS NULL OR proof_hash IS NULL)
);
CREATE INDEX IF NOT EXISTS email_challenges_expiry_idx ON scholarbridge_auth.email_challenges(expires_at);
ALTER TABLE scholarbridge_auth.email_challenges ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON scholarbridge_auth.email_challenges FROM PUBLIC;
DO $$
DECLARE
  client_role text;
BEGIN
  FOREACH client_role IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = client_role) THEN
      EXECUTE format('REVOKE ALL ON SCHEMA scholarbridge_auth FROM %I', client_role);
      EXECUTE format('REVOKE ALL ON scholarbridge_auth.google_identities, scholarbridge_auth.google_flows, scholarbridge_auth.email_challenges FROM %I', client_role);
    END IF;
  END LOOP;
END $$;
COMMIT;
