// ============================================================
// Verwaltung: Gemeinschaften, Eigentümer und Belege pflegen
// ============================================================

const inhalt = document.getElementById('inhalt');
const wer = document.getElementById('wer');
document.title = 'Verwaltung · ' + PORTAL_NAME;

const zustand = { stwegs: [], stwegId: null, jahr: new Date().getFullYear() };
const bereich = { stweg: el('div'), eigentuemer: el('div'), upload: el('div'), belege: el('div') };

start();

async function start() {
  if (!istKonfiguriert()) return (inhalt.textContent = 'Bitte zuerst config.js ausfüllen (siehe README).');
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return (location.href = 'index.html');

  const { data: admin } = await sb.from('admin').select('email').maybeSingle();
  wer.replaceChildren(session.user.email,
    el('a', { href: 'index.html', class: 'knopf zweit klein' }, 'Eigentümer-Ansicht'),
    el('button', { class: 'zweit klein', onclick: meldeAb }, 'Abmelden'));

  if (!admin) {
    inhalt.replaceChildren(el('div', { class: 'karte' }, el('h2', {}, 'Kein Zugriff'),
      el('p', {}, 'Diese Adresse ist nicht als Verwaltung eingetragen.')));
    return;
  }
  inhalt.replaceChildren(bereich.stweg, bereich.eigentuemer, bereich.upload, bereich.belege);
  await ladeStwegs();
}

function meldung(ziel, text, ok = true) {
  ziel.replaceChildren(el('div', { class: 'meldung ' + (ok ? 'ok' : 'fehler') }, text));
}

// ---------- Gemeinschaften ----------------------------------

async function ladeStwegs() {
  const { data, error } = await sb.from('stweg').select('id, name, adresse').order('name');
  if (error) return alert(error.message);
  zustand.stwegs = data;
  if (!data.some(s => s.id === zustand.stwegId)) zustand.stwegId = data[0]?.id ?? null;
  zeichneStwegs();
  zeichneEigentuemer();
  zeichneUpload();
  zeichneBelege();
}

function stwegAuswahl() {
  return el('select', {
    onchange: e => { zustand.stwegId = Number(e.target.value); zeichneEigentuemer(); zeichneUpload(); zeichneBelege(); }
  }, zustand.stwegs.map(s => el('option', { value: s.id, selected: s.id === zustand.stwegId }, s.name)));
}

function zeichneStwegs() {
  const name = el('input', { required: true, placeholder: 'z. B. STWEG Musterweg 12' });
  const adresse = el('input', { placeholder: 'Musterweg 12, 8000 Zürich' });
  const info = el('div');
  bereich.stweg.replaceChildren(el('div', { class: 'karte' },
    el('h2', {}, 'Gemeinschaften (STWEG)'),
    el('ul', { class: 'liste' }, zustand.stwegs.map(s => el('li', {},
      el('span', { class: 'name' }, s.name, el('br'), el('span', { class: 'klein-text' }, s.adresse || ''))))),
    el('form', {
      onsubmit: async e => {
        e.preventDefault();
        const { error } = await sb.from('stweg').insert({ name: name.value.trim(), adresse: adresse.value.trim() || null });
        if (error) return meldung(info, error.message, false);
        await ladeStwegs();
      }
    }, el('div', { class: 'zeile' },
      el('div', {}, el('label', {}, 'Name'), name),
      el('div', {}, el('label', {}, 'Adresse'), adresse),
      el('button', { type: 'submit' }, 'Hinzufügen'))),
    info));
}

// ---------- Eigentümer --------------------------------------

async function zeichneEigentuemer() {
  if (!zustand.stwegId) return bereich.eigentuemer.replaceChildren();
  const { data, error } = await sb.from('eigentuemer')
    .select('id, name, email, aktiv').eq('stweg_id', zustand.stwegId).order('name');
  if (error) return alert(error.message);

  const name = el('input', { placeholder: 'Vorname Name' });
  const email = el('input', { type: 'email', required: true, placeholder: 'name@beispiel.ch' });
  const info = el('div');

  bereich.eigentuemer.replaceChildren(el('div', { class: 'karte' },
    el('h2', {}, 'Eigentümer'),
    el('label', {}, 'Gemeinschaft'), stwegAuswahl(),
    el('ul', { class: 'liste' }, data.length ? data.map(p => el('li', { class: p.aktiv ? '' : 'inaktiv' },
      el('span', { class: 'name' }, p.name || '–', el('br'), el('span', { class: 'klein-text' }, p.email, p.aktiv ? '' : ' · inaktiv')),
      el('button', {
        class: 'zweit klein',
        onclick: async () => { await sb.from('eigentuemer').update({ aktiv: !p.aktiv }).eq('id', p.id); zeichneEigentuemer(); }
      }, p.aktiv ? 'Deaktivieren' : 'Aktivieren'),
      el('button', {
        class: 'zweit klein gefahr',
        onclick: async () => {
          if (!confirm(`${p.email} endgültig entfernen?`)) return;
          await sb.from('eigentuemer').delete().eq('id', p.id); zeichneEigentuemer();
        }
      }, 'Entfernen'))) : el('li', { class: 'klein-text' }, 'Noch keine Eigentümer erfasst.')),
    el('form', {
      onsubmit: async e => {
        e.preventDefault();
        const { error } = await sb.from('eigentuemer').insert({
          stweg_id: zustand.stwegId, name: name.value.trim() || null, email: email.value.trim().toLowerCase()
        });
        if (error) return meldung(info, error.code === '23505' ? 'Diese Adresse ist hier schon erfasst.' : error.message, false);
        zeichneEigentuemer();
      }
    }, el('div', { class: 'zeile' },
      el('div', {}, el('label', {}, 'Name'), name),
      el('div', {}, el('label', {}, 'E-Mail'), email),
      el('button', { type: 'submit' }, 'Hinzufügen'))),
    info,
    el('p', { class: 'hinweis' }, 'Bei einem Eigentümerwechsel den alten Eigentümer deaktivieren: Er sieht dann sofort keine Belege mehr.')));
}

// ---------- Belege hochladen --------------------------------

// "TC Cufta - 1012.pdf" → Kreditor "TC Cufta", Nummer "1012"
function ausDateiname(dateiname) {
  const ohne = dateiname.replace(/\.pdf$/i, '').trim();
  const i = ohne.lastIndexOf(' - ');
  return i > 0
    ? { kreditor: ohne.slice(0, i).trim(), nummer: ohne.slice(i + 3).trim() }
    : { kreditor: ohne, nummer: '' };
}

function zeichneUpload() {
  if (!zustand.stwegId) {
    return bereich.upload.replaceChildren(el('div', { class: 'karte' }, el('h2', {}, 'Belege hochladen'),
      el('p', { class: 'hinweis' }, 'Zuerst oben eine Gemeinschaft erfassen.')));
  }
  let wartend = [];
  const jahr = el('input', { type: 'number', value: zustand.jahr, min: 2000, max: 2100,
    onchange: e => { zustand.jahr = Number(e.target.value); zeichneBelege(); } });
  const datei = el('input', { type: 'file', accept: 'application/pdf,.pdf', multiple: true, style: 'display:none',
    onchange: e => nimm(e.target.files) });
  const ablage = el('div', { class: 'ablage', onclick: () => datei.click() },
    'PDFs hierher ziehen oder klicken zum Auswählen', el('br'),
    el('span', { class: 'hinweis' }, 'Dateiname am besten «Kreditor - Belegnummer.pdf», z. B. «EKZ - 1008.pdf»'));
  const vorschau = el('div');
  const info = el('div');

  ablage.addEventListener('dragover', e => { e.preventDefault(); ablage.classList.add('drueber'); });
  ablage.addEventListener('dragleave', () => ablage.classList.remove('drueber'));
  ablage.addEventListener('drop', e => { e.preventDefault(); ablage.classList.remove('drueber'); nimm(e.dataTransfer.files); });

  function nimm(dateien) {
    const pdfs = [...dateien].filter(f => f.type === 'application/pdf' || /\.pdf$/i.test(f.name));
    wartend = wartend.concat(pdfs.map(f => ({ datei: f, ...ausDateiname(f.name) })));
    zeigeVorschau();
  }

  function zeigeVorschau() {
    if (!wartend.length) return vorschau.replaceChildren();
    const knopf = el('button', { onclick: () => hochladen(knopf) }, `${wartend.length} Belege hochladen`);
    vorschau.replaceChildren(
      el('table', {},
        el('tr', {}, el('th', {}, 'Datei'), el('th', {}, 'Kreditor'), el('th', {}, 'Belegnummer'), el('th')),
        wartend.map((w, i) => el('tr', {},
          el('td', { class: 'klein-text' }, w.datei.name),
          el('td', {}, el('input', { value: w.kreditor, oninput: e => (w.kreditor = e.target.value) })),
          el('td', {}, el('input', { value: w.nummer, oninput: e => (w.nummer = e.target.value) })),
          el('td', {}, el('button', { class: 'zweit klein', onclick: () => { wartend.splice(i, 1); zeigeVorschau(); } }, '×'))))),
      el('p'), knopf);
  }

  async function hochladen(knopf) {
    knopf.disabled = true;
    const stweg = zustand.stwegId, j = zustand.jahr;
    let ok = 0; const fehler = [];
    for (const [i, w] of wartend.entries()) {
      knopf.textContent = `Lade hoch ${i + 1} von ${wartend.length} …`;
      if (!w.kreditor.trim()) { fehler.push(`${w.datei.name}: Kreditor fehlt`); continue; }
      // Speichername zufällig: Umlaute und Sonderzeichen machen so keine Probleme
      const pfad = `${stweg}/${j}/${crypto.randomUUID()}.pdf`;
      const up = await sb.storage.from('belege').upload(pfad, w.datei, { contentType: 'application/pdf' });
      if (up.error) { fehler.push(`${w.datei.name}: ${up.error.message}`); continue; }
      const ins = await sb.from('beleg').insert({
        stweg_id: stweg, jahr: j, kreditor: w.kreditor.trim(), nummer: w.nummer.trim() || null, datei_pfad: pfad
      });
      if (ins.error) {
        await sb.storage.from('belege').remove([pfad]);
        fehler.push(`${w.datei.name}: ${ins.error.message}`); continue;
      }
      ok++;
    }
    wartend = [];
    zeigeVorschau();
    meldung(info, `${ok} Belege hochgeladen.` + (fehler.length ? ' Probleme: ' + fehler.join('; ') : ''), !fehler.length);
    zeichneBelege();
  }

  bereich.upload.replaceChildren(el('div', { class: 'karte' },
    el('h2', {}, 'Belege hochladen'),
    el('div', { class: 'zeile' },
      el('div', {}, el('label', {}, 'Gemeinschaft'), stwegAuswahl()),
      el('div', {}, el('label', {}, 'Geschäftsjahr'), jahr)),
    ablage, datei, vorschau, info));
}

// ---------- Belege verwalten --------------------------------

async function zeichneBelege() {
  if (!zustand.stwegId) return bereich.belege.replaceChildren();
  const { data, error } = await sb.from('beleg')
    .select('id, kreditor, nummer, datei_pfad, hochgeladen')
    .eq('stweg_id', zustand.stwegId).eq('jahr', zustand.jahr);
  if (error) return alert(error.message);
  const name = zustand.stwegs.find(s => s.id === zustand.stwegId)?.name;

  bereich.belege.replaceChildren(el('div', { class: 'karte' },
    el('h2', {}, `Belege ${zustand.jahr} · ${name}`),
    el('ul', { class: 'liste' }, data.length ? data.sort(belegSortierung).map(b => el('li', {},
      el('span', { class: 'pdf' }, 'PDF'),
      el('span', { class: 'name' }, belegName(b), ' ', el('span', { class: 'klein-text' }, `· ${datum(b.hochgeladen)}`)),
      el('button', {
        class: 'zweit klein',
        onclick: async () => {
          const { data: u, error: e } = await sb.storage.from('belege').createSignedUrl(b.datei_pfad, 60);
          if (e) return alert(e.message);
          window.open(u.signedUrl, '_blank');
        }
      }, 'Ansehen'),
      el('button', {
        class: 'zweit klein gefahr',
        onclick: async () => {
          if (!confirm(`«${belegName(b)}» endgültig löschen?`)) return;
          const { error: e1 } = await sb.storage.from('belege').remove([b.datei_pfad]);
          if (e1) return alert(e1.message);
          await sb.from('beleg').delete().eq('id', b.id);
          zeichneBelege();
        }
      }, 'Löschen'))) : el('li', { class: 'klein-text' }, `Für ${zustand.jahr} sind noch keine Belege hochgeladen.`))));
}
