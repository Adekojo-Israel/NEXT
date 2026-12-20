// QA harness for the v14.36.0 SECURITY FIX — migration 0024 storage access control.
// These are STATIC / policy-model tests run in this workspace. They do NOT run
// against a live Supabase database (the agent never executes SQL there); live
// behavioural verification with two test accounts is listed in the migration
// header and remains PENDING USER APPLICATION.
//
// What is verified here:
//  A. Structural: 0024's storage.objects SELECT is tied to next_post_media.storage_path
//     = storage.objects.name AND the parent post's exact 0009 visibility predicate
//     (active profile, moderation_status='visible', published_at NOT NULL,
//     public / author / group-member branches). Bucket stays private. No anon
//     grants, no RLS disable, next-report-evidence untouched, INSERT/DELETE
//     owner-scoped (delete also admin), INSERT requires an owned post in the path.
//  B. Behavioural policy model: a faithful JS port of that SQL predicate is
//     exercised over the required scenario matrix (public read, group member,
//     non-member denied, private denied for unrelated user, unpublished/hidden
//     denied, owner retains access, unrelated bucket object denied, inactive
//     profile denied, anon denied, wrong-bucket denied, path-mismatch denied).
//  C. Client-side: cloud.js only creates signed URLs for next-community-media
//     from rows read through the RLS-protected next_post_media SELECT, and uploads
//     use <owner_id>/<post_id>/<file> paths.
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const mig = fs.readFileSync(path.join(ROOT, 'supabase', 'migrations', '0024_next_community_feed.sql'), 'utf8');
const mig0008 = fs.readFileSync(path.join(ROOT, 'supabase', 'migrations', '0008_next_community_cloud.sql'), 'utf8');
const mig0009 = fs.readFileSync(path.join(ROOT, 'supabase', 'migrations', '0009_next_trusted_community.sql'), 'utf8');
const cloud = fs.readFileSync(path.join(ROOT, 'src', 'cloud.js'), 'utf8');

let results = [];
function check(name, ok, detail = '') { results.push([name, !!ok, String(detail).slice(0, 300)]); }

// ---------- A. structural checks on the migration ----------
check('0024 still marked PENDING USER APPLICATION', mig.includes('PENDING USER APPLICATION'));
check('0024 bucket next-community-media is PRIVATE (public=false)', /values \('next-community-media', 'next-community-media', false/.test(mig));
check('0024 storage SELECT policy exists and is to authenticated only', /create policy "Active users read media of posts they can read" on storage\.objects\s+for select to authenticated using \(/.test(mig));
check('storage SELECT requires bucket_id = next-community-media', /bucket_id = 'next-community-media'/.test(mig));
check('storage SELECT ties object path to metadata row (storage_path = storage.objects.name)', /m\.storage_path = storage\.objects\.name/.test(mig));
check('storage SELECT joins parent post (join next_community_posts on post.id = m.post_id)', /join public\.next_community_posts post on post\.id = m\.post_id/.test(mig));
check('storage SELECT enforces moderation_status = visible', /post\.moderation_status = 'visible'/.test(mig));
check('storage SELECT enforces published_at IS NOT NULL', /post\.published_at is not null/.test(mig));
check('storage SELECT enforces active profile', /p\.role_status = 'active'/.test(mig));
check('storage SELECT has public branch', /post\.visibility = 'public'/.test(mig));
check('storage SELECT has author branch', /post\.author_id = \(select auth\.uid\(\)\)/.test(mig));
check('storage SELECT has group-member branch with memberships EXISTS', /post\.visibility = 'group' and post\.group_id is not null and exists \(\s*select 1 from public\.next_community_memberships mem\s*where mem\.group_id = post\.group_id and mem\.user_id = \(select auth\.uid\(\)\)/.test(mig));

// no invented values: 0024 must only use the visibility/moderation literals defined by 0008/0009
const visVals = [...mig0009.matchAll(/visibility IN \(([^)]*)\)/g)].map(m => m[1]).join(',');
const modVals = [...mig0008.matchAll(/moderation_status in \(([^)]*)\)/g)].map(m => m[1]).join(',');
check('0009 defines visibility values', /public/.test(visVals) && /private/.test(visVals) && /group/.test(visVals), visVals);
check('0008 defines moderation values', /visible/.test(modVals) && /hidden/.test(modVals) && /removed/.test(modVals), modVals);
const visUsed = [...new Set([...mig.matchAll(/visibility = '([a-z]+)'/g)].map(m => m[1]))];
const modUsed = [...new Set([...mig.matchAll(/moderation_status = '([a-z]+)'/g)].map(m => m[1]))];
check('0024 uses only 0009 visibility literals', visUsed.every(v => visVals.includes(`'${v}'`)), visUsed.join(','));
check('0024 uses only 0008 moderation literals', modUsed.every(v => modVals.includes(`'${v}'`)), modUsed.join(','));

// table-level policies mirror the same predicate
check('next_post_media table SELECT mirrors 0009 predicate (path-independent row read)', /create policy "NEXT active users read media of visible posts"[\s\S]*?post\.moderation_status = 'visible'[\s\S]*?post\.published_at is not null[\s\S]*?post\.visibility = 'public'/.test(mig));
check('next_post_media INSERT requires owner folder prefix on storage_path', /starts_with\(next_post_media\.storage_path, \(select auth\.uid\(\)\)::text \|\| '\/'\)/.test(mig) && /check \(starts_with\(storage_path, owner_id::text \|\| '\/'\)\)/.test(mig));
check('next_post_media INSERT requires authored parent post + max 3', /post\.author_id = \(select auth\.uid\(\)\)[\s\S]*?count\(\*\) from public\.next_post_media m where m\.post_id = next_post_media\.post_id\) < 3/.test(mig));
check('next_post_media DELETE owner or admin', /using \(owner_id = \(select auth\.uid\(\)\) or public\.is_next_admin\(\)\)/.test(mig));
check('reactions/comments policies mirror 0009 predicate', (mig.match(/post\.moderation_status = 'visible' and post\.published_at is not null/g) || []).length >= 4, String((mig.match(/post\.moderation_status = 'visible' and post\.published_at is not null/g) || []).length));

// storage INSERT/DELETE review (requirement 11)
check('storage INSERT requires exactly TWO folder components (foldername excludes filename)', /array_length\(storage\.foldername\(name\), 1\) = 2/.test(mig) && !/array_length\(storage\.foldername\(name\), 1\) = 3/.test(mig));
check('storage INSERT owner-scoped folder[1]=uid + filename present + owned post as folder[2]', /create policy "Owners upload community post media"[\s\S]*?storage\.filename\(name\) <> ''[\s\S]*?\(storage\.foldername\(name\)\)\[1\] = \(select auth\.uid\(\)\)::text[\s\S]*?post\.id::text = \(storage\.foldername\(name\)\)\[2\][\s\S]*?post\.author_id = \(select auth\.uid\(\)\)/.test(mig));
check('storage DELETE owner-scoped (preserved) + admin moderation', /create policy "Owners or admins delete community post media"[\s\S]*?\(storage\.foldername\(name\)\)\[1\] = \(select auth\.uid\(\)\)::text[\s\S]*?or public\.is_next_admin\(\)/.test(mig));

// no weakening
check('0024 never disables RLS', !/disable row level security/i.test(mig));
check('0024 enables + forces RLS on all 3 new tables', (mig.match(/enable row level security/g) || []).length === 3 && (mig.match(/force row level security/g) || []).length === 3);
check('0024 grants authenticated only (revoke from anon present, no grant to anon)', /revoke all on public\.next_post_media, public\.next_post_reactions, public\.next_post_comments from anon, authenticated;/.test(mig) && !/grant[^;]* to anon/i.test(mig));
const migCode = mig.split('\n').map(l => l.replace(/--.*$/, '').replace(/'[^']*'/g, "''")).join('\n');  // strip -- comments and string literals: mentions there are documentation only
check('0024 executes no statement against next-report-evidence (comments aside)', !/next-report-evidence/.test(migCode));
check('0024 documents that next-report-evidence is intentionally not reused', /next-report-evidence/.test(mig));
check('0024 verification queries present (storage policy qual, bucket public flag, grants)', /the SELECT policy's qual MUST contain/.test(mig) && /select name, public from storage\.buckets where name='next-community-media'/.test(mig));
check('0024 documents live behavioural verification matrix', /Live behavioural verification/.test(mig) && /non-member \+ same group post image\s+-> 403 denied/.test(mig));

// ---------- B. behavioural policy model (faithful port of the SQL predicate) ----------
// Mirrors: bucket_id check + exists(media row with storage_path = object name,
// joined to parent post passing the 0009 predicate).
function canReadObject({ userId, role, bucketId, objectName, mediaRows, posts, memberships, profiles }) {
  if (role !== 'authenticated') return false;                       // policy is TO authenticated only
  if (bucketId !== 'next-community-media') return false;             // bucket_id = 'next-community-media'
  const profile = profiles.find(p => p.id === userId);
  if (!profile || profile.role_status !== 'active') return false;    // active profile required
  return mediaRows.some(m => {
    if (m.storage_path !== objectName) return false;                 // path must match metadata row exactly
    const post = posts.find(p => p.id === m.post_id);
    if (!post) return false;
    if (post.moderation_status !== 'visible') return false;
    if (post.published_at === null) return false;
    if (post.visibility === 'public') return true;
    if (post.author_id === userId) return true;
    if (post.visibility === 'group' && post.group_id != null &&
        memberships.some(x => x.group_id === post.group_id && x.user_id === userId)) return true;
    return false;
  });
}

const U = { alice: 'u-alice', bob: 'u-bob', carol: 'u-carol', dave: 'u-dave' };
const profiles = [
  { id: U.alice, role_status: 'active' }, { id: U.bob, role_status: 'active' },
  { id: U.carol, role_status: 'active' }, { id: U.dave, role_status: 'suspended' }
];
const posts = [
  { id: 'post-pub', author_id: U.alice, visibility: 'public', group_id: null, moderation_status: 'visible', published_at: '2026-12-14T10:00:00Z' },
  { id: 'post-grp', author_id: U.alice, visibility: 'group', group_id: 'g1', moderation_status: 'visible', published_at: '2026-12-14T10:00:00Z' },
  { id: 'post-priv', author_id: U.alice, visibility: 'private', group_id: null, moderation_status: 'visible', published_at: '2026-12-14T10:00:00Z' },
  { id: 'post-sched', author_id: U.alice, visibility: 'public', group_id: null, moderation_status: 'visible', published_at: null },
  { id: 'post-hidden', author_id: U.alice, visibility: 'public', group_id: null, moderation_status: 'hidden', published_at: '2026-12-14T10:00:00Z' },
  { id: 'post-removed', author_id: U.alice, visibility: 'group', group_id: 'g1', moderation_status: 'removed', published_at: '2026-12-14T10:00:00Z' }
];
const memberships = [{ group_id: 'g1', user_id: U.bob }];   // bob is a member of g1; carol is not
const mediaRows = [
  { post_id: 'post-pub', storage_path: `${U.alice}/post-pub/a.jpg` },
  { post_id: 'post-grp', storage_path: `${U.alice}/post-grp/b.jpg` },
  { post_id: 'post-priv', storage_path: `${U.alice}/post-priv/c.jpg` },
  { post_id: 'post-sched', storage_path: `${U.alice}/post-sched/d.jpg` },
  { post_id: 'post-hidden', storage_path: `${U.alice}/post-hidden/e.jpg` },
  { post_id: 'post-removed', storage_path: `${U.alice}/post-removed/f.jpg` }
];
const pathOf = pid => mediaRows.find(m => m.post_id === pid).storage_path;
const ctx = { profiles, posts, memberships, mediaRows };
const read = (userId, role, bucketId, objectName) => canReadObject({ userId, role, bucketId, objectName, ...ctx });

// required scenario matrix
check('S1 active user reads PUBLIC post image -> ALLOW', read(U.carol, 'authenticated', 'next-community-media', pathOf('post-pub')) === true);
check('S2 group MEMBER reads group post image -> ALLOW', read(U.bob, 'authenticated', 'next-community-media', pathOf('post-grp')) === true);
check('S3 NON-member denied group post image', read(U.carol, 'authenticated', 'next-community-media', pathOf('post-grp')) === false);
check('S4 unrelated user denied PRIVATE (author-only) post image', read(U.carol, 'authenticated', 'next-community-media', pathOf('post-priv')) === false);
check('S5 unpublished (published_at NULL) post image denied to unrelated user', read(U.carol, 'authenticated', 'next-community-media', pathOf('post-sched')) === false);
check('S6 moderated-hidden post image denied', read(U.carol, 'authenticated', 'next-community-media', pathOf('post-hidden')) === false);
check('S6b removed post image denied', read(U.bob, 'authenticated', 'next-community-media', pathOf('post-removed')) === false);
check('S7 OWNER retains access to own visible published post image', read(U.alice, 'authenticated', 'next-community-media', pathOf('post-pub')) === true && read(U.alice, 'authenticated', 'next-community-media', pathOf('post-priv')) === true);
check('S8 unrelated object in bucket (no matching media row) denied', read(U.carol, 'authenticated', 'next-community-media', `${U.alice}/post-pub/zzz.jpg`) === false);
check('S9 path mismatch (media row exists but object name differs) denied', read(U.carol, 'authenticated', 'next-community-media', `${U.alice}/post-pub/a.jpg?evil=1`) === false);
check('S10 suspended profile denied even for public post image', read(U.dave, 'authenticated', 'next-community-media', pathOf('post-pub')) === false);
check('S11 anonymous (anon role) denied', read(U.carol, 'anon', 'next-community-media', pathOf('post-pub')) === false);
check('S12 object in a different bucket denied', read(U.carol, 'authenticated', 'next-report-evidence', pathOf('post-pub')) === false);
check('S13 author of hidden post also denied (consistent with 0009 post-row policy)', read(U.alice, 'authenticated', 'next-community-media', pathOf('post-hidden')) === false);
check('S14 group post image denied to member of a DIFFERENT group', (() => { const c2 = { ...ctx, memberships: [{ group_id: 'g2', user_id: U.carol }] }; return canReadObject({ userId: U.carol, role: 'authenticated', bucketId: 'next-community-media', objectName: pathOf('post-grp'), ...c2 }) === false; })());

// ---------- C. client-side signed-URL discipline ----------
const feedBlock = cloud.slice(cloud.indexOf('v14.36.0 social feed extras'));
check('cloud.js creates next-community-media signed URLs only inside the feed-extras block', (cloud.split('next-community-media').length - 1) === (feedBlock.split('next-community-media').length - 1) + 0 || cloud.indexOf("from('next-community-media').createSignedUrl") > cloud.indexOf('v14.36.0 social feed extras'));
check('signed URLs are created from next_post_media rows (RLS-protected select)', /from\('next_post_media'\)\.select\('id,post_id,storage_path,media_type,caption,position'\)[\s\S]*?from\('next-community-media'\)\.createSignedUrl\(m\.storage_path, 300\)/.test(feedBlock));
check('signed URL TTL is short (300s)', /createSignedUrl\(m\.storage_path, 300\)/.test(feedBlock));
check('upload path is owner/post scoped (<uid>/<postId>/<uuid>.<ext>)', /`\$\{user\.id\}\/\$\{postId\}\/\$\{crypto\.randomUUID\(\)\}\.\$\{ext\}`/.test(feedBlock));

// ---------- D. foldername semantics + upload-path regression model ----------
// Supabase semantics (verified against Supabase storage docs): storage.foldername(name)
// returns the FOLDER segments of the path as text[], EXCLUDING the filename.
//   foldername('<uid>/<postId>/<file>.jpg') = {'<uid>','<postId>'}  -> length 2
//   total path segments = 3 (filename counted separately by storage.filename)
const foldername = name => { const seg = String(name).split('/'); return seg.slice(0, -1); };   // folders only
const filename = name => String(name).split('/').pop();
const totalSegments = name => String(name).split('/').length;

check('foldername model: <uid>/<postId>/file.jpg -> 2 folders, 3 total segments', foldername(`${U.alice}/post-pub/a.jpg`).length === 2 && totalSegments(`${U.alice}/post-pub/a.jpg`) === 3 && filename(`${U.alice}/post-pub/a.jpg`) === 'a.jpg');
check('foldername model: bucket-root file -> 0 folders', foldername('a.jpg').length === 0 && totalSegments('a.jpg') === 1);

// Faithful port of the storage INSERT WITH CHECK:
function canUpload({ userId, role, bucketId, name, posts, profiles }) {
  if (role !== 'authenticated') return false;
  if (bucketId !== 'next-community-media') return false;
  const prof = profiles.find(p => p.id === userId);
  if (!prof || prof.role_status !== 'active') return false;
  const folders = foldername(name);
  if (folders.length !== 2) return false;                 // array_length(foldername,1) = 2
  if (filename(name) === '') return false;                 // storage.filename(name) <> ''
  if (folders[0] !== userId) return false;                  // folder[1] = auth.uid()::text
  const post = posts.find(p => p.id === folders[1]);     // folder[2] = post id
  return !!post && post.author_id === userId;             // post.author_id = auth.uid()
}
const up = (userId, role, bucketId, name) => canUpload({ userId, role, bucketId, name, posts, profiles });
const REAL = `${U.alice}/post-pub/${'0b1c2d3e-4f5a-6789-abcd-ef0123456789'}.jpg`;  // exactly what cloud.js builds

check('R1 real upload path <uid>/<postId>/<uuid>.jpg is ACCEPTED by the policy model', up(U.alice, 'authenticated', 'next-community-media', REAL) === true);
check('R2 two-total-segment path (<uid>/<file>) REJECTED (only 1 folder)', up(U.alice, 'authenticated', 'next-community-media', `${U.alice}/a.jpg`) === false);
check('R3 four-total-segment path (<uid>/<postId>/<sub>/<file>) REJECTED (3 folders)', up(U.alice, 'authenticated', 'next-community-media', `${U.alice}/post-pub/sub/a.jpg`) === false);
check('R4 bucket-root file REJECTED (0 folders)', up(U.alice, 'authenticated', 'next-community-media', 'a.jpg') === false);
check('R5 wrong owner folder (<other-uid>/...) REJECTED', up(U.alice, 'authenticated', 'next-community-media', `${U.bob}/post-pub/a.jpg`) === false);
check('R6 post id not authored by uploader REJECTED', up(U.bob, 'authenticated', 'next-community-media', `${U.bob}/post-pub/a.jpg`) === false);
check('R7 unknown post id in path REJECTED', up(U.alice, 'authenticated', 'next-community-media', `${U.alice}/no-such-post/a.jpg`) === false);
check('R8 suspended profile REJECTED even with valid path', up(U.dave, 'authenticated', 'next-community-media', `${U.dave}/post-pub/a.jpg`) === false);
check('R9 anon role REJECTED', up(U.alice, 'anon', 'next-community-media', REAL) === false);
check('R10 wrong bucket REJECTED', up(U.alice, 'authenticated', 'next-report-evidence', REAL) === false);
check('R11 trailing-slash path (empty filename) REJECTED', up(U.alice, 'authenticated', 'next-community-media', `${U.alice}/post-pub/`) === false);

// DELETE policy model: no path-count assumption — owner-scoped on folder[1] only (+ admin)
function canDeleteObject({ userId, role, bucketId, name, isAdmin }) {
  if (role !== 'authenticated') return false;
  if (bucketId !== 'next-community-media') return false;
  if (isAdmin) return true;
  const folders = foldername(name);
  return folders.length >= 1 && folders[0] === userId;
}
check('R12 DELETE model: owner deletes own object at any depth under own folder', canDeleteObject({ userId: U.alice, role: 'authenticated', bucketId: 'next-community-media', name: REAL }) === true);
check('R13 DELETE model: other user cannot delete alice folder object', canDeleteObject({ userId: U.bob, role: 'authenticated', bucketId: 'next-community-media', name: REAL }) === false);
check('R14 DELETE model: admin can delete (moderation parity)', canDeleteObject({ userId: U.bob, role: 'authenticated', bucketId: 'next-community-media', name: REAL, isAdmin: true }) === true);
check('R15 DELETE policy in SQL has NO array_length/path-count assumption', !/create policy "Owners or admins delete community post media"[\s\S]*?array_length/.test(mig));
check('no public storage URL constructed for community media', !/\/storage\/v1\/object\/public\/[^'"]*next-community-media/.test(cloud));
check('report evidence still uses its own private bucket (unchanged)', /from\('next-report-evidence'\)\.createSignedUrl/.test(cloud));

// ---------- E. migration 0025: column-level UPDATE on next_post_comments ----------
const mig25p = path.join(ROOT, 'supabase', 'migrations', '0025_next_post_comments_update_columns.sql');
check('0025 migration file exists', fs.existsSync(mig25p));
const mig25 = fs.readFileSync(mig25p, 'utf8');
const mig25code = mig25.split('\n').map(l => l.replace(/--.*$/, '').replace(/'[^']*'/g, "''")).join('\n');
check('0025 still PENDING USER APPLICATION and forward-only (do not rerun 0024)', mig25.includes('PENDING USER APPLICATION') && /NOT edit or rerun 0024/i.test(mig25));
check('0025 revokes table-level UPDATE from authenticated and grants UPDATE on (body, updated_at) ONLY', mig25.includes('revoke update on public.next_post_comments from authenticated;') && mig25.includes('grant update (body, updated_at) on public.next_post_comments to authenticated;'));
check('0025 does not touch RLS policies or disable RLS', !mig25.includes('drop policy') && !mig25.includes('create policy') && !/disable row level security/i.test(mig25) && (mig25.match(/force row level security/g) || []).length === 1);
check('0025 does not broaden privileges (no table-level grant update in executable SQL)', mig25code.includes('grant update (body, updated_at)') && !/grant[^;]*\bupdate\b[^;]*on public\.next_post_comments to authenticated;/.test(mig25code.replace('grant update (body, updated_at) on public.next_post_comments to authenticated;','')));
const ver25p = path.join(ROOT, 'supabase', 'verification', '0025_post_comment_update_columns_verification.sql');
let ver25code = '';
check('0025 verification script exists and is READ-ONLY (SELECT-only after stripping comments/literals)', fs.existsSync(ver25p) && (() => { ver25code = fs.readFileSync(ver25p, 'utf8').split('\n').map(l => l.replace(/--.*$/, '').replace(/'[^']*'/g, "''")).join('\n'); return /\bselect\b/i.test(ver25code) && !/\b(insert|update|delete|create|drop|alter|grant|revoke|truncate)\b/i.test(ver25code); })());
check('0025 verification: has_column_privilege checks for all six columns (body/updated_at true; id/post_id/author_id/created_at false)', ["'body','UPDATE'","'updated_at','UPDATE'","'id','UPDATE'","'post_id','UPDATE'","'author_id','UPDATE'","'created_at','UPDATE'"].every(k => fs.readFileSync(ver25p, 'utf8').includes(k)));
check('0025 verification: RLS forced + 15-minute policy + anon=0 + wellcome guard + no table-level UPDATE expected', ["relforcerowsecurity", "interval '15 minutes'", "grantee='anon'", '%wellcome%'].every(k => fs.readFileSync(ver25p, 'utf8').includes(k)));
check('cloud.js editPostComment writes ONLY body + updated_at on next_post_comments', /\.update\(\{ body: clean, updated_at: new Date\(\)\.toISOString\(\) \}\)/.test(cloud) && (cloud.match(/from\('next_post_comments'\)[\s\S]{0,120}?\.update\(/g) || []).length === 1);
check('editPostComment exported on NEXTCloud alongside addPostComment', cloud.includes('addPostComment, editPostComment'));

// ---------- report ----------
const pass = results.filter(r => r[1]).length;
console.log(`feed-media-security smoke: ${pass}/${results.length} PASS`);
for (const [n, ok, d] of results) if (!ok) console.log('FAIL:', n, '—', d);
process.exitCode = pass === results.length ? 0 : 1;
