import type { Purchase } from '../../domain/estimate/purchase'

export interface CostPart {
  label: string
  /** What its priced items add up to; null when none of them has a price. */
  cost: number | null
  /** Items in it that have no price, so the subtotal leaves them out. */
  missing: string[]
  detail: string | null
  /** The section further down the page where its prices are changed. */
  priced: string
}

export const HARDWARE = 'Herrajes y consumibles'

const sumOf =(costs: (number | null)[]) => (costs.some((c) => c !== null) ? costs.reduce<number>((s, c) => s + (c ?? 0), 0) : null)
const litres = (n: number) => `${n.toLocaleString('es-MX', { maximumFractionDigits: 1 })} L`

/** The total in the parts it adds up, each with what it costs and what it leaves out; a part with nothing to buy is not listed. */
export function costParts(purchase: Purchase, sheetsLabel: string): CostPart[] {
  const banding = purchase.hardware.filter((r) => r.hardware.role === 'edge-banding')
  const fittings = purchase.hardware.filter((r) => r.hardware.role !== 'edge-banding')
  const containers = purchase.finish?.lines.flatMap((l) => l.containers) ?? []
  const parts: CostPart[] = [
    { label: sheetsLabel, cost: sumOf(purchase.sheets.map((s) => s.cost)), missing: purchase.sheets.filter((s) => s.cost === null).map((s) => s.material.name), detail: null, priced: sheetsLabel },
    { label: 'Cubrecanto', cost: sumOf(banding.map((r) => r.cost)), missing: banding.filter((r) => r.cost === null).map((r) => r.hardware.name), detail: banding.length ? `${banding.reduce((n, r) => n + r.count, 0)} m` : null, priced: HARDWARE },
    { label: 'Herrajes', cost: sumOf(fittings.map((r) => r.cost)), missing: fittings.filter((r) => r.cost === null).map((r) => r.hardware.name), detail: null, priced: HARDWARE },
    {
      label: 'Acabado',
      priced: 'Acabado',
      cost: sumOf(containers.map((c) => (c.sku.price === null ? null : c.sku.price * c.count))),
      missing: [...new Set(containers.filter((c) => c.sku.price === null).map((c) => c.sku.name))],
      // The cost is the containers bought, not the litres used; sandpaper and brushes are not counted.
      detail: containers.length ? `${containers.map((c) => `${c.count} ${c.count === 1 ? 'bote' : 'botes'} de ${litres(c.sku.litres)}`).join(' y ')} · sin lija ni brochas` : null,
    },
  ]
  return parts.filter((p, i) => i === 0 || p.cost !== null || p.missing.length)
}

/** A finish is in the total only when it has something to buy and all of it has a price. */
export const finishCounted = (containerPrices: (number | null)[]) => containerPrices.length > 0 && containerPrices.every((p) => p !== null)

/** What the total adds up, in words. */
export function totalCovers({ sheets, onlyPlywood, withBanding, withFinish }: { sheets: number; onlyPlywood: boolean; withBanding: boolean; withFinish: boolean }): string {
  const boards = onlyPlywood ? `${sheets === 1 ? 'hoja' : 'hojas'} de triplay` : sheets === 1 ? 'tablero' : 'tableros'
  const parts = [`${sheets} ${boards}`, 'herrajes', ...(withBanding ? ['cubrecanto'] : []), ...(withFinish ? ['acabado'] : [])]
  return `${parts.slice(0, -1).join(', ')} y ${parts.at(-1)}.`
}

export const sheetsHeading = (onlyPlywood: boolean) => (onlyPlywood ? 'Hojas de triplay' : 'Tableros')