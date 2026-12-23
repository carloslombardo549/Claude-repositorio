-- Bucket privado. Sin políticas de escritura para usuarios: la subida pasa por el servidor, que valida tipo real y tamaño.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documentos', 'documentos', false, 20971520, array['application/pdf','image/jpeg','image/png','image/webp','text/plain','text/csv',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- La subconsulta se evalúa con la RLS de document_versions/documents del propio usuario.
create policy documentos_lectura on storage.objects for select to authenticated using (
  bucket_id = 'documentos' and exists (select 1 from public.document_versions v where v.storage_path = name));
create policy documentos_logo on storage.objects for select to authenticated using (
  bucket_id = 'documentos' and (storage.foldername(name))[2] = 'marca' and (storage.foldername(name))[1] in (select app.my_orgs()::text));
