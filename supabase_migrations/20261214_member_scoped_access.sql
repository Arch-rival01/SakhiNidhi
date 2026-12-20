-- Bind normal-member sessions to one roster record and enforce that scope in RLS.
-- Apply after 20261213_role_login_financial_encryption.sql, then redeploy join-group.

ALTER TABLE public.group_memberships
  ADD COLUMN IF NOT EXISTS member_sync_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS group_memberships_member_sync_id_unique
  ON public.group_memberships (group_id, member_sync_id)
  WHERE member_sync_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.member_credentials (
  group_id BIGINT NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  member_sync_id TEXT NOT NULL,
  pin_salt TEXT NOT NULL,
  pin_hash TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (group_id, member_sync_id)
);

ALTER TABLE public.member_credentials ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.member_credentials FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.member_credentials TO service_role;

CREATE OR REPLACE FUNCTION public.has_active_member_credential(
  p_group_id BIGINT,
  p_member_sync_id TEXT
)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.group_memberships AS membership
    JOIN public.member_credentials AS credential
      ON credential.group_id = membership.group_id
     AND credential.member_sync_id = membership.member_sync_id
    WHERE membership.user_id = (SELECT auth.uid())
      AND membership.group_id = p_group_id
      AND membership.member_sync_id = p_member_sync_id
      AND membership.role = 'member'
      AND credential.active
  );
$$;
REVOKE ALL ON FUNCTION public.has_active_member_credential(BIGINT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_active_member_credential(BIGINT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.check_shg_member_access(p_group_id BIGINT)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.group_memberships AS membership
    WHERE membership.user_id = (SELECT auth.uid())
      AND membership.group_id = p_group_id
      AND (
        membership.role IN ('president', 'treasurer', 'sachiv')
        OR (
          membership.role = 'member'
          AND public.has_active_member_credential(membership.group_id, membership.member_sync_id)
        )
      )
  );
$$;
REVOKE ALL ON FUNCTION public.check_shg_member_access(BIGINT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_shg_member_access(BIGINT) TO authenticated;

CREATE TABLE IF NOT EXISTS public.member_roster (
  group_id BIGINT NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  sync_id TEXT NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'सदस्य',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (group_id, sync_id)
);

ALTER TABLE public.member_roster ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.member_roster FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.member_roster TO authenticated;

DROP POLICY IF EXISTS member_roster_read_group ON public.member_roster;
CREATE POLICY member_roster_read_group
  ON public.member_roster
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.group_memberships AS membership
      WHERE membership.user_id = (SELECT auth.uid())
        AND membership.group_id = member_roster.group_id
        AND (
          membership.role <> 'member'
          OR public.has_active_member_credential(membership.group_id, membership.member_sync_id)
        )
    )
  );

CREATE OR REPLACE FUNCTION public.sync_member_roster()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.table_name = 'members' THEN
      DELETE FROM public.member_roster
      WHERE group_id = OLD.group_id AND sync_id = OLD.sync_id;
    END IF;
    RETURN OLD;
  END IF;

  IF NEW.table_name <> 'members' THEN
    RETURN NEW;
  END IF;

  IF COALESCE((NEW.payload ->> '_deleted')::BOOLEAN, FALSE) THEN
    DELETE FROM public.member_roster
    WHERE group_id = NEW.group_id AND sync_id = NEW.sync_id;
    RETURN NEW;
  END IF;

  INSERT INTO public.member_roster (group_id, sync_id, name, role, active, updated_at)
  VALUES (
    NEW.group_id,
    NEW.sync_id,
    COALESCE(NULLIF(NEW.payload ->> 'name', ''), 'Member'),
    COALESCE(NULLIF(NEW.payload ->> 'role', ''), 'सदस्य'),
    COALESCE((NEW.payload ->> 'active')::BOOLEAN, TRUE),
    NEW.updated_at
  )
  ON CONFLICT (group_id, sync_id) DO UPDATE
  SET name = EXCLUDED.name,
      role = EXCLUDED.role,
      active = EXCLUDED.active,
      updated_at = EXCLUDED.updated_at;

  IF NEW.payload ->> 'active' = 'false' THEN
    UPDATE public.member_credentials
    SET active = FALSE, updated_at = NOW()
    WHERE group_id = NEW.group_id AND member_sync_id = NEW.sync_id;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS sync_records_member_roster ON public.sync_records;
CREATE TRIGGER sync_records_member_roster
  AFTER INSERT OR UPDATE OR DELETE ON public.sync_records
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_member_roster();

INSERT INTO public.member_roster (group_id, sync_id, name, role, active, updated_at)
SELECT
  group_id,
  sync_id,
  COALESCE(NULLIF(payload ->> 'name', ''), 'Member'),
  COALESCE(NULLIF(payload ->> 'role', ''), 'सदस्य'),
  COALESCE((payload ->> 'active')::BOOLEAN, TRUE),
  updated_at
FROM public.sync_records
WHERE table_name = 'members'
  AND NOT COALESCE((payload ->> '_deleted')::BOOLEAN, FALSE)
ON CONFLICT (group_id, sync_id) DO UPDATE
SET name = EXCLUDED.name,
    role = EXCLUDED.role,
    active = EXCLUDED.active,
    updated_at = EXCLUDED.updated_at;

DROP POLICY IF EXISTS sync_records_read_member_group ON public.sync_records;
CREATE POLICY sync_records_read_member_group
  ON public.sync_records
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.group_memberships AS membership
      WHERE membership.user_id = (SELECT auth.uid())
        AND membership.group_id = sync_records.group_id
        AND (
          membership.role IN ('president', 'treasurer', 'sachiv')
          OR (
            membership.role = 'member'
            AND membership.member_sync_id IS NOT NULL
            AND public.has_active_member_credential(membership.group_id, membership.member_sync_id)
            AND (
              sync_records.table_name IN ('groups', 'meetings')
              OR (
                sync_records.table_name = 'members'
                AND sync_records.sync_id = membership.member_sync_id
              )
              OR (
                sync_records.table_name IN ('attendance', 'savings', 'loans', 'repayments', 'fines')
                AND sync_records.refs ->> 'memberId' = membership.member_sync_id
              )
            )
          )
        )
    )
  );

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
          (
            membership.role IN ('president', 'treasurer', 'sachiv')
            AND (sync_records.table_name <> 'members' OR membership.role = 'president')
          )
          OR (
            membership.role = 'member'
            AND membership.member_sync_id IS NOT NULL
            AND sync_records.table_name IN ('attendance', 'savings', 'loans', 'repayments', 'fines')
            AND sync_records.refs ->> 'memberId' = membership.member_sync_id
            AND public.has_active_member_credential(membership.group_id, membership.member_sync_id)
          )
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
          (
            membership.role IN ('president', 'treasurer', 'sachiv')
            AND (
              sync_records.table_name <> 'members'
              OR membership.role = 'president'
              OR sync_records.payload ->> 'active' IS DISTINCT FROM 'false'
            )
          )
          OR (
            membership.role = 'member'
            AND membership.member_sync_id IS NOT NULL
            AND sync_records.table_name IN ('attendance', 'savings', 'loans', 'repayments', 'fines')
            AND sync_records.refs ->> 'memberId' = membership.member_sync_id
            AND public.has_active_member_credential(membership.group_id, membership.member_sync_id)
          )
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
          (
            membership.role IN ('president', 'treasurer', 'sachiv')
            AND (
              sync_records.table_name <> 'members'
              OR membership.role = 'president'
              OR sync_records.payload ->> 'active' IS DISTINCT FROM 'false'
            )
          )
          OR (
            membership.role = 'member'
            AND membership.member_sync_id IS NOT NULL
            AND sync_records.table_name IN ('attendance', 'savings', 'loans', 'repayments', 'fines')
            AND sync_records.refs ->> 'memberId' = membership.member_sync_id
            AND public.has_active_member_credential(membership.group_id, membership.member_sync_id)
          )
        )
    )
  );
