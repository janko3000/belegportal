// ============================================================
// Verbindung zu Supabase
// Beide Werte findest du in Supabase unter
// Project Settings → API (bzw. "Data API" / "API Keys").
// Der "anon / publishable" Schlüssel ist öffentlich und darf hier stehen.
// Den "service_role / secret" Schlüssel NIE hier eintragen!
// ============================================================

const SUPABASE_URL = 'https://noaipfvgxmfjdrvttjjv.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_ukX35786GRZe3yIaObeLtg_cS6Vs5pJ';

// Captcha (Cloudflare Turnstile): der öffentliche "Site Key".
// Leer = kein Captcha. Den "Secret Key" NIE hier eintragen, er gehört in Supabase.
const TURNSTILE_SITE_KEY = '0x4AAAAAAG7LQ97IGgYJ0LWO';

// Name, der oben im Portal angezeigt wird
const PORTAL_NAME = 'Belegportal';

// ------------------------------------------------------------
const sb = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

function istKonfiguriert() {
  return !SUPABASE_URL.includes('DEIN-PROJEKT') && !SUPABASE_ANON_KEY.includes('DEIN-');
}

// Kleine Helfer, die beide Seiten brauchen
function el(tag, attrs = {}, ...kinder) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kinder.flat()) {
    if (k == null || k === false) continue;
    e.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
  return e;
}

function datum(iso) {
  return iso ? new Date(iso).toLocaleDateString('de-CH') : '';
}

function dokName(d) {
  return d.nummer ? `${d.bezeichnung} - ${d.nummer}` : d.bezeichnung;
}

// Natürliche Sortierung: Bezeichnung, dann Nummer (1002 vor 1010)
function dokSortierung(a, b) {
  return a.bezeichnung.localeCompare(b.bezeichnung, 'de-CH', { sensitivity: 'base' }) ||
    String(a.nummer ?? '').localeCompare(String(b.nummer ?? ''), 'de-CH', { numeric: true });
}

const TYPEN = { stweg: 'STWEG', mietwohnung: 'Mietwohnung' };
const ROLLEN = { verwalter: 'Verwalter', eigentuemer: 'Eigentümer', mieter: 'Mieter' };
// In einer STWEG gehört jedem nur seine Wohnung, darum dort «Stockwerkeigentümer»
function rolleName(rolle, typ) {
  return rolle === 'eigentuemer' && typ === 'stweg' ? 'Stockwerkeigentümer' : ROLLEN[rolle];
}
const BUCKET = 'dokumente';

async function meldeAb() {
  await sb.auth.signOut();
  location.href = 'index.html';
}
