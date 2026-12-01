// Refaire : rejoue la dernière action du document Grist (comme F4 dans Google Sheets).
'use strict';
const btn = document.getElementById('btn');
const SYSTEM = /^(Calculate|UpdateCurrentTime|RespondToRequests)$/;
let rowId = null;

grist.ready({ requiredAccess: 'full' });
grist.onRecord(r => { rowId = r?.id ?? null; });

// Lecture seule de l'historique via l'API REST /sql, avec un jeton en lecture seule.
async function sql(query, args = []) {
  const { token, baseUrl } = await grist.docApi.getAccessToken({ readOnly: true });
  const res = await fetch(`${baseUrl}/sql?auth=${encodeURIComponent(token)}`, {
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

// Dernière action utilisateur, avec les étapes qui lui sont liées (ex. « Insérer colonne » = 2 étapes).
async function lastAction() {
  let b = await bundle('1');
  while (b && b.userActions.every(a => SYSTEM.test(a[0]))) b = await bundle('actionNum < ?', [b.actionNum]);
  if (!b) throw new Error('Aucune action à refaire');
  const group = [b];
  while (b.info[1].linkId) group.unshift(b = await bundle('actionNum = ?', [b.info[1].linkId]));
  return group;
}

const created = b => b.stored.flatMap(([, [type, table, ids]]) =>
  /AddRecord$/.test(type) ? [].concat(ids).map(id => [table, id]) : []);

async function repeat() {
  const group = await lastAction();
  const table = await grist.getSelectedTableId();
  const ids = new Map();
  let linkId;
  for (const b of group) {
    const actions = b.userActions.map(a => {
      // Les ids créés par une étape précédente sont remplacés par ceux créés par le rejeu.
      a = JSON.parse(JSON.stringify(a), (k, v) => typeof v === 'number' && ids.has(v) && !/Pos$|manualSort/.test(k) ? ids.get(v) : v);
      // Modifier/supprimer une ligne de la table du widget : s'applique à la ligne sélectionnée.
      if (rowId && a[1] === table && /^(Bulk)?(Update|Remove)Record$/.test(a[0]) && [].concat(a[2]).length === 1) {
        a[2] = Array.isArray(a[2]) ? [rowId] : rowId;
      }
      return a;
    });
    const res = await grist.docApi.applyUserActions(actions, { linkId });
    if (!res.isModification) continue;
    if (group.length > 1) {
      const fresh = created(await bundle('actionNum = ?', [res.actionNum]));
      created(b).forEach(([t, id], i) => fresh[i]?.[0] === t && ids.set(id, fresh[i][1]));
    }
    linkId = res.actionNum;
  }
}

async function run() {
  btn.disabled = true;
  try { await repeat(); btn.textContent = '↻ Refaire'; }
  catch (e) { btn.textContent = `⚠ ${e.message}`; console.error(e); }
  finally { btn.disabled = false; btn.focus(); }
}

btn.addEventListener('click', run);
addEventListener('keydown', e => { if (e.key === 'F4') { e.preventDefault(); run(); } });
