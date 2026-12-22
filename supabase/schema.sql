-- ============================================================
-- Belegportal – Datenbank-Setup für Supabase (Version 2)
-- Objekte (STWEG, Mietwohnung), Personen, Rollen, Dokumente.
-- Einmal komplett im Supabase "SQL Editor" ausführen.
-- Darf mehrfach ausgeführt werden. ACHTUNG: löscht die Tabellen
-- der Version 1 (stweg, eigentuemer, beleg) samt Inhalt.
-- ============================================================

-- ---------- Version 1 entfernen ----------------------------
drop policy if exists "belege lesen"     on storage.objects;
drop policy if exists "belege hochladen" on storage.objects;
drop policy if exists "belege aendern"   on storage.objects;
drop policy if exists "belege loeschen"  on storage.objects;
drop table if exists public.beleg cascade;
drop table if exists public.eigentuemer cascade;
drop table if exists public.stweg cascade;
drop function if exists public.ist_eigentuemer(bigint);
drop function if exists public.ist_eigentuemer_ordner(text);

-- ---------- Tabellen ----------------------------------------

create table if not exists public.admin (
  email text primary key
);

create table if not exists public.objekt (
  id       bigint generated always as identity primary key,
  typ      text not null check (typ in ('stweg', 'mietwohnung')),
  name     text not null,
  erstellt timestamptz not null default now()
);

-- Eine Mietwohnung kann in einer STWEG liegen. Ihr Verwalter und ihr Eigentümer
-- dürfen dann die Belege dieser STWEG lesen, Mieter nicht.
alter table public.objekt add column if not exists
  stweg_id bigint references public.objekt(id) on delete set null;

create table if not exists public.person (
  id       bigint generated always as identity primary key,
  name     text,
  email    text not null,
  erstellt timestamptz not null default now()
);
create unique index if not exists person_email on public.person (lower(email));

create table if not exists public.zuordnung (
  id        bigint generated always as identity primary key,
  person_id bigint not null references public.person(id) on delete cascade,
  objekt_id bigint not null references public.objekt(id) on delete cascade,
  rolle     text not null check (rolle in ('verwalter', 'eigentuemer', 'mieter')),
  von       date,
  bis       date,
  aktiv     boolean not null default true,
  erstellt  timestamptz not null default now(),
  unique (person_id, objekt_id, rolle),
  check (bis is null or von is null or bis >= von)
);

-- ---------- Hilfsfunktionen ---------------------------------

create or replace function public.meine_email()
returns text language sql stable as $$
  select lower(coalesce(auth.jwt() ->> 'email', ''))
$$;

create or replace function public.ist_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admin where lower(email) = public.meine_email())
$$;

-- Bin ich diese Person?
create or replace function public.ist_ich(p_person bigint)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.person where id = p_person and lower(email) = public.meine_email())
$$;

-- Darf ich dieses Objekt verwalten? Ja als aktiver Verwalter, und bei einer
-- Wohnung auch als ihr Eigentümer. Eigentümer einer STWEG dürfen nur lesen.
create or replace function public.ist_verwalter(p_objekt bigint)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.zuordnung z
      join public.person p on p.id = z.person_id
      join public.objekt o on o.id = z.objekt_id
    where z.objekt_id = p_objekt and z.aktiv
      and (z.rolle = 'verwalter' or (z.rolle = 'eigentuemer' and o.typ = 'mietwohnung'))
      and lower(p.email) = public.meine_email())
$$;

-- Habe ich Einsicht in diese STWEG, weil ich eine Wohnung darin verwalte oder besitze?
create or replace function public.hat_einsicht(p_stweg bigint)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.objekt w
    where w.stweg_id = p_stweg and w.typ = 'mietwohnung' and public.ist_verwalter(w.id))
$$;

-- Habe ich irgendeine aktive Rolle bei diesem Objekt (oder bin Admin)?
create or replace function public.ist_beteiligt(p_objekt bigint)
returns boolean language sql stable security definer set search_path = public as $$
  select public.ist_admin() or public.hat_einsicht(p_objekt) or exists (
    select 1 from public.zuordnung z join public.person p on p.id = z.person_id
    where z.objekt_id = p_objekt and z.aktiv and lower(p.email) = public.meine_email())
$$;

-- Darf ich Dokumente dieses Objekts aus diesem Geschäftsjahr sehen?
-- Mieter nur für Jahre ihrer Mietzeit (von/bis), alle anderen Rollen immer.
-- Verwalter und Eigentümer einer Wohnung lesen zusätzlich die Belege ihrer STWEG.
create or replace function public.darf_lesen(p_objekt bigint, p_jahr int)
returns boolean language sql stable security definer set search_path = public as $$
  select public.ist_admin() or public.hat_einsicht(p_objekt) or exists (
    select 1 from public.zuordnung z join public.person p on p.id = z.person_id
    where z.objekt_id = p_objekt and z.aktiv and lower(p.email) = public.meine_email()
      and (z.rolle in ('verwalter', 'eigentuemer')
           or (z.rolle = 'mieter'
               and (z.von is null or p_jahr >= extract(year from z.von)::int)
               and (z.bis is null or p_jahr <= extract(year from z.bis)::int))))
$$;

-- Sieht der STWEG-Verwalter diese Zuordnung? Ja, wenn es der Verwalter oder
-- Eigentümer einer Wohnung in seiner STWEG ist (sie haben Einsicht in die Belege).
create or replace function public.sieht_einsicht(p_objekt bigint, p_rolle text)
returns boolean language sql stable security definer set search_path = public as $$
  select p_rolle in ('verwalter', 'eigentuemer') and exists (
    select 1 from public.objekt w
    where w.id = p_objekt and w.stweg_id is not null and public.ist_verwalter(w.stweg_id))
$$;

-- Sehe ich diese Person? (Admin, ich selbst, Verwalter eines ihrer Objekte,
-- oder STWEG-Verwalter, wenn sie eine Wohnung in seiner STWEG verwaltet oder besitzt)
create or replace function public.sieht_person(p_person bigint)
returns boolean language sql stable security definer set search_path = public as $$
  select public.ist_admin() or public.ist_ich(p_person) or exists (
    select 1 from public.zuordnung z
    where z.person_id = p_person
      and (public.ist_verwalter(z.objekt_id) or public.sieht_einsicht(z.objekt_id, z.rolle)))
$$;

-- Eine Mietwohnung darf nur mit einer STWEG verknüpft werden
create or replace function public.pruefe_stweg_verknuepfung()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.stweg_id is not null then
    if new.typ <> 'mietwohnung' then
      raise exception 'Nur Mietwohnungen können in einer STWEG liegen.';
    end if;
    if not exists (select 1 from public.objekt where id = new.stweg_id and typ = 'stweg') then
      raise exception 'Eine Mietwohnung kann nur mit einer STWEG verknüpft werden.';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists objekt_stweg_pruefen on public.objekt;
create trigger objekt_stweg_pruefen before insert or update on public.objekt
  for each row execute function public.pruefe_stweg_verknuepfung();

-- ---------- Dokumente ---------------------------------------

create table if not exists public.dokument (
  id             bigint generated always as identity primary key,
  objekt_id      bigint not null references public.objekt(id) on delete cascade,
  jahr           int    not null check (jahr between 2000 and 2100),
  bezeichnung    text   not null,
  nummer         text,
  datei_pfad     text   not null unique,   -- Pfad im Storage-Bucket "dokumente"
  hochgeladen    timestamptz not null default now(),
  hochgeladen_von text  default public.meine_email()
);
create index if not exists dokument_objekt_jahr on public.dokument (objekt_id, jahr);

-- Gleiche Prüfungen für Storage-Pfade "<objekt>/<jahr>/<datei>"
create or replace function public.darf_lesen_pfad(p_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select case
    when (storage.foldername(p_name))[1] ~ '^[0-9]+$' and (storage.foldername(p_name))[2] ~ '^[0-9]+$'
      then public.darf_lesen((storage.foldername(p_name))[1]::bigint, (storage.foldername(p_name))[2]::int)
    else public.ist_admin() end
$$;

create or replace function public.darf_schreiben_pfad(p_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.ist_admin() or case
    when (storage.foldername(p_name))[1] ~ '^[0-9]+$'
      then public.ist_verwalter((storage.foldername(p_name))[1]::bigint)
    else false end
$$;

-- ---------- Zugriffsregeln (Row Level Security) -------------

alter table public.admin     enable row level security;
alter table public.objekt    enable row level security;
alter table public.person    enable row level security;
alter table public.zuordnung enable row level security;
alter table public.dokument  enable row level security;

drop policy if exists "admin selbst" on public.admin;
create policy "admin selbst" on public.admin for select to authenticated
  using (lower(email) = public.meine_email());

drop policy if exists "objekt lesen" on public.objekt;
drop policy if exists "objekt admin" on public.objekt;
create policy "objekt lesen" on public.objekt for select to authenticated
  using (public.ist_beteiligt(id) or (stweg_id is not null and public.ist_verwalter(stweg_id)));
create policy "objekt admin" on public.objekt for all to authenticated
  using (public.ist_admin()) with check (public.ist_admin());

drop policy if exists "person lesen" on public.person;
drop policy if exists "person admin" on public.person;
create policy "person lesen" on public.person for select to authenticated
  using (public.sieht_person(id));
create policy "person admin" on public.person for all to authenticated
  using (public.ist_admin()) with check (public.ist_admin());

drop policy if exists "zuordnung lesen" on public.zuordnung;
drop policy if exists "zuordnung admin" on public.zuordnung;
create policy "zuordnung lesen" on public.zuordnung for select to authenticated
  using (public.ist_admin() or public.ist_ich(person_id) or public.ist_verwalter(objekt_id)
         or public.sieht_einsicht(objekt_id, rolle));
create policy "zuordnung admin" on public.zuordnung for all to authenticated
  using (public.ist_admin()) with check (public.ist_admin());

drop policy if exists "dokument lesen"     on public.dokument;
drop policy if exists "dokument schreiben" on public.dokument;
create policy "dokument lesen" on public.dokument for select to authenticated
  using (public.darf_lesen(objekt_id, jahr));
create policy "dokument schreiben" on public.dokument for all to authenticated
  using (public.ist_admin() or public.ist_verwalter(objekt_id))
  with check (public.ist_admin() or public.ist_verwalter(objekt_id));

-- ---------- Registrierung nur für hinterlegte Adressen ------
-- Einschalten unter Authentication -> Hooks -> "Before User Created".
-- Der Text der Meldung steht auch in app.js (NICHT_HINTERLEGT).
create or replace function public.hook_nur_hinterlegte(event jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_email text := lower(trim(coalesce(event -> 'user' ->> 'email', '')));
begin
  if v_email <> '' and (
       exists (select 1 from public.person where lower(email) = v_email)
    or exists (select 1 from public.admin  where lower(email) = v_email)) then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error', jsonb_build_object(
    'http_code', 403, 'message', 'Anmeldung nicht möglich.'));
end;
$$;

-- ---------- Rechte für angemeldete Benutzer -----------------
-- Was jemand wirklich sieht, entscheiden die Regeln oben.
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.objekt, public.person, public.zuordnung, public.dokument to authenticated;
grant select on public.admin to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on all functions in schema public to authenticated;

-- Den Hook darf nur die Anmeldung von Supabase aufrufen
grant usage on schema public to supabase_auth_admin;
grant execute on function public.hook_nur_hinterlegte(jsonb) to supabase_auth_admin;
revoke execute on function public.hook_nur_hinterlegte(jsonb) from authenticated, anon, public;

-- ---------- Dateiablage (Storage) ---------------------------

insert into storage.buckets (id, name, public)
values ('dokumente', 'dokumente', false)
on conflict (id) do nothing;

drop policy if exists "dokumente lesen"     on storage.objects;
drop policy if exists "dokumente hochladen" on storage.objects;
drop policy if exists "dokumente aendern"   on storage.objects;
drop policy if exists "dokumente loeschen"  on storage.objects;

create policy "dokumente lesen" on storage.objects for select to authenticated
  using (bucket_id = 'dokumente' and public.darf_lesen_pfad(name));
create policy "dokumente hochladen" on storage.objects for insert to authenticated
  with check (bucket_id = 'dokumente' and public.darf_schreiben_pfad(name));
create policy "dokumente aendern" on storage.objects for update to authenticated
  using (bucket_id = 'dokumente' and public.darf_schreiben_pfad(name));
create policy "dokumente loeschen" on storage.objects for delete to authenticated
  using (bucket_id = 'dokumente' and public.darf_schreiben_pfad(name));

-- ---------- Ersten Admin eintragen --------------------------
-- (nur nötig, falls noch nicht geschehen)
-- insert into public.admin (email) values ('deine@adresse.ch') on conflict do nothing;
