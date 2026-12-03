-- Uploads use upsert, which also needs permission to look the object up. Each signed-in user may
-- only see objects inside their own folder (<user id>/...). Public image URLs are unaffected: the
-- bucket is public, so anyone can still view an image whose link they have.
create policy business_assets_select on storage.objects for select to authenticated
  using (bucket_id = 'business-assets' and (storage.foldername(name))[1] = (select auth.uid())::text);
