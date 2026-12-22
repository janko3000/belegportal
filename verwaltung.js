// ============================================================
// Ansicht "Verwaltung": Belege der eigenen Objekte hochladen und pflegen
// Für Verwalter und Wohnungseigentümer (nur ihre Objekte) und Admin (alle Objekte)
// ============================================================

const verw = { objektId: null, jahr: new Date().getFullYear() };

async function zeigeVerwaltung(ziel) {
  if (!ich.verwaltet.length) {
    ziel.replaceChildren(el('div', { class: 'karte' }, el('h2', {}, 'Verwaltung'),
      el('p', { class: 'hinweis' }, 'Noch keine Objekte vorhanden. Erfasse zuerst im Admin ein Objekt.')));
    return;
  }
  if (!ich.verwaltet.some(o => o.id === verw.objektId)) verw.objektId = ich.verwaltet[0].id;

  const bereich = { dokumente: el('div'), zugriff: el('div') };
  const neuZeichnen = () => zeigeVerwaltung(ziel);

  ziel.replaceChildren(
    el('div', { class: 'karte' }, el('h2', {}, 'Objekt'),
      objektAuswahl(ich.verwaltet, verw.objektId, id => { verw.objektId = id; neuZeichnen(); })),
    uploadKarte(() => zeichneVerwaltDokumente(bereich.dokumente)),
    bereich.dokumente,
    bereich.zugriff);

  await Promise.all([zeichneVerwaltDokumente(bereich.dokumente), zeichneZugriff(bereich.zugriff)]);
}

// ---------- Hochladen ---------------------------------------

// "TC Cufta - 1012.pdf" → Bezeichnung "TC Cufta", Nummer "1012"
function ausDateiname(dateiname) {
  const ohne = dateiname.replace(/\.pdf$/i, '').trim();
  const i = ohne.lastIndexOf(' - ');
  return i > 0
    ? { bezeichnung: ohne.slice(0, i).trim(), nummer: ohne.slice(i + 3).trim() }
    : { bezeichnung: ohne, nummer: '' };
}

function uploadKarte(nachUpload) {
  let wartend = [];
  const jahr = el('input', { type: 'number', value: verw.jahr, min: 2000, max: 2100,
    onchange: e => { verw.jahr = Number(e.target.value); nachUpload(); } });
  const datei = el('input', { type: 'file', accept: 'application/pdf,.pdf', multiple: true, style: 'display:none',
    onchange: e => { nimm(e.target.files); e.target.value = ''; } });
  const ablage = el('div', { class: 'ablage', onclick: () => datei.click() },
    'PDFs hierher ziehen oder klicken zum Auswählen', el('br'),
    el('span', { class: 'hinweis' }, 'Dateiname am besten «Bezeichnung - Nummer.pdf», z. B. «EKZ - 1008.pdf»'));
  const vorschau = el('div');
  const info = el('div');

  ablage.addEventListener('dragover', e => { e.preventDefault(); ablage.classList.add('drueber'); });
  ablage.addEventListener('dragleave', () => ablage.classList.remove('drueber'));
  ablage.addEventListener('drop', e => { e.preventDefault(); ablage.classList.remove('drueber'); nimm(e.dataTransfer.files); });

  function nimm(dateien) {
    const pdfs = [...dateien].filter(f => f.type === 'application/pdf' || /\.pdf$/i.test(f.name));
    wartend = wartend.concat(pdfs.map(f => ({ datei: f, ...ausDateiname(f.name) })));
    info.replaceChildren();
    zeigeVorschau();
  }

  function zeigeVorschau() {
    if (!wartend.length) return vorschau.replaceChildren();
    const knopf = el('button', { onclick: () => hochladen(knopf) }, `${wartend.length} Belege hochladen`);
    vorschau.replaceChildren(
      el('table', {},
        el('tr', {}, el('th', {}, 'Datei'), el('th', {}, 'Bezeichnung'), el('th', {}, 'Nummer'), el('th')),
        wartend.map((w, i) => el('tr', {},
          el('td', { class: 'klein-text' }, w.datei.name),
          el('td', {}, el('input', { value: w.bezeichnung, oninput: e => (w.bezeichnung = e.target.value) })),
          el('td', {}, el('input', { value: w.nummer, oninput: e => (w.nummer = e.target.value) })),
          el('td', {}, el('button', { class: 'zweit klein', onclick: () => { wartend.splice(i, 1); zeigeVorschau(); } }, '×'))))),
      el('p'), knopf);
  }

  async function hochladen(knopf) {
    knopf.disabled = true;
    const objekt = verw.objektId, j = verw.jahr;
    let ok = 0; const fehler = [];
    for (const [i, w] of wartend.entries()) {
      knopf.textContent = `Lade hoch ${i + 1} von ${wartend.length} …`;
      if (!w.bezeichnung.trim()) { fehler.push(`${w.datei.name}: Bezeichnung fehlt`); continue; }
      // Zufälliger Speichername: Umlaute und Sonderzeichen machen so keine Probleme
      const pfad = `${objekt}/${j}/${crypto.randomUUID()}.pdf`;
      const up = await sb.storage.from(BUCKET).upload(pfad, w.datei, { contentType: 'application/pdf' });
      if (up.error) { fehler.push(`${w.datei.name}: ${up.error.message}`); continue; }
      const ins = await sb.from('dokument').insert({
        objekt_id: objekt, jahr: j, bezeichnung: w.bezeichnung.trim(), nummer: w.nummer.trim() || null, datei_pfad: pfad
      });
      if (ins.error) {
        await sb.storage.from(BUCKET).remove([pfad]);
        fehler.push(`${w.datei.name}: ${ins.error.message}`); continue;
      }
      ok++;
    }
    wartend = [];
    zeigeVorschau();
    meldung(info, `${ok} Belege hochgeladen.` + (fehler.length ? ' Probleme: ' + fehler.join('; ') : ''), !fehler.length);
    nachUpload();
  }

  return el('div', { class: 'karte' },
    el('h2', {}, 'Belege hochladen'),
    el('div', { class: 'zeile' }, el('div', {}, el('label', {}, 'Geschäftsjahr'), jahr)),
    ablage, datei, vorschau, info);
}

// ---------- Vorhandene Belege -------------------------------

async function zeichneVerwaltDokumente(ziel) {
  const { data, error } = await sb.from('dokument')
    .select('id, jahr, bezeichnung, nummer, datei_pfad, hochgeladen, hochgeladen_von')
    .eq('objekt_id', verw.objektId);
  if (error) throw error;
  const jahre = [...new Set([verw.jahr, ...data.map(d => d.jahr)])].sort((a, b) => b - a);
  const liste = data.filter(d => d.jahr === verw.jahr).sort(dokSortierung);

  ziel.replaceChildren(el('div', { class: 'karte' },
    el('h2', {}, 'Vorhandene Belege'),
    el('div', { class: 'tabs' }, jahre.map(j => el('button', {
      class: j === verw.jahr ? 'aktiv' : '',
      onclick: () => { verw.jahr = j; zeigeVerwaltung(inhalt); }
    }, `${j} (${data.filter(d => d.jahr === j).length})`))),
    el('ul', { class: 'liste' }, liste.length ? liste.map(d => el('li', {},
      el('span', { class: 'pdf' }, 'PDF'),
      el('span', { class: 'name' }, dokName(d), el('br'),
        el('span', { class: 'klein-text' }, `${datum(d.hochgeladen)}${d.hochgeladen_von ? ' · ' + d.hochgeladen_von : ''}`)),
      el('button', {
        class: 'zweit klein',
        onclick: async () => {
          const { data: u, error: e } = await sb.storage.from(BUCKET).createSignedUrl(d.datei_pfad, 60);
          if (e) return alert(e.message);
          window.open(u.signedUrl, '_blank');
        }
      }, 'Ansehen'),
      el('button', {
        class: 'zweit klein gefahr',
        onclick: async () => {
          if (!confirm(`«${dokName(d)}» endgültig löschen?`)) return;
          const { error: e1 } = await sb.storage.from(BUCKET).remove([d.datei_pfad]);
          if (e1) return alert(e1.message);
          const { error: e2 } = await sb.from('dokument').delete().eq('id', d.id);
          if (e2) return alert(e2.message);
          zeichneVerwaltDokumente(ziel);
        }
      }, 'Löschen')))
      : el('li', { class: 'klein-text' }, `Für ${verw.jahr} sind noch keine Belege hochgeladen.`))));
}

// ---------- Wer hat Zugriff (nur lesen) ---------------------

async function zeichneZugriff(ziel) {
  const [zu, ob] = await Promise.all([
    sb.from('zuordnung').select('id, rolle, von, bis, aktiv, person:person_id (name, email)').eq('objekt_id', verw.objektId),
    sb.from('objekt').select('id, typ, name, stweg_id').eq('id', verw.objektId).maybeSingle()
  ]);
  pruefe(zu); pruefe(ob);
  const data = zu.data, objekt = ob.data;
  const reihenfolge = { verwalter: 0, eigentuemer: 1, mieter: 2 };
  data.sort((a, b) => reihenfolge[a.rolle] - reihenfolge[b.rolle] || (a.person?.name || '').localeCompare(b.person?.name || ''));

  const zeile = (z, zusatz) => el('li', { class: z.aktiv ? '' : 'inaktiv' },
    el('span', { class: 'name' }, z.person?.name || '–', el('br'),
      el('span', { class: 'klein-text' }, z.person?.email || '')),
    el('span', { class: 'klein-text' }, zusatz || rolleName(z.rolle, objekt?.typ),
      (z.von || z.bis) ? ` · ${datum(z.von) || '…'} – ${datum(z.bis) || 'offen'}` : '',
      z.aktiv ? '' : ' · inaktiv'));

  const teile = [
    el('h2', {}, 'Wer hat Zugriff'),
    el('ul', { class: 'liste' }, data.length ? data.map(z => zeile(z))
      : el('li', { class: 'klein-text' }, 'Noch niemand zugeordnet.'))
  ];

  // STWEG: Verwalter und Eigentümer von Wohnungen darin haben Einsicht in die Belege
  if (objekt?.typ === 'stweg') {
    const { data: wohnungen, error } = await sb.from('objekt').select('id, name').eq('stweg_id', objekt.id);
    if (error) throw error;
    if (wohnungen.length) {
      const { data: mv, error: e2 } = await sb.from('zuordnung')
        .select('id, objekt_id, rolle, von, bis, aktiv, person:person_id (name, email)')
        .in('objekt_id', wohnungen.map(w => w.id)).in('rolle', ['eigentuemer', 'verwalter']);
      if (e2) throw e2;
      teile.push(
        el('h2', { style: 'margin-top:20px' }, 'Wohnungen in dieser STWEG'),
        el('ul', { class: 'liste' }, mv.length
          ? mv.map(z => zeile(z, `${ROLLEN[z.rolle]} von ${wohnungen.find(w => w.id === z.objekt_id)?.name || 'Mietwohnung'} · nur lesen`))
          : el('li', { class: 'klein-text' }, `${wohnungen.length} verknüpfte Mietwohnung(en), noch ohne Eigentümer oder Verwalter.`)));
    }
  }

  // Mietwohnung in einer STWEG: Hinweis auf die Einsicht
  if (objekt?.typ === 'mietwohnung' && objekt.stweg_id) {
    const { data: stweg } = await sb.from('objekt').select('name').eq('id', objekt.stweg_id).maybeSingle();
    teile.push(el('p', { class: 'hinweis' },
      `Diese Wohnung liegt in ${stweg?.name || 'einer STWEG'}. Ihre Eigentümer und Verwalter sehen unter «Meine Dokumente» auch die Belege der STWEG. Mieter sehen sie nicht.`));
  }

  teile.push(el('p', { class: 'hinweis' }, ich.admin
    ? 'Zuordnungen änderst du in der Ansicht «Admin».'
    : 'Änderungen an Zugriffen macht der Admin.'));
  ziel.replaceChildren(el('div', { class: 'karte' }, ...teile));
}
