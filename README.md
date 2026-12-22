# Belegportal

Ein kleines Portal, in dem Verwalter Belege für ihre Objekte hochladen und Eigentümer bzw. Mieter genau die Belege sehen, die sie betreffen. Objekte sind STWEGs oder Mietwohnungen.

Was das Portal können soll und wie die Rechte geregelt sind (auch die Einsicht von Mietverwaltern in die STWEG), steht in **[KONZEPT.md](KONZEPT.md)**.

## Kurz erklärt

- **Meine Dokumente:** Eigentümer und Mieter sehen ihre Belege nach Geschäftsjahr, einzeln oder als ein PDF mit Verzeichnis. Mieter sehen nur die Jahre ihrer Mietzeit.
- **Verwaltung:** Verwalter laden Belege für ihre Objekte per Drag-and-drop hoch. Bezeichnung und Nummer kommen aus dem Dateinamen (`EKZ - 1008.pdf`).
- **Admin:** Objekte, Personen und Zuordnungen (wer hat welche Rolle wo) erfassen.

Oben rechts erscheinen nur die Ansichten, die zur angemeldeten Person passen.

## Wie es gebaut ist

- Reines HTML, CSS und JavaScript, kein Build-Schritt. Läuft auf GitHub Pages unter https://belegportal.stefanka.ch/ (Datei `CNAME`).
- [Supabase](https://supabase.com) für Anmeldung (Link per E-Mail), Datenbank und Dateiablage.
- Wer was sehen darf, entscheidet die Datenbank (Row Level Security in `supabase/schema.sql`), nicht die Webseite. Deshalb darf dieser Code öffentlich sein.

| Datei | Inhalt |
|---|---|
| `index.html`, `app.js` | Rahmen: Anmeldung, Rollen, Umschalten der Ansichten |
| `dokumente.js` | Ansicht «Meine Dokumente» |
| `verwaltung.js` | Ansicht «Verwaltung» |
| `admin.js` | Ansicht «Admin» |
| `config.js` | Supabase-Adresse, öffentlicher Schlüssel, Helfer |
| `style.css` | Aussehen |
| `supabase/schema.sql` | Tabellen, Zugriffsregeln, Dateiablage |

## Updates für bestehende Installationen

Neue Installationen brauchen nur `supabase/schema.sql`. Wer schon eine Datenbank hat, führt im **SQL Editor** die Update-Skripte aus, die neu dazugekommen sind:

| Skript | Was es macht |
|---|---|
| `supabase/update-3-stweg-verknuepfung.sql` | Mietwohnung kann in einer STWEG liegen, ihr Verwalter liest die STWEG-Belege mit |
| `supabase/update-4-wohnungseigentuemer.sql` | Eigentümer einer Wohnung: gleiche Rechte wie ihr Verwalter |

Die Skripte löschen keine Daten und dürfen mehrfach ausgeführt werden.

## Einrichten

1. **Supabase-Projekt:** Im **SQL Editor** den ganzen Inhalt von `supabase/schema.sql` ausführen. Dann dich als Admin eintragen:
   ```sql
   insert into public.admin (email) values ('deine@adresse.ch') on conflict do nothing;
   ```
2. **config.js:** Project URL und den **publishable/anon** Key eintragen (Project Settings → API Keys). Den **secret** Key nie in den Code schreiben.
3. **GitHub Pages:** Settings → Pages → Deploy from a branch → `main`, `/ (root)`.
4. **Supabase → Authentication → URL Configuration:** Site URL auf `https://belegportal.stefanka.ch/` setzen, bei Redirect URLs `https://belegportal.stefanka.ch/**` eintragen.
5. **Supabase → Authentication → Hooks:** «Before User Created» mit der Postgres-Funktion `hook_nur_hinterlegte` einschalten. So können sich nur Adressen aus `person` und `admin` registrieren. «Confirm email» muss eingeschaltet bleiben, weil das Portal Personen an der E-Mail-Adresse erkennt.
6. **Captcha (Cloudflare Turnstile):** Zuerst den Site Key in `config.js` eintragen und veröffentlichen. Erst danach in Supabase unter Authentication den Captcha-Schutz mit dem Secret Key einschalten, sonst kann sich niemand mehr anmelden.
7. **Im Portal unter Admin:** Objekte und Personen erfassen und zuordnen, auch dich selbst, wenn du irgendwo Eigentümer bist.

Nach Änderungen an den Skripten die Versionsnummer `?v=…` in `index.html` erhöhen, damit Browser die neue Fassung laden.

## Wichtig zu wissen

- **E-Mail-Versand:** Der eingebaute Mailversand von Supabase ist nur zum Testen gedacht: wenige Mails pro Stunde und je nach Einstellung nur an Mitglieder des Supabase-Teams. Vor dem echten Einsatz unter **Authentication → Emails → SMTP Settings** einen eigenen Mailversand eintragen.
- **Gratis-Plan:** 1 GB Dateien. Projekte ohne Nutzung werden nach einer Woche pausiert.
- **Keine echten Belege ins Repository:** Belege liegen nur in Supabase (Speicher `dokumente`).
