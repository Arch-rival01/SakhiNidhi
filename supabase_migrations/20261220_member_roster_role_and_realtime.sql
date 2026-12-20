-- Preserve each member's SHG position (role) in member_roster across all devices
-- and include member_roster in supabase_realtime for instant cross-device updates.

ALTER TABLE public.member_roster
  ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'सदस्य';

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

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1
       FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime'
         AND schemaname = 'public'
         AND tablename = 'member_roster'
     ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.member_roster';
  END IF;
END
$$;
