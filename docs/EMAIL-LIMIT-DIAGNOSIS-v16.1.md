# Email delivery limit — diagnosis (v16.1.0, Part 9)

**Observed symptom:** roughly two auth emails per hour succeed, then sending appears to stop.

## Investigation (what was checked)

1. **Frontend / app logic:** `src/auth.js` (protected, unchanged) calls only the standard Supabase
   Auth methods — `signUp` (line ~282), `resetPasswordForEmail` (line ~261), `updateUser` for password
   change. There is **no application-level throttling, cooldown, queue or duplicate-send logic** in
   NEXT, and no custom email-sending code anywhere in the frontend. The app never claims an email was
   sent unless Supabase returns success (existing error surfaces show the provider error).
2. **Edge Functions:** `supabase/functions/next-ai/index.ts` (protected, unchanged) is the AI chat
   function; it sends no email and only mentions 429 in a comment about not evading rate limits.
3. **Supabase Auth configuration:** no custom SMTP is configured in the project; the project uses
   Supabase's **built-in email sender**.
4. **Provider documentation (checked 2026-12, supabase.com/docs/guides/auth/auth-smtp and
   /auth/rate-limits):** the built-in sender imposes **2 messages per hour per project**, on every plan,
   can change without notice, only delivers to pre-authorized team addresses, and has no SLA. This
   matches the observed ~2/hour exactly. Separate per-user 60-second windows exist on `/signup` and
   `/recover`, and IP-based limits (30 sign-ups/5 min) — those are different limits, not the cause here.

**Conclusion:** the limit is imposed by **Supabase's default SMTP service at project level** — not by
the frontend, not by an Edge Function, not by app code. Nothing in NEXT can or should bypass it.

## Resolution (owner action, dashboard only — no code change, no credentials in the app)

1. Pick a real low-cost/free transactional SMTP provider and create an account, e.g.:
   - **Brevo (free tier):** ≈300 emails/day (~9,000/month) — SMTP relay `smtp-relay.brevo.com:587`.
   - **Resend (free tier):** 100 emails/day (3,000/month) — SMTP `smtp.resend.com:465/587`.
   - (Other real options: SMTP2GO free ≈1,000/month; SendGrid free 100/day. There is **no free
   unlimited** email service — do not assume one exists.)
2. Verify a sender domain/address with the provider (SPF/DKIM) for deliverability.
3. In the Supabase Dashboard for project `uvzreyitzqmncfqdkzwy`: **Authentication → Emails → SMTP
   Settings → Enable Custom SMTP**, enter host/port/username/password/sender. Credentials stay in the
   dashboard (or Management API env) — **never in frontend code, env files in the repo, logs or chat**.
4. Enabling custom SMTP raises the Auth email limit to **30/hour by default**; adjust under
   **Authentication → Rate Limits** (`rate_limit_email_sent`) to match real volume, within what the
   provider allows. Per-user 60 s windows on signup/recover remain as anti-abuse protection.
5. Test: trigger sign-up confirmation + password reset for a test account and confirm delivery in the
   provider's logs. Only then claim emails work.

## Safe in-app behaviour (already in place, unchanged)

- `auth.js` surfaces provider errors verbatim; NEXT never reports success without provider confirmation.
- No duplicate sends: the forms disable their submit buttons while a request is in flight.
- Settings → Account now shows this diagnosis and points here (added in v16.1.0).
- **Not done (would require approval):** changing auth flows, adding a "Send Email hook", or any
  client-side workaround. No provider limits are bypassed anywhere.
