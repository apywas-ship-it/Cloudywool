// Live data from Firestore, the signed-in person's role, and every write (with its log entry).
import {
  doc, collection, onSnapshot, getDocFromServer, getDocFromCache, writeBatch, serverTimestamp,
  query, orderBy, limit, setDoc, deleteDoc,
} from 'firebase/firestore';
import { db } from './fb.js';

export const S = {
  user: null, email: '', name: '', role: null,
  cfg: null, money: null,
  moves: [], sales: [], counts: [], purchases: [], bank: [], upcoming: [], log: [], roles: [],
  loaded: new Set(), online: navigator.onLine, pending: 0,
};
const listeners = new Set();
export const onChange = (fn) => (listeners.add(fn), () => listeners.delete(fn));
// Redraw once per burst of updates. rAF pauses while a page is in the background, so a timer backs it up.
let raf = 0, tmr = 0;
function emit(what) {
  if (raf || tmr) return;
  const run = () => { cancelAnimationFrame(raf); clearTimeout(tmr); raf = 0; tmr = 0; for (const fn of listeners) fn(what); };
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
  return x;
};

// The rules decide the role: partners can read config/money, the helper only config/main.
async function canRead(path) {
  try { await getDocFromServer(doc(db, path)); return true; }
  catch (e) {
    if (e.code === 'permission-denied') return false;
    try { await getDocFromCache(doc(db, path)); return true; } catch (e2) { throw e; }
  }
}
export async function detectRole(user) {
  const key = 'cw-role-' + user.uid;
  try {
    const role = (await canRead('config/money')) ? 'partner' : (await canRead('config/main')) ? 'helper' : null;
    if (role) localStorage.setItem(key, role); else localStorage.removeItem(key);
    return role;
  } catch (e) {
    const cached = localStorage.getItem(key); // offline: use the last known role
    if (cached) return cached;
    throw e;
  }
}

let unsubs = [];
export function startData(user, role) {
  stopData();
  S.user = user; S.email = (user.email || '').toLowerCase(); S.name = user.displayName || S.email.split('@')[0];
  S.role = role; S.loaded = new Set();
  const want = ['cfg', 'moves', 'sales', 'counts'];
  if (role === 'partner') want.push('money', 'purchases', 'bank', 'upcoming', 'log', 'roles');
  S.want = want;
  const done = (k) => { S.loaded.add(k); emit(k); };
  const fail = (k) => (e) => { console.error(k, e); S.loaded.add(k); S.error = e; emit(k); };
  unsubs.push(onSnapshot(doc(db, 'config/main'), (d) => { S.cfg = d.exists() ? d.data() : null; done('cfg'); }, fail('cfg')));
  for (const k of ['moves', 'sales', 'counts']) {
    unsubs.push(onSnapshot(collection(db, k), { includeMetadataChanges: true }, (snap) => {
      S[k] = snap.docs.map(toRec);
      S.pendingWrites = snap.metadata.hasPendingWrites;
      done(k);
    }, fail(k)));
  }
  if (role === 'partner') {
    unsubs.push(onSnapshot(doc(db, 'config/money'), (d) => { S.money = d.exists() ? d.data() : null; done('money'); }, fail('money')));
    for (const k of ['purchases', 'bank', 'upcoming', 'roles']) {
      unsubs.push(onSnapshot(collection(db, k), (snap) => { S[k] = snap.docs.map(toRec); done(k); }, fail(k)));
    }
    unsubs.push(onSnapshot(query(collection(db, 'log'), orderBy('at', 'desc'), limit(400)), (snap) => { S.log = snap.docs.map(toRec); done('log'); }, fail('log')));
  }
}
export function stopData() {
  for (const u of unsubs) try { u(); } catch (e) { /* ignore */ }
  unsubs = [];
  Object.assign(S, { user: null, role: null, cfg: null, money: null, moves: [], sales: [], counts: [], purchases: [], bank: [], upcoming: [], log: [], roles: [] });
}
export const ready = () => (S.want || []).every((k) => S.loaded.has(k));

// ---------- writes ----------
const stamp = () => ({ by: S.email, byName: S.name, at: serverTimestamp() });
const edStamp = () => ({ edBy: S.email, edByName: S.name, edAt: serverTimestamp() });
const logRef = () => doc(collection(db, 'log'));
const logEntry = (act, col, ref, text) => ({ act, col, ref, text: String(text || '').slice(0, 400), ...stamp() });

// Commit without waiting for the server when offline: Firestore sends it when the signal is back.
function commit(batch) {
  S.pending++; emit('pending');
  const p = batch.commit().finally(() => { S.pending--; emit('pending'); });
  return p;
}
export const newId = (col) => doc(collection(db, col)).id;

export function addRec(col, data, text, extra = []) {
  const ref = data.__id ? doc(db, col, data.__id) : doc(collection(db, col));
  delete data.__id;
  const b = writeBatch(db);
  b.set(ref, { ...data, ...stamp() });
  for (const [c, d] of extra) b.set(doc(db, c, d.__id || newId(c)), { ...strip(d), ...stamp() });
  b.set(logRef(), logEntry('add', col, ref.id, text));
  return { id: ref.id, done: commit(b) };
}
const strip = (d) => { const x = { ...d }; delete x.__id; return x; };

export function editRec(col, id, patch, text, { delMoves = [], addMoves = [] } = {}) {
  const b = writeBatch(db);
  b.update(doc(db, col, id), { ...patch, ...edStamp() });
  for (const mid of delMoves) b.update(doc(db, 'moves', mid), { del: true, ...edStamp() });
  for (const m of addMoves) b.set(doc(db, 'moves', m.__id || newId('moves')), { ...strip(m), ...stamp() });
  b.set(logRef(), logEntry('edit', col, id, text));
  return { id, done: commit(b) };
}

export function delRec(col, id, text, { delMoves = [] } = {}) {
  const b = writeBatch(db);
  b.update(doc(db, col, id), { del: true, ...edStamp() });
  for (const mid of delMoves) b.update(doc(db, 'moves', mid), { del: true, ...edStamp() });
  b.set(logRef(), logEntry('del', col, id, text));
  return { id, done: commit(b) };
}

export function saveConfig(name, data, text) {
  const b = writeBatch(db);
  b.set(doc(db, 'config', name), data);
  b.set(logRef(), logEntry('edit', 'config', name, text));
  return { done: commit(b) };
}

export function setRole(email, role) {
  const e = email.trim().toLowerCase();
  const b = writeBatch(db);
  b.set(doc(db, 'roles', e), { role, by: S.email, at: serverTimestamp() });
  b.set(logRef(), logEntry('edit', 'roles', e, `صلاحية ${e}: ${role === 'partner' ? 'شريك' : 'مساعد'}`));
  return { done: commit(b) };
}
export function removeRole(email) {
  const b = writeBatch(db);
  b.delete(doc(db, 'roles', email));
  b.set(logRef(), logEntry('del', 'roles', email, `حذف صلاحية ${email}`));
  return { done: commit(b) };
}

// One-time import of the Excel workbook (partners only). Runs in batches of up to 450 writes.
export async function importSeed(seed) {
  if (S.role !== 'partner') throw new Error('partners only');
  const ops = [];
  ops.push(['config', 'main', seed.config.main, false]);
  ops.push(['config', 'money', seed.config.money, false]);
  for (const col of ['purchases', 'moves', 'sales', 'counts', 'bank', 'upcoming']) {
    for (const r of seed[col] || []) ops.push([col, null, r, true]);
  }
  let n = 0;
  for (let i = 0; i < ops.length; i += 450) {
    const b = writeBatch(db);
    for (const [col, id, data, stamped] of ops.slice(i, i + 450)) {
      const ref = id ? doc(db, col, id) : doc(collection(db, col));
      b.set(ref, stamped ? { ...data, by: S.email, byName: 'من ملف الإكسل', at: serverTimestamp() } : data);
      n++;
    }
    await b.commit();
  }
  const b = writeBatch(db);
  b.set(logRef(), logEntry('add', 'import', 'excel', `استيراد ملف الإكسل: ${(seed.purchases || []).length} مشتريات، ${(seed.moves || []).length} حركات، ${(seed.sales || []).length} مبيعات، رصيد افتتاحي`));
  await b.commit();
  return n;
}
export { setDoc, deleteDoc, doc, db };
