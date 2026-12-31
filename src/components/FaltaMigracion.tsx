import { Card } from './ui'

/** Inversiones necesita una tabla nueva en la base de datos. */
export function FaltaMigracion() {
  return (
    <Card titulo="Falta un paso para usar Inversiones" className="mb-8">
      <p className="text-sm text-slate-600 dark:text-slate-300">
        En Supabase, abre <b>SQL Editor</b>, pega el contenido de{' '}
        <a className="font-medium text-marino-claro underline dark:text-sky-300" href="https://raw.githubusercontent.com/chachojrl/patrimonio-personal/main/supabase/migrations/0022_inversiones.sql" target="_blank" rel="noreferrer">0022_inversiones.sql</a>{' '}
        y pulsa <b>Run</b>. Después, vuelve a abrir la app.
      </p>
    </Card>
  )
}
