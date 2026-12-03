-- All member data stays behind the three directory functions.
create schema mangaba;
revoke all on schema mangaba from public, anon, authenticated;

create function mangaba.valid_profile(p jsonb) returns boolean
language plpgsql immutable strict set search_path = '' as $$
declare
  k text;
  item jsonb;
  u text;
begin
  if jsonb_typeof(p) <> 'object' or octet_length(p::text) > 65536
     or not (p ?& array['name','role','organization','location','bio','skills','links'])
     or (p - array['name','role','organization','location','bio','skills','links']) <> '{}'::jsonb then
    return false;
  end if;
  foreach k in array array['name','role','organization','location','bio'] loop
    if jsonb_typeof(p->k) <> 'string' or length(p->>k) > (case k
      when 'name' then 100 when 'role' then 160 when 'bio' then 1200 else 120 end) then return false; end if;
  end loop;
  if length(btrim(p->>'name')) < 2 or jsonb_typeof(p->'skills') <> 'array'
     or jsonb_typeof(p->'links') <> 'array' then return false; end if;
  if jsonb_array_length(p->'skills') > 12 or jsonb_array_length(p->'links') > 8 then return false; end if;
  for item in select value from jsonb_array_elements(p->'skills') loop
    if jsonb_typeof(item) <> 'string' or length(btrim(item #>> '{}')) not between 1 and 70 then return false; end if;
  end loop;
  for item in select value from jsonb_array_elements(p->'links') loop
    if jsonb_typeof(item) <> 'object' or not (item ?& array['label','url']) or item - array['label','url'] <> '{}'::jsonb
       or jsonb_typeof(item->'label') <> 'string' or length(btrim(item->>'label')) not between 1 and 60
       or jsonb_typeof(item->'url') <> 'string' then return false; end if;
    u := item->>'url';
    if length(u) > 2048 or u ~ '[[:space:][:cntrl:]]' or position(chr(92) in u) > 0 then return false; end if;
    if u !~* '^https?://([[:alnum:]_-]+([.][[:alnum:]_-]+)*|\[[0-9a-f:.]+\])(:[0-9]{1,5})?([/?#].*)?$'
       and u !~* '^mailto:[A-Z0-9._+!''*-]+@[A-Z0-9-]+([.][A-Z0-9-]+)+$' then return false; end if;
  end loop;
  return true;
end;
$$;

create table mangaba.members (
  id text primary key,
  profile jsonb check (mangaba.valid_profile(profile))
);
create table mangaba.claim_emails (
  email_hash text primary key check (email_hash ~ '^[a-f0-9]{64}$'),
  member_id text not null references mangaba.members(id)
);
create table mangaba.owners (
  user_id uuid primary key references auth.users(id) on delete cascade,
  member_id text not null unique references mangaba.members(id) deferrable initially deferred
);
alter table mangaba.members enable row level security;
alter table mangaba.claim_emails enable row level security;
alter table mangaba.owners enable row level security;
revoke all on all tables in schema mangaba from public, anon, authenticated;

create function mangaba.claim_for(confirmed_email text) returns text
language sql stable strict set search_path = '' as $$
  select member_id from mangaba.claim_emails
   where email_hash = encode(sha256(convert_to(lower(btrim(confirmed_email)), 'UTF8')), 'hex');
$$;

create function public.mangaba_directory() returns jsonb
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
    'members', (select coalesce(jsonb_agg(m.profile || jsonb_build_object('id', m.id) order by (m.id like 'doc-%') desc, m.id), '[]'::jsonb)
                from mangaba.members m where m.profile is not null),
    'mine', mine, 'signedIn', email is not null
  );
end;
$$;

create function mangaba.write_profile(p jsonb) returns text
language plpgsql set search_path = '' as $$
declare
  uid uuid := auth.uid();
  email text;
  candidate text;
  mine text;
begin
  select u.email into email from auth.users u where u.id = uid and u.email_confirmed_at is not null;
  if email is null then raise sqlstate 'PT401' using message = 'Confirme seu e-mail para alterar o perfil.'; end if;
  select member_id into mine from mangaba.owners where user_id = uid;
  if mine is null then
    candidate := mangaba.claim_for(email);
    if p is null and candidate is null then return null; end if;
    candidate := coalesce(candidate, gen_random_uuid()::text);
    insert into mangaba.owners (user_id, member_id) values (uid, candidate) on conflict do nothing;
    select member_id into mine from mangaba.owners where user_id = uid;
    if mine is null then raise sqlstate 'PT409' using message = 'Este perfil já está vinculado a outra conta.'; end if;
  end if;
  insert into mangaba.members(id, profile) values (mine, p)
    on conflict (id) do update set profile = excluded.profile;
  return mine;
end;
$$;

create function public.mangaba_save_profile(p_profile jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  mine text;
begin
  if p_profile is null or not mangaba.valid_profile(p_profile) then
    raise sqlstate 'PT400' using message = 'Confira os campos e os links do perfil.';
  end if;
  mine := mangaba.write_profile(p_profile);
  return jsonb_build_object('member', p_profile || jsonb_build_object('id', mine));
end;
$$;

create function public.mangaba_delete_profile() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform mangaba.write_profile(null);
  return jsonb_build_object('removed', true);
end;
$$;

revoke all on all functions in schema mangaba from public, anon, authenticated;
revoke all on function public.mangaba_directory(), public.mangaba_save_profile(jsonb), public.mangaba_delete_profile() from public, anon, authenticated;
grant execute on function public.mangaba_directory() to anon, authenticated;
grant execute on function public.mangaba_save_profile(jsonb), public.mangaba_delete_profile() to authenticated;
