import { describe, expect, it } from 'vitest'
import { analyze } from '../../checks/analysis'
import { exampleBookcase } from '../fixtures/bookcase'
import { testCatalog } from '../fixtures/catalog.test-util'
import { allBenchVariants, benchVariantsOf } from '../../../../bench/variants'
import { buildPlan, type FurnitureKind, type FurniturePlan } from '../modules/plan'
import type { CabinetPlan, PlanCell } from '../modules/cabinet'
import { answerQuestion } from './answers'
import { normalize, parseIntent, type Intent } from './intent'

// Spanish requests and what Knotty reads in them without the expert; null is the expert's.

const variant = (kind: FurnitureKind, name: string): FurniturePlan => {
  const found = (benchVariantsOf(kind) as [string, FurniturePlan][]).find(([n]) => n === name)
  if (!found) throw new Error(`no variant ${name}`)
  return found[1]
}
const plans = {
  bookcase: variant('cabinet', 'librero'),
  drawers: variant('cabinet', 'cajonera'),
  nightstand: variant('cabinet', 'buró'),
  wallCabinet: variant('cabinet', 'alacena'),
  tv: variant('cabinet', 'mueble de TV'),
  sideboard: variant('cabinet', 'aparador con patas'),
  shoeRack: variant('shoeRack', 'abierta'),
  desk: variant('table', 'escritorio con 2 cajones a la izquierda'),
  dining: variant('table', 'comedor'),
  bed: variant('bed', 'individual, cabecera librero, cajones del lado izquierdo hacia la cabecera'),
  bedBoth: variant('bed', 'individual, sin cabecera, cajones de los dos lados hacia la cabecera'),
}
type PlanName = keyof typeof plans

/** The intent without the resulting plan, to read in a table. */
const read = (request: string, name: PlanName | null): Omit<Extract<Intent, { kind: 'edit' }>, 'plan'> | Intent | null => {
  const plan = name ? plans[name] : null
  const intent = parseIntent(request, plan, plan ? buildPlan(plan, testCatalog).design : exampleBookcase, testCatalog)
  if (intent?.kind !== 'edit') return intent
  const { plan: _, ...rest } = intent
  return rest
}

const edit = (field: string, value: string | number) => ({ kind: 'edit', field, value })
const fieldOf = (intent: Intent | null) => (intent?.kind === 'edit' ? intent.field : null)

describe('parseIntent', () => {
  const understood: [string, PlanName, ReturnType<typeof edit>][] = [
    // Overall measures, from the words on the form.
    ['Hazlo de 90 cm de ancho', 'bookcase', edit('dimensions.width', 900)],
    ['hazlo de 90 de ancho', 'bookcase', edit('dimensions.width', 900)],
    ['1.80 de alto', 'bookcase', edit('dimensions.height', 1800)],
    ['Que mida 2 m de alto.', 'bookcase', edit('dimensions.height', 2000)],
    ['35 cm de fondo', 'bookcase', edit('dimensions.depth', 350)],
    ['Cambia el ancho a 750 mm', 'bookcase', edit('dimensions.width', 750)],
    ['más angosto 10 cm', 'bookcase', edit('dimensions.width', 450)],
    ['Hazlo 5 cm más bajo', 'bookcase', edit('dimensions.height', 1750)],
    ['quítale 10 cm de alto', 'bookcase', edit('dimensions.height', 1700)],
    ['Hazla de 1.60 m de largo', 'dining', edit('dimensions.width', 1600)],
    ['más larga 20 cm', 'dining', edit('dimensions.width', 1700)],
    // Verbs that move one measure, by an amount or to one.
    ['Súbela 3 cm', 'dining', edit('dimensions.height', 780)],
    ['Bájala a 72 cm', 'dining', edit('dimensions.height', 720)],
    ['Alárgala 20 cm', 'dining', edit('dimensions.width', 1700)],
    ['acórtala a 1.40', 'dining', edit('dimensions.width', 1400)],
    ['Ensánchalo 10 cm', 'bookcase', edit('dimensions.width', 650)],
    ['Que quede de 76 de alto', 'dining', edit('dimensions.height', 760)],
    ['Hazlo de 180 de alto', 'bookcase', edit('dimensions.height', 1800)],
    ['Hazlo de 300 mm de alto', 'nightstand', edit('dimensions.height', 300)],
    // Counts, from the steppers and the cabinet's grid.
    ['agrega un cajón', 'drawers', edit('columns.drawers', 4)],
    ['Ponle un cajón más', 'drawers', edit('columns.drawers', 4)],
    ['quita un cajón', 'drawers', edit('columns.drawers', 2)],
    ['5 cajones', 'drawers', edit('columns.drawers', 5)],
    ['4 repisas', 'bookcase', edit('columns.shelves', 4)],
    ['otra repisa', 'bookcase', edit('columns.shelves', 5)],
    ['una repisa menos', 'bookcase', edit('columns.shelves', 3)],
    ['que tenga 6 repisas', 'bookcase', edit('columns.shelves', 6)],
    ['pon 2 puertas', 'wallCabinet', edit('columns.doors', 2)],
    ['una puerta', 'wallCabinet', edit('columns.doors', 1)],
    ['5 niveles', 'shoeRack', edit('levels', 5)],
    ['agrega un nivel', 'shoeRack', edit('levels', 5)],
    ['agrega un cajón', 'desk', edit('pedestal.drawers', 3)],
    ['3 cajones por lado', 'bed', edit('drawers.count', 3)],
    ['3 repisas', 'bed', edit('headboard.shelves', 3)],
    // Choices, from the module's labels.
    ['Sin zoclo', 'bookcase', edit('base', 'floor')],
    ['quita el zoclo', 'bookcase', edit('base', 'floor')],
    // A third base: «con patas», and undone, the one «sin» something: directly on the floor.
    ['con patas', 'bookcase', edit('base', 'legs')],
    ['Ponle patas', 'tv', edit('base', 'legs')],
    ['sin patas', 'sideboard', edit('base', 'floor')],
    ['quítale las patas', 'sideboard', edit('base', 'floor')],
    ['con zoclo', 'sideboard', edit('base', 'kick')],
    ['sin trasera', 'bookcase', edit('construction.back', 'none')],
    ['sin cubrecanto', 'bookcase', edit('edges', 'exposed')],
    ['cantos a la vista', 'dining', edit('edges', 'exposed')],
    ['con los cantos a la vista', 'shoeRack', edit('edges', 'exposed')],
    ['cubrecanto solo al frente', 'bookcase', edit('edges', 'fronts')],
    ['cubrecanto solo en los frentes', 'sideboard', edit('edges', 'fronts')],
    ['repisas fijas', 'bookcase', edit('construction.shelves', 'fixed')],
    ['puertas embutidas', 'wallCabinet', edit('construction.doors', 'inset')],
    ['sin anclar', 'bookcase', edit('wallMounted', 'no')],
    ['anclado al muro', 'bookcase', edit('wallMounted', 'yes')],
    ['anclada al muro', 'shoeRack', edit('wallMounted', 'yes')],
    ['con puertas', 'shoeRack', edit('front', 'doors')],
    ['ponle puertas', 'shoeRack', edit('front', 'doors')],
    ['sin puertas', 'shoeRack', edit('front', 'open')],
    ['con asiento arriba', 'shoeRack', edit('seat', 'yes')],
    ['Cabecera lisa', 'bed', edit('headboard.style', 'plain')],
    ['sin cabecera', 'bed', edit('headboard.style', 'none')],
    ['cajones de los dos lados', 'bed', edit('drawers.side', 'both')],
    ['colchón matrimonial', 'bed', edit('mattress', 'matrimonial')],
    ['cajonera a la derecha', 'desk', edit('pedestal.side', 'right')],
    ['sin cajonera', 'desk', edit('pedestal.side', 'none')],
    ['con repisa baja', 'dining', edit('shelf', 'yes')],
    // Metres in words, and other words for a measure.
    ['hazlo de dos metros de alto', 'bookcase', edit('dimensions.height', 2000)],
    ['2 metros diez de alto', 'bookcase', edit('dimensions.height', 2100)],
    ['un metro y medio de ancho', 'sideboard', edit('dimensions.width', 1500)],
    ['que tenga medio metro de fondo', 'sideboard', edit('dimensions.depth', 500)],
    ['de hondo 45', 'tv', edit('dimensions.depth', 450)],
    ['ponlo a 65 de alto', 'nightstand', edit('dimensions.height', 650)],
    ['ponle 50 cm de profundidad', 'tv', edit('dimensions.depth', 500)],
    ['ancho de 60 cm porfa', 'drawers', edit('dimensions.width', 600)],
    ['achícalo 5 cm de ancho', 'bookcase', edit('dimensions.width', 500)],
    ['angóstalo 20 cm', 'sideboard', edit('dimensions.width', 1400)],
    // «Largo» on a form without it is the width of a piece wider than tall.
    ['oye hazlo de dos metros de largo', 'tv', edit('dimensions.width', 2000)],
    // A measure and the way it moves, joined by a comma.
    ['más chaparro, 1.50', 'bookcase', edit('dimensions.height', 1500)],
    ['hazlo más hondo, 35 de fondo', 'bookcase', edit('dimensions.depth', 350)],
    ['más angostito, de 40', 'nightstand', edit('dimensions.width', 400)],
    ['Hazla más larga, de 180', 'dining', edit('dimensions.width', 1800)],
    // The measure of a part, from the field that says its range.
    ['patas de 20 cm', 'sideboard', edit('legHeight', 200)],
    ['patitas de 18 cm', 'sideboard', edit('legHeight', 180)],
    ['bájale las patas a 10 cm', 'sideboard', edit('legHeight', 100)],
    // The board, by its thickness or its id.
    ['hazlo de triplay de 12', 'bookcase', edit('material', 'T12')],
    ['ponle triplay de quince', 'sideboard', edit('material', 'T15')],
    ['triplay de 12 mm', 'wallCabinet', edit('material', 'T12')],
    ['material T15', 'nightstand', edit('material', 'T15')],
    ['cámbialo a T12', 'tv', edit('material', 'T12')],
    ['Usa triplay de 15 mm', 'dining', edit('material', 'T15')],
    // Counts said as the only ones, and with another word for the part.
    ['solo dos repisas', 'bookcase', edit('columns.shelves', 2)],
    ['una sola puerta', 'wallCabinet', edit('columns.doors', 1)],
    ['dos cajones nada más', 'drawers', edit('columns.drawers', 2)],
    ['que tenga 6 entrepaños', 'bookcase', edit('columns.shelves', 6)],
    ['ponle 2 repisas adentro', 'wallCabinet', edit('columns.shelves', 2)],
    // Choices, by other words than the form's.
    ['sin anclar a la pared', 'bookcase', edit('wallMounted', 'no')],
    ['ánclalo a la pared', 'nightstand', edit('wallMounted', 'yes')],
    ['fíjalo al muro', 'nightstand', edit('wallMounted', 'yes')],
    ['que quede fijo a la pared', 'nightstand', edit('wallMounted', 'yes')],
    ['desánclalo del muro', 'wallCabinet', edit('wallMounted', 'no')],
    ['sin manijas', 'wallCabinet', edit('construction.pulls', 'none')],
    ['con manijas', 'wallCabinet', edit('construction.pulls', 'handle')],
    ['ponle jaladeras', 'drawers', edit('construction.pulls', 'handle')],
    ['con uñero', 'drawers', edit('construction.pulls', 'notch')],
    ['ponle una muesca para abrir', 'wallCabinet', edit('construction.pulls', 'notch')],
    ['muesca en lugar de manija', 'sideboard', edit('construction.pulls', 'notch')],
    ['techo entre los laterales', 'bookcase', edit('construction.top', 'between')],
    ['cubierta encima', 'drawers', edit('construction.top', 'over')],
    ['tapa superior con dedos', 'drawers', edit('construction.top', 'fingers')],
    ['la cubierta con unión de dedos', 'nightstand', edit('construction.top', 'fingers')],
    ['bisagras por fuera', 'tv', edit('construction.hinges', 'outside')],
    ['pon las bisagras a la derecha', 'tv', edit('construction.hinges', 'right')],
    ['las bisagras del lado izquierdo', 'tv', edit('construction.hinges', 'left')],
    ['ponle zoclo de cocina', 'bookcase', edit('kick', 'kitchen')],
    ['las bisagras adentro porfa', 'sideboard', edit('construction.hinges', 'inside')],
    ['que se vean las bisagras', 'sideboard', edit('construction.hinges', 'outside')],
    ['las esquinas del cajón con dedos', 'nightstand', edit('construction.drawerCorners', 'fingers')],
    ['cajones con uniones de dedos', 'drawers', edit('construction.drawerCorners', 'fingers')],
    ['esquinas de los cajones atornilladas', 'sideboard', edit('construction.drawerCorners', 'screwed')],
    ['cajones atornillados en las esquinas', 'drawers', edit('construction.drawerCorners', 'screwed')],
    ['mejor las esquinas del cajón con tornillo', 'drawers', edit('construction.drawerCorners', 'screwed')],
    ['cajones embutidos', 'nightstand', edit('construction.drawerFronts', 'inset')],
    ['cajones sobrepuestos', 'drawers', edit('construction.drawerFronts', 'overlay')],
    ['los frentes de los cajones embutidos', 'drawers', edit('construction.drawerFronts', 'inset')],
    ['que los cajones queden metidos al ras', 'sideboard', edit('construction.drawerFronts', 'inset')],
    ['las puertas al ras', 'tv', edit('construction.doors', 'inset')],
    ['que las puertas queden sobrepuestas', 'tv', edit('construction.doors', 'overlay')],
    ['que las puertas sean de correr', 'tv', edit('construction.doors', 'sliding')],
    ['ponle las puertas sobrepuestas', 'sideboard', edit('construction.doors', 'overlay')],
    ['con puertas corredizas mejor', 'sideboard', edit('construction.doors', 'sliding')],
    ['frentes planos', 'sideboard', edit('construction.fronts', 'flat')],
    ['ponle ranuras a los frentes', 'tv', edit('construction.fronts', 'grooved')],
    ['con respaldo', 'wallCabinet', edit('construction.back', 'nailed')],
    ['que lleve tapa trasera', 'tv', edit('construction.back', 'nailed')],
    ['repisas ajustables', 'bookcase', edit('construction.shelves', 'movable')],
    ['quiero poder mover las repisas', 'tv', edit('construction.shelves', 'movable')],
    ['ensamble con minifix', 'tv', edit('assembly', 'cams')],
    ['que se arme con pernos', 'tv', edit('assembly', 'bolts')],
    ['con tornillos minifix para desarmarlo', 'drawers', edit('assembly', 'cams')],
    ['ensamble fijo con cola', 'nightstand', edit('assembly', 'glued')],
    ['quiero que quede todo pegado', 'tv', edit('assembly', 'glued')],
    ['con patitas', 'bookcase', edit('base', 'legs')],
    ['que tenga patas', 'tv', edit('base', 'legs')],
    ['quiero que tenga zoclo abajo', 'nightstand', edit('base', 'kick')],
    ['cámbiale el zoclo por patas', 'drawers', edit('base', 'legs')],
    ['que quede a ras de piso', 'tv', edit('base', 'floor')],
    ['déjale las patas derechas', 'sideboard', edit('legStyle', 'straight')],
    // The words a person uses for an option, not the form's.
    ['que sea matrimonial', 'bed', edit('mattress', 'matrimonial')],
    ['queen size', 'bed', edit('mattress', 'queen')],
    ['cama king', 'bed', edit('mattress', 'king')],
    ['cajones a la derecha', 'bed', edit('drawers.side', 'right')],
    ['cajones de ambos lados', 'bed', edit('drawers.side', 'both')],
    ['pon los cajones a la derecha', 'desk', edit('pedestal.side', 'right')],
    ['cajones del lado derecho', 'desk', edit('pedestal.side', 'right')],
    ['sin cajones', 'desk', edit('pedestal.side', 'none')],
    ['con esquinas redondeadas', 'dining', edit('corners', 'rounded')],
    ['ancla a la pared', 'sideboard', edit('wallMounted', 'yes')],
    ['que tenga lugar para botas', 'shoeRack', edit('bootLevel', 'yes')],
    ['que me pueda sentar', 'shoeRack', edit('seat', 'yes')],
    ['sin puerta', 'wallCabinet', edit('columns', 'remove the doors')],
  ]
  it.each(understood)('«%s» on the %s', (request, name, expected) => expect(read(request, name)).toEqual(expected))

  const questions: [string, string][] = [
    ['¿cuántas hojas?', 'sheets'],
    ['¿Cuántas hojas de triplay necesito?', 'sheets'],
    ['cuanto cuesta', 'cost'],
    ['¿Y cuánto me va a costar?', 'cost'],
    ['¿Cuánto mide?', 'measures'],
    ['¿qué medidas tiene?', 'measures'],
    ['cuántas láminas se ocupan', 'sheets'],
    ['cuántos triplays necesito', 'sheets'],
    ['¿Cuánto triplay lleva?', 'sheets'],
    ['¿En cuánto me sale?', 'cost'],
    ['oye ¿y qué precio tiene?', 'cost'],
    ['cuánto sale así como está', 'cost'],
    ['de qué medida es', 'measures'],
    ['redondea el canto de enfrente de la cubierta 3 mm', 'edges'],
    ['¿se pueden redondear las orillas?', 'edges'],
    ['quiero los cantos redondeados', 'edges'],
    ['ponle chaflán a la tapa', 'edges'],
    ['mátale las aristas', 'edges'],
  ]
  it.each(questions)('«%s» is a question about %s, with or without a plan', (request, topic) => {
    expect(read(request, 'bookcase')).toEqual({ kind: 'question', topic })
    expect(read(request, null)).toEqual({ kind: 'question', topic })
  })

  const forTheExpert: [string, PlanName | null][] = [
    // Doubt or negation; several things where one of them does not read one way, or two of them change the same thing.
    ['no le pongas cajones', 'drawers'],
    ['No, sin zoclo', 'bookcase'],
    ['sin zoclo, y más alto', 'bookcase'],
    ['sin zoclo y que se vea bonito', 'bookcase'],
    ['quítale las patas y ponle zoclo', 'sideboard'],
    ['de 90 de ancho y de 80 de ancho', 'bookcase'],
    ['sin zoclo, sin trasera, anclado al muro y de 90 de ancho', 'bookcase'],
    ['sin zoclo pero con trasera', 'bookcase'],
    ['¿sin zoclo?', 'bookcase'],
    ['hazlo de 90 o 100 de ancho', 'bookcase'],
    // Words it does not know, or a request that does not say enough.
    ['hazlo más bonito', 'bookcase'],
    // A verb that moves a measure the other way than its amount, or without one, or a measure the form does not have.
    ['Bájale 5 cm', 'bookcase'],
    ['Súbela 10 cm', 'wallCabinet'],
    // A whole number without a unit that would leave the measure far from what it is: centimetres or millimetres, the expert asks.
    ['Hazlo de 18 de alto', 'bookcase'],
    ['Hazlo de 300 de alto', 'nightstand'],
    ['Súbela a 70 cm', 'dining'],
    ['Bájala a 80', 'dining'],
    ['Súbela', 'dining'],
    ['Alárgalo 20 cm', 'bookcase'],
    ['Hazla de 120 cm', 'drawers'],
    ['Hazla de 3 metros', 'drawers'],
    ['600 de ancho', 'bookcase'],
    ['Agrega un cajón abajo', 'bookcase'],
    ['agrega un cajón', 'bookcase'],
    ['agrega cajones', 'drawers'],
    ['Quita el cajón de arriba y deja el hueco', 'drawers'],
    ['Ponle un listón para colgarla', 'drawers'],
    ['¿cuánto cuesta la corredera?', 'bookcase'],
    ['abierta', 'shoeRack'],
    ['Que aguante libros pesados', 'bookcase'],
    // Ambiguous in this plan: several openings, drawers on both sides, a measure the form does not have.
    ['4 repisas', 'tv'],
    ['agrega un cajón', 'bedBoth'],
    ['3 cajones', 'bed'],
    ['de 1 m de ancho', 'dining'],
    ['más ancho 10 cm', 'bed'],
    ['pon 3 puertas', 'wallCabinet'],
    ['20 cajones', 'drawers'],
    ['5 cm de ancho', 'bookcase'],
    ['hazlo de 4 m de alto', 'bookcase'],
    // Metres in words without the measure they are, and «largo» on a piece taller than wide.
    ['hazlo de dos metros', 'bookcase'],
    ['hazla de metro veinte de largo', 'wallCabinet'],
    // A measure that moves the other way than its words, names two measures, or may be how much more.
    ['más alto, de 1.50', 'bookcase'],
    ['más bajo, de 60 cm de ancho', 'bookcase'],
    ['más bonito, de 90', 'bookcase'],
    ['ponle 10 cm de alto', 'bookcase'],
    // A part's measure the piece does not have, out of its range, or against its verb.
    ['patas de 20 cm', 'bookcase'],
    ['patas de 50 cm', 'sideboard'],
    ['súbele las patas a 10 cm', 'sideboard'],
    ['patas cónicas de 20 cm', 'sideboard'],
    // A board the form does not offer.
    ['de MDF', 'bookcase'],
    ['hazlo en mdf de 18', 'nightstand'],
    ['triplay de 9', 'bookcase'],
    ['cámbialo a T99', 'bookcase'],
    // Counts that contradict themselves, and other words about a part the piece does not have.
    ['otra puerta nada más', 'wallCabinet'],
    ['una sola repisa', 'tv'],
    ['sin manijas', 'bookcase'],
    ['bisagras por fuera', 'drawers'],
    ['bisagras a la derecha', 'drawers'],
    ['cajones embutidos', 'bookcase'],
    ['con uñero', 'bookcase'],
    // Other words that still do not say one thing.
    ['que quede fijo', 'nightstand'],
    ['las puertas lisas', 'tv'],
    ['al ras', 'tv'],
    ['sin tiradores ni nada', 'nightstand'],
    ['no lo ancles al muro', 'sideboard'],
    // Out of the form's range, or without a plan.
    ['sin zoclo', null],
    ['Hazlo de 90 cm de ancho', null],
  ]
  it.each(forTheExpert)('«%s» on the %s goes to the expert', (request, name) => expect(read(request, name)).toBeNull())

  const several: [string, PlanName, [string, string | number][]][] = [
    ['90 de ancho y con puertas', 'shoeRack', [['dimensions.width', 900], ['front', 'doors']]],
    ['hazlo de 2 m de alto y 40 de fondo', 'bookcase', [['dimensions.height', 2000], ['dimensions.depth', 400]]],
    ['sin zoclo, sin trasera y anclado al muro', 'bookcase', [['base', 'floor'], ['construction.back', 'none'], ['wallMounted', 'yes']]],
    ['Sin trasera, de 90 de ancho', 'bookcase', [['construction.back', 'none'], ['dimensions.width', 900]]],
  ]
  it.each(several)('«%s» on the %s is every one of its changes', (request, name, edits) => {
    expect(read(request, name)).toMatchObject({ kind: 'several', edits: edits.map(([field, value]) => ({ field, value })) })
  })

  it('several changes land in one plan, with nothing else moved', () => {
    const intent = read('hazlo de 2 m de alto y 40 de fondo', 'bookcase')
    const { dimensions, ...rest } = plans.bookcase as Extract<FurniturePlan, { kind: 'cabinet' }>
    expect(intent).toMatchObject({ kind: 'several', plan: { ...rest, dimensions: { ...dimensions, height: 2000, depth: 400 } } })
  })

  const openings: [string, PlanName, string, (cells: string[][]) => void][] = [
    ['ponle puertas', 'bookcase', 'doors on the whole front', (cells) => expect(cells).toEqual([['door 1']])],
    ['ponle puertas a los huecos abiertos', 'tv', 'doors on the open niches', (cells) => expect(cells).toEqual([['door 1'], ['door 1'], ['door 1']])],
    ['con puertas', 'nightstand', 'doors on the open niches', (cells) => expect(cells).toEqual([['door 1', 'drawer null']])],
    ['quítale las puertas', 'tv', 'remove the doors', (cells) => expect(cells).toEqual([['open null'], ['open null'], ['open null']])],
    ['sin puertas', 'wallCabinet', 'remove the doors', (cells) => expect(cells).toEqual([['open null']])],
    ['divídela en dos columnas', 'drawers', 'split into two columns', (cells) => expect(cells).toEqual([['drawer null', 'drawer null', 'drawer null'], ['drawer null', 'drawer null', 'drawer null']])],
    ['ponle una división vertical en medio', 'wallCabinet', 'split into two columns', (cells) => expect(cells).toEqual([['door 1'], ['door 1']])],
  ]
  it.each(openings)('«%s» on the %s changes its openings without saying where, and still builds', (request, name, value, check) => {
    const intent = parseIntent(request, plans[name], buildPlan(plans[name], testCatalog).design, testCatalog)
    if (intent?.kind !== 'edit' || intent.plan.kind !== 'cabinet') throw new Error(`not read: ${JSON.stringify(intent)}`)
    expect([intent.field, intent.value]).toEqual(['columns', value])
    check(intent.plan.columns.map((c) => c.cells.map((cell) => `${cell.content} ${cell.doors}`)))
    expect(analyze(buildPlan(intent.plan, testCatalog).design, testCatalog).valid).toBe(true)
  })

  it('a door over an opening wider than 600 mm goes in two leaves', () => {
    const wide = { ...plans.bookcase, dimensions: { ...(plans.bookcase as Extract<FurniturePlan, { kind: 'cabinet' }>).dimensions, width: 900 } } as FurniturePlan
    const intent = parseIntent('ponle puertas', wide, buildPlan(wide, testCatalog).design, testCatalog)
    expect(intent?.kind === 'edit' && intent.plan.kind === 'cabinet' && intent.plan.columns[0].cells[0].doors).toBe(2)
  })

  it.each([
    // It has doors already: the words do not say where the new ones go.
    ['ponle puertas', 'tv'],
    // Nothing open to close, more than one column to split, or a place said.
    ['ponle puertas', 'drawers'],
    ['divídelo en dos columnas', 'tv'],
    ['ponle puerta al hueco de abajo', 'nightstand'],
    ['quita la puerta de la izquierda', 'tv'],
  ] as [string, PlanName][])('«%s» on the %s does not say enough about its openings: it goes to the expert', (request, name) => expect(read(request, name)).toBeNull())

  it('a change said twice is one change', () => {
    expect(read('mejor con zoclo, sin patas', 'sideboard')).toEqual(edit('base', 'kick'))
  })

  it('asking for what the plan already has gives the same plan back', () => {
    const intent = parseIntent('con zoclo', plans.bookcase, buildPlan(plans.bookcase, testCatalog).design, testCatalog)
    expect(intent).toMatchObject({ kind: 'edit', field: 'base', value: 'kick' })
    expect(intent?.kind === 'edit' && intent.plan).toBe(plans.bookcase)
  })

  it('«sin zoclo» on a piece that stands on legs takes nothing away, and neither does «quita las patas» on one with a kick', () => {
    for (const [request, name] of [['Sin zoclo', 'sideboard'], ['Quítale las patas', 'bookcase']] as const) {
      const intent = parseIntent(request, plans[name], buildPlan(plans[name], testCatalog).design, testCatalog)
      expect(intent?.kind === 'edit' && intent.plan).toBe(plans[name])
    }
    expect(read('Quítale las patas', 'sideboard')).toEqual(edit('base', 'floor'))
  })

  it('«a ras de piso» on a piece that stands on legs takes them away', () => {
    const intent = parseIntent('que quede a ras de piso', plans.sideboard, buildPlan(plans.sideboard, testCatalog).design, testCatalog)
    expect(intent).toMatchObject({ kind: 'edit', field: 'base', value: 'floor', plan: { base: 'floor' } })
  })

  const twoWays: [string, PlanName, string[]][] = [
    ['Una repisa', 'bookcase', ['Que tenga 1 repisa', 'Agrégale 1 repisa']],
    ['Un cajón', 'drawers', ['Que tenga 1 cajón', 'Agrégale 1 cajón']],
    ['Ponle 2 cajones', 'drawers', ['Que tenga 2 cajones', 'Agrégale 2 cajones']],
    ['Ponle 2 repisas', 'bed', ['Que tenga 2 repisas', 'Agrégale 2 repisas']],
  ]
  it.each(twoWays)('«%s» on the %s reads two ways: it asks, and each option reads one way', (request, name, options) => {
    expect(read(request, name)).toEqual({ kind: 'unclear', options })
    const values = options.map((option) => read(option, name)).map((intent) => (intent?.kind === 'edit' ? intent.value : null))
    expect(values).not.toContain(null)
    expect(new Set(values).size).toBe(2)
  })

  const withoutAmount: [string, PlanName, string[]][] = [
    ['hazlo más angosto', 'bookcase', ['Quítale 5 cm de ancho', 'Quítale 10 cm de ancho', 'Quítale 20 cm de ancho']],
    ['un poco más alto', 'bookcase', ['Dale 5 cm más de alto', 'Dale 10 cm más de alto', 'Dale 20 cm más de alto']],
    ['más bajito', 'nightstand', ['Quítale 5 cm de alto', 'Quítale 10 cm de alto', 'Quítale 20 cm de alto']],
    ['más larga', 'dining', ['Dale 5 cm más de largo', 'Dale 10 cm más de largo', 'Dale 20 cm más de largo']],
  ]
  it.each(withoutAmount)('«%s» on the %s says which measure but not how much: it offers amounts, each read one way', (request, name, options) => {
    expect(read(request, name)).toEqual({ kind: 'unclear', options, amount: true })
    const values = options.map((option) => read(option, name)).map((intent) => (intent?.kind === 'edit' ? intent.value : null))
    expect(values).not.toContain(null)
    expect(new Set(values).size).toBe(options.length)
  })

  const together: [string, PlanName, string[]][] = [
    ['mide 1.80 x 90 x 35', 'bookcase', ['Hazlo de 180 cm de ancho, 90 cm de fondo y 35 cm de alto', 'Hazlo de 180 cm de alto, 90 cm de ancho y 35 cm de fondo', 'Hazlo de 180 cm de ancho, 90 cm de alto y 35 cm de fondo']],
    ['180x90x35 cm', 'bookcase', ['Hazlo de 180 cm de ancho, 90 cm de fondo y 35 cm de alto', 'Hazlo de 180 cm de alto, 90 cm de ancho y 35 cm de fondo', 'Hazlo de 180 cm de ancho, 90 cm de alto y 35 cm de fondo']],
    ['de 1,80 por 60', 'bookcase', ['Hazlo de 180 cm de alto y 60 cm de ancho', 'Hazlo de 180 cm de ancho y 60 cm de alto']],
    ['de 1.60 x 90', 'dining', ['Hazlo de 160 cm de largo y 90 cm de fondo', 'Hazlo de 160 cm de fondo y 90 cm de largo']],
    ['1.60 x 0.90 x 0.75', 'dining', ['Hazlo de 160 cm de alto, 90 cm de largo y 75 cm de fondo', 'Hazlo de 160 cm de largo, 90 cm de fondo y 75 cm de alto']],
  ]
  it.each(together)('«%s» on the %s says the measures but not their order: it offers both, each read one way', (request, name, options) => {
    expect(read(request, name)).toEqual({ kind: 'unclear', options })
    for (const option of options) expect(read(option, name)?.kind).toBe('several')
  })

  it('measures said together that read the same in either order are taken, and a piece without those measures goes to the expert', () => {
    expect(read('50 x 50', 'nightstand')).toMatchObject({ kind: 'several', edits: [{ field: 'dimensions.height', value: 500 }, { field: 'dimensions.width', value: 500 }] })
    expect(read('2 x 1', 'bed')).toBeNull()
  })

  it('a decimal comma is part of the number, not a second change', () => {
    expect(read('1,80 de alto', 'bookcase')).toEqual(edit('dimensions.height', 1800))
  })

  it('a measure without an amount that the form does not have, or past its range on every step, goes to the expert', () => {
    expect(read('más ancha', 'dining')).toBeNull()
    expect(read('más ancho', 'bed')).toBeNull()
    const tiny = { ...plans.nightstand, dimensions: { ...(plans.nightstand as CabinetPlan).dimensions, height: 110 } } as FurniturePlan
    expect(parseIntent('más bajo', tiny, buildPlan(plans.nightstand, testCatalog).design, testCatalog)).toBeNull()
  })

  it('a choice about a part the piece does not have is not read: no doors to slide, no shelves to fix', () => {
    expect(read('Puertas corredizas', 'bookcase')).toBeNull()
    expect(read('Repisas fijas', 'drawers')).toBeNull()
    expect(read('Puertas embutidas', 'drawers')).toBeNull()
    expect(read('Repisas fijas', 'wallCabinet')).toEqual(edit('construction.shelves', 'fixed'))
  })

  it('shelves or doors are not counted on a cabinet with a cell split into columns: which opening is meant goes to the expert', () => {
    const niche: PlanCell = { height: 1, content: 'open', shelves: 0, doors: null }
    const split: PlanCell = { height: 0.5, content: 'open', shelves: null, doors: null, columns: [{ width: 1, cells: [niche] }, { width: 1, cells: [niche] }] }
    const plan: CabinetPlan = { ...(plans.bookcase as CabinetPlan), columns: [{ width: 1, cells: [{ height: 0.5, content: 'drawer', shelves: null, doors: null }, split] }] }
    const design = buildPlan(plan, testCatalog).design
    expect(fieldOf(parseIntent('ponle 2 repisas', plan, design, testCatalog))).toBeNull()
    const doors = { ...plan, columns: [{ width: 1, cells: [{ ...split, content: 'door' as const, doors: 1 }] }] }
    expect(fieldOf(parseIntent('pon 2 puertas', doors, buildPlan(doors, testCatalog).design, testCatalog))).toBeNull()
  })

  it('reads accents, capitals, "por favor" and a closing period the same', () => {
    expect(normalize('¡Hazlo de 90 CM de ancho, por favor!')).toBe('hazlo de 90 cm de ancho')
    expect(read('Sin zoclo, por favor.', 'bookcase')).toEqual(edit('base', 'floor'))
  })

  it('the phrases come from each module\'s labels: every variant with a base understands «sin zoclo» and «con zoclo», and the others do not', () => {
    const read = allBenchVariants().flatMap(({ plan }) =>
      ['sin zoclo', 'con zoclo'].map((phrase) => ({ base: 'base' in plan, field: fieldOf(parseIntent(phrase, plan, buildPlan(plan, testCatalog).design, testCatalog)) })),
    )
    expect(read.filter((r) => r.base !== (r.field === 'base'))).toEqual([])
    expect(read.some((r) => !r.base)).toBe(true)
  })
})

describe('answerQuestion', () => {
  const design = buildPlan(plans.bookcase, testCatalog).design
  it('counts the sheets from the purchase estimate', () => {
    expect(answerQuestion('sheets', design, testCatalog, plans.bookcase)).toMatch(/^\d+ hojas de triplay: \d+ de Triplay de pino 18 mm.* y \d+ de Triplay de pino 6 mm \(trasera\)\./)
  })
  it('gives the approximate cost, split in plywood and the rest', () => {
    expect(answerQuestion('cost', design, testCatalog, plans.bookcase)).toMatch(/^Unos \$[\d,]+: \$[\d,]+ de triplay \(\d+ hojas\) y \$[\d,]+ de herrajes, cubrecanto\. Son precios de referencia/)
  })
  it('says the measures, or the module note when they come from the plan', () => {
    expect(answerQuestion('measures', design, testCatalog, plans.bookcase)).toBe('Mide 550 × 300 × 1800 mm (ancho, fondo, alto): 55 cm de ancho, 30 cm de fondo y 180 cm de alto.')
    expect(answerQuestion('measures', buildPlan(plans.bed, testCatalog).design, testCatalog, plans.bed)).toMatch(/^Las medidas salen del colchón individual/)
  })
  it('says where edge profiles are chosen, since no plan field holds them', () => {
    expect(answerQuestion('edges', design, testCatalog, plans.bookcase)).toBe(
      'El perfil de los cantos se elige pieza por pieza y cambia al instante: toca la pieza en el 3D y abre «Perfil de los cantos». Ahí marcas qué orillas y eliges entre matar arista a mano, redondeo 3 mm, redondeo 6 mm o chaflán.',
    )
  })
})
