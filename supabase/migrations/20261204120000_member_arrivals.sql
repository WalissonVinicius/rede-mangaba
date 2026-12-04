-- Existing profiles have no reliable arrival date. Leave their dates unknown.
alter table mangaba.members add column joined_at timestamptz;

create function mangaba.record_member_arrival() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.joined_at is null and new.profile is not null and new.id not like 'doc-%' then
    new.joined_at := statement_timestamp();
  end if;
  return new;
end;
$$;

revoke all on function mangaba.record_member_arrival() from public, anon, authenticated;
create trigger record_member_arrival before insert on mangaba.members
for each row execute function mangaba.record_member_arrival();

create or replace function public.mangaba_directory() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  email text;
  mine text;
begin
  select u.email into email from auth.users u where u.id = uid and u.email_confirmed_at is not null;
  if email is not null then
    select o.member_id into mine from mangaba.owners o where o.user_id = uid;
    if mine is null then
      select c.id into mine from mangaba.members c where c.id = mangaba.claim_for(email)
        and not exists (select 1 from mangaba.owners o where o.member_id = c.id);
    end if;
    if not exists (select 1 from mangaba.members m where m.id = mine and m.profile is not null) then mine := null; end if;
  end if;
  return jsonb_build_object(
    'members', (select coalesce(jsonb_agg(m.profile || jsonb_strip_nulls(jsonb_build_object(
                     'id', m.id, 'photo', m.photo, 'joinedAt', m.joined_at))
                     order by m.joined_at desc nulls last, (m.joined_at is null and m.id like 'doc-%') desc, m.id), '[]'::jsonb)
                from mangaba.members m where m.profile is not null),
    'mine', mine, 'signedIn', email is not null
  );
end;
$$;

create or replace function public.mangaba_save_profile(p_profile jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  mine text;
  core jsonb := p_profile - 'photo';
  member mangaba.members%rowtype;
begin
  if core is null or not mangaba.valid_profile(core)
    or (p_profile ? 'photo' and jsonb_typeof(p_profile->'photo') not in ('string', 'null')) then
    raise sqlstate 'PT400' using message = 'Confira os campos e os links do perfil.';
  end if;
  mine := mangaba.write_profile(core);
  if p_profile ? 'photo' then
    update mangaba.members set photo = p_profile->>'photo' where id = mine;
  end if;
  select * into member from mangaba.members where id = mine;
  return jsonb_build_object('member', core || jsonb_strip_nulls(jsonb_build_object(
    'id', mine, 'photo', member.photo, 'joinedAt', member.joined_at)));
exception when check_violation then
  raise sqlstate 'PT400' using message = 'Use o endereço HTTPS de uma imagem pública.';
end;
$$;
