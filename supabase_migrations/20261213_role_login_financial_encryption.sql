-- Role-based SHG login + encrypted financial data.
--
-- Applies to both the web app and the Android APK. Run this once in the
-- Supabase SQL editor (or `supabase db push`) and then redeploy the
-- `join-group` Edge Function.
--
-- What this migration adds:
--   1. Hashed group PIN credentials (no plaintext PIN).
--   2. A per-group financial key used only by President/Treasurer/Sachiv.
--   3. Unique role login IDs and salted password hashes for the demo SHG.
--   4. Privileged-only write access to the sync stream.
--   5. Redaction of any previously uploaded plaintext financial fields.

-- ---------------------------------------------------------------------------
-- 1. Group PIN hash + financial key
-- ---------------------------------------------------------------------------
ALTER TABLE public.groups
  ADD COLUMN IF NOT EXISTS pin_salt TEXT,
  ADD COLUMN IF NOT EXISTS pin_hash TEXT,
  ADD COLUMN IF NOT EXISTS financial_key TEXT;

-- Make sure the demo SHG row exists before seeding its credentials.
INSERT INTO public.groups (id, name, village, meeting_day, weekly_saving, interest_rate, late_fine, max_loan_multiple, shg_code)
VALUES (1, 'सखी मंडल, जमशेदपुर', 'सुंदरनगर, पूर्वी सिंहभूम', 'Thursday', 100, 2, 10, 3, '123456')
ON CONFLICT (id) DO NOTHING;

DO $$
DECLARE
  group_sequence TEXT := pg_get_serial_sequence('public.groups', 'id');
  max_group_id BIGINT := (SELECT COALESCE(MAX(id), 1) FROM public.groups);
BEGIN
  IF group_sequence IS NOT NULL THEN
    PERFORM setval(group_sequence, GREATEST(max_group_id, 1));
  END IF;
END
$$;

-- Demo group PIN: 123456 (stored as salted SHA-256, never plaintext).
UPDATE public.groups
SET
  shg_code = COALESCE(shg_code, '123456'),
  pin_salt = 'sakhinidhi:group-pin:v1',
  pin_hash = 'a8816eb9322bfe790e0a9789417e5c6230fe5add8a608849cc5f1affada17e75',
  financial_key = COALESCE(financial_key, '34cd01b5d0348fdd538b4989d026a158b1199bd7d5e4df287ad7dd2da4ba7789'),
  pin = NULL
WHERE id = 1;

-- ---------------------------------------------------------------------------
-- 2. Role login credentials (President / Treasurer / Sachiv)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.group_role_credentials (
  group_id BIGINT NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('president', 'treasurer', 'sachiv')),
  login_id TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (group_id, role)
);

CREATE UNIQUE INDEX IF NOT EXISTS group_role_credentials_login_unique
  ON public.group_role_credentials (group_id, lower(login_id));

ALTER TABLE public.group_role_credentials ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.group_role_credentials FROM anon, authenticated;
GRANT ALL ON public.group_role_credentials TO service_role;

-- Demo credentials:
--   President  PRES-1001    President@2026
--   Treasurer  TREAS-1002   Treasurer@2026
--   Sachiv     SACHIV-1003  Sachiv@2026
INSERT INTO public.group_role_credentials
  (group_id, role, login_id, password_salt, password_hash, active)
VALUES
  (1, 'president', 'PRES-1001', 'sakhinidhi:president:v1',
   'd3cef869868fda5203857d7a5f6306a16f56877e9d60e258fe4d7c956ae9dc63', TRUE),
  (1, 'treasurer', 'TREAS-1002', 'sakhinidhi:treasurer:v1',
   '93cf8d72cc46a9ce259d2673957947b35aa4c391d977b5ec66b25ab579ab47e8', TRUE),
  (1, 'sachiv', 'SACHIV-1003', 'sakhinidhi:sachiv:v1',
   '8e4a426ebc45cce311454822c554505de2bc0405f5b88a4ce80a4189bf9fba05', TRUE)
ON CONFLICT (group_id, role) DO UPDATE
SET login_id = EXCLUDED.login_id,
    password_salt = EXCLUDED.password_salt,
    password_hash = EXCLUDED.password_hash,
    active = EXCLUDED.active;

-- ---------------------------------------------------------------------------
-- 3. Memberships: default normal member, privileged roles are explicit
-- ---------------------------------------------------------------------------
ALTER TABLE IF EXISTS public.group_memberships
  ALTER COLUMN role SET DEFAULT 'member';

-- Earlier builds defaulted every membership to 'treasurer'. Reset those
-- unverified legacy memberships to normal member; the next role login upgrades
-- the membership after the role ID and password are verified.
UPDATE public.group_memberships
SET role = 'member'
WHERE role IS DISTINCT FROM 'member';

-- ---------------------------------------------------------------------------
-- 4. Normal members may write non-financial sync tables. Only
--    President/Treasurer/Sachiv may write member records (which carry the
--    encrypted CKYC / Aadhaar / account data).
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS sync_records_insert_member_group ON public.sync_records;
CREATE POLICY sync_records_insert_member_group
  ON public.sync_records
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.group_memberships AS membership
      WHERE membership.user_id = (SELECT auth.uid())
        AND membership.group_id = sync_records.group_id
        AND (
          membership.role IN ('president', 'treasurer', 'sachiv')
          OR sync_records.table_name <> 'members'
        )
    )
  );

DROP POLICY IF EXISTS sync_records_update_member_group ON public.sync_records;
CREATE POLICY sync_records_update_member_group
  ON public.sync_records
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.group_memberships AS membership
      WHERE membership.user_id = (SELECT auth.uid())
        AND membership.group_id = sync_records.group_id
        AND (
          membership.role IN ('president', 'treasurer', 'sachiv')
          OR sync_records.table_name <> 'members'
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.group_memberships AS membership
      WHERE membership.user_id = (SELECT auth.uid())
        AND membership.group_id = sync_records.group_id
        AND (
          membership.role IN ('president', 'treasurer', 'sachiv')
          OR sync_records.table_name <> 'members'
        )
    )
  );

-- ---------------------------------------------------------------------------
-- 5. Defence in depth: the database itself refuses to store plaintext
--    financial values. Client ciphertext envelopes (`enc:v1:...`) survive;
--    any plaintext financial key is stripped from the payload.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.strip_plaintext_financial_payload()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  sensitive_field TEXT;
  field_value TEXT;
BEGIN
  IF NEW.table_name <> 'members' OR NEW.payload IS NULL THEN
    RETURN NEW;
  END IF;

  FOREACH sensitive_field IN ARRAY ARRAY[
    'aadhaar_number', 'pan_number', 'account_number', 'ckyc_number',
    'bank_name', 'ifsc_code', 'photo_doc', 'aadhaar_doc', 'pan_doc',
    'signature_doc', 'bank_passbook_doc'
  ]
  LOOP
    field_value := NEW.payload ->> sensitive_field;
    IF field_value IS NOT NULL AND field_value NOT LIKE 'enc:v1:%' THEN
      NEW.payload := NEW.payload - sensitive_field;
    END IF;
  END LOOP;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS sync_records_strip_plaintext_financials ON public.sync_records;
CREATE TRIGGER sync_records_strip_plaintext_financials
  BEFORE INSERT OR UPDATE ON public.sync_records
  FOR EACH ROW
  EXECUTE FUNCTION public.strip_plaintext_financial_payload();

-- ---------------------------------------------------------------------------
-- 6. Remove legacy plaintext financial fields already present in the cloud.
--    Ciphertext envelopes (enc:v1:...) are preserved so privileged devices can
--    still decrypt them. Re-run is idempotent.
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  sensitive_field TEXT;
BEGIN
  FOREACH sensitive_field IN ARRAY ARRAY[
    'aadhaar_number', 'pan_number', 'account_number', 'ckyc_number',
    'bank_name', 'ifsc_code', 'photo_doc', 'aadhaar_doc', 'pan_doc',
    'signature_doc', 'bank_passbook_doc'
  ]
  LOOP
    EXECUTE format(
      'UPDATE public.sync_records
         SET payload = payload - %L
       WHERE table_name = ''members''
         AND payload ? %L
         AND COALESCE(left(payload ->> %L, 7), '''') <> ''enc:v1:''',
      sensitive_field, sensitive_field, sensitive_field
    );
    EXECUTE format(
      'UPDATE public.sync_records
         SET payload = payload - %L
       WHERE table_name = ''members'' AND payload ? %L',
      sensitive_field || '_hash', sensitive_field || '_hash'
    );
  END LOOP;
END
$$;
