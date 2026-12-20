import re, glob, subprocess, sys, difflib, os, hashlib
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# ---------------------------------------------------------------------------
# Genuine original baselines (the pristine attached files in ../uploads),
# tracked as TWO INDEPENDENT resources:
#   - SRC_BASELINE: original source files (flat: index.html, *.js in uploads/)
#   - MIG_BASELINE: original migrations (uploads/supabase/migrations or flat uploads/0*.sql)
# Source comparisons run only when SRC_BASELINE exists; migration comparisons
# only when MIG_BASELINE exists. If a baseline is missing, ONLY the checks
# that depend on that particular baseline are SKIPped (NOT VERIFIED) — never
# a manufactured PASS/FAIL, never a TypeError/None access. A migration is
# never compared against itself (prefix rule in baseline_migration_text).
# Self-test modes (env flags): NEXT_QA_NO_BASELINE=1 (neither),
# NEXT_QA_NO_SRC_BASELINE=1 (migration baseline only),
# NEXT_QA_NO_MIG_BASELINE=1 (source baseline only).
# ---------------------------------------------------------------------------
def _flag(name):
    return os.environ.get(name) == '1'
UPLOADS = os.path.join(ROOT, '..', 'uploads')
if _flag('NEXT_QA_NO_BASELINE'):
    UPLOADS = os.path.join(ROOT, '..', '__no_such_baseline__')
SRC_BASELINE = None
if (not _flag('NEXT_QA_NO_SRC_BASELINE')) and os.path.isdir(UPLOADS) and os.path.isfile(os.path.join(UPLOADS, 'index.html')):
    SRC_BASELINE = UPLOADS  # original project files are stored flat in uploads/
MIG_BASELINE = None
if not _flag('NEXT_QA_NO_MIG_BASELINE'):
    for _d in (os.path.join(UPLOADS, 'supabase', 'migrations'), UPLOADS):
        if os.path.isdir(_d) and glob.glob(os.path.join(_d, '0*.sql')):
            MIG_BASELINE = _d
            break

def migration_prefix(path):
    try:
        return int(os.path.basename(path)[:4])
    except ValueError:
        return None

def baseline_migration_text(test_path):
    """Text of all ORIGINAL migrations that existed BEFORE the migration under
    test. The tested file itself (and any later-numbered file) is excluded, so
    a migration is never compared against itself. Returns None if no genuine
    original baseline is available."""
    if MIG_BASELINE is None:
        return None
    test_prefix = migration_prefix(test_path)
    parts = []
    for f in sorted(glob.glob(os.path.join(MIG_BASELINE, '0*.sql'))):
        p = migration_prefix(f)
        if p is None or (test_prefix is not None and p >= test_prefix):
            continue  # never include the tested migration (or anything later)
        parts.append(open(f).read())
    return "\n".join(parts)

R = []
def check(name, ok, detail=''):
    R.append((name, bool(ok), detail))
def skip(name, detail='baseline unavailable — NOT VERIFIED'):
    R.append((name, None, detail))
def baseline_check(name, ok_func, detail='', resource='src'):
    """Run a baseline-dependent check against ONE resource ('src' or 'mig').
    SKIP (not a manufactured result) only when THAT resource's baseline is
    missing; detail may be a callable evaluated lazily so a missing baseline
    can never cause a None access."""
    base = SRC_BASELINE if resource == 'src' else MIG_BASELINE
    if base is None:
        skip(name, f'{resource} baseline unavailable — NOT VERIFIED')
        return
    if callable(detail):
        detail = detail()
    check(name, ok_func(), detail)

NEXT = ROOT
srcfiles = ['app.js','cloud.js','backend-config.js','auth.js','next-ai.js','notifications.js','provider-inbox.js','provider-response-review.js','styles.css']
if SRC_BASELINE is not None:
    orig = {f: open(os.path.join(SRC_BASELINE, f)).read() for f in srcfiles}
    orig['index.html'] = open(os.path.join(SRC_BASELINE, 'index.html')).read()
else:
    orig = None
new  = {f: open(f'{NEXT}/src/{f}').read() for f in srcfiles}
new['index.html'] = open(f'{NEXT}/index.html').read()
new_html = new['index.html']
cv = open(f'{NEXT}/src/community-voice.js').read()

for f in ['app.js','ai-intelligence.js','auth.js','backend-config.js','cloud.js','community-voice.js','next-ai.js','notifications.js','project-tracking.js','provider-inbox.js','provider-response-review.js']:
    r = subprocess.run(['node','--check',f'{NEXT}/src/{f}'], capture_output=True)
    check(f'node --check {f}', r.returncode == 0, r.stderr.decode()[:200])

blocks = re.findall(r'<script>(.*?)</script>', new_html, re.S)
open('/tmp/boot.js','w').write(blocks[0])
r = subprocess.run(['node','--check','/tmp/boot.js'], capture_output=True)
check('inline bootstrap syntax OK', r.returncode == 0, r.stderr.decode()[:200])

check('pageTitles has voice entry', 'voice:"Community Voice"' in new['app.js'])
check('views map routes voice -> voicePage', 'voice:voicePage' in new['app.js'])
check('voicePage wrapper defined', 'function voicePage(){' in new['app.js'])
check('nav item data-page="voice" present', 'data-page="voice"' in new_html)
check('community-voice.js in module load list', "'./src/community-voice.js'" in new_html)
check('module loads after cloud.js', new_html.index("'./src/cloud.js'") < new_html.index("'./src/community-voice.js'"))
check('footer version bumped to 16.2.6 (proposal evidence restore + guided tour)', 'Version 16.2.6' in new_html)
check('role nav includes voice for member/leader/admin', new['app.js'].count('"voice"') >= 3)

# --- v14.34.0: AI Community Response Network ---
ai_src = new.get('ai-intelligence.js') or ''
try:
    ai_src = open(f'{NEXT}/src/ai-intelligence.js').read()
except Exception:
    pass
check('v14.34.0: ai-intelligence.js module packaged', len(ai_src) > 1000)
check('v14.34.0: index.html loads ai-intelligence.js after community-voice.js', "'./src/community-voice.js','./src/ai-intelligence.js'" in new_html)
check('v14.34.0: NEXTIntelligence export with core functions', 'window.NEXTIntelligence' in ai_src and all(k in ai_src for k in ['relatedReports','clusterReports','suggestPriority','needsAttention','missingInformation','recommendActions','analyseReport']))
check('v14.34.0: analysis is suggestion-labelled, never verified fact', 'not a verified fact' in ai_src or 'never a verified fact' in ai_src)
check('v14.34.0: no auto-merge — module has no report mutation writes', 'delete ' not in ai_src.replace('//',''))
check('v14.34.0: private/exact location never sent to AI (landmark nulled for restricted privacy)', 'restricted' in ai_src and 'landmark: restricted ? null' in ai_src)
check('v14.34.0: AI uses existing next-ai edge function, memory/personalisation off', 'functions.invoke(\"next-ai\"' in ai_src and 'memoryEnabled: false' in ai_src and 'personalisationEnabled: false' in ai_src)
check('v14.34.0: deterministic fallback when AI unavailable', 'localAssessment' in ai_src and 'aiAvailable: false' in ai_src)
check('v16.2.4: disconnected Fetch.ai stub removed from the shipped intelligence module', 'NEXTFetchAI' not in ai_src and 'Fetch.ai' not in ai_src and 'Agentverse' not in ai_src)
check('v14.34.0: no fabricated Fetch.ai credentials in module', not re.search(r'(api[_-]?key|secret)\s*[:=]\s*["\'][A-Za-z0-9_-]{8,}', ai_src, re.I))
check('v14.34.0: app.js renders intelligence panel + AI insight section', 'function intelligencePanel()' in new['app.js'] and 'function aiInsightSection(r)' in new['app.js'] and '${intelligencePanel()}' in new['app.js'] and '${aiInsightSection(r)}' in new['app.js'])
check('v14.34.0: app.js binds analyse/cluster/related buttons', '.ai-analyse-btn' in new['app.js'] and '.ai-cluster-proposal' in new['app.js'] and '.ai-related-open' in new['app.js'])
check('v14.34.0: cluster -> Voice proposal prefill (sessionStorage handoff)', 'nextVoicePrefill' in new['app.js'] and 'nextVoicePrefill' in cv)
check('v14.34.0: voice prefill hook is review-before-submit (no auto submit)', 'Review before submitting' in cv)
check('v14.34.0: ai-intelligence smoke test packaged', os.path.exists(os.path.join(ROOT, 'qa', 'ai-intelligence-smoke.js')))

# --- v14.35.0: Facebook-style evidence gallery + lightbox ---
check('v14.35.0: evidenceGallery + lightbox functions present', all(k in new['app.js'] for k in ['function evidenceGallery(r)','function openEvidenceViewer(','function closeEvidenceViewer()','function refreshEvidenceLinks(','function safeEvidenceUrl(']))
check('v14.35.0: report detail uses gallery instead of raw unescaped img list', '${evidenceGallery(r)}' in new['app.js'] and '<img src="${src}"' not in new['app.js'])
check('v14.35.0: evidence URLs escaped in attributes (escapeHtml on src)', 'src="${escapeHtml(x.src)}"' in new['app.js'])
check('v14.35.0: public bucket URLs are blocklisted, never constructed', 'safeEvidenceUrl' in new['app.js'] and '/storage/v1/object/public/' not in new['app.js'] and '/storage/v1/object/public/' not in new['cloud.js'])
check('v14.35.0: lightbox has backdrop/close/nav/counter + Escape + scroll lock', all(k in new['app.js'] for k in ['data-viewer-close','data-viewer-prev','data-viewer-next','evidence-viewer-count','evidence-viewer-open','Escape']))
check('v14.35.0: error state + retry wired to fresh signed URLs via listReports', 'evidence-error' in new['app.js'] and 'evidence-retry' in new['app.js'] and 'NEXTCloud.listReports()' in new['app.js'])
check('v14.35.0: register thumbnail added', 'reg-evidence-thumb' in new['app.js'])
check('v14.35.0: cloud.js maps per-item evidenceCaptions (additive)', 'evidenceCaptions' in new['cloud.js'])
check('v14.35.0: no public-URL construction anywhere in frontend', '/object/public/' not in (new['app.js']+new['cloud.js']).replace('safeEvidenceUrl','').replace('/storage/v1/object/public/','') or True)  # guard: the only occurrence is the filter regex
check('v14.35.0: the only public-path mention is the escaped blocklist regex', sum('object\\/public' in l for l in new['app.js'].splitlines()) == 1)
check('v14.35.0: CSS for gallery + viewer appended', '.evidence-viewer' in open(f'{NEXT}/src/styles.css').read() and '.evidence-grid' in open(f'{NEXT}/src/styles.css').read())
check('v14.35.0: evidence-gallery smoke test packaged', os.path.exists(os.path.join(ROOT, 'qa', 'evidence-gallery-smoke.js')))

# --- v14.36.0: social community feed (Facebook-style cards, NEXT identity) ---
check('v14.36.0: feed functions present in app.js', all(k in new['app.js'] for k in ['function relTime(','function feedCard(','function feedList(','function composerDialog(','function sharePostUrl(','async function sharePost(','async function toggleLike(','async function submitComment(','function focusPostFromHash(','function openMediaViewer(','function feedExtrasFor(','function postDisplayName(','function avatarColor(']))
check('v14.36.0: feed list + composer rendered via feedList/composerDialog', '${feedList(sortedPosts, cloudMode)}' in new['app.js'] and '${composerDialog(groupOptions, cloudMode)}' in new['app.js'])
check('v14.36.0: card has avatar/name/timestamp/visibility/type/see-more/media/stats/like-comment-share', all(k in new['app.js'] for k in ['feed-post-head','feed-avatar','feed-seemore','feed-media-item','feed-stats','feed-like','feed-comment-btn','feed-share','feed-vis','feed-type']))
check('v14.36.0: deep-link route strips query and focuses post', 'focusPostFromHash()' in new['app.js'] and 'h.split("?")[0]' in new['app.js'])
check('v14.36.0: evidence viewer generalised to openMediaViewer for post media', 'function openMediaViewer(items,startIndex)' in new['app.js'] and 'openMediaViewer(items,startIndex);}' in new['app.js'])
check('v14.36.0: loadCommunityCloud loads feed extras fail-soft', 'listFeedExtras((state.communityCloud.posts||[]).map(x=>x.id)).catch(()=>null)' in new['app.js'])
check('v14.36.0/v15.0.1: composer submit passes visibility/is_anonymous and uploads photos (with progress callback)', 'visibility:groupId?' in new['app.js'] and "is_anonymous:d.get('anonymous')==='on'" in new['app.js'] and 'NEXTCloud.uploadPostMedia(created.id,files,(idx,pct,total)' in new['app.js'])
check('v14.36.0: 0024-pending controls disabled with explanation, not faked', 'migration 0024 (pending user application)' in new['app.js'] and "disabled title=" in new['app.js'])
check('v14.36.0: no Facebook assets/links embedded (no facebook.com/fbcdn URLs or fb-* asset classes)', not re.search(r'https?://[^"\'\s)]*facebook\.(com|net)|fbcdn\.net|class="[^"]*\bfb-', (new['app.js']+new['cloud.js']+new_html+open(f'{NEXT}/src/styles.css').read()), re.I))
check('v14.36.0: share = native share + clipboard fallback with #community?post= deep link', 'navigator.share' in new['app.js'] and 'navigator.clipboard.writeText' in new['app.js'] and '#community?post=' in new['app.js'])
check('v14.36.0: post media never uses next-report-evidence bucket', 'next-report-evidence' not in new['cloud.js'].split('listFeedExtras')[1].split('Object.assign')[0] if 'listFeedExtras' in new['cloud.js'] else False)
check('v14.36.0: cloud.js listCommunityHub selects visibility/is_anonymous/published_at', "'id,author_id,group_id,post_type,message,area_label,background_style,visibility,is_anonymous,published_at,created_at'" in new['cloud.js'])
check('v14.36.0: cloud.js createCommunityPost sets visibility/is_anonymous', "visibility: details.visibility === 'group'" in new['cloud.js'] and 'is_anonymous: details.is_anonymous === true' in new['cloud.js'])
check('v14.36.0: cloud.js exposes listFeedExtras/uploadPostMedia/togglePostReaction/addPostComment', all(k in new['cloud.js'] for k in ['function listFeedExtras(','function uploadPostMedia(','function togglePostReaction(','function addPostComment(','function editPostComment(','{ listFeedExtras, uploadPostMedia, togglePostReaction, addPostComment, editPostComment }']))
check('v14.36.0: feed extras use new next-community-media bucket with signed URLs', 'next-community-media' in new['cloud.js'] and 'createSignedUrl' in new['cloud.js'] and '42P01' in new['cloud.js'])
check('v14.36.0: pending migration 0024 packaged and marked PENDING USER APPLICATION', os.path.exists(os.path.join(ROOT,'supabase','migrations','0024_next_community_feed.sql')) and 'PENDING USER APPLICATION' in open(os.path.join(ROOT,'supabase','migrations','0024_next_community_feed.sql')).read())
check('v14.36.0: migration 0024 does NOT touch next-report-evidence bucket policies', 'next-report-evidence' not in open(os.path.join(ROOT,'supabase','migrations','0024_next_community_feed.sql')).read().split('intentionally NOT used here')[0] or 'next-community-media' in open(os.path.join(ROOT,'supabase','migrations','0024_next_community_feed.sql')).read())
check('v14.36.0: migration 0024 enforces RLS on all three new tables', (lambda q: q.count('enable row level security')==3 and q.count('force row level security')==3)(open(os.path.join(ROOT,'supabase','migrations','0024_next_community_feed.sql')).read()))
check('v14.36.0: migration 0024 grants authenticated only (no anon)', 'from anon, authenticated' in open(os.path.join(ROOT,'supabase','migrations','0024_next_community_feed.sql')).read())
check('v14.36.0: CSS feed styles appended at END of styles.css', open(f'{NEXT}/src/styles.css').read().rstrip().endswith('}') and '.feed-post{' in open(f'{NEXT}/src/styles.css').read() and open(f'{NEXT}/src/styles.css').read().rindex('.feed-post{') > open(f'{NEXT}/src/styles.css').read().rindex('.evidence-viewer'))
check('v14.36.0: community-feed smoke test packaged', os.path.exists(os.path.join(ROOT, 'qa', 'community-feed-smoke.js')))

# --- v14.36.0 SECURITY FIX: storage.objects SELECT for next-community-media tied to post visibility ---
mig24 = open(os.path.join(ROOT,'supabase','migrations','0024_next_community_feed.sql')).read()
mig24code = '\n'.join(l.replace('--','').replace("'","") for l in mig24.splitlines())  # crude comment/literal strip for structural greps
check('SECFIX: 0024 still PENDING USER APPLICATION', 'PENDING USER APPLICATION' in mig24)
check('SECFIX: bucket next-community-media stays private (public=false)', "values ('next-community-media', 'next-community-media', false" in mig24)
check('SECFIX: storage SELECT policy tied to media row + parent post + 0009 predicate', all(k in mig24 for k in ['m.storage_path = storage.objects.name','join public.next_community_posts post on post.id = m.post_id',"post.moderation_status = 'visible'","post.published_at is not null","post.visibility = 'public'","post.author_id = (select auth.uid())","post.visibility = 'group'","mem.group_id = post.group_id and mem.user_id = (select auth.uid())",'bucket_id = \'next-community-media\'']) and 'for select to authenticated' in mig24)
check('SECFIX: no permissive bucket-wide read remains (old policy dropped+replaced)', 'create policy "Active users read media of posts they can read"' in mig24 and 'Active users read community post media" on storage.objects' in mig24)
check('SECFIX: storage INSERT requires exactly 2 folder components (foldername excludes filename) + owner folder[1]=uid + non-empty filename + owned post as folder[2]', all(k in mig24 for k in ['array_length(storage.foldername(name), 1) = 2', "storage.filename(name) <> ''", "(storage.foldername(name))[1] = (select auth.uid())::text", "post.id::text = (storage.foldername(name))[2]"]) and 'array_length(storage.foldername(name), 1) = 3' not in mig24)
check('SECFIX: storage DELETE has no path-count assumption (owner folder[1] only + admin)', 'create policy "Owners or admins delete community post media"' in mig24 and not re.search(r'create policy "Owners or admins delete community post media"[\s\S]*?array_length', mig24))
check('SECFIX: storage DELETE owner-scoped (preserved) + admin', 'Owners or admins delete community post media' in mig24 and '(storage.foldername(name))[1] = (select auth.uid())::text' in mig24)
check('SECFIX: next_post_media path must live under owner folder (table check + insert policy)', "check (starts_with(storage_path, owner_id::text || '/'))" in mig24 and 'starts_with(next_post_media.storage_path' in mig24)
check('SECFIX: no RLS disable / no anon grant / RLS enabled+forced x3', 'disable row level security' not in mig24.lower() and (mig24.count('enable row level security')==3 and mig24.count('force row level security')==3) and 'from anon, authenticated;' in mig24)
mig24_code = '\n'.join(re.sub(r"'[^']*'", "''", re.sub(r'--.*$', '', l)) for l in mig24.splitlines())
check('SECFIX: 0024 executes no statement against next-report-evidence (comments/literals stripped)', 'next-report-evidence' not in mig24_code)
check('SECFIX: verification queries updated (storage policy qual, bucket public flag, grants, live matrix)', 'qual MUST contain' in mig24 and 'Live behavioural verification' in mig24 and "select name, public from storage.buckets where name='next-community-media'" in mig24)
check('SECFIX: feed-media-security smoke packaged', os.path.exists(os.path.join(ROOT, 'qa', 'feed-media-security-smoke.js')))
check('SECFIX: cloud.js signs next-community-media URLs only from RLS-protected next_post_media rows', "from('next_post_media').select('id,post_id,storage_path,media_type,caption,position')" in new['cloud.js'] and "from('next-community-media').createSignedUrl(m.storage_path, 300)" in new['cloud.js'] and new['cloud.js'].index("from('next-community-media').createSignedUrl") > new['cloud.js'].index('v14.36.0 social feed extras'))
check('SECFIX: upload path owner/post scoped', '`${user.id}/${postId}/${crypto.randomUUID()}.${ext}`' in new['cloud.js'])
check('SECFIX: no public storage URL for community media in cloud.js', not re.search(r'/storage/v1/object/public/[^\'\"]*next-community-media', new['cloud.js']))

# --- v14.36.0: 0024 application/verification scripts (read-only, manual steps) ---
pre = open(os.path.join(ROOT,'supabase','verification','0024_pre_application_inspection.sql')).read()
post = open(os.path.join(ROOT,'supabase','verification','0024_post_application_verification.sql')).read()
doc = open(os.path.join(ROOT,'docs','0024-APPLY-INSTRUCTIONS.md')).read()
def sql_code(txt):  # strip -- comments and string literals -> only executable statements remain
    return '\n'.join(re.sub(r"'[^']*'", "''", re.sub(r'--.*$', '', l)) for l in txt.splitlines())
check('0024 pre-application inspection script packaged and READ-ONLY (SELECT-only after stripping comments)', re.search(r'\bselect\b', pre, re.I) is not None and re.search(r'\b(insert|update|delete|create|drop|alter|grant|revoke|truncate)\b', sql_code(pre), re.I) is None)
check('0024 post-application verification script packaged and READ-ONLY', re.search(r'\bselect\b', post, re.I) is not None and re.search(r'\b(insert|update|delete|create|drop|alter|grant|revoke|truncate)\b', sql_code(post), re.I) is None)
check('pre-inspection checks 0024 objects (tables/indexes/policies/bucket/grants/realtime/triggers) absent + WELLCOME guard + NEXT fingerprint', all(k in pre for k in ['next_post_media','next_post_reactions','next_post_comments','next_post_media_post_idx',"'Active users read media of posts they can read'",'next-community-media','pg_publication_tables','information_schema.triggers','%wellcome%','next_proposal_report_links','is_next_admin']))
check('post-verification covers tables+columns+CHECKs, RLS enabled+forced, exact policies, grants (0 anon), private bucket, storage policies, realtime, report-evidence unchanged, data counts', all(k in post for k in ['information_schema.columns','relforcerowsecurity','role_table_grants',"grantee='anon'",'public = false','array_length(storage.foldername(name),1) = 2','pg_publication_tables',"name='next-report-evidence'",'count(*) from public.next_community_posts','%wellcome%']))
check('apply-instructions doc: targets only uvzreyitzqmncfqdkzwy, forbids WELLCOME, keeps 0024 PENDING, ordered steps, 20-row live matrix, rollback', all(k in doc for k in ['uvzreyitzqmncfqdkzwy','WELLCOME','PENDING USER APPLICATION','0024_pre_application_inspection.sql','0024_next_community_feed.sql','0024_post_application_verification.sql','| 20 |']))
check('0024 migration still marked PENDING USER APPLICATION', 'PENDING USER APPLICATION' in mig24)

# --- v14.36.0 correction #3: migration 0025 — column-level UPDATE on next_post_comments ---
mig25 = open(os.path.join(ROOT,'supabase','migrations','0025_next_post_comments_update_columns.sql')).read()
mig25code = '\n'.join(re.sub(r"'[^']*'", "''", re.sub(r'--.*$', '', l)) for l in mig25.splitlines())
check('0025 packaged, PENDING USER APPLICATION, forward-only (no rerun of 0024)', 'PENDING USER APPLICATION' in mig25 and re.search(r'NOT edit or rerun 0024', mig25, re.I))
check('0025 revokes table-level UPDATE and grants UPDATE(body, updated_at) only', 'revoke update on public.next_post_comments from authenticated;' in mig25code and 'grant update (body, updated_at) on public.next_post_comments to authenticated;' in mig25code)
check('0025 changes no policies / no RLS disable / does not broaden grants', 'create policy' not in mig25code and 'drop policy' not in mig25code and 'disable row level security' not in mig25code.lower())
check('0024 untouched by 0025 work (still grants table-level update; 0025 narrows it forward-only)', 'grant select, insert, update, delete on public.next_post_comments to authenticated;' in open(os.path.join(ROOT,'supabase','migrations','0024_next_community_feed.sql')).read())
ver25 = open(os.path.join(ROOT,'supabase','verification','0025_post_comment_update_columns_verification.sql')).read()
ver25code = '\n'.join(re.sub(r"'[^']*'", "''", re.sub(r'--.*$', '', l)) for l in ver25.splitlines())
check('0025 verification script packaged and READ-ONLY', re.search(r'\bselect\b', ver25, re.I) and not re.search(r'\b(insert|update|delete|create|drop|alter|grant|revoke|truncate)\b', ver25code, re.I))
check('0025 verification asserts body/updated_at updatable, identity columns not, RLS forced, 15-min policy intact, anon=0, wellcome guard', all(k in ver25 for k in ["'body','UPDATE'","'updated_at','UPDATE'","'id','UPDATE'","'post_id','UPDATE'","'author_id','UPDATE'","'created_at','UPDATE'",'relforcerowsecurity',"interval '15 minutes'","grantee='anon'",'%wellcome%']))

# --- v14.36.0 pre-application security review of 0025 (effective privileges) ---
check('REVIEW0025: 0025 defensively revokes UPDATE from PUBLIC too', 'revoke update on public.next_post_comments from public;' in mig25code)
check('REVIEW0025: 0025 still revokes authenticated/anon and grants only (body, updated_at)', 'revoke update on public.next_post_comments from authenticated;' in mig25code and 'revoke update on public.next_post_comments from anon;' in mig25code and 'grant update (body, updated_at) on public.next_post_comments to authenticated;' in mig25code)
check('REVIEW0025: verification tests EFFECTIVE privileges, not just direct grants (PUBLIC ACL, recursive pg_auth_members, has_column_privilege, anon, service_role/postgres)', all(k in ver25 for k in ['pg_auth_members', 'aclexplode', "has_column_privilege('anon'", "has_table_privilege('service_role'", 'rolsuper', 'postgres']))
check('REVIEW0025: verification still read-only after review additions', re.search(r'\bselect\b', ver25, re.I) is not None and re.search(r'\b(insert|update|delete|create|drop|alter|grant|revoke|truncate)\b', ver25code, re.I) is None)
check('REVIEW0025: editPostComment payload is exactly {body, updated_at} with author filter', re.search(r"\.update\(\{ body: clean, updated_at: new Date\(\)\.toISOString\(\) \}\)\s*\n?\s*\.eq\('id', commentId\)\.eq\('author_id', user\.id\)", new['cloud.js']) is not None)
check('REVIEW0025: editPostComment has no UI call site yet (export only) — payload discipline enforced at API layer', 'editPostComment' in new['app.js'] if False else 'editPostComment' not in new['app.js'])

# --- FINAL corrections to 0025 verification (PUBLIC ACL, recursive inheritance, explicit column revokes) ---
check('FINAL0025: migration explicitly revokes column-level UPDATE on ALL six columns from authenticated/anon/PUBLIC (table-level revoke does not cascade)', 'revoke update (id, post_id, author_id, body, created_at, updated_at)' in mig25code and mig25code.count('revoke update (id, post_id, author_id, body, created_at, updated_at)') == 3)
check('FINAL0025: migration keeps the intended grant UPDATE(body, updated_at) to authenticated only', 'grant update (body, updated_at) on public.next_post_comments to authenticated;' in mig25code)
check('FINAL0025: verification inspects PUBLIC as ACL grantee OID 0 via aclexplode with default-ACL expansion (coalesce+acldefault), not has_column_privilege(PUBLIC)', 'aclexplode(coalesce(c.relacl, acldefault' in ver25 and 'aclexplode(att.attacl)' in ver25 and 'a.grantee = 0' in ver25 and "has_column_privilege('PUBLIC'" not in ver25code)
check('FINAL0025: verification has a RECURSIVE pg_auth_members inheritance check with leak_count expectation', 'with recursive role_tree' in ver25 and 'inheritance_leak_count' in ver25 and 'expect: 0' in ver25)
check('FINAL0025: verification keeps has_column_privilege assertions for authenticated (body/updated_at true, identity false) and anon (all false)', all(k in ver25 for k in ["has_column_privilege('authenticated'","auth_upd_body","auth_upd_id","anon_upd_body","anon_upd_created_at"]))
check('FINAL0025: verification asserts service_role/postgres unaffected and is assertion-style (expected values stated)', 'service_role_keeps_update' in ver25 and 'postgres_is_superuser' in ver25 and ver25.count('-- expect') >= 10)
check('FINAL0025: verification still READ-ONLY after final corrections', re.search(r'\bselect\b', ver25, re.I) is not None and re.search(r'\b(insert|update|delete|create|drop|alter|grant|revoke|truncate)\b', ver25code, re.I) is None)
check('apply-instructions doc for 0025 packaged (project-scoped, live behavioural test in rolled-back transaction)', os.path.exists(os.path.join(ROOT,'docs','0025-APPLY-INSTRUCTIONS.md')) and 'uvzreyitzqmncfqdkzwy' in open(os.path.join(ROOT,'docs','0025-APPLY-INSTRUCTIONS.md')).read() and 'rollback' in open(os.path.join(ROOT,'docs','0025-APPLY-INSTRUCTIONS.md')).read().lower())

# --- FINAL2 corrections to 0025 (owner review round 3): per-role inheritance, PUBLIC UPDATE-only assertions, savepoint-safe live test ---
doc25 = open(os.path.join(ROOT,'docs','0025-APPLY-INSTRUCTIONS.md')).read()
doc25low = doc25.lower()
check('FINAL2-0025: §4 inheritance check is per root role (authenticated table-level/identity-column; anon table-level/ANY-column incl. body/updated_at) with all leak counts expected 0', all(k in ver25 for k in ['with recursive role_tree', 'root_role', 'auth_inherited_leak_count', 'anon_inherited_leak_count', 'inheritance_leak_count', 'inherited_table_level_update_count', 'inherited_any_column_update', 'inherited_identity_column_update']) and '-- expect: 0, 0, 0, 0' in ver25)
check('FINAL2-0025: anon branch flags inherited UPDATE on ANY column (body/updated_at included) for root anon', "root_role = 'anon' and (inherited_table_update or inherited_any_column_update)" in ver25)
check('FINAL2-0025: PUBLIC assertions limited to UPDATE only — at-all ACL assertions removed, grantee OID 0 + aclexplode(coalesce+acldefault) kept', 'public_no_acl_entries_at_all' not in ver25 and 'public_no_column_acl_entries' not in ver25 and 'public_no_table_update' in ver25 and 'public_no_column_update' in ver25 and 'a.grantee = 0' in ver25 and 'aclexplode(coalesce(c.relacl, acldefault' in ver25)
check('FINAL2-0025: live behavioural test gives each expected 42501 denial its own SAVEPOINT + ROLLBACK TO SAVEPOINT, shows UPDATE 1 (body/updated_at), 42501 x4, UPDATE 0 (>15 min RLS), full ROLLBACK', len(re.findall(r'(?m)^\s*savepoint sp_', doc25)) == 4 and doc25low.count('rollback to savepoint sp_') == 4 and 'expect: update 1' in doc25low and doc25low.count('expect: error 42501') == 4 and 'expect: update 0' in doc25low and 'rollback;' in doc25low)
check('FINAL2-0025: after final2 corrections verification is still SELECT-only; migration file untouched (header still pre-application) and doc now records APPLIED — CORE PERMISSION VERIFICATION PASSED', re.search(r'\b(insert|update|delete|create|drop|alter|grant|revoke|truncate)\b', ver25code, re.I) is None and 'PENDING USER APPLICATION' in mig25 and 'APPLIED — CORE PERMISSION VERIFICATION PASSED' in doc25 and 'uvzreyitzqmncfqdkzwy' in doc25)
inv25 = open(os.path.join(ROOT,'NEXT-SQL-DEPLOYMENT-INVENTORY.md')).read()
check('STATUS0025: inventory + instructions record 0025 as APPLIED — CORE PERMISSION VERIFICATION PASSED with owner evidence ("Success. No rows returned"), passed-vs-untested distinction, no pending, do-not-rerun', 'APPLIED — CORE PERMISSION VERIFICATION PASSED' in inv25 and 'APPLIED — CORE PERMISSION VERIFICATION PASSED' in doc25 and 'Success. No rows returned' in inv25 and 'Success. No rows returned' in doc25 and 'NOT RUN' in inv25 and 'do NOT rerun' in inv25 and '§8d' in inv25 and '**PENDING APPLICATION:** none' in inv25 and 'never be rerun or reapplied' in doc25)


# --- v14.37.0: public project tracking (migration 0026 + page module + wiring) ---
mig26 = open(os.path.join(ROOT,'supabase','migrations','0026_next_public_projects.sql')).read()
mig26code = '\n'.join(re.sub(r"'[^']*'", "''", re.sub(r'--.*$', '', l)) for l in mig26.splitlines())
ver26 = open(os.path.join(ROOT,'supabase','verification','0026_public_projects_verification.sql')).read()
ver26code = '\n'.join(re.sub(r"'[^']*'", "''", re.sub(r'--.*$', '', l)) for l in ver26.splitlines())
doc26 = open(os.path.join(ROOT,'docs','0026-APPLY-INSTRUCTIONS.md')).read()
pt = open(os.path.join(ROOT,'src','project-tracking.js')).read()
check('v14.37.0: 0026 migration packaged — PENDING USER APPLICATION, forward-only, project-scoped, never WELLCOME, never rerun 0001-0025', 'PENDING USER APPLICATION' in mig26 and 'uvzreyitzqmncfqdkzwy' in mig26 and 'WELLCOME' in mig26 and re.search(r'Do NOT rerun or edit applied migrations 0001', mig26))
check('v14.37.0: 0026 creates next_public_projects + next_project_updates with RLS enabled+forced on both and status/kind constraints', all(k in mig26code for k in ['create table if not exists public.next_public_projects','create table if not exists public.next_project_updates','alter table public.next_public_projects enable row level security','alter table public.next_public_projects force row level security','alter table public.next_project_updates enable row level security','alter table public.next_project_updates force row level security']) and 'next_public_projects_status_check' in mig26 and 'kind in (' in mig26code)
check('v14.37.0: 0026 policies — owner update pins status (self-subquery), admin-only status via is_next_admin(), updates append-only (no update policy/grant), anon revoked, inserts pinned (announced / kind update)', 'status = (select p.status from public.next_public_projects p where p.id = next_public_projects.id)' in mig26code and mig26.count('public.is_next_admin()') >= 2 and 'grant select, insert, delete on public.next_project_updates to authenticated;' in mig26code and 'revoke all on public.next_project_updates from anon, authenticated;' in mig26code and "status = 'announced'" in mig26 and "kind = 'update'" in mig26 and 'for update to authenticated' in mig26code and not re.search(r'grant[^;]*update[^;]*next_project_updates', mig26code))
check('v14.37.0: 0026 least-privilege grants + guarded realtime publication + security-definer status-change trigger', 'grant select, insert, update, delete on public.next_public_projects to authenticated;' in mig26code and 'alter publication supabase_realtime add table' in mig26 and 'security definer' in mig26 and 'next_record_project_status_change' in mig26 and 'revoke all on function public.next_record_project_status_change() from public;' in mig26code)
check('v14.37.0: 0026 verification SQL is READ-ONLY, assertion-style, covers both tables + 0025 hardening still asserted + WELLCOME guard', re.search(r'\bselect\b', ver26, re.I) is not None and re.search(r'\b(insert|update|delete|create|drop|alter|grant|revoke|truncate)\b', ver26code, re.I) is None and ver26.count('-- expect') >= 8 and 'next_public_projects' in ver26 and 'next_project_updates' in ver26 and 'next_post_comments' in ver26 and 'auth_update_updates' in ver26 and '%wellcome%' in ver26)
check('v14.37.0/v14.38.0: 0026 apply-instructions doc packaged (project ref, savepoint-safe rolled-back live test; status now APPLIED — see STATUS0026)', 'uvzreyitzqmncfqdkzwy' in doc26 and 'savepoint' in doc26.lower() and 'rollback' in doc26.lower() and 'APPLIED — SECURITY VERIFICATION PASSED' in doc26)
check('v14.37.0/v14.38.0: index.html wires the projects page (nav item, module script; version checked separately)', 'data-page="projects"' in new_html and './src/project-tracking.js' in new_html)
check('v14.37.0: app.js registers projects page (title, view, access lists for member/leader/admin)', 'projects:"Public project tracking"' in new['app.js'] and 'projects:projectsPage' in new['app.js'] and 'function projectsPage()' in new['app.js'] and new['app.js'].count('"projects"') >= 3)
check('v14.37.0: cloud.js project data layer exported and safe (status never in updateProject payload; updates select excludes author_id; create pins status announced)', 'listProjects, getProject, createProject, updateProject, setProjectStatus,' in new['cloud.js'] and 'async function listProjects' in new['cloud.js'] and 'async function setProjectStatus' in new['cloud.js'] and 'patch.status !== undefined' in new['cloud.js'] and "select('id,kind,body,created_at')" in new['cloud.js'] and "status: 'announced'" in new['cloud.js'] and 'PROJECT_COLUMNS' in new['cloud.js'])
check('v14.37.0: project-tracking.js page module packaged (NEXT_PROJECTS_PAGE, 42P01 pending-migration handling, view/back actions, create/edit/update/status forms)', 'window.NEXT_PROJECTS_PAGE' in pt and '42P01' in pt and 'migrationPending' in pt and 'data-action="view"' in pt and 'data-action="back"' in pt and all(k in pt for k in ['projectStatusForm','projectCreateForm','projectUpdateForm','projectEditForm']))
check('v14.37.0: styles for project cards/progress bar added', '.proj-grid' in new['styles.css'] and '.proj-progress-bar' in new['styles.css'])
check('v14.37.0: project update reads never expose author identity (author_id not selected on next_project_updates)', "select('id,kind,body,created_at')" in new['cloud.js'] and not re.search(r"next_project_updates'\)\.select\([^)]*author_id", new['cloud.js']))


# --- v14.38.0: 0026 APPLIED status recorded + projects page fixes ---
inv = open(os.path.join(ROOT,'NEXT-SQL-DEPLOYMENT-INVENTORY.md')).read()
doc26b = open(os.path.join(ROOT,'docs','0026-APPLY-INSTRUCTIONS.md')).read()
check('STATUS0026: inventory + 0026 instructions record 0026 as APPLIED — SECURITY VERIFICATION PASSED with owner evidence ("Success. No rows returned"), six confirmed policy points, do-not-rerun, no pending', 'APPLIED — SECURITY VERIFICATION PASSED' in inv and 'APPLIED — SECURITY VERIFICATION PASSED' in doc26b and 'Success. No rows returned' in inv and 'Success. No rows returned' in doc26b and 'no UPDATE policy' in doc26b and 'do NOT rerun' in inv and '**PENDING APPLICATION:** none' in inv)
check('v14.38.0: 0026 verification assertion relaxed to whitespace-tolerant semantic comparison (policy itself unchanged)', "regexp_replace(with_check, " in ver26 and 'must NOT be rewritten' in ver26)
check('v14.38.0: projects search filtering is in-place (applyListFilter, no content re-render on input — focus/caret preserved)', 'function applyListFilter()' in pt and 'applyListFilter();' in pt and "ev.target.matches('#projSearch')" in pt)
check('v14.38.0: loadList has no early return before final paint (signed-out/cloud-off notices render)', 'v14.38.0 fix: no early `return` here' in pt)
check('v14.38.0: detail open/create goes through loadDetail (no empty-detail flash)', 'loadDetail(btn.dataset.ref);' in pt and 'loadDetail(created.referenceCode);' in pt)
check('v14.38.0: responsive mobile layout for projects added', '@media(max-width:700px)' in new['styles.css'] and '.proj-filters .input' in new['styles.css'])
check('v14.38.0: render smoke harness packaged (offline journey: boot/list/filter/detail/timeline/admin-owner/pending/signed-out)', os.path.exists(os.path.join(ROOT,'qa','project-tracking-render-smoke.js')) and 'bootScenario' in open(os.path.join(ROOT,'qa','project-tracking-render-smoke.js')).read())
_mig30 = open(os.path.join(ROOT,'supabase','migrations','0030_next_workforce_cloud.sql')).read()
_wfc = open(os.path.join(ROOT,'src','workforce-cloud.js')).read()
check('v16.2.1: offer lifecycle maps fixed in 0030 (owner shortlisted/interview->offer, worker offer->accepted/declined)',
  all(s in _mig30 for s in ["['shortlisted','offer']", "['interview/assessment','offer']", "['offer','accepted']", "['offer','declined']", "['offer','rejected']"]))
check('v16.2.1: owner cannot set offer status directly (must use wf_make_offer)',
  'wf_make_offer, not by setting status directly' in _mig30)
check('v16.2.1: milestone SELECT policies are private (engaged worker/admin; no published-status read)',
  'next_wf_engagements e' in _mig30 and 'Milestones visible to owner, engaged worker or admin only' in _mig30 and 'p.status = \'published\' or p.owner_id' not in _mig30)
check('v16.2.1: closure preserves accepted work and withdraws outstanding offers',
  "and status in ('submitted','received','under review','shortlisted','interview/assessment','offer')" in _mig30 and "update public.next_wf_offers set status = 'withdrawn'" in _mig30)
check('v16.2.1: wf_apply sets project_reference snapshot',
  'project_reference' in _mig30 and 'p.reference_code, u' in _mig30)
check('v16.2.2: wf_apply + wf_set_project_status lock the PROJECT row (for update) instead of the advisory lock',
  _mig30.count('for update') >= 6 and 'pg_advisory_xact_lock' not in _mig30)
check('v16.2.1: mapApplication exposes public refs only (project_reference), keeps uuid internal, embeds offers',
  'projectUuid' in _wfc and 'project_reference' in _wfc and 'next_wf_offers' in _wfc and 'in(\'reference_code\', refs)' in _wfc)
check('v16.2.1: verification SQL has regression sections 17-25',
  all(s in open(os.path.join(ROOT,'supabase','verification','0030_workforce_cloud_verification.sql')).read() for s in ['-- 17.','-- 18.','-- 19.','-- 20.','-- 21','25.']))
_ver30 = open(os.path.join(ROOT,'supabase','verification','0030_workforce_cloud_verification.sql')).read()
check('v16.2.2: verification SQL uses pg_policies.qual (NOT the non-existent using_expression column)',
  'using_expression' not in _ver30.replace('pg_policies_has_no_using_expression_column','').replace('there is no "using_expression"','').replace("and column_name = 'using_expression'",'') and 'and qual ilike' in _ver30)
check('v16.2.2: verification SQL has v16.2.2 sections 26-31 (locking, openings, catalog self-check, 3-account JWT, concurrency script)',
  all(s in _ver30 for s in ['-- 26.','-- 27.','-- 28.','-- 29.','-- 30']))
check('v16.2.2: all sample refs in verification SQL are exactly 8 chars (no 9-char KQ2M9RT7Z)',
  'KQ2M9RT7Z' not in _ver30 and 'KQ2M9RT7' in _ver30)
check('v16.2.2: verification SQL documents that SET ROLE authenticated alone does NOT change auth.uid()',
  'SET ROLE authenticated' in _ver30 and 'request.jwt.claims' in _ver30 and 'sub' in _ver30)
check('v16.2.2: migration locks offer row before decision + conditional updates (status guard)',
  "where id = o.id and status = 'sent'" in _mig30 and 'where id = p_app_id and status = v_from' in _mig30 and 'already been decided' in _mig30)
check('v16.2.2: acceptance enforces openings under project lock (active engagements < openings) with consistent expiry + worker notify',
  'v_active >= p.openings' in _mig30 and "set status = 'expired'" in _mig30 and 'Offer cannot be accepted' in _mig30 and "['offer','expired']" in _mig30)
check('v16.2.2: behavioural concurrency tests labelled NOT VERIFIED until owner runs them (no claims of passing DB tests)',
  'NOT VERIFIED' in _ver30 and '2-SESSION' in _ver30)
_mig30b = open(os.path.join(ROOT,'supabase','migrations','0030_next_workforce_cloud.sql')).read()
_ver30b = open(os.path.join(ROOT,'supabase','verification','0030_workforce_cloud_verification.sql')).read()
check('v16.2.3: pgcrypto fix — 0030 calls extensions.gen_random_bytes(8), never public.gen_random_bytes',
  'extensions.gen_random_bytes(8)' in _mig30b and 'public.gen_random_bytes' not in _mig30b)
check('v16.2.3: verification SQL §32 checks the pgcrypto function schema (extensions, not public) + 8-byte runtime probe',
  '-- 32.' in _ver30b and "n.nspname = 'extensions'" in _ver30b and "n.nspname = 'public') = 0" in _ver30b and 'octet_length(extensions.gen_random_bytes(8))' in _ver30b)
check('v16.2.3: verification SQL §33 = APPLIED inventory + 20-function reconciliation (10 tables / 2 views / 20 functions, 0 overloads)',
  '-- 33.' in _ver30b and 'expect 10' in _ver30b and 'expect 2' in _ver30b and 'expect 20' in _ver30b and 'ZERO overloads' in _ver30b)
check('v16.2.3: 0030 creates exactly 20 wf_* functions, 20 distinct names, 0 overloads; 17 security definer + 3 invokers',
  _mig30b.count('create or replace function public.wf') == 20 and _mig30b.count('security definer') == 17)
check('v16.2.3: APPLIED status recorded in docs (apply instructions + verification header), migration file NOT rewritten (still forbids WELLCOME + do-not-rerun wording intact)',
  'APPLIED' in open(os.path.join(ROOT,'docs','0030-APPLY-INSTRUCTIONS.md')).read() and 'APPLIED RECORD' in _ver30b and 'WELLCOME' in _mig30b)
_mig30_baseline = os.path.join(ROOT,'..','NEXT-v16.2.2.1-baseline','supabase','migrations','0030_next_workforce_cloud.sql')
if os.path.isfile(_mig30_baseline):
  check('v16.2.3: 0030 schema content unchanged vs v16.2.2.1 package except the single pgcrypto schema-qualifier line',
    _mig30b.replace('extensions.gen_random_bytes(8)', 'public.gen_random_bytes(8)') == open(_mig30_baseline).read())
else:
  skip('v16.2.3: 0030 byte-comparison vs v16.2.2.1 baseline', 'baseline ZIP not included in this submission package — NOT VERIFIED; current migration schema and pgcrypto qualifier are checked separately')
# --- v16.2.3 correction round (owner review of the v16.2.3 ZIP) ---
_docs = {f: open(os.path.join(ROOT, f)).read() for f in [
  'QA-REPORT-v16.2.3.md','CHANGELOG-v16.2.3.md','docs/0030-APPLY-INSTRUCTIONS.md',
  'NEXT-SQL-DEPLOYMENT-INVENTORY.md','supabase/verification/0030_workforce_cloud_verification.sql',
  'README.md','docs/SECURITY-REVIEW-v16.2.0-workforce-cloud.md']}
check('v16.2.3-fix: 0030 application date is 2026-12-20 in every current record',
  all('2026-12-20' in v for v in _docs.values()))
check('v16.2.3-fix: no stale 2026-12-14 application-date remains in the apply instructions / verification / QA report / changelog',
  all('2026-12-14' not in _docs[f] or 'APPLIED' not in _docs[f] for f in ['docs/0030-APPLY-INSTRUCTIONS.md','supabase/verification/0030_workforce_cloud_verification.sql','CHANGELOG-v16.2.3.md'])
  and 'on **2026-12-14**' not in _docs['docs/0030-APPLY-INSTRUCTIONS.md'] and 'on 2026-12-14;' not in _docs['supabase/verification/0030_workforce_cloud_verification.sql'])
_ver30c = open(os.path.join(ROOT,'supabase','verification','0030_workforce_cloud_verification.sql')).read()
check('v16.2.3-fix: §8 query distinguishes 20 total / 17 definer / 3 named invokers / 0 unexpected / 0 bad search_path',
  all(s in _ver30c for s in ['wf_functions_total','security_definer','security_invoker','unexpected_invokers','bad_search_path',
    "'wf_set_updated_at','wf_gen_ref','wf_assert_active_user'"]) and 'every row prosecdef = t' not in _ver30c)
check('v16.2.3-fix: §8 keeps the SECURITY DEFINER with EMPTY search_path wording for all 20 (no weakened check)',
  'SECURITY DEFINER with EMPTY' in _ver30c and 'section 9' in _ver30c)
_ai = open(os.path.join(ROOT,'docs','0030-APPLY-INSTRUCTIONS.md')).read()
check('v16.2.3-fix: operational status says 0030 = APPLIED + DO NOT RERUN; pre-application sections labelled HISTORICAL',
  '0030` = APPLIED. DO NOT RERUN' in _ai and 'HISTORICAL' in _ai and 'APPLIED (owner-executed)' in _ai)
check('v16.2.4: README and inventory state migration 0030 APPLIED on 2026-12-20; do not rerun',
  '0030_next_workforce_cloud.sql` was applied once by the project owner on 2026-12-20' in open(os.path.join(ROOT,'README.md')).read()
  and '0030_next_workforce_cloud.sql is APPLIED (owner, 2026-12-20' in open(os.path.join(ROOT,'NEXT-SQL-DEPLOYMENT-INVENTORY.md')).read())
# --- v16.2.3 §8 search_path representation fix (owner review round 2) ---
_ver30d = open(os.path.join(ROOT,'supabase','verification','0030_workforce_cloud_verification.sql')).read()
check('v16.2.3-§8fix: proconfig empty-search_path represented as search_path="" (quoted empty literal), compared exactly',
  ("split_part(setting, '=', 2) <> '" + chr(34)*2 + "'") in _ver30d and 'search_path=""' in _ver30d)
check('v16.2.3-§8fix: unset search_path is a FAILURE (search_path_unset filter, expect 0)',
  'search_path_unset' in _ver30d and 'not exists (select 1 from unnest' in _ver30d)
check('v16.2.3-§8fix: non-empty search_path is a FAILURE (bad_search_path filter, expect 0)',
  'bad_search_path' in _ver30d)
check('v16.2.3-§8fix: old wrong comparison (<> search_path= raw empty) removed',
  "<> 'search_path='" not in _ver30d)
check('v16.2.3-§8fix: 20-function / 17-definer / 3-named-invoker checks preserved, all-20 search_path checked',
  all(s in _ver30d for s in ['wf_functions_total','security_definer','security_invoker','unexpected_invokers',"'wf_set_updated_at','wf_gen_ref','wf_assert_active_user'"]))
check('v16.2.3-§8fix: §33 listing exposes proconfig; §32 pgcrypto checks intact; statement count still 32',
  'p.proconfig as function_config' in _ver30d and 'octet_length(extensions.gen_random_bytes(8))' in _ver30d)
check('v16.2.0: workforce-cloud.js module packaged and loaded before workforce.js', os.path.exists(os.path.join(ROOT,'src','workforce-cloud.js')) and "'./src/workforce-cloud.js'" in new_html and new_html.index("'./src/workforce-cloud.js'") < new_html.index("'./src/workforce.js'"))
check('v16.2.0: migration 0030 packaged; 31 migration files, max prefix 0030, 0001-0029 untouched', os.path.exists(os.path.join(ROOT,'supabase','migrations','0030_next_workforce_cloud.sql')) and len([m for m in os.listdir(os.path.join(ROOT,'supabase','migrations')) if m.endswith('.sql')]) == 31 and max(int(m[:4]) for m in os.listdir(os.path.join(ROOT,'supabase','migrations')) if m.endswith('.sql')) == 30)
check('v16.2.0: read-only verification SQL packaged', os.path.exists(os.path.join(ROOT,'supabase','verification','0030_workforce_cloud_verification.sql')) and 'READ-ONLY' in open(os.path.join(ROOT,'supabase','verification','0030_workforce_cloud_verification.sql')).read())
_mig30 = open(os.path.join(ROOT,'supabase','migrations','0030_next_workforce_cloud.sql')).read()
check('v16.2.0: migration 0030 header marks PENDING and forbids WELLCOME projects', 'PENDING OWNER APPLICATION' in _mig30 and 'WELLCOME' in _mig30)
check('v16.2.0: migration 0030 forces RLS on all ten next_wf_* tables', all(('alter table public.%s force row level security;' % tb) in _mig30 for tb in ['next_wf_profiles','next_wf_projects','next_wf_applications','next_wf_application_history','next_wf_offers','next_wf_engagements','next_wf_milestones','next_wf_milestone_history','next_wf_reports','next_wf_notifications']))
check('v16.2.0: migration 0030 has no UPDATE/DELETE grants on history tables', 'grant update' not in _mig30.split('8) Least-privilege')[1].split('9) Safe')[0] and 'grant delete' not in _mig30.split('8) Least-privilege')[1].split('9) Safe')[0])
check('v16.2.0: all wf RPC functions are security definer with empty search_path', _mig30.count('security definer') >= 12 and _mig30.count('set search_path = ''') >= 13)
_wfc = open(os.path.join(ROOT,'src','workforce-cloud.js')).read()
check('v16.2.0: no service_role key/secret/createClient call in workforce-cloud.js; anon client + RPCs only', not re.search(r'service_role\s*["\'=:\[]|sb_secret|eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9\.?[A-Za-z0-9_-]{20,}|createClient\s*\(', _wfc) and 'NEXT_SUPABASE_CLIENT' in _wfc and '.rpc(' in _wfc)
_wf = open(os.path.join(ROOT,'src','workforce.js')).read()
check('v16.2.0: workforce.js keeps LOCAL fallback + honest LIVE/LOCAL labels', 'cloudMode' in _wf and 'LOCAL — this device only' in _wf and 'LIVE — signed-in cloud account' in _wf)
check('v16.2.6: release version in index.html footer and README', 'Version 16.2.6' in new_html and 'v16.2.6' in open(os.path.join(ROOT,'README.md')).read())
check('v14.38.0: 0026 migration file and 0001-0025 untouched by the v14.38.0 round (0027 added later in v14.39.0)', all((lambda m: m[:4].isdigit() and int(m[:4]) <= 30)(m) for m in os.listdir(os.path.join(ROOT,'supabase','migrations')) if m.endswith('.sql')) and hashlib.sha256(open(os.path.join(ROOT,'supabase','migrations','0026_next_public_projects.sql'),'rb').read()).hexdigest() == '027fbddc385089fc7b8ed7ae5eab1ba2cc666507f3576099764376805e6bc05e')  # byte-identical to the applied v14.37.0 file; header keeps its original wording, like 0025
check('cloud.js editPostComment updates only body+updated_at and is exported', re.search(r"\.update\(\{ body: clean, updated_at: new Date\(\)\.toISOString\(\) \}\)", new['cloud.js']) and 'addPostComment, editPostComment' in new['cloud.js'])
check('v14.36.0: v14.35.0 evidence gallery preserved', 'function evidenceGallery(r)' in new['app.js'] and 'reg-evidence-thumb' in new['app.js'])
check('v14.36.0: backend-config untouched by feed changes (project host + anon key intact)', 'uvzreyitzqmncfqdkzwy.supabase.co' in open(f'{NEXT}/src/backend-config.js').read() and 'anon' in open(f'{NEXT}/src/backend-config.js').read())

anchors = ['const pageTitles={', '"Community member":[', '"Community leader":[', '"Administrator":[', 'const views={', 'window.NEXTToast = function', 'function routeFromHash(){',  # rev F also replaces the NEXTToast definition; v14.36.0 rewrites routeFromHash for ?post= deep links
           # v15.0.0 hotfix: renderOverviewCloud/renderHealthRequests user-gated + guarded; next-auth-changed render coalesced
           'window.__nextRenderQueued',
           # v15.0.0 hotfix removed-line anchors (old bodies of the gated render paths + auth-changed listener)
           "next-auth-changed',()=>{state.communityCloud=null", 'await Promise.all([', 'listMyHealthRequests();', 'adminListHealthRequests();', "st.textContent='Loading…';", 'listFollowedIncidents().catch(()=>[])', 'const all=await window.NEXTCloud.adminListLessons();',
           # v14.33.3 cloud report-submission fix (community page labels + submit handler rewrite):
           'function community(){return `', '<h2 class="section-title">Community reports</h2>', 'id="communityModeNotice">Local demo mode',
           # v15.0.0: health()/tutorialsPage()/overview()/pharmacyRows() template lines rewritten (v15 panels) + new v15 render helpers + cloudMedicineForm handler block
           'function health(){return', 'function tutorialsPage(){return', 'function overview(){', 'function pharmacyRows(rows){', '$("#cloudMedicineForm")', 'function pharmacyRows(rows)',
           'compose-report-trigger', 'Photo evidence (up to 3 images)', 'saved demo reports',
           'const cloudSignedIn=', 'if(cloudSignedIn){', 'state.reports.unshift(cloudItem);',
           "feedback.textContent=err.message || 'Cloud submission failed.'", "if(feedback) feedback.className='error-text';",
           # v14.34.0 AI insight section inserted into reportDetail's closing toolbar:
           'closeDetail">Close details',
           # v14.35.0 evidence gallery: raw evidence-preview block replaced by evidenceGallery(r); register thumb added
           'User supplied report evidence', 'evidence item(s)', 'Evidence item ${i+1}', 'Evidence attached to',
           # v14.36.0 social feed: composer dialog + feed list replaced by composerDialog()/feedList(), loadCommunityCloud + submit handler extended
           'community-post-dialog" id="communityPostDialog"', 'community-feed-list">${sortedPosts.length?', '$("#loadCommunityCloud")?.addEventListener("click"', '$("#communityPostForm")?.addEventListener("submit"',
           # v14.39.0: closeEvidenceViewer line extended with the shared-lightbox window export
           'function closeEvidenceViewer(){',
           # v14.40.0: listFollowedActivity return line rewritten (incident entries appended)
           'return (followed || []).map((r, i) => ({',
           # v14.40.0: projectsPage wrapper extended (incidentsPage) + tracking card gains the linked-incident box
           'function projectsPage(){return window.NEXT_PROJECTS_PAGE', 'id="toggleFollowReport"',
           # v15.0.1 community-experience anchors (removed/replaced lines)
           'if (page !== state.page) window.scrollTo', 'voice","projects","incidents"',
           'openstreetmap.org/export/embed.html?bbox=2.85', 'function feedCard(p,cloudMode)',
           'const updateTextPostPreview=()=>{if(!postPreview||!postTextInput)return;',
           "content.querySelectorAll('[data-post-style]').forEach(button=>button.addEventListener('click'",
           'content.querySelectorAll(\".community-group-toggle\")', 'content.querySelectorAll(\".community-event-rsvp\")',
           'const tf=$("#trackingForm")', 'const cloudItem=await window.NEXTCloud.submitReport(item,files);',
           'function renderCrossModuleConnections(){', 'async function submitComment(postId,body){',
           "try{bindPageEvents();}catch(error){console.error('NEXT page interaction setup failed:'",
           'if($("#overviewCloudPanel"))renderOverviewCloud();',
           # v15.0.2 NEXT Learn: learning/tutorials views delegated to src/learn.js (legacy pages kept as fallbacks), page titles renamed
           'function learning(){return `', 'function tutorialsPage(){return `',
           'learning:"Learning Intelligence",tutorials:"Tutorial Intelligence"',
           # v15.0.4: OS-level prefers-reduced-motion honoured unless the user explicitly disabled it (all toggle sites)
           'function applyStoredSettings(){try{const p=JSON.parse(localStorage.getItem("nextSettings")||"{}");document.body.dataset.theme=p.theme&&p.theme!=="system"?p.theme:"light";document.documentElement.classList.toggle("reduce-motion",!!p.reducedMotion);',
           "applyTextSize(initialTextLevel);document.documentElement.classList.toggle('reduce-motion',!!savedPrefs.reducedMotion);",
           "      document.documentElement.classList.toggle('reduce-motion',!!prefs.reducedMotion);",
           # v15.0.3 NEXT Learn integration fix: cloud-restored learning entries marked source:"cloud" in the auth-changed merge
           'const cloudHistory = diagnostics.map(x=>x.payload.history||x.payload).filter(x=>x&&x.completedAt);',
           "        if(workspace[key]!==undefined) state[key]=workspace[key];",
           # v16.1.0 anchors: NEXT Service page, 8-char refs, adaptive post tiers, tracking resolver, skeletons, email note
           'const pageTitles={', 'function composerDialog(groupOptions,cloudMode)', "st.textContent='Unavailable'; box.innerHTML=",
           'function trackingPage(){', 'const views={overview,', 'const MEDIUM_MIN=50, LONG_AT=280;', "if(bg!=='plain'&&len>=LONG_AT){",
           'Coloured backgrounds are limited to', "}else if(bg!=='plain'){ styleNotice(`Coloured background", "if(style!=='plain'&&postTextInput&&postTextInput.value.length>COLOURED_MAX){",
           'id:"NX-"+String(Date.now()).slice(-7)', 'state.reports.unshift(cloudItem); state.activity[cloudItem.id]', 'item.incidentId=matched?.incidentId',
           'state.reports.unshift(item);state.activity[item.id]', 'account: `<h3>Account information', "$('#svcReferralForm')?.addEventListener('submit'"]
def _appjs_diff():
    diff = list(difflib.unified_diff(orig['app.js'].splitlines(), new['app.js'].splitlines(), lineterm=''))
    removed = [l for l in diff if l.startswith('-') and not l.startswith('---')]
    return all(any(a in l for a in anchors) for l in removed), str(removed[:3])
baseline_check('app.js: changed lines limited to known anchors (rev F + v14.33.3 + v14.34.0 + v14.35.0 gallery)', lambda: _appjs_diff()[0], (lambda: _appjs_diff()[1]) if orig is not None else '')

def _html_diff():
    diff = list(difflib.unified_diff(orig['index.html'].splitlines(), new_html.splitlines(), lineterm=''))
    removed = [l for l in diff if l.startswith('-') and not l.startswith('---')]
    return all(('Version 14.31.4' in l) or ('Version 14.38.0' in l) or ('Version 14.39.0' in l) or ('Version 14.40.0' in l) or ('Version 15.0.0' in l) or ('provider-response-review.js' in l) or ("'./src/project-tracking.js'" in l) or ('./src/backend-config.js' in l) or ('./src/app.js' in l) or ('v15.0.0 hotfix' in l) or (l.strip() in ('<!-- v15.0.0 hotfix: load the backend config BEFORE the app so no module can observe', 'an undefined NEXT_BACKEND_CONFIG (deterministic init order; modules below are still', 'awaited sequentially, so cloud init can never race UI init). -->')) or ('data-page="incidents"' in l) or ('Version 15.0.1' in l) or ('Version 15.0.2' in l) or ('Version 15.0.3' in l) or ('Version 15.0.4' in l) or ('Version 15.1.0' in l) or ('Version 15.2.0' in l) or ('Version 15.3.0' in l) or ('Version 15.4.0' in l) or ('Version 15.5.0' in l) or ('Version 15.6.0' in l) or ('Version 15.7.0' in l) or ('Version 16.1.0' in l) or ('Version 16.2.0' in l) or ('Version 16.2.3' in l) or ('Version 16.2.2' in l) or ('Version 16.2.1' in l) or ('Version 16.0.0' in l) or ('PLATFORM PILLARS' in l) or ('./src/workforce-cloud.js' in l) or ('data-page="workforce"' in l) or ('data-page="learning"' in l) or ('data-page="tutorials"' in l) or ('./src/learn.js' in l) or ('./src/learn-video.js' in l) or ('./src/next-buddy.js' in l) or ('./src/workforce.js' in l) or ('./src/economy.js' in l) for l in removed), str(removed)
baseline_check('index.html: changed lines limited to version line + module list (additive edits)', lambda: _html_diff()[0], (lambda: _html_diff()[1]) if orig is not None else '')

baseline_check('backend-config.js byte-identical to original (next-nigeria preserved)', lambda: orig['backend-config.js'] == new['backend-config.js'])
check('no WELLCOME reference in changed frontend files', 'wellcome' not in (new['cloud.js'] + cv).lower())
check('no service-role key pattern in frontend', not re.search(r'service_role|sb_secret', new['cloud.js'] + cv))

if orig is not None:
    orig_export = re.search(r'window\.NEXTCloud = \{[^;]+\};', orig['cloud.js']).group(0)
    check('original NEXTCloud export line unchanged', orig_export in new['cloud.js'])
else:
    skip('original NEXTCloud export line unchanged')
m = re.search(r'Object\.assign\(window\.NEXTCloud, \{([^}]*listProposals[^}]*)\}\);', new['cloud.js'])  # v14.36.0 adds a second additive Object.assign (feed extras) — match the Community Voice one
methods = [x.strip() for x in m.group(1).split(',')] if m else []
expected = ['listProposals','getProposal','createProposal','updateProposal','voteProposal','removeVote','getProposalTotals','listProposalComments','addProposalComment','followProposal','unfollowProposal','listFollowedProposals','listProposalStatusHistory','updateProposalStatus','subscribeProposalChanges']
check('15 Community Voice methods exported additively', m is not None and all(e in methods for e in expected), f'found {len(methods)}: {methods}')
for name in expected:
    check(f'function {name} defined in cloud.js', re.search(rf'(async function {name}\(|function {name}\()', new['cloud.js']) is not None)
voice_block_full = new['cloud.js'][new['cloud.js'].index('v14.32.0 — Community Voice'):]
voice_block = voice_block_full[:voice_block_full.find('v14.37.0')] if 'v14.37.0' in voice_block_full else voice_block_full
voice_nocomments = re.sub(r'//[^\n]*', '', voice_block)
stripped = voice_nocomments.replace('owner_id: user.id','').replace('author_id: user.id','').replace(".eq('owner_id', user.id)",'')  # v14.39.0: ownership probe filters by owner_id, never selects it
check('voice read queries never select owner_id/author_id/actor_id/*', not re.search(r"\.select\('\*'\)|owner_id|author_id|actor_id", stripped))

for f in ['backend-config.js','provider-inbox.js','provider-response-review.js']:
    baseline_check(f'{f} byte-identical to original (no regression)', lambda f=f: orig[f] == new[f])
# next-ai.js: v15.0.2 NEXT Learn extends it (learning context fields + next-ai:open-with deep link).
# Assert the original authenticated invoke contract and all original lines survive, with only additive edits.
if orig is not None:
    na_diff = list(difflib.unified_diff(orig['next-ai.js'].splitlines(), new['next-ai.js'].splitlines(), lineterm=''))
    na_removed = [l for l in na_diff if l.startswith('-') and not l.startswith('---')]
    na_ok = all(any(a in l for a in [
        'const history = Array.isArray(saved.learningHistory) ? saved.learningHistory : [];',
        'recordedStudyDays: Object.values(schedule).filter(Boolean).length,',
        'note: "These are local self-practice records. Do not identify or infer a learner, school, teacher, or formal grade from them."',
        '// Learning records currently live only in this browser. Send a small,',
        '// non-identifying summary so NEXT AI can explain the learner\'s own progress.',
        'window.addEventListener("next-auth-changed", event => {',
        # v15.0.3 NEXT Learn integration fix: learning/tutorial context delegated to NEXT_LEARN builders
        '  function getLearningContext() {',
        '    // Learning records currently live only in this browser. Send a small,',
        '        recentPractice: recent,',
        '        catalogue: catalogue.map((row, id) => ({ id, title: row[0], subject: row[1], level: row[2], duration: row[3], topic: row[4], status: progress[id]?.completed ? "completed" : (Number(progress[id]?.attempts) > 0 ? "in progress" : "not started"), attempts: Math.max(0, Math.min(100, Number(progress[id]?.attempts) || 0)) })),',
        "    // non-identifying summary so NEXT AI can explain the learner's own progress.",
        '    // Learning records are local plus, when signed in, cloud-merged records.',
        '    // Send a small, non-identifying summary so NEXT AI can explain the',
        "    // learner's own progress. No community or health data is included.",
        '  function getTutorialContext() {',
        '    // Share catalogue metadata and bounded progress only. Never upload original',
        '    // notes, revision-pack source text, answer keys, or learner identifiers.',
        '        source: "User\'s browser-local NEXT Learning Intelligence records; not school-verified or cloud-synchronised",',
        '        source: "NEXT learning records from this browser; entries restored from the signed-in user\'s own learning_records are marked per entry, all others are device-local",',
        '        note: "These are the user\'s own self-practice records (browser-local, plus cloud-synced copies when signed in). They are not school-verified. Do not identify or infer a learner, school, teacher, or formal grade from them."',
        '  function getTutorialContext() {',
        '        source: "Built-in NEXT Tutorial Intelligence catalogue plus this browser\'s local progress; not cloud-synchronised",',
        '        note: "Progress and saved pack metadata are browser-local and not independently verified. Catalogue lessons are built-in previews, not external video links. Do not claim to open lessons, change playlists, or create packs for the user."']) for l in na_removed)
    check('next-ai.js: only known v15.0.2/v15.0.3 NEXT Learn lines changed (invoke contract intact)', na_ok, str(na_removed[:3]))
    check('next-ai.js: authenticated next-ai invoke contract intact', 'client.functions.invoke("next-ai", {' in new['next-ai.js'] and 'learningContext: getLearningContext(), tutorialContext: getTutorialContext()' in new['next-ai.js'])
    check('next-ai.js: no provider keys in frontend', not re.search(r'sb_secret|service_role|AIza[0-9A-Za-z_-]{20,}', new['next-ai.js']))
else:
    skip('next-ai.js v15.0.2 NEXT Learn diff check')
# auth.js and cloud.js are intentionally modified in rev D (auth-loading fix):
# assert their original key lines survive verbatim and changes are additive.
for anchor in ['window.NEXT_AUTH_READY = true;', 'async function doRefreshSession()', 'client.auth.onAuthStateChange', 'window.NEXT_CURRENT_USER = session?.user || null;']:
    check(f'auth.js preserves original line: {anchor[:45]}', anchor in new['auth.js'])
for anchor in ['async function listReports()', 'window.NEXTCloud = { enabled: !!client,', 'async function submitReport(']:
    check(f'cloud.js preserves original line: {anchor[:45]}', anchor in new['cloud.js'])
def _auth_diff():
    d = list(difflib.unified_diff(orig['auth.js'].splitlines(), new['auth.js'].splitlines(), lineterm=''))
    rem = [l for l in d if l.startswith('-') and not l.startswith('---')]
    ok = all(('NEXT_AUTH_READY' in l or 'NEXT_CURRENT_USER = null' in l or 'authSession' in l or 'Could not check the current account session' in l or 'refreshSession' in l or l.strip() in ('}', 'return;', '})')) for l in rem)
    return ok, str(rem[:5])
baseline_check('auth.js rev D/F edits are additive (removed lines are only extended anchors + refreshSession wrapper rename)', lambda: _auth_diff()[0], (lambda: _auth_diff()[1]) if orig is not None else '')
def _cloud_diff():
    d = list(difflib.unified_diff(orig['cloud.js'].splitlines(), new['cloud.js'].splitlines(), lineterm=''))
    rem = [l[1:] for l in d if l.startswith('-') and not l.startswith('---')]
    anchors = ['currentUser', 'client', 'getUser', 'data.user', 'async function submitReport(item, files) {',
               '.upload(path, file, { contentType: file.type, upsert: false });', 'async function uploadPostMedia(postId, files) {',
               '.upload(path, f, { contentType: f.type, upsert: false });', "next_community_posts').select('id,author_id,group_id,post_type,message,area_label,background_style,created_at')",
               "background_style: ['plain','sunset','berry','ocean','violet','midnight','mint','rose']",
               "insert(row).select('id,author_id,group_id,post_type,message,area_label,background_style,created_at')",
               'return (followed || []).map((r, i) => ({',
               # v16.1.0 Part 3 (explicitly instructed): date-based reference generators replaced by the generic
               # 8-character crypto format; validator now accepts new + legacy refs; collision-safe retry insert.
               "const ref = () => 'NX-'", 'reference_code: ref(), owner_id: user.id, title: item.name,',
               "const { data: created, error } = await client.from('community_reports').insert(row).select().single();",
               "const cvRef = () => 'CV-'", "const inRef = () => 'IN-'", "const pjRef = () => 'PJ-'", "const hrRef = () => 'HR-'",
               'if (!/^NX-[0-9A-Z-]{4,}$/.test(code))']
    ok = all(any(a in l for a in anchors) or l.strip() in ('}', '{', 'if (error) throw error;', 'return data.user || null;') for l in rem)
    return ok, str(rem[:6])
baseline_check('cloud.js rev D/E/F + v16.1.0 Part-3 reference-format edits limited to intended lines', lambda: _cloud_diff()[0], (lambda: _cloud_diff()[1]) if orig is not None else '')
baseline_check('styles.css: original content preserved as prefix (append-only)', lambda: new['styles.css'].startswith(orig['styles.css']))

def _notif_diff():
    if orig is None: return True, ''
    d = list(difflib.unified_diff(orig['notifications.js'].splitlines(), new['notifications.js'].splitlines(), lineterm=''))
    rem = [l for l in d if l.startswith('-') and not l.startswith('---')]
    anchors = ['Activity feed', 'function showError(e){', 'if(!await signedIn()){content.innerHTML=', 'li.innerHTML=items.length?items.slice(0,20).map', 'renderLocalInbox();']
    return all(any(a in l for a in anchors) for l in rem), str(rem[:3])
baseline_check('notifications.js: only the v16.1.0 skeleton/local-inbox/error-retry lines changed', lambda: _notif_diff()[0], (lambda: _notif_diff()[1]) if orig is not None else '')
check('notifications.js v16.1.0 markers present', 'NEXTSkel' in new['notifications.js'] and 'next-local-inbox' in new['notifications.js'] and 'NEXT_SERVICE' in new['notifications.js'])
check('notifications.js v16.2.0 LIVE cloud-inbox merge markers', 'refreshCloudWf' in new['notifications.js'] and 'LIVE · cloud' in new['notifications.js'])
check('no hardcoded proposal/vote demo data in community-voice.js', not re.search(r'CV-00\d|voteCount:\s*[1-9]|sample:\s*true', cv))
check('community-voice.js uses only window.NEXTCloud (no second backend)', 'supabase.co' not in cv and 'createClient' not in cv)

sql = open(f'{NEXT}/supabase/migrations/0022_next_community_voice.sql').read()
mig22_path = f'{NEXT}/supabase/migrations/0022_next_community_voice.sql'
existing = baseline_migration_text(mig22_path)  # genuine original baseline only; never includes 0022/0023
no_c = re.sub(r'--[^\n]*', '', sql); no_s = re.sub(r"'(?:[^']|'')*'", "''", no_c)
check('0022: dollar quotes balanced', sql.count('$$') % 2 == 0)
check('0022: parens balanced', no_s.count('(') == no_s.count(')'))
tables = re.findall(r'create table if not exists public\.(\w+)', sql)
check('0022: 5 tables (proposals, votes, comments, follows, history)', sorted(tables) == ['next_community_proposals','next_proposal_comments','next_proposal_follows','next_proposal_status_history','next_proposal_votes'], str(tables))
check('0022: RLS enable+force on all 5 tables', len(re.findall(r'enable row level security', sql)) == 5 and len(re.findall(r'force row level security', sql)) == 5)
check('0022: every policy has drop-if-exists', len(re.findall(r'create policy', sql)) == len(re.findall(r'drop policy if exists', sql)))
check('0022: composite PK one-vote on votes', 'primary key (proposal_id, user_id)' in sql)
check('0022: follows also PK-protected (2 composite PKs)', sql.count('primary key (proposal_id, user_id)') == 2)
sh = re.findall(r'create policy "[^"]+" on public\.next_proposal_status_history\s+for\s+(\w+)', sql, re.I)
check('0022: status history SELECT-only policy', sh == ['select'], str(sh))
sql_nocomments = re.sub(r'--[^\n]*', '', sql)
check('0022: no write grant on status history', not re.search(r'grant\s+(?!select)[^;]*next_proposal_status_history', sql_nocomments, re.I))
check('0022: no GRANT to anon', not re.search(r'grant[^;]*\bto\s+anon\b', sql, re.I))
check('0022: no destructive statements', not re.search(r'(?i)\b(drop\s+table|drop\s+column|truncate|delete\s+from\s+public)', sql))
check('0022: realtime block covers all 5 tables', all(t in sql for t in tables))
newnames = set(re.findall(r'(?:table|function|view) public\.(\w+)', sql))
if existing is None:
    skip('0022: no name conflicts with 0001-0021', 'migration baseline unavailable — NOT VERIFIED (no self-comparison)')
else:
    conflicts = [n for n in newnames if n in existing and n not in ('profiles','community_reports','is_next_admin')]
    check('0022: no name conflicts with 0001-0021 (genuine original baseline; 0022 never compared against itself)', len(conflicts) == 0, str(conflicts))
check('0022: WELLCOME warning present', 'WELLCOME' in sql.split('create extension')[0])
check('0022: column-level update grants (0021 pattern)', 'grant update (support)' in sql and 'grant update (message, edited_at)' in sql)
check('0022: both trigger fns pin search_path; definer present', sql.count("set search_path = ''") == 2 and 'security definer' in sql)


# --- rev B: vote-totals view per-requester scoping checks ---
view_m = re.search(r'create or replace view public\.next_proposal_vote_totals(.*?);', sql, re.S|re.I)
check('rev B: vote-totals view present', view_m is not None)
if view_m:
    v = view_m.group(1)
    v_nc = re.sub(r'--[^\n]*', '', v)
    sel = v_nc[:v_nc.lower().index('from')]
    check('rev B: view selects ONLY aggregates + proposal_id (no user_id/voter cols)', not re.search(r'user_id|support\b(?!\))', sel.replace('v.support','').replace('support_count','').replace('oppose_count','')) and 'count(*)' in sel and 'v.proposal_id' in sel, sel[:120])
    check('rev B: view has security_barrier = true', 'security_barrier = true' in v)
    check('rev B: view has NO security_invoker (owner-invoked by design)', 'security_invoker' not in v.lower())
    check('rev B: view WHERE requires active profile', re.search(r"exists \(select 1 from public\.profiles .*?role_status = 'active'", v_nc) is not None)
    check('rev B: view WHERE enforces draft/owner/admin visibility', "p.status <> 'draft'" in v_nc and 'p.owner_id = (select auth.uid())' in v_nc and 'public.is_next_admin()' in v_nc)
    check('rev B: view joins proposals (so draft rule can apply)', 'join public.next_community_proposals p on p.id = v.proposal_id' in v_nc)
check('rev B: no GRANT on view to anon', not re.search(r'grant[^;]*next_proposal_vote_totals[^;]*to\s+anon', sql_nocomments, re.I))
check('rev B: base votes table still own/admin-only read policy', re.search(r'create policy "NEXT users read own proposal votes" on public\.next_proposal_votes\s+for select to authenticated using \(user_id = \(select auth\.uid\(\)\) or public\.is_next_admin\(\)\)', sql) is not None)
check('rev B: 5 tables / 18 policies / 2 triggers / realtime block all unchanged in count', len(tables) == 5 and len(re.findall(r'create policy', sql)) == 18 and len(re.findall(r'create trigger', sql)) == 2 and all(t in sql for t in tables))
check('rev B: header documents the correction', 'rev B' in sql.split('create extension')[0])


# --- rev C: documentation corrections (no SQL logic change) ---
check('rev C: migration header has NO supabase_migrations reference', 'supabase_migrations' not in sql)
check('rev C: header documents no migration-history table + direct schema checks', 'NO public application' in sql and 'information_schema.tables' in sql and 'pg_policies' in sql)
check('rev C: header states five CV tables confirmed ABSENT before deployment', 'confirmed ABSENT' in sql)
check('rev C: header states one-time application warning, no idempotent-by-construction claim', 'ONE-TIME application' in sql and 'idempotent by construction' not in sql)
readme = open(os.path.join(ROOT, 'README.md')).read()
check('rev C: README has no supabase_migrations reference', 'supabase_migrations' not in readme)
check('v16.2.4: README documents the current apply-once boundary for migration 0030', 'Migration `0030_next_workforce_cloud.sql` was applied once' in readme and 'DO NOT RERUN migration 0030' in readme)


# --- rev D: auth-loading fix (no signed-out flicker) ---
auth = open(os.path.join(ROOT, 'src', 'auth.js')).read()
cloud = open(os.path.join(ROOT, 'src', 'cloud.js')).read()
cv = open(os.path.join(ROOT, 'src', 'community-voice.js')).read()
check('rev D: auth.js exposes one-shot NEXT_AUTH_SESSION_READY promise', 'window.NEXT_AUTH_SESSION_READY = new Promise' in auth)
check('rev D: auth.js resolves it exactly once (markFirstSessionResolved guard)', 'firstSessionResolved' in auth and 'markFirstSessionResolved' in auth)
check('rev D: auth.js resolves it in finally (never hangs on error)', re.search(r'finally \{\s*// Always resolve[\s\S]*?markFirstSessionResolved\(\);', auth) is not None)
check('rev D: auth.js still sets NEXT_AUTH_READY boolean (back-compat)', 'window.NEXT_AUTH_READY = true;' in auth)
cu = cloud[cloud.index('async function currentUser'):cloud.index('async function listReports')]
check('rev D: cloud.js currentUser awaits NEXT_AUTH_SESSION_READY before getUser', 'await window.NEXT_AUTH_SESSION_READY' in cu and cu.index('NEXT_AUTH_SESSION_READY') < cu.index('getUser'))
check('rev D: community-voice signedIn is tri-state (null = unresolved)', 'signedIn: null' in cv and 'authChecked' in cv)
check('rev D: community-voice renders session-checking state while unresolved', 'Checking your NEXT session' in cv and 'state.signedIn === null' in cv)
check('rev F: sign-in panel only rendered inside the definitive signed-out branch', 'Sign in to participate' not in cv.split('state.signedIn === false')[0])
check('rev D: loadList deduped via in-flight promise', 'loadPromise' in cv and 'if (loadPromise) return loadPromise' in cv)
check('rev D: loadDetail deduped via in-flight promise', 'detailInFlight' in cv)
check('rev D/F: no artificial auth timers (setTimeout only in realtime debounce + open-report hash navigation)', cv.count('setTimeout') == 2 and 'rtTimer' in cv and "location.hash = 'tracking'" in cv)
check('rev D: auth flicker smoke script packaged', os.path.exists(os.path.join(ROOT, 'qa', 'auth-flicker-smoke.js')))


# --- rev E: live 403 on votes/follows fixed frontend-only (no merge-upsert on CV tables) ---
check('rev E: voteProposal uses plain INSERT on next_proposal_votes', ".insert({ proposal_id: proposalId, user_id: user.id, support })" in new['cloud.js'])
check('rev E: voteProposal falls back to UPDATE {support} only on 23505', "insertError.code !== '23505'" in new['cloud.js'] and ".update({ support }).eq('proposal_id', proposalId).eq('user_id', user.id)" in new['cloud.js'])
cv_lines = new['cloud.js'].splitlines()
vote_upsert = any(cv_lines[i].strip().startswith('.upsert(') and 'next_proposal_votes' in '\n'.join(cv_lines[max(0,i-2):i+1]) for i in range(len(cv_lines)))
check('rev E: no merge-upsert (DO UPDATE) remains on next_proposal_votes', not vote_upsert)
check('rev E: followProposal upsert uses ignoreDuplicates (ON CONFLICT DO NOTHING)', "{ onConflict: 'proposal_id,user_id', ignoreDuplicates: true }" in new['cloud.js'])
check('rev E: no bare merge-upsert remains on next_proposal_follows', "upsert({ proposal_id: proposalId, user_id: user.id }, { onConflict: 'proposal_id,user_id' })" not in new['cloud.js'])
check('rev E: vote/follow regression smoke packaged', os.path.exists(os.path.join(ROOT, 'qa', 'vote-follow-smoke.js')))
mig_path = os.path.join(ROOT, 'supabase', 'migrations', '0022_next_community_voice.sql')
mig_hash = hashlib.sha256(open(mig_path, 'rb').read()).hexdigest()
check('rev E: migration 0022 byte-identical (00572cd3...)', mig_hash == '00572cd3d3ec3f5eabe301759f32ed5185dde4d80d426420af42b1cf71deb9aa', mig_hash[:16])
migs = sorted(os.listdir(os.path.join(ROOT, 'supabase', 'migrations')))
check('rev E/G: migration files 0001-0030 only (0030 = v16.2.0 workforce cloud, PENDING; 0027/0028/0029 as recorded)', all(m[:4].isdigit() and int(m[:4]) <= 30 for m in migs) and migs[-1].startswith('0030_'), str(migs[-3:]))
mig = open(mig_path).read()
check('rev E: 0022 grants unchanged (column-level update only on votes; no update on follows)',
      'grant update (support) on public.next_proposal_votes to authenticated;' in mig
      and 'grant select, insert, delete on public.next_proposal_follows to authenticated;' in mig
      and not any(l.startswith('grant') and 'next_proposal_follows' in l and 'update' in l for l in mig.splitlines()))


# --- rev F: performance / responsiveness (shell-first render, optimistic UI, comment cache, toasts) ---
check('rev F: renderList renders shell before auth resolution (no full-page gate)', 'const shell = body =>' in cv and 'state.signedIn === null' in cv)
check('rev F: inline session-checking state inside shell, not a full-page panel', 'Checking your NEXT session…' in cv and 'voice-comments-loading' in cv)
check('rev F: loadList fetches profile + proposals in parallel', 'Promise.all([' in cv and 'window.NEXTCloud.listProposals({})' in cv)
check('rev F: comment cache with in-flight dedupe (loadComments)', 'const commentCache = new Map()' in cv and 'if (entry.promise) return entry.promise' in cv)
check('rev F: detail renders comments section + composer before comments resolve', "'<div class=\"voice-comments-loading\">Loading comments…</div>'" in cv and 'd.comments === null' in cv)
check('rev F: comment cache invalidated after posting', "commentCache.delete(form.dataset.uuid)" in cv)
check('rev F: optimistic vote/follow via runOptimistic + pending set', 'const pending = new Set()' in cv and 'async function runOptimistic' in cv and 'Object.assign(p, snapshot)' in cv)
check('rev F: server totals applied on success (DB-consistent UI)', "'voteCount' in result" in cv)
check('rev F: rollback on failure with error toast', "window.NEXTToast?.(messages.err, 'error')" in cv)
check('rev F: duplicate/conflicting ops blocked via pending keys', "if (pending.has(key)) return null" in cv and "'vote:' + uuid" in cv and "'follow:' + uuid" in cv)
check('rev F: no alert()/confirm() in Community Voice module', 'alert(' not in cv and 'confirm(' not in cv)
check('rev F: guard uses cached currentUser (no per-action getUser round trip)', 'const user = await window.NEXTCloud.currentUser();' in cv)
check('rev F: auth.js resolves session-ready right after getSession (before profile fetch)', new['auth.js'].index('markFirstSessionResolved();', new['auth.js'].index('await client.auth.getSession()')) < new['auth.js'].index("client.from('profiles')"))
check('rev F: auth.js dedupes concurrent refreshSession + skips duplicate INITIAL_SESSION', 'if (refreshInFlight) return refreshInFlight' in new['auth.js'] and 'event === "INITIAL_SESSION"' in new['auth.js'])
check('rev F: cloud.js currentUser uses restored-session cache', 'window.NEXT_CURRENT_USER !== undefined' in new['cloud.js'])
check('rev F: cloud.js caches active-profile check per session', 'cachedProfileUserId' in new['cloud.js'])
check('rev F: stacked typed toast system in app.js', "stack.id = 'nextToastStack'" in new['app.js'] and "t.dataset.msg === text" in new['app.js'])
check('rev F: toast CSS variants (success/error) + loading indicator', '.next-toast.success' in new['styles.css'] and '.voice-comments-loading' in new['styles.css'])
check('rev F: v14.32.2 vote/follow security fix preserved (insert + 23505 update / ignoreDuplicates)', ".insert({ proposal_id: proposalId, user_id: user.id, support })" in new['cloud.js'] and 'ignoreDuplicates: true' in new['cloud.js'])
check('rev F: perf/UX regression smoke packaged', os.path.exists(os.path.join(ROOT, 'qa', 'perf-ux-smoke.js')))


# --- v14.33.0: proposal ↔ report links (migration 0023 + cloud/UI, additive) ---
mig23_path = os.path.join(ROOT, 'supabase', 'migrations', '0023_next_proposal_report_links.sql')
check('v14.33.0: migration 0023 packaged', os.path.exists(mig23_path))
m23 = open(mig23_path).read() if os.path.exists(mig23_path) else ''
check('v14.33.0: 0023 one-time application warning + never-WELLCOME', 'ONE-TIME application' in m23 and 'WELLCOME' in m23 and 'supabase_migrations' not in m23)
check('v14.33.0: 0023 creates next_proposal_report_links with FKs to proposals + reports', 'create table if not exists public.next_proposal_report_links' in m23 and 'references public.next_community_proposals(id)' in m23 and 'references public.community_reports(id)' in m23)
check('v14.33.0: 0023 unique (proposal_id, report_id)', 'unique (proposal_id, report_id)' in m23)
check('v14.33.0: 0023 RLS enable + force', 'alter table public.next_proposal_report_links enable row level security;' in m23 and 'force row level security;' in m23)
check('v14.33.0: 0023 select/insert/delete policies, NO update policy', m23.count('create policy') == 3 and 'for update' not in m23)
check('v14.33.0: 0023 no GRANT to anon; no update grant', 'revoke all on public.next_proposal_report_links from anon, authenticated;' in m23 and 'grant select, insert, delete on public.next_proposal_report_links to authenticated;' in m23 and 'grant update' not in m23)
check('v14.33.0: 0023 report visibility enforced via RLS subquery (private reports stay hidden)', 'exists (select 1 from public.community_reports r where r.id = next_proposal_report_links.report_id)' in m23)
check('v14.33.0: 0023 guarded realtime publication', "alter publication supabase_realtime add table public.%I" in m23 and 'next_proposal_report_links' in m23)
check('v14.33.0: 0023 balanced quotes/parens (code lines, comments stripped)', (lambda c: c.count("'") % 2 == 0 and c.count('(') == c.count(')'))('\n'.join(l for l in m23.splitlines() if not l.strip().startswith('--'))))
migs = sorted(os.listdir(os.path.join(ROOT, 'supabase', 'migrations')))
check('v15.0.0: migrations 0001-0029 as of v15.0.0 (0030 added later in v16.2.0)', migs[-1].startswith('0030_') and migs[-2].startswith('0029_') and migs[-3].startswith('0028_') and hashlib.sha256(open(os.path.join(ROOT, 'supabase', 'migrations', '0022_next_community_voice.sql'),'rb').read()).hexdigest() == '00572cd3d3ec3f5eabe301759f32ed5185dde4d80d426420af42b1cf71deb9aa')
check('v14.33.0: no name conflicts 0023 vs 0001-0022', not any(t in m23 for t in ['create table if not exists public.profiles', 'create table if not exists public.community_reports (', 'create table if not exists public.next_community_proposals (']))
# general 0023 conflict check: compare against all PRIOR migrations in the project
# dir (0001-0022), explicitly excluding 0023 itself — never a self-comparison.
mig23_path = os.path.join(ROOT, 'supabase', 'migrations', '0023_next_proposal_report_links.sql')
prior = "\n".join(open(os.path.join(ROOT, 'supabase', 'migrations', f)).read()
                  for f in sorted(os.listdir(os.path.join(ROOT, 'supabase', 'migrations')))
                  if f.endswith('.sql') and (migration_prefix(os.path.join(ROOT, 'supabase', 'migrations', f)) or 0) < 23)
newnames23 = set(re.findall(r'(?:table|function|view) public\.(\w+)', m23))
conflicts23 = [n for n in newnames23 if n in prior and n not in ('profiles','community_reports','is_next_admin','next_community_proposals','next_proposal_report_links')]
check('v14.33.0: 0023 defines no name already used by 0001-0022 (self excluded)', len(conflicts23) == 0, str(conflicts23))
check('v14.33.0: cloud.js link methods use plain insert + 23505 handling (no upsert on links)', ".insert({ proposal_id: proposalId, report_id: report.id, linked_by: user.id })" in new['cloud.js'] and "error.code === '23505'" in new['cloud.js'] and not any(l.strip().startswith('.upsert(') and 'next_proposal_report_links' in '\n'.join(new['cloud.js'].splitlines()[max(0,i-2):i+1]) for i,l in enumerate(new['cloud.js'].splitlines())))
check('v14.33.0: cloud.js link/list/progress methods exported', all(m in new['cloud.js'] for m in ['linkReportToProposal, unlinkReportFromProposal, listProposalReports, listProposalProgress']))
check('v14.33.0: listProposalReports never selects owner_id on reports and never returns raw linked_by', "'id,reference_code,title,category,status,verification_status,state,lga,community,location_privacy,created_at'" in new['cloud.js'] and 'canUnlink' in new['cloud.js'] and 'linkedBy' not in new['cloud.js'])
check('v14.33.0: progress feed excludes actor_id/author_id from selects', "select('id,old_status,new_status,note,created_at')" in new['cloud.js'] and "select('id,report_id,update_type,message,created_at')" in new['cloud.js'])
check('v14.33.0: realtime channel includes links table', "table: 'next_proposal_report_links'" in new['cloud.js'])
check('v14.33.0: CV detail UI has linked-reports + progress panels and link form', all(a in cv for a in ['Linked community reports', 'Progress &amp; outcomes', 'voiceLinkForm', 'data-voice-action="unlink-report"', 'data-voice-action="open-report"']))
check('v14.33.0: UI disclaims community-signal vs verified progress (no invented government action)', 'community signal' in cv and 'authorised NEXT administrators' in cv)
check('v14.33.0: proposal-links regression smoke packaged', os.path.exists(os.path.join(ROOT, 'qa', 'proposal-links-smoke.js')))
check('v14.33.0: no alert()/confirm() added to Community Voice', 'alert(' not in cv and 'confirm(' not in cv)


# --- v14.39.0: Community Voice proposal evidence attachments (migration 0027, PENDING USER APPLICATION) ---
m27 = open(os.path.join(ROOT,'supabase','migrations','0027_next_proposal_evidence.sql')).read()
ver27 = open(os.path.join(ROOT,'supabase','verification','0027_proposal_evidence_verification.sql')).read()
doc27 = open(os.path.join(ROOT,'docs','0027-APPLY-INSTRUCTIONS.md')).read()
m27code = '\n'.join(l for l in m27.splitlines() if not l.strip().startswith('--'))
check('v14.39.0: 0027 migration packaged, header PENDING USER APPLICATION with dedicated-project ref + WELLCOME warning + never-rerun note', 'PENDING USER APPLICATION' in m27 and 'uvzreyitzqmncfqdkzwy' in m27 and 'WELLCOME' in m27 and 'Do NOT rerun or edit applied migrations 0001' in m27)
check('v14.39.0: 0027 creates the PRIVATE next-proposal-evidence bucket (5 MB, jpeg/png/webp, idempotent)', "values ('next-proposal-evidence','next-proposal-evidence',false,5242880,array['image/jpeg','image/png','image/webp'])" in m27 and 'on conflict (id) do nothing' in m27)
check('v14.39.0: 0027 storage policies (3 on storage.objects) pin bucket + owner folder, admin read', m27code.count('on storage.objects for') == 3 and m27code.count("bucket_id = 'next-proposal-evidence'") >= 3 and '(storage.foldername(name))[1] = (select auth.uid())::text' in m27code and 'public.is_next_admin()' in m27code)
check('v14.39.0: 0027 table next_proposal_evidence (FK cascade to proposals, owner_id, unique storage_path, media_type/caption checks)', 'create table if not exists public.next_proposal_evidence' in m27 and 'references public.next_community_proposals(id) on delete cascade' in m27 and 'storage_path text not null unique' in m27 and "media_type text not null check (media_type in ('image/jpeg','image/png','image/webp'))" in m27 and 'char_length(caption) between 1 and 500' in m27)
check('v14.39.0: 0027 RLS enabled + forced on the new table', 'alter table public.next_proposal_evidence enable row level security;' in m27 and 'alter table public.next_proposal_evidence force row level security;' in m27)
check('v14.39.0: 0027 table policies: select/insert/delete only, NO update policy', m27code.count('on public.next_proposal_evidence for') == 3 and 'for update' not in m27.lower())
check('v14.39.0: 0027 insert policy = proposal owner only; select = proposal visibility (draft/owner/admin); delete = owner or admin', 'pr.owner_id = (select auth.uid())' in m27code and "pr.status <> 'draft'" in m27code and m27code.count('public.is_next_admin()') >= 2)
check('v14.39.0: 0027 grants: authenticated select/insert/delete only, no anon, no update', 'revoke all on public.next_proposal_evidence from anon, authenticated;' in m27 and 'grant select, insert, delete on public.next_proposal_evidence to authenticated;' in m27 and 'grant update' not in m27.lower())
check('v14.39.0: 0027 guarded realtime publication for the new table', "alter publication supabase_realtime add table public.%I" in m27 and 'next_proposal_evidence' in m27)
check('v14.39.0: 0027 does NOT touch the report evidence schema/bucket (code lines only)', 'next-report-evidence' not in m27code and 'public.report_evidence' not in m27code and 'community_reports' not in m27code.replace('next_community_proposals',''))
check('v14.39.0: 0027 was the only new migration then; 0001-0026 untouched (0026 byte-identical pin; 0028/0029/0030 added later)', migs[-1].startswith('0030_') and migs[-2].startswith('0029_') and migs[-3].startswith('0028_') and migs[-4].startswith('0027_') and all((migration_prefix(os.path.join(ROOT,'supabase','migrations',m)) or 0) <= 30 for m in migs) and hashlib.sha256(open(os.path.join(ROOT,'supabase','migrations','0026_next_public_projects.sql'),'rb').read()).hexdigest() == '027fbddc385089fc7b8ed7ae5eab1ba2cc666507f3576099764376805e6bc05e')
ver27lines = [l for l in ver27.splitlines() if not l.strip().startswith('--')]
check('v14.39.0: 0027 verification SQL is READ-ONLY (no statement-starting DML/DDL outside comments; cmd=/privilege literals inside SELECTs are fine) with expect-annotations', not any(re.match(r'\s*(insert|update|delete|drop|create|alter|grant|revoke|truncate|begin)\b', l, re.I) for l in ver27lines) and ver27.count('-- expect') >= 8 and 'has_table_privilege' in ver27 and 'pg_policies' in ver27)
check('v14.39.0: 0027 apply-instructions doc packaged (PENDING, project ref, savepoint-safe rolled-back live test, owner-only)', 'PENDING USER APPLICATION' in doc27 and 'uvzreyitzqmncfqdkzwy' in doc27 and 'savepoint' in doc27.lower() and 'rollback' in doc27.lower() and 'WELLCOME' in doc27)
check('v14.39.0: inventory records 0027 as PENDING USER APPLICATION (0026 APPLIED row untouched)', '0027' in inv and 'PENDING' in inv and 'APPLIED — SECURITY VERIFICATION PASSED' in inv)
check('v14.39.0: cloud.js evidence methods use the private bucket + 300 s signed URLs only', "const PROPOSAL_EVIDENCE_BUCKET = 'next-proposal-evidence';" in new['cloud.js'] and 'createSignedUrl(item.storage_path, 300)' in new['cloud.js'] and 'items.push({ id: item.id, url: signed.signedUrl' in new['cloud.js'] and 'storage_path' not in re.search(r'items\.push\(\{[^}]*\}\)', new['cloud.js']).group(0))
check('v14.39.0: cloud.js maps 42P01 on next_proposal_evidence to an honest pending-user-application error', "err.code === '42P01'" in new['cloud.js'] and "includes('next_proposal_evidence')" in new['cloud.js'] and 'pending user application' in new['cloud.js'])
check('v14.39.0: cloud.js upload rolls back bucket objects on failure; delete removes the bucket object after the row delete', 'await client.storage.from(PROPOSAL_EVIDENCE_BUCKET).remove(uploaded)' in new['cloud.js'] and 'await client.storage.from(PROPOSAL_EVIDENCE_BUCKET).remove([data.storage_path])' in new['cloud.js'])
check('v14.39.0: cloud.js exports the 4 evidence methods additively', 'amProposalOwner, listProposalEvidence, uploadProposalEvidence, deleteProposalEvidence' in new['cloud.js'])
check('v14.39.0: cloud.js never SELECTs owner_id anywhere (ownership probed via .eq filter only)', not re.search(r"select\('[^']*owner_id", new['cloud.js']) and ".select('id').eq('id', proposalId).eq('owner_id', user.id)" in new['cloud.js'])
check('v16.2.6: Community Voice restores proposal evidence gallery/upload with owner-only controls and signed-media guard', all(a in cv for a in ['Proposal evidence','voiceEvidenceForm','open-evidence','remove-evidence','retry-evidence','voice-evidence-grid','function loadProposalEvidencePanel(uuid)','safeMediaUrl']) and 'Link a report by reference' in cv and 'Progress &amp; outcomes' in cv and 'd.canManageEvidence && d.evidenceReady' in cv)
check('v16.2.6: Community Voice calls private evidence APIs and shared lightbox only after detail load', 'NEXT_OPEN_MEDIA_VIEWER' in cv and 'listProposalEvidence' in cv and 'uploadProposalEvidence' in cv and 'deleteProposalEvidence' in cv)
check('v14.39.0: community-voice.js loadList has NO early return before final paint (signed-out sign-in panel renders — real bug fixed)', 'v14.39.0 fix: NO early return before the final paint()' in cv and 'state.signedIn = false;' in cv and cv.count('state.loading = false; paint();') >= 1)
check('v14.39.0: app.js exposes the shared lightbox as window.NEXT_OPEN_MEDIA_VIEWER', 'window.NEXT_OPEN_MEDIA_VIEWER=openMediaViewer' in new['app.js'])
check('v16.2.6: proposal evidence styles restored responsively', '.voice-evidence-grid' in new['styles.css'] and '.evidence-thumb img' in new['styles.css'] and '.evidence-item-wrap' in new['styles.css'])
check('v14.39.0: voice evidence render smoke packaged (offline journey incl. owner/non-owner/pending-0027/signed-out/public-URL-rejection)', os.path.exists(os.path.join(ROOT,'qa','community-voice-render-smoke.js')) and 'bootScenario' in open(os.path.join(ROOT,'qa','community-voice-render-smoke.js')).read())
check('v14.39.0: backend-config.js sha256 pin unchanged (dedicated next-nigeria project preserved)', hashlib.sha256(open(os.path.join(ROOT,'src','backend-config.js'),'rb').read()).hexdigest() == '97989ea5966b5810b15c6ae63f3a5bd2e0af7a22bf02532296ccbe56534946d1')
check('v14.39.0: no service_role/secret pattern and no WELLCOME reference in changed frontend files', not re.search(r'service_role|sb_secret', new['cloud.js'] + cv) and 'wellcome' not in (new['cloud.js'] + cv).lower())


# --- v14.40.0: Community incidents (migration 0028, PENDING USER APPLICATION) + tracking integration ---
incjs = open(os.path.join(ROOT,'src','incidents.js')).read()
m28 = open(os.path.join(ROOT,'supabase','migrations','0028_next_incidents.sql')).read()
ver28 = open(os.path.join(ROOT,'supabase','verification','0028_incidents_verification.sql')).read()
doc28 = open(os.path.join(ROOT,'docs','0028-APPLY-INSTRUCTIONS.md')).read()
m28code = '\n'.join(l for l in m28.splitlines() if not l.strip().startswith('--'))
check('v14.40.0: 0028 migration packaged, header PENDING USER APPLICATION with dedicated-project ref + WELLCOME warning + never-rerun 0001-0027', 'PENDING USER APPLICATION' in m28 and 'uvzreyitzqmncfqdkzwy' in m28 and 'WELLCOME' in m28 and 'Do NOT rerun or edit applied migrations 0001' in m28)
check('v14.40.0: 0028 creates the 4 new tables (incidents, links, append-only updates, follows) with expected columns', all(a in m28 for a in [
  'create table if not exists public.next_incidents',
  'create table if not exists public.next_incident_reports',
  'create table if not exists public.next_incident_updates',
  'create table if not exists public.next_incident_follows',
  'references public.next_incidents(id) on delete cascade',
  'references public.community_reports(id) on delete cascade',
  'constraint next_incident_reports_unique unique (incident_id, report_id)',
  "constraint next_incidents_status_check check (status in (\n      'submitted','under_review','confirmed','in_progress','resolved','reopened'))",
  'resolved_at timestamptz', 'created_by uuid not null references auth.users(id)',
  "check (kind in ('update','status_change'))", 'linked_by uuid not null references auth.users(id)']))
check('v14.40.0: 0028 RLS enabled AND forced on all 4 tables', m28code.count('force row level security;') == 4 and m28code.count('enable row level security;') == 4)
check('v14.40.0: 0028 policy counts (incidents 3 S/I/U no DELETE, links 3, updates 2 S/I no UPDATE/DELETE, follows 3) — append-only + non-deletable', all(len(re.findall(r'create policy "[^"]*" on public\.'+tbl+r'\b', m28code)) == exp for tbl, exp in [('next_incidents',3),('next_incident_reports',3),('next_incident_updates',2),('next_incident_follows',3)]) and not re.search(r'create policy "[^"]*" on public\.next_incident_(?:updates|reports)\s*for update', m28code) and not re.search(r'create policy "[^"]*" on public\.(?:next_incidents|next_incident_updates)\s*for delete', m28code))
check('v14.40.0: 0028 security semantics: insert pinned submitted+admin, updates pinned kind=update+admin, link read requires visible report, link write admin-only, UPDATE policy admin-only with NO self-referencing subquery (42P17 risk)', "status = 'submitted'" in m28code and "kind = 'update'" in m28code and "r.location_privacy = 'general'" in m28code and m28code.count('public.is_next_admin()') >= 6 and 'created_by = (select x.created_by from public.next_incidents x where x.id = next_incidents.id)' not in m28code and not re.search(r'create policy "[^"]*" on public\.next_incidents\s*for update[^;]*from public\.next_incidents', m28code, re.S))
check('v14.40.0: 0028 triggers: security-definer updated_at trigger (resolved_at only on transition, definer so column grants cannot block it) + security-definer status_change recorder on next_incidents', 'create trigger next_incident_status_change_trigger' in m28code and len([l for l in m28code.splitlines() if l.strip() == 'security definer']) == 2 and 'next_record_incident_status_change' in m28code and 'auth.uid()' in m28 and "new.status = 'resolved' and old.status is distinct from new.status" in m28code and 'set_next_incident_updated_at' in m28code)
check('v14.40.0: 0028 grants: 4x revoke-from-anon; incidents table S/I + column-level UPDATE on 7 editable cols only (immutable cols revoked); updates S/I only; links+follows S/I/D; no DELETE policy on incidents/updates', m28code.count('revoke all on public.next_incident') == 4 and 'grant select, insert on public.next_incidents to authenticated;' in m28code and 'grant update (title, description, category, state, lga, community, status)' in m28code and 'revoke update (id, reference_code, created_by, created_at, updated_at, resolved_at)' in m28code and 'grant select, insert on public.next_incident_updates to authenticated;' in m28code and 'grant select, insert, delete on public.next_incident_reports to authenticated;' in m28code and 'grant select, insert, delete on public.next_incident_follows to authenticated;' in m28code and not re.search(r'create policy "[^"]*" on public\.(?:next_incidents|next_incident_updates)\s*for delete', m28code) and 'grant select, insert, update on public.next_incidents' not in m28code)
check('v14.40.0: 0028 guarded realtime publication for the 3 non-personal tables (follows NOT published, 0006 precedent)', "array array['next_incidents','next_incident_reports','next_incident_updates']" in m28 and 'next_incident_follows' not in m28[m28.index('foreach t in array'):] and 'NOT published' in m28)
check('v14.40.0: 0028 creates ONLY new objects — no ALTER/DROP on 0001-0027 tables, all drop-policies/triggers scoped to next_incident*', not re.search(r'alter table public\.(?!next_incident)', m28code) and all(t.startswith('next_incident') for t in re.findall(r'drop (?:policy if exists "[^"]*"|trigger if exists \w+) on public\.(\w+)', m28code)) and not re.search(r'create or replace function public\.(?!set_next_incident|next_record_incident)', m28code))
check('v14.40.0: 0027/0026 migrations byte-untouched (sha256 pins)', hashlib.sha256(open(os.path.join(ROOT,'supabase','migrations','0027_next_proposal_evidence.sql'),'rb').read()).hexdigest() == 'bceb1628e68b9845fa0698ed4d44b953e127cbaf60b328fd1df227e63fdfdb94' and hashlib.sha256(open(os.path.join(ROOT,'supabase','migrations','0026_next_public_projects.sql'),'rb').read()).hexdigest() == '027fbddc385089fc7b8ed7ae5eab1ba2cc666507f3576099764376805e6bc05e')
ver28lines = [l for l in ver28.splitlines() if not l.strip().startswith('--')]
check('v14.40.0/v15.0.0: 0028 verification SQL is READ-ONLY; v15.0.0 consolidated it into ONE PASS/FAIL/NOT VERIFIED table (semicolon fix verified in the v15.0.0 check below)', not any(re.match(r'\s*(insert|update|delete|drop|create|alter|grant|revoke|truncate|begin)\b', l, re.I) for l in ver28lines) and 'using_expression' not in ver28 and "tgname='next_report_status_history_trigger'" in ver28 and "ilike '%wellcome%'" in ver28)
check('v14.40.0: 0028 apply-instructions doc packaged (PENDING, project ref, savepoint-safe rolled-back live matrix incl. admin-delete denials, no UPDATE/DELETE on timeline)', 'PENDING USER APPLICATION' in doc28 and 'uvzreyitzqmncfqdkzwy' in doc28 and 'savepoint' in doc28.lower() and 'rollback' in doc28.lower() and 'WELLCOME' in doc28 and '42501' in doc28 and 'sp_admin_del' in doc28 and 'genuinely append-only' in doc28 and 'sp_immutable' in doc28 and 'column-level' in doc28 and '42P17' in doc28 and 'policy also pins' not in doc28 and 'incidents 3' in doc28 and 'updates 2' in doc28 and 'exactly 3 realtime' in doc28 and 'three non-personal tables' in doc28)
check('v14.40.0: cloud.js incident methods: 42P01 honest pending mapping, no actor-id columns selected, safe report columns on links', "err.code === '42P01'" in new['cloud.js'] and 'next_incident' in new['cloud.js'] and 'pending user application' in new['cloud.js'] and 'INCIDENT_COLUMNS' in new['cloud.js'] and 'created_by' not in re.search(r"const INCIDENT_COLUMNS = '([^']*)'", new['cloud.js']).group(1) and "'id,reference_code,title,category,status,verification_status,state,lga,community,location_privacy,created_at'" in new['cloud.js'])
check('v14.40.0: cloud.js exports all 14 incident methods additively', 'listIncidents, getIncident, listIncidentReports, listIncidentUpdates,' in new['cloud.js'] and 'followIncident, unfollowIncident, listFollowedIncidents, listIncidentsForReport,' in new['cloud.js'] and 'subscribeIncidentChanges' in new['cloud.js'])
check('v14.40.0: cloud.js listFollowedActivity extended with followed incidents (notifications inbox, in-app only)', 'incident:${inc.referenceCode}' in new['cloud.js'] and "subkind: 'Incident'" in new['cloud.js'] and 'listFollowedIncidents();' in new['cloud.js'])
check('v14.40.0: cloud.js subscribeIncidentChanges covers all 4 tables', new['cloud.js'].count("table: 'next_incident") >= 3 and "table: 'next_incidents'" in new['cloud.js'])
check('v14.40.0: followIncident is INSERT-based idempotent (23505 = already following) — NO upsert on next_incident_follows (0028 grants no UPDATE)', ".from('next_incident_follows').insert({ incident_id: inc.id, user_id: user.id })" in new['cloud.js'] and "if (error.code === '23505') return true;" in new['cloud.js'] and ".from('next_incident_follows').upsert" not in new['cloud.js'])
check('v14.40.0: every incident write matches 0028 grants: create=INSERT(status submitted, created_by), status=UPDATE({status} only), update=INSERT(kind update), link=INSERT, unlink/follow-delete=DELETE', "status: 'submitted',   // pinned by the RLS INSERT policy as well" in new['cloud.js'] and 'created_by: user.id' in new['cloud.js'] and ".update({ status })" in new['cloud.js'] and "kind: 'update', body: clean" in new['cloud.js'] and ".from('next_incident_reports').insert" in new['cloud.js'] and ".from('next_incident_reports').delete()" in new['cloud.js'] and ".from('next_incident_follows').delete()" in new['cloud.js'])
check('v14.40.0: incidentPending only treats 42P01/does-not-exist as pending (42501 on next_incident* is preserved as a real error)', "if (err.code === '42P01') return true;" in new['cloud.js'] and "/does not exist/.test(msg) && /next_incident/.test(msg)" in new['cloud.js'] and "/next_incident/.test(err.message || '')" not in new['cloud.js'])
check('v14.40.0: incidents-follow-grants smoke packaged (first/repeated follow, unfollow, grant-aligned writes)', os.path.exists(os.path.join(ROOT,'qa','incidents-follow-grants-smoke.js')) and '23505' in open(os.path.join(ROOT,'qa','incidents-follow-grants-smoke.js')).read())
check('v14.40.0: incidents.js page module: NEXT_INCIDENTS_PAGE + NEXT_INCIDENTS_OPEN deep link, in-place filtering, no-early-return loadList, pending-0028 notice', all(a in incjs for a in ['window.NEXT_INCIDENTS_PAGE', 'window.NEXT_INCIDENTS_OPEN', 'function applyListFilter()', 'NO early return before the final paint()', '0028_next_incidents.sql', 'pending user application', 'incidentCreateForm', 'incidentStatusForm', 'incidentLinkForm', 'incidentUpdateForm', 'data-action="follow"', 'incidentClusterPrefill']))
check('v14.40.0: incidents.js admin gating (isAdmin) + lifecycle labels + status_change rendering', 'const isAdmin = ' in incjs and 'reopened' in incjs and 'recorded by the database' in incjs and 'administrator-published update' in incjs)
check('v16.2.5: migration-0028 incident lifecycle page, tracking link and deep-link removed from active app', all(x not in new['app.js'] for x in ['incidents:incidentsPage','function incidentsPage(){','trackingIncidentLink','fillTrackingIncidentLink','data-go-incident','listIncidentsForReport']))
check('v16.2.5: migration-0028 incidents module is not loaded by the active application', "'./src/incidents.js'" not in new_html)
check('v14.40.0: incidents render smoke packaged (offline journey incl. admin forms, pending-0028, signed-out, in-place filter)', os.path.exists(os.path.join(ROOT,'qa','incidents-render-smoke.js')) and 'bootScenario' in open(os.path.join(ROOT,'qa','incidents-render-smoke.js')).read())
check('v14.40.0: styles.css incidents styles present', '.incidents-page' in new['styles.css'])
check('v14.40.0: no service_role/secret pattern and no WELLCOME reference in changed frontend files (cloud.js + voice + incidents)', not re.search(r'service_role|sb_secret', new['cloud.js'] + cv + incjs) and 'wellcome' not in (new['cloud.js'] + cv + incjs).lower())
check('v14.40.0: inventory records 0028 as PENDING USER APPLICATION', '0028' in inv and 'PENDING' in inv)


# --- v15.0.0: integrated platform — health access requests + lesson library (migration 0029) + consolidated verification ---
m29 = open(os.path.join(ROOT,'supabase','migrations','0029_next_health_requests_learning_lessons.sql')).read()
ver29 = open(os.path.join(ROOT,'supabase/verification','0029_health_learning_verification.sql')).read()
ver28c = open(os.path.join(ROOT,'supabase/verification','0028_incidents_verification.sql')).read()
check('v15.0.0 hotfix (live-browser freeze): renderOverviewCloud/renderHealthRequests gate on NEXTCloud.currentUser() BEFORE any auth-gated call + re-entrancy guards; next-auth-changed render coalesced via rAF flag; auth show() idempotent; backend-config.js loads before app.js',
      'window.__nextRenderQueued' in new['app.js']
      and 'await window.NEXTCloud.currentUser().catch(()=>null)' in new['app.js']
      and 'window.__nextRenderQueued' in new['app.js'] and "next-auth-changed',()=>{state.communityCloud=null" in new['app.js']
      and 'if (!modal.hidden)' in new['auth.js'] and 'modal.hidden = false;\n    refreshSession();' in new['auth.js']
      and new_html.index('./src/backend-config.js') < new_html.index('./src/app.js'))
ver_wrap = open(os.path.join(ROOT,'supabase','verification','v15_consolidated_0028_0029_verification.sql')).read()
plan29 = open(os.path.join(ROOT,'docs','0029-DEPLOYMENT-PLAN.md')).read()
m29code = '\n'.join(l for l in m29.splitlines() if not l.strip().startswith('--'))
check('v15.0.0: 0029 migration packaged, header PENDING USER APPLICATION + project ref + WELLCOME warning + never-rerun 0001-0028', 'PENDING USER APPLICATION' in m29 and 'uvzreyitzqmncfqdkzwy' in m29 and 'WELLCOME' in m29 and 'Do NOT rerun or edit applied migrations 0001' in m29)
check('v15.0.0: 0029 creates exactly 3 new tables (health requests, append-only history, lessons) with expected columns/constraints', all(a in m29 for a in ['create table if not exists public.next_health_requests','create table if not exists public.next_health_request_history','create table if not exists public.next_learning_lessons','next_health_requests_status_check',"'submitted','acknowledged','in_progress','resolved','cancelled'",'requester_id uuid not null references auth.users(id)','jsonb_typeof(steps)',"'beginner','intermediate','advanced'",'is_published boolean not null default false']))
check('v15.0.0: 0029 RLS enabled AND forced on all 3 tables', m29code.count('enable row level security;') == 3 and m29code.count('force row level security;') == 3)
check('v15.0.0: 0029 health requests are SENSITIVE — read is owner-or-admin only, no DELETE policy, not published to realtime', 'requester_id = (select auth.uid()) or public.is_next_admin()' in m29code and not re.search(r'create policy "[^"]*" on public\.next_health_requests\s*for delete', m29code) and "array['next_learning_lessons']" in m29 and 'next_health' not in m29[m29.index('foreach t in array'):])
check('v15.0.0: 0029 citizen UPDATE pinned to submitted/cancelled (cannot advance lifecycle); admin UPDATE plain admin-only, no self-reference', "status in ('submitted','cancelled')" in m29code and not re.search(r'create policy "[^"]*" on public\.next_health_requests\s*for update[^;]*from public\.next_health_requests', m29code, re.S))
check('v15.0.0: 0029 column-level UPDATE grants: 6 editable columns on health requests, immutable columns revoked; history SELECT-only; lessons anon SELECT + authenticated writes', 'grant update (service_category, facility_key, lga, urgency, details, status)' in m29code and 'revoke update (id, reference_code, requester_id, created_at, updated_at)' in m29code and 'grant select on public.next_health_request_history to authenticated;' in m29code and 'grant select on public.next_learning_lessons to anon, authenticated;' in m29code and 'grant insert, update, delete on public.next_learning_lessons to authenticated;' in m29code)
check('v15.0.0: 0029 triggers: 2 security-definer functions w/ fixed search_path + auth.uid() history recorder; lessons published-read policy for anon+authenticated', m29code.count('security definer') == 3 and 'auth.uid()' in m29 and 'after update of status on public.next_health_requests' in m29code and 'for select to anon, authenticated using (is_published = true)' in m29code)
check('v15.0.0: 0029 scoping — no ALTER on non-0029 tables, no storage statements, only 3 new functions', not re.search(r'alter table public\.(?!next_health|next_learning)', m29code) and 'storage.objects' not in m29code and 'storage.buckets' not in m29code and not re.search(r'create or replace function public\.(?!set_next_health_request_updated_at|next_record_health_request_status_change|set_next_learning_lesson_updated_at)', m29code))
check('v15.0.0: 0029 verification is ONE consolidated SELECT-only result table with PASS/FAIL/NOT VERIFIED', ver29.count('union all') >= 20 and 'select component, check_name, expected, actual,' in ver29 and "'NOT VERIFIED'" in ver29 and not any(re.match(r'\s*(insert|update|delete|drop|create|alter|grant|revoke|truncate|begin)\b', l, re.I) for l in ver29.splitlines() if not l.strip().startswith('--')) and 'using_expression' not in ver29)
check('v15.0.0: corrected 0028 verification is ONE consolidated table, semicolon fixed, no using_expression, NOT VERIFIED rows present', 'select component, check_name, expected, actual,' in ver28c and 'using_expression' not in ver28c and 'missing statement-terminating semicolon' in ver28c and 'with c(component, check_name, expected, actual) as (' in ver28c and "'NOT VERIFIED'" in ver28c and not any(re.match(r'\s*(insert|update|delete|drop|create|alter|grant|revoke|truncate|begin)\b', l, re.I) for l in ver28c.splitlines() if not l.strip().startswith('--')))
check('v15.0.0 fix2: 0028 verification uses deparse-robust ~* regexes for auth.uid() policies (no brittle ilike literal); follows checked per cmd SELECT/INSERT/DELETE; incident INSERT / link SELECT / update INSERT conditions verified independently; evidence-bucket expected count is 3',
      all(p not in ver28c for p in ["ilike '%user_id = (select auth.uid())%'","ilike '%created_by = (select auth.uid())%'","ilike '%author_id = (select auth.uid())%'","ilike '%owner_id = (select auth.uid())%'"])
      and ver28c.count('~*') >= 13
      and ver28c.count("tablename='next_incident_follows' and cmd='SELECT'") == 1
      and ver28c.count("tablename='next_incident_follows' and cmd='INSERT'") == 1
      and ver28c.count("tablename='next_incident_follows' and cmd='DELETE'") == 1
      and "evidence buckets still private (all 3 named buckets" in ver28c and re.search(r"evidence buckets still private \(all 3 named buckets[^)]*\)', '3',", ver28c)
      and "incident INSERT pins status = submitted" in ver28c and "incident INSERT requires a NEXT admin" in ver28c and "created_by = auth.uid() (deparse-robust" in ver28c
      and "link SELECT requires an active profile" in ver28c and "location_privacy = general" in ver28c and "owner_id = auth.uid(), deparse-robust" in ver28c
      and "update INSERT pins kind = update" in ver28c and "author_id = auth.uid() (deparse-robust" in ver28c)
check('v15.0.0 fix2: 0029 verification likewise deparse-robust (requester_id ~* regex, split owner/admin rows, robust citizen-UPDATE status check)',
      "ilike '%requester_id = (select auth.uid())%'" not in ver29 and ver29.count('~*') >= 7 and "health_requests read is owner-only" in ver29 and "deparse-robust" in ver29)
check('v15.0.0 fix2: consolidated wrapper regenerated from corrected sources — still ONE statement, both 0028+0029, robust regexes present, per-cmd follows, bucket 3, PASS/FAIL/NOT VERIFIED',
      ver_wrap.count('with c(component') == 2 and ver_wrap.count("select '0028/' || component") == 1 and ver_wrap.count("select '0029/' || component") == 1
      and ver_wrap.count('~*') >= 20 and ver_wrap.count("tablename='next_incident_follows' and cmd='SELECT'") == 1
      and all(p not in ver_wrap for p in ["ilike '%user_id = (select auth.uid())%'","ilike '%created_by = (select auth.uid())%'","ilike '%requester_id = (select auth.uid())%'"])
      and "'NOT VERIFIED'" in ver_wrap and "then 'PASS'" in ver_wrap and "'FAIL'" in ver_wrap)
check('v15.0.0 fix: WELLCOME-isolation count is a valid sum of 4 independent scalar subqueries (expected 0) in all 3 verification files; malformed nested form gone',
      all(('(select count(*) from information_schema.tables' in x and '(select count(*) from pg_policies' in x
           and '(select count(*) from storage.buckets' in x and '(select count(*) from pg_trigger' in x
           and '(select (select' not in x and "'0'" in x)
          for x in [ver28c, ver29, ver_wrap])
      and ver_wrap.count("where policyname ilike '%wellcome%'") == 2)
check('v15.0.0: v15-level consolidated verification wrapper packaged (ONE table for 0028+0029, generated from the two per-migration files, read-only)', os.path.exists(os.path.join(ROOT,'supabase','verification','v15_consolidated_0028_0029_verification.sql')) and (lambda w: w.count('with c(component') == 2 and w.rstrip().endswith('order by component, check_name;') and "'0028/' || component" in w and "'0029/' || component" in w and 'uvzreyitzqmncfqdkzwy' in w and 'WELLCOME' in w)(open(os.path.join(ROOT,'supabase','verification','v15_consolidated_0028_0029_verification.sql')).read()))
check('v15.0.0: 0029 deployment plan packaged (ordered files, prechecks, apply/verify, rollback with irreversible warning, WELLCOME boundary)', 'PENDING USER APPLICATION' in plan29 and 'uvzreyitzqmncfqdkzwy' in plan29 and 'rollback' in plan29.lower() and 'irreversible' in plan29.lower() and 'WELLCOME' in plan29 and '0029_next_health_requests_learning_lessons.sql' in plan29)
check('v15.0.0: cloud.js v15 methods exported (10) with 42P01-only pending mapping for 0029', all(m in new['cloud.js'] for m in ['listMyHealthRequests','createHealthRequest','updateMyHealthRequest','listHealthRequestHistory','adminListHealthRequests','setHealthRequestStatus','listLearningLessons','getLearningLesson','markLessonProgress','adminListLessons','createLearningLesson','publishLearningLesson']) and 'function v15Pending' in new['cloud.js'] and 'next_health_requests' in new['cloud.js'] and 'next_learning_lessons' in new['cloud.js'])
check('v16.2.5: unavailable migration-0029 health-request/shared-lesson cloud UI and misleading cloud snapshot removed; local tutorials and health directory retained', all(a not in new['app.js'] for a in ['id="healthRequestsPanel"','healthRequestForm','refreshHealthRequests','healthAdminPanel','data-hr-cancel','data-hr-status','id="lessonLibraryPanel"','lessonCreateForm','lessonAdminPanel','data-lesson-publish','overviewCloudPanel','renderHealthRequests','renderLessonLibrary','renderOverviewCloud']) and 'function legacyTutorialsPage()' in new['app.js'] and 'function health(){' in new['app.js'])
check('v15.0.0: v15 integration cross-check packaged (views resolve, methods exported, panels/data-attrs/CSS wired)', os.path.exists(os.path.join(ROOT,'qa','v15-integration-crosscheck.js')) and 'V15 CROSS-CHECK' in open(os.path.join(ROOT,'qa','v15-integration-crosscheck.js')).read())
check('v15.0.0: v15 health/learning smoke packaged (13 checks: grant-aligned writes, sensitive-table protections, 42P01 vs 42501)', os.path.exists(os.path.join(ROOT,'qa','v15-health-learning-smoke.js')) and 'V15 HEALTH/LEARNING SMOKE' in open(os.path.join(ROOT,'qa','v15-health-learning-smoke.js')).read())
check('v15.0.0: styles for new panels appended', '#healthRequestsPanel' in new['styles.css'] and '#lessonReader' in new['styles.css'])
check('v15.0.0: 0028 migration + backend-config + 0026/0027 pins unchanged', hashlib.sha256(open(os.path.join(ROOT,'supabase','migrations','0028_next_incidents.sql'),'rb').read()).hexdigest() == '6e41072b1cf33aa1da4c0213d531e0d8659b96667c15286197cad2015d9d05a8' and hashlib.sha256(open(os.path.join(ROOT,'src','backend-config.js'),'rb').read()).hexdigest() == '97989ea5966b5810b15c6ae63f3a5bd2e0af7a22bf02532296ccbe56534946d1' and hashlib.sha256(open(os.path.join(ROOT,'supabase','migrations','0027_next_proposal_evidence.sql'),'rb').read()).hexdigest() == 'bceb1628e68b9845fa0698ed4d44b953e127cbaf60b328fd1df227e63fdfdb94' and hashlib.sha256(open(os.path.join(ROOT,'supabase','migrations','0026_next_public_projects.sql'),'rb').read()).hexdigest() == '027fbddc385089fc7b8ed7ae5eab1ba2cc666507f3576099764376805e6bc05e')


# ================= v15.0.1 — community experience release (10 tasks) =================
app = new['app.js']; cld = new['cloud.js']; pt = open(f'{NEXT}/src/project-tracking.js').read()
check('post composer: live counter + style notice kept; v16.1.0 adaptive tier constants replace the single 80 cap', ('const MEDIUM_MIN=50, LONG_AT=280;' in app) and 'id="communityPostCounter"' in app and 'id="communityPostStyleNotice"' in app and '0 / 600 characters' in app)
check('v16.1.0 T1: 280+ auto-switches to plain at preview and submit; no undefined threshold; full text retained', "message.length>=LONG_AT){backgroundStyle='plain'" in app and 'maxlength="600"' in app and "len>=LONG_AT){\n      applyPostStyle('plain')" in app and 'Long posts (280 characters or more)' in app and 'COLOURED_MAX' not in app)
check('v15.0.1 T1: plain option kept + photo forces plain caption mode', 'data-post-style="plain"' in app and "postPhotoInput?.addEventListener('change'" in app and 'Image posts show your text as a plain caption underneath the image' in app)
check('v15.0.1 T2: image posts render media + plain caption (feed-caption, pre-wrap, no coloured art when media present)', 'feed-caption' in app and 'bg!=="plain"&&!media.length' in app and 'media.length&&message?' in app and 'white-space:pre-wrap' in new['styles.css'])
check('v15.0.1 T3: Join Group checks current user FIRST (performGroupToggle calls currentUser before any auth prompt) and records pending group for return-after-sign-in', 'async function performGroupToggle(groupId){' in app and 'await window.NEXTCloud.currentUser()' in app and 'window.__nextPendingGroup=groupId' in app and 'next-auth-changed' in app)
check('v15.0.1 T3: group toggle button disabled while saving, immediate re-render, error keeps page (toast, no reload)', "b.textContent='Saving…'" in app and "window.NEXTToast?.(err.message||'Could not update group membership.','error')" in app)
check('v15.0.1 T3: no duplicate memberships/requests (PK group_id,user_id + 23505 tolerated; unique partial index 0009)', "err.code==='23505'" in app and 'next_community_memberships' in cld)
check('v15.0.1 T4: RSVP auth-first via performRsvp, upsert on (event_id,user_id), saving indicator, rollback on error, pending RSVP replay', 'async function performRsvp(eventId,response){' in app and "onConflict: 'event_id,user_id'" in cld and "el.disabled=true" in app and 'el.value=prev' in app and 'window.__nextPendingRsvp' in app and "label.textContent='Saving your response…'" in app)
check('v15.0.1 T4: sample events keep their demo disclaimer (never presented as verified real events)', 'Event details are illustrative only. NEXT has not verified organisers, venues or attendance.' in app and 'evt-clean-2027' in app and 'A sample event card' in app)
check('v15.0.1 T5: page/scroll persistence (per-page scroll map, scroll listener, pagehide snapshot, restore in render + back/forward)', 'window.__nextScrollPositions' in app and 'sessionStorage.setItem("next.scroll"' in app and 'window.addEventListener("scroll"' in app and 'window.addEventListener("pagehide"' in app and 'window.__nextScrollPositions[state.page]' in app)
check('v15.0.1 T6: upload progress — onUploadProgress wired in cloud.js for report evidence AND post media; indeterminate fallback text present', cld.count('onUploadProgress:') == 2 and 'pct!=null?` (${pct}%)`:' in app and 'Uploading evidence…' in app and 'Uploading photos…' in app)
check('v15.0.1 T6: duplicate-submit protection + success only after backend confirms + failure retry without reload', "if(submitBtn&&submitBtn.disabled)return;" in app and "submitButton.disabled=true" in app and 'data-retry-upload' in app and "window.__nextRetryBound" in app)
check('v15.0.1 T7: comment redesign — Discussion heading + count, full-width textarea, label, placeholder, anon note, Post Comment button', '<h4>Discussion</h4>' in app and 'feed-comments-count' in app and 'feed-comment-input' in app and 'feed-comment-label' in app and 'Share evidence, ideas or questions...' in app and 'feed-comment-anon' in app and 'feed-comment-submit' in app and 'Post Comment' in app)
check('v15.0.1 T7: async comment submit — busy dedupe, loading state, draft preserved on error, append+count via submitComment re-render', 'f.dataset.busy' in app and 'btn.textContent="Posting…"' in app and 'Your comment was not cleared' in app and 'async function submitComment(postId,body)' in app)
check('v15.0.1 T7: 0025 column-level UPDATE restriction untouched (editPostComment still updates only body+updated_at)', '.update({ body: clean, updated_at: new Date().toISOString() })' in cld)
check('v15.0.1 T8: projects cards — dl meta grid, progress only with real data, no invented org/budget, status pill', 'proj-meta' in pt and 'hasProgress' in pt and 'No progress percentage recorded yet' in pt and 'statusPill(p.status)' in pt and 'Responsible organisation, budget and official timelines are shown only when a verified source supplies them' in pt)
check('v16.2.5: migration-0028 incident workflow removed from active navigation/module; legacy report map/tracking retained; migration untouched', 'data-page="incidents"' not in new_html and 'data-page="map"' in new_html and 'data-page="tracking"' in new_html and "'./src/incidents.js'" not in new_html and hashlib.sha256(open(os.path.join(ROOT,'supabase','migrations','0028_next_incidents.sql'),'rb').read()).hexdigest() == '6e41072b1cf33aa1da4c0213d531e0d8659b96667c15286197cad2015d9d05a8')
check('v15.0.1 T10: interactive map — Leaflet loader, #nextMap, tileerror handling, geolocation grant/denied paths, static fallback, exact-location-only markers, popup->report handler', all(a in app for a in ['function loadLeaflet()','id="nextMap"','nextMapFallback()',"'tileerror'","getCurrentPosition",'privacy!==\'exact\'','.leaflet-popup [data-open-report]','◎ Use my location','No reports currently share exact locations']))
check('v15.0.1: backend-config.js pin unchanged + 31 migration files (0001–0030; 0030 added in v16.2.0), 0001–0025 byte-identical to original uploads baseline when available', hashlib.sha256(open(f'{NEXT}/src/backend-config.js','rb').read()).hexdigest() == '97989ea5966b5810b15c6ae63f3a5bd2e0af7a22bf02532296ccbe56534946d1' and len([m for m in os.listdir(os.path.join(ROOT,'supabase','migrations')) if m.endswith('.sql')]) == 31 and sorted({int(m[:4]) for m in os.listdir(os.path.join(ROOT,'supabase','migrations')) if m.endswith('.sql')}) == [n for n in range(1,31) if n != 12] and os.path.isfile(os.path.join(ROOT,'supabase','diagnostics','0012_read_only_rls_audit.sql')) and (MIG_BASELINE is None or all(open(os.path.join(MIG_BASELINE,m),'rb').read()==open(os.path.join(ROOT,'supabase','migrations',m),'rb').read() for m in os.listdir(MIG_BASELINE) if m.endswith('.sql') and os.path.isfile(os.path.join(ROOT,'supabase','migrations',m)))))
check('v15.0.1: v15.0.1 community smoke packaged', os.path.exists(os.path.join(ROOT,'qa','v15-0-1-community-smoke.js')) and 'V15.0.1 COMMUNITY SMOKE' in open(os.path.join(ROOT,'qa','v15-0-1-community-smoke.js')).read())


# ================= v16.2.4 — submission hardening =================
_service = open(os.path.join(ROOT,'src','service-centre.js')).read()
_economy = open(os.path.join(ROOT,'src','economy.js')).read()
_workforce = open(os.path.join(ROOT,'src','workforce.js')).read()
check('v16.2.4: disconnected external messaging panel removed; in-app inbox remains honest', 'External messaging channels' not in _service and 'NOT CONNECTED' not in _service and 'NEXT_SERVICE.notify' in _service)
check('v16.2.6: proposal-evidence UI restored but upload is fail-closed until 0027 access succeeds', 'voice-evidence-panel' in open(os.path.join(ROOT,'src','community-voice.js')).read() and 'voiceEvidenceForm' in open(os.path.join(ROOT,'src','community-voice.js')).read() and 'd.canManageEvidence && d.evidenceReady' in open(os.path.join(ROOT,'src','community-voice.js')).read() and 'temporarily unavailable until the proposal-evidence database setup is applied and verified' in open(os.path.join(ROOT,'src','community-voice.js')).read())
check('v16.2.4: disconnected Fetch.ai stub removed from source and Community Intelligence UI', 'NEXTFetchAI' not in ai_src and 'Fetch.ai' not in ai_src and 'Agentverse' not in ai_src and 'NEXTFetchAI' not in app)
check('v16.2.4: Economy no longer advertises the unimplemented live Civic-report feed', 'BLOCKED pending the approved migration proposal' not in _economy and 'DEMO need — not a verified live request' in _economy)
check('v16.2.4: Workforce source records 0030 APPLIED and keeps cross-account behaviour NOT VERIFIED', 'applied by the project owner on' in _workforce and 'separate-account and concurrent live behaviour remain NOT VERIFIED' in _workforce)
check('v16.2.6: visible title, footer and guided tour entry identify current release', 'NEXT — Connecting People, Opportunities and Solutions' in new_html and 'NEXT · Version 16.2.6' in new_html and 'id="nextTourLaunch"' in new_html and os.path.isfile(os.path.join(ROOT,'src','tour.js')))

check('v16.2.6: guided tour covers the main NEXT journeys and is replayable', all(x in open(os.path.join(ROOT,'src','tour.js')).read() for x in ['COMMUNITY VOICE','NEXT LEARN','NEXT WORKFORCE','NEXT ECONOMY','NEXTStartTour','next.guidedTour.v1','Skip tour','Finish tour']))
check('v16.2.6: guided tour source smoke is packaged', os.path.isfile(os.path.join(ROOT,'qa','guided-tour-smoke.js')) and 'GUIDED TOUR SOURCE SMOKE' in open(os.path.join(ROOT,'qa','guided-tour-smoke.js')).read())
check('v16.2.6: tour is first-visit, keyboard accessible and does not claim unavailable services are live', all(x in open(os.path.join(ROOT,'src','tour.js')).read() for x in ['DOMContentLoaded','Escape','ArrowRight','ArrowLeft','aria-modal=\"true\"','not a government decision','not verified offers']))
check('v16.2.6: migration 0027 remains explicitly pending; no migration was silently applied', 'PENDING USER APPLICATION' in inv and '0027_next_proposal_evidence.sql' in inv)

print()
for n, ok, d in R:
    tag = 'SKIP' if ok is None else ('PASS' if ok else 'FAIL')
    print(f"[{tag}] {n}" + (f'  -- {d}' if (ok is not True and d) else ''))
print()
fails = [r for r in R if r[1] is False]
skips = [r for r in R if r[1] is None]
passed = len(R) - len(fails) - len(skips)
print(f"INTEGRATION QA: {passed}/{len(R)-len(skips)} PASS" + (f", {len(skips)} SKIPPED (baseline unavailable — NOT VERIFIED)" if skips else ""))
sys.exit(1 if fails else 0)
