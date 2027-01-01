// Live data from Firestore, the signed-in person's role, and every write (with its log entry).
import {
  doc, collection, onSnapshot, getDocFromServer, getDocFromCache, getDocs, writeBatch, serverTimestamp, deleteField, FieldPath,
  query, orderBy, limit, startAfter, terminate, clearIndexedDbPersistence,
} from 'firebase/firestore';
import { signOut } from 'firebase/auth';
import { db, auth } from './fb.js';

export const S = {
  user: null, email: '', name: '', role: null,
  cfg: null, money: null,
  moves: [], sales: [], counts: [], purchases: [], bank: [], upcoming: [], roles: [],
  loaded: new Set(), online: navigator.onLine, pending: 0, pendingBy: {}, errors: {}, failed: [],
};
const listeners = new Set();
export const onChange = (fn) => (listeners.add(fn), () => listeners.delete(fn));
// Redraw once per burst of updates. rAF pauses while a page is in the background, so a timer backs it up.
// A burst that holds new data reports the data (not only "saving…"), so the screen shows a save at once.
const STATUS = ['net', 'pending', 'failed'];
let raf = 0, tmr = 0, burst = [];
function emit(what) {
  burst.push(what);
  if (raf || tmr) return;
  const run = () => {
    cancelAnimationFrame(raf); clearTimeout(tmr); raf = 0; tmr = 0;
    const all = burst; burst = [];
    const w = all.find((k) => !STATUS.includes(k)) || all[0];
    for (const fn of listeners) fn(w);
  };
  raf = requestAnimationFrame(run);
  tmr = setTimeout(run, 250);
}
window.addEventListener('online', () => { S.online = true; emit('net'); });
window.addEventListener('offline', () => { S.online = false; emit('net'); });

export const isPartner = () => S.role === 'partner';

const toRec = (d) => {
  const x = d.data({ serverTimestamps: 'estimate' });
  x.id = d.id;
  x.atMs = x.at && x.at.toMillis ? x.at.toMillis() : Date.now();
  if (x.edAt && x.edAt.toMillis) x.edAtMs = x.edAt.toMillis();
  x.pending = d.metadata.hasPendingWrites;
  return x;
};

// The team: the same four emails as the security rules, plus anyone a partner adds (roles collection).
const FIXED = {
  'apywas@gmail.com': 'partner', '97xmohmans@gmail.com': 'partner', 'reem.20.st@gmail.com': 'partner', 'nouraalhuthaily@gmail.com': 'helper',
};
async function readDoc(path) {
  try { return await getDocFromServer(doc(db, path)); }
  catch (e) {
    if (e.code === 'permission-denied') return null;
    return getDocFromCache(doc(db, path)); // offline: the last copy on this device
  }
}
export async function detectRole(user) {
  const email = (user.email || '').toLowerCase();
  if (FIXED[email]) return FIXED[email];
  const key = 'cw-role-' + user.uid;
  try {
    const d = await readDoc('roles/' + email);
    const role = d && d.exists() && ['partner', 'helper'].includes(d.data().role) ? d.data().role : null;
    if (role) localStorage.setItem(key, role); else localStorage.removeItem(key);
    return role;
  } catch (e) {
    const cached = localStorage.getItem(key);
    if (cached) return cached;
    throw e;
  }
}

// Saves the server refused (for example after the 24-hour edit window), kept until dismissed.
const failKey = () => 'cw-failed-' + (S.user ? S.user.uid : '');
function loadFailed() { try { S.failed = JSON.parse(localStorage.getItem(failKey()) || '[]'); } catch (e) { S.failed = []; } }
function saveFailed() { try { localStorage.setItem(failKey(), JSON.stringify(S.failed.slice(-20))); } catch (e) { /* storage full */ } }
export function dismissFailed() { S.failed = []; saveFailed(); emit('failed'); }

let unsubs = [];
export function startData(user, role) {
  stopData();
  S.user = user; S.email = (user.email || '').toLowerCase(); S.name = user.displayName || S.email.split('@')[0];
  S.role = role; S.loaded = new Set(); S.pendingBy = {}; S.errors = {};
  loadFailed();
  const want = ['cfg', 'moves', 'sales', 'counts'];
  if (role === 'partner') want.push('money', 'purchases', 'bank', 'upcoming', 'roles');
  S.want = want;
  const done = (k) => { S.loaded.add(k); delete S.errors[k]; emit(k); };
  const fail = (k) => (e) => { console.error(k, e); S.loaded.add(k); S.errors[k] = e.code || e.message || 'error'; emit(k); };
  unsubs.push(onSnapshot(doc(db, 'config/main'), (d) => { S.cfg = d.exists() ? d.data() : null; done('cfg'); }, fail('cfg')));
  const cols = ['moves', 'sales', 'counts'];
  if (role === 'partner') cols.push('purchases', 'bank', 'upcoming', 'roles');
  for (const k of cols) {
    unsubs.push(onSnapshot(collection(db, k), { includeMetadataChanges: true }, (snap) => {
      S[k] = snap.docs.map(toRec);
      S.pendingBy[k] = snap.metadata.hasPendingWrites;
      done(k);
    }, fail(k)));
  }
  if (role === 'partner') {
    unsubs.push(onSnapshot(doc(db, 'config/money'), (d) => { S.money = d.exists() ? d.data() : null; done('money'); }, fail('money')));
  }
}
export function stopData() {
  for (const u of unsubs) try { u(); } catch (e) { /* ignore */ }
  unsubs = [];
  Object.assign(S, { user: null, role: null, cfg: null, money: null, moves: [], sales: [], counts: [], purchases: [], bank: [], upcoming: [], roles: [], pendingBy: {}, errors: {} });
}
export const ready = () => (S.want || []).every((k) => S.loaded.has(k));
export const hasPending = () => S.pending > 0 || Object.values(S.pendingBy).some(Boolean);

// Sign out and remove this account's copy of the data from the device.
export async function signOutAndClear() {
  try { await signOut(auth); } catch (e) { /* offline: still clear */ }
  try { await terminate(db); await clearIndexedDbPersistence(db); } catch (e) { console.error(e); }
  location.reload();
}

// ---------- writes ----------
// Every record carries who made it, the server time, and the time on the phone (t), which keeps the
// real order of records made offline. Every write also writes a log entry, which the rules require.
const stamp = () => ({ by: S.email, byName: S.name, at: serverTimestamp() });
const newStamp = () => ({ ...stamp(), t: Date.now() });
const edStamp = () => ({ edBy: S.email, edByName: S.name, edAt: serverTimestamp() });
const logRef = () => doc(collection(db, 'log'));
const logEntry = (act, col, ref, text, before) => {
  const e = { act, col, ref, text: String(text || '').slice(0, 400), ...stamp() };
  if (before && Object.keys(before).length) e.before = before;
  return e;
};

// Commit without waiting for the server when offline: Firestore sends it when the signal is back.
function commit(batch, text) {
  S.pending++; emit('pending');
  const p = batch.commit().finally(() => { S.pending--; emit('pending'); });
  p.catch((e) => {
    S.failed.push({ text: String(text || ''), err: e.code || e.message || 'error', at: Date.now() });
    saveFailed(); emit('failed');
  });
  return p;
}
export const newId = (col) => doc(collection(db, col)).id;
const strip = (d) => { const x = { ...d }; delete x.__id; return x; };

// extra: [collection, data] records added with it; updates: [collection, id, patch] records changed with it
export function addRec(col, data, text, extra = [], updates = []) {
  const ref = data.__id ? doc(db, col, data.__id) : doc(collection(db, col));
  const lr = logRef();
  const b = writeBatch(db);
  b.set(ref, { ...strip(data), ...newStamp(), logId: lr.id });
  for (const [c, d] of extra) b.set(doc(db, c, d.__id || newId(c)), { ...strip(d), ...newStamp(), logId: lr.id });
  for (const [c, id, patch] of updates) b.update(doc(db, c, id), { ...patch, ...edStamp(), logId: lr.id });
  b.set(lr, logEntry('add', col, ref.id, text));
  return { id: ref.id, done: commit(b, text) };
}

// Old values of the fields a change touches, kept in the log entry.
const SKIP = new Set(['id', 'atMs', 'edAtMs', 'pending', 'at', 'edAt', 'by', 'byName', 'edBy', 'edByName', 't', 'logId']);
function beforeOf(col, id, patch) {
  const cur = (S[col] || []).find((r) => r.id === id);
  if (!cur) return {};
  const out = {};
  for (const k of Object.keys(patch)) {
    if (SKIP.has(k)) continue;
    const was = cur[k] === undefined ? null : cur[k];
    const now = patch[k] && patch[k]._methodName ? null : patch[k]; // deleteField()
    if (JSON.stringify(was) !== JSON.stringify(now === undefined ? null : now)) out[k] = was;
  }
  return out;
}

// also: [collection, id, patch] other records changed with it (the other side of a settlement)
export function editRec(col, id, patch, text, { delMoves = [], addMoves = [], also = [] } = {}) {
  const lr = logRef();
  const b = writeBatch(db);
  b.update(doc(db, col, id), { ...patch, ...edStamp(), logId: lr.id });
  for (const [c, oid, p] of also) b.update(doc(db, c, oid), { ...p, ...edStamp(), logId: lr.id });
  for (const mid of delMoves) b.update(doc(db, 'moves', mid), { del: true, ...edStamp(), logId: lr.id });
  for (const m of addMoves) b.set(doc(db, 'moves', m.__id || newId('moves')), { ...strip(m), ...newStamp(), logId: lr.id });
  b.set(lr, logEntry('edit', col, id, text, beforeOf(col, id, patch)));
  return { id, done: commit(b, text) };
}
export const removeField = deleteField;

export function delRec(col, id, text, { delMoves = [], also = [] } = {}) {
  const lr = logRef();
  const b = writeBatch(db);
  b.update(doc(db, col, id), { del: true, ...edStamp(), logId: lr.id });
  for (const [c, oid] of also) b.update(doc(db, c, oid), { del: true, ...edStamp(), logId: lr.id });
  for (const mid of delMoves) b.update(doc(db, 'moves', mid), { del: true, ...edStamp(), logId: lr.id });
  b.set(lr, logEntry('del', col, id, text));
  return { id, done: commit(b, text) };
}

// Settings: only the fields that changed are written, and their old values go into the log.
export function saveConfig(name, next, text) {
  const cur = (name === 'money' ? S.money : S.cfg) || {};
  const patch = {}, before = {};
  for (const k of Object.keys(next)) {
    if (JSON.stringify(next[k]) === JSON.stringify(cur[k])) continue;
    patch[k] = next[k];
    before[k] = cur[k] === undefined ? null : cur[k];
  }
  if (!Object.keys(patch).length) return { done: Promise.resolve() };
  const b = writeBatch(db);
  b.update(doc(db, 'config', name), patch);
  b.set(logRef(), logEntry('edit', 'config', name, text, before));
  return { done: commit(b, text) };
}

// Locked costs (moving average): the cost each sale, gift, damage or count difference left stock with, kept in
// config/money so that nothing recorded later changes it. Only the records listed are touched.
export function writeLocks(list) {
  if (!list.length) return { done: Promise.resolve() };
  const args = [];
  // a sale's lock also keeps its card fee: the rate, the fixed amount and the payment method it was for
  for (const x of list) {
    const v = { u: x.u };
    if (x.f !== undefined) { v.f = x.f; v.fx = x.fx ?? 0; v.fm = x.fm ?? ''; }
    args.push(new FieldPath('locks', x.id), v);
  }
  const b = writeBatch(db);
  b.update(doc(db, 'config', 'money'), ...args);
  return { done: commit(b, 'تثبيت التكلفة') };
}

export function setRole(email, role) {
  const e = email.trim().toLowerCase();
  const b = writeBatch(db);
  b.set(doc(db, 'roles', e), { role, by: S.email, at: serverTimestamp() });
  const text = `صلاحية ${e}: ${role === 'partner' ? 'كاملة' : 'المخزون والمبيعات والجرد'}`;
  b.set(logRef(), logEntry('edit', 'roles', e, text));
  return { done: commit(b, text) };
}
export function removeRole(email) {
  const b = writeBatch(db);
  b.delete(doc(db, 'roles', email));
  b.set(logRef(), logEntry('del', 'roles', email, `حذف صلاحية ${email}`));
  return { done: commit(b, 'حذف صلاحية ' + email) };
}

// The change log is read when it is opened, one page at a time (it isn't kept live).
export async function fetchLog(pageSize = 100, afterDoc = null) {
  const q = afterDoc ? query(collection(db, 'log'), orderBy('at', 'desc'), startAfter(afterDoc), limit(pageSize))
    : query(collection(db, 'log'), orderBy('at', 'desc'), limit(pageSize));
  const snap = await getDocs(q);
  return { rows: snap.docs.map(toRec), last: snap.docs[snap.docs.length - 1] || null, more: snap.docs.length === pageSize };
}
export async function fetchAllLog() {
  const all = [];
  let last = null, more = true;
  while (more) { const p = await fetchLog(500, last); all.push(...p.rows); last = p.last; more = p.more && !!last; }
  return all;
}

// A full copy of everything (partners): every record with its ID and times, deleted ones too,
// the settings, upcoming payments, roles and the whole change log. Enough to rebuild the system.
export async function backupData() {
  const iso = (ms) => (ms ? new Date(ms).toISOString() : null);
  const clean = (r) => {
    const x = { ...r };
    x.at = iso(r.atMs); x.edAt = r.edAtMs ? iso(r.edAtMs) : undefined;
    delete x.atMs; delete x.edAtMs; delete x.pending;
    return JSON.parse(JSON.stringify(x));
  };
  const out = { app: 'cloudywool-stock', made: new Date().toISOString(), by: S.email, config: { main: S.cfg, money: S.money } };
  for (const k of ['moves', 'sales', 'counts', 'purchases', 'bank', 'upcoming', 'roles']) out[k] = (S[k] || []).map(clean);
  out.log = (await fetchAllLog()).map(clean);
  return out;
}

// Loading the workbook into an empty system. Only used on the local test copy.
export async function importSeed(seed) {
  if (S.role !== 'partner') throw new Error('partners only');
  const ops = [];
  ops.push(['config', 'main', seed.config.main, false]);
  ops.push(['config', 'money', seed.config.money, false]);
  for (const col of ['purchases', 'moves', 'sales', 'counts', 'bank', 'upcoming']) {
    for (const r of seed[col] || []) ops.push([col, null, r, true]);
  }
  let n = 0;
  // small batches: the security rules check every field of every record, within a per-request limit
  const STEP = 6;
  for (let i = 0; i < ops.length; i += i < 2 ? 2 : STEP) {
    const b = writeBatch(db);
    const lr = logRef();
    let recs = 0;
    for (const [col, id, data, stamped] of ops.slice(i, i + (i < 2 ? 2 : STEP))) {
      const ref = id ? doc(db, col, id) : doc(collection(db, col));
      b.set(ref, stamped ? { ...data, by: S.email, byName: 'من ملف الإكسل', at: serverTimestamp(), t: Date.now(), logId: lr.id } : data);
      if (stamped) recs++;
      n++;
    }
    b.set(lr, logEntry('add', 'import', 'excel', `استيراد ملف الإكسل: ${(seed.purchases || []).length} مشتريات، ${(seed.moves || []).length} حركات، ${(seed.sales || []).length} مبيعات، رصيد افتتاحي (${recs})`));
    await b.commit();
  }
  return n;
}
export { doc, db };
