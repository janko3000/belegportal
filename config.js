// ============================================================
// Verbindung zu Supabase
// Beide Werte findest du in Supabase unter
// Project Settings → API (bzw. "Data API" / "API Keys").
// Der "anon / publishable" Schlüssel ist öffentlich und darf hier stehen.
// Den "service_role / secret" Schlüssel NIE hier eintragen!
// ============================================================

const SUPABASE_URL = 'https://noaipfvgxmfjdrvttjjv.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_ukX35786GRZe3yIaObeLtg_cS6Vs5pJ';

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
  return new Date(iso).toLocaleDateString('de-CH');
}

function belegName(b) {
  return b.nummer ? `${b.kreditor} - ${b.nummer}` : b.kreditor;
}

// Natürliche Sortierung: Kreditor, dann Belegnummer (1002 vor 1010)
function belegSortierung(a, b) {
  return a.kreditor.localeCompare(b.kreditor, 'de-CH', { sensitivity: 'base' }) ||
    String(a.nummer ?? '').localeCompare(String(b.nummer ?? ''), 'de-CH', { numeric: true });
}

async function meldeAb() {
  await sb.auth.signOut();
  location.href = 'index.html';
}
