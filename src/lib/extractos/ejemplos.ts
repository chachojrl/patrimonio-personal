// Extractos inventados con la misma maquetación que los de verdad (solo para las pruebas).
import type { Trozo } from './leer'

const t = (x: number, y: number, s: string): Trozo => ({ x, y, s, w: s.length * 4 })
const fila = (y: number, ...c: [number, string][]) => c.map(([x, s]) => t(x, y, s))

export const SANTANDER: Trozo[][] = [[
  ...fila(796, [193, 'INCUMBENT:'], [253, 'PRUEBA GARCIA ANA']),
  ...fila(785, [193, 'CUENTA ONLINE SANTANDER:'], [327, 'ES1100491111111111111111']),
  ...fila(700, [39.4, '14/12/2026'], [144, 'Bizum De Luis Ficticio Soto Concepto Cena'], [431, '20,00 EUR'], [510, '159,00 EUR']),
  ...fila(688, [39.4, 'Fecha valor: 13/12/2026']),
  ...fila(670, [39.4, '14/12/2026'], [144, 'Pago Movil En Mercadona Centro, Madrid Es, Tarj.'], [431, '-21,00 EUR'], [510, '139,00 EUR']),
  ...fila(658, [39.4, 'Fecha valor: 12/12/2026'], [143.7, ':*111111']),
  ...fila(640, [39.4, '13/12/2026'], [144, 'Compra Meson Inventado, Madrid, Tarjeta 1111 , Comision 0,00'], [431, '-40,00 EUR'], [510, '160,00 EUR']),
  ...fila(628, [39.4, 'Fecha valor: 12/12/2026']),
  ...fila(610, [39.4, '10/12/2026'], [144, 'Transferencia Inmediata De Ana Prueba Garcia, Concepto'], [431, '200,00 EUR'], [510, '200,00 EUR']),
  ...fila(598, [39.4, 'Fecha valor: 10/12/2026'], [143.7, 'Traspaso']),
]]

/** Los mismos movimientos en el otro PDF de Santander: el que se imprime desde su web. No pone el nombre del banco. */
export const SANTANDER_WEB: Trozo[][] = [[
  ...fila(805.1, [185.9, 'Holder'], [226.5, 'Prueba Garcia Ana']),
  ...fila(791.6, [185.9, 'Account'], [231.9, 'ES11 0049 1111 1111 1111 1111']),
  ...fila(779.8, [185.9, 'Available balance'], [278.2, '159,00'], [309.4, '€']),
  ...fila(743.6, [37.5, 'Your account activity (30 nov 2026–30 dec 2026)']),
  ...fila(722, [39.9, 'Transaction date'], [143.8, 'Transaction'], [434.3, 'Amount'], [517.9, 'Balance']),
  ...fila(704.4, [39.9, '13 dec 2026'], [143.8, 'Bizum De Luis Ficticio Soto Concepto Cena'], [444.5, '20,00'], [466.1, '€'], [522.7, '159,00'], [549.1, '€']),
  ...fila(692.2, [39.9, 'Value date: 13 dec 2026']),
  ...fila(672.4, [39.9, '14 dec 2026'], [143.8, 'Pago Movil En Mercadona Centro, Madrid Es, Tarj.'], [439, '−'], [444.5, '21,00'], [466.1, '€'], [522.7, '139,00'], [549.1, '€']),
  ...fila(660.2, [39.9, 'Value date: 12 dec 2026']),
  ...fila(659.4, [143.4, ':*111111']),
  ...fila(640.4, [39.9, '13 dec 2026'], [143.8, 'Compra Meson Inventado, Madrid, Tarjeta 1111 , Comision 0,00'], [439, '−'], [444.5, '40,00'], [466.1, '€'], [522.7, '160,00'], [549.1, '€']),
  ...fila(628.2, [39.9, 'Value date: 12 dec 2026']),
  ...fila(608.4, [39.9, '10 dec 2026'], [143.8, 'Transferencia Inmediata De Ana Prueba Garcia, Concepto'], [439.7, '200,00'], [466.1, '€'], [522.7, '200,00'], [549.1, '€']),
  ...fila(596.2, [39.9, 'Value date: 10 dec 2026']),
  ...fila(595.4, [143.4, 'Traspaso']),
  ...fila(19.3, [35.1, 'Document on: 30 dec 2026'], [517.3, 'Page 1 of 1']),
]]

export const REVOLUT: Trozo[][] = [[
  ...fila(756, [409, 'Extracto en EUR']),
  ...fila(731, [415, 'Revolut Bank UAB Sucursal En España']),
  ...fila(688, [39.7, 'ANA PRUEBA GARCIA']),
  ...fila(665, [39.7, 'Calle Falsa 1'], [353, 'IBAN'], [376, 'ES2215831111111111111111']),
  ...fila(422, [39.7, 'Pendientes desde el 1 de diciembre de 2026']),
  ...fila(364, [42.7, '28 dic 2026'], [124.8, 'Bar Pendiente'], [335, '9,00€']),
  ...fila(241, [39.7, 'Transacciones de la cuenta desde el 1 de diciembre de 2026']),
  ...fila(230, [42.7, '1 dic 2026'], [104, '1 dic 2026'], [165.8, 'Pago de ANA PRUEBA GARCIA'], [417, '3.000,00€'], [526, '3.000,00€']),
  ...fila(222, [165.8, 'De ANA PRUEBA GARCIA, ES3321001111111111111111']),
  ...fila(210, [42.7, '10 dic 2026'], [104, '10 dic 2026'], [165.8, 'To Ana Prueba Garcia'], [335, '200,00€'], [526, '2.800,00€']),
  ...fila(202, [165.8, 'A Ana Prueba Garcia, ES1100491111111111111111']),
  ...fila(190, [42.7, '11 dic 2026'], [104, '11 dic 2026'], [165.8, 'To Ana Prueba Garcia'], [335, '1.000,00€'], [526, '1.800,00€']),
  ...fila(182, [165.8, 'A Ana Prueba Garcia, ES4415861111111111111111']),
  ...fila(170, [42.7, '12 dic 2026'], [104, '12 dic 2026'], [165.8, 'A cuenta de inversión'], [335, '300,00€'], [526, '1.500,00€']),
]]

export const TRADE_REPUBLIC: Trozo[][] = [[
  ...fila(732, [73.7, 'TRADE REPUBLIC BANK GMBH, SUCURSAL EN ESPAÑA']),
  ...fila(697, [75.2, 'ANA PRUEBA GARCIA'], [388, 'FECHA'], [434, '01 dic 2026 - 27 dic 2026']),
  ...fila(688, [75.2, 'Calle Falsa 1'], [388, 'IBAN'], [417, 'ES4415861111111111111111']),
  ...fila(472.7, [74.4, '01 dic']),
  ...fila(468.9, [113, 'Interés'], [160, 'Interest payment'], [388, '5,50 €'], [494, '5,50 €']),
  ...fila(465.1, [74.4, '2026']),
  ...fila(441, [74.4, '11 dic'], [160, 'Incoming transfer from ANA PRUEBA GARCIA']),
  ...fila(437.2, [113, 'Transferencia'], [388, '1.000,00 €'], [483, '1.005,50 €']),
  ...fila(433.4, [74.4, '2026'], [160, '(ES2215831111111111111111)']),
]]

export const IMAGIN: Trozo[][] = [[
  ...fila(719, [50, 'IBAN:'], [76, 'ES3321001111111111111111'], [270, 'Saldo disponible:'], [346, '10,00'], [364, '€']),
  ...fila(612, [50.8, 'Envio de dinero -'], [233.9, '01/12/2026'], [346, '-3.000,00'], [384, '€'], [449, '10,00'], [466, '€']),
  ...fila(583, [50.8, 'NOMINA (TRF)'], [233.9, '01/12/2026'], [346, '3.000,00'], [381, '€'], [449, '3.010,00'], [484, '€']),
]]

export const ACCIONES: Trozo[][] = [
  [
    ...fila(773, [396, 'Account Statement']), ...fila(760, [448, 'Generated on the 28 Dec 2026']), ...fila(645, [60, 'USD Account summary']),
    ...fila(588, [60, 'Total'], [178, 'US$0'], [260, 'US$1,170.00']), ...fila(550, [60, 'USD Portfolio breakdown']), ...fila(429, [60, 'Total'], [401, 'US$1,170.00']),
  ],
  [...fila(645, [60, 'EUR Account summary']), ...fila(588, [60, 'Total'], [178, '€0'], [265, '€2,000.50']), ...fila(429, [60, 'Total'], [432, '€2,000.50'])],
]

export const METALES: Trozo[][] = [[
  ...fila(756, [407, 'Extracto en XAU']), ...fila(743, [464, 'Generado el 29 dic 2026']),
  ...fila(467, [42.7, 'Total'], [128, '0,00€'], [170, '500,00€'], [213, '0,000000 XAU'], [299, '0,000000 XAU'], [384, '0,100000 XAU'], [503, '0,100000 XAU']),
]]

const CABECERA: [number, string][] = [[60, 'Date'], [178, 'Symbol'], [210, 'Type'], [281, 'Quantity'], [336, 'Price'], [385, 'Side'], [403, 'Value'], [458, 'Fees'], [500, 'Commission']]
const operacion = (y: number, ...c: string[]) => fila(y, ...c.map((s, i): [number, string] => [CABECERA[i][0], s]))

/** Acciones de Revolut con sus compras, una venta y dividendos (empresas e importes inventados). */
export const CORRETAJE: Trozo[][] = [
  [
    ...fila(773, [396, 'Account Statement']), ...fila(760, [448, 'Generated on the 28 Dec 2026']), ...fila(645, [60, 'USD Account summary']),
    ...fila(588, [60, 'Total'], [178, 'US$0'], [260, 'US$140']), ...fila(541, [60, 'USD Portfolio breakdown']),
    ...fila(527, [60, 'Symbol'], [97, 'Company'], [207, 'ISIN'], [285, 'Quantity'], [349, 'Price'], [401, 'Value'], [496, '% of Portfolio']),
    ...fila(500, [60, 'INVT'], [97, 'Inventada Inc'], [207, 'US0000000001'], [285, '3.5'], [349, 'US$40'], [401, 'US$140'], [514, '100%']),
    ...fila(429, [60, 'Total'], [401, 'US$140']),
    ...fila(389, [60, 'USD Transactions']), ...fila(375, ...CABECERA),
    ...fila(360, [60, '01 Dec 2026 10:00:00 GMT'], [210, 'Cash top-up'], [403, 'US$115'], [458, 'US$0'], [500, 'US$0']),
    ...operacion(345, '02 Dec 2026 15:00:00 GMT', 'INVT', 'Trade - Market', '2.5', 'US$45.60', 'Buy', 'US$115', 'US$0', 'US$1'),
    ...operacion(330, '10 Dec 2026 15:00:00 GMT', 'INVT', 'Trade - Market', '1', 'US$50', 'Buy', 'US$50', 'US$0', 'US$0'),
    ...fila(315, [60, '15 Dec 2026 10:00:00 GMT'], [178, 'INVT'], [210, 'Dividend'], [403, 'US$2.30'], [458, 'US$0'], [500, 'US$0']),
  ],
  [
    ...fila(645, [60, 'EUR Account summary']), ...fila(588, [60, 'Total'], [178, '€0'], [265, '€66']), ...fila(541, [60, 'EUR Portfolio breakdown']),
    ...fila(500, [60, 'FNDX'], [90, 'Fondo Ficticio ETF'], [280, 'IE0000000002'], [344, '6'], [402, '€11'], [432, '€66'], [514, '100%']),
    ...fila(429, [60, 'Total'], [432, '€66']),
    ...fila(389, [60, 'EUR Transactions']), ...fila(375, ...CABECERA),
    ...operacion(360, '03 Nov 2026 10:00:00 GMT', 'FNDX', 'Trade - Market', '10', '€10', 'Buy', '€101', '€0', '€1'),
    ...operacion(345, '05 Dec 2026 10:00:00 GMT', 'FNDX', 'Trade - Market', '4', '€9', 'Sell', '€36', '€0', '€0'),
  ],
]

export const ORO: Trozo[][] = [[
  ...fila(756, [407, 'Extracto en XAU']), ...fila(743, [464, 'Generado el 29 dic 2026']),
  ...fila(467, [42.7, 'Total'], [128, '0,00€'], [170, '180,00€'], [213, '0,000000 XAU'], [299, '0,001000 XAU'], [384, '0,051000 XAU'], [503, '0,050000 XAU']),
  ...fila(398, [39.7, 'Transacciones de la cuenta desde el 17 de septiembre de 2026 al 29 de diciembre de 2026']),
  ...fila(353, [42.7, '17 sept 2026'], [124.8, 'Conversión a XAU'], [417.2, '0,050000 XAU'], [503.6, '0,050000 XAU']),
  ...fila(345, [124.8, 'Comisión: 0,001000 XAU'], [417.2, '0,051000 XAU']),
  ...fila(340, [417.2, '200,00€']),
]]
