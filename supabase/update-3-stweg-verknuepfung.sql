-- ============================================================
-- Update 3: Mietwohnung kann in einer STWEG liegen
-- Für bestehende Installationen: einmal im Supabase "SQL Editor" ausführen.
-- (Neue Installationen führen einfach schema.sql aus, dort ist das enthalten.)
-- Darf mehrfach ausgeführt werden. Löscht keine Daten.
-- ============================================================

alter table public.objekt add column if not exists
  stweg_id bigint references public.objekt(id) on delete set null;

create or replace function public.hat_einsicht(p_stweg bigint)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.objekt w
    where w.stweg_id = p_stweg and w.typ = 'mietwohnung' and public.ist_verwalter(w.id))
$$;

create or replace function public.ist_beteiligt(p_objekt bigint)
returns boolean language sql stable security definer set search_path = public as $$
  select public.ist_admin() or public.hat_einsicht(p_objekt) or exists (
    select 1 from public.zuordnung z join public.person p on p.id = z.person_id
    where z.objekt_id = p_objekt and z.aktiv and lower(p.email) = public.meine_email())
$$;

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

create or replace function public.sieht_einsicht(p_objekt bigint, p_rolle text)
returns boolean language sql stable security definer set search_path = public as $$
  select p_rolle = 'verwalter' and exists (
    select 1 from public.objekt w
    where w.id = p_objekt and w.stweg_id is not null and public.ist_verwalter(w.stweg_id))
$$;

create or replace function public.sieht_person(p_person bigint)
returns boolean language sql stable security definer set search_path = public as $$
  select public.ist_admin() or public.ist_ich(p_person) or exists (
    select 1 from public.zuordnung z
    where z.person_id = p_person
      and (public.ist_verwalter(z.objekt_id) or public.sieht_einsicht(z.objekt_id, z.rolle)))
$$;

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

drop policy if exists "objekt lesen" on public.objekt;
create policy "objekt lesen" on public.objekt for select to authenticated
  using (public.ist_beteiligt(id) or (stweg_id is not null and public.ist_verwalter(stweg_id)));

drop policy if exists "zuordnung lesen" on public.zuordnung;
create policy "zuordnung lesen" on public.zuordnung for select to authenticated
  using (public.ist_admin() or public.ist_ich(person_id) or public.ist_verwalter(objekt_id)
         or public.sieht_einsicht(objekt_id, rolle));

grant execute on function public.hat_einsicht(bigint), public.sieht_einsicht(bigint, text)
  to authenticated;
