-- Migración: activar Row Level Security en todas las tablas de public.
-- La app no usa la API de Supabase (PostgREST): el backend entra directo a Postgres
-- con el rol postgres, que tiene bypassrls, así que no lo afecta.
-- Sin políticas a propósito: la API de Supabase (anon / authenticated) no ve nada.
-- No agregar políticas tipo "using (true)": reabrirían las tablas.
do $$
declare t record;
begin
  for t in select tablename from pg_tables
           where schemaname = 'public' and not rowsecurity
  loop
    execute format('alter table public.%I enable row level security', t.tablename);
  end loop;
end $$;
