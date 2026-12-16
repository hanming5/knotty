import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { testCatalog } from '../../domain/furniture/fixtures/catalog.test-util'
import { valueFields, type FieldSpec } from '../../domain/furniture/modules/fields'
import type { FurnitureModule } from '../../domain/furniture/modules/module'
import { benchVariantsOf } from '../../../bench/variants'
import { MODULES, type FurniturePlan } from '../../domain/furniture/modules/plan'
import { ServicesContext, type Services } from '../services'
import { CABINET_LABELS } from '../../domain/furniture/modules/cabinet'
import { CELL_DIAGRAMS, OPTION_DIAGRAMS } from './OptionDiagrams'
import { outOfRange, PlanFields } from './PlanFields'

describe('outOfRange', () => {
  it('names the bounds a typed measure breaks, and nothing when it holds', () => {
    expect([99, 100, 300, 301].map((v) => outOfRange(v, 100, 300))).toEqual(['Entre 100 y 300 mm.', null, null, 'Entre 100 y 300 mm.'])
    expect(outOfRange(-1, 0)).toBe('Mínimo 0 mm.')
    expect(outOfRange(5000, undefined, 4000)).toBe('Máximo 4000 mm.')
    expect(outOfRange(7)).toBeNull()
  })
})

const withoutPart = (fields: FieldSpec<FurniturePlan>[]): FieldSpec<FurniturePlan>[] =>
  fields.map((f) => {
    if (f.type === 'section' || f.type === 'numbers') return { ...f, fields: withoutPart(f.fields as FieldSpec<FurniturePlan>[]) } as FieldSpec<FurniturePlan>
    const { part: _part, ...rest } = f as typeof f & { part?: string }
    return rest as FieldSpec<FurniturePlan>
  })

const render = (module: FurnitureModule<FurniturePlan>, plan: FurniturePlan) =>
  renderToStaticMarkup(createElement(ServicesContext.Provider, { value: { catalog: testCatalog } as Services }, createElement(PlanFields as never, { module, plan, onChange: () => {} })))

describe('PlanFields and the part of a field', () => {
  it('draws the same form whether or not its fields declare a part', () => {
    for (const kind of ['cabinet', 'bed', 'table'] as const) {
      const module = MODULES[kind] as unknown as FurnitureModule<FurniturePlan>
      const bare = { ...module, fields: withoutPart(module.fields) }
      const plans = benchVariantsOf(kind).map(([, plan]) => plan as FurniturePlan)
      const onLegs = plans.filter((p) => (p.kind === 'cabinet' ? p.base === 'legs' : p.kind === 'bed' ? p.legs === 'legs' : p.kind === 'table' && p.legs === 'legs'))
      expect(onLegs.length).toBeGreaterThan(0)
      for (const plan of plans) expect(render(module, plan)).toBe(render(bare, plan))
    }
  })
})

describe('the drawings of a choice', () => {
  const choices = Object.values(MODULES).flatMap((module) => valueFields(module.fields as FieldSpec<FurniturePlan>[]).flatMap((f) => (f.type === 'choice' ? [f] : [])))

  it('a choice shown as cards has a drawing for every option, and a hint only for options it has', () => {
    const drawn = choices.filter((f) => f.key in OPTION_DIAGRAMS)
    expect(new Set(drawn.map((f) => f.key))).toEqual(new Set(Object.keys(OPTION_DIAGRAMS)))
    for (const f of drawn) expect(f.options.map(([value]) => value).filter((value) => !OPTION_DIAGRAMS[f.key][value])).toEqual([])
    for (const f of choices) expect(Object.keys(f.hints ?? {}).filter((value) => !f.options.some(([option]) => option === value))).toEqual([])
  })

  it('an opening has a drawing for everything it can hold', () => {
    expect(Object.keys(CABINET_LABELS.cell).filter((content) => !(content in CELL_DIAGRAMS.content))).toEqual([])
    expect(Object.keys(CABINET_LABELS.construction.drawerFronts.options).filter((mount) => !(mount in CELL_DIAGRAMS.drawerFronts))).toEqual([])
  })
})

describe('the trade words of the form', () => {
  it('offer the glossary beside the field that names them', () => {
    const [[, plan]] = benchVariantsOf('cabinet')
    const markup = render(MODULES.cabinet as unknown as FurnitureModule<FurniturePlan>, { ...(plan as FurniturePlan), base: 'kick' } as FurniturePlan)
    for (const word of ['Triplay', 'Canto', 'Zoclo', 'Armado']) expect(markup).toContain(`Qué es ${word}`)
  })
})
