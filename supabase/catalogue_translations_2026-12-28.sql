-- Cached translations of public catalogue sentences. This is not a glossary
-- of user content. A different English source always produces a new key.
CREATE TABLE IF NOT EXISTS public.catalogue_translations (
  source_hash text PRIMARY KEY CHECK (source_hash ~ '^[0-9a-f]{64}$'),
  uz text,
  ru text,
  en text,
  updated_at timestamp NOT NULL DEFAULT now(),
  CHECK (uz IS NOT NULL OR ru IS NOT NULL OR en IS NOT NULL),
  CHECK (en IS NULL OR length(en) BETWEEN 1 AND 20000),
  CHECK (uz IS NULL OR length(uz) BETWEEN 1 AND 20000),
  CHECK (ru IS NULL OR length(ru) BETWEEN 1 AND 20000)
);
ALTER TABLE public.catalogue_translations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.catalogue_translations FROM PUBLIC;
-- Plain Postgres test databases do not have the Supabase API roles.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE public.catalogue_translations FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE public.catalogue_translations FROM authenticated;
  END IF;
END $$;
