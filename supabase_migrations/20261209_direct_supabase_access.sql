-- Allow authenticated SHG members to sync only their own group's records.
CREATE TABLE IF NOT EXISTS public.group_memberships (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  group_id BIGINT NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'treasurer',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, group_id)
);

ALTER TABLE public.group_memberships ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.group_memberships FROM anon, authenticated;
GRANT SELECT ON public.group_memberships TO authenticated;

DROP POLICY IF EXISTS group_memberships_read_self ON public.group_memberships;
CREATE POLICY group_memberships_read_self
  ON public.group_memberships
  FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid()));

ALTER TABLE public.sync_records ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sync_records FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.sync_records TO authenticated;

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
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.group_memberships AS membership
      WHERE membership.user_id = (SELECT auth.uid())
        AND membership.group_id = sync_records.group_id
    )
  );

-- Keep PIN attempts rate-limited without retaining raw IP addresses.
CREATE TABLE IF NOT EXISTS public.group_join_rate_limits (
  address_hash TEXT PRIMARY KEY,
  window_started_at TIMESTAMPTZ NOT NULL,
  attempt_count INTEGER NOT NULL CHECK (attempt_count > 0)
);
ALTER TABLE public.group_join_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.group_join_rate_limits FROM anon, authenticated;
GRANT ALL ON public.group_join_rate_limits TO service_role;

CREATE OR REPLACE FUNCTION public.consume_group_join_attempt(p_address_hash TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  current_window TIMESTAMPTZ := date_trunc('minute', NOW())
    - make_interval(mins => (EXTRACT(MINUTE FROM NOW())::INTEGER % 15));
  current_count INTEGER;
BEGIN
  INSERT INTO public.group_join_rate_limits (address_hash, window_started_at, attempt_count)
  VALUES (p_address_hash, current_window, 1)
  ON CONFLICT (address_hash) DO UPDATE
    SET window_started_at = CASE
          WHEN group_join_rate_limits.window_started_at < current_window THEN current_window
          ELSE group_join_rate_limits.window_started_at
        END,
        attempt_count = CASE
          WHEN group_join_rate_limits.window_started_at < current_window THEN 1
          ELSE group_join_rate_limits.attempt_count + 1
        END;

  SELECT attempt_count
  INTO current_count
  FROM public.group_join_rate_limits
  WHERE address_hash = p_address_hash;

  RETURN current_count <= 20;
END;
$$;
REVOKE ALL ON FUNCTION public.consume_group_join_attempt(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_group_join_attempt(TEXT) TO service_role;

CREATE OR REPLACE FUNCTION public.sync_server_time()
RETURNS TIMESTAMPTZ
LANGUAGE SQL
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT statement_timestamp();
$$;
REVOKE ALL ON FUNCTION public.sync_server_time() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sync_server_time() TO authenticated;
