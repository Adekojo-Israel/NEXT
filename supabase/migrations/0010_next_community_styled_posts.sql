-- NEXT v14.16.0: persist styled community post backgrounds in the shared database.
-- Run ONLY in the dedicated NEXT project (next-nigeria), after migrations 0008 and 0009.
-- Safe to run more than once.
ALTER TABLE public.next_community_posts
  ADD COLUMN IF NOT EXISTS background_style text NOT NULL DEFAULT 'plain';

ALTER TABLE public.next_community_posts
  DROP CONSTRAINT IF EXISTS next_community_posts_background_style_check;
ALTER TABLE public.next_community_posts
  ADD CONSTRAINT next_community_posts_background_style_check
  CHECK (background_style IN ('plain','sunset','berry','ocean','violet','midnight','mint','rose'));

COMMENT ON COLUMN public.next_community_posts.background_style IS
  'Presentation style for the community post; contains no executable content.';
