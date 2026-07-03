-- Private bucket for user speaking recordings, path convention:
-- recordings/{user_id}/{date}/{filename}. RLS restricts access to the
-- folder matching the requesting user's own id, mirroring every other
-- user-data table's `auth.uid() = user_id` pattern.
--
-- storage.objects already has RLS enabled by default on Supabase-managed
-- projects, so only the bucket + policies are created here.

insert into storage.buckets (id, name, public)
values ('recordings', 'recordings', false)
on conflict (id) do nothing;

create policy "own recordings only" on storage.objects
  for all
  using (bucket_id = 'recordings' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'recordings' and (storage.foldername(name))[1] = auth.uid()::text);
