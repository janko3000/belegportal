# Konzept Belegportal

Stand: 22.12.2026. Dieses Dokument beschreibt, was das Portal können soll und wie es aufgebaut ist.

## Ziel

Ein Portal, in dem Verwalter Belege für ihre Objekte hochladen und Eigentümer bzw. Mieter genau die Belege sehen, die sie betreffen.

Es gibt zwei Arten von Objekten:

- **STWEG:** Eine Stockwerkeigentümergemeinschaft mit vielen Wohnungen, vielen Eigentümern und einem Verwalter. Alle Eigentümer sehen alle Belege der Gemeinschaft.
- **Mietwohnung:** Eine einzelne Wohnung mit Eigentümer, Verwalter und Mietern. Sie kann in einer STWEG liegen, muss aber nicht. Die Mieter sehen die Belege ihrer Wohnung, aber nur aus ihrer Mietzeit.

## Rollen

| Rolle | Gilt für | Darf |
|---|---|---|
| **Admin** | alles | Objekte, Personen und Zuordnungen erfassen. Alles sehen und ändern. |
| **Verwalter** | zugeordnete Objekte | Belege dieser Objekte hochladen, ansehen und löschen. Sieht, wer Zugriff auf seine Objekte hat (nur lesen). |
| **Eigentümer einer Wohnung** | eine Mietwohnung | Gleiche Rechte wie der Verwalter dieser Wohnung. |
| **Stockwerkeigentümer** | eine STWEG | Alle Belege der STWEG ansehen und herunterladen (nur lesen). |
| **Mieter** | eine Mietwohnung | Belege der Wohnung aus den Geschäftsjahren seiner Mietzeit ansehen und herunterladen. |

- Eine Person kann mehrere Rollen haben, z. B. Admin und Eigentümer.
- Ein Objekt kann mehrere Verwalter und mehrere Eigentümer bzw. Mieter haben (z. B. Konkubinatspaare).
- Nur der Admin erfasst Objekte, Personen und Zuordnungen.

## Regel für Mieterwechsel

Jede Zuordnung hat ein Datum **von** und **bis** (beide optional).

Ein Mieter sieht die Belege der Geschäftsjahre, in denen er dort gewohnt hat. Beispiel: Mietzeit 1.7.2025 bis 31.3.2027 → sichtbar sind die Jahre 2025, 2026 und 2027.

Im Wechseljahr sehen alter und neuer Mieter beide die Belege dieses Jahres. Das ist gewollt, weil beide für dieses Jahr eine Nebenkostenabrechnung erhalten und die Belege dazu einsehen dürfen.

Nach dem Auszug behält der Mieter den Zugriff auf seine Jahre, bis der Admin die Zuordnung deaktiviert.

Für Eigentümer und Verwalter gilt keine Einschränkung nach Jahren. Ein Eigentümerwechsel wird durch Deaktivieren des alten Eigentümers abgebildet.

## Mietwohnung in einer STWEG (Einsicht für Eigentümer und Mietverwalter)

Eine Mietwohnung kann optional mit der STWEG verknüpft werden, in der sie liegt («liegt in STWEG …» im Admin).

- Die **Eigentümer und Verwalter dieser Wohnung** dürfen dann die Belege der STWEG lesen. Sie sehen sie unter «Meine Dokumente», ohne Angabe einer Rolle, weil ihnen nicht die STWEG gehört, sondern nur die Wohnung.
- Hochladen oder löschen können sie in der STWEG nichts.
- **Mieter** sehen die STWEG-Belege nicht. Der Mietverwalter bereitet auf, was sie brauchen (z. B. die Nebenkostenabrechnung), und lädt es bei der Mietwohnung hoch.
- Der **STWEG-Verwalter** sieht unter «Wer hat Zugriff», wer über welche Wohnung Einsicht hat.
- Wird der Eigentümer oder Mietverwalter deaktiviert oder entfernt, oder die Verknüpfung gelöst, endet die Einsicht sofort.

Typischer Fall: Ein Eigentümer vermietet seine Wohnung und lässt sie von einem Mietverwalter betreuen. Beide werden bei der verknüpften Wohnung eingetragen, einer als Eigentümer, einer als Verwalter. Bei der STWEG selbst trägt man nur Eigentümer ein, deren Wohnung nicht im Portal erfasst ist.

## Datenmodell

| Tabelle | Inhalt |
|---|---|
| `objekt` | Typ (`stweg` oder `mietwohnung`), Name, bei Mietwohnungen optional die STWEG, in der sie liegt |
| `person` | Name, E-Mail (eindeutig) |
| `zuordnung` | Person, Objekt, Rolle (`verwalter`, `eigentuemer`, `mieter`), von, bis, aktiv |
| `dokument` | Objekt, Geschäftsjahr, Bezeichnung, Nummer, Dateipfad, hochgeladen am und von |
| `admin` | E-Mail-Adressen der Admins (nur im SQL Editor änderbar) |

Dateien liegen im privaten Speicher `dokumente` unter `<objekt>/<jahr>/<zufallsname>.pdf`.

## Zugriffsregeln

Die Regeln stehen in der Datenbank (Row Level Security), nicht in der Webseite.

- **Objekt sehen:** Admin, oder aktive Zuordnung mit beliebiger Rolle.
- **Dokument sehen und herunterladen:** Admin, aktiver Verwalter oder Eigentümer des Objekts, aktiver Mieter, wenn das Geschäftsjahr in seiner Mietzeit liegt, oder aktiver Eigentümer oder Verwalter einer Wohnung, die in dieser STWEG liegt.
- **Dokument hochladen und löschen:** Admin, aktiver Verwalter des Objekts, oder aktiver Eigentümer der Wohnung.
- **Zuordnungen und Personen sehen:** Admin; jeder seine eigenen; Verwalter und Wohnungseigentümer die ihrer Objekte.
- **Objekte, Personen und Zuordnungen ändern:** nur Admin.

## Oberfläche

Eine Seite mit bis zu drei Ansichten. Oben rechts erscheinen nur die Knöpfe, die zur angemeldeten Person passen.

- **Meine Dokumente** (Eigentümer, Mieter): Objekt wählen, Geschäftsjahr wählen, Belege einzeln herunterladen, alle zusammen «als ein PDF» mit Inhaltsverzeichnis oder «als ZIP» mit den einzelnen Dateien.
- **Verwaltung** (Verwalter, Wohnungseigentümer, Admin): Objekt wählen, Belege per Drag-and-drop hochladen (Bezeichnung und Nummer aus dem Dateinamen), Belege ansehen und löschen, Liste der Personen mit Zugriff.
- **Admin** (nur Admin): Objekte, Personen und Zuordnungen erfassen, Zuordnungen aktivieren, deaktivieren und mit Datum versehen.

## Später

- Zusätzliche Angaben zum Objekt: Adresse, bei STWEG die Wertquote usw.
- Knopf «an Mietwohnung weitergeben»: STWEG-Beleg direkt in die Mietwohnung kopieren.
- Persönliche Dokumente für einzelne Personen (z. B. Einzahlungsscheine, Mietvertrag).
- Kategorien für Dokumente.
- Verwalter dürfen selbst Mieter oder Eigentümer erfassen.
- Mail an Leser bei neuen Belegen.
- Eigener Mailversand für die Anmelde-Links.
