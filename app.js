// ============================================================
// Rahmen: Anmeldung, Rollen erkennen, zwischen Ansichten wechseln
// Ansichten: dokumente.js (Meine Dokumente), verwaltung.js, admin.js
// ============================================================

const inhalt = document.getElementById('inhalt');
const wer = document.getElementById('wer');
const nav = document.getElementById('ansichten');
document.getElementById('titel').textContent = PORTAL_NAME;
document.title = PORTAL_NAME;

// Was die angemeldete Person darf
const ich = {
  email: '',
  admin: false,
  lese: [],        // [{ objekt, rolle, von, bis }] als Eigentümer oder Mieter
  verwaltet: [],   // [objekt] als Verwalter (Admin: alle Objekte)
  ansicht: null
};

const ANSICHTEN = {
  dokumente:  { titel: 'Meine Dokumente', zeige: zeigeDokumente },
  verwaltung: { titel: 'Verwaltung',      zeige: zeigeVerwaltung },
  admin:      { titel: 'Admin',           zeige: zeigeAdmin }
};

let gestartet = false;
start();

async function start() {
  if (!istKonfiguriert()) {
    inhalt.replaceChildren(el('div', { class: 'karte schmal' },
      el('h2', {}, 'Noch nicht eingerichtet'),
      el('p', {}, 'Trage in config.js die Supabase-Adresse und den öffentlichen Schlüssel ein (siehe README).')));
    return;
  }
  const { data: { session } } = await sb.auth.getSession();
  if (session) starteSitzung(session); else zeigeLogin();
  sb.auth.onAuthStateChange((ereignis, s) => {
    if (ereignis === 'SIGNED_IN' && s) starteSitzung(s);
  });
}

// ---------- Anmeldung per Mail-Link -------------------------

function zeigeLogin() {
  wer.replaceChildren();
  nav.replaceChildren();
  const email = el('input', { type: 'email', required: true, autocomplete: 'email', placeholder: 'name@beispiel.ch' });
  const knopf = el('button', { type: 'submit' }, 'Anmeldelink senden');
  const meldung = el('div');

  const form = el('form', {
    onsubmit: async (e) => {
      e.preventDefault();
      knopf.disabled = true;
      const { error } = await sb.auth.signInWithOtp({
        email: email.value.trim(),
        options: { emailRedirectTo: location.origin + location.pathname }
      });
      knopf.disabled = false;
      meldung.className = 'meldung ' + (error ? 'fehler' : 'ok');
      meldung.textContent = error
        ? 'Das hat nicht geklappt: ' + error.message
        : 'Falls diese Adresse hinterlegt ist, erhalten Sie in Kürze eine E-Mail mit Ihrem Anmeldelink. Bitte auch den Spam-Ordner prüfen.';
    }
  }, el('label', {}, 'E-Mail-Adresse'), email, el('p'), knopf, meldung);

  inhalt.replaceChildren(el('div', { class: 'karte schmal' },
    el('h2', {}, 'Anmelden'),
    el('p', {}, 'Ihre Belege – jederzeit abrufbar.'),
    form,
    el('p', { class: 'hinweis' }, 'Sie erhalten einen Link per E-Mail. Ein Passwort ist nicht nötig. Verwenden Sie die Adresse, die bei der Verwaltung hinterlegt ist.')));
}

// ---------- Nach dem Anmelden: Rollen laden ------------------

async function starteSitzung(session) {
  if (gestartet) return;
  gestartet = true;
  if (location.hash.includes('access_token')) history.replaceState(null, '', location.pathname);

  ich.email = (session.user.email || '').toLowerCase();
  inhalt.replaceChildren(el('p', { class: 'hinweis' }, 'Wird geladen …'));
  try {
    await ladeRollen();
  } catch (e) {
    zeichneKopf([]);
    return zeigeFehler(e);
  }

  const moeglich = verfuegbareAnsichten();
  if (!moeglich.length) {
    zeichneKopf([]);
    inhalt.replaceChildren(el('div', { class: 'karte' },
      el('h2', {}, 'Kein Zugriff'),
      el('p', {}, 'Für diese E-Mail-Adresse sind keine Dokumente freigegeben. Bitte wenden Sie sich an die Verwaltung.')));
    return;
  }
  let gemerkt = null;
  try { gemerkt = sessionStorage.getItem('ansicht'); } catch { /* egal */ }
  wechsleAnsicht(moeglich.includes(gemerkt) ? gemerkt : moeglich[0]);
}

async function ladeRollen() {
  const { data: admin } = await sb.from('admin').select('email').maybeSingle();
  ich.admin = !!admin;

  // Eigene Person: Admins und Verwalter sehen mehrere, darum nach E-Mail filtern
  const { data: personen, error: e1 } = await sb.from('person').select('id, email');
  if (e1) throw e1;
  const person = personen.find(p => p.email.toLowerCase() === ich.email);

  let zuordnungen = [];
  if (person) {
    const { data, error } = await sb.from('zuordnung')
      .select('rolle, von, bis, objekt:objekt_id (id, typ, name)')
      .eq('person_id', person.id).eq('aktiv', true);
    if (error) throw error;
    zuordnungen = data.filter(z => z.objekt);
  }
  const nachName = (a, b) => a.name.localeCompare(b.name, 'de-CH');

  ich.lese = zuordnungen.filter(z => z.rolle !== 'verwalter')
    .sort((a, b) => nachName(a.objekt, b.objekt));

  if (ich.admin) {
    const { data, error } = await sb.from('objekt').select('id, typ, name');
    if (error) throw error;
    ich.verwaltet = data.sort(nachName);
  } else {
    ich.verwaltet = zuordnungen.filter(z => z.rolle === 'verwalter').map(z => z.objekt).sort(nachName);
  }
}

function verfuegbareAnsichten() {
  const a = [];
  if (ich.lese.length) a.push('dokumente');
  if (ich.verwaltet.length || ich.admin) a.push('verwaltung');
  if (ich.admin) a.push('admin');
  return a;
}

function zeichneKopf(moeglich) {
  nav.replaceChildren(...(moeglich.length > 1 ? moeglich.map(k => el('button', {
    class: k === ich.ansicht ? 'aktiv' : '',
    onclick: () => wechsleAnsicht(k)
  }, ANSICHTEN[k].titel)) : []));
  wer.replaceChildren(el('span', { class: 'email' }, ich.email),
    el('button', { class: 'zweit klein', onclick: meldeAb }, 'Abmelden'));
}

async function wechsleAnsicht(k) {
  ich.ansicht = k;
  try { sessionStorage.setItem('ansicht', k); } catch { /* egal */ }
  zeichneKopf(verfuegbareAnsichten());
  inhalt.replaceChildren(el('p', { class: 'hinweis' }, 'Wird geladen …'));
  try {
    await ANSICHTEN[k].zeige(inhalt);
  } catch (e) {
    zeigeFehler(e);
  }
}

// Nach Änderungen im Admin (neue Objekte, Zuordnungen) Rollen neu laden
async function aktualisiereRollen() {
  await ladeRollen();
  zeichneKopf(verfuegbareAnsichten());
}

function zeigeFehler(error) {
  inhalt.replaceChildren(el('div', { class: 'karte' },
    el('h2', {}, 'Fehler'), el('p', {}, error?.message || String(error))));
}

// ---------- Gemeinsame Helfer für die Ansichten -------------

function meldung(ziel, text, ok = true) {
  ziel.replaceChildren(el('div', { class: 'meldung ' + (ok ? 'ok' : 'fehler') }, text));
}

function objektAuswahl(objekte, gewaehlt, beiWechsel, beschriftung = o => `${o.name} · ${TYPEN[o.typ]}`) {
  return el('select', { onchange: e => beiWechsel(Number(e.target.value)) },
    objekte.map(o => el('option', { value: o.id, selected: o.id === gewaehlt }, beschriftung(o))));
}

function pruefe({ error }) {
  if (error) throw error;
}
