// ============================================================
// Eigentümer-Ansicht: Anmelden, Belege ansehen, herunterladen
// ============================================================

const inhalt = document.getElementById('inhalt');
const wer = document.getElementById('wer');
document.getElementById('titel').textContent = PORTAL_NAME;
document.title = PORTAL_NAME;

let zustand = { stwegs: [], stweg: null, jahre: [], jahr: null, belege: [] };

start();

async function start() {
  if (!istKonfiguriert()) {
    inhalt.replaceChildren(el('div', { class: 'karte schmal' },
      el('h2', {}, 'Noch nicht eingerichtet'),
      el('p', {}, 'Trage in config.js die Supabase-Adresse und den öffentlichen Schlüssel ein (siehe README).')));
    return;
  }
  const { data: { session } } = await sb.auth.getSession();
  if (session) zeigePortal(session); else zeigeLogin();

  sb.auth.onAuthStateChange((ereignis, s) => {
    if (ereignis === 'SIGNED_IN' && s && !zustand.geladen) zeigePortal(s);
  });
}

// ---------- Anmeldung per Mail-Link -------------------------

function zeigeLogin() {
  wer.replaceChildren();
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
    el('p', {}, 'Die Belege Ihrer Stockwerkeigentümergemeinschaft – jederzeit abrufbar.'),
    form,
    el('p', { class: 'hinweis' }, 'Sie erhalten einen Link per E-Mail. Ein Passwort ist nicht nötig. Verwenden Sie die Adresse, die bei der Verwaltung hinterlegt ist.')));
}

// ---------- Portal nach dem Anmelden ------------------------

async function zeigePortal(session) {
  zustand.geladen = true;
  // Link-Reste (#access_token=…) aus der Adresszeile entfernen
  if (location.hash) history.replaceState(null, '', location.pathname);

  const { data: admin } = await sb.from('admin').select('email').maybeSingle();
  wer.replaceChildren(...[
    session.user.email,
    admin ? el('a', { href: 'admin.html', class: 'knopf zweit klein' }, 'Verwaltung') : null,
    el('button', { class: 'zweit klein', onclick: meldeAb }, 'Abmelden')].filter(Boolean));

  const { data: stwegs, error } = await sb.from('stweg').select('id, name, adresse').order('name');
  if (error) return fehler(error);
  zustand.stwegs = stwegs;

  if (!stwegs.length) {
    inhalt.replaceChildren(el('div', { class: 'karte' },
      el('h2', {}, 'Kein Zugriff'),
      el('p', {}, 'Für diese E-Mail-Adresse sind keine Belege freigegeben. Bitte wenden Sie sich an die Verwaltung.')));
    return;
  }
  await waehleStweg(stwegs[0].id);
}

async function waehleStweg(id) {
  zustand.stweg = zustand.stwegs.find(s => s.id === id);
  const { data, error } = await sb.from('beleg').select('jahr').eq('stweg_id', id);
  if (error) return fehler(error);
  zustand.jahre = [...new Set(data.map(b => b.jahr))].sort((a, b) => b - a);
  zustand.jahr = zustand.jahre[0] ?? null;
  await ladeBelege();
}

async function ladeBelege() {
  zustand.belege = [];
  if (zustand.jahr != null) {
    const { data, error } = await sb.from('beleg')
      .select('id, kreditor, nummer, datei_pfad, hochgeladen')
      .eq('stweg_id', zustand.stweg.id).eq('jahr', zustand.jahr);
    if (error) return fehler(error);
    zustand.belege = data.sort(belegSortierung);
  }
  zeichne();
}

function zeichne() {
  const { stwegs, stweg, jahre, jahr, belege } = zustand;
  const karten = [];

  if (stwegs.length > 1) {
    const auswahl = el('select', { onchange: e => waehleStweg(Number(e.target.value)) },
      stwegs.map(s => el('option', { value: s.id, selected: s.id === stweg.id }, s.name)));
    karten.push(el('div', { class: 'karte' }, el('h2', {}, 'Gemeinschaft'), auswahl));
  }

  const kopf = el('div', { class: 'karte' },
    el('h2', {}, 'Belege'),
    el('p', {}, el('strong', {}, stweg.name), stweg.adresse ? ` · ${stweg.adresse}` : ''));

  if (!jahre.length) {
    kopf.append(el('p', { class: 'hinweis' }, 'Es sind noch keine Belege vorhanden.'));
    karten.push(kopf);
  } else {
    kopf.append(
      el('div', { class: 'tabs' }, jahre.map(j => el('button', {
        class: j === jahr ? 'aktiv' : '',
        onclick: () => { zustand.jahr = j; ladeBelege(); }
      }, `Geschäftsjahr ${j}`))),
      el('div', { class: 'zeile' },
        el('p', { style: 'margin:0' }, `${belege.length} Belege · Geschäftsjahr ${jahr}`),
        el('button', { class: 'zweit', onclick: e => sammelPdf(e.target) }, `Alle ${belege.length} Belege als ein PDF`)),
      el('ul', { class: 'liste' }, belege.map(b => el('li', {},
        el('span', { class: 'pdf' }, 'PDF'),
        el('span', { class: 'name' }, belegName(b)),
        el('button', { class: 'zweit klein', onclick: () => herunterladen(b) }, 'Herunterladen')))),
      el('p', { class: 'hinweis' }, 'Rechnungen und Belege der Gemeinschaft, sortiert nach Kreditor. Die Belege sind vertraulich zu behandeln.'));
    karten.push(kopf);
  }
  inhalt.replaceChildren(...karten);
}

// ---------- Download ----------------------------------------

async function herunterladen(b) {
  const { data, error } = await sb.storage.from('belege')
    .createSignedUrl(b.datei_pfad, 60, { download: belegName(b) + '.pdf' });
  if (error) return alert('Download nicht möglich: ' + error.message);
  location.href = data.signedUrl;
}

// Alle Belege eines Jahres zu einem PDF mit Verzeichnis zusammenfügen
async function sammelPdf(knopf) {
  const { stweg, jahr, belege } = zustand;
  const text = knopf.textContent;
  knopf.disabled = true;
  try {
    const { PDFDocument, StandardFonts, rgb } = PDFLib;
    const gesamt = await PDFDocument.create();
    const schrift = await gesamt.embedFont(StandardFonts.Helvetica);
    const fett = await gesamt.embedFont(StandardFonts.HelveticaBold);

    // 1. Alle Belege laden
    const teile = [];
    for (const [i, b] of belege.entries()) {
      knopf.textContent = `Lade Beleg ${i + 1} von ${belege.length} …`;
      const { data, error } = await sb.storage.from('belege').download(b.datei_pfad);
      if (error) throw error;
      const doc = await PDFDocument.load(await data.arrayBuffer(), { ignoreEncryption: true });
      teile.push({ b, doc });
    }

    // 2. Verzeichnis-Seiten vorne (A4, ca. 38 Zeilen pro Seite)
    const proSeite = 38;
    const verzeichnisSeiten = Math.max(1, Math.ceil(teile.length / proSeite));
    let seite = verzeichnisSeiten + 1;
    const eintraege = teile.map(t => {
      const e = { name: belegName(t.b), seite };
      seite += t.doc.getPageCount();
      return e;
    });

    // Helvetica kann nur WinAnsi-Zeichen; alles andere ersetzen
    const sauber = s => s.replace(/[^\x20-\x7E\u00A0-\u00FF]/g, '?');

    for (let s = 0; s < verzeichnisSeiten; s++) {
      const p = gesamt.addPage([595.28, 841.89]);
      let y = 790;
      if (s === 0) {
        p.drawText(sauber(`Belegverzeichnis ${stweg.name}`), { x: 50, y, size: 16, font: fett });
        y -= 22;
        p.drawText(sauber(`Geschäftsjahr ${jahr} · ${teile.length} Belege · erstellt ${new Date().toLocaleDateString('de-CH')}`),
          { x: 50, y, size: 10, font: schrift, color: rgb(.35, .4, .45) });
        y -= 30;
      }
      for (const e of eintraege.slice(s * proSeite, (s + 1) * proSeite)) {
        p.drawText(sauber(e.name).slice(0, 80), { x: 50, y, size: 10, font: schrift });
        p.drawText(`Seite ${e.seite}`, { x: 480, y, size: 10, font: schrift });
        y -= 18;
      }
    }

    // 3. Belege anhängen
    for (const t of teile) {
      const seiten = await gesamt.copyPages(t.doc, t.doc.getPageIndices());
      seiten.forEach(p => gesamt.addPage(p));
    }

    knopf.textContent = 'PDF wird erstellt …';
    const blob = new Blob([await gesamt.save()], { type: 'application/pdf' });
    const a = el('a', { href: URL.createObjectURL(blob), download: `Belege ${stweg.name} ${jahr}.pdf` });
    document.body.append(a); a.click(); a.remove();
  } catch (e) {
    alert('Das Sammel-PDF konnte nicht erstellt werden: ' + (e.message || e));
  } finally {
    knopf.disabled = false;
    knopf.textContent = text;
  }
}

function fehler(error) {
  inhalt.replaceChildren(el('div', { class: 'karte' },
    el('h2', {}, 'Fehler'), el('p', {}, error.message || String(error))));
}
