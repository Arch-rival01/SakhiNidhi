-- Allow normal members to upload/update ONLY their own CKYC member record
-- (never other members, and never self-marking ckyc_status = 'verified').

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
