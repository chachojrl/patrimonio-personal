-- Cuenta compartida: gastos pagados de su bolsillo (0021). Se ejecuta después de 15.
\set ON_ERROR_STOP 1
\set QUIET 1

\echo '--- Apuntar un gasto que pagó Ana de su bolsillo'
set role authenticated; select pruebas.como('yo');
select crear_cuenta_compartida('Salón', 'Rodrigo', 'pareja@ejemplo.com', 'Ana') as salon \gset
update config set mes_inicio = '2026-11-01' where cuenta_id = :'salon';
select pruebas.como('pareja'); select mis_cuentas() is not null;
select pruebas.como('yo');
select insertar_mes(:'salon', '{"id":"c1000000-0000-0000-0000-000000000001","fecha":"2026-11-01","titulo":"Salón"}', '[]',
  '[{"id":"c1000000-1111-0000-0000-000000000001","concepto":"Casa","orden":0}]', null);
select pruebas.como('pareja');
insert into expense_entries (id, expense_id, importe, nota, pagado_por) values
  ('c1000000-2222-0000-0000-000000000001', 'c1000000-1111-0000-0000-000000000001', 300, 'Mesa', '22222222-2222-2222-2222-222222222222');
select pruebas.ok((select pagado_por from expense_entries where id = 'c1000000-2222-0000-0000-000000000001') = '22222222-2222-2222-2222-222222222222',
  'Ana apunta que la mesa la pagó ella');
select pruebas.como('yo');
select pruebas.ok((select pagado_por from expense_entries where id = 'c1000000-2222-0000-0000-000000000001') is not null, 'yo veo quién la pagó');

\echo '--- Solo miembros, y solo en cuentas compartidas'
do $$ begin
  insert into expense_entries (expense_id, importe, pagado_por) values ('c1000000-1111-0000-0000-000000000001', 10, '33333333-3333-3333-3333-333333333333');
  raise exception 'FALLO: aceptó a alguien que no es miembro';
exception when raise_exception then
  if sqlerrm like 'FALLO%' then raise; end if;
  raise notice 'OK  quien pagó tiene que ser miembro de la cuenta';
end $$;
insert into expenses (id, month_id, concepto, importe, orden)
select 'c1000000-1111-0000-0000-0000000000f1', id, 'Café', 0, 99 from months
 where cuenta_id = mi_cuenta_personal() and estado = 'Abierto' order by fecha desc limit 1;
do $$ begin
  insert into expense_entries (expense_id, importe, pagado_por) values ('c1000000-1111-0000-0000-0000000000f1', 10, '11111111-1111-1111-1111-111111111111');
  raise exception 'FALLO: aceptó quién lo pagó en una cuenta personal';
exception when raise_exception then
  if sqlerrm like 'FALLO%' then raise; end if;
  raise notice 'OK  en la cuenta personal no se apunta quién lo pagó';
end $$;
do $$ begin
  update expense_entries set saldado = 'mañana' where id = 'c1000000-2222-0000-0000-000000000001';
  raise exception 'FALLO: aceptó una forma de saldar no válida';
exception when check_violation then raise notice 'OK  solo se salda desde la cuenta o por fuera';
end $$;

\echo '--- Saldar con el mes del apunte cerrado'
select insertar_mes(:'salon', '{"id":"c1000000-0000-0000-0000-000000000002","fecha":"2026-12-01","titulo":"Salón"}', '[]', '[]',
  'c1000000-0000-0000-0000-000000000001');
select pruebas.ok((select estado from months where id = 'c1000000-0000-0000-0000-000000000001') = 'Cerrado', 'noviembre queda cerrado');
do $$ begin
  update expense_entries set importe = 1 where id = 'c1000000-2222-0000-0000-000000000001';
  raise exception 'FALLO: cambió el importe con el mes cerrado';
exception when raise_exception then
  if sqlerrm like 'FALLO%' then raise; end if;
  raise notice 'OK  con el mes cerrado no se cambia el importe';
end $$;
update expense_entries set saldado = 'cuenta', devuelto_mes = 'c1000000-0000-0000-0000-000000000002', saldado_en = '2026-12-02'
 where id = 'c1000000-2222-0000-0000-000000000001';
select pruebas.ok((select saldado from expense_entries where id = 'c1000000-2222-0000-0000-000000000001') = 'cuenta',
  'se salda desde la cuenta común aunque noviembre esté cerrado');
select pruebas.ok((select ultimo_cambio from months where id = 'c1000000-0000-0000-0000-000000000002') is not null,
  'el mes de la devolución queda como cambiado');
reset role;
select pruebas.ok((select detalle -> 'cambios' -> 'saldado' from cambios where fila_id = 'c1000000-2222-0000-0000-000000000001' order by id desc limit 1) = '[null, "cuenta"]'::jsonb,
  'saldarlo queda en el historial');

\echo '--- La devolución de un mes cerrado no se cambia'
set role authenticated; select pruebas.como('yo');
update months set estado = 'Cerrado' where id = 'c1000000-0000-0000-0000-000000000002';
do $$ begin
  update expense_entries set saldado = null, devuelto_mes = null, saldado_en = null where id = 'c1000000-2222-0000-0000-000000000001';
  raise exception 'FALLO: deshizo una devolución de un mes cerrado';
exception when raise_exception then
  if sqlerrm like 'FALLO%' then raise; end if;
  raise notice 'OK  no se deshace una devolución de un mes cerrado';
end $$;
update months set estado = 'Abierto' where id = 'c1000000-0000-0000-0000-000000000002';
update expense_entries set saldado = null, devuelto_mes = null, saldado_en = null where id = 'c1000000-2222-0000-0000-000000000001';
select pruebas.ok((select saldado from expense_entries where id = 'c1000000-2222-0000-0000-000000000001') is null, 'con su mes abierto, se puede volver a dejar pendiente');

\echo '--- La devolución sale de un mes de la misma cuenta'
do $$ declare m uuid; begin
  select id into m from months where cuenta_id = mi_cuenta_personal() limit 1;
  update expense_entries set saldado = 'cuenta', devuelto_mes = m where id = 'c1000000-2222-0000-0000-000000000001';
  raise exception 'FALLO: aceptó una devolución desde otra cuenta';
exception when raise_exception then
  if sqlerrm like 'FALLO%' then raise; end if;
  raise notice 'OK  la devolución no puede salir de otra cuenta';
end $$;
update expense_entries set saldado = 'fuera', saldado_en = '2026-12-02' where id = 'c1000000-2222-0000-0000-000000000001';
select pruebas.ok((select saldado from expense_entries where id = 'c1000000-2222-0000-0000-000000000001') = 'fuera', 'se puede marcar como arreglado por fuera');

\echo '--- Nadie de fuera lo ve'
select pruebas.como('intruso');
select pruebas.ok((select count(*) from expense_entries where id = 'c1000000-2222-0000-0000-000000000001') = 0, 'quien no es miembro no ve el apunte');
\echo '=== 0021 OK'
