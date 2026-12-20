-- ============================================================
-- Belegportal – Datenbank-Setup für Supabase
-- Einmal komplett im Supabase "SQL Editor" ausführen.
-- ============================================================

-- ---------- Tabellen ----------------------------------------

create table if not exists public.stweg (
  id        bigint generated always as identity primary key,
  name      text not null,
  adresse   text,
  erstellt  timestamptz not null default now()
);

create table if not exists public.eigentuemer (
  id        bigint generated always as identity primary key,
  stweg_id  bigint not null references public.stweg(id) on delete cascade,
  name      text,
  email     text not null,
  aktiv     boolean not null default true,
  erstellt  timestamptz not null default now(),
  unique (stweg_id, email)
);

create table if not exists public.beleg (
  id          bigint generated always as identity primary key,
  stweg_id    bigint not null references public.stweg(id) on delete cascade,
  jahr        int    not null check (jahr between 2000 and 2100),
  kreditor    text   not null,
  nummer      text,
  datei_pfad  text   not null unique,   -- Pfad im Storage-Bucket "belege"
  hochgeladen timestamptz not null default now()
);

create index if not exists beleg_stweg_jahr on public.beleg (stweg_id, jahr);

-- Wer hier drinsteht, ist Verwaltung (Admin).
create table if not exists public.admin (
  email text primary key
);

-- ---------- Hilfsfunktionen ---------------------------------

-- E-Mail des angemeldeten Benutzers (klein geschrieben)
create or replace function public.meine_email()
returns text language sql stable as $$
  select lower(coalesce(auth.jwt() ->> 'email', ''))
$$;

create or replace function public.ist_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admin where lower(email) = public.meine_email())
$$;

-- Ist der angemeldete Benutzer aktiver Eigentümer dieser STWEG?
create or replace function public.ist_eigentuemer(p_stweg bigint)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.eigentuemer
    where stweg_id = p_stweg and aktiv and lower(email) = public.meine_email()
  )
$$;

-- Gleiche Prüfung für einen Storage-Ordnernamen (z. B. "3")
create or replace function public.ist_eigentuemer_ordner(p_ordner text)
returns boolean language sql stable security definer set search_path = public as $$
  select case when p_ordner ~ '^[0-9]+$'
              then public.ist_eigentuemer(p_ordner::bigint)
              else false end
$$;

-- ---------- Zugriffsregeln (Row Level Security) -------------

alter table public.stweg       enable row level security;
alter table public.eigentuemer enable row level security;
alter table public.beleg       enable row level security;
alter table public.admin       enable row level security;

-- STWEG: Eigentümer sehen ihre eigene, Admin sieht und ändert alle
drop policy if exists "stweg lesen"   on public.stweg;
drop policy if exists "stweg admin"   on public.stweg;
create policy "stweg lesen" on public.stweg for select to authenticated
  using (public.ist_admin() or public.ist_eigentuemer(id));
create policy "stweg admin" on public.stweg for all to authenticated
  using (public.ist_admin()) with check (public.ist_admin());

-- Eigentümer: jeder sieht nur die eigenen Einträge, Admin alles
drop policy if exists "eigentuemer lesen" on public.eigentuemer;
drop policy if exists "eigentuemer admin" on public.eigentuemer;
create policy "eigentuemer lesen" on public.eigentuemer for select to authenticated
  using (public.ist_admin() or lower(email) = public.meine_email());
create policy "eigentuemer admin" on public.eigentuemer for all to authenticated
  using (public.ist_admin()) with check (public.ist_admin());

-- Belege: aktive Eigentümer der STWEG lesen, Admin verwaltet
drop policy if exists "beleg lesen" on public.beleg;
drop policy if exists "beleg admin" on public.beleg;
create policy "beleg lesen" on public.beleg for select to authenticated
  using (public.ist_admin() or public.ist_eigentuemer(stweg_id));
create policy "beleg admin" on public.beleg for all to authenticated
  using (public.ist_admin()) with check (public.ist_admin());

-- Admin-Tabelle: man sieht nur, ob man selbst Admin ist. Ändern nur im SQL Editor.
drop policy if exists "admin selbst" on public.admin;
create policy "admin selbst" on public.admin for select to authenticated
  using (lower(email) = public.meine_email());

-- ---------- Rechte für angemeldete Benutzer -----------------
-- Neuere Supabase-Projekte geben neue Tabellen nicht mehr automatisch frei.
-- Was jemand wirklich sieht, entscheiden weiterhin die Regeln oben.
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.stweg, public.eigentuemer, public.beleg to authenticated;
grant select on public.admin to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on function public.meine_email(), public.ist_admin(),
  public.ist_eigentuemer(bigint), public.ist_eigentuemer_ordner(text) to authenticated;

-- ---------- Dateiablage (Storage) ---------------------------

-- Privater Bucket: Dateien nur über kurzlebige, signierte Links
insert into storage.buckets (id, name, public)
values ('belege', 'belege', false)
on conflict (id) do nothing;

-- Ordnerstruktur im Bucket: <stweg_id>/<jahr>/<zufallsname>.pdf
drop policy if exists "belege lesen"     on storage.objects;
drop policy if exists "belege hochladen" on storage.objects;
drop policy if exists "belege aendern"   on storage.objects;
drop policy if exists "belege loeschen"  on storage.objects;

create policy "belege lesen" on storage.objects for select to authenticated
  using (bucket_id = 'belege' and (
    public.ist_admin() or public.ist_eigentuemer_ordner((storage.foldername(name))[1])
  ));
create policy "belege hochladen" on storage.objects for insert to authenticated
  with check (bucket_id = 'belege' and public.ist_admin());
create policy "belege aendern" on storage.objects for update to authenticated
  using (bucket_id = 'belege' and public.ist_admin());
create policy "belege loeschen" on storage.objects for delete to authenticated
  using (bucket_id = 'belege' and public.ist_admin());

-- ---------- Ersten Admin eintragen --------------------------
-- Ersetze die Adresse durch deine eigene und führe diese Zeile aus:
-- insert into public.admin (email) values ('deine@adresse.ch');
