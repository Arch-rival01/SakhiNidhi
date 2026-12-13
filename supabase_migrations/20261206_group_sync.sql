-- Additive, data-preserving storage for conflict-free cross-device sync.
-- Apply once in the Supabase SQL editor before deploying the updated clients.

ALTER TABLE public.groups
  ADD COLUMN IF NOT EXISTS shg_code TEXT;

UPDATE public.groups
SET shg_code = '123456'
WHERE id = 1 AND shg_code IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS groups_shg_code_unique
  ON public.groups (shg_code)
  WHERE shg_code IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.sync_records (
  group_id BIGINT NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  table_name TEXT NOT NULL CHECK (
    table_name IN ('groups', 'members', 'meetings', 'attendance', 'savings', 'fines', 'loans', 'repayments', 'audit_log')
  ),
  sync_id TEXT NOT NULL,
  payload JSONB NOT NULL,
  refs JSONB NOT NULL DEFAULT '{}'::JSONB,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (group_id, table_name, sync_id)
);

CREATE INDEX IF NOT EXISTS sync_records_group_updated_idx
  ON public.sync_records (group_id, updated_at);

ALTER TABLE public.sync_records ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sync_records FROM anon, authenticated;
GRANT ALL ON public.sync_records TO service_role;

-- Remove every policy that grants anonymous/public access to private group data.
DO $$
DECLARE
  exposed_policy RECORD;
BEGIN
  FOR exposed_policy IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN ('groups', 'members', 'meetings', 'attendance', 'savings', 'loans', 'repayments', 'audit_log')
      AND roles && ARRAY['anon', 'public']::name[]
  LOOP
    EXECUTE format(
      'DROP POLICY %I ON %I.%I',
      exposed_policy.policyname,
      exposed_policy.schemaname,
      exposed_policy.tablename
    );
  END LOOP;
END
$$;

-- Seed the new sync stream from the existing central SHG records. Existing
-- business tables are not modified or dropped.
INSERT INTO public.sync_records (group_id, table_name, sync_id, payload, refs, updated_at)
SELECT g.id, 'groups', 'group:123456',
  to_jsonb(g) - 'id' - 'pin' - 'shg_code',
  '{}'::JSONB,
  COALESCE(g.synced_at, NOW())
FROM public.groups AS g
WHERE g.id = 1
ON CONFLICT (group_id, table_name, sync_id) DO NOTHING;

INSERT INTO public.sync_records (group_id, table_name, sync_id, payload, refs, updated_at)
SELECT m.group_id, 'members', 'legacy:members:' || m.id::TEXT,
  to_jsonb(m) - 'id',
  jsonb_build_object('groupId', 'group:123456'),
  COALESCE(m.synced_at, NOW())
FROM public.members AS m
WHERE m.group_id = 1
ON CONFLICT (group_id, table_name, sync_id) DO NOTHING;

INSERT INTO public.sync_records (group_id, table_name, sync_id, payload, refs, updated_at)
SELECT m.group_id, 'meetings', 'legacy:meetings:' || m.id::TEXT,
  to_jsonb(m) - 'id',
  jsonb_build_object('groupId', 'group:123456'),
  COALESCE(m.synced_at, NOW())
FROM public.meetings AS m
WHERE m.group_id = 1
ON CONFLICT (group_id, table_name, sync_id) DO NOTHING;

INSERT INTO public.sync_records (group_id, table_name, sync_id, payload, refs, updated_at)
SELECT meeting.group_id, 'attendance', 'legacy:attendance:' || attendance.id::TEXT,
  to_jsonb(attendance) - 'id' - 'meeting_id' - 'member_id',
  jsonb_build_object(
    'meetingId', 'legacy:meetings:' || attendance.meeting_id::TEXT,
    'memberId', 'legacy:members:' || attendance.member_id::TEXT
  ),
  COALESCE(attendance.synced_at, NOW())
FROM public.attendance AS attendance
JOIN public.meetings AS meeting ON meeting.id = attendance.meeting_id
WHERE meeting.group_id = 1
ON CONFLICT (group_id, table_name, sync_id) DO NOTHING;

INSERT INTO public.sync_records (group_id, table_name, sync_id, payload, refs, updated_at)
SELECT meeting.group_id, 'savings', 'legacy:savings:' || saving.id::TEXT,
  to_jsonb(saving) - 'id' - 'meeting_id' - 'member_id',
  jsonb_build_object(
    'meetingId', 'legacy:meetings:' || saving.meeting_id::TEXT,
    'memberId', 'legacy:members:' || saving.member_id::TEXT
  ),
  COALESCE(saving.synced_at, NOW())
FROM public.savings AS saving
JOIN public.meetings AS meeting ON meeting.id = saving.meeting_id
WHERE meeting.group_id = 1
ON CONFLICT (group_id, table_name, sync_id) DO NOTHING;

INSERT INTO public.sync_records (group_id, table_name, sync_id, payload, refs, updated_at)
SELECT loan.group_id, 'loans', 'legacy:loans:' || loan.id::TEXT,
  to_jsonb(loan) - 'id' - 'member_id',
  jsonb_build_object(
    'groupId', 'group:123456',
    'memberId', 'legacy:members:' || loan.member_id::TEXT
  ),
  COALESCE(loan.synced_at, NOW())
FROM public.loans AS loan
WHERE loan.group_id = 1
ON CONFLICT (group_id, table_name, sync_id) DO NOTHING;

INSERT INTO public.sync_records (group_id, table_name, sync_id, payload, refs, updated_at)
SELECT loan.group_id, 'repayments', 'legacy:repayments:' || repayment.id::TEXT,
  to_jsonb(repayment) - 'id' - 'loan_id' - 'member_id' - 'meeting_id',
  jsonb_strip_nulls(jsonb_build_object(
    'loanId', 'legacy:loans:' || repayment.loan_id::TEXT,
    'memberId', 'legacy:members:' || repayment.member_id::TEXT,
    'meetingId', CASE
      WHEN repayment.meeting_id IS NULL OR repayment.meeting_id = 0 THEN NULL
      ELSE 'legacy:meetings:' || repayment.meeting_id::TEXT
    END
  )),
  COALESCE(repayment.synced_at, NOW())
FROM public.repayments AS repayment
JOIN public.loans AS loan ON loan.id = repayment.loan_id
WHERE loan.group_id = 1
ON CONFLICT (group_id, table_name, sync_id) DO NOTHING;

INSERT INTO public.sync_records (group_id, table_name, sync_id, payload, refs, updated_at)
SELECT log.group_id, 'audit_log', 'legacy:audit_log:' || log.id::TEXT,
  to_jsonb(log) - 'id',
  jsonb_build_object('groupId', 'group:123456'),
  COALESCE(log.timestamp, NOW())
FROM public.audit_log AS log
WHERE log.group_id = 1
ON CONFLICT (group_id, table_name, sync_id) DO NOTHING;
