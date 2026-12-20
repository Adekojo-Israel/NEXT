// QA harness for v14.36.0 — social community feed (Facebook-style cards, NEXT identity).
// Extracts the REAL v14.36.0 feed-function block from src/app.js, evaluates it in a
// mini-sandbox, and drives the real functions: relTime, demoFeedExtras/saveDemoFeedExtras,
// feedExtrasFor/feedExtrasUnavailable, postDisplayName, groupNameFor, postVisibilityLabel,
// avatarColor, feedCard, feedList, sharePostUrl/sharePost, toggleLike, submitComment,
// focusPostFromHash, composerDialog. Verifies honest disabled controls when migration
// 0024 is not applied (cloud extras === null) and HTML escaping of post/comment bodies.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

let SRC = path.join(__dirname, '..', 'src', 'app.js');
if (!fs.existsSync(SRC)) SRC = path.join(__dirname, '..', 'NEXT', 'src', 'app.js');
const code = fs.readFileSync(SRC, 'utf8');

let results = [];
function check(name, ok, detail = '') { results.push([name, !!ok, String(detail).slice(0, 300)]); }

// ---------- extract the real feed block (relTime … composerDialog, before getActivity) ----------
const m = code.match(/function relTime\(ts\)\{[\s\S]*?(?=\nfunction getActivity\(r\)\{)/);
check('v14.36 feed block present in app.js', !!m, m ? 'bytes ' + m[0].length : 'not found');
if (!m) { finish(); return; }

const store = {};
const g = {
  console, JSON, Object, Array, String, Number, Math, Date, RegExp, Error, Promise, parseInt, parseFloat, isNaN,
  setTimeout, clearTimeout,
  location: { hash: '#community', origin: 'http://localhost:5500', pathname: '/' },
  navigator: {},
  localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } },
  document: { getElementById: () => null, querySelector: () => null, body: { classList: { add() {}, remove() {} } } },
  state: { communityCloud: { loaded: true, userId: 'u1', extras: null, memberships: [] }, communityDemo: { extras: null } },
  NEXT_CURRENT_USER: { id: 'u1', user_metadata: { full_name: 'Ada Lovelace' } },
  NEXTCloud: { enabled: true },
  escapeHtml: s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])),
  safeEvidenceUrl: u => (typeof u === 'string' && /^https:\/\//.test(u) ? u : ''),
  render: () => {},
};
g.window = g;
g.window.NEXTToast = () => {};
vm.createContext(g);

let F = null;
g.__export = o => { F = o; };
vm.runInContext(m[0] + `
;__export({ relTime, demoFeedExtras, saveDemoFeedExtras, feedExtrasFor, feedExtrasUnavailable,
  postDisplayName, groupNameFor, postVisibilityLabel, avatarColor, feedCard, feedList,
  sharePostUrl, sharePost, toggleLike, submitComment, focusPostFromHash, composerDialog });`, g);
check('feed functions evaluate and export', !!F && typeof F.feedCard === 'function', F ? Object.keys(F).join(',') : 'no export');
if (!F) { finish(); return; }

const now = Date.now();

// ---- relTime ----
check('relTime just now', F.relTime(new Date(now - 20e3).toISOString()) === 'just now', F.relTime(new Date(now - 20e3).toISOString()));
check('relTime 13 min', F.relTime(new Date(now - 13 * 60e3).toISOString()) === '13 min ago', F.relTime(new Date(now - 13 * 60e3).toISOString()));
check('relTime 13 h', F.relTime(new Date(now - 13 * 3600e3).toISOString()) === '13 h ago', F.relTime(new Date(now - 13 * 3600e3).toISOString()));
check('relTime 3 d', F.relTime(new Date(now - 3 * 86400e3).toISOString()) === '3 d ago', F.relTime(new Date(now - 3 * 86400e3).toISOString()));
check('relTime invalid', F.relTime('nonsense') === '', F.relTime('nonsense'));

// ---- identity / labels (cloud mode) ----
check('anon -> Anonymous', F.postDisplayName({ is_anonymous: true, author_id: 'u2' }, true) === 'Anonymous', F.postDisplayName({ is_anonymous: true, author_id: 'u2' }, true));
check('own post -> full_name', F.postDisplayName({ author_id: 'u1', is_anonymous: false }, true) === 'Ada Lovelace', F.postDisplayName({ author_id: 'u1', is_anonymous: false }, true));
check('other -> NEXT member', F.postDisplayName({ author_id: 'u2', is_anonymous: false }, true) === 'NEXT member', F.postDisplayName({ author_id: 'u2', is_anonymous: false }, true));
check('demo mode -> local author', F.postDisplayName({ author: 'Demo', is_anonymous: false }, false) === 'Demo', F.postDisplayName({ author: 'Demo', is_anonymous: false }, false));
g.state.communityCloud.groups = [{ id: 'g1', name: 'Ikorodu artisans' }];
check('group name lookup via state', F.groupNameFor('g1') === 'Ikorodu artisans', F.groupNameFor('g1'));
check('unknown group -> empty', F.groupNameFor('nope') === '', F.groupNameFor('nope'));
check('visibility labels', F.postVisibilityLabel({ visibility: 'public' }, true) === 'Public' && F.postVisibilityLabel({ visibility: 'group', group_id: 'g1' }, true) === 'Group · Ikorodu artisans' && F.postVisibilityLabel({ visibility: 'private' }, true) === 'Only you' && F.postVisibilityLabel({ visibility: 'public' }, false) === 'Local demo', F.postVisibilityLabel({ visibility: 'group', group_id: 'g1' }, true));
check('avatarColor stable hex', F.avatarColor('u1') === F.avatarColor('u1') && /^#[0-9a-f]{6}$/i.test(F.avatarColor('u1')), F.avatarColor('u1'));

// ---- extras wiring ----
const cloudExtras = {
  media: { p1: [{ id: 'm1', src: 'https://cdn.test/a.jpg', caption: 'New stock at the market' }] },
  reactions: { p1: { count: 5, mine: false } },
  comments: { p1: { count: 2, items: [{ id: 'c1', author_id: 'u3', body: 'Nice work!', created_at: new Date(now - 60e3).toISOString() }] } }
};
g.state.communityCloud = { loaded: true, userId: 'u1', extras: cloudExtras, memberships: [] };
let ex = F.feedExtrasFor('p1', true);
check('cloud extras: media/reactions/comments', ex.media.length === 1 && ex.reactions.count === 5 && ex.comments.count === 2, JSON.stringify(ex).slice(0, 160));
check('feedExtrasUnavailable false when extras loaded', F.feedExtrasUnavailable(true) === false, '');
g.state.communityCloud.extras = null;
check('feedExtrasUnavailable true when 0024 pending', F.feedExtrasUnavailable(true) === true, '');
ex = F.feedExtrasFor('p1', true);
check('extras null -> empty media/zero counts', ex.media.length === 0 && ex.reactions.count === 0 && ex.comments.count === 0, '');
g.state.communityCloud.extras = cloudExtras;

// demo extras persistence
delete store['next-feed-extras-v1'];
F.saveDemoFeedExtras({ reactions: { p9: { count: 2, mine: false } }, comments: { p9: { count: 1, items: [{ author: 'You', body: 'hi', at: 'x' }] } } });
check('demo extras persisted (localStorage next-feed-extras-v1)', !!(F.demoFeedExtras().reactions && F.demoFeedExtras().reactions.p9.count === 2), JSON.stringify(F.demoFeedExtras()).slice(0, 120));

// ---- feedCard ----
const pubPost = { id: 'p1', author_id: 'u2', is_anonymous: false, visibility: 'public', created_at: new Date(now - 13 * 3600e3).toISOString(), message: 'Market day was busy in Ikorodu today.', post_type: 'Update', area_label: 'Ikorodu', background_style: 'plain' };
const card = F.feedCard(pubPost, true);
check('card article id post-p1', card.includes('id="post-p1"'), card.slice(0, 50));
check('card shows display name', card.includes('NEXT member'), '');
check('card shows relative timestamp', card.includes('13 h ago'), (card.match(/[^"<>]*ago/) || ['?'])[0]);
check('card shows visibility label', card.includes('Public'), '');
check('card shows post type tag', card.includes('Update'), '');
check('card shows area label', card.includes('Ikorodu'), '');
check('card has inline media image', card.includes('feed-media-item') && card.includes('https://cdn.test/a.jpg'), '');
check('card media has loading + error states', card.includes('evidence-loading') && card.includes('evidence-error'), '');
check('card shows like count', card.includes('5 likes'), (card.match(/\d+ likes?/) || ['?'])[0]);
check('card shows comment count', card.includes('2 comments'), (card.match(/\d+ comments?/) || ['?'])[0]);
check('card has Like/Comment/Share controls', card.includes('feed-like') && card.includes('feed-comment-btn') && card.includes('feed-share'), '');
check('card has comments section with form', card.includes('data-comments-for="p1"') && card.includes('feed-comment-form'), '');
check('card lists existing comment', card.includes('Nice work!'), '');
check('card has delete only for own posts (not here)', !card.includes('community-delete-post'), '');
check('public post has no Follow button', !card.includes('feed-follow'), '');

const longPost = Object.assign({}, pubPost, { message: 'x'.repeat(300) });
const longCard = F.feedCard(longPost, true);
check('long text clamped + See more', longCard.includes('clamped') && longCard.includes('feed-seemore') && longCard.includes('See more'), '');

const anonPost = Object.assign({}, pubPost, { is_anonymous: true });
check('anonymous card shows Anonymous', F.feedCard(anonPost, true).includes('Anonymous'), '');

const grpPost = { id: 'p2', author_id: 'u2', group_id: 'g1', visibility: 'group', is_anonymous: false, created_at: new Date(now - 60e3).toISOString(), message: 'Group announcement', post_type: 'Announcement', background_style: 'plain' };
g.state.communityCloud.groups = [{ id: 'g1', name: 'Ikorodu artisans' }];
const grpCard = F.feedCard(grpPost, true);
check('group post shows group name in label', grpCard.includes('Ikorodu artisans'), (grpCard.match(/Group[^<]*/) || ['?'])[0]);
check('group post (not member) shows Follow', grpCard.includes('feed-follow'), '');
check('group post visibility label', grpCard.includes('Group ·'), '');

const ownPost = Object.assign({}, pubPost, { id: 'p3', author_id: 'u1' });
check('own post shows own name + Delete', (function(){ const c = F.feedCard(ownPost, true); return c.includes('Ada Lovelace') && c.includes('community-delete-post'); })(), '');

// escaping
const evil = Object.assign({}, pubPost, { message: '<script>alert(1)</script> hello' });
const evilCard = F.feedCard(evil, true);
check('post body HTML-escaped', evilCard.includes('&lt;script&gt;') && !evilCard.includes('<script>alert'), '');

// unavailable mode disables like/comment honestly
g.state.communityCloud.extras = null;
const disCard = F.feedCard(pubPost, true);
check('like disabled + explained when 0024 pending', /feed-like[^>]*disabled/.test(disCard) && disCard.includes('migration 0024'), disCard.match(/feed-like[^>]*/) && disCard.match(/feed-like[^>]*/)[0].slice(0, 120));
check('comment disabled + explained when 0024 pending', /feed-comment-btn[^>]*disabled/.test(disCard), '');
check('share stays enabled (copy-link works without 0024)', /feed-share[^>]*>/.test(disCard) && !/feed-share[^>]*disabled/.test(disCard), '');
g.state.communityCloud.extras = cloudExtras;

// demo mode card
const demoCard = F.feedCard({ id: 'd1', author: 'Demo', visibility: 'public', created_at: new Date(now - 5 * 60e3).toISOString(), message: 'Local demo post text here', post_type: 'Update', background_style: 'ocean' }, false);
check('demo card renders with local author', demoCard.includes('Demo') && demoCard.includes('5 min ago'), '');

// ---- feedList ----
const list = F.feedList([pubPost, grpPost], true);
check('feedList container + both cards', list.includes('feed-list') && list.includes('post-p1') && list.includes('post-p2'), '');
check('feedList empty state', F.feedList([], true).includes('No community posts yet'), '');

// ---- share ----
const url = F.sharePostUrl('p1');
check('sharePostUrl deep link #community?post=p1', /#community\?post=p1$/.test(url), url);
let copied = null;
g.navigator = { clipboard: { writeText: t => { copied = t; return Promise.resolve(); } } };
F.sharePost('p1').then(() => {
  check('sharePost falls back to clipboard copy', copied === url, String(copied));
  let shared = null;
  g.navigator = { share: d => { shared = d; return Promise.resolve(); } };
  return F.sharePost('p1').then(() => {
    check('sharePost uses native share when available', !!shared && /#community\?post=p1$/.test(shared.url || ''), JSON.stringify(shared).slice(0, 120));
    afterShare();
  });
});

function afterShare() {
  // ---- focusPostFromHash ----
  let highlighted = null;
  g.location.hash = '#community?post=p1';
  g.document.getElementById = id => (id === 'post-p1' ? { classList: { add: c => { if (c === 'feed-post-highlight') highlighted = id; }, remove() {} }, scrollIntoView() {} } : null);
  F.focusPostFromHash();
  setTimeout(() => {
    check('focusPostFromHash highlights deep-linked post', highlighted === 'post-p1', String(highlighted));
    g.location.hash = '#community';
    highlighted = null;
    F.focusPostFromHash();
    setTimeout(() => {
      check('focusPostFromHash no-op without post param', highlighted === null, String(highlighted));
      afterFocus();
    }, 450);
  }, 450);
}

function afterFocus() {
  // ---- composerDialog ----
  const opts = '<option value="g1">Ikorodu artisans</option>';
  const dlg = F.composerDialog(opts, true);
  check('composer dialog has form', dlg.includes('id="communityPostDialog"') && dlg.includes('communityPostForm'), '');
  check('composer message field', dlg.includes('name="message"') && dlg.includes('maxlength="600"'), '');
  check('composer photo input (up to 3, images only)', dlg.includes('id="communityPostPhotos"') && dlg.includes('type="file"') && dlg.includes('accept="image/*"'), '');
  check('composer media preview container', dlg.includes('communityPostMediaPreview'), '');
  check('composer type + area selects', dlg.includes('name="type"') && dlg.includes('name="area"'), '');
  check('composer group audience select', dlg.includes('name="groupId"') && dlg.includes('Ikorodu artisans'), '');
  check('composer anonymous checkbox (cloud only)', dlg.includes('name="anonymous"'), '');
  check('composer keeps text-background styles', dlg.includes('backgroundStyle') && dlg.includes('data-post-style="sunset"'), '');
  g.state.communityCloud.extras = null;
  const dlgOff = F.composerDialog(opts, true);
  check('composer disables photo input + notes 0024 when pending', dlgOff.includes('disabled') && dlgOff.includes('migration 0024'), '');
  g.state.communityCloud.extras = cloudExtras;
  const dlgDemo = F.composerDialog('', false);
  check('demo composer hides cloud-only controls', !dlgDemo.includes('name="groupId"') && !dlgDemo.includes('name="anonymous"'), '');

  // ---- toggleLike / submitComment (mock NEXTCloud, cloud mode) ----
  const calls = [];
  g.NEXTCloud = {
    enabled: true,
    togglePostReaction: (id, like) => { calls.push(['like', id, like]); return Promise.resolve(like); },
    addPostComment: (id, body) => { calls.push(['comment', id, body]); return Promise.resolve({ id: 'c9' }); },
    listCommunityHub: () => Promise.resolve({ loaded: true, userId: 'u1', posts: [], extras: cloudExtras }),
    listFeedExtras: () => Promise.resolve(cloudExtras)
  };
  F.toggleLike('p1').then(() => F.submitComment('p1', 'Great initiative!')).then(() => {
    check('toggleLike calls NEXTCloud.togglePostReaction', calls.some(c => c[0] === 'like' && c[1] === 'p1' && c[2] === true), JSON.stringify(calls));
    check('submitComment calls NEXTCloud.addPostComment', calls.some(c => c[0] === 'comment' && c[1] === 'p1' && c[2] === 'Great initiative!'), JSON.stringify(calls));

    // 0024 pending: cloud like/comment are refused honestly, not faked
    g.state.communityCloud.extras = null;
    const before = calls.length;
    let toasted = null;
    g.window.NEXTToast = (msg) => { toasted = msg; };
    Promise.all([F.toggleLike('p1'), F.submitComment('p1', 'x')]).then(() => {
      check('pending-0024 like/comment make no cloud writes', calls.length === before, JSON.stringify(calls.slice(before)));
      check('pending-0024 like explains itself', /0024/.test(String(toasted)), String(toasted));

      // demo mode like/comment persist locally
      delete store['next-feed-extras-v1'];
      F.toggleLike('d1'); // demo mode (communityCloud.loaded true? cloudMode true...) — force demo via loaded false
      g.state.communityCloud = { loaded: false };
      F.toggleLike('d1').then(() => {
        const d = F.demoFeedExtras();
        check('demo like persisted locally', !!(d.reactions && d.reactions.d1 && d.reactions.d1.count === 1 && d.reactions.d1.mine === true), JSON.stringify(d).slice(0, 140));
        F.submitComment('d1', 'demo comment').then(() => {
          const d2 = F.demoFeedExtras();
          check('demo comment persisted locally', !!(d2.comments && d2.comments.d1 && d2.comments.d1.count === 1 && d2.comments.d1.items[0].body === 'demo comment'), JSON.stringify(d2.comments).slice(0, 140));
          finish();
        });
      });
    });
  });
}

function finish() {
  const pass = results.filter(r => r[1]).length;
  console.log(`community-feed smoke: ${pass}/${results.length} PASS`);
  for (const [n, ok, d] of results) if (!ok) console.log('FAIL:', n, '—', d);
  process.exitCode = pass === results.length ? 0 : 1;
}
