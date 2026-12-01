-- Storage buckets and policies. (Already applied.)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('business-assets', 'business-assets', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 5242880, allowed_mime_types = array['image/jpeg','image/png','image/webp'];
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('customer-uploads', 'customer-uploads', true, 4194304, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 4194304, allowed_mime_types = array['image/jpeg','image/png','image/webp'];
create policy business_assets_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'business-assets' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy business_assets_update on storage.objects for update to authenticated
  using (bucket_id = 'business-assets' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'business-assets' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy business_assets_delete on storage.objects for delete to authenticated
  using (bucket_id = 'business-assets' and (storage.foldername(name))[1] = (select auth.uid())::text);
