// ============================================================
// Ansicht "Meine Dokumente": für Eigentümer und Mieter
// Welche Jahre ein Mieter sieht, entscheidet die Datenbank (Mietzeit).
// ============================================================

const lesen = { objektId: null, jahr: null, jahre: [], dokumente: [] };

async function zeigeDokumente(ziel) {
  if (!ich.lese.some(z => z.objekt.id === lesen.objektId)) lesen.objektId = ich.lese[0].objekt.id;
  await ladeJahre();
  zeichneDokumente(ziel);
}

async function ladeJahre() {
  const { data, error } = await sb.from('dokument').select('jahr').eq('objekt_id', lesen.objektId);
  if (error) throw error;
  lesen.jahre = [...new Set(data.map(d => d.jahr))].sort((a, b) => b - a);
  if (!lesen.jahre.includes(lesen.jahr)) lesen.jahr = lesen.jahre[0] ?? null;
  await ladeDokumente();
}

async function ladeDokumente() {
  lesen.dokumente = [];
  if (lesen.jahr == null) return;
  const { data, error } = await sb.from('dokument')
    .select('id, bezeichnung, nummer, datei_pfad, hochgeladen')
    .eq('objekt_id', lesen.objektId).eq('jahr', lesen.jahr);
  if (error) throw error;
  lesen.dokumente = data.sort(dokSortierung);
}

function zeichneDokumente(ziel) {
  const zuordnung = ich.lese.find(z => z.objekt.id === lesen.objektId);
  const objekt = zuordnung.objekt;
  const { jahre, jahr, dokumente } = lesen;
  const karten = [];
  const neu = async (f) => { await f(); zeichneDokumente(ziel); };

  if (ich.lese.length > 1) {
    karten.push(el('div', { class: 'karte' }, el('h2', {}, 'Objekt'),
      el('select', { onchange: e => neu(async () => { lesen.objektId = Number(e.target.value); await ladeJahre(); }) },
        ich.lese.map(z => el('option', { value: z.objekt.id, selected: z.objekt.id === lesen.objektId },
          z.rolle === 'einsicht' ? `${z.objekt.name} · Einsicht (Verwalter ${z.ueber.map(w => w.name).join(', ')})` : `${z.objekt.name} · ${ROLLEN[z.rolle]}`)))));
  }

  const mietzeit = zuordnung.rolle === 'mieter' && (zuordnung.von || zuordnung.bis)
    ? ` · Mietzeit ${datum(zuordnung.von) || '…'} bis ${datum(zuordnung.bis) || 'heute'}`
    : zuordnung.rolle === 'einsicht'
      ? ` · Einsicht als Verwalter von ${zuordnung.ueber.map(w => w.name).join(', ')}` : '';
  const karte = el('div', { class: 'karte' },
    el('h2', {}, 'Belege'),
    el('p', {}, el('strong', {}, objekt.name), ` · ${TYPEN[objekt.typ]}`, el('span', { class: 'hinweis' }, mietzeit)));

  if (!jahre.length) {
    karte.append(el('p', { class: 'hinweis' }, 'Es sind noch keine Belege vorhanden.'));
  } else {
    karte.append(
      el('div', { class: 'tabs' }, jahre.map(j => el('button', {
        class: j === jahr ? 'aktiv' : '',
        onclick: () => neu(async () => { lesen.jahr = j; await ladeDokumente(); })
      }, `Geschäftsjahr ${j}`))),
      el('div', { class: 'download-leiste' },
        el('p', {}, el('strong', {}, `${dokumente.length} Belege`), ` · Geschäftsjahr ${jahr}`),
        el('div', { class: 'knopfgruppe' },
          el('button', { class: 'zweit', title: 'Alle Belege in einer PDF-Datei, mit Inhaltsverzeichnis am Anfang',
            onclick: e => sammelPdf(e.currentTarget, objekt, jahr, dokumente) }, 'Als ein PDF herunterladen'),
          el('button', { class: 'zweit', title: 'Alle Belege als einzelne PDF-Dateien in einem ZIP-Archiv',
            onclick: e => zipHerunterladen(e.currentTarget, objekt, jahr, dokumente) }, 'Als ZIP herunterladen'))),
      el('p', { class: 'hinweis', style: 'margin-top:6px' },
        'Ein PDF: alle Belege in einer Datei mit Inhaltsverzeichnis. ZIP: alle Belege als einzelne Dateien.'),
      el('ul', { class: 'liste' }, dokumente.map(d => el('li', {},
        el('span', { class: 'pdf' }, 'PDF'),
        el('span', { class: 'name' }, dokName(d)),
        el('button', { class: 'zweit klein', onclick: () => herunterladen(d) }, 'Herunterladen')))),
      el('p', { class: 'hinweis' }, 'Sortiert nach Bezeichnung. Die Belege sind vertraulich zu behandeln.'));
  }
  karten.push(karte);
  ziel.replaceChildren(...karten);
}

// ---------- Download ----------------------------------------

async function herunterladen(d) {
  const { data, error } = await sb.storage.from(BUCKET)
    .createSignedUrl(d.datei_pfad, 60, { download: dokName(d) + '.pdf' });
  if (error) return alert('Download nicht möglich: ' + error.message);
  location.href = data.signedUrl;
}

// Datei im Browser speichern
function speichere(blob, dateiname) {
  const url = URL.createObjectURL(blob);
  const a = el('a', { href: url, download: dateiname });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// Zeichen, die Windows oder macOS in Dateinamen nicht mögen, ersetzen
function dateiname(text) {
  return text.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/\s+/g, ' ').trim().slice(0, 150) || 'Beleg';
}

// Alle Belege eines Jahres einzeln in ein ZIP-Archiv packen
async function zipHerunterladen(knopf, objekt, jahr, dokumente) {
  const text = knopf.textContent;
  knopf.disabled = true;
  try {
    const dateien = {};
    for (const [i, d] of dokumente.entries()) {
      knopf.textContent = `Lade Beleg ${i + 1} von ${dokumente.length} …`;
      const { data, error } = await sb.storage.from(BUCKET).download(d.datei_pfad);
      if (error) throw error;
      // Gleiche Namen durchnummerieren: «EKZ.pdf», «EKZ (2).pdf»
      const basis = dateiname(dokName(d));
      let name = `${basis}.pdf`, n = 2;
      while (dateien[name]) name = `${basis} (${n++}).pdf`;
      // PDFs sind schon komprimiert: nur einpacken (level 0), das ist schneller
      dateien[name] = [new Uint8Array(await data.arrayBuffer()), { level: 0 }];
    }
    knopf.textContent = 'ZIP wird erstellt …';
    const zip = fflate.zipSync(dateien);
    speichere(new Blob([zip], { type: 'application/zip' }), dateiname(`Belege ${objekt.name} ${jahr}`) + '.zip');
  } catch (e) {
    alert('Das ZIP konnte nicht erstellt werden: ' + (e.message || e));
  } finally {
    knopf.disabled = false;
    knopf.textContent = text;
  }
}

// Alle Belege eines Jahres zu einem PDF mit Verzeichnis zusammenfügen
async function sammelPdf(knopf, objekt, jahr, dokumente) {
  const text = knopf.textContent;
  knopf.disabled = true;
  try {
    const { PDFDocument, StandardFonts, rgb } = PDFLib;
    const gesamt = await PDFDocument.create();
    const schrift = await gesamt.embedFont(StandardFonts.Helvetica);
    const fett = await gesamt.embedFont(StandardFonts.HelveticaBold);

    const teile = [];
    for (const [i, d] of dokumente.entries()) {
      knopf.textContent = `Lade Beleg ${i + 1} von ${dokumente.length} …`;
      const { data, error } = await sb.storage.from(BUCKET).download(d.datei_pfad);
      if (error) throw error;
      const doc = await PDFDocument.load(await data.arrayBuffer(), { ignoreEncryption: true });
      teile.push({ d, doc });
    }

    // Verzeichnis vorne (A4, ca. 38 Zeilen pro Seite)
    const proSeite = 38;
    const verzeichnisSeiten = Math.max(1, Math.ceil(teile.length / proSeite));
    let seite = verzeichnisSeiten + 1;
    const eintraege = teile.map(t => {
      const e = { name: dokName(t.d), seite };
      seite += t.doc.getPageCount();
      return e;
    });

    // Helvetica kann nur WinAnsi-Zeichen; alles andere ersetzen
    const sauber = s => s.replace(/[^\x20-\x7E\u00A0-\u00FF]/g, '?');

    for (let s = 0; s < verzeichnisSeiten; s++) {
      const p = gesamt.addPage([595.28, 841.89]);
      let y = 790;
      if (s === 0) {
        p.drawText(sauber(`Belegverzeichnis ${objekt.name}`), { x: 50, y, size: 16, font: fett });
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

    for (const t of teile) {
      const seiten = await gesamt.copyPages(t.doc, t.doc.getPageIndices());
      seiten.forEach(p => gesamt.addPage(p));
    }

    knopf.textContent = 'PDF wird erstellt …';
    speichere(new Blob([await gesamt.save()], { type: 'application/pdf' }), dateiname(`Belege ${objekt.name} ${jahr}`) + '.pdf');
  } catch (e) {
    alert('Das Sammel-PDF konnte nicht erstellt werden: ' + (e.message || e));
  } finally {
    knopf.disabled = false;
    knopf.textContent = text;
  }
}
