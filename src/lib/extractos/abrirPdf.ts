// Abre un PDF en el propio navegador (no se sube a ningún sitio) y saca el texto con su posición.
import type { Trozo } from './leer'

export async function textoDePdf(archivo: Blob): Promise<Trozo[][]> {
  // Se carga solo al importar: la librería pesa. La versión «legacy» funciona en iPhone con iOS menos reciente.
  const [pdfjs, worker] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
  ])
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  const tarea = pdfjs.getDocument({ data: new Uint8Array(await archivo.arrayBuffer()), verbosity: 0 })
  try {
    const doc = await tarea.promise
    const paginas: Trozo[][] = []
    for (let n = 1; n <= doc.numPages; n++) {
      const c = await (await doc.getPage(n)).getTextContent()
      paginas.push(c.items.flatMap((i) => ('str' in i && i.str.trim() ? [{ s: i.str, x: i.transform[4], y: i.transform[5], w: i.width }] : [])))
    }
    return paginas
  } catch (e) {
    if ((e as Error).name === 'PasswordException') throw new Error('El PDF tiene contraseña. Guarda una copia sin ella y vuelve a probar.')
    throw new Error('No se ha podido abrir el PDF.')
  } finally {
    await tarea.destroy()
  }
}
