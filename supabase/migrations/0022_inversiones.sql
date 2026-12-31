-- =====================================================================
-- 0022 · Inversiones: compras, ventas y dividendos, para la renta.
--
-- - inversion_movimientos: cada compra, venta, dividendo o división de acciones.
--   «clave» identifica la inversión (el ISIN si se sabe). El importe va en euros:
--   lo pagado con comisiones, lo recibido al vender o lo cobrado. Si fue en otra
--   moneda, importe_origen guarda el importe original. «estimado»: el cambio a
--   euros es aproximado. «referencia» evita importar dos veces lo mismo.
-- - config.valores_inversion: lo que vale cada inversión según el último extracto.
--   Lista de objetos {clave, nombre, sitio, fecha, valor (en céntimos)}.
--
-- No cambia el dinero total ni ningún cálculo de los meses.
-- Misma seguridad que el resto: solo lo ven los miembros de la cuenta.
-- Ejecutar en Supabase → SQL Editor. Se puede ejecutar más de una vez.
-- =====================================================================

create table if not exists public.inversion_movimientos (
  id uuid primary key default gen_random_uuid(),
  cuenta_id uuid not null default public.mi_cuenta_personal() references public.cuentas(id) on delete cascade,
  user_id uuid default auth.uid() references auth.users(id) on delete set null,
  fecha date not null default current_date,
  clave text not null check (clave <> ''),
  nombre text not null default '',
  sitio text not null default '',
  tipo text not null check (tipo in ('compra', 'venta', 'dividendo', 'split')),
  cantidad numeric(24,10), -- participaciones; vacío si no se sabe. En un split, las que se suman o se quitan
  importe numeric(12,2) not null default 0 check (importe >= 0),
  importe_origen numeric(12,2) check (importe_origen is null or importe_origen >= 0),
  moneda text not null default 'EUR' check (moneda ~ '^[A-Z]{3}$'),
  retencion numeric(12,2) check (retencion is null or retencion >= 0), -- impuesto ya descontado de un dividendo
  estimado boolean not null default false,
  referencia text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint inversion_movimientos_cantidad check (cantidad is null or tipo = 'split' or cantidad > 0)
);
create index if not exists inversion_movimientos_cuenta_idx on public.inversion_movimientos(cuenta_id, fecha);
create unique index if not exists inversion_movimientos_referencia on public.inversion_movimientos(cuenta_id, referencia) where referencia is not null;

alter table public.inversion_movimientos enable row level security;
drop policy if exists miembro on public.inversion_movimientos;
create policy miembro on public.inversion_movimientos for all to authenticated
  using (public.es_miembro(cuenta_id)) with check (public.es_miembro(cuenta_id));
revoke all on public.inversion_movimientos from anon, public;
grant select, insert, update, delete on public.inversion_movimientos to authenticated;
drop trigger if exists updated_at on public.inversion_movimientos;
create trigger updated_at before update on public.inversion_movimientos
  for each row execute function public.tg_updated_at();

alter table public.config add column if not exists valores_inversion jsonb not null default '[]'::jsonb;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'config_valores_inversion_lista') then
    alter table public.config add constraint config_valores_inversion_lista
      check (jsonb_typeof(valores_inversion) = 'array' and jsonb_array_length(valores_inversion) <= 1000);
  end if;
end $$;

-- Tiempo real
do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  if not exists (
    select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'inversion_movimientos'
  ) then
    alter publication supabase_realtime add table public.inversion_movimientos;
  end if;
end $$;
