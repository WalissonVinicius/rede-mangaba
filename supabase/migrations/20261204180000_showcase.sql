begin;

create table mangaba.projects (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users on delete cascade,
  member_id text not null references mangaba.members on delete cascade,
  created timestamptz not null default now(),
  data jsonb not null,
  office jsonb,
  video jsonb
);
create table mangaba.project_hearts (
  target text not null,
  voter uuid not null,
  primary key (target, voter)
);

create function public.mangaba_showcase_list(p_owner uuid, p_voter uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'profileId', (select member_id from mangaba.owners where user_id = p_owner),
    'projects', (
      select coalesce(jsonb_agg(p.data || jsonb_strip_nulls(jsonb_build_object(
        'id', p.id, 'authorId', p.member_id, 'author', m.profile->>'name',
        'createdAt', floor(extract(epoch from p.created) * 1000),
        'mine', coalesce(p.owner = p_owner, false), 'office', case when p.office is not null then
          jsonb_build_object('count', jsonb_array_length(p.office #> '{office,agents}'), 'publishedAt', p.office->'publishedAt', 'revision', p.office->'revision')
        end, 'video', p.video)) order by p.created desc), '[]'::jsonb)
      from mangaba.projects p join mangaba.members m on m.id = p.member_id where m.profile is not null
    ),
    'votes', (
      select coalesce(jsonb_object_agg(target, jsonb_build_object('count', total, 'liked', coalesce(liked, false))), '{}'::jsonb)
      from (select target, count(*) as total, bool_or(voter = p_voter) as liked from mangaba.project_hearts group by target) counts
    )
  );
$$;

create function public.mangaba_showcase_save(p_owner uuid, p_project uuid, p_data jsonb, p_remove_video boolean, p_video jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  profile_id text;
  project_id uuid;
begin
  select o.member_id into profile_id from mangaba.owners o join mangaba.members m on m.id = o.member_id
    where o.user_id = p_owner and m.profile is not null;
  if profile_id is null then return null; end if;
  if p_project is null then
    insert into mangaba.projects (owner, member_id, data, video) values (p_owner, profile_id, p_data, p_video) returning id into project_id;
  else
    update mangaba.projects set data = p_data, video = case when p_remove_video then null else coalesce(p_video, video) end
      where id = p_project and owner = p_owner returning id into project_id;
  end if;
  return project_id;
end;
$$;

create function public.mangaba_showcase_remove(p_owner uuid, p_project uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  delete from mangaba.projects where id = p_project and owner = p_owner;
  if not found then return false; end if;
  delete from mangaba.project_hearts where target = p_project::text;
  return true;
end;
$$;

create function public.mangaba_showcase_heart(p_target text, p_voter uuid, p_liked boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_target not in ('rede-mangaba', 'mangaba-chat', 'cnpjfy')
     and not exists (select from mangaba.projects where id::text = p_target) then return false; end if;
  if p_liked then
    insert into mangaba.project_hearts values (p_target, p_voter) on conflict do nothing;
  else
    delete from mangaba.project_hearts where target = p_target and voter = p_voter;
  end if;
  return true;
end;
$$;

create function public.mangaba_showcase_rooms()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(p.id, p.office), '{}'::jsonb)
  from mangaba.projects p join mangaba.members m on m.id = p.member_id
  where p.office is not null and m.profile is not null;
$$;

create function public.mangaba_showcase_publish(p_owner uuid, p_project uuid, p_expected text, p_office jsonb)
returns boolean language sql security definer set search_path = '' as $$
  with saved as (
    update mangaba.projects set office = p_office
    where id = p_project and owner = p_owner and coalesce(office->>'revision', '') = p_expected
    returning id
  ) select exists (select from saved);
$$;

revoke execute on function public.mangaba_showcase_list(uuid,uuid), public.mangaba_showcase_save(uuid,uuid,jsonb,boolean,jsonb),
  public.mangaba_showcase_remove(uuid,uuid), public.mangaba_showcase_heart(text,uuid,boolean),
  public.mangaba_showcase_rooms(), public.mangaba_showcase_publish(uuid,uuid,text,jsonb) from public, anon, authenticated;

grant execute on function public.mangaba_showcase_list(uuid,uuid), public.mangaba_showcase_save(uuid,uuid,jsonb,boolean,jsonb),
  public.mangaba_showcase_remove(uuid,uuid), public.mangaba_showcase_heart(text,uuid,boolean),
  public.mangaba_showcase_rooms(), public.mangaba_showcase_publish(uuid,uuid,text,jsonb) to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('mangaba-videos', 'mangaba-videos', false, 4194304, array['video/mp4','image/webp'])
on conflict (id) do nothing;

commit;
