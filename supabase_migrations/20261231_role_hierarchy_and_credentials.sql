-- Role hierarchy & credential management:
--   * President can add/manage Treasurer, Sachiv, and Members (and set Treasurer/Sachiv logins & Member PINs).
--   * Treasurer can add/manage Sachiv and Members (and set Sachiv login & Member PINs).
--   * Sachiv can add/manage normal Members (and set Member PINs).
--   * Ensures demo group (id = 1) has active President, Treasurer, and Sachiv credentials.

-- 1. Ensure demo SHG role credentials exist and are active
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
    active = TRUE;

-- 2. Allow President, Treasurer, and Sachiv to insert/update members in sync_records
--    (while normal members can still only update their own unverified CKYC record).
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
          OR (
            membership.role = 'member'
            AND membership.member_sync_id IS NOT NULL
            AND public.has_active_member_credential(membership.group_id, membership.member_sync_id)
            AND (
              (
                sync_records.table_name IN ('attendance', 'savings', 'loans', 'repayments', 'fines')
                AND sync_records.refs ->> 'memberId' = membership.member_sync_id
              )
              OR (
                sync_records.table_name = 'members'
                AND sync_records.sync_id = membership.member_sync_id
                AND NOT COALESCE((sync_records.payload ->> 'is_sachiv_verified')::BOOLEAN, FALSE)
                AND COALESCE(sync_records.payload ->> 'ckyc_status', 'pending') <> 'verified'
              )
            )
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
          membership.role IN ('president', 'treasurer', 'sachiv')
          OR (
            membership.role = 'member'
            AND membership.member_sync_id IS NOT NULL
            AND public.has_active_member_credential(membership.group_id, membership.member_sync_id)
            AND (
              (
                sync_records.table_name IN ('attendance', 'savings', 'loans', 'repayments', 'fines')
                AND sync_records.refs ->> 'memberId' = membership.member_sync_id
              )
              OR (
                sync_records.table_name = 'members'
                AND sync_records.sync_id = membership.member_sync_id
              )
            )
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
          membership.role IN ('president', 'treasurer', 'sachiv')
          OR (
            membership.role = 'member'
            AND membership.member_sync_id IS NOT NULL
            AND public.has_active_member_credential(membership.group_id, membership.member_sync_id)
            AND (
              (
                sync_records.table_name IN ('attendance', 'savings', 'loans', 'repayments', 'fines')
                AND sync_records.refs ->> 'memberId' = membership.member_sync_id
              )
              OR (
                sync_records.table_name = 'members'
                AND sync_records.sync_id = membership.member_sync_id
                AND NOT COALESCE((sync_records.payload ->> 'is_sachiv_verified')::BOOLEAN, FALSE)
                AND COALESCE(sync_records.payload ->> 'ckyc_status', 'pending') <> 'verified'
              )
            )
          )
        )
    )
  );

-- 3. Allow President, Treasurer, and Sachiv to maintain member_roster
DROP POLICY IF EXISTS member_roster_insert_president ON public.member_roster;
CREATE POLICY member_roster_insert_president
  ON public.member_roster
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.group_memberships AS membership
      WHERE membership.user_id = (SELECT auth.uid())
        AND membership.group_id = member_roster.group_id
        AND membership.role IN ('president', 'treasurer', 'sachiv')
    )
  );

DROP POLICY IF EXISTS member_roster_update_president ON public.member_roster;
CREATE POLICY member_roster_update_president
  ON public.member_roster
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.group_memberships AS membership
      WHERE membership.user_id = (SELECT auth.uid())
        AND membership.group_id = member_roster.group_id
        AND membership.role IN ('president', 'treasurer', 'sachiv')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.group_memberships AS membership
      WHERE membership.user_id = (SELECT auth.uid())
        AND membership.group_id = member_roster.group_id
        AND membership.role IN ('president', 'treasurer', 'sachiv')
    )
  );

DROP POLICY IF EXISTS member_roster_delete_president ON public.member_roster;
CREATE POLICY member_roster_delete_president
  ON public.member_roster
  FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.group_memberships AS membership
      WHERE membership.user_id = (SELECT auth.uid())
        AND membership.group_id = member_roster.group_id
        AND membership.role IN ('president', 'treasurer', 'sachiv')
    )
  );
