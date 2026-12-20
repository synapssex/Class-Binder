// =====================================================================
// Class Binder — the whole app. Plain JavaScript, no build step.
// Data, logins and files live in Supabase; the page itself is static
// so it runs on GitHub Pages, Netlify, Vercel or any web host.
// =====================================================================
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import * as CFG from './config.js';

/* ------------------------------------------------------------------ */
/* Basics                                                              */
/* ------------------------------------------------------------------ */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const app = $('#app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const safeUrl = (u) => (/^https:\/\//i.test(String(u || '')) ? String(u) : '');

const COLORS = ['#2346d6', '#d6452f', '#0f8a7e', '#c98418', '#7a3fd1', '#c2387a', '#2f7fd8', '#5b6b2e', '#14161c'];
const MAX_FILE = 50 * 1024 * 1024;        // Supabase Free plan per-file limit
const FREE_STORAGE = 1024 * 1024 * 1024;  // 1 GB on the Free plan
const BUCKET = 'notes';

const S = {
  session: null, me: null, settings: { require_approval: false },
  classes: [], sections: [], notes: [], events: [], saved: [], loadedAt: 0, lastMsg: {},
  sec: 'all', tag: null, lastClass: null, q: '',
};

const configured = !CFG.SUPABASE_URL.includes('YOUR-PROJECT') && !CFG.SUPABASE_ANON_KEY.includes('YOUR-');
const sb = configured
  ? createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, { auth: { flowType: 'pkce', detectSessionInUrl: true, persistSession: true } })
  : null;

const cls = (id) => S.classes.find((c) => c.id === id);
const sec = (id) => S.sections.find((s) => s.id === id);
const colorOf = (c) => (COLORS.includes(c?.color) ? c.color : COLORS[0]);
const published = () => S.notes.filter((n) => n.status === 'published');
const myDrafts = () => S.notes.filter((n) => n.status === 'draft' && n.author_id === S.me?.id);
const isAdmin = () => S.me?.role === 'admin';
const canEdit = (n) => n && (n.author_id === S.me?.id || isAdmin());
const authorName = (n) => n.author?.display_name || 'A classmate';
const firstName = (s) => String(s || '').split(' ')[0];

function when(t) {
  if (!t) return '';
  const d = new Date(t), now = Date.now(), diff = (now - d) / 1000;
  if (diff < 60) return 'just now';
  if (diff < 3600) return Math.floor(diff / 60) + 'm ago';
  if (diff < 86400) return Math.floor(diff / 3600) + 'h ago';
  if (diff < 604800) return Math.floor(diff / 86400) + 'd ago';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
}
const size = (b) => (b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round((b || 0) / 1024)) + ' KB');
const kind = (mime) => (String(mime).startsWith('image/') ? 'image' : String(mime).startsWith('video/') ? 'video' : 'file');
const ext = (name) => (String(name).split('.').pop() || 'file').slice(0, 4).toUpperCase();

function initials(name) {
  const t = String(name || '?').trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase() || '?';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" fill="#2346d6"/><text x="20" y="25" font-family="Arial" font-size="15" font-weight="700" fill="#fff" text-anchor="middle">${esc(t)}</text></svg>`;
  return 'data:image/svg+xml,' + encodeURIComponent(svg);
}
const avatar = (p) => safeUrl(p?.avatar_url) || initials(p?.display_name);
const imgUrl = (u) => (/^https:\/\/[\w.\-~:/?&=%+#]+$/.test(String(u || '')) ? String(u) : '');
const coverStyle = (c) => (imgUrl(c?.image_url) ? `background-image:url(&quot;${esc(imgUrl(c.image_url).replace(/w=\d+/, 'w=700'))}&quot;)` : '');

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('show'), 3200);
}
function friendlyError(e) {
  const m = String(e?.message || e || '');
  if (/row-level security|permission|not allowed|violates/i.test(m)) return "You don't have permission to do that.";
  if (/exceeded|too large|payload/i.test(m)) return 'That file is too big (50 MB max).';
  if (/fetch|network/i.test(m)) return 'No connection. Check your internet and try again.';
  return m || 'Something went wrong. Try again.';
}

// Two-tap confirm for anything destructive
function confirmTap(btn) {
  if (btn.dataset.armed) return true;
  btn.dataset.armed = '1';
  const old = btn.textContent;
  btn.textContent = 'Tap again to confirm';
  setTimeout(() => { if (btn.isConnected) { delete btn.dataset.armed; btn.textContent = old; } }, 3500);
  return false;
}

/* ------------------------------------------------------------------ */
/* Markdown-lite: # headings, **bold**, *italic*, `code`, lists,       */
/* > quotes, ``` code blocks, [links](https://...) and bare https links */
/* ------------------------------------------------------------------ */
function inline(t) {
  return esc(t)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>')
    .replace(/\[(https:\/\/[^\]\s]+)\]\((?:https?:\/\/)?\)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>')
    .replace(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
    .replace(/(^|[\s(])(https:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener">$2</a>');
}
function md(src) {
  // A single backtick wrapped around several lines counts as a code block too
  const text = String(src || '').replace(/\r/g, '').replace(/(^|\n)`(?!`)([^`]*\n[^`]*)`(?=\n|$)/g, '$1```\n$2\n```');
  const lines = text.split('\n');
  let out = '', list = null, code = null, para = [];
  const flushP = () => { if (para.length) { out += '<p>' + para.map(inline).join('<br>') + '</p>'; para = []; } };
  const flushL = () => { if (list) { out += `</${list}>`; list = null; } };
  for (const line of lines) {
    if (code !== null) {
      if (/^```/.test(line)) { out += '<pre><code>' + esc(code.join('\n')) + '</code></pre>'; code = null; } else code.push(line);
      continue;
    }
    if (/^```/.test(line)) { flushP(); flushL(); code = []; continue; }
    let m;
    if ((m = line.match(/^(#{1,3})\s+(.*)/))) { flushP(); flushL(); const tag = m[1].length === 1 ? 'h2' : 'h3'; out += `<${tag}>${inline(m[2])}</${tag}>`; continue; }
    if ((m = line.match(/^>\s?(.*)/))) { flushP(); flushL(); out += `<blockquote>${inline(m[1])}</blockquote>`; continue; }
    if ((m = line.match(/^\s*[-*•](?:\s+(.*)|\s*$)/))) { flushP(); if (!(m[1] || '').trim()) continue; if (list !== 'ul') { flushL(); out += '<ul>'; list = 'ul'; } out += `<li>${inline(m[1])}</li>`; continue; }
    if ((m = line.match(/^\s*\d+[.)]\s+(.*)/))) { flushP(); if (list !== 'ol') { flushL(); out += '<ol>'; list = 'ol'; } out += `<li>${inline(m[1])}</li>`; continue; }
    if (!line.trim()) { flushP(); flushL(); continue; }
    flushL(); para.push(line);
  }
  if (code !== null) out += '<pre><code>' + esc(code.join('\n')) + '</code></pre>';
  flushP(); flushL();
  return out;
}
const plain = (s) => String(s || '').replace(/```[\s\S]*?```/g, ' ').replace(/[#*`>\[\]]/g, '').replace(/\(https?:\/\/[^)]+\)/g, '').replace(/\s+/g, ' ').trim();
const isHtml = (n) => n?.body_format === 'html';
// Text-only version of a note body, for excerpts and search
function plainOf(n) {
  if (!isHtml(n)) return plain(n?.body);
  const d = document.createElement('div');
  d.innerHTML = cleanHtml(n.body).replace(/<\/(p|h[1-6]|li|pre|div|blockquote)>/gi, ' $&');
  return d.textContent.replace(/\s+/g, ' ').trim();
}
// Clean pasted/saved HTML so nobody can sneak scripts into a note
function cleanHtml(html) {
  if (!window.DOMPurify) return esc(html);
  return window.DOMPurify.sanitize(String(html || ''), {
    ALLOWED_TAGS: ['p', 'br', 'h1', 'h2', 'h3', 'strong', 'b', 'em', 'i', 'u', 's', 'sub', 'sup', 'a', 'ol', 'ul', 'li', 'blockquote', 'pre', 'code', 'span', 'div'],
    ALLOWED_ATTR: ['href', 'target', 'rel', 'class', 'style', 'data-list', 'data-language', 'spellcheck', 'contenteditable'],
    ALLOWED_URI_REGEXP: /^(?:https?:|mailto:)/i,
  });
}
if (window.DOMPurify) window.DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName === 'A') { node.setAttribute('target', '_blank'); node.setAttribute('rel', 'noopener noreferrer'); }
  if (node.hasAttribute && node.hasAttribute('contenteditable')) node.removeAttribute('contenteditable');
});
function bodyHtml(n) {
  if (isHtml(n)) return `<div class="note-body ql-snow"><div class="ql-editor">${cleanHtml(n.body)}</div></div>`;
  return `<div class="prose">${md(n.body)}</div>`;
}

/* Storage: the free plan has 1 GB for all files, 50 MB per file */
const STORAGE_WARN = 0.85;
async function storageUsed() {
  const { data, error } = await sb.rpc('storage_used');
  if (error || data == null) return S.notes.reduce((t, n) => t + n.attachments.reduce((a, x) => a + (Number(x.size) || 0), 0), 0);
  return Number(data);
}
const mb = (b) => (b / 1048576 >= 1000 ? (b / 1073741824).toFixed(2) + ' GB' : Math.round(b / 1048576) + ' MB');

/* Pop-up box: resolves with the value of the button pressed (or null) */
function showModal({ title, html, icon = '!', bad = false, actions = [{ label: 'OK', value: true, primary: true }] }) {
  return new Promise((resolve) => {
    const m = $('#modal');
    $('#modalTitle').textContent = title;
    $('#modalBody').innerHTML = `<span class="warn-icon${bad ? ' bad' : ''}" aria-hidden="true">${esc(icon)}</span>${html}`;
    const row = $('#modalActions');
    row.innerHTML = actions.map((a, i) => `<button class="btn ${a.primary ? 'primary' : ''}" data-mi="${i}">${esc(a.label)}</button>`).join('');
    const done = (v) => { m.hidden = true; m.onclick = null; document.removeEventListener('keydown', onKey); resolve(v); };
    const onKey = (e) => { if (e.key === 'Escape') done(null); };
    m.onclick = (e) => { const b = e.target.closest('[data-mi]'); if (b) done(actions[+b.dataset.mi].value); else if (e.target === m) done(null); };
    document.addEventListener('keydown', onKey);
    m.hidden = false;
    row.querySelector('.primary, button')?.focus();
  });
}
const LINK_TIP = '<p><strong>Use a link instead:</strong> upload the file to <strong>Google Drive</strong> (set it to "Anyone with the link") or the video to <strong>YouTube</strong>, then paste the link in your note. YouTube links play right inside the note.</p>';
function youtubeIds(body) {
  const ids = new Set(), re = /(?:youtube\.com\/(?:watch\?(?:[^\s]*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})/g;
  let m; while ((m = re.exec(String(body || '')))) ids.add(m[1]);
  return [...ids];
}
// YouTube playlist links (youtube.com/playlist?list=… or a watch link with &list=)
function youtubeLists(body) {
  const ids = new Set(), re = /youtube\.com\/(?:playlist|watch|embed\/videoseries)\?[^\s"'<]*?\blist=([\w-]{10,})/g;
  let m; while ((m = re.exec(String(body || '')))) ids.add(m[1]);
  return [...ids];
}

/* ------------------------------------------------------------------ */
/* Data                                                                */
/* ------------------------------------------------------------------ */
async function loadAll() {
  const [c, s, n, st, ev, sv] = await Promise.all([
    sb.from('classes').select('*').order('position').order('name'),
    sb.from('sections').select('*').order('position').order('name'),
    sb.from('notes')
      .select('id,class_id,section_id,author_id,title,body,body_format,tags,status,pinned,created_at,updated_at,published_at,author:profiles!notes_author_id_fkey(display_name,avatar_url),attachments(id,mime,size,path)')
      .order('created_at', { ascending: false }).limit(2000),
    sb.from('settings').select('*').eq('id', 1).maybeSingle(),
    sb.from('events').select('*').order('due_at').limit(500),
    sb.from('saved_notes').select('note_id,created_at').order('created_at', { ascending: false }),
  ]);

  const err = c.error || s.error || n.error;
  if (err) toast(friendlyError(err));
  S.classes = c.data || S.classes;
  S.sections = s.data || S.sections;
  S.notes = (n.data || S.notes).map((x) => ({ ...x, tags: Array.isArray(x.tags) ? x.tags : [], attachments: x.attachments || [] }));
  if (st.data) S.settings = st.data;
  if (ev.data) S.events = ev.data;
  if (sv.data) S.saved = sv.data.map((x) => x.note_id);
  S.loadedAt = Date.now();
}
async function signedUrls(paths) {
  if (!paths.length) return {};
  const { data } = await sb.storage.from(BUCKET).createSignedUrls(paths, 3600);
  const map = {};
  (data || []).forEach((d) => { if (d.signedUrl) map[d.path] = d.signedUrl; });
  return map;
}
async function deleteNote(id) {
  const { data: atts } = await sb.from('attachments').select('path').eq('note_id', id);
  if (atts?.length) await sb.storage.from(BUCKET).remove(atts.map((a) => a.path));
  const { error } = await sb.from('notes').delete().eq('id', id);
  if (error) throw error;
}

/* ------------------------------------------------------------------ */
/* Start-up and sign-in                                                */
/* ------------------------------------------------------------------ */
document.title = CFG.SITE_NAME;
$('#brandName').textContent = CFG.SITE_NAME;

function chrome(on) {
  $('#topbar').hidden = !on;
  $('#tabbar').hidden = !on;
  $$('.admin-only').forEach((el) => (el.hidden = !isAdmin()));
  if (on) $('#meAvatar').src = avatar(S.me);
}

let booting = true;
async function start() {
  if (!sb) return viewSetup();
  const qs = new URLSearchParams(location.search);
  const authErr = qs.get('error_description');
  const { data } = await sb.auth.getSession();
  if (location.search) history.replaceState(null, '', location.pathname + location.hash);
  if (authErr) toast(authErr);
  await onSession(data.session);
  booting = false;
  sb.auth.onAuthStateChange((event, session) => {
    if (booting) return;
    if (event === 'SIGNED_IN' && session?.user?.id !== S.session?.user?.id) setTimeout(() => onSession(session), 0);
    if (event === 'SIGNED_OUT') setTimeout(() => onSession(null), 0);
  });
  addEventListener('hashchange', () => { render(); scrollTo(0, 0); });
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState === 'visible' && S.me?.approved && Date.now() - S.loadedAt > 60000) { await loadAll(); softRender(); }
  });
}

async function onSession(session) {
  S.session = session;
  if (!session) { S.me = null; chrome(false); return viewAuth(); }
  let me = null;
  for (let i = 0; i < 4 && !me; i++) {
    const { data } = await sb.from('profiles').select('*').eq('id', session.user.id).maybeSingle();
    me = data;
    if (!me) await sleep(700);
  }
  if (!me) {
    chrome(false);
    app.innerHTML = `<div class="auth"><h1>Almost there</h1><p>Your account couldn't be set up. The site owner needs to run the database setup (README step 2).</p><button class="btn block" data-act="signout">Sign out</button></div>`;
    return;
  }
  S.me = me;
  if (!me.approved) { chrome(false); return viewPending(); }
  chrome(true);
  await loadAll();
  render();
  startBadges();
}

function viewSetup() {
  app.innerHTML = `<div class="auth"><span class="mark"></span><h1>Almost ready</h1>
    <p>Open <code>js/config.js</code> and paste in your Supabase project URL and anon key. The README walks you through it in about 10 minutes.</p></div>`;
}

const GOOGLE_SVG = '<svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';

function viewAuth() {
  app.innerHTML = `<div class="auth"><span class="mark"></span>
    <h1>${esc(CFG.SITE_NAME)}</h1><p>${esc(CFG.TAGLINE)}</p>
    <div class="stack">
      ${CFG.GOOGLE_LOGIN ? `<button class="btn block" data-act="google">${GOOGLE_SVG} Continue with Google</button>` : ''}
      ${CFG.GOOGLE_LOGIN && CFG.EMAIL_LOGIN ? '<div class="or">or</div>' : ''}
      ${CFG.EMAIL_LOGIN ? `<form id="emailForm"><label for="em" style="margin-top:0">Email</label><input id="em" type="email" required autocomplete="email" placeholder="you@example.com">
        <button class="btn primary block" style="margin-top:10px">Email me a sign-in link</button></form>` : ''}
    </div>
    <p class="small" style="margin-top:22px">Only signed-in classmates can see the notes. <a href="privacy.html">Privacy</a></p></div>`;
  const f = $('#emailForm');
  if (f) f.onsubmit = async (e) => {
    e.preventDefault();
    const btn = f.querySelector('button'); btn.disabled = true;
    const { error } = await sb.auth.signInWithOtp({ email: $('#em').value.trim(), options: { emailRedirectTo: location.origin + location.pathname } });
    btn.disabled = false;
    if (error) return toast(friendlyError(error));
    f.innerHTML = `<p style="margin:0"><strong>Check your email.</strong> Open the link on this same device to sign in.</p>`;
  };
}

function viewPending() {
  app.innerHTML = `<div class="auth"><span class="mark"></span><h1>Waiting for approval</h1>
    <p>Hi ${esc(firstName(S.me.display_name))}! An admin needs to approve your account before you can see the notes. Let them know you've signed up.</p>
    <div class="stack"><button class="btn primary block" data-act="recheck">Check again</button><button class="btn block" data-act="signout">Sign out</button></div></div>`;
}

/* ------------------------------------------------------------------ */
/* Router                                                              */
/* ------------------------------------------------------------------ */
const parts = () => location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);

function render() {
  if (!S.me?.approved) return;
  const [v = 'home', id] = parts();
  $$('[data-nav]').forEach((a) => a.classList.toggle('on', a.dataset.nav === (v === 'class' || v === 'note' ? 'home' : v)));
  $$('.admin-only').forEach((el) => (el.hidden = !isAdmin()));
  if (v !== 'new' && v !== 'edit') F = null;
  if (!(v === 'chat' || (v === 'class' && parts()[2] === 'chat'))) stopChat();
  if (v === 'chat') return viewChat(id);
  if (v === 'class') return cls(id) ? viewClass(cls(id), parts()[2]) : viewMissing();
  if (v === 'note') { const n = S.notes.find((x) => x.id === id); return n ? viewNote(n) : viewMissing(); }
  if (v === 'new') return viewEditor(null, id);
  if (v === 'edit') { const n = S.notes.find((x) => x.id === id); return canEdit(n) ? viewEditor(n) : viewMissing(); }
  if (v === 'drafts') return viewDrafts();
  if (v === 'search') return viewSearch();
  if (v === 'me') return viewMe();
  if (v === 'admin') return isAdmin() ? viewAdmin() : viewMissing();
  return viewHome();
}
// Re-render after data changes, but never wipe a note someone is writing
function softRender() {
  const [v] = parts();
  if (v === 'new' || v === 'edit') return;
  const y = scrollY; render(); scrollTo(0, y);
}
function viewMissing() {
  app.innerHTML = `<div class="empty" style="margin-top:30px">That page isn't here anymore. <a href="#/">Back to classes</a></div>`;
}

/* ------------------------------------------------------------------ */
/* Shared bits                                                         */
/* ------------------------------------------------------------------ */
function noteRow(n, showClass = true) {
  const c = cls(n.class_id), s = sec(n.section_id), a = n.attachments || [];
  const counts = ['image', 'video', 'file'].map((k) => { const x = a.filter((t) => kind(t.mime) === k).length; return x ? `${x} ${k}${x > 1 ? 's' : ''}` : ''; }).filter(Boolean);
  const yt = youtubeIds(n.body).length, ytl = youtubeLists(n.body).length;
  if (ytl) counts.push(`${ytl} playlist${ytl > 1 ? 's' : ''}`);
  if (yt) counts.push(`${yt} video link${yt > 1 ? 's' : ''}`);
  return `<a class="note-row" style="--c:${colorOf(c)}" href="#/note/${esc(n.id)}">
    <div class="t">${n.status === 'draft' ? '<span class="badge draft">Draft</span> ' : ''}${n.pinned ? '<span class="badge">Pinned</span> ' : ''}${esc(n.title)}</div>
    ${plainOf(n) ? `<p class="ex">${esc(plainOf(n).slice(0, 200))}</p>` : ''}
    <div class="meta">${showClass ? `<span><span class="dot"></span>${esc(c?.code || c?.name || '')}</span>` : ''}${s ? `<span>${esc(s.name)}</span>` : ''}
      ${counts.length ? `<span>${counts.join(' · ')}</span>` : ''}<span>${esc(authorName(n))}</span><span>${when(n.status === 'draft' ? n.updated_at : n.published_at || n.created_at)}</span></div></a>`;
}
function searchHits(q) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return published().filter((n) => {
    const c = cls(n.class_id), s = sec(n.section_id);
    const hay = [n.title, plainOf(n), n.tags.join(' '), c?.name, c?.code, s?.name, authorName(n)].join(' ').toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}
const searchBox = (ph) => `<div class="searchbox"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/></svg>
  <input id="q" type="search" placeholder="${esc(ph)}" aria-label="Search notes" value="${esc(S.q)}" autocomplete="off"></div>`;
function drawResults() {
  const box = $('#results'); if (!box) return;
  const q = S.q.trim();
  const alt = $('#whenEmpty');
  if (alt) alt.hidden = !!q;
  if (!q) { box.innerHTML = ''; return; }
  const hits = searchHits(q);
  box.innerHTML = `<p class="muted small">${hits.length} result${hits.length === 1 ? '' : 's'}</p>` +
    (hits.length ? `<div class="notes">${hits.slice(0, 60).map((n) => noteRow(n)).join('')}</div>` : `<div class="empty">Nothing matches “${esc(q)}”. Try a shorter word.</div>`);
}

/* ------------------------------------------------------------------ */
/* Dates: countdowns                                                   */
/* ------------------------------------------------------------------ */
const KINDS = { assignment: 'Assignment', exam: 'Exam', quiz: 'Quiz', presentation: 'Presentation', other: 'Other' };
function until(t) {
  const d = new Date(t), now = new Date(), ms = d - now;
  const time = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const dayDiff = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);
  if (ms < 0) return { text: dayDiff === 0 ? 'Earlier today' : `${-dayDiff} day${dayDiff === -1 ? '' : 's'} ago`, cls: 'past' };
  if (ms < 3600000) return { text: `In ${Math.max(1, Math.round(ms / 60000))} min`, cls: 'now' };
  if (dayDiff === 0) return { text: `Today ${time}`, cls: 'now' };
  if (dayDiff === 1) return { text: `Tomorrow ${time}`, cls: 'soon' };
  if (dayDiff <= 3) return { text: `In ${dayDiff} days`, cls: 'soon' };
  if (dayDiff <= 14) return { text: `In ${dayDiff} days`, cls: '' };
  return { text: d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), cls: '' };
}
const upcoming = (classId) => S.events.filter((e) => new Date(e.due_at) > Date.now() - 3600000 && (!classId || e.class_id === classId)).sort((a, b) => new Date(a.due_at) - new Date(b.due_at));
function eventRow(e, showClass = true) {
  const c = cls(e.class_id), u = until(e.due_at), d = new Date(e.due_at);
  return `<div class="ev ${u.cls}" style="--c:${colorOf(c)}">
    <div class="ev-date"><b>${d.getDate()}</b><span>${d.toLocaleDateString(undefined, { month: 'short' })}</span></div>
    <div class="ev-main"><div class="ev-t">${esc(e.title)}</div>
      <div class="ev-m"><span class="ev-k">${esc(KINDS[e.kind] || 'Other')}</span>${showClass && c ? `<a href="#/class/${esc(c.id)}/dates">${esc(c.code || c.name)}</a>` : ''}<span>${d.toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })}</span></div>
      ${e.details ? `<div class="ev-d">${linkify(e.details)}</div>` : ''}</div>
    <div class="ev-r"><span class="ev-cd">${esc(u.text)}</span>${e.created_by === S.me.id || isAdmin() ? `<button class="btn sm ghost danger" data-act="delevent" data-id="${esc(e.id)}" aria-label="Remove ${esc(e.title)}">Remove</button>` : ''}</div></div>`;
}

/* ------------------------------------------------------------------ */
/* "New" badges: remembered per device                                 */
/* ------------------------------------------------------------------ */
const seen = {
  base() { try { let b = +localStorage.getItem('cb:seen:start'); if (!b) { b = Date.now(); localStorage.setItem('cb:seen:start', b); } return b; } catch { return Date.now(); } },
  get(k) { try { return Math.max(+localStorage.getItem('cb:seen:' + k) || 0, this.base()); } catch { return Date.now(); } },
  set(k) { try { localStorage.setItem('cb:seen:' + k, Date.now()); } catch { /* storage off */ } },
};
const newInClass = (id) => published().filter((n) => n.class_id === id && n.author_id !== S.me.id && new Date(n.published_at || n.created_at) > seen.get('class:' + id)).length;
const unreadRooms = () => Object.entries(S.lastMsg).filter(([room, t]) => t > seen.get('chat:' + room)).map(([room]) => room);
function updateBadges() {
  const unread = unreadRooms();
  $$('[data-nav="chat"]').forEach((a) => a.classList.toggle('has-new', unread.length > 0));
  $$('.rooms button[data-id]').forEach((b) => b.classList.toggle('has-new', unread.includes(b.dataset.id) && b.dataset.id !== chat.room));
  const hubChat = $('.hub-tabs a[href$="/chat"]');
  if (hubChat) hubChat.classList.toggle('has-new', unread.includes(S.lastClass) && chat.room !== S.lastClass);
}
let badgeSub = null;
async function startBadges() {
  const { data } = await sb.from('messages').select('room,created_at,author_id').neq('author_id', S.me.id).order('created_at', { ascending: false }).limit(300);
  (data || []).forEach((m) => { const t = +new Date(m.created_at); if (!S.lastMsg[m.room] || t > S.lastMsg[m.room]) S.lastMsg[m.room] = t; });
  updateBadges();
  if (badgeSub) return;
  badgeSub = sb.channel('badges').on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, ({ new: m }) => {
    if (m.author_id === S.me.id) return;
    S.lastMsg[m.room] = +new Date(m.created_at);
    if (chat.room === m.room && document.visibilityState === 'visible') seen.set('chat:' + m.room);
    updateBadges();
  }).subscribe();
}

/* ------------------------------------------------------------------ */
/* Home                                                                */
/* ------------------------------------------------------------------ */
function classCard(c) {
  const n = published().filter((x) => x.class_id === c.id).length, img = coverStyle(c), fresh = newInClass(c.id);
  const next = upcoming(c.id)[0], nu = next && until(next.due_at);
  return `<a class="class-card has-img" style="--c:${colorOf(c)}" href="#/class/${esc(c.id)}">
    <span class="cover${img ? '' : ' plain'}" style="${img}"><span class="chip-c">${esc((c.code || c.name).slice(0, 6))}</span>${fresh ? `<span class="new-pill">${fresh} new</span>` : ''}</span>
    <span class="info"><span class="name">${esc(c.name)}</span><span class="sub">${n} note${n === 1 ? '' : 's'}</span>
      ${next ? `<span class="next ${nu.cls}">${esc(KINDS[next.kind] || 'Due')}: ${esc(nu.text)}</span>` : ''}</span></a>`;
}
function viewHome() {
  const drafts = myDrafts().sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at));
  app.innerHTML = `<div class="page-head"><h1>Hey ${esc(firstName(S.me.display_name) || 'there')}</h1><p>${esc(CFG.TAGLINE)}</p></div>
    ${searchBox('Search all notes, tags and classes')}
    <div id="results"></div>
    <div id="whenEmpty">
      ${comingUpBlock()}
      ${drafts.length ? catRow('Keep writing', drafts) : ''}
      ${savedNotes().length ? catRow('Saved', savedNotes(), '<a class="more" href="#/me">See all</a>') : ''}
      <section class="nrow"><div class="nrow-h"><h2>Your classes</h2><span class="muted small">Tap a class to see its notes</span></div>
      ${S.classes.length ? `<div class="classes">${S.classes.map(classCard).join('')}</div>`
        : `<div class="empty">${isAdmin() ? 'No classes yet. Add them in <a href="#/admin">Admin</a>.' : 'The admin hasn’t added classes yet.'}</div>`}</section>
    </div>`;
  drawResults(); hydrateThumbs();
}

const savedNotes = () => S.saved.map((id) => S.notes.find((n) => n.id === id)).filter(Boolean);
function comingUpBlock(classId) {
  const list = upcoming(classId).slice(0, classId ? 3 : 5);
  if (!list.length) return classId ? '' : `<section class="nrow"><div class="nrow-h"><h2>Coming up</h2></div><p class="muted small" style="margin:0">No dates yet. Open a class and use its <strong>Dates</strong> tab to add assignment and exam dates.</p></section>`;
  return `<section class="nrow"><div class="nrow-h"><h2>Coming up</h2>${classId ? `<a class="more" href="#/class/${esc(classId)}/dates">All dates</a>` : ''}</div><div class="evs">${list.map((e) => eventRow(e, !classId)).join('')}</div></section>`;
}

/* ---- catalog rows (Netflix-style) ---- */
const hasVideo = (n) => youtubeIds(n.body).length > 0 || youtubeLists(n.body).length > 0 || n.attachments.some((a) => kind(a.mime) === 'video');
const byNew = (a, b) => new Date(b.published_at || b.created_at) - new Date(a.published_at || a.created_at);
function thumbOf(n) {
  const yt = youtubeIds(n.body)[0];
  if (yt) return { src: `https://i.ytimg.com/vi/${yt}/mqdefault.jpg`, video: true };
  if (youtubeLists(n.body).length) return { playlist: true };
  const img = n.attachments.find((a) => kind(a.mime) === 'image');
  const video = n.attachments.some((a) => kind(a.mime) === 'video');
  if (img) { const c = S.thumbs?.[img.path]; return { src: c && Date.now() - c.at < 50 * 60000 ? c.url : '', path: img.path, video }; }
  return { video };
}
function noteCard(n) {
  const c = cls(n.class_id), t = thumbOf(n);
  return `<a class="ncard" href="#/note/${esc(n.id)}" style="--c:${colorOf(c)}">
    <span class="thumb${t.playlist ? ' ytlist' : ''}">${t.playlist ? `<span class="ytl"><span class="ytl-ico">▶</span><span class="ytl-k">YouTube playlist</span><span class="ytl-t">${esc(n.title)}</span></span>` : t.src ? `<img src="${esc(t.src)}" alt="" loading="lazy">` : t.path ? `<img data-thumb="${esc(t.path)}" alt="" loading="lazy">` : `<span class="tt">${esc(n.title)}</span>`}
      ${t.video && !t.playlist ? '<span class="play" aria-label="Has video">▶</span>' : ''}${n.status === 'draft' ? '<span class="pinb draft">Draft</span>' : n.pinned ? '<span class="pinb">Pinned</span>' : ''}
      <span class="code">${esc(c?.code || '')}</span></span>
    <span class="nc-t">${esc(n.title)}</span>
    <span class="nc-m">${esc(authorName(n))} · ${when(n.status === 'draft' ? n.updated_at : n.published_at || n.created_at)}</span></a>`;
}
function catRow(title, notes, more = '') {
  return `<section class="nrow"><div class="nrow-h"><h2>${esc(title)}</h2>${more}</div>
    <div class="nrow-wrap"><button class="nav prev" data-act="scrollrow" data-dir="-1" aria-label="Scroll left">‹</button>
    <div class="nrow-s">${notes.map(noteCard).join('')}</div>
    <button class="nav next" data-act="scrollrow" data-dir="1" aria-label="Scroll right">›</button></div></section>`;
}
// Load private image thumbnails in one batch
async function hydrateThumbs() {
  const imgs = $$('img[data-thumb]:not([src])');
  if (!imgs.length) return;
  const paths = [...new Set(imgs.map((i) => i.dataset.thumb))].slice(0, 100);
  const urls = await signedUrls(paths);
  S.thumbs = S.thumbs || {};
  for (const [p, u] of Object.entries(urls)) S.thumbs[p] = { url: u, at: Date.now() };
  imgs.forEach((i) => { const u = urls[i.dataset.thumb]; if (u) i.src = u; });
}

function viewSearch() {
  const tagCount = {};
  published().forEach((n) => n.tags.forEach((t) => (tagCount[t] = (tagCount[t] || 0) + 1)));
  const top = Object.entries(tagCount).sort((a, b) => b[1] - a[1]).slice(0, 24);
  app.innerHTML = `<div class="page-head"><h1>Search</h1></div>${searchBox('Search notes, tags, classes, people')}
    <div id="results"></div>
    <div id="whenEmpty">${top.length ? `<h3>Popular tags</h3><div class="tags">${top.map(([t]) => `<button class="tag" data-act="searchtag" data-tag="${esc(t)}">#${esc(t)}</button>`).join('')}</div>` : '<p class="muted">Type above to search every published note.</p>'}</div>`;
  drawResults();
  const q = $('#q'); q.focus();
}

/* ------------------------------------------------------------------ */
/* Class page                                                          */
/* ------------------------------------------------------------------ */
const HUB_TABS = [['home', 'Home'], ['notes', 'Notes'], ['dates', 'Dates'], ['guide', 'Need to know'], ['chat', 'Chat']];
function viewClass(c, tab = 'home') {
  if (S.lastClass !== c.id) { S.lastClass = c.id; S.sec = 'all'; S.tag = null; }
  if (!HUB_TABS.some(([k]) => k === tab)) tab = 'home';
  const img = imgUrl(c.image_url), big = tab === 'home';
  const shell = (inner) => `<div class="hub" style="--c:${colorOf(c)}">
    <header class="hub-hero${big ? '' : ' compact'}${img ? '' : ' plain'}" style="${img ? `--img:url(&quot;${esc(img)}&quot;)` : ''}">
      <div class="hh-in"><a class="back" href="#/">‹ All classes</a>
        ${c.code ? `<div class="code">${esc(c.code)}</div>` : ''}<h1>${esc(c.name)}</h1>
        ${big && c.description ? `<p>${esc(c.description)}</p>` : ''}
        ${big ? `<div class="row"><a class="btn hero-btn" href="#/new/${esc(c.id)}">+ Add a note</a><a class="btn hero-ghost" href="#/class/${esc(c.id)}/chat">Class chat</a></div>` : ''}</div>
      ${/pexels\.com/.test(c.image_url || '') ? '<span class="credit">Photo: Pexels</span>' : ''}</header>
    <nav class="hub-tabs" aria-label="${esc(c.name)} sections">${HUB_TABS.map(([k, l]) => `<a class="${tab === k ? 'on' : ''}" href="#/class/${esc(c.id)}${k === 'home' ? '' : '/' + k}" ${tab === k ? 'aria-current="page"' : ''}>${l}</a>`).join('')}</nav>
    <div class="hub-body">${inner}</div></div>`;
  if (tab === 'chat') { app.innerHTML = shell('<div id="hubChat"></div>'); return viewChat(c.id, $('#hubChat')); }
  if (tab === 'guide') {
    app.innerHTML = shell(c.need_to_know?.trim() ? `<article class="guide prose">${md(c.need_to_know)}</article>` : `<div class="empty">No guide yet.${isAdmin() ? ' Add one in <a href="#/admin">Admin → Classes</a>.' : ''}</div>`);
    return;
  }
  if (tab === 'dates') { app.innerHTML = shell(classDates(c)); wireDateForm(c); updateBadges(); return; }
  if (tab === 'notes') { app.innerHTML = shell(classNotes(c)); seen.set('class:' + c.id); updateBadges(); return; }
  app.innerHTML = shell(classHome(c)); hydrateThumbs(); seen.set('class:' + c.id); updateBadges();
}
function classDates(c) {
  const up = upcoming(c.id), past = S.events.filter((e) => e.class_id === c.id && new Date(e.due_at) <= Date.now() - 3600000).sort((a, b) => new Date(b.due_at) - new Date(a.due_at)).slice(0, 15);
  const today = new Date(); const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return `<details class="panel add-date"><summary>+ Add a date<span class="chev">›</span></summary><div class="body"><form id="evForm" autocomplete="off">
      <label for="evT">What is it?</label><input id="evT" maxlength="120" required placeholder="e.g. Lab 3 due, Final exam">
      <div class="two"><div><label for="evK">Type</label><select id="evK">${Object.entries(KINDS).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></div>
        <div class="two" style="gap:0 8px"><div><label for="evD">Date</label><input id="evD" type="date" required min="${iso(new Date(today - 30 * 86400000))}" value="${iso(new Date(+today + 7 * 86400000))}"></div><div><label for="evH">Time</label><input id="evH" type="time" value="23:59"></div></div></div>
      <label for="evX">Details (optional)</label><input id="evX" maxlength="500" placeholder="Room, what to bring, link to the brief…">
      <button class="btn primary" style="margin-top:12px">Add date</button></form></div></details>
    <h2 style="margin:18px 0 10px">Coming up</h2>
    ${up.length ? `<div class="evs">${up.map((e) => eventRow(e, false)).join('')}</div>` : '<div class="empty">No upcoming dates. Add the next assignment or exam above so everyone gets the countdown.</div>'}
    ${past.length ? `<details class="past-evs"><summary>Past dates (${past.length})</summary><div class="evs">${past.map((e) => eventRow(e, false)).join('')}</div></details>` : ''}`;
}
function wireDateForm(c) {
  const f = $('#evForm'); if (!f) return;
  f.onsubmit = async (e) => {
    e.preventDefault();
    const title = $('#evT').value.trim(), day = $('#evD').value, time = $('#evH').value || '23:59';
    if (!title || !day) return toast('Add a name and a date.');
    const due = new Date(`${day}T${time}`);
    if (isNaN(due)) return toast('That date doesn\'t look right.');
    const btn = f.querySelector('button'); btn.disabled = true;
    const { error } = await sb.from('events').insert({ class_id: c.id, title, kind: $('#evK').value, due_at: due.toISOString(), details: $('#evX').value.trim(), created_by: S.me.id });
    btn.disabled = false;
    if (error) return toast(friendlyError(error));
    toast('Date added. Everyone in the class can see the countdown.');
    await loadAll(); render();
  };
}
function classHome(c) {
  const all = published().filter((n) => n.class_id === c.id).sort(byNew);
  const secs = S.sections.filter((s) => s.class_id === c.id);
  const seeAll = (sec) => `<a class="more" href="#/class/${esc(c.id)}/notes" data-act="seeall" data-sec="${esc(sec)}">See all</a>`;
  let out = '';
  out += comingUpBlock(c.id);
  if (c.need_to_know?.trim()) {
    const line = c.need_to_know.split('\n').map((l) => l.trim()).find((l) => l && !/^(#|[-*•]|\d+[.)]|\*[^*])/.test(l)) || '';
    const first = plain(line).slice(0, 180);
    out += `<a class="start-card" href="#/class/${esc(c.id)}/guide"><span class="sc-k">Start here</span><strong>Need to know about ${esc(c.code || c.name)}</strong><span class="muted">${esc(first)}…</span><span class="sc-go">Read the guide ›</span></a>`;
  }
  if (!all.length) return out + `<div class="empty" style="margin-top:16px">No notes in this class yet. <a href="#/new/${esc(c.id)}">Be the first to share one.</a></div>`;
  const pinned = all.filter((n) => n.pinned);
  if (pinned.length) out += catRow('Pinned', pinned);
  const week = all.filter((n) => Date.now() - new Date(n.published_at || n.created_at) < 7 * 86400000);
  out += catRow(week.length ? 'New this week' : 'Latest', (week.length ? week : all).slice(0, 20), seeAll('all'));
  const vids = all.filter(hasVideo);
  if (vids.length) out += catRow('Video guides', vids);
  for (const sc of secs) { const ns = all.filter((n) => n.section_id === sc.id); if (ns.length) out += catRow(sc.name, ns, seeAll(sc.id)); }
  const gen = all.filter((n) => !n.section_id); if (gen.length && secs.length) out += catRow('General', gen);
  const tagCount = {}; all.forEach((n) => n.tags.forEach((t) => (tagCount[t] = (tagCount[t] || 0) + 1)));
  const tags = Object.entries(tagCount).sort((a, b) => b[1] - a[1]).slice(0, 16);
  if (tags.length) out += `<section class="nrow"><div class="nrow-h"><h2>Popular tags</h2></div><div class="tags">${tags.map(([t, k]) => `<button class="tag" data-act="hubtag" data-tag="${esc(t)}" data-cls="${esc(c.id)}">#${esc(t)} <span class="muted">${k}</span></button>`).join('')}</div></section>`;
  const by = {}; all.forEach((n) => { if (n.author_id) by[n.author_id] = by[n.author_id] || { n: 0, a: n.author }; if (n.author_id) by[n.author_id].n++; });
  const top = Object.values(by).sort((a, b) => b.n - a.n).slice(0, 8);
  if (top.length) out += `<section class="nrow"><div class="nrow-h"><h2>Top sharers</h2></div><div class="sharers">${top.map((x) => `<span class="sharer"><img src="${esc(avatar(x.a))}" alt=""><span>${esc(firstName(x.a?.display_name) || 'Classmate')}</span><b>${x.n}</b></span>`).join('')}</div></section>`;
  return out;
}
function classNotes(c) {
  const secs = S.sections.filter((s) => s.class_id === c.id);
  const all = published().filter((n) => n.class_id === c.id);
  let list = S.sec === 'all' ? all : all.filter((n) => n.section_id === S.sec);
  const tags = [...new Set(list.flatMap((n) => n.tags))].sort();
  if (S.tag) list = list.filter((n) => n.tags.includes(S.tag));
  list = [...list].sort((a, b) => (b.pinned - a.pinned) || byNew(a, b));
  return `<div class="tabs" role="tablist">
      <button class="${S.sec === 'all' ? 'on' : ''}" data-act="sec" data-id="all">All · ${all.length}</button>
      ${secs.map((s) => `<button class="${S.sec === s.id ? 'on' : ''}" data-act="sec" data-id="${esc(s.id)}">${esc(s.name)} · ${all.filter((n) => n.section_id === s.id).length}</button>`).join('')}
    </div>
    ${tags.length ? `<div class="tags">${tags.map((t) => `<button class="tag ${S.tag === t ? 'on' : ''}" data-act="tag" data-tag="${esc(t)}">#${esc(t)}</button>`).join('')}</div>` : '<div style="height:12px"></div>'}
    ${list.length ? `<div class="notes">${list.map((n) => noteRow(n, false)).join('')}</div>`
      : `<div class="empty">Nothing here yet. <a href="#/new/${esc(c.id)}">Share the first note.</a></div>`}`;
}

/* ------------------------------------------------------------------ */
/* Note page                                                           */
/* ------------------------------------------------------------------ */
function viewNote(n) {
  const c = cls(n.class_id), s = sec(n.section_id), yt = youtubeIds(n.body), ytl = youtubeLists(n.body);
  app.innerHTML = `<a class="back" href="${c ? '#/class/' + esc(c.id) : '#/'}">‹ ${esc(c?.name || 'Classes')}</a>
    <article style="--c:${colorOf(c)}">
      <div class="muted small"><span class="dot"></span>${esc(c?.code || '')}${s ? ' · ' + esc(s.name) : ''}</div>
      <h1 style="margin-top:6px">${esc(n.title)}</h1>
      <div class="note-meta"><img src="${esc(avatar(n.author))}" alt=""><span><strong style="color:var(--ink)">${esc(authorName(n))}</strong> · ${when(n.published_at || n.created_at)}${n.status === 'draft' ? ' · <span class="badge draft">Draft — only you can see this</span>' : ''}${n.pinned ? ' · <span class="badge">Pinned</span>' : ''}</span></div>
      ${n.tags.length ? `<div class="tags">${n.tags.map((t) => `<button class="tag" data-act="gotag" data-tag="${esc(t)}" data-cls="${esc(n.class_id)}">#${esc(t)}</button>`).join('')}</div>` : ''}
      ${(isHtml(n) ? plainOf(n) : n.body.trim()) ? bodyHtml(n) : '<p class="muted">No written notes. See the attachments below.</p>'}
      ${yt.length || ytl.length ? `<div class="media-h">Video guides</div>${ytl.map((id) => `<div class="video"><iframe src="https://www.youtube-nocookie.com/embed/videoseries?list=${esc(id)}" title="YouTube playlist" loading="lazy" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowfullscreen></iframe><div class="cap">Playlist: use the list button in the player to pick a video</div></div>`).join('')}${yt.map((id) => `<div class="video"><iframe src="https://www.youtube-nocookie.com/embed/${esc(id)}" title="YouTube video" loading="lazy" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowfullscreen></iframe></div>`).join('')}` : ''}
      <div id="media">${n.attachments.length ? '<p class="muted small">Loading attachments…</p>' : ''}</div>
      ${n.status === 'published' || canEdit(n) || isAdmin() ? `<div class="actions">
        ${n.status === 'published' ? `<button class="btn ${S.saved.includes(n.id) ? 'saved' : ''}" data-act="save-note" data-id="${esc(n.id)}" aria-pressed="${S.saved.includes(n.id)}">${S.saved.includes(n.id) ? '★ Saved' : '☆ Save'}</button>` : ''}
        ${canEdit(n) ? `<a class="btn" href="#/edit/${esc(n.id)}">Edit</a>` : ''}
        ${isAdmin() && n.status === 'published' ? `<button class="btn" data-act="pin" data-id="${esc(n.id)}">${n.pinned ? 'Unpin' : 'Pin to top'}</button>` : ''}
        ${canEdit(n) ? `<button class="btn danger" data-act="delnote" data-id="${esc(n.id)}">Delete</button>` : ''}</div>` : ''}
    </article>`;
  if (n.attachments.length) loadMedia(n.id);
}
async function loadMedia(noteId) {
  const { data: atts, error } = await sb.from('attachments').select('*').eq('note_id', noteId).order('created_at');
  const box = $('#media');
  if (!box || parts()[1] !== noteId) return;
  if (error) { box.innerHTML = `<p class="muted small">Couldn't load attachments.</p>`; return; }
  const urls = await signedUrls(atts.map((a) => a.path));
  const imgs = atts.filter((a) => kind(a.mime) === 'image'), vids = atts.filter((a) => kind(a.mime) === 'video'), files = atts.filter((a) => kind(a.mime) === 'file');
  const u = (a) => esc(urls[a.path] || '');
  box.innerHTML =
    (imgs.length ? `<div class="media-h">Images</div><div class="gallery">${imgs.map((a) => `<button data-act="zoom" data-src="${u(a)}" aria-label="Open ${esc(a.name)}"><img src="${u(a)}" alt="${esc(a.name)}" loading="lazy"></button>`).join('')}</div>` : '') +
    (vids.length ? `<div class="media-h">Uploaded videos</div>${vids.map((a) => `<div class="video"><video controls playsinline preload="metadata" src="${u(a)}"></video><div class="cap">${esc(a.name)}</div></div>`).join('')}` : '') +
    (files.length ? `<div class="media-h">Files</div><div class="files">${files.map((a) => `<a class="file" href="${u(a)}" target="_blank" rel="noopener"><span class="ext">${esc(ext(a.name))}</span><span>${esc(a.name)}</span><span class="sz">${size(a.size)}</span></a>`).join('')}</div>` : '');
}

/* ------------------------------------------------------------------ */
/* Editor: new note, edit, drafts (cloud) + autosave on this device    */
/* ------------------------------------------------------------------ */
let F = null; // editor state
const localKey = () => `cb:draft:${S.me.id}:${F?.id || 'new'}`;
function readLocal(key) { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; } }
function writeLocal(key, v) { try { v ? localStorage.setItem(key, JSON.stringify(v)) : localStorage.removeItem(key); } catch { /* storage off */ } }

const ICON_UNDO = '<svg viewBox="0 0 18 18"><path class="ql-stroke" d="M6 4 3 7l3 3"/><path class="ql-stroke" d="M3 7h7a4 4 0 0 1 0 8H8"/></svg>';
const ICON_REDO = '<svg viewBox="0 0 18 18"><path class="ql-stroke" d="m12 4 3 3-3 3"/><path class="ql-stroke" d="M15 7H8a4 4 0 0 0 0 8h2"/></svg>';
const TOOLBAR = `<div id="qtool">
  <span class="ql-formats"><button type="button" class="ql-undo" title="Undo (Ctrl+Z)">${ICON_UNDO}</button><button type="button" class="ql-redo" title="Redo (Ctrl+Y)">${ICON_REDO}</button></span>
  <span class="ql-formats"><select class="ql-header" title="Text style"><option selected></option><option value="1"></option><option value="2"></option><option value="3"></option></select>
    <select class="ql-font" title="Font"><option selected></option><option value="serif"></option><option value="monospace"></option></select>
    <select class="ql-size" title="Text size"><option value="small"></option><option selected></option><option value="large"></option><option value="huge"></option></select></span>
  <span class="ql-formats"><button type="button" class="ql-bold" title="Bold (Ctrl+B)"></button><button type="button" class="ql-italic" title="Italic (Ctrl+I)"></button><button type="button" class="ql-underline" title="Underline (Ctrl+U)"></button><button type="button" class="ql-strike" title="Strikethrough"></button></span>
  <span class="ql-formats"><select class="ql-color" title="Text colour"></select><select class="ql-background" title="Highlight"></select></span>
  <span class="ql-formats"><button type="button" class="ql-link" title="Link (Ctrl+K)"></button><button type="button" class="ql-blockquote" title="Quote"></button><button type="button" class="ql-code-block" title="Code block"></button></span>
  <span class="ql-formats"><select class="ql-align" title="Align"></select></span>
  <span class="ql-formats"><button type="button" class="ql-list" value="bullet" title="Bullet list"></button><button type="button" class="ql-list" value="ordered" title="Numbered list"></button><button type="button" class="ql-list" value="check" title="Checklist"></button><button type="button" class="ql-indent" value="-1" title="Decrease indent"></button><button type="button" class="ql-indent" value="+1" title="Increase indent"></button></span>
  <span class="ql-formats"><button type="button" class="ql-script" value="sub" title="Subscript"></button><button type="button" class="ql-script" value="super" title="Superscript"></button><button type="button" class="ql-clean" title="Clear formatting"></button></span>
</div>`;
let Q = null; // the Quill editor

function viewEditor(n, presetClass) {
  if (!S.classes.length) { app.innerHTML = `<div class="empty" style="margin-top:30px">There are no classes to post in yet.</div>`; return; }
  if (F && F.id === (n?.id || null) && $('#nf')) return; // already open
  F = { id: n?.id || null, status: n?.status || 'new', existing: [], removed: [], files: [], dirty: false, saving: false, used: null };
  let v = {
    class_id: n?.class_id || (cls(presetClass) ? presetClass : S.classes[0].id),
    section_id: n?.section_id || '', title: n?.title || '', tags: (n?.tags || []).join(', '),
  };
  const local = readLocal(localKey());
  let restored = false;
  if (local && (!n || new Date(local.savedAt) > new Date(n.updated_at))) { v = { ...v, ...local.v }; restored = true; }

  const isPub = F.status === 'published';
  app.innerHTML = `<a class="back" href="${n ? '#/note/' + esc(n.id) : '#/'}">‹ ${n ? 'Back to note' : 'Cancel'}</a>
    <div class="editor" style="max-width:900px"><h1>${n ? (isPub ? 'Edit note' : 'Edit draft') : 'New note'}</h1>
    ${restored ? `<p class="hint" style="font-size:14px">Brought back your unsaved changes from this device. <button class="btn sm ghost" data-act="discardlocal">Discard them</button></p>` : ''}
    <form id="nf" autocomplete="off">
      <div class="two">
        <div><label for="fc">Class</label><select id="fc">${S.classes.map((c) => `<option value="${esc(c.id)}" ${c.id === v.class_id ? 'selected' : ''}>${esc(c.code ? c.code + ' — ' : '')}${esc(c.name)}</option>`).join('')}</select></div>
        <div><label for="fs">Section</label><select id="fs"></select></div>
      </div>
      <label for="ft">Title</label><input id="ft" maxlength="140" placeholder="e.g. Chapter 4 — Normalisation (1NF to 3NF)" value="${esc(v.title)}">
      <label>Notes</label>
      <div class="doc-wrap">${TOOLBAR}<div class="doc-page"><div id="qed"></div></div>
        <div class="doc-status"><span id="wc">0 words</span><span>Paste a YouTube link and it plays in the note</span></div></div>
      <label for="ftag">Tags</label><input id="ftag" placeholder="exam, chapter 4, past paper" value="${esc(v.tags)}">
      <p class="hint">Separate with commas. Classmates tap tags to jump to notes.</p>
      <label>Images, videos and files</label>
      <label class="dropzone" id="drop"><input id="ff" type="file" multiple accept="image/*,video/*,application/pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.csv,.zip,.cpp,.sql,.java,.py">
        <strong>Tap to add files</strong> or drop them here<br><span class="small">Photos are shrunk automatically. 50 MB max per file. For long videos, paste a YouTube link instead.</span></label>
      <div class="storage-line" id="storeLine"></div>
      <div id="atts"></div>
      <div class="save-bar"><span class="status" id="fstat">${restored ? 'Unsaved changes' : ''}</span>
        ${!isPub ? `<button type="button" class="btn" data-act="save" data-s="draft">Save draft</button>` : ''}
        <button type="button" class="btn primary" data-act="save" data-s="published">${isPub ? 'Save changes' : 'Publish'}</button>
      </div>
    </form></div>`;

  // --- the Docs-style editor ---
  if (!window.Quill) {
    $('#qed').innerHTML = '<p class="muted" style="padding:20px">The editor couldn\'t load. Check your internet and refresh.</p>';
  } else {
    Q = new window.Quill('#qed', {
      theme: 'snow',
      placeholder: 'Start typing your notes…',
      formats: ['header', 'font', 'size', 'bold', 'italic', 'underline', 'strike', 'color', 'background', 'link', 'blockquote', 'code-block', 'align', 'list', 'indent', 'script'],
      modules: {
        toolbar: { container: '#qtool', handlers: { undo() { this.quill.history.undo(); }, redo() { this.quill.history.redo(); } } },
        history: { delay: 800, maxStack: 300, userOnly: true },
        keyboard: { bindings: { redo: { key: 'y', shortKey: true, handler() { Q.history.redo(); return false; } } } },
      },
    });
    if (restored && local.v.delta) Q.setContents(local.v.delta, 'silent');
    else if (restored && local.v.body) Q.clipboard.dangerouslyPasteHTML(cleanHtml(local.v.body), 'silent');
    else if (n) loadBody(n);
    Q.history.clear();
    Q.on('text-change', () => { dirty(); wordCount(); });
    // Pasted or dropped pictures become attachments (not giant text inside the note)
    Q.root.addEventListener('paste', (e) => { const fl = [...(e.clipboardData?.files || [])]; if (fl.length) { e.preventDefault(); e.stopPropagation(); addFiles(fl); } }, true);
    Q.root.addEventListener('drop', (e) => { const fl = [...(e.dataTransfer?.files || [])]; if (fl.length) { e.preventDefault(); e.stopPropagation(); addFiles(fl); } }, true);
    wordCount();
  }

  const fc = $('#fc'), fs = $('#fs');
  const fillSections = (keep) => {
    const ss = S.sections.filter((s) => s.class_id === fc.value);
    fs.innerHTML = '<option value="">General</option>' + ss.map((s) => `<option value="${esc(s.id)}" ${keep === s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('');
  };
  fillSections(v.section_id);
  fc.onchange = () => { fillSections(''); dirty(); };
  ['#ft', '#ftag', '#fs'].forEach((sel) => $(sel).addEventListener('input', dirty));
  $('#ff').onchange = (e) => { addFiles(e.target.files); e.target.value = ''; };
  const drop = $('#drop');
  ['dragenter', 'dragover'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', (e) => addFiles(e.dataTransfer.files));

  if (n) loadExisting(n.id); else drawAtts();
  if (restored) F.dirty = true;
  refreshStorage(true);
}
async function loadBody(n) {
  if (!isHtml(n)) { Q.clipboard.dangerouslyPasteHTML(md(n.body), 'silent'); Q.history.clear(); wordCount(); return; }
  const { data } = await sb.from('notes').select('body_delta').eq('id', n.id).maybeSingle();
  if (!Q || F?.id !== n.id) return;
  if (data?.body_delta?.ops) Q.setContents(data.body_delta, 'silent');
  else Q.clipboard.dangerouslyPasteHTML(cleanHtml(n.body), 'silent');
  Q.history.clear(); wordCount();
}
function wordCount() {
  const el = $('#wc'); if (!el || !Q) return;
  const w = Q.getText().trim().split(/\s+/).filter(Boolean).length;
  el.textContent = `${w} word${w === 1 ? '' : 's'}`;
}
async function refreshStorage(warn) {
  const used = await storageUsed();
  if (!F) return;
  F.used = used;
  const pct = Math.min(100, (used / FREE_STORAGE) * 100);
  const line = $('#storeLine');
  if (line) line.innerHTML = `<span>Binder storage: ${mb(used)} of 1 GB</span><div class="meter"><i class="${pct > STORAGE_WARN * 100 ? 'warn' : ''}" style="width:${pct.toFixed(1)}%"></i></div>`;
  if (warn && used >= FREE_STORAGE * STORAGE_WARN && !S.warnedStorage) {
    S.warnedStorage = true;
    showModal({
      title: used >= FREE_STORAGE * 0.98 ? 'Storage is full' : 'Storage is almost full',
      bad: used >= FREE_STORAGE * 0.98,
      html: `<p>The binder has used <strong>${mb(used)} of its free 1 GB</strong> for files.</p>${LINK_TIP}<p>Admins can free up space by deleting old notes with big files.</p>`,
    });
  }
}
function formValues() {
  return {
    class_id: $('#fc').value, section_id: $('#fs').value, title: $('#ft').value, tags: $('#ftag').value,
    body: Q ? Q.root.innerHTML : '', delta: Q ? Q.getContents() : null, text: Q ? Q.getText().trim() : '',
  };
}
function dirty() {
  if (!F) return;
  F.dirty = true;
  $('#fstat').textContent = 'Unsaved changes';
  clearTimeout(dirty.t);
  dirty.t = setTimeout(() => { if (F && $('#nf')) { const v = formValues(); delete v.text; writeLocal(localKey(), { savedAt: new Date().toISOString(), v }); $('#fstat').textContent = 'Saved on this device'; } }, 700);
}
async function loadExisting(noteId) {
  const { data } = await sb.from('attachments').select('*').eq('note_id', noteId).order('created_at');
  if (!F || F.id !== noteId) return;
  F.existing = data || [];
  const imgs = F.existing.filter((a) => kind(a.mime) === 'image');
  const urls = await signedUrls(imgs.map((a) => a.path));
  F.existing.forEach((a) => (a.thumb = urls[a.path] || ''));
  drawAtts();
}
function addFiles(list) {
  const tooBig = [];
  for (const f of list) {
    if (f.size > MAX_FILE && !f.type.startsWith('image/')) { tooBig.push(f); continue; }
    F.files.push({ file: f, thumb: f.type.startsWith('image/') ? URL.createObjectURL(f) : '' });
  }
  if (tooBig.length) showModal({
    title: tooBig.length > 1 ? 'Some files are too big' : 'That file is too big',
    html: `<p>${tooBig.map((f) => `<strong>${esc(f.name)}</strong> (${size(f.size)})`).join(', ')} ${tooBig.length > 1 ? 'are' : 'is'} over the <strong>50 MB</strong> limit per file, so ${tooBig.length > 1 ? "they weren't" : "it wasn't"} added.</p>${LINK_TIP}`,
  });
  const adding = F.files.reduce((t, x) => t + x.file.size, 0);
  if (F.used != null && F.used + adding > FREE_STORAGE) showModal({
    title: 'Not enough storage left', bad: true,
    html: `<p>These files need about <strong>${mb(adding)}</strong>, but the binder only has <strong>${mb(Math.max(0, FREE_STORAGE - F.used))}</strong> of its free 1 GB left. Photos get shrunk, so some may still fit.</p>${LINK_TIP}`,
  });
  F.dirty = true; $('#fstat').textContent = 'Unsaved changes';
  drawAtts();
}
function drawAtts() {
  const box = $('#atts'); if (!box) return;
  const item = (name, sz, thumb, note, act, i) => `<div class="att">${thumb ? `<img src="${esc(thumb)}" alt="">` : `<span class="ph">${esc(ext(name))}</span>`}
    <span class="nm">${esc(name)}<div class="st">${size(sz)}${note ? ' · ' + note : ''}</div></span>
    <button type="button" class="btn sm ghost danger" data-act="${act}" data-i="${i}">Remove</button></div>`;
  box.innerHTML = F.existing.map((a, i) => (F.removed.includes(a.id) ? '' : item(a.name, a.size, a.thumb, '', 'rmold', i))).join('') +
    F.files.map((x, i) => item(x.file.name, x.file.size, x.thumb, 'not uploaded yet', 'rmnew', i)).join('');
}
// Shrink big photos before upload so the 1 GB lasts much longer
async function shrinkImage(file) {
  if (!/^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type) || file.size < 700 * 1024) return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
    const cv = document.createElement('canvas');
    cv.width = Math.round(bmp.width * scale); cv.height = Math.round(bmp.height * scale);
    const ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.drawImage(bmp, 0, 0, cv.width, cv.height);
    const blob = await new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.82));
    if (blob && blob.size < file.size) return new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' });
  } catch { /* keep original */ }
  return file;
}
const safeName = (s) => String(s).normalize('NFKD').replace(/[^\w.\-]+/g, '-').replace(/-+/g, '-').slice(-80) || 'file';

async function saveNote(status) {
  if (!F || F.saving) return;
  const v = formValues();
  const title = v.title.trim() || (status === 'draft' ? 'Untitled draft' : '');
  if (!title) { toast('Give your note a title first.'); $('#ft').focus(); return; }
  if (status === 'published' && !v.text && !F.files.length && !F.existing.filter((a) => !F.removed.includes(a.id)).length) { toast('Add some notes or a file before publishing.'); return; }
  // Check there's room for the new files before anything is saved
  if (F.files.length) {
    const used = await storageUsed(); F.used = used;
    const adding = F.files.reduce((t, x) => t + (x.file.type.startsWith('image/') ? Math.min(x.file.size, 600 * 1024) : x.file.size), 0);
    if (used + adding > FREE_STORAGE) {
      const choice = await showModal({
        title: 'Storage is full', bad: true,
        html: `<p>The binder has used <strong>${mb(used)} of its free 1 GB</strong>, so these files won't fit.</p>${LINK_TIP}`,
        actions: [{ label: 'Go back', value: null }, { label: 'Save without the files', value: 'nofiles', primary: true }],
      });
      if (choice !== 'nofiles') return;
      F.files = []; drawAtts();
    }
  }
  F.saving = true;
  $$('[data-act="save"]').forEach((b) => (b.disabled = true));
  const stat = $('#fstat');
  const oldKey = localKey();
  try {
    const tags = [...new Set(v.tags.split(',').map((t) => t.trim().toLowerCase().replace(/^#/, '')).filter(Boolean))].slice(0, 12);
    const existing = F.id ? S.notes.find((x) => x.id === F.id) : null;
    const row = {
      class_id: v.class_id, section_id: v.section_id || null, title, body: v.text ? v.body : '', body_format: 'html', body_delta: v.text ? v.delta : null, tags, status,
      published_at: status === 'published' ? existing?.published_at || new Date().toISOString() : null,
    };
    stat.textContent = 'Saving…';
    if (!F.id) {
      const { data, error } = await sb.from('notes').insert({ ...row, author_id: S.me.id }).select('id').single();
      if (error) throw error;
      F.id = data.id;
    } else {
      const { error } = await sb.from('notes').update(row).eq('id', F.id);
      if (error) throw error;
    }
    // Remove attachments the person took off
    const gone = F.existing.filter((a) => F.removed.includes(a.id));
    if (gone.length) {
      await sb.storage.from(BUCKET).remove(gone.map((a) => a.path));
      await sb.from('attachments').delete().in('id', gone.map((a) => a.id));
      F.existing = F.existing.filter((a) => !F.removed.includes(a.id)); F.removed = [];
    }
    // Upload new files one by one
    for (let i = 0; i < F.files.length; i++) {
      const raw = F.files[i].file;
      stat.textContent = `Uploading ${i + 1} of ${F.files.length}…`;
      const file = await shrinkImage(raw);
      if (file.size > MAX_FILE) throw new Error(`${raw.name} is over 50 MB.`);
      const path = `${S.me.id}/${F.id}/${Date.now()}-${safeName(file.name)}`;
      const up = await sb.storage.from(BUCKET).upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: false });
      if (up.error) throw up.error;
      const { error } = await sb.from('attachments').insert({ note_id: F.id, path, name: file.name, mime: file.type || 'application/octet-stream', size: file.size });
      if (error) throw error;
      F.files.splice(i, 1); i--;
    }
    writeLocal(oldKey, null); writeLocal(`cb:draft:${S.me.id}:${F.id}`, null);
    const id = F.id;
    F.dirty = false; F = null;
    await loadAll();
    toast(status === 'draft' ? 'Draft saved. Only you can see it.' : 'Published. Thanks for sharing!');
    location.hash = status === 'draft' ? '#/drafts' : `#/note/${id}`;
  } catch (e) {
    if (/quota|exceeded|storage limit|insufficient/i.test(String(e?.message || ''))) {
      showModal({ title: 'Storage is full', bad: true, html: `<p>The upload was stopped because the binder's free 1 GB of storage is full. Your note text was saved.</p>${LINK_TIP}` });
    } else toast(friendlyError(e));
    if (stat) stat.textContent = 'Not saved yet';
    if (F) F.saving = false;
    $$('[data-act="save"]').forEach((b) => (b.disabled = false));
  }
}
/* ------------------------------------------------------------------ */
/* Drafts                                                              */
/* ------------------------------------------------------------------ */
function viewDrafts() {
  const drafts = myDrafts().sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at));
  const local = readLocal(`cb:draft:${S.me.id}:new`);
  app.innerHTML = `<div class="page-head"><h1>My drafts</h1><p>Only you can see drafts. Publish one when it's ready.</p></div>
    ${local && (local.v.title || local.v.body) ? `<div class="notes" style="margin-bottom:18px"><a class="note-row" href="#/new"><div class="t"><span class="badge draft">On this device</span> ${esc(local.v.title || 'Untitled note')}</div><div class="meta">Not saved to the binder yet · tap to keep writing</div></a></div>` : ''}
    ${drafts.length ? `<div class="notes">${drafts.map((n) => noteRow(n)).join('')}</div>` : (local ? '' : `<div class="empty">No drafts. Start a note and tap <strong>Save draft</strong> to finish it later.<br><br><a class="btn primary" href="#/new">New note</a></div>`)}`;
}

/* ------------------------------------------------------------------ */
/* My account                                                          */
/* ------------------------------------------------------------------ */
function viewMe() {
  const mine = published().filter((n) => n.author_id === S.me.id);
  const gpic = safeUrl(S.session.user.user_metadata?.avatar_url || S.session.user.user_metadata?.picture);
  app.innerHTML = `<div class="page-head me-head">
      <label class="pfp" title="Change profile photo"><img id="pfpImg" src="${esc(avatar(S.me))}" alt="Your profile photo"><span class="pfp-edit">Change</span>
        <input type="file" id="pfpIn" accept="image/jpeg,image/png,image/webp" hidden></label>
      <div><h1 style="font-size:24px">${esc(S.me.display_name || 'You')}</h1><div class="muted small">${esc(S.session.user.email || '')} · ${isAdmin() ? 'Admin' : 'Member'}</div>
        <div class="row" style="margin-top:8px;gap:6px"><button class="btn sm" data-act="pfp">Change photo</button>
        ${/\/avatars\//.test(S.me.avatar_url || '') ? `<button class="btn sm ghost" data-act="pfpreset">${gpic ? 'Use Google photo' : 'Remove photo'}</button>` : ''}</div></div></div>
    <form id="meForm"><label for="dn">Name classmates see</label><div class="row"><input id="dn" class="grow" style="flex:1 1 200px" maxlength="60" value="${esc(S.me.display_name || '')}"><button class="btn">Save</button></div></form>
    <div class="section-title"><h2>Theme</h2><span class="muted small">Saved on this device</span></div>
    <div class="themes" role="radiogroup" aria-label="Theme">${THEMES.map(([id, name, bg, sf, ac, mu]) => `<label class="theme-opt" style="--tb:${bg};--ts:${sf};--ta:${ac};--tm:${mu}">
      <input type="radio" name="theme" value="${id}" ${getTheme() === id ? 'checked' : ''}><span class="sw"><i></i><b><span></span><span></span></b></span><span class="nm">${name}</span></label>`).join('')}</div>
    ${isAdmin() ? `<a class="btn block" href="#/admin" style="margin-top:24px">Open admin panel</a>` : '<div id="adminReq" style="margin-top:24px"></div>'}
    <div class="section-title"><h2>Install the app</h2></div><div id="installBox"></div>
    <div class="section-title"><h2>Saved notes</h2><span class="muted small">${savedNotes().length}</span></div>
    ${savedNotes().length ? `<div class="notes">${savedNotes().map((n) => noteRow(n)).join('')}</div>` : '<p class="muted">Tap <strong>☆ Save</strong> on any note to keep it here.</p>'}
    <div class="section-title"><h2>My notes</h2><span class="muted small">${mine.length}</span></div>
    ${mine.length ? `<div class="notes">${mine.map((n) => noteRow(n)).join('')}</div>` : '<p class="muted">You haven’t published anything yet.</p>'}
    <button class="btn block" data-act="signout" style="margin-top:28px">Sign out</button>`;
  if (!isAdmin()) loadMyRequest();
  drawInstall();
  $('#pfpIn').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) changeAvatar(f); };
  $('.themes').addEventListener('change', (e) => { if (e.target.name === 'theme') { applyTheme(e.target.value); toast(`Theme: ${THEMES.find((t) => t[0] === e.target.value)[1]}`); } });
  $('#meForm').onsubmit = async (e) => {
    e.preventDefault();
    const name = $('#dn').value.trim(); if (!name) return;
    const { error } = await sb.from('profiles').update({ display_name: name }).eq('id', S.me.id);
    if (error) return toast(friendlyError(error));
    S.me.display_name = name; await loadAll(); toast('Name updated.'); render();
  };
}

// Crop to a square, shrink to 256 px and upload as the profile photo
async function squareJpeg(file, px = 256) {
  const bmp = await createImageBitmap(file);
  const side = Math.min(bmp.width, bmp.height);
  const cv = document.createElement('canvas'); cv.width = cv.height = px;
  const ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, px, px);
  ctx.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, px, px);
  return new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.86));
}
async function clearOldAvatars(keep) {
  const { data } = await sb.storage.from('avatars').list(S.me.id);
  const old = (data || []).map((f) => `${S.me.id}/${f.name}`).filter((p) => p !== keep);
  if (old.length) await sb.storage.from('avatars').remove(old);
}
async function setAvatarUrl(url) {
  const { error } = await sb.from('profiles').update({ avatar_url: url }).eq('id', S.me.id);
  if (error) throw error;
  S.me.avatar_url = url; chat.people[S.me.id] = { display_name: S.me.display_name, avatar_url: url };
  chrome(true); await loadAll(); render();
}
async function changeAvatar(file) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return toast('Pick a JPG, PNG or WebP photo.');
  if (file.size > 15 * 1048576) return toast('That photo is too big. Pick one under 15 MB.');
  try {
    toast('Uploading photo…');
    const blob = await squareJpeg(file);
    const path = `${S.me.id}/${Date.now()}.jpg`;
    const up = await sb.storage.from('avatars').upload(path, blob, { contentType: 'image/jpeg', upsert: false });
    if (up.error) throw up.error;
    const url = sb.storage.from('avatars').getPublicUrl(path).data.publicUrl;
    await setAvatarUrl(url);
    clearOldAvatars(path);
    toast('Profile photo updated.');
  } catch (e) { toast(friendlyError(e)); }
}

/* ------------------------------------------------------------------ */
/* Admin panel                                                         */
/* ------------------------------------------------------------------ */
function viewAdmin() {
  const pub = published();
  const used = S.notes.reduce((t, n) => t + n.attachments.reduce((a, x) => a + (Number(x.size) || 0), 0), 0); // refined below
  const pct = Math.min(100, (used / FREE_STORAGE) * 100);
  app.innerHTML = `<div class="page-head"><h1>Admin</h1><p>Set up classes, approve classmates and keep the binder tidy.</p></div>
    <div class="stats">
      <div class="stat"><b>${S.classes.length}</b><span>classes</span></div>
      <div class="stat"><b>${pub.length}</b><span>published notes</span></div>
      <div class="stat"><b id="memberCount">–</b><span>members</span></div>
      <div class="stat"><b>${size(used)}</b><span>files stored</span></div>
    </div>
    <div class="meter" aria-label="Storage used"><i class="${pct > 85 ? 'warn' : ''}" style="width:${pct.toFixed(1)}%"></i></div>
    <p class="hint"><span id="useTxt">${pct.toFixed(1)}% of the free 1 GB.</span> When it gets close, delete old notes with big files (deleting a note deletes its files too).</p>

    <div class="section-title"><h2>Classes</h2></div>
    ${S.classes.map((c) => adminClass(c)).join('')}
    <button class="btn hl" data-act="addclass" style="margin-top:6px">+ Add a class</button>

    <div id="adminReqs"></div>
    <div class="section-title"><h2>Members</h2></div>
    <label class="switch"><span>New sign-ups need my approval<div class="hint" style="font-weight:400">Turn on if strangers might find the link.</div></span>
      <input type="checkbox" id="reqApp" ${S.settings.require_approval ? 'checked' : ''}></label>
    <div id="members" class="panel" style="padding:4px 14px"><p class="muted small">Loading members…</p></div>

    <div class="section-title"><h2>Backup</h2></div>
    <div class="panel" style="padding:14px"><p class="hint" style="margin-top:0">The free plan doesn't make backups, so download one every few weeks and keep it somewhere safe (like Google Drive).</p>
      <div class="row"><button class="btn" data-act="backup-json">Download data (.json)</button><button class="btn" data-act="backup-zip">Download everything (.zip)</button></div>
      <p class="hint" id="backupStat"></p></div>
    <div class="section-title"><h2>All notes</h2><span class="muted small">${pub.length}</span></div>
    <div class="panel" style="padding:4px 14px">${pub.map((n) => `<div class="line-item"><span class="dot" style="--c:${colorOf(cls(n.class_id))}"></span>
      <a class="nm" href="#/note/${esc(n.id)}">${esc(n.title)}</a>
      <button class="btn sm ghost" data-act="pin" data-id="${esc(n.id)}">${n.pinned ? 'Unpin' : 'Pin'}</button>
      <button class="btn sm ghost danger" data-act="delnote" data-id="${esc(n.id)}">Delete</button></div>`).join('') || '<p class="muted small">No notes yet.</p>'}</div>`;
  $('#reqApp').onchange = async (e) => {
    const { error } = await sb.from('settings').update({ require_approval: e.target.checked }).eq('id', 1);
    if (error) { e.target.checked = !e.target.checked; return toast(friendlyError(error)); }
    S.settings.require_approval = e.target.checked;
    toast(e.target.checked ? 'New sign-ups will wait for approval.' : 'Anyone who signs in can join.');
  };
  loadMembers();
  loadAdminRequests();
  storageUsed().then((real) => {
    const p = Math.min(100, (real / FREE_STORAGE) * 100), m = $('.meter i');
    if (!m || parts()[0] !== 'admin') return;
    m.style.width = p.toFixed(1) + '%'; m.classList.toggle('warn', p > STORAGE_WARN * 100);
    const t = $('#useTxt'); if (t) t.textContent = `${mb(real)} of the free 1 GB used (${p.toFixed(1)}%).`;
  });
}
async function loadMyRequest() {
  const box = $('#adminReq'); if (!box) return;
  const { data, error } = await sb.from('admin_requests').select('*').eq('user_id', S.me.id).maybeSingle();
  if (!$('#adminReq')) return;
  if (error) { box.innerHTML = ''; return; }
  box.innerHTML = data
    ? `<div class="panel" style="padding:14px"><strong>Admin request sent</strong><p class="hint" style="margin:4px 0 10px">Sent ${when(data.created_at)}. An admin will approve or decline it.</p><button class="btn sm ghost danger" data-act="cancelreq">Cancel request</button></div>`
    : `<details class="panel"><summary>Request admin access<span class="chev">›</span></summary><div class="body">
        <p class="hint" style="margin-top:0">Admins can edit classes, approve members and remove notes.</p>
        <label for="reqWhy">Why do you want to help run the binder? (optional)</label><input id="reqWhy" maxlength="300" placeholder="e.g. I'm class rep for CS217">
        <button class="btn primary block" data-act="reqadmin" style="margin-top:12px">Send request</button></div></details>`;
}
async function loadAdminRequests() {
  const box = $('#adminReqs'); if (!box) return;
  const { data, error } = await sb.from('admin_requests').select('user_id,reason,created_at,profile:profiles!admin_requests_user_id_fkey(display_name,avatar_url)').order('created_at');
  if (!$('#adminReqs') || error || !data?.length) { if (box) box.innerHTML = ''; return; }
  box.innerHTML = `<div class="section-title"><h2>Admin requests</h2><span class="badge">${data.length}</span></div>
    <div class="panel" style="padding:4px 14px">${data.map((r) => `<div class="line-item"><img src="${esc(avatar(r.profile))}" alt="">
      <span class="nm">${esc(r.profile?.display_name || 'A classmate')}<div class="hint" style="margin:0;white-space:normal">${r.reason ? '“' + esc(r.reason) + '” · ' : ''}${when(r.created_at)}</div></span>
      <button class="btn sm primary" data-act="approvereq" data-id="${esc(r.user_id)}">Approve</button>
      <button class="btn sm ghost danger" data-act="declinereq" data-id="${esc(r.user_id)}">Decline</button></div>`).join('')}</div>`;
}
function adminClass(c) {
  const secs = S.sections.filter((s) => s.class_id === c.id);
  const id = esc(c.id);
  return `<details class="panel" style="--c:${colorOf(c)}" data-cid="${id}"><summary><span class="sw"></span>${esc(c.code ? c.code + ' — ' : '')}${esc(c.name)}<span class="chev">›</span></summary><div class="body">
    <div class="two"><div><label>Name</label><input data-f="name" value="${esc(c.name)}"></div><div><label>Course code</label><input data-f="code" value="${esc(c.code || '')}"></div></div>
    <label>Description</label><input data-f="description" value="${esc(c.description || '')}">
    <label>Photo link</label><input data-f="image_url" inputmode="url" placeholder="https://images.pexels.com/…" value="${esc(c.image_url || '')}">
    <p class="hint">Use a free photo from pexels.com or unsplash.com. Right-click the photo, copy the image address and paste it here.</p>
    <label>Need to know</label><textarea data-f="need_to_know" style="min-height:180px" placeholder="## What it's about&#10;…">${esc(c.need_to_know || '')}</textarea>
    <p class="hint">Use ## for headings, - for bullets, **bold**.</p>
    <div class="two"><div><label>Order on home page</label><input data-f="position" type="number" inputmode="numeric" value="${Number(c.position) || 0}"></div>
      <div><label>Colour</label><div class="swatches">${COLORS.map((k) => `<label style="--c:${k}"><input type="radio" name="col-${id}" value="${k}" ${colorOf(c) === k ? 'checked' : ''}><span></span></label>`).join('')}</div></div></div>
    <div class="row" style="margin-top:14px"><button class="btn primary sm" data-act="saveclass" data-id="${id}">Save class</button><button class="btn sm ghost danger" data-act="delclass" data-id="${id}">Delete class</button></div>
    <h3 style="margin-top:20px">Sections</h3>
    ${secs.map((s) => `<div class="line-item"><input data-sec="${esc(s.id)}" value="${esc(s.name)}" aria-label="Section name" style="flex:1"><button class="btn sm" data-act="savesec" data-id="${esc(s.id)}">Rename</button><button class="btn sm ghost danger" data-act="delsec" data-id="${esc(s.id)}">Delete</button></div>`).join('') || '<p class="muted small">No sections yet.</p>'}
    <div class="line-item"><input id="newsec-${id}" placeholder="New section, e.g. Labs" style="flex:1"><button class="btn sm hl" data-act="addsec" data-id="${id}">Add</button></div>
  </div></details>`;
}
async function loadMembers() {
  const { data, error } = await sb.from('profiles').select('*').order('created_at');
  const box = $('#members'); if (!box) return;
  if (error) { box.innerHTML = `<p class="muted small">${esc(friendlyError(error))}</p>`; return; }
  $('#memberCount').textContent = data.filter((p) => p.approved).length;
  const pending = data.filter((p) => !p.approved);
  const row = (p) => `<div class="line-item"><img src="${esc(avatar(p))}" alt=""><span class="nm">${esc(p.display_name || 'No name')}${p.id === S.me.id ? ' (you)' : ''}<div class="hint" style="margin:0">${p.role === 'admin' ? 'Admin' : 'Member'} · joined ${when(p.created_at)}</div></span>
    ${p.id === S.me.id ? '' : !p.approved
      ? `<button class="btn sm primary" data-act="approve" data-id="${esc(p.id)}">Approve</button><button class="btn sm ghost danger" data-act="block" data-id="${esc(p.id)}">Decline</button>`
      : `<button class="btn sm" data-act="role" data-id="${esc(p.id)}" data-role="${p.role === 'admin' ? 'member' : 'admin'}">${p.role === 'admin' ? 'Remove admin' : 'Make admin'}</button><button class="btn sm ghost danger" data-act="block" data-id="${esc(p.id)}">Remove</button>`}</div>`;
  box.innerHTML = (pending.length ? `<h3 style="margin:12px 0 4px">Waiting for approval (${pending.length})</h3>${pending.map(row).join('')}<h3 style="margin:16px 0 4px">Members</h3>` : '') +
    data.filter((p) => p.approved).map(row).join('');
}

/* ------------------------------------------------------------------ */
/* Themes                                                              */
/* ------------------------------------------------------------------ */
// [id, name, background, surface, accent, muted] (the last four only draw the little preview)
const THEMES = [
  ['system', 'System', 'linear-gradient(90deg,#ffffff 50%,#0e1019 50%)', 'linear-gradient(90deg,#f4f5f8 50%,#171a26 50%)', '#2346d6', '#9aa0b4'],
  ['light', 'Light', '#ffffff', '#f4f5f8', '#2346d6', '#c9ccd6'],
  ['dark', 'Dark', '#0e1019', '#171a26', '#8ea2ff', '#3a3f55'],
  ['ocean', 'Ocean', '#0a1922', '#112837', '#3cc6e6', '#2b5167'],
  ['grape', 'Grape', '#140f1e', '#201930', '#b68dff', '#43385e'],
  ['forest', 'Forest', '#f5f9f3', '#e5efe1', '#2b7a3d', '#b9cdb1'],
  ['sunset', 'Sunset', '#fff8f3', '#fdeadb', '#d9480f', '#ecc3a6'],
];
function getTheme() { try { return localStorage.getItem('cb:theme') || 'system'; } catch { return 'system'; } }
function applyTheme(t) {
  if (!THEMES.some((x) => x[0] === t)) t = 'system';
  try { localStorage.setItem('cb:theme', t); } catch { /* storage off */ }
  if (t === 'system') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
  const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', bg || '#2346d6');
}
applyTheme(getTheme());

/* ------------------------------------------------------------------ */
/* Group chat: General + one room per class, live via Supabase Realtime */
/* ------------------------------------------------------------------ */
const chat = { sub: null, room: null, msgs: [], people: {}, sel: null, last: 0 };
const chatRooms = () => [{ id: 'general', name: 'General' }, ...S.classes.map((c) => ({ id: c.id, name: c.code || c.name }))];
function stopChat() { if (chat.sub) { sb.removeChannel(chat.sub); chat.sub = null; } chat.room = null; }
function linkify(t) {
  return esc(t).replace(/(^|[\s(])(https:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener noreferrer">$2</a>').replace(/\n/g, '<br>');
}
async function loadPerson(id) {
  if (chat.people[id]) return;
  const { data } = await sb.from('profiles').select('id,display_name,avatar_url').eq('id', id).maybeSingle();
  chat.people[id] = data || { display_name: 'A classmate' };
}
const EMOJI = '😀 😁 😂 🤣 😊 😍 🥰 😎 🤔 😅 😭 😡 😴 🤯 🥳 😬 🙃 😇 🤓 🫡 😤 💀 🫠 👍 👎 👏 🙌 🙏 💪 👀 🤝 ✌️ 🤞 👋 👌 ❤️ 💙 🔥 💯 ✨ 🎉 ✅ ❌ ⚠️ ❓ 💡 📚 📝 📌 📎 📅 ⏰ 💻 🖥️ ⌨️ 🔌 📡 🌐 🧠 🧮 📊 ☕ 🍕 🎮 🏆 🚀'.split(' ');
const bigEmoji = (t) => /^(?:\p{Extended_Pictographic}|\uFE0F|\u200D|\s){1,12}$/u.test(t) && [...t.replace(/\s/g, '')].filter((ch) => /\p{Extended_Pictographic}/u.test(ch)).length <= 3;
function viewChat(roomId, target) {
  const rooms = chatRooms();
  const room = rooms.some((r) => r.id === roomId) ? roomId : 'general';
  const rname = rooms.find((r) => r.id === room).name;
  if (chat.room !== room) stopChat();
  chat.room = room; chat.sel = null;
  chat.people[S.me.id] = { display_name: S.me.display_name, avatar_url: S.me.avatar_url };
  (target || app).innerHTML = `<div class="chat${target ? ' in-hub' : ''}">
    ${target ? '' : `<div class="rooms" role="tablist" aria-label="Chat rooms">${rooms.map((r) => `<button class="${r.id === room ? 'on' : ''}" data-act="room" data-id="${esc(r.id)}">${r.id === 'general' ? '# ' : ''}${esc(r.name)}</button>`).join('')}</div>`}
    <div class="msgs" id="msgs" aria-live="polite"><p class="muted small" style="text-align:center;padding:24px">Loading messages…</p></div>
    <form id="chatForm" autocomplete="off"><div class="emoji-wrap"><button type="button" class="btn emoji-btn" data-act="emoji" aria-label="Add emoji" title="Emoji">😊</button>
      <div class="emoji-pop" hidden role="dialog" aria-label="Emoji">${EMOJI.map((em) => `<button type="button" data-act="putemoji" data-e="${em}" aria-label="${em}">${em}</button>`).join('')}</div></div><textarea id="chatIn" rows="1" maxlength="1000" placeholder="Message ${esc(rname)}" aria-label="Message"></textarea><button class="btn primary">Send</button></form>
  </div>`;
  const ta = $('#chatIn');
  const grow = () => { ta.style.height = 'auto'; ta.style.height = Math.min(140, ta.scrollHeight) + 'px'; };
  ta.addEventListener('input', grow);
  ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); sendMsg(); } });
  $('#chatForm').onsubmit = (e) => { e.preventDefault(); sendMsg(); };
  loadMessages(room);
  seen.set('chat:' + room); updateBadges();
  if (!chat.sub) {
    chat.sub = sb.channel('chat-' + room)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `room=eq.${room}` }, async ({ new: m }) => {
        if (chat.room !== m.room || chat.msgs.some((x) => x.id === m.id)) return;
        await loadPerson(m.author_id);
        chat.msgs.push(m); drawMsgs(); seen.set('chat:' + m.room); updateBadges();
      })
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'messages' }, ({ old }) => {
        const i = chat.msgs.findIndex((x) => x.id === old?.id);
        if (i >= 0) { chat.msgs.splice(i, 1); drawMsgs(); }
      })
      .subscribe();
  }
  if (window.matchMedia('(min-width:760px)').matches) ta.focus();
}
async function loadMessages(room) {
  const { data, error } = await sb.from('messages').select('id,room,author_id,body,created_at,author:profiles!messages_author_id_fkey(display_name,avatar_url)')
    .eq('room', room).order('created_at', { ascending: false }).limit(100);
  if (chat.room !== room || !$('#msgs')) return;
  if (error) { $('#msgs').innerHTML = `<p class="muted small" style="text-align:center;padding:24px">${esc(friendlyError(error))}</p>`; return; }
  (data || []).forEach((m) => { if (m.author) chat.people[m.author_id] = m.author; });
  chat.msgs = (data || []).reverse();
  drawMsgs(true);
}
function drawMsgs(toBottom) {
  const box = $('#msgs'); if (!box) return;
  const nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 120;
  if (!chat.msgs.length) { box.innerHTML = `<div class="empty" style="margin:auto">No messages yet. Say hi 👋</div>`; return; }
  let out = '', prev = null, prevDay = '';
  for (const m of chat.msgs) {
    const d = new Date(m.created_at), day = d.toDateString();
    if (day !== prevDay) { out += `<div class="day">${d.toDateString() === new Date().toDateString() ? 'Today' : d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</div>`; prev = null; prevDay = day; }
    const p = chat.people[m.author_id] || {}, mine = m.author_id === S.me.id;
    const cont = prev && prev.author_id === m.author_id && d - new Date(prev.created_at) < 5 * 60000;
    const canDel = mine || isAdmin();
    out += `<div class="msg${mine ? ' mine' : ''}${cont ? ' cont' : ''}"><img src="${esc(avatar(p))}" alt="">
      <div><div class="bub${bigEmoji(m.body) ? ' big' : ''}" ${canDel ? `data-act="msgtap" data-id="${m.id}" role="button" tabindex="0"` : ''}>${mine ? '' : `<div class="who">${esc(p.display_name || 'A classmate')}</div>`}${linkify(m.body)}
        <div class="tm">${d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</div></div>
        ${chat.sel === m.id ? `<button class="del" data-act="delmsg" data-id="${m.id}">Delete message</button>` : ''}</div></div>`;
    prev = m;
  }
  box.innerHTML = out;
  if (toBottom || nearBottom) box.scrollTop = box.scrollHeight;
}
async function sendMsg() {
  const ta = $('#chatIn'); if (!ta) return;
  const body = ta.value.trim();
  if (!body) return;
  if (Date.now() - chat.last < 600) return; // stop accidental double-sends
  chat.last = Date.now();
  ta.value = ''; ta.style.height = 'auto';
  const { data, error } = await sb.from('messages').insert({ room: chat.room, body, author_id: S.me.id }).select('id,room,author_id,body,created_at').single();
  if (error) { ta.value = body; return toast(friendlyError(error)); }
  if (!chat.msgs.some((x) => x.id === data.id)) { chat.msgs.push(data); drawMsgs(true); }
}

/* ------------------------------------------------------------------ */
/* Install as an app                                                   */
/* ------------------------------------------------------------------ */
let installEvt = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; drawInstall(); });
addEventListener('appinstalled', () => { installEvt = null; drawInstall(); });
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
function drawInstall() {
  const box = $('#installBox'); if (!box) return;
  const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  box.innerHTML = installed ? '<p class="muted" style="margin:0">✓ You\'re using the installed app.</p>'
    : installEvt ? '<div class="row"><button class="btn primary" data-act="install">Install Class Binder</button><span class="muted small">Adds it to your home screen like a normal app.</span></div>'
    : ios ? '<p class="muted" style="margin:0">On iPhone: open this site in <strong>Safari</strong>, tap the <strong>Share</strong> button, then <strong>Add to Home Screen</strong>.</p>'
    : '<p class="muted" style="margin:0">In Chrome or Edge, open the browser menu (⋮) and choose <strong>Install app</strong> or <strong>Add to Home screen</strong>.</p>';
}

/* ------------------------------------------------------------------ */
/* Backup (admins): JSON data, or a ZIP with every uploaded file       */
/* ------------------------------------------------------------------ */
async function fetchAll(table, cols = '*') {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from(table).select(cols).range(from, from + 999);
    if (error) throw error;
    rows.push(...data);
    if (data.length < 1000) return rows;
  }
}
function downloadBlob(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
function loadScript(src) {
  return new Promise((ok, bad) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = bad; document.head.append(s); });
}
async function backup(withFiles, btn) {
  const stat = $('#backupStat'), say = (t) => { if (stat) stat.textContent = t; };
  btn.disabled = true;
  try {
    say('Collecting data…');
    const data = { app: 'Class Binder', exported_at: new Date().toISOString(), note: 'Backup made from the Admin page. Drafts that belong to other people are private and not included.' };
    for (const t of ['classes', 'sections', 'notes', 'attachments', 'events', 'messages', 'settings']) data[t] = await fetchAll(t);
    data.profiles = await fetchAll('profiles', 'id,display_name,role,approved,created_at');
    const stamp = new Date().toISOString().slice(0, 10);
    const json = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    if (!withFiles) { downloadBlob(json, `class-binder-backup-${stamp}.json`); say(`Downloaded: ${data.notes.length} notes, ${data.events.length} dates, ${data.messages.length} messages.`); return; }
    if (!window.JSZip) { say('Loading the zip tool…'); await loadScript('https://cdn.jsdelivr.net/npm/jszip@3.10.2/dist/jszip.min.js'); }
    const zip = new window.JSZip();
    zip.file('data.json', json);
    const atts = data.attachments;
    for (let i = 0; i < atts.length; i += 50) {
      const batch = atts.slice(i, i + 50), urls = await signedUrls(batch.map((a) => a.path));
      for (const [j, a] of batch.entries()) {
        say(`Downloading files ${i + j + 1} of ${atts.length}…`);
        try { const r = await fetch(urls[a.path]); if (r.ok) zip.file('files/' + a.path, await r.blob()); } catch { /* skip a missing file */ }
      }
    }
    say('Packing the zip…');
    const blob = await zip.generateAsync({ type: 'blob' }, (m) => say(`Packing the zip… ${Math.round(m.percent)}%`));
    downloadBlob(blob, `class-binder-full-backup-${stamp}.zip`);
    say(`Downloaded: ${data.notes.length} notes and ${atts.length} files (${mb(blob.size)}).`);
  } catch (e) { say(''); toast(friendlyError(e)); }
  finally { btn.disabled = false; }
}

/* ------------------------------------------------------------------ */
/* One click handler for everything                                    */
/* ------------------------------------------------------------------ */
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const { act, id } = b.dataset;
  const run = async (fn, ok) => { b.disabled = true; try { await fn(); if (ok) toast(ok); await loadAll(); softRender(); } catch (err) { toast(friendlyError(err)); } finally { if (b.isConnected) b.disabled = false; } };

  switch (act) {
    case 'google': {
      const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname } });
      if (error) toast(friendlyError(error));
      return;
    }
    case 'signout': await sb.auth.signOut(); location.hash = '#/'; return;
    case 'recheck': return onSession(S.session);
    case 'sec': S.sec = id; S.tag = null; return render();
    case 'tag': S.tag = S.tag === b.dataset.tag ? null : b.dataset.tag; return render();
    case 'gotag': case 'hubtag': S.lastClass = b.dataset.cls; S.sec = 'all'; S.tag = b.dataset.tag; location.hash = '#/class/' + b.dataset.cls + '/notes'; return;
    case 'seeall': e.preventDefault(); S.sec = b.dataset.sec || 'all'; S.tag = null; location.hash = b.getAttribute('href'); return;
    case 'scrollrow': { const sc = b.parentElement.querySelector('.nrow-s'); sc.scrollBy({ left: +b.dataset.dir * sc.clientWidth * 0.85, behavior: 'smooth' }); return; }
    case 'searchtag': S.q = b.dataset.tag; $('#q').value = S.q; return drawResults();
    case 'zoom': { const lb = $('#lightbox'); lb.querySelector('img').src = b.dataset.src; lb.hidden = false; return; }
    case 'discardlocal': { writeLocal(localKey(), null); const keep = F?.id; F = null; if (keep) { location.hash = '#/note/' + keep; } else { render(); } return; }
    case 'rmold': F.removed.push(F.existing[+b.dataset.i].id); F.dirty = true; return drawAtts();
    case 'rmnew': { const x = F.files.splice(+b.dataset.i, 1)[0]; if (x?.thumb) URL.revokeObjectURL(x.thumb); return drawAtts(); }
    case 'save': return saveNote(b.dataset.s);
    case 'delnote':
      if (!confirmTap(b)) return;
      b.disabled = true;
      try { await deleteNote(id); toast('Note and its files deleted.'); await loadAll(); if (parts()[0] === 'note') location.hash = '#/'; else softRender(); }
      catch (err) { toast(friendlyError(err)); b.disabled = false; }
      return;
    case 'pin': { const n = S.notes.find((x) => x.id === id); return run(async () => { const { error } = await sb.from('notes').update({ pinned: !n.pinned }).eq('id', id); if (error) throw error; }, n.pinned ? 'Unpinned.' : 'Pinned to the top.'); }
    case 'addclass': return run(async () => { const { error } = await sb.from('classes').insert({ name: 'New class', code: '', color: COLORS[S.classes.length % COLORS.length], position: S.classes.length + 1 }); if (error) throw error; }, 'Class added. Open it below to name it.');
    case 'saveclass': {
      const p = b.closest('[data-cid]'); const g = (f) => p.querySelector(`[data-f="${f}"]`).value.trim();
      const color = p.querySelector('input[type=radio]:checked')?.value || COLORS[0];
      const image = g('image_url');
      if (image && !imgUrl(image)) return toast('The photo link must start with https:// and be a plain image address.');
      return run(async () => { const { error } = await sb.from('classes').update({ name: g('name') || 'Untitled class', code: g('code'), description: g('description'), image_url: image || null, need_to_know: p.querySelector('[data-f="need_to_know"]').value, position: Number(g('position')) || 0, color }).eq('id', id); if (error) throw error; }, 'Class saved.');
    }
    case 'delclass': {
      const k = S.notes.filter((n) => n.class_id === id).length;
      if (k) return toast(`This class has ${k} note${k > 1 ? 's' : ''}. Delete or move them first.`);
      if (!confirmTap(b)) return;
      return run(async () => { const { error } = await sb.from('classes').delete().eq('id', id); if (error) throw error; }, 'Class deleted.');
    }
    case 'addsec': {
      const inp = document.getElementById('newsec-' + id); const name = inp.value.trim(); if (!name) return inp.focus();
      return run(async () => { const { error } = await sb.from('sections').insert({ class_id: id, name, position: S.sections.filter((s) => s.class_id === id).length + 1 }); if (error) throw error; }, 'Section added.');
    }
    case 'savesec': {
      const name = document.querySelector(`[data-sec="${CSS.escape(id)}"]`).value.trim(); if (!name) return;
      return run(async () => { const { error } = await sb.from('sections').update({ name }).eq('id', id); if (error) throw error; }, 'Section renamed.');
    }
    case 'delsec': {
      const k = S.notes.filter((n) => n.section_id === id).length;
      if (!confirmTap(b)) return;
      return run(async () => { const { error } = await sb.from('sections').delete().eq('id', id); if (error) throw error; }, k ? `Section deleted. Its ${k} note${k > 1 ? 's moved' : ' moved'} to General.` : 'Section deleted.');
    }
    case 'reqadmin': {
      b.disabled = true;
      const { error } = await sb.from('admin_requests').insert({ user_id: S.me.id, reason: ($('#reqWhy')?.value || '').trim().slice(0, 300) });
      if (error) { b.disabled = false; return toast(friendlyError(error)); }
      toast('Request sent.'); return loadMyRequest();
    }
    case 'cancelreq': {
      if (!confirmTap(b)) return;
      const { error } = await sb.from('admin_requests').delete().eq('user_id', S.me.id);
      if (error) return toast(friendlyError(error));
      toast('Request cancelled.'); return loadMyRequest();
    }
    case 'approvereq': {
      b.disabled = true;
      const up = await sb.from('profiles').update({ role: 'admin' }).eq('id', id);
      if (up.error) { b.disabled = false; return toast(friendlyError(up.error)); }
      await sb.from('admin_requests').delete().eq('user_id', id);
      toast('Approved. They are an admin now.'); loadAdminRequests(); return loadMembers();
    }
    case 'declinereq': {
      if (!confirmTap(b)) return;
      const { error } = await sb.from('admin_requests').delete().eq('user_id', id);
      if (error) return toast(friendlyError(error));
      toast('Request declined.'); return loadAdminRequests();
    }
    case 'pfp': $('#pfpIn')?.click(); return;
    case 'pfpreset': {
      const g = safeUrl(S.session.user.user_metadata?.avatar_url || S.session.user.user_metadata?.picture);
      try { await setAvatarUrl(g || null); clearOldAvatars(null); toast(g ? 'Using your Google photo.' : 'Photo removed.'); } catch (err) { toast(friendlyError(err)); }
      return;
    }
    case 'emoji': { const pop = b.nextElementSibling; pop.hidden = !pop.hidden; return; }
    case 'putemoji': { const ta = $('#chatIn'); if (!ta) return; ta.setRangeText(b.dataset.e, ta.selectionStart, ta.selectionEnd, 'end'); ta.focus(); ta.dispatchEvent(new Event('input')); return; }
    case 'room': location.hash = '#/chat/' + id; return;
    case 'delevent': {
      if (!confirmTap(b)) return;
      const { error } = await sb.from('events').delete().eq('id', id);
      if (error) return toast(friendlyError(error));
      S.events = S.events.filter((x) => x.id !== id); toast('Date removed.'); return softRender();
    }
    case 'save-note': {
      const on = S.saved.includes(id); b.disabled = true;
      const { error } = on ? await sb.from('saved_notes').delete().eq('user_id', S.me.id).eq('note_id', id) : await sb.from('saved_notes').insert({ user_id: S.me.id, note_id: id });
      b.disabled = false;
      if (error) return toast(friendlyError(error));
      S.saved = on ? S.saved.filter((x) => x !== id) : [id, ...S.saved];
      b.classList.toggle('saved', !on); b.textContent = on ? '☆ Save' : '★ Saved'; b.setAttribute('aria-pressed', String(!on));
      return toast(on ? 'Removed from Saved.' : 'Saved. Find it on your home page and in Me.');
    }
    case 'install': { if (!installEvt) return; installEvt.prompt(); const r = await installEvt.userChoice; installEvt = null; if (r.outcome === 'accepted') toast('Installing…'); return drawInstall(); }
    case 'backup-json': return backup(false, b);
    case 'backup-zip': return backup(true, b);
    case 'msgtap': chat.sel = chat.sel === +id ? null : +id; return drawMsgs();
    case 'delmsg': {
      const { error } = await sb.from('messages').delete().eq('id', +id);
      if (error) return toast(friendlyError(error));
      chat.msgs = chat.msgs.filter((m) => m.id !== +id); chat.sel = null; drawMsgs(); return;
    }
    case 'approve': return memberUpdate(b, id, { approved: true }, 'Approved.');
    case 'block': if (!confirmTap(b)) return; return memberUpdate(b, id, { approved: false, role: 'member' }, 'Access removed.');
    case 'role': return memberUpdate(b, id, { role: b.dataset.role }, b.dataset.role === 'admin' ? 'Now an admin.' : 'Admin removed.');
  }
});
async function memberUpdate(btn, id, patch, ok) {
  btn.disabled = true;
  const { error } = await sb.from('profiles').update(patch).eq('id', id);
  if (error) { btn.disabled = false; return toast(friendlyError(error)); }
  toast(ok); loadMembers();
}

document.addEventListener('input', (e) => { if (e.target.id === 'q') { S.q = e.target.value; drawResults(); } });
document.addEventListener('pointerdown', (e) => { if (!e.target.closest('.emoji-wrap')) $$('.emoji-pop').forEach((p) => (p.hidden = true)); });
addEventListener('keydown', (e) => { if (e.key === 'Escape') $$('.emoji-pop').forEach((p) => (p.hidden = true)); });
$('#lightbox').addEventListener('click', () => ($('#lightbox').hidden = true));
addEventListener('keydown', (e) => { if (e.key === 'Escape') $('#lightbox').hidden = true; });
addEventListener('beforeunload', (e) => { if (F?.files?.length || F?.saving) { e.preventDefault(); e.returnValue = ''; } });

start();
