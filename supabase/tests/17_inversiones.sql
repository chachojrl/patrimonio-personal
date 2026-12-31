-- Inversiones (0022). Se ejecuta después de 16.
\set ON_ERROR_STOP 1
\set QUIET 1

\echo '--- Inversiones'
set role authenticated; select pruebas.como('yo');
insert into inversion_movimientos (id, fecha, clave, nombre, sitio, tipo, cantidad, importe, importe_origen, moneda, referencia)
  values ('d1000000-0000-0000-0000-000000000001', '2026-01-10', 'US0000000001', 'Inventada', 'Revolut', 'compra', 0.0682265512, 50, 58.5, 'USD', 'r1');
select pruebas.ok((select cuenta_id = mi_cuenta_personal() and cantidad = 0.0682265512 and not estimado from inversion_movimientos where referencia = 'r1'), 'la compra va a mi cuenta personal, con todos los decimales');
insert into inversion_movimientos (clave, tipo, importe, retencion) values ('US0000000001', 'dividendo', 0.85, 0.15);
insert into inversion_movimientos (clave, tipo, cantidad) values ('US0000000001', 'split', -0.5);
do $$ begin
  insert into inversion_movimientos (clave, tipo, importe, referencia) values ('US0000000001', 'compra', 50, 'r1');
  raise exception 'FALLO: aceptó dos veces el mismo movimiento';
exception when unique_violation then raise notice 'OK  no se importa dos veces lo mismo';
end $$;
do $$ begin
  insert into inversion_movimientos (clave, tipo, importe) values ('US0000000001', 'regalo', 50);
  raise exception 'FALLO: aceptó un tipo que no existe';
exception when check_violation then raise notice 'OK  solo compras, ventas, dividendos y divisiones';
end $$;
do $$ begin
  insert into inversion_movimientos (clave, tipo, cantidad, importe) values ('US0000000001', 'venta', -1, 50);
  raise exception 'FALLO: aceptó una venta con cantidad negativa';
exception when check_violation then raise notice 'OK  la cantidad de una venta es positiva';
end $$;
select pruebas.ok((select valores_inversion = '[]'::jsonb from config where cuenta_id = mi_cuenta_personal()), 'sin valores al empezar');
do $$ begin
  update config set valores_inversion = '{}' where cuenta_id = mi_cuenta_personal();
  raise exception 'FALLO: aceptó unos valores que no son una lista';
exception when check_violation then raise notice 'OK  los valores son una lista';
end $$;

select pruebas.como('pareja');
select pruebas.ok((select count(*) from inversion_movimientos) = 0, 'Ana no ve mis inversiones');
update inversion_movimientos set importe = 1;
delete from inversion_movimientos;
do $$ begin
  insert into inversion_movimientos (cuenta_id, clave, tipo, importe) values (pruebas.personal('11111111-1111-1111-1111-111111111111'), 'X', 'compra', 1);
  raise exception 'FALLO: Ana apuntó algo en mi cuenta';
exception when others then
  if sqlerrm like 'FALLO%' then raise; end if;
  raise notice 'OK  Ana no puede apuntar en mi cuenta';
end $$;
select pruebas.como('yo');
select pruebas.ok((select count(*) = 3 and max(importe) = 50 from inversion_movimientos), 'Ana tampoco puede cambiar ni borrar las mías');
delete from inversion_movimientos;
reset role;
select pruebas.ok((select count(*) from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'inversion_movimientos') = 1, 'inversiones en tiempo real');
select pruebas.ok(not has_table_privilege('anon', 'public.inversion_movimientos', 'select'), 'sin sesión no se ve nada');
\echo '=== 0022 OK'
