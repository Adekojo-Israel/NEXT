-- NEXT v7.6 Phase 1: trusted community foundations
-- Run ONLY in the dedicated NEXT project after migrations 0001-0008.
-- Existing memberships are preserved. New membership requests require admin approval.

ALTER TABLE public.next_community_groups
  ADD COLUMN IF NOT EXISTS group_type text NOT NULL DEFAULT 'community'
    CHECK (group_type IN ('community','landlords','tenants','professional')),
  ADD COLUMN IF NOT EXISTS requires_approval boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS is_private boolean NOT NULL DEFAULT false;

-- Requests are separate from memberships: requesting never grants access.
CREATE TABLE IF NOT EXISTS public.next_community_join_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES public.next_community_groups(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  message text NOT NULL DEFAULT '' CHECK (char_length(message) <= 500),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','withdrawn')),
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.next_community_join_requests DROP CONSTRAINT IF EXISTS next_community_join_requests_group_id_user_id_key;
CREATE UNIQUE INDEX IF NOT EXISTS next_community_one_pending_request_idx
  ON public.next_community_join_requests(group_id,user_id) WHERE status='pending';

-- Messages are visible only to approved group members (or NEXT admins).
CREATE TABLE IF NOT EXISTS public.next_community_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES public.next_community_groups(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  message text NOT NULL CHECK (char_length(message) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  edited_at timestamptz
);

-- Add feed controls without exposing private content to unauthorised readers.
ALTER TABLE public.next_community_posts
  ADD COLUMN IF NOT EXISTS visibility text NOT NULL DEFAULT 'public'
    CHECK (visibility IN ('public','private','group')),
  ADD COLUMN IF NOT EXISTS is_anonymous boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS scheduled_at timestamptz,
  ADD COLUMN IF NOT EXISTS published_at timestamptz DEFAULT now();

CREATE INDEX IF NOT EXISTS next_join_requests_group_status_idx
  ON public.next_community_join_requests(group_id,status,created_at DESC);
CREATE INDEX IF NOT EXISTS next_messages_group_created_idx
  ON public.next_community_messages(group_id,created_at DESC);
CREATE INDEX IF NOT EXISTS next_posts_scheduled_idx
  ON public.next_community_posts(scheduled_at)
  WHERE scheduled_at IS NOT NULL AND published_at IS NULL;

ALTER TABLE public.next_community_join_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.next_community_messages ENABLE ROW LEVEL SECURITY;

-- Private landlord/tenant groups are discoverable only to existing members and NEXT admins.
DROP POLICY IF EXISTS "NEXT active users read community groups" ON public.next_community_groups;
CREATE POLICY "NEXT active users read community groups"
  ON public.next_community_groups FOR SELECT TO authenticated
  USING (
    is_active
    AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=(SELECT auth.uid()) AND p.role_status='active')
    AND (NOT is_private OR public.is_next_admin() OR EXISTS (
      SELECT 1 FROM public.next_community_memberships m
      WHERE m.group_id=next_community_groups.id AND m.user_id=(SELECT auth.uid())
    ))
  );

-- A request is not a membership. Existing direct-join policy is removed.
DROP POLICY IF EXISTS "Users join groups as themselves" ON public.next_community_memberships;
DROP POLICY IF EXISTS "NEXT active users read join requests" ON public.next_community_join_requests;
CREATE POLICY "NEXT active users read join requests"
  ON public.next_community_join_requests FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR public.is_next_admin());
DROP POLICY IF EXISTS "Active users request group membership" ON public.next_community_join_requests;
CREATE POLICY "Active users request group membership"
  ON public.next_community_join_requests FOR INSERT TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND status = 'pending'
    AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=(SELECT auth.uid()) AND p.role_status='active')
    AND EXISTS (SELECT 1 FROM public.next_community_groups g WHERE g.id=group_id AND g.is_active)
  );
DROP POLICY IF EXISTS "Users withdraw own pending requests" ON public.next_community_join_requests;
CREATE POLICY "Users withdraw own pending requests"
  ON public.next_community_join_requests FOR UPDATE TO authenticated
  USING (user_id=(SELECT auth.uid()) AND status='pending')
  WITH CHECK (user_id=(SELECT auth.uid()) AND status='withdrawn');
DROP POLICY IF EXISTS "NEXT admins review join requests" ON public.next_community_join_requests;
CREATE POLICY "NEXT admins review join requests"
  ON public.next_community_join_requests FOR UPDATE TO authenticated
  USING (public.is_next_admin()) WITH CHECK (public.is_next_admin());

-- Only NEXT administrators can approve membership in this first secure phase.
-- Group-level moderators can be introduced in a later migration.
DROP POLICY IF EXISTS "NEXT admins approve community memberships" ON public.next_community_memberships;
CREATE POLICY "NEXT admins approve community memberships"
  ON public.next_community_memberships FOR INSERT TO authenticated
  WITH CHECK (public.is_next_admin());

DROP POLICY IF EXISTS "Approved members read group messages" ON public.next_community_messages;
CREATE POLICY "Approved members read group messages"
  ON public.next_community_messages FOR SELECT TO authenticated
  USING (
    public.is_next_admin() OR EXISTS (
      SELECT 1 FROM public.next_community_memberships m
      WHERE m.group_id=next_community_messages.group_id AND m.user_id=(SELECT auth.uid())
    )
  );
DROP POLICY IF EXISTS "Approved members send group messages" ON public.next_community_messages;
CREATE POLICY "Approved members send group messages"
  ON public.next_community_messages FOR INSERT TO authenticated
  WITH CHECK (
    sender_id=(SELECT auth.uid())
    AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=(SELECT auth.uid()) AND p.role_status='active')
    AND EXISTS (
      SELECT 1 FROM public.next_community_memberships m
      WHERE m.group_id=next_community_messages.group_id AND m.user_id=(SELECT auth.uid())
    )
  );
DROP POLICY IF EXISTS "Authors edit own recent group messages" ON public.next_community_messages;
CREATE POLICY "Authors edit own recent group messages"
  ON public.next_community_messages FOR UPDATE TO authenticated
  USING (sender_id=(SELECT auth.uid()) AND created_at > now()-interval '15 minutes' AND EXISTS (SELECT 1 FROM public.next_community_memberships m WHERE m.group_id=next_community_messages.group_id AND m.user_id=(SELECT auth.uid())))
  WITH CHECK (sender_id=(SELECT auth.uid()) AND EXISTS (SELECT 1 FROM public.next_community_memberships m WHERE m.group_id=next_community_messages.group_id AND m.user_id=(SELECT auth.uid())));

-- Feed read policy: public posts, own private posts, and posts in approved groups.
DROP POLICY IF EXISTS "NEXT active users read visible community posts" ON public.next_community_posts;
CREATE POLICY "NEXT active users read visible community posts"
  ON public.next_community_posts FOR SELECT TO authenticated
  USING (
    moderation_status='visible'
    AND published_at IS NOT NULL
    AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=(SELECT auth.uid()) AND p.role_status='active')
    AND (
      visibility='public'
      OR author_id=(SELECT auth.uid())
      OR (visibility='group' AND group_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.next_community_memberships m
        WHERE m.group_id=next_community_posts.group_id AND m.user_id=(SELECT auth.uid())
      ))
    )
  );

-- Authors may only create their own posts. Anonymous is a presentation choice;
-- author_id remains stored for moderation and accountability.
DROP POLICY IF EXISTS "Active users create own community posts" ON public.next_community_posts;
CREATE POLICY "Active users create own community posts"
  ON public.next_community_posts FOR INSERT TO authenticated
  WITH CHECK (
    author_id=(SELECT auth.uid())
    AND (scheduled_at IS NULL OR published_at IS NULL)
    AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=(SELECT auth.uid()) AND p.role_status='active')
    AND (visibility <> 'group' OR (group_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.next_community_memberships m
      WHERE m.group_id=next_community_posts.group_id AND m.user_id=(SELECT auth.uid())
    )))
  );

REVOKE ALL ON public.next_community_join_requests, public.next_community_messages FROM anon;
GRANT SELECT, INSERT, UPDATE ON public.next_community_join_requests TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.next_community_messages TO authenticated;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname='supabase_realtime') THEN
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='next_community_join_requests') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.next_community_join_requests;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='next_community_messages') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.next_community_messages;
    END IF;
  END IF;
END $$;

-- Seed distinct spaces. Membership is still approval-controlled.
INSERT INTO public.next_community_groups(slug,name,area_label,description,group_type,requires_approval,is_private)
VALUES
 ('next-landlords-network','NEXT Landlords Network','Nigeria-wide','Private space for verified landlords to coordinate property management, maintenance and peer meetings.','landlords',true,true),
 ('next-tenants-network','NEXT Tenants Network','Nigeria-wide','A moderated space for tenants to share housing information, maintenance experiences and rights resources.','tenants',true,true)
ON CONFLICT (slug) DO UPDATE SET
 name=EXCLUDED.name, description=EXCLUDED.description, group_type=EXCLUDED.group_type,
 requires_approval=EXCLUDED.requires_approval, is_private=EXCLUDED.is_private;
