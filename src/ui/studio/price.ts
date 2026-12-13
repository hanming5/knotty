import { CatalogPrice } from '../../domain/materials/catalog'

const pesos = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 })
const cents = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' })

export const formatPrice = (amount: number) => (Number.isInteger(amount) ? pesos : cents).format(amount)

/** Blank means unknown. An invalid entry must leave the previous price in place. */
export function parsePrice(input: string): number | null | undefined {
  const text = input.trim()
  if (!text) return null
  if (!/^\$?\s*(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(text)) return undefined
  const parsed = CatalogPrice.safeParse(Number(text.replace(/[$,]/g, '')))
  return parsed.success ? parsed.data : undefined
}
