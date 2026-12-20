-- NEXT v14.2 operational guardrails for the shared ecosystem record store.
-- Run ONLY in the dedicated NEXT Supabase project: uvzreyitzqmncfqdkzwy.
-- This migration does not broaden RLS or grant public access.

create index if not exists ecosystem_records_created_at_idx
  on public.ecosystem_records (created_at desc);

comment on table public.ecosystem_records is
  'NEXT shared ecosystem record envelope. Initial access remains administrator-only; imports are performed through authenticated user sessions and RLS.';
