-- =====================================================================
-- 0021 · Cuenta compartida: gastos que alguien paga de su bolsillo.
--
-- Lo normal es pagar con la tarjeta de la cuenta común. Como excepción, un
-- miembro puede pagar algo con su dinero (una mesa) y apuntarlo igualmente en
-- la cuenta compartida. Va en cada apunte (expense_entries), no en el gasto,
-- para poder marcar solo esa compra dentro de un concepto como «Casa».
--
-- - pagado_por: quién lo pagó de su bolsillo (null = la cuenta común, lo normal).
--   El apunte cuenta como gasto, pero no baja el saldo de la cuenta común
--   (el dinero no salió de ahí): la cuenta común le debe ese importe.
-- - saldado: cómo se le devolvió (null = pendiente).
--     'cuenta' → se le pagó desde la cuenta común, en el mes devuelto_mes
--                (ese mes baja el saldo de la cuenta, sin contar como gasto otra vez)
--     'fuera'  → lo arreglasteis por fuera; la cuenta común no se toca
-- - devuelto_mes: mes de la cuenta compartida en que salió la devolución.
-- - saldado_en: día en que se saldó.
--
-- Saldar se puede hacer aunque el mes del apunte esté cerrado (el mes de la
-- devolución, en cambio, tiene que estar abierto).
--
-- Ejecutar en Supabase → SQL Editor. Se puede ejecutar más de una vez.
-- =====================================================================

alter table public.expense_entries add column if not exists pagado_por uuid;
alter table public.expense_entries add column if not exists saldado text;
alter table public.expense_entries add column if not exists devuelto_mes uuid references public.months(id) on delete set null;
alter table public.expense_entries add column if not exists saldado_en date;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'entries_saldado_valido') then
    alter table public.expense_entries add constraint entries_saldado_valido
      check (saldado is null or (pagado_por is not null and saldado in ('cuenta', 'fuera')));
  end if;
end $$;

create index if not exists entries_devuelto_mes_idx on public.expense_entries(devuelto_mes) where devuelto_mes is not null;

-- Quien pagó tiene que ser miembro de la cuenta compartida, y la devolución sale de un mes de esa cuenta
create or replace function public.tg_pagado_de_su_bolsillo() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  cta uuid;
  tipo_cta text;
begin
  if new.pagado_por is null and new.devuelto_mes is null then return new; end if;
  select e.cuenta_id, c.tipo into cta, tipo_cta
    from expenses e join cuentas c on c.id = e.cuenta_id where e.id = new.expense_id;
  if new.pagado_por is not null then
    if tipo_cta is distinct from 'compartida' then
      raise exception 'Solo en una cuenta compartida se puede apuntar quién lo pagó.' using errcode = 'P0001';
    end if;
    if not exists (select 1 from cuenta_miembros m where m.cuenta_id = cta and m.user_id = new.pagado_por) then
      raise exception 'Quien lo pagó tiene que ser miembro de la cuenta.' using errcode = 'P0001';
    end if;
  end if;
  if new.devuelto_mes is not null
     and not exists (select 1 from months m where m.id = new.devuelto_mes and m.cuenta_id = cta) then
    raise exception 'La devolución tiene que salir de un mes de la misma cuenta.' using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists b_pagado_de_su_bolsillo on public.expense_entries;
create trigger b_pagado_de_su_bolsillo before insert or update on public.expense_entries
  for each row execute function public.tg_pagado_de_su_bolsillo();

-- Regla de "mes cerrado = solo lectura", con dos excepciones:
-- · quitar la marca de aportación (aportacion_cuenta) a un gasto, al borrar la cuenta (0006);
-- · saldar (o volver a dejar pendiente) un apunte pagado de su bolsillo, si el mes de la devolución está abierto.
create or replace function public.tg_hijos_mes() returns trigger
language plpgsql
set search_path = public
as $$
declare
  mid uuid;
  est text;
begin
  -- (IF anidados: las otras tablas no tienen estas columnas)
  if tg_op = 'UPDATE' and tg_table_name = 'expenses' then
    if old.aportacion_cuenta is not null and new.aportacion_cuenta is null
       and (to_jsonb(new) - 'aportacion_cuenta' - 'updated_at') = (to_jsonb(old) - 'aportacion_cuenta' - 'updated_at') then
      return new;
    end if;
  end if;

  if tg_op = 'UPDATE' and tg_table_name = 'expense_entries' then
    if (to_jsonb(new) - 'saldado' - 'devuelto_mes' - 'saldado_en' - 'updated_at')
       = (to_jsonb(old) - 'saldado' - 'devuelto_mes' - 'saldado_en' - 'updated_at') then
      if exists (select 1 from months m
                  where m.estado = 'Cerrado'
                    and m.id in (old.devuelto_mes, new.devuelto_mes)
                    and (old.devuelto_mes is distinct from new.devuelto_mes or old.saldado is distinct from new.saldado)) then
        raise exception 'La devolución es de un mes cerrado: reábrelo para cambiarla.' using errcode = 'P0001';
      end if;
      if new.devuelto_mes is not null then
        update months set ultimo_cambio = now() where id = new.devuelto_mes;
      end if;
      if old.devuelto_mes is not null and old.devuelto_mes is distinct from new.devuelto_mes then
        update months set ultimo_cambio = now() where id = old.devuelto_mes;
      end if;
      return new;
    end if;
  end if;

  if tg_table_name = 'expense_entries' then
    select e.month_id into mid from expenses e
     where e.id = case when tg_op = 'DELETE' then old.expense_id else new.expense_id end;
  elsif tg_op = 'DELETE' then
    mid := old.month_id;
  else
    mid := new.month_id;
  end if;

  select m.estado into est from months m where m.id = mid;
  if est = 'Cerrado' then
    raise exception 'El mes está cerrado: reábrelo para modificarlo.' using errcode = 'P0001';
  end if;

  update months set ultimo_cambio = now() where id = mid;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

-- Historial: apunta también quién lo pagó y cuándo se saldó
create or replace function public.tg_registrar_cambio() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  r jsonb;
  o jsonb;
  campos text[] := array['concepto', 'importe', 'fecha_vencimiento', 'fijo', 'presupuesto', 'titulo', 'estado',
                         'saldo_real_cuenta', 'valor_real_inversiones', 'tipo', 'origen', 'fecha', 'persona',
                         'devuelto_en', 'nota', 'reparto', 'pagado_por', 'saldado'];
  c text;
  dif jsonb := '{}'::jsonb;
  cuenta uuid;
  mes date;
  nombre text;
  detalle jsonb;
begin
  -- Escrituras hechas por otros triggers (aportaciones, «último cambio»…) no son de una persona
  if pg_trigger_depth() > 1 then return null; end if;

  if tg_op = 'DELETE' then r := to_jsonb(old); else r := to_jsonb(new); end if;
  if tg_op = 'UPDATE' then o := to_jsonb(old); end if;

  -- Aportaciones automáticas: las calcula el servidor, no se apuntan
  if coalesce(r ->> 'aportacion_de', r ->> 'aportacion_cuenta') is not null then return null; end if;

  if tg_op = 'UPDATE' then
    foreach c in array campos loop
      if r ? c and (r -> c) is distinct from (o -> c) then
        dif := dif || jsonb_build_object(c, jsonb_build_array(o -> c, r -> c));
      end if;
    end loop;
    if dif = '{}'::jsonb then return null; end if; -- solo cambió el orden, la fecha de modificación…
  end if;

  -- Filas que se copian al crear un mes (vacías o gastos fijos): ya se apunta «creó el mes»
  if tg_op = 'INSERT' and tg_table_name in ('incomes', 'expenses') then
    if coalesce((r ->> 'importe')::numeric, 0) = 0
       or exists (select 1 from months m where m.id = (r ->> 'month_id')::uuid and m.created_at = now()) then
      return null; -- now() = inicio de la transacción: el mes se acaba de crear en esta misma operación
    end if;
  end if;

  cuenta := (r ->> 'cuenta_id')::uuid;
  -- Se está borrando la cuenta entera (en cascada): no hay dónde apuntarlo
  if not exists (select 1 from cuentas where id = cuenta) then return null; end if;
  if tg_table_name = 'months' then
    mes := (r ->> 'fecha')::date;
    nombre := r ->> 'titulo';
  elsif tg_table_name = 'expense_entries' then
    select e.concepto, m.fecha into nombre, mes
      from expenses e join months m on m.id = e.month_id where e.id = (r ->> 'expense_id')::uuid;
  elsif tg_table_name = 'debts' then
    nombre := r ->> 'persona';
  else
    select m.fecha into mes from months m where m.id = (r ->> 'month_id')::uuid;
    nombre := coalesce(r ->> 'concepto', r ->> 'tipo');
  end if;

  detalle := jsonb_build_object('nombre', nombre, 'mes', mes);
  if tg_op = 'UPDATE' then
    detalle := detalle || jsonb_build_object('cambios', dif);
  else
    detalle := detalle || jsonb_strip_nulls(jsonb_build_object('importe', r -> 'importe', 'nota', r -> 'nota', 'concepto', r -> 'concepto', 'pagado_por', r -> 'pagado_por'));
  end if;

  insert into cambios (cuenta_id, user_id, tabla, fila_id, accion, detalle)
  values (cuenta, auth.uid(), tg_table_name, (r ->> 'id')::uuid,
          case tg_op when 'INSERT' then 'alta' when 'UPDATE' then 'cambio' else 'baja' end, detalle);

  -- Se guarda 3 meses (ver 0012)
  delete from cambios where cuenta_id = cuenta and creado_en < now() - interval '3 months';
  return null;
end $$;
