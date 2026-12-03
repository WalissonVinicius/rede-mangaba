alter table mangaba.members add column photo text
  check (photo is null or (
    length(photo) <= 2048 and photo !~ '[[:space:][:cntrl:]]' and position(chr(92) in photo) = 0
    and photo ~ '^https://([[:alnum:]_-]+[.])+[[:alnum:]-]+(:[0-9]{1,5})?([/?#].*)?$'
  ));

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
    'members', (select coalesce(jsonb_agg(m.profile || jsonb_strip_nulls(jsonb_build_object('id', m.id, 'photo', m.photo))
                     order by (m.id like 'doc-%') desc, m.id), '[]'::jsonb)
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
  portrait text;
begin
  if core is null or not mangaba.valid_profile(core)
    or (p_profile ? 'photo' and jsonb_typeof(p_profile->'photo') not in ('string', 'null')) then
    raise sqlstate 'PT400' using message = 'Confira os campos e os links do perfil.';
  end if;
  mine := mangaba.write_profile(core);
  -- Clientes antigos editam os demais campos sem tocar na foto.
  if p_profile ? 'photo' then
    update mangaba.members set photo = p_profile->>'photo' where id = mine;
  end if;
  select photo into portrait from mangaba.members where id = mine;
  return jsonb_build_object('member', core || jsonb_strip_nulls(jsonb_build_object('id', mine, 'photo', portrait)));
exception when check_violation then
  raise sqlstate 'PT400' using message = 'Use o endereço HTTPS de uma imagem pública.';
end;
$$;

create or replace function public.mangaba_delete_profile() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  mine text;
begin
  mine := mangaba.write_profile(null);
  update mangaba.members set photo = null where id = mine;
  return jsonb_build_object('removed', true);
end;
$$;
