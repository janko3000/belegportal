# Belegportal

Ein kleines Portal, in dem Stockwerkeigentümer die Belege ihrer STWEG ansehen und herunterladen können. Gebaut als Prototyp für eine kleine Verwaltung (ca. 3 STWEGs, 20 Eigentümer).

**Für Eigentümer:** Anmeldung per Link in der E-Mail (kein Passwort), Belege nach Geschäftsjahr, einzelner Download oder alle Belege eines Jahres als ein PDF mit Verzeichnis (für die Revision).

**Für die Verwaltung** (`admin.html`): Gemeinschaften erfassen, Eigentümer hinzufügen und deaktivieren, PDFs per Drag-and-drop hochladen. Kreditor und Belegnummer werden aus dem Dateinamen gelesen (`EKZ - 1008.pdf`).

## Wie es gebaut ist

- Reines HTML, CSS und JavaScript, kein Build-Schritt. Läuft direkt auf GitHub Pages.
- [Supabase](https://supabase.com) für Anmeldung, Datenbank und Dateiablage.
- Wer was sehen darf, entscheidet die Datenbank (Row Level Security in `supabase/schema.sql`), nicht die Webseite. Deshalb darf dieser Code öffentlich sein.

| Datei | Inhalt |
|---|---|
| `index.html`, `app.js` | Eigentümer-Ansicht |
| `admin.html`, `admin.js` | Verwaltung |
| `config.js` | Supabase-Adresse und öffentlicher Schlüssel |
| `style.css` | Aussehen |
| `supabase/schema.sql` | Tabellen, Zugriffsregeln, Dateiablage |

## Einrichten (ca. 15 Minuten)

### 1. Supabase-Projekt anlegen
1. Auf supabase.com ein Konto und ein neues Projekt anlegen (Gratis-Stufe reicht). Region: eine in Europa, z. B. Zürich falls angeboten, sonst Frankfurt.
2. Links **SQL Editor** öffnen, den ganzen Inhalt von `supabase/schema.sql` einfügen und **Run** drücken.
3. Dich selbst als Verwaltung eintragen, ebenfalls im SQL Editor:
   ```sql
   insert into public.admin (email) values ('deine@adresse.ch');
   ```

### 2. config.js ausfüllen
In Supabase unter **Project Settings → API** (bzw. **API Keys**) die **Project URL** und den **anon / publishable key** kopieren und in `config.js` eintragen.
Den **service_role / secret key** nie in den Code schreiben.

### 3. GitHub Pages einschalten
Im Repository auf GitHub: **Settings → Pages → Source: Deploy from a branch → Branch: main, Ordner / (root) → Save**. Nach ein bis zwei Minuten läuft das Portal unter
`https://janko3000.github.io/belegportal/`

### 4. Anmelde-Links auf das Portal zeigen lassen
In Supabase unter **Authentication → URL Configuration**:
- **Site URL:** `https://janko3000.github.io/belegportal/`
- **Redirect URLs:** dieselbe Adresse hinzufügen

### 5. Ausprobieren
1. Portal öffnen, mit deiner Admin-Adresse anmelden, oben auf **Verwaltung**.
2. Eine Test-STWEG erfassen, dich selbst als Eigentümer eintragen, ein paar PDFs hochladen.
3. Zurück zur Eigentümer-Ansicht: Die Belege erscheinen.

## Wichtig zu wissen

- **E-Mail-Versand:** Der eingebaute Mailversand von Supabase ist nur zum Testen gedacht. Er schickt nur wenige Mails pro Stunde und je nach Einstellung nur an Mitglieder deines Supabase-Teams. Vor dem Einsatz mit echten Eigentümern unter **Authentication → Emails → SMTP Settings** einen eigenen Mailversand eintragen (z. B. über deinen Mail-Anbieter oder einen Dienst wie Resend oder Brevo). Dort lässt sich auch der Text der Anmelde-Mail auf Deutsch anpassen.
- **Keine echten Belege ins Repository:** Belege gehören nur in Supabase. Im Repository liegt nur Code.
- **Eigentümerwechsel:** Den alten Eigentümer in der Verwaltung deaktivieren. Er sieht sofort nichts mehr.
- **Unbekannte Adressen:** Wer nicht als Eigentümer erfasst ist, kann sich zwar anmelden, sieht aber keine Belege.
- **Datenstandort:** Für echte Daten den Speicherort des Supabase-Projekts prüfen und in der Datenschutzerklärung erwähnen.

## Mögliche nächste Schritte

- Mail an die Eigentümer «Neue Belege verfügbar»
- Weitere Dokumente: Protokolle, Einladungen, Pläne
- Eigentümer per Excel-Liste importieren
- Eigenes Hosting mit Daten in der Schweiz
