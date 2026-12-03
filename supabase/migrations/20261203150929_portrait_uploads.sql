insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('retratos-membros', 'retratos-membros', false, 4194304, array['image/webp']);

-- Only the owner's current profile can publish its private object, including after a retry or concurrent edit.
create function public.mangaba_portrait_published(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from mangaba.members m join mangaba.owners o on o.member_id = m.id
    where m.profile is not null and m.photo = 'https://mangaba.walisson.dev/api/retratos/' || p_path
      and split_part(p_path, '/', 1) = encode(sha256(convert_to('retratos-membros/' || o.user_id::text, 'UTF8')), 'hex')
  );
$$;
revoke all on function public.mangaba_portrait_published(text) from public;
grant execute on function public.mangaba_portrait_published(text) to anon, authenticated;
