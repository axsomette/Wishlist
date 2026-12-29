/** Lit un prix écrit à la française ou à l'anglaise : « 1 299,90 € », « $1,299.90 », 129.9 */
export function parsePrice(value: unknown): number | null {
  if (typeof value === 'number') return valid(value)
  if (typeof value !== 'string') return null
  // « 129€90 » → « 129,90 »
  const text = value.replace(/(\d)\s*€\s*(\d{2})(?!\d)/, '$1,$2')
    // Amazon oublie la virgule au-delà de mille : « 1 14999€ » → « 1 149,99€ »
    .replace(/(\d[\s\u00a0\u202f]\d{3})(\d{2})(?!\d)/, '$1,$2')
  const match = text.match(/\d(?:[\d.,'’\s\u00a0\u202f]*\d)?/)
  if (!match) return null
  let n = match[0].replace(/['’\s\u00a0\u202f]/g, '')
  const lastDot = n.lastIndexOf('.')
  const lastComma = n.lastIndexOf(',')
  const decimal = Math.max(lastDot, lastComma)
  if (decimal >= 0) {
    const decimals = n.length - decimal - 1
    const both = lastDot >= 0 && lastComma >= 0
    const repeated = n.split(n[decimal]).length > 2
    // Trois chiffres après un séparateur unique : c'est un séparateur de milliers.
    if ((decimals === 3 && !both) || repeated) n = n.replace(/[.,]/g, '')
    else n = n.slice(0, decimal).replace(/[.,]/g, '') + '.' + n.slice(decimal + 1)
  }
  return valid(Number(n))
}

function valid(n: number): number | null {
  return Number.isFinite(n) && n > 0 && n < 10_000_000 ? Math.round(n * 100) / 100 : null
}

const SYMBOLS: [RegExp, string][] = [
  [/€|\bEUR\b/i, 'EUR'],
  [/£|\bGBP\b/i, 'GBP'],
  [/\bCHF\b/i, 'CHF'],
  [/\bCAD\b|CA\$|C\$/i, 'CAD'],
  [/\$|\bUSD\b/i, 'USD'],
]

export function parseCurrency(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const code = value.trim().toUpperCase()
  if (/^[A-Z]{3}$/.test(code)) return code
  return SYMBOLS.find(([re]) => re.test(value))?.[1] ?? null
}
