-- Concurso do rosto da Mangaba: cada membro envia um personagem (com capa e material) e vota em um.
-- O servidor chama estas funções com a chave de serviço; o navegador nunca lê as tabelas.
begin;

create table mangaba.face_entries (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null unique references auth.users on delete cascade,
  created timestamptz not null default now(),
  data jsonb not null
);
create table mangaba.face_media (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users on delete cascade,
  kind text not null check (kind in ('capa', 'imagem', 'video', 'figurinha')),
  mime text not null,
  path text not null,
  poster text,
  created timestamptz not null default now()
);
create index face_media_owner on mangaba.face_media (owner, kind);
create table mangaba.face_votes (
  voter uuid primary key references auth.users on delete cascade,
  candidate text not null,
  voted timestamptz not null default now()
);
revoke all on mangaba.face_entries, mangaba.face_media, mangaba.face_votes from public, anon, authenticated;

create function mangaba.face_member(p_user uuid)
returns boolean language sql stable set search_path = '' as $$
  select exists (select from mangaba.owners o join mangaba.members m on m.id = o.member_id
    where o.user_id = p_user and m.profile is not null);
$$;

create function mangaba.face_files(p_owner uuid, p_with_cover boolean)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', f.id, 'kind', f.kind, 'src', '/api/rosto/midia/' || f.id,
    'poster', case when f.poster is not null then '/api/rosto/midia/' || f.id || '?capa=1' end)) order by f.created), '[]'::jsonb)
  from mangaba.face_media f where f.owner = p_owner and (p_with_cover or f.kind <> 'capa');
$$;

-- Só aparecem personagens com capa, de quem ainda tem perfil; só contam votos de quem ainda tem perfil.
-- O placar sai sempre daqui; quem decide mostrá-lo (só depois do fim) é o servidor.
create function public.mangaba_face_state(p_viewer uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'member', mangaba.face_member(p_viewer),
    'mine', (select candidate from mangaba.face_votes where voter = p_viewer),
    'entries', (
      select coalesce(jsonb_agg(e.data || jsonb_build_object('id', e.id, 'author', m.profile->>'name',
        'createdAt', floor(extract(epoch from e.created) * 1000), 'mine', coalesce(e.owner = p_viewer, false),
        'cover', '/api/rosto/midia/' || c.id, 'media', mangaba.face_files(e.owner, false)) order by e.created), '[]'::jsonb)
      from mangaba.face_entries e
      join mangaba.owners o on o.user_id = e.owner
      join mangaba.members m on m.id = o.member_id and m.profile is not null
      join lateral (select id from mangaba.face_media where owner = e.owner and kind = 'capa' order by created desc limit 1) c on true
    ),
    'draft', case when mangaba.face_member(p_viewer) then jsonb_build_object(
      'entry', (select data from mangaba.face_entries where owner = p_viewer), 'media', mangaba.face_files(p_viewer, true)) end,
    'votes', (
      select coalesce(jsonb_object_agg(candidate, total), '{}'::jsonb)
      from (select v.candidate, count(*) as total from mangaba.face_votes v where mangaba.face_member(v.voter) group by v.candidate) t
    )
  );
$$;

-- Um voto por conta: votar de novo troca o anterior. O servidor confere se o personagem existe.
create function public.mangaba_face_vote(p_voter uuid, p_candidate text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not mangaba.face_member(p_voter) then return false; end if;
  insert into mangaba.face_votes (voter, candidate) values (p_voter, p_candidate)
    on conflict (voter) do update set candidate = excluded.candidate, voted = now();
  return true;
end;
$$;

-- Um personagem por conta: salvar de novo atualiza o mesmo. Exige a capa.
create function public.mangaba_face_save(p_owner uuid, p_data jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not mangaba.face_member(p_owner)
     or not exists (select from mangaba.face_media where owner = p_owner and kind = 'capa') then return false; end if;
  insert into mangaba.face_entries (owner, data) values (p_owner, p_data)
    on conflict (owner) do update set data = excluded.data;
  return true;
end;
$$;

-- Registra um arquivo já gravado no Storage. A capa é única: a anterior sai e seus caminhos voltam para apagar.
-- Recusa com {"error": "perfil"} quem não tem perfil salvo e com {"error": "limite"} quem passou do limite desse tipo.
create function public.mangaba_face_media_add(p_owner uuid, p_kind text, p_mime text, p_path text, p_poster text, p_limit int)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  media_id uuid;
  removed jsonb := '[]'::jsonb;
begin
  if not mangaba.face_member(p_owner) then return jsonb_build_object('error', 'perfil'); end if;
  perform pg_advisory_xact_lock(hashtext('mangaba_face_media' || p_owner::text));
  if p_kind = 'capa' then
    with gone as (delete from mangaba.face_media where owner = p_owner and kind = 'capa' returning path, poster)
    select coalesce(jsonb_agg(path) || coalesce(jsonb_agg(poster) filter (where poster is not null), '[]'::jsonb), '[]'::jsonb)
      into removed from gone;
  elsif (select count(*) from mangaba.face_media where owner = p_owner and kind = p_kind) >= p_limit then
    return jsonb_build_object('error', 'limite');
  end if;
  insert into mangaba.face_media (owner, kind, mime, path, poster) values (p_owner, p_kind, p_mime, p_path, p_poster)
    returning id into media_id;
  return jsonb_build_object('id', media_id, 'removed', removed);
end;
$$;

create function public.mangaba_face_media_remove(p_owner uuid, p_media uuid)
returns jsonb language sql security definer set search_path = '' as $$
  with gone as (delete from mangaba.face_media where id = p_media and owner = p_owner returning path, poster)
  select (select jsonb_agg(path) || coalesce(jsonb_agg(poster) filter (where poster is not null), '[]'::jsonb) from gone);
$$;

create function public.mangaba_face_media_file(p_media uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('path', path, 'poster', poster, 'mime', mime) from mangaba.face_media where id = p_media;
$$;

revoke all on function mangaba.face_member(uuid), mangaba.face_files(uuid, boolean) from public, anon, authenticated;
revoke execute on function public.mangaba_face_state(uuid), public.mangaba_face_vote(uuid, text), public.mangaba_face_save(uuid, jsonb),
  public.mangaba_face_media_add(uuid, text, text, text, text, int), public.mangaba_face_media_remove(uuid, uuid),
  public.mangaba_face_media_file(uuid) from public, anon, authenticated;
grant execute on function public.mangaba_face_state(uuid), public.mangaba_face_vote(uuid, text), public.mangaba_face_save(uuid, jsonb),
  public.mangaba_face_media_add(uuid, text, text, text, text, int), public.mangaba_face_media_remove(uuid, uuid),
  public.mangaba_face_media_file(uuid) to service_role;

-- Privado: o site entrega cada arquivo por um link assinado. Vídeos sobem direto do aparelho, até 50 MB.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('mangaba-rosto', 'mangaba-rosto', false, 52428800,
  array['image/webp', 'video/mp4', 'video/quicktime', 'video/webm', 'video/3gpp', 'video/x-matroska'])
on conflict (id) do nothing;

commit;
