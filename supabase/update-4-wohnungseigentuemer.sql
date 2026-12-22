-- ============================================================
-- Update 4: Eigentümer einer Wohnung
-- Er hat bei seiner Wohnung die gleichen Rechte wie ihr Verwalter und liest
-- die Belege der STWEG mit, in der sie liegt.
-- Für bestehende Installationen: einmal im Supabase "SQL Editor" ausführen,
-- nach Update 3. Darf mehrfach ausgeführt werden. Löscht keine Daten.
-- ============================================================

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

-- Sieht der STWEG-Verwalter diese Zuordnung? Ja, wenn es der Verwalter oder
-- Eigentümer einer Wohnung in seiner STWEG ist (sie haben Einsicht in die Belege).
create or replace function public.sieht_einsicht(p_objekt bigint, p_rolle text)
returns boolean language sql stable security definer set search_path = public as $$
  select p_rolle in ('verwalter', 'eigentuemer') and exists (
    select 1 from public.objekt w
    where w.id = p_objekt and w.stweg_id is not null and public.ist_verwalter(w.stweg_id))
$$;
