// Refaire : rejoue la dernière action du document Grist (comme F4 dans Google Sheets).
// Déclencheurs : Ctrl+; dans une cellule (la date insérée est aussitôt annulée), ou clic sur le widget.
'use strict';
const btn = document.getElementById('btn');
const SYSTEM = /^(Calculate|UpdateCurrentTime|RespondToRequests)$/;
let rowId = null, seen = 0, busy = false, token;

grist.ready({ requiredAccess: 'full' });
grist.onRecord(r => { rowId = r?.id ?? null; });

// Lecture seule de l'historique via l'API REST /sql, avec un jeton en lecture seule.
async function sql(query, args = []) {
  if (!token || Date.now() > token.expires) {
    const t = await grist.docApi.getAccessToken({ readOnly: true });
    token = { ...t, expires: Date.now() + t.ttlMsecs - 30e3 };
  }
  const res = await fetch(`${token.baseUrl}/sql?auth=${encodeURIComponent(token.token)}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql: query, args }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error);
  return json.records.map(r => r.fields);
}

// Décodeur minimal du format « marshal » dans lequel Grist stocke ses actions.
function unmarshal(hex) {
  const bytes = Uint8Array.from(hex.match(/../g) || [], h => parseInt(h, 16));
  const v = new DataView(bytes.buffer), td = new TextDecoder();
  let i = 0;
  const i32 = () => (i += 4, v.getInt32(i - 4, true));
  const read = () => {
    const c = String.fromCharCode(bytes[i++] & 0x7f);
    switch (c) {
      case '0': case 'N': return null;
      case 'F': return false;
      case 'T': return true;
      case 'i': return i32();
      case 'I': return (i += 8, Number(v.getBigInt64(i - 8, true)));
      case 'g': return (i += 8, v.getFloat64(i - 8, true));
      case 's': case 'u': { const n = i32(); return td.decode(bytes.subarray(i, i += n)); }
      case '[': case '(': return Array.from({ length: i32() }, read);
      case '{': { const o = {}; for (let k; (k = read()) !== null;) o[k] = read(); return o; }
      default: throw new Error(`Format d'action inconnu (${c})`);
    }
  };
  return read();
}

async function bundle(where, args) {
  const [row] = await sql(`SELECT hex(body) AS b FROM _gristsys_ActionHistory WHERE ${where} ORDER BY actionNum DESC LIMIT 1`, args);
  return row && unmarshal(row.b);
}

// Ctrl+; écrit la date du jour dans une seule cellule : on y lit la table, la ligne et la colonne visées.
function trigger(b) {
  const [a, ...more] = b.userActions;
  const cols = Object.keys(a?.[3] || {});
  if (more.length || !/^(Bulk)?UpdateRecord$/.test(a[0]) || [].concat(a[2]).length !== 1 || cols.length !== 1) return null;
  const v = [].concat(a[3][cols[0]])[0], now = new Date();
  const today = [new Date(now - now.getTimezoneOffset() * 6e4), now].map(d => d.toISOString().slice(0, 10));
  const isToday = today.includes(v) || (typeof v === 'number' && v % 86400 === 0 && Math.abs(v * 1e3 - now) < 1.5 * 864e5);
  return isToday ? { table: a[1], row: [].concat(a[2])[0], col: cols[0] } : null;
}

// Dernière action utilisateur avant `before`, avec ses étapes liées (ex. « Insérer colonne » = 2 étapes).
async function lastAction(before) {
  let b = await bundle('actionNum < ?', [before]);
  for (;;) {
    while (b && b.userActions.every(a => SYSTEM.test(a[0]))) b = await bundle('actionNum < ?', [b.actionNum]);
    if (!b) throw new Error('Aucune action à refaire');
    const group = [b];
    while (b.info[1].linkId) group.unshift(b = await bundle('actionNum = ?', [b.info[1].linkId]));
    const rest = trigger(group[0]) ? group.slice(2) : group;   // saute « Ctrl+; » et son annulation
    if (rest.length) return rest;
    b = await bundle('actionNum < ?', [group[0].actionNum]);
  }
}

const created = b => b.stored.flatMap(([, [type, table, ids]]) =>
  /AddRecord$/.test(type) ? [].concat(ids).map(id => [table, id]) : []);

// Adapte une action à la cible : ligne (et colonne si connue) de la même table.
function adapt(a, t, colRef) {
  const [type, table, id] = a;
  const one = [].concat(id).length === 1, put = x => Array.isArray(id) ? [x] : x;
  if (table === t.table && t.row && one && /^(Bulk)?(Update|Remove)Record$/.test(type)) {
    a[2] = put(t.row);
    const keys = Object.keys(a[3] || {});
    if (t.col && keys.length === 1) a[3] = { [t.col]: a[3][keys[0]] };
  } else if (table === t.table && t.col && /^(Modify|Remove|Rename)Column$/.test(type)) {
    a[2] = t.col;
  } else if (table === '_grist_Tables_column' && colRef && one && /^(Bulk)?UpdateRecord$/.test(type)) {
    a[2] = put(colRef);   // format, type… d'une colonne : appliqué à la colonne visée
  }
  return a;
}

async function repeat(group, t, linkId) {
  const [col] = t.col ? await sql('SELECT c.id FROM _grist_Tables_column c JOIN _grist_Tables t ON t.id = c.parentId WHERE t.tableId = ? AND c.colId = ?', [t.table, t.col]) : [];
  const ids = new Map();
  for (const b of group) {
    const actions = b.userActions.map(a => adapt(
      // Les ids créés par une étape précédente sont remplacés par ceux créés par le rejeu.
      JSON.parse(JSON.stringify(a), (k, v) => typeof v === 'number' && ids.has(v) && !/Pos$|manualSort/.test(k) ? ids.get(v) : v),
      t, col?.id));
    const res = await grist.docApi.applyUserActions(actions, { linkId });
    if (!res.isModification) continue;
    if (group.length > 1) {
      const fresh = created(await bundle('actionNum = ?', [res.actionNum]));
      created(b).forEach(([tb, id], i) => fresh[i]?.[0] === tb && ids.set(id, fresh[i][1]));
    }
    linkId = res.actionNum;
  }
}

async function run(trig) {
  if (busy) return;
  busy = btn.disabled = true;
  try {
    let linkId, t = trig && trigger(trig);
    if (t) linkId = (await grist.docApi.applyUserActions(trig.undo.slice().reverse(), { linkId: trig.actionNum })).actionNum;
    else t = { table: await grist.getSelectedTableId(), row: rowId };
    await repeat(await lastAction(trig ? trig.actionNum : 1e15), t, linkId);
    btn.textContent = '↻ Refaire';
  } catch (e) { btn.textContent = `⚠ ${e.message}`; console.error(e); }
  finally {
    [{ n: seen }] = await sql('SELECT max(actionNum) AS n FROM _gristsys_ActionHistory').catch(() => [{ n: seen }]);
    busy = btn.disabled = false;
  }
}

// Surveille l'historique : à chaque nouvelle action, vérifie si c'est un Ctrl+;.
async function poll() {
  if (busy) return;
  const [{ n }] = await sql('SELECT max(actionNum) AS n FROM _gristsys_ActionHistory');
  if (seen && n > seen && !busy) {
    const b = await bundle('actionNum = ?', [n]);
    if (trigger(b)) return run(b);
  }
  seen = n;
}
setInterval(() => poll().catch(console.error), 1000);
grist.on('message', m => m.dataChange && poll().catch(console.error));

btn.addEventListener('click', () => run().then(() => btn.focus()));
addEventListener('keydown', e => { if (e.key === 'F4') { e.preventDefault(); btn.click(); } });
