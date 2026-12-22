// ============================================================
// Ansicht "Admin": Objekte, Personen und Zuordnungen pflegen
// ============================================================

const adm = { objektId: null };

async function zeigeAdmin(ziel) {
  const [o, p] = await Promise.all([
    sb.from('objekt').select('id, typ, name, stweg_id'),
    sb.from('person').select('id, name, email')
  ]);
  pruefe(o); pruefe(p);
  const objekte = o.data.sort((a, b) => a.name.localeCompare(b.name, 'de-CH'));
  const personen = p.data.sort((a, b) => (a.name || a.email).localeCompare(b.name || b.email, 'de-CH'));
  if (!objekte.some(x => x.id === adm.objektId)) adm.objektId = objekte[0]?.id ?? null;

  const neu = async () => { await aktualisiereRollen(); await zeigeAdmin(ziel); };
  const zuordnungBereich = el('div');

  ziel.replaceChildren(
    objekteKarte(objekte, neu),
    personenKarte(personen, neu),
    zuordnungBereich);
  await zeichneZuordnungen(zuordnungBereich, objekte, personen, neu);
}

// ---------- Objekte -----------------------------------------

function objekteKarte(objekte, neu) {
  const typ = el('select', {}, Object.entries(TYPEN).map(([k, v]) => el('option', { value: k }, v)));
  const name = el('input', { required: true, placeholder: 'z. B. STWEG Musterweg 12 oder Musterweg 5, 2. OG links' });
  const info = el('div');

  return el('div', { class: 'karte' },
    el('h2', {}, 'Objekte'),
    el('ul', { class: 'liste' }, objekte.length ? objekte.map(o => el('li', {},
      el('span', { class: 'marke ' + o.typ }, TYPEN[o.typ]),
      el('span', { class: 'name' }, o.name),
      o.typ === 'mietwohnung' ? stwegVerknuepfung(o, objekte, info, neu) : null,
      el('button', {
        class: 'zweit klein gefahr',
        onclick: async () => {
          if (!confirm(`«${o.name}» mit allen Belegen und Zuordnungen endgültig löschen?`)) return;
          try {
            const { data, error } = await sb.from('dokument').select('datei_pfad').eq('objekt_id', o.id);
            if (error) throw error;
            if (data.length) pruefe(await sb.storage.from(BUCKET).remove(data.map(d => d.datei_pfad)));
            pruefe(await sb.from('objekt').delete().eq('id', o.id));
            await neu();
          } catch (e) { meldung(info, e.message, false); }
        }
      }, 'Löschen'))) : el('li', { class: 'klein-text' }, 'Noch keine Objekte erfasst.')),
    el('form', {
      onsubmit: async e => {
        e.preventDefault();
        const { data, error } = await sb.from('objekt').insert({ typ: typ.value, name: name.value.trim() }).select('id').single();
        if (error) return meldung(info, error.message, false);
        adm.objektId = data.id;
        await neu();
      }
    }, el('div', { class: 'zeile' },
      el('div', { style: 'flex:0 1 170px' }, el('label', {}, 'Typ'), typ),
      el('div', {}, el('label', {}, 'Name'), name),
      el('button', { type: 'submit' }, 'Hinzufügen'))),
    info);
}

// Wohnung einer STWEG zuordnen: Eigentümer und Verwalter lesen dann die STWEG-Belege mit
function stwegVerknuepfung(wohnung, objekte, info, neu) {
  const stwegs = objekte.filter(x => x.typ === 'stweg');
  return el('select', {
    class: 'klein-auswahl',
    title: 'Liegt diese Wohnung in einer STWEG? Dann sehen ihr Eigentümer und ihr Verwalter auch die Belege der STWEG.',
    onchange: async e => {
      const { error } = await sb.from('objekt').update({ stweg_id: e.target.value ? Number(e.target.value) : null }).eq('id', wohnung.id);
      if (error) return meldung(info, error.message, false);
      await neu();
    }
  },
  el('option', { value: '' }, 'liegt in keiner STWEG'),
  stwegs.map(st => el('option', { value: st.id, selected: st.id === wohnung.stweg_id }, `liegt in ${st.name}`)));
}

// ---------- Personen ----------------------------------------

function personenKarte(personen, neu) {
  const name = el('input', { placeholder: 'Vorname Name' });
  const email = el('input', { type: 'email', required: true, placeholder: 'name@beispiel.ch' });
  const info = el('div');

  return el('div', { class: 'karte' },
    el('h2', {}, 'Personen'),
    el('ul', { class: 'liste' }, personen.length ? personen.map(p => el('li', {},
      el('span', { class: 'name' }, p.name || '–', el('br'), el('span', { class: 'klein-text' }, p.email)),
      el('button', {
        class: 'zweit klein gefahr',
        onclick: async () => {
          if (p.email.toLowerCase() === ich.email && !confirm('Das bist du selbst. Trotzdem entfernen?')) return;
          if (!confirm(`${p.email} mit allen Zuordnungen endgültig entfernen?`)) return;
          const { error } = await sb.from('person').delete().eq('id', p.id);
          if (error) return meldung(info, error.message, false);
          await neu();
        }
      }, 'Entfernen'))) : el('li', { class: 'klein-text' }, 'Noch keine Personen erfasst.')),
    el('form', {
      onsubmit: async e => {
        e.preventDefault();
        const { error } = await sb.from('person').insert({
          name: name.value.trim() || null, email: email.value.trim().toLowerCase()
        });
        if (error) return meldung(info, error.code === '23505' ? 'Diese E-Mail-Adresse ist schon erfasst.' : error.message, false);
        await neu();
      }
    }, el('div', { class: 'zeile' },
      el('div', {}, el('label', {}, 'Name'), name),
      el('div', {}, el('label', {}, 'E-Mail'), email),
      el('button', { type: 'submit' }, 'Hinzufügen'))),
    info,
    el('p', { class: 'hinweis' }, 'Jede Person nur einmal erfassen. Ihre Rollen legst du unten bei den Zuordnungen fest – auch dich selbst, wenn du irgendwo Eigentümer bist.'));
}

// ---------- Zuordnungen pro Objekt --------------------------

async function zeichneZuordnungen(ziel, objekte, personen, neu) {
  if (!objekte.length) {
    ziel.replaceChildren(el('div', { class: 'karte' }, el('h2', {}, 'Zuordnungen'),
      el('p', { class: 'hinweis' }, 'Zuerst ein Objekt erfassen.')));
    return;
  }
  const objekt = objekte.find(o => o.id === adm.objektId);
  const { data, error } = await sb.from('zuordnung')
    .select('id, person_id, rolle, von, bis, aktiv').eq('objekt_id', objekt.id);
  if (error) throw error;
  const personVon = id => personen.find(p => p.id === id);
  const reihenfolge = { verwalter: 0, eigentuemer: 1, mieter: 2 };
  data.sort((a, b) => reihenfolge[a.rolle] - reihenfolge[b.rolle] ||
    (personVon(a.person_id)?.name || '').localeCompare(personVon(b.person_id)?.name || ''));

  const info = el('div');
  const aendern = async (id, werte) => {
    const { error } = await sb.from('zuordnung').update(werte).eq('id', id);
    if (error) return meldung(info, error.message, false);
    await neu();
  };

  // Rollen passend zum Objekttyp
  const rollen = objekt.typ === 'stweg' ? ['eigentuemer', 'verwalter'] : ['mieter', 'eigentuemer', 'verwalter'];
  const rolle = el('select', {}, rollen.map(r => el('option', { value: r }, rolleName(r, objekt.typ))));
  const person = el('select', { required: true },
    el('option', { value: '' }, '– Person wählen –'),
    personen.map(p => el('option', { value: p.id }, p.name ? `${p.name} (${p.email})` : p.email)));
  const von = el('input', { type: 'date' });
  const bis = el('input', { type: 'date' });

  ziel.replaceChildren(el('div', { class: 'karte' },
    el('h2', {}, 'Zuordnungen'),
    el('label', {}, 'Objekt'),
    objektAuswahl(objekte, objekt.id, id => { adm.objektId = id; zeichneZuordnungen(ziel, objekte, personen, neu); }),
    el('table', {},
      el('tr', {}, el('th', {}, 'Person'), el('th', {}, 'Rolle'), el('th', {}, 'von'), el('th', {}, 'bis'), el('th')),
      data.length ? data.map(z => {
        const p = personVon(z.person_id);
        return el('tr', { class: z.aktiv ? '' : 'inaktiv' },
          el('td', {}, p?.name || '–', el('br'), el('span', { class: 'klein-text' }, p?.email || '')),
          el('td', {}, rolleName(z.rolle, objekt.typ), z.aktiv ? '' : el('span', { class: 'klein-text' }, ' · inaktiv')),
          el('td', {}, el('input', { type: 'date', value: z.von || '', onchange: e => aendern(z.id, { von: e.target.value || null }) })),
          el('td', {}, el('input', { type: 'date', value: z.bis || '', onchange: e => aendern(z.id, { bis: e.target.value || null }) })),
          el('td', { class: 'knoepfe' },
            el('button', { class: 'zweit klein', onclick: () => aendern(z.id, { aktiv: !z.aktiv }) }, z.aktiv ? 'Deaktivieren' : 'Aktivieren'),
            el('button', {
              class: 'zweit klein gefahr',
              onclick: async () => {
                if (!confirm(`Zuordnung von ${p?.email} endgültig entfernen?`)) return;
                const { error } = await sb.from('zuordnung').delete().eq('id', z.id);
                if (error) return meldung(info, error.message, false);
                await neu();
              }
            }, 'Entfernen')));
      }) : el('tr', {}, el('td', { colspan: 5, class: 'klein-text' }, 'Noch niemand zugeordnet.'))),
    el('form', {
      onsubmit: async e => {
        e.preventDefault();
        const { error } = await sb.from('zuordnung').insert({
          objekt_id: objekt.id, person_id: Number(person.value), rolle: rolle.value,
          von: von.value || null, bis: bis.value || null
        });
        if (error) return meldung(info, error.code === '23505' ? 'Diese Person hat diese Rolle hier schon.' : error.message, false);
        await neu();
      }
    }, el('div', { class: 'zeile' },
      el('div', {}, el('label', {}, 'Person'), person),
      el('div', { style: 'flex:0 1 150px' }, el('label', {}, 'Rolle'), rolle),
      el('div', { style: 'flex:0 1 150px' }, el('label', {}, 'von (optional)'), von),
      el('div', { style: 'flex:0 1 150px' }, el('label', {}, 'bis (optional)'), bis),
      el('button', { type: 'submit' }, 'Zuordnen'))),
    info,
    el('p', { class: 'hinweis' }, objekt.typ === 'mietwohnung'
      ? 'Mieter sehen nur Belege der Geschäftsjahre ihrer Mietzeit (von/bis). Ohne Datum sehen sie alle Jahre. Eigentümer und Verwalter dürfen Belege hochladen und löschen. Liegt die Wohnung in einer STWEG, lesen sie auch deren Belege.'
      : 'Eigentümer sehen alle Belege der Gemeinschaft. Wer als Eigentümer oder Verwalter einer verknüpften Wohnung eingetragen ist, sieht sie automatisch und muss hier nicht nochmals erfasst werden. Bei einem Eigentümerwechsel den alten Eigentümer deaktivieren.')));
}
