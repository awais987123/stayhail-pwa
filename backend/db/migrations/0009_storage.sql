-- Storage buckets for property photos (public — shown on offers) and
-- verification documents (private — only the uploader and admins can read).
-- Upload path convention, enforced by the policies below via
-- storage.foldername(name)[1]: "<owner_user_id>/<file>".

insert into storage.buckets (id, name, public)
values ('property-media', 'property-media', true)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public)
values ('verification-docs', 'verification-docs', false)
on conflict (id) do nothing;

create policy "property-media: public read"
  on storage.objects for select
  using (bucket_id = 'property-media');

create policy "property-media: owner can upload to their own folder"
  on storage.objects for insert
  with check (bucket_id = 'property-media' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "property-media: owner can delete their own files"
  on storage.objects for delete
  using (bucket_id = 'property-media' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "verification-docs: owner can read their own files"
  on storage.objects for select
  using (bucket_id = 'verification-docs' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "verification-docs: owner can upload to their own folder"
  on storage.objects for insert
  with check (bucket_id = 'verification-docs' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "verification-docs: admin can read all"
  on storage.objects for select
  using (bucket_id = 'verification-docs' and public.is_admin());
