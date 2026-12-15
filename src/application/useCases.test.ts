import { describe, expect, it, vi } from 'vitest'
import { analyze } from '../domain/checks/analysis'
import { createAbsent } from '../adapters/llm/absent/absent'
import { localText } from './useCases/copy'
import { createSimulated } from '../adapters/llm/simulated/simulated'
import { createLocalRepository } from '../adapters/persistence/localStorage'
import { startAt, makePiece, ref, extent } from '../domain/design/builders'
import type { BedPlan } from '../domain/furniture/modules/bed'
import { DEFAULT_CONSTRUCTION, type CabinetPlan } from '../domain/furniture/modules/cabinet'
import type { Design } from '../domain/design/schema'
import type { Operation } from '../domain/editing/operations/schema'
import { testCatalog } from '../domain/furniture/fixtures/catalog.test-util'
import { exampleBookcase } from '../domain/furniture/fixtures/bookcase'
import { exampleWallCabinet } from '../domain/furniture/fixtures/wallCabinet'
import { exampleSideboard, testBases } from '../domain/furniture/fixtures/references.test-util'
import { findingKey } from '../domain/checks/structure/finding'
import { ruleTitle } from '../domain/checks/structure/registry'
import { currentDesign, type DesignState } from '../domain/session/state'
import { BY_KNOTTY, byKnotty } from '../domain/session/trace/trace'
import type { DesignRepository } from '../ports/DesignRepository'
import { answerWith, InvalidResponse, type LLMProvider, type PlanAdjustment, type PlanAdjustRequest, type ReconstructionRequest, type AdjustmentResponse } from '../ports/LLMProvider'
import { createUseCases, currentPlan, fichaOrigin, reviewSignature } from './useCases'
import { buildContext } from './context'
import { noticeBoard } from './notices'
import { fixesFor } from '../domain/editing/fixes/fixes'
import { answerItem, suggestionItem } from '../domain/session/tray/tray'

const memory = (): DesignRepository & { state: DesignState | null } => ({
  state: null,
  load() {
    return this.state
  },
  save(e) {
    this.state = e
  },
  clear() {
    this.state = null
  },
})

let id = 0
const setup = (llm: LLMProvider = createSimulated(0)) => {
  const repository = memory()
  return { repository, ...createUseCases({ llm: () => llm, catalog: testCatalog, repository, now: () => '2026-09-24T10:00:00Z', newId: () => `m${++id}` }) }
}
const newSignal = () => new AbortController().signal
const BOOKCASE_MEASURES = { width: 600, height: 1800, depth: 300 }
const emptyAdjustment: AdjustmentResponse = { explanation: 'Listo', summary: '', operations: [], questions: [], suggestions: [], requirements: { add: [], remove: [] }, decisions: [] }

async function initialBookcase(c = setup()) {
  return c.reconstruct({ measures: BOOKCASE_MEASURES, photos: [{ base64: '' }], thumbnails: [], notes: '' }, newSignal())
}

describe('reconstruct', () => {
  it('builds version 1 with the expert explanation and questions, and saves it', async () => {
    const c = setup()
    const stages: string[] = []
    const state = await c.reconstruct({ measures: BOOKCASE_MEASURES, photos: [{ base64: '' }], thumbnails: [], notes: '' }, newSignal(), (e) => stages.push(e))
    expect(state.versions).toHaveLength(1)
    expect(currentDesign(state).name).toBe('Librero')
    expect(state.chat[1].questions.flatMap((p) => p.options)).toContain('Libros')
    expect(stages).toEqual(['reading-photos', 'reading-photos', 'designing', 'designing-pieces', 'checking', 'structure'])
    expect(c.repository.state).toEqual(state)
  })
})

describe('reconstruct without photos', () => {
  it('builds the design from the description and offers the drawer as a question', async () => {
    const c = setup()
    const state = await c.reconstruct(
      { measures: { width: 600, height: 1800, depth: 500 }, photos: [], thumbnails: [], notes: 'Un librero con repisas para libros y un cajón abajo' },
      newSignal(),
    )
    expect(currentDesign(state).name).toBe('Librero')
    expect(state.chat[1].text).toContain('Con tu descripción')
    const options = state.chat[1].questions.flatMap((p) => p.options ?? [])
    expect(options).toContain('Agrega un cajón abajo')
    const withDrawer = await c.adjust(state, 'Agrega un cajón abajo', newSignal(), undefined, `${state.chat[1].id}#p1`)
    expect(currentDesign(withDrawer).pieces.some((p) => p.group === 'drawer-1')).toBe(true)
  })

  it('the description stays in the chat and, without measures, the expert estimates them and says so', async () => {
    const state = await setup().reconstruct({ measures: null, photos: [], thumbnails: [], notes: 'Un buró sencillo con una repisa' }, newSignal())
    expect(state.chat[0]).toMatchObject({ author: 'user', text: 'Un buró sencillo con una repisa\n\nNo sé las medidas.' })
    expect(currentDesign(state).name).toBe('Buró')
    expect(state.measures).toEqual(currentDesign(state).dimensions)
    expect(state.chat[1].text).toContain('las estimé')
    expect(state.chat[1].suggestions.length).toBeGreaterThan(0)
  })

  it('warns when what the expert built does not fit the space the person gave, and only then', async () => {
    const tight = await setup().reconstruct({ measures: null, space: { width: 100 }, photos: [], thumbnails: [], notes: 'Un buró sencillo con una repisa' }, newSignal())
    expect(tight.chat[1].text).toMatch(/no cabe en tu espacio\. ancho \d+ mm \(tienes 100\)/)
    const roomy = await setup().reconstruct({ measures: null, space: { width: 5000, height: 5000, depth: 5000 }, photos: [], thumbnails: [], notes: 'Un buró sencillo con una repisa' }, newSignal())
    expect(roomy.chat[1].text).not.toContain('no cabe')
    const none = await setup().reconstruct({ measures: null, photos: [], thumbnails: [], notes: 'Un buró sencillo con una repisa' }, newSignal())
    expect(none.chat[1].text).not.toContain('no cabe')
  })

  it('the simulated expert does not make up a bookcase when asked for other furniture', async () => {
    await expect(setup().reconstruct({ measures: null, photos: [], thumbnails: [], notes: 'Una banca para el recibidor' }, newSignal())).rejects.toThrow(/conecta un experto real/)
  })
})

describe('provider warnings', () => {
  it('they reach the chat along with the expert explanation', async () => {
    const simulated = createSimulated(0)
    const warning = 'SheLLM no aceptó las fotos, así que el experto trabajó sin verlas.'
    const llm: LLMProvider = { ...simulated, reconstruct: async (s, signal) => ({ ...(await simulated.reconstruct(s, signal)), warnings: [warning] }) }
    const state = await initialBookcase(setup(llm))
    expect(state.chat[1].text).toContain(warning)
  })
})

describe('adjust', () => {
  it('"hazlo de 90 cm" stays a pending proposal because of sag, and "divisor" resolves it', async () => {
    const c = setup()
    const initial = await initialBookcase(c)
    const wide = await c.adjust(initial, 'Hazlo de 90 cm de ancho para mi espacio', newSignal())
    expect(wide.proposal?.critical.map((x) => x.code)).toContain('R1_SAG')
    expect(wide.versions).toHaveLength(1)
    expect(wide.chat.at(-1)?.proposal).toBe('pending')

    const applied = c.applyProposal(wide)
    expect(applied.versions).toHaveLength(2)
    expect(currentDesign(applied).dimensions.width).toBe(900)
    expect(applied.chat.at(-1)?.alone).toBe(false)
    expect(applied.requirements.map((r) => r.id)).toEqual(['space-width'])

    const withDivider = await c.adjust(applied, 'Agrega un divisor al centro', newSignal())
    expect(withDivider.versions).toHaveLength(3)
    expect(currentDesign(withDivider).pieces.some((p) => p.id === 'divider')).toBe(true)
    expect(withDivider.chat.at(-1)?.version).toBe(3)
  })

  it('for a critical finding without options from the expert, it offers the rules alternatives; choosing one resolves everything together', async () => {
    const c = setup()
    const pending = await c.adjust(await initialBookcase(c), 'Hazlo de 90 cm de ancho', newSignal())
    const options = pending.chat.at(-1)!.questions[0].options!
    expect(options).toContain('Agregar un divisor vertical al centro')
    const resolved = await c.adjust(pending, options[0], newSignal(), undefined, pending.chat.at(-1)!.id)
    expect(resolved.proposal).toBeNull()
    expect(currentDesign(resolved).dimensions.width).toBe(900)
    expect(currentDesign(resolved).pieces.map((p) => p.id)).toEqual(expect.arrayContaining(['divider', 'bottom-support', 'shelf-1-right']))
    expect(resolved.versions.at(-1)?.summary).toBe('Ensanchar con divisor al centro')
  })

  it('an option Knotty can build applies the proposal and then the solution, with no expert call', async () => {
    const llm = createSimulated(0)
    const c = setup(llm)
    const pending = await c.adjust(c.fromExample(exampleBookcase), 'Hazlo de 90 cm de ancho', newSignal())
    const question = pending.chat.at(-1)!
    const option = 'Agregar un apoyo al centro, debajo del piso'
    expect(question.questions[0].options).toEqual([option, 'Agregar un divisor vertical al centro'])
    expect(question.solutions).toEqual([{ question: 0, option, alternative: 'center-divider' }])

    const spies = (Object.keys(llm) as (keyof LLMProvider)[]).filter((k) => typeof llm[k] === 'function').map((k) => vi.spyOn(llm, k as never))
    const resolved = c.answerWithFix(pending, question.id, 0, option)!
    expect(spies.length).toBeGreaterThan(3)
    for (const spy of spies) expect(spy).not.toHaveBeenCalled()
    expect(resolved.proposal).toBeNull()
    expect(resolved.versions.map((v) => v.summary)).toEqual([pending.versions[0].summary, 'Ensanchar a 90 cm', option])
    expect(resolved.chat.find((m) => m.id === question.id)).toMatchObject({ proposal: 'applied', answered: true })
    expect(resolved.chat.at(-1)).toMatchObject({ author: 'user', text: `Resolví: ${option}.`, version: resolved.current })
    const design = currentDesign(resolved)
    expect(design.dimensions.width).toBe(900)
    expect(design.pieces.filter((p) => p.id.startsWith('support-')).map((p) => p.id)).toEqual(['support-bottom', 'support-shelf-1', 'support-shelf-2', 'support-shelf-3', 'support-shelf-4'])
    const analysis = analyze(design, testCatalog)
    if (!analysis.valid) throw new Error('the fix left an invalid design')
    const sagging = pending.proposal!.critical.flatMap((h) => h.pieces)
    expect(analysis.findings.filter((h) => h.severity === 'critical' && h.pieces.some((p) => sagging.includes(p)))).toEqual([])
    expect(c.repository.state).toEqual(resolved)
  })

  it('the instant fix of a proposal is built on the proposal, not on the current design', async () => {
    const c = setup()
    const pending = await c.adjust(c.fromExample(exampleBookcase), 'Hazlo de 90 cm de ancho', newSignal())
    const fix = c.proposalFix(pending)!
    expect(fix.label).toBe('Agregar un apoyo al centro, debajo del piso')
    expect(fix.design.dimensions.width).toBe(900)
    expect(currentDesign(pending).dimensions.width).not.toBe(900)
    expect(c.proposalFix(c.discardProposal(pending))).toBeNull()
  })

  it('applying a proposal with its instant fix makes one version with the change and the fix, and clears the critical findings', async () => {
    const c = setup()
    const pending = await c.adjust(c.fromExample(exampleBookcase), 'Hazlo de 90 cm de ancho', newSignal())
    const question = pending.chat.at(-1)!
    const resolved = c.applyProposalWithFix(pending)!
    expect(resolved.proposal).toBeNull()
    expect(resolved.versions.map((v) => v.summary)).toEqual([pending.versions[0].summary, 'Ensanchar a 90 cm · Agregar un apoyo al centro, debajo del piso'])
    expect(resolved.current).toBe(2)
    expect(resolved.chat.find((m) => m.id === question.id)).toMatchObject({ proposal: 'applied', answered: true })
    expect(resolved.chat.slice(pending.chat.length)).toMatchObject([{ author: 'expert', text: 'Listo, apliqué "Ensanchar a 90 cm" con la solución: agregar un apoyo al centro, debajo del piso.', version: 2 }])
    const design = currentDesign(resolved)
    expect(design.dimensions.width).toBe(900)
    expect(design.pieces.filter((p) => p.id.startsWith('support-')).map((p) => p.id)).toEqual(['support-bottom', 'support-shelf-1', 'support-shelf-2', 'support-shelf-3', 'support-shelf-4'])
    const analysis = analyze(design, testCatalog)
    if (!analysis.valid) throw new Error('the fix left an invalid design')
    const sagging = pending.proposal!.critical.flatMap((h) => h.pieces)
    expect(analysis.findings.filter((h) => h.severity === 'critical' && h.pieces.some((p) => sagging.includes(p)))).toEqual([])
    expect(c.repository.state).toEqual(resolved)
  })

  it('a proposal whose critical findings Knotty cannot build a fix for is left as it is', async () => {
    const c = setup()
    const pending = await c.adjust(c.fromExample(exampleBookcase), 'Hazlo de 90 cm de ancho', newSignal())
    const unbuildable = { ...pending, proposal: { ...pending.proposal!, design: currentDesign(pending), critical: [] } }
    expect(c.proposalFix(unbuildable)).toBeNull()
    expect(c.applyProposalWithFix(unbuildable)).toBeNull()
    expect(c.repository.state).toEqual(pending)
  })

  it('an option Knotty cannot build goes back to be sent to the expert', async () => {
    const c = setup()
    const pending = await c.adjust(c.fromExample(exampleBookcase), 'Hazlo de 90 cm de ancho', newSignal())
    const question = pending.chat.at(-1)!
    expect(c.answerWithFix(pending, question.id, 0, 'Agregar un divisor vertical al centro')).toBeNull()
    const unbuildable = { ...pending, chat: pending.chat.map((m) => (m.id === question.id ? { ...m, solutions: [{ question: 0, option: 'Dividirla en dos puertas', alternative: 'two-doors' }] } : m)) }
    expect(c.answerWithFix(unbuildable, question.id, 0, 'Dividirla en dos puertas')).toBeNull()
    expect(c.answerWithFix(c.discardProposal(pending), question.id, 0, 'Agregar un apoyo al centro, debajo del piso')).toBeNull()
  })

  it('a new critical finding waits for the person even when the expert says they accepted it', async () => {
    const simulated = createSimulated(0)
    const llm: LLMProvider = {
      ...simulated,
      async proposeAdjustment(s, signal) {
        const r = await simulated.proposeAdjustment(s, signal)
        return { ...r, value: Object.assign({}, r.value, { acceptedRisks: [{ code: 'R1_SAG', justification: 'La persona lo aceptó' }] }) }
      },
    }
    const c = setup(llm)
    const wide = await c.adjust(await initialBookcase(c), 'Hazlo de 90 cm de ancho, lo dejo así bajo mi riesgo', newSignal())
    expect(wide.proposal?.critical.map((x) => x.code)).toContain('R1_SAG')
    expect(wide.versions).toHaveLength(1)
    expect(wide.accepted).toEqual([])
  })

  it('a change without critical findings makes a new version', async () => {
    const c = setup()
    const state = await c.adjust(await initialBookcase(c), 'Refuerza la base', newSignal())
    expect(state.versions.map((v) => v.summary)).toEqual(['Reconstrucción desde fotos', 'Reforzar la base'])
    expect(state.versions[1].operations[0]).toBe('+base-brace')
  })

  it('retries with the errors and, if it fails, says so without applying anything', async () => {
    const requests: (string | null)[] = []
    const broken: AdjustmentResponse = {
      explanation: 'Saco el lateral',
      summary: 'Sacar lateral',
      operations: [{ op: 'move', id: 'side-left', axis: 'x', at: { type: 'mm', mm: -50 } }],
      questions: [],
      requirements: { add: [], remove: [] },
      decisions: [],
      suggestions: [],
    }
    const simulated = createSimulated(0)
    const llm: LLMProvider = {
      ...simulated,
      async proposeAdjustment(s) {
        requests.push(s.correction?.errors ?? null)
        return { value: broken, origin: { promptId: 't', provider: 't', model: 't' }, usage: {} }
      },
    }
    const c = setup(llm)
    const initial = await initialBookcase(c)
    const state = await c.adjust(initial, 'Quita el lateral izquierdo', newSignal())
    expect(requests).toHaveLength(3)
    expect(requests[1]).toContain('E_')
    expect(state.versions).toHaveLength(1)
    expect(state.chat.at(-1)).toMatchObject({ author: 'expert', error: true })
  })

  it('an answer with an invalid format goes back to be corrected', async () => {
    let calls = 0
    const simulated = createSimulated(0)
    const llm: LLMProvider = {
      ...simulated,
      async proposeAdjustment(s, signal) {
        if (calls++ === 0) throw new InvalidResponse({ garbage: true }, 'missing "operations"')
        expect(s.correction?.errors).toBe('missing "operations"')
        return simulated.proposeAdjustment(s, signal)
      },
    }
    const c = setup(llm)
    const state = await c.adjust(await initialBookcase(c), 'Refuerza la base', newSignal())
    expect(state.versions).toHaveLength(2)
  })

  it('a provider error stays in the chat', async () => {
    const llm: LLMProvider = {
      ...createSimulated(0),
      proposeAdjustment: async () => {
        throw new Error('La API key no es válida.')
      },
    }
    const c = setup(llm)
    const state = await c.adjust(await initialBookcase(c), 'Refuerza la base', newSignal())
    expect(state.chat.at(-1)).toMatchObject({ text: 'La API key no es válida.', error: true })
  })

  it('confirming a sketched piece by hand makes a version', async () => {
    const c = setup()
    const state = c.confirmPiece(await initialBookcase(c), 'back')
    expect(currentDesign(state).pieces.find((p) => p.id === 'back')?.confidence).toBe('high')
    expect(state.versions.at(-1)?.summary).toBe('Confirmar trasera')
    expect(c.confirmPiece(state, 'back')).toBe(state)
  })

  it('answering a question marks it answered', async () => {
    const c = setup()
    const initial = await initialBookcase(c)
    const state = await c.adjust(initial, 'Libros', newSignal(), undefined, initial.chat[1].id)
    expect(state.chat[1].answered).toBe(true)
    const partial = await c.adjust(initial, 'Libros', newSignal(), undefined, `${initial.chat[1].id}#p1`)
    expect(partial.chat[1]).toMatchObject({ answers: ['p1'], answered: false })
    const together = await c.adjust(initial, 'Libros', newSignal(), undefined, `${initial.chat[1].id}#p0,p1`)
    expect(together.chat[1].answers).toEqual(['p0', 'p1'])
    expect(state.requirements.map((r) => r.id)).toContain('book-load')
  })
})

describe('versions', () => {
  it('going back to a version makes a new one equal to it', async () => {
    const c = setup()
    const v2 = await c.adjust(await initialBookcase(c), 'Refuerza la base', newSignal())
    const v3 = c.backToVersion(v2, 1)
    expect(v3.versions.map((v) => v.n)).toEqual([1, 2, 3])
    expect(currentDesign(v3)).toEqual(v3.versions[0].design)
  })

  it('going back to a version restores its decisions but leaves the requirements alone', async () => {
    const c = setup()
    const withNote = c.addRequirement(await initialBookcase(c), 'Lo voy a pintar')
    const v2 = await c.adjust(withNote, 'Refuerza la base', newSignal())
    expect(v2.decisions).toHaveLength(1)
    const v3 = c.backToVersion(v2, 1)
    expect(v3.decisions).toEqual([])
    expect(v3.requirements.map((r) => r.text)).toEqual(['Lo voy a pintar'])
    expect(c.backToVersion(v3, 2).decisions.map((d) => d.topic)).toEqual(['base'])
  })

  it('going back to the current version does nothing', async () => {
    const c = setup()
    const v1 = await initialBookcase(c)
    expect(c.backToVersion(v1, 1)).toBe(v1)
  })

  it('the person notes and decisions can be added and removed', async () => {
    const c = setup()
    const withNote = c.addRequirement(await initialBookcase(c), '  Lo voy a pintar de blanco ')
    expect(withNote.requirements).toEqual([expect.objectContaining({ text: 'Lo voy a pintar de blanco', type: 'other' })])
    expect(c.removeRequirement(withNote, withNote.requirements[0].id).requirements).toEqual([])
    const withDecision = await c.adjust(withNote, 'Refuerza la base', newSignal())
    expect(withDecision.decisions.map((d) => d.topic)).toEqual(['base'])
    expect(c.removeDecision(withDecision, 'base').decisions).toEqual([])
  })

  it('discarding a proposal makes no version', async () => {
    const c = setup()
    const pending = await c.adjust(await initialBookcase(c), 'Hazlo de 90 cm de ancho', newSignal())
    const discarded = c.discardProposal(pending)
    expect(discarded.proposal).toBeNull()
    expect(discarded.versions).toHaveLength(1)
    expect(discarded.chat.at(-1)).toMatchObject({ proposal: 'discarded', answered: true })
  })
})

describe('buildContext', () => {
  it('includes design, geometry, review, requirements, log and recent chat', async () => {
    const c = setup()
    const state = c.applyProposal(await c.adjust(await initialBookcase(c), 'Hazlo de 90 cm de ancho', newSignal()))
    const text = buildContext(state, testCatalog)
    for (const part of ['## Current design (v2)', 'side-right: 882–900', 'R1_SAG', 'El espacio mide 90 cm', 'v2: Ensanchar a 90 cm', 'Person: Hazlo de 90 cm']) expect(text).toContain(part)
    // The longest span of a sagging board still reaches the expert, after its ways out.
    expect(text).toMatch(/R1_SAG .*Alternatives: .*; Claro máximo con \d+ mm \{"span":\d+\}/)
  })
})

describe('reviewPurchase', () => {
  it('a saved review still matches after the page reloads: the design comes back with its keys in schema order', async () => {
    const stored = new Map<string, string>()
    const storage = { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => void stored.set(k, v), removeItem: (k: string) => void stored.delete(k) } as Storage
    const repository = createLocalRepository(storage)
    const c = createUseCases({ llm: () => createSimulated(0), catalog: testCatalog, repository, now: () => '2026-09-24T10:00:00Z', newId: () => 'm1' })
    const initial = c.fromExample(exampleBookcase)
    const reviewed = c.saveReview(initial, await c.reviewPurchase(initial, testCatalog, newSignal()))
    const loaded = repository.load()!
    expect(JSON.stringify(currentDesign(loaded))).not.toBe(JSON.stringify(currentDesign(reviewed)))
    expect(loaded.review?.signature).toBe(reviewSignature(loaded, testCatalog))
  })

  it('saves the checks and the carpenter opinion with the version signature', async () => {
    const c = setup()
    const initial = await initialBookcase(c)
    const state = c.saveReview(initial, await c.reviewPurchase(initial, testCatalog, newSignal()))
    expect(state.review).toMatchObject({ verdict: 'viable', error: null, signature: reviewSignature(initial, testCatalog) })
    expect(state.review!.checks.find((x) => x.id === 'confirmed')?.status).toBe('warning')
    expect(state.review!.carpenter?.tips.length).toBeGreaterThan(0)
    expect(c.repository.state?.review).toEqual(state.review)
    const changed = await c.adjust(state, 'Refuerza la base', newSignal())
    expect(reviewSignature(changed, testCatalog)).not.toBe(state.review!.signature)
  })

  it('the signature follows the design, not the version number', async () => {
    const c = setup()
    const v1 = await initialBookcase(c)
    const v2 = await c.adjust(v1, 'Refuerza la base', newSignal())
    const v3 = c.backToVersion(v2, 1)
    expect(v3.current).not.toBe(v1.current)
    expect(reviewSignature(v3, testCatalog)).toBe(reviewSignature(v1, testCatalog))
    const design = currentDesign(v1)
    const moved = { ...v1, versions: v1.versions.map((v) => (v.n === v1.current ? { ...v, design: { ...design, pieces: design.pieces.map((p, i) => (i === 0 ? { ...p, name: `${p.name} bis` } : p)) } } : v)) }
    expect(reviewSignature(moved, testCatalog)).not.toBe(reviewSignature(v1, testCatalog))
  })

  it('the carpenter cannot approve what the arithmetic marks impossible', async () => {
    const simulated = createSimulated(0)
    const llm: LLMProvider = { ...simulated, reviewPurchase: async (s, signal) => ({ ...(await simulated.reviewPurchase(s, signal)), value: { verdict: 'viable', summary: 'Todo bien', problems: [], tips: [] } }) }
    const c = setup(llm)
    const narrow = { ...testCatalog, layout: { ...testCatalog.layout, trim: 400 } }
    const verdict = await c.reviewPurchase(await initialBookcase(c), narrow, newSignal())
    expect(verdict.verdict).toBe('not-viable')
  })

  it('if the carpenter does not answer, the arithmetic review stays with the reason', async () => {
    const llm: LLMProvider = { ...createSimulated(0), reviewPurchase: async () => Promise.reject(new Error('No se pudo conectar con SheLLM.')) }
    const c = setup(llm)
    const verdict = await c.reviewPurchase(await initialBookcase(c), testCatalog, newSignal())
    expect(verdict).toMatchObject({ verdict: 'viable', carpenter: null, error: 'No se pudo conectar con SheLLM.' })
  })
})

describe('with nobody to ask', () => {
  it('the review is the arithmetic alone: no carpenter, and no failure to report', async () => {
    const c = setup(createAbsent())
    const verdict = await c.reviewPurchase(c.fromExample(exampleBookcase), testCatalog, newSignal())
    expect(verdict).toMatchObject({ verdict: 'viable', carpenter: null, error: null })
    expect(verdict.checks.length).toBeGreaterThan(0)
  })

  it('a request Knotty cannot read says it needs the expert and changes nothing', async () => {
    const c = setup(createAbsent())
    const initial = c.fromExample(exampleBookcase)
    const state = await c.adjust(initial, 'Hazlo más elegante', newSignal())
    expect(state.chat.at(-1)).toMatchObject({ error: true, alone: true, text: localText.notRead(false) })
    expect(state.versions).toHaveLength(1)
    expect(state.proposal).toBeNull()
  })

  it('a question Knotty answers from its numbers is still answered', async () => {
    const c = setup(createAbsent())
    const state = await c.adjust(c.fromExample(exampleBookcase), '¿cuánto mide?', newSignal())
    expect(state.chat.at(-1)).toMatchObject({ error: false, alone: true })
  })
})

describe('never throw away a paid design', () => {
  // A shelf floating in the middle, touching nothing: it resolves, but no rule can say where it should go.
  const withFloating = (d: Design): Design => ({
    ...d,
    pieces: [
      ...d.pieces,
      {
        ...d.pieces.find((p) => p.id === 'shelf-1')!,
        id: 'shelf-extra',
        name: 'Repisa extra',
        x: { from: ref('side-left.x1', 60), to: ref('side-right.x0', -60), length: null },
        y: { from: ref('shelf-1.y1', 100), to: null, length: null },
        z: { from: ref('back.z1', 60), to: ref('furniture.z1', -60), length: null },
      },
    ],
  })
  const withOverlap = (d: Design): Design => ({ ...d, pieces: [...d.pieces, { ...d.pieces.find((p) => p.id === 'shelf-1')!, id: 'shelf-copy', name: 'Repisa copia' }] })
  const changing = (change: (d: Design) => Design): LLMProvider => {
    const simulated = createSimulated(0)
    return { ...simulated, reconstruct: async (s, signal) => { const r = await simulated.reconstruct(s, signal); return { ...r, value: { ...r.value, design: change(r.value.design) } } } }
  }
  const floating = () => changing(withFloating)

  it('an overlap is fixed by rule, without asking the model again', async () => {
    const state = await initialBookcase(setup(changing(withOverlap)))
    expect(currentDesign(state).pieces.some((p) => p.id === 'shelf-copy')).toBe(false)
    expect(state.trace.map((t) => t.step)).toEqual(['read', 'plan', 'reconstruct'])
    expect(state.trace[2]).toMatchObject({ outcome: 'ok', repairs: ['Quité Repisa copia: estaba completa dentro de Repisa 1.'] })
    expect(state.chat[1].text).toContain('Ajusté por mi cuenta un detalle')
  })

  it('after every attempt fails validation, keeps the last design and says what is left', async () => {
    const c = setup(floating())
    const state = await initialBookcase(c)
    expect(currentDesign(state).pieces.some((p) => p.id === 'shelf-extra')).toBe(true)
    expect(state.chat[1].text).toContain('quedaron una pieza sin apoyo')
    expect(state.chat[1].suggestions[0]).toBe('Corrige las piezas marcadas')
    const designs = state.trace.filter((t) => t.step === 'reconstruct')
    expect(designs.map((t) => t.outcome)).toEqual(['invalid', 'invalid', 'invalid'])
    expect(designs[0].errors[0].code).toBe('E_FLOATING')
  })

  it('a change that fixes the problem is applied, and one that adds a new problem is not', async () => {
    const c = setup(floating())
    const initial = await initialBookcase(c)
    const removing = { ...createSimulated(0), proposeAdjustment: async () => ({ value: { ...emptyAdjustment, summary: 'Quitar extra', operations: [{ op: 'removePiece' as const, id: 'shelf-extra' }] }, origin: { promptId: "p", provider: "x", model: "m" }, usage: {} }) }
    const fixed = await setup(removing).adjust(initial, 'Corrige las piezas marcadas', newSignal())
    expect(currentDesign(fixed).pieces.some((p) => p.id === 'shelf-extra')).toBe(false)
    expect(fixed.trace.at(-1)).toMatchObject({ step: 'adjust', outcome: 'ok', errors: [] })

    const breaking = { ...createSimulated(0), proposeAdjustment: async () => ({ value: { ...emptyAdjustment, summary: 'Mover', operations: [{ op: 'move' as const, id: 'side-left', axis: 'x' as const, at: { type: 'mm' as const, mm: -50 } }] }, origin: { promptId: "p", provider: "x", model: "m" }, usage: {} }) }
    const worse = await setup(breaking).adjust(initial, 'Mueve el lateral', newSignal())
    expect(worse.versions).toHaveLength(1)
    expect(worse.chat.at(-1)?.error).toBe(true)
  })

  it('a provider failure carries the trace so far', async () => {
    const llm: LLMProvider = { ...createSimulated(0), reconstruct: async () => Promise.reject(new Error('No se pudo conectar')) }
    await expect(initialBookcase(setup(llm))).rejects.toMatchObject({ message: 'No se pudo conectar', trace: [{ step: 'read', outcome: 'ok' }, { step: 'plan', outcome: 'ok' }, { outcome: 'failed', step: 'reconstruct' }] })
  })

  it('an unreadable answer (such as invalid JSON) goes back to be corrected instead of aborting', async () => {
    const simulated = createSimulated(0)
    const corrections: (string | undefined)[] = []
    const llm: LLMProvider = {
      ...simulated,
      planDesign: null,
      reconstruct: async (s, signal) => {
        corrections.push(s.correction?.errors[0]?.message)
        if (corrections.length === 1) throw new InvalidResponse('{"explanation": "Veo', 'The answer is not valid JSON')
        return simulated.reconstruct(s, signal)
      },
    }
    const state = await initialBookcase(setup(llm))
    expect(corrections).toEqual([undefined, 'The answer is not valid JSON'])
    expect(state.trace.filter((t) => t.step === 'reconstruct').map((t) => t.outcome)).toEqual(['unreadable', 'ok'])
  })
})

describe('photos are read once, in parallel, and not sent again', () => {
  const twoPhotos = { measures: BOOKCASE_MEASURES, photos: [{ base64: 'AAA', note: 'la de abajo es puerta' }, { base64: 'BBB', note: 'de lado' }], thumbnails: [], notes: 'librero' }
  const spying = (fails: (base64: string) => boolean = () => false) => {
    const simulated = createSimulated(0)
    const readings: string[] = []
    const designs: { photos: number; view: string | null }[] = []
    const llm: LLMProvider = {
      ...simulated,
      readPhoto: async (r, signal) => {
        readings.push(r.photo.note ?? '')
        if (fails(r.photo.base64)) throw new Error('sin conexión')
        return simulated.readPhoto(r, signal)
      },
      reconstruct: async (s, signal) => {
        designs.push({ photos: s.photos.length, view: s.reading?.view ?? null })
        return simulated.reconstruct(s, signal)
      },
    }
    return { llm, readings, designs }
  }

  it('reads each photo with its note and designs from the reading, without the images', async () => {
    const { llm, readings, designs } = spying()
    const state = await setup(llm).reconstruct(twoPhotos, newSignal())
    expect(readings.sort()).toEqual(['de lado', 'la de abajo es puerta'])
    expect(designs).toEqual([{ photos: 0, view: 'front' }])
    expect(state.chat[0].text).toContain('Sobre la foto 1: la de abajo es puerta')
    expect(state.trace.filter((t) => t.step === 'read').map((t) => t.subject).sort()).toEqual(['Foto: Frente', 'Foto: Lateral'])
  })

  it('does not read the same photo twice in a session', async () => {
    const { llm, readings } = spying()
    const c = setup(llm)
    await c.reconstruct(twoPhotos, newSignal())
    await c.reconstruct(twoPhotos, newSignal())
    expect(readings).toHaveLength(2)
  })

  it('a photo read when it was added is not read again to design, and its calls still show in the trace', async () => {
    const { llm, readings } = spying()
    const c = setup(llm)
    expect((await c.readPhoto(twoPhotos.photos[1], 'librero'))?.view).toBe('side')
    const state = await c.reconstruct(twoPhotos, newSignal())
    expect(readings).toHaveLength(2)
    expect(state.trace.filter((t) => t.step === 'read')).toHaveLength(2)
  })

  it('a read still in flight when designing starts is shared, not repeated', async () => {
    const { llm, readings } = spying()
    const c = setup(llm)
    const onAdd = c.readPhoto(twoPhotos.photos[0], 'librero')
    await c.reconstruct(twoPhotos, newSignal())
    await onAdd
    expect(readings).toHaveLength(2)
  })

  it("the view the person chose wins over the model's", async () => {
    const { llm, designs } = spying()
    await setup(llm).reconstruct({ ...twoPhotos, photos: [{ base64: 'AAA', view: 'inside' as const }] }, newSignal())
    expect(designs).toEqual([{ photos: 0, view: 'inside' }])
  })

  it('a photo that cannot be read is retried alone and then left out', async () => {
    const { llm, readings, designs } = spying((base64) => base64 === 'BBB')
    await setup(llm).reconstruct(twoPhotos, newSignal())
    expect(readings.filter((l) => l === 'de lado')).toHaveLength(2)
    expect(designs).toEqual([{ photos: 0, view: 'front' }])
  })

  it('if no photo can be read, the design looks at the photos itself', async () => {
    const { llm, designs } = spying(() => true)
    await setup(llm).reconstruct(twoPhotos, newSignal())
    expect(designs).toEqual([{ photos: 2, view: null }])
  })
})

describe('skeleton first: a cabinet is built by Knotty from its plan', () => {
  const cabinetPlan = {
    name: 'Cajonera',
    dimensions: { width: 500, height: 900, depth: 450 },
    material: 'T18',
    base: 'kick' as const,
    legHeight: 150,
    wallMounted: true,
    construction: DEFAULT_CONSTRUCTION,
    columns: [{ width: 1, cells: [0, 1, 2].map(() => ({ height: 1, content: 'drawer' as const, shelves: null, doors: null })) }],
  }
  const origin = { promptId: 'skeleton@6', provider: 'x', model: 'm' }
  const withPlan = (cabinet: typeof cabinetPlan | null, fails = false, bed: BedPlan | null = null) => {
    const simulated = createSimulated(0)
    const calls: string[] = []
    const llm: LLMProvider = {
      ...simulated,
      planDesign: async () => {
        calls.push('plan')
        if (fails) throw new Error('sin conexión')
        return { value: { explanation: 'Una cajonera de tres cajones.', ...answerWith(null), cabinet, bed, questions: [], requirements: [], suggestions: ['Hazla más alta'] }, origin, usage: { outputTokens: 400 } }
      },
      reconstruct: async (s, signal) => {
        calls.push('design')
        return simulated.reconstruct(s, signal)
      },
    }
    return { llm, calls }
  }
  const request = (notes: string) => ({ measures: null, photos: [], thumbnails: [], notes: notes })

  it('builds the cabinet without asking for pieces, with its drawers and joints', async () => {
    const { llm, calls } = withPlan(cabinetPlan)
    const state = await setup(llm).reconstruct(request('Una cajonera de tres cajones'), newSignal())
    expect(calls).toEqual(['plan'])
    const d = currentDesign(state)
    expect(d.name).toBe('Cajonera')
    expect(new Set(d.pieces.map((p) => p.group).filter(Boolean)).size).toBe(3)
    expect(analyze(d, testCatalog).valid).toBe(true)
    expect(state.trace.map((t) => [t.step, t.outcome])).toEqual([['plan', 'ok']])
    expect(state.chat[1].suggestions).toEqual(['Hazla más alta'])
  })

  it('uses the measures the person gave over the plan', async () => {
    const { llm } = withPlan(cabinetPlan)
    const state = await setup(llm).reconstruct({ ...request('Una cajonera'), measures: { width: 600, height: 1000, depth: 500 } }, newSignal())
    expect(currentDesign(state).dimensions).toEqual({ width: 600, height: 1000, depth: 500 })
  })

  it('not a cabinet designs it whole; a skeleton that fails twice too', async () => {
    const notCabinet = withPlan(null)
    await setup(notCabinet.llm).reconstruct(request('Un librero'), newSignal())
    expect(notCabinet.calls).toEqual(['plan', 'design'])
    const failing = withPlan(cabinetPlan, true)
    await setup(failing.llm).reconstruct(request('Un librero'), newSignal())
    expect(failing.calls).toEqual(['plan', 'plan', 'design'])
  })

  /** A skeleton that answers in turn: the provider failing, something unreadable, or the plan. */
  const answering = (...turns: ('fails' | 'unreadable' | 'plan')[]) => {
    const asked: ReconstructionRequest[] = []
    const simulated = createSimulated(0)
    const llm: LLMProvider = {
      ...simulated,
      planDesign: async (r) => {
        asked.push(r)
        const turn = turns[asked.length - 1] ?? 'plan'
        if (turn === 'fails') throw new Error('claude: response_format json_schema: the CLI returned no structured output')
        if (turn === 'unreadable') throw new InvalidResponse({ cabinet: 'no' }, '- cabinet: expected object')
        return { value: { explanation: 'Una cajonera.', ...answerWith(null), cabinet: cabinetPlan, questions: [], requestedPhotos: [], requirements: [], suggestions: [] }, origin, usage: {} }
      },
      reconstruct: async () => {
        throw new Error('it should not go piece by piece')
      },
    }
    return { llm, asked }
  }

  it('a skeleton the provider fails is asked once more before going piece by piece, which takes minutes', async () => {
    const { llm, asked } = answering('fails', 'plan')
    const state = await setup(llm).reconstruct(request('Una cajonera de tres cajones'), newSignal())
    expect(asked).toHaveLength(2)
    expect(asked[1].correction).toBeNull()
    expect(currentPlan(state).plan?.kind).toBe('cabinet')
    expect(state.trace.map((t) => [t.step, t.attempt, t.outcome])).toEqual([
      ['plan', 0, 'failed'],
      ['plan', 1, 'ok'],
    ])
  })

  it('an unreadable skeleton goes back with what could not be read', async () => {
    const { llm, asked } = answering('unreadable', 'plan')
    await setup(llm).reconstruct(request('Una cajonera de tres cajones'), newSignal())
    expect(asked[1].correction).toEqual({ previousResponse: { cabinet: 'no' }, errors: [{ code: 'E_SCHEMA', message: '- cabinet: expected object' }] })
  })

  it('a cancelled skeleton is not asked again', async () => {
    const controller = new AbortController()
    const { llm, asked } = answering('fails')
    const cancelling: LLMProvider = {
      ...llm,
      planDesign: async (r, s) => {
        controller.abort()
        return llm.planDesign!(r, s)
      },
    }
    await expect(setup(cancelling).reconstruct(request('Una cajonera de tres cajones'), controller.signal)).rejects.toThrow('the CLI returned no structured output')
    expect(asked).toHaveLength(1)
  })

  it('the plan is kept with the version and rebuilds the design at once without the expert', async () => {
    const { llm, calls } = withPlan(cabinetPlan)
    const c = setup(llm)
    const initial = await c.reconstruct(request('Una cajonera de tres cajones'), newSignal())
    expect(currentPlan(initial)).toMatchObject({ since: 1, diverged: false })
    const four = { ...(currentPlan(initial).plan as CabinetPlan), columns: [{ width: 1, cells: [0, 1, 2, 3].map(() => ({ height: 1, content: 'drawer' as const, shelves: null, doors: null })) }] }
    const r = c.applyPlan(initial, { ...four, construction: { ...four.construction, drawerFronts: 'overlay' } })
    if (!r.ok) throw new Error(r.message)
    expect(calls).toEqual(['plan'])
    expect(new Set(currentDesign(r.state).pieces.map((p) => p.group).filter(Boolean)).size).toBe(4)
    expect(r.state.chat.at(-1)?.text).toBe('Cambié desde la ficha: frentes de cajón sobrepuestos, jaladeras ninguna, 4 cajones.')
    expect(r.state.versions.at(-1)).toMatchObject({ n: 2, summary: 'Ficha: frentes de cajón sobrepuestos, jaladeras ninguna, 4 cajones' })
    expect(currentPlan(r.state)).toMatchObject({ since: 2, diverged: false })
  })

  it('after a free-form change the plan is behind; going back to its version restores it', async () => {
    const { llm } = withPlan(cabinetPlan)
    const c = setup(llm)
    const initial = await c.reconstruct(request('Una cajonera de tres cajones'), newSignal())
    const freeform = { ...initial, versions: [...initial.versions, { ...initial.versions[0], n: 2, plan: null }], current: 2 }
    expect(currentPlan(freeform)).toMatchObject({ since: 1, diverged: true })
    expect(currentPlan(c.backToVersion(freeform, 1))).toMatchObject({ since: 3, diverged: false })
  })

  it('a plan that cannot be built is refused with the reason', async () => {
    const { llm } = withPlan(cabinetPlan)
    const c = setup(llm)
    const initial = await c.reconstruct(request('Una cajonera'), newSignal())
    const r = c.applyPlan(initial, { ...(currentPlan(initial).plan as CabinetPlan), dimensions: { width: 1300, height: 1300, depth: 450 } })
    expect(r).toMatchObject({ ok: false, message: expect.stringMatching(/^«Trasera» mediría 1300 × 1300 mm y de una hoja salen tablas de hasta 2410 × 1188: le sobran 112 mm\./) })
  })

  it('a bench skips the skeleton: it has no plan yet', async () => {
    const { llm, calls } = withPlan(cabinetPlan)
    await expect(setup(llm).reconstruct(request('Una banca para el recibidor'), newSignal())).rejects.toThrow(/modo simulado/)
    expect(calls).toEqual(['design'])
  })

  it('a desk goes through its own plan, with the measures given', async () => {
    const c = setup()
    const state = await c.reconstruct({ measures: { width: 1300, height: 750, depth: 600 }, photos: [], thumbnails: [], notes: 'Un escritorio con 3 cajones a la izquierda' }, newSignal())
    expect(currentPlan(state).plan).toMatchObject({ kind: 'table', use: 'desk', pedestal: { side: 'left', drawers: 3 } })
    const design = currentDesign(state)
    expect(design.dimensions).toEqual({ width: 1300, height: 750, depth: 600 })
    expect(design.pieces.filter((p) => p.role === 'drawer-front')).toHaveLength(3)
  })

  it('a bed goes through its own plan and Knotty builds it, measures from the mattress', async () => {
    const bed: BedPlan = { kind: 'bed', name: 'Cama individual', mattress: 'individual', material: 'T18', height: 400, legs: 'none', legHeight: 150, drawers: { side: 'left', count: 3, position: 'head' }, headboard: { style: 'storage', height: 1100, depth: 250, shelves: 2 } }
    const { llm, calls } = withPlan(null, false, bed)
    const state = await setup(llm).reconstruct(request('Una cama individual con cajones y cabecera librero'), newSignal())
    expect(calls).toEqual(['plan'])
    expect(currentPlan(state).plan).toMatchObject({ kind: 'bed', mattress: 'individual' })
    const design = currentDesign(state)
    expect(design.pieces.filter((p) => p.role === 'drawer-front')).toHaveLength(3)
    expect(design.dimensions).toEqual({ width: 250 + 1900 + 20 + 18, height: 1100, depth: 1020 })
  })
})

describe('the plan stays alive: chat edits it, and free changes ride on top', () => {
  const drawers = (n: number) => ({
    name: 'Cajonera',
    dimensions: { width: 500, height: 900, depth: 450 },
    material: 'T18',
    base: 'kick' as const,
    legHeight: 150,
    wallMounted: true,
    construction: DEFAULT_CONSTRUCTION,
    columns: [{ width: 1, cells: Array.from({ length: n }, () => ({ height: 1, content: 'drawer' as const, shelves: null, doors: null })) }],
  })
  const origin = { promptId: 'x', provider: 'x', model: 'm' }
  const hanger = makePiece({ id: 'rail', name: 'Listón de colgar', role: 'brace', material: 'T18', normal: 'z', x: extent(ref('side-left.x1'), ref('side-right.x0')), y: extent(null, ref('top.y0'), 80), z: startAt(ref('back.z1')) })
  /** One plan answer for every call, or a list of them in order (the last one repeats). */
  const expert = (adjust: Partial<PlanAdjustment> | Partial<PlanAdjustment>[] | null, operations: Operation[] = []) => {
    const simulated = createSimulated(0)
    const calls: string[] = []
    const requests: PlanAdjustRequest[] = []
    const answers = adjust === null ? [] : Array.isArray(adjust) ? adjust : [adjust]
    const llm: LLMProvider = {
      ...simulated,
      planDesign: async () => ({ value: { explanation: 'Cajonera.', ...answerWith(null), cabinet: drawers(3), questions: [], requestedPhotos: [], requirements: [], suggestions: [] }, origin, usage: {} }),
      adjustPlan: answers.length
        ? async (r) => {
            calls.push('plan')
            requests.push(r)
            const answer = answers[Math.min(requests.length, answers.length) - 1]
            return { value: { explanation: 'Listo.', summary: 'Cambio', action: 'plan', ...answerWith(null), questions: [], suggestions: [], requirements: { add: [], remove: [] }, decisions: [], ...answer } as PlanAdjustment, origin, usage: {} }
          }
        : null,
      proposeAdjustment: async () => {
        calls.push('pieces')
        return { value: { ...emptyAdjustment, summary: 'Agregar listón', operations }, origin, usage: {} }
      },
    }
    return { llm, calls, requests }
  }
  const start = async (llm: LLMProvider) => {
    const c = setup(llm)
    return { c, initial: await c.reconstruct({ measures: null, photos: [], thumbnails: [], notes: 'Una cajonera' }, newSignal()) }
  }

  it('a change the plan can express comes back as a new plan, with no pieces asked', async () => {
    const { llm, calls } = expert({ action: 'plan', cabinet: drawers(4), summary: 'Agregar un cajón' })
    const { c, initial } = await start(llm)
    const state = await c.adjust(initial, 'Ponle otro cajón igual a los de abajo', newSignal())
    expect(calls).toEqual(['plan'])
    expect(currentPlan(state)).toMatchObject({ since: 2, diverged: false })
    expect(new Set(currentDesign(state).pieces.map((p) => p.group).filter(Boolean)).size).toBe(4)
  })

  it('a question gets an answer and no new version', async () => {
    const { llm, calls } = expert({ action: 'answer', explanation: 'Las correderas son de 40 cm.' })
    const { c, initial } = await start(llm)
    const state = await c.adjust(initial, '¿De qué largo son las correderas?', newSignal())
    expect(calls).toEqual(['plan'])
    expect(state.versions).toHaveLength(1)
    expect(state.chat.at(-1)?.text).toBe('Las correderas son de 40 cm.')
  })

  it('what the plan cannot express goes piece by piece and rides on top as an extra that survives the plan', async () => {
    const { llm, calls } = expert({ action: 'freeform' }, [{ op: 'addPiece', piece: hanger }])
    const { c, initial } = await start(llm)
    const withRail = await c.adjust(initial, 'Ponle un listón para colgarla', newSignal())
    expect(calls).toEqual(['plan', 'pieces'])
    expect(currentPlan(withRail)).toMatchObject({ diverged: false, extras: [{ op: 'addPiece' }] })
    const r = c.applyPlan(withRail, { kind: 'cabinet', ...drawers(3), dimensions: { width: 600, height: 900, depth: 450 } })
    if (!r.ok) throw new Error(r.message)
    expect(currentDesign(r.state).pieces.some((p) => p.id === 'rail')).toBe(true)
    expect(analyze(currentDesign(r.state), testCatalog).valid).toBe(true)
  })

  it('an extra that no longer applies to the new plan is left out, and said', async () => {
    const { llm } = expert({ action: 'freeform' }, [{ op: 'removeGroup', group: 'drawer-3' }])
    const { c, initial } = await start(llm)
    const withoutThird = await c.adjust(initial, 'Quita el cajón de arriba y deja el hueco', newSignal())
    const r = c.applyPlan(withoutThird, { kind: 'cabinet', ...drawers(2) })
    if (!r.ok) throw new Error(r.message)
    expect(r.notes.join(' ')).toContain('ya no aplica')
    expect(currentPlan(r.state).extras).toEqual([])
  })

  const tooDeep = { action: 'plan' as const, cabinet: { ...drawers(3), dimensions: { width: 500, height: 2400, depth: 1300 } } }

  it('the expert edits the plan with a lean context: the plan, requirements and findings, no pieces or geometry', async () => {
    const { llm, requests } = expert({ action: 'plan', cabinet: drawers(4), summary: 'Agregar un cajón' })
    const { c, initial } = await start(llm)
    const withSpace = { ...initial, requirements: [{ id: 'space', text: 'El espacio mide 60 cm', type: 'other' as const, axis: null, min: null, max: null }] }
    await c.adjust(withSpace, 'Ponle otro cajón igual a los de abajo', newSignal())
    const [r] = requests
    expect(r.plan).toMatchObject({ kind: 'cabinet', columns: [{ cells: [{}, {}, {}] }] })
    expect(r.correction).toBeNull()
    for (const part of ['## Structural review', "## The person's requirements", '[space] El espacio mide 60 cm', 'Person: Ponle otro cajón igual']) expect(r.context).toContain(part)
    for (const part of ['"pieces"', '## Resolved geometry', 'side-left']) expect(r.context).not.toContain(part)
    expect(r.context.length).toBeLessThan(buildContext(withSpace, testCatalog).length / 3)
  })

  it('a plan that cannot be built goes back once with its errors, and the corrected one applies with no pieces asked', async () => {
    const { llm, calls, requests } = expert([tooDeep, { action: 'plan', cabinet: drawers(4), summary: 'Agregar un cajón' }])
    const { c, initial } = await start(llm)
    const stages: string[] = []
    const state = await c.adjust(initial, 'Ponle otro cajón igual a los de abajo', newSignal(), (stage, attempt) => stages.push(`${stage}@${attempt}`))
    expect(calls).toEqual(['plan', 'plan'])
    expect(requests[1].correction).toMatchObject({ previousResponse: { cabinet: { dimensions: { depth: 1300 } } }, errors: expect.stringContaining('Knotty built the design from your plan and it is not valid') })
    expect(stages).toContain('correcting@1')
    expect(state.versions).toHaveLength(2)
    expect(new Set(currentDesign(state).pieces.map((p) => p.group).filter(Boolean)).size).toBe(4)
    const plan = state.trace.filter((t) => t.subject === 'Ficha')
    expect(plan.map((t) => [t.attempt, t.outcome])).toEqual([
      [0, 'invalid'],
      [1, 'ok'],
    ])
  })

  it('a plan with a measure out of range goes back once with the range, as any other inconsistent field', async () => {
    const tooTall = { action: 'plan' as const, cabinet: { ...drawers(3), dimensions: { width: 500, height: 3000, depth: 450 } } }
    const { llm, calls, requests } = expert([tooTall, { action: 'plan', cabinet: drawers(4), summary: 'Agregar un cajón' }])
    const { c, initial } = await start(llm)
    const state = await c.adjust(initial, 'Hazla de 3 metros', newSignal())
    expect(calls).toEqual(['plan', 'plan'])
    expect(requests[1].correction?.errors).toContain('El alto va de 100 a 2400 mm.')
    expect(state.versions).toHaveLength(2)
  })

  it('a plan that still cannot be built after its correction falls back to pieces', async () => {
    const { llm, calls } = expert(tooDeep, [{ op: 'addPiece', piece: hanger }])
    const { c, initial } = await start(llm)
    await c.adjust(initial, 'Hazla de 3 metros', newSignal())
    expect(calls).toEqual(['plan', 'plan', 'pieces'])
  })

  it('a plan change that comes with questions waits for the answers, and applying it keeps its plan', async () => {
    const { llm, calls } = expert({ action: 'plan', cabinet: drawers(4), summary: 'Agregar un cajón', questions: [{ text: '¿De qué alto el nuevo?', options: ['Igual', 'Más alto'] }] })
    const { c, initial } = await start(llm)
    const state = await c.adjust(initial, 'Ponle otro cajón igual a los de abajo', newSignal())
    expect(calls).toEqual(['plan'])
    expect(state.versions).toHaveLength(1)
    expect(state.proposal).toMatchObject({ holds: ['Hizo preguntas: el cambio espera tus respuestas.'], critical: [], operations: [], plan: { kind: 'cabinet' } })
    expect(state.chat.at(-1)).toMatchObject({ proposal: 'pending', questions: [{ text: '¿De qué alto el nuevo?' }] })
    // Answering goes back through the plan: the expert sees the plan it proposed.
    expect(buildContext(state, testCatalog)).toContain('It changes the plan to: {"kind":"cabinet"')
    const applied = c.applyProposal(state)
    expect(currentPlan(applied)).toMatchObject({ since: 2, diverged: false })
    expect(new Set(currentDesign(applied).pieces.map((p) => p.group).filter(Boolean)).size).toBe(4)
  })

  const space = { id: 'space-width', text: 'Mi espacio mide 50 cm de ancho', type: 'space' as const, axis: 'x' as const, min: null, max: 500 }
  const wider = { ...drawers(3), dimensions: { width: 600, height: 900, depth: 450 } }

  it.each([
    ['drops', { add: [], remove: ['space-width'] }],
    ['loosens under the same id', { add: [{ ...space, max: 600 }], remove: [] }],
  ])('a plan change that %s a requirement the person stated waits for them, and applying it takes both', async (_, requirements) => {
    const { llm } = expert({ action: 'plan', cabinet: wider, summary: 'Ensanchar', requirements })
    const { c, initial } = await start(llm)
    const state = await c.adjust({ ...initial, requirements: [space] }, 'Que quepan carpetas', newSignal())
    expect(state.versions).toHaveLength(1)
    expect(state.requirements).toEqual([space])
    expect(state.proposal?.holds).toEqual(['Cambia o quita algo que tú dijiste: «Mi espacio mide 50 cm de ancho». Aplícalo solo si ya no es cierto.'])
    const applied = c.applyProposal(state)
    expect(currentDesign(applied).dimensions.width).toBe(600)
    expect(applied.requirements.find((r) => r.id === 'space-width')?.max ?? null).not.toBe(500)
  })

  it('a requirement stated again as it was holds nothing, and a new one comes with the change', async () => {
    const style = { id: 'style', text: 'Que se vea la veta', type: 'style' as const, axis: null, min: null, max: null }
    const { llm } = expert({ action: 'plan', cabinet: drawers(4), summary: 'Agregar un cajón', requirements: { add: [space, style], remove: [] } })
    const { c, initial } = await start(llm)
    const state = await c.adjust({ ...initial, requirements: [space] }, 'Ponle otro cajón igual a los de abajo', newSignal())
    expect(state.versions).toHaveLength(2)
    expect(state.requirements).toEqual([space, style])
  })

  it('an answer cannot drop or rewrite what the person stated: it stays, the reply says so, and what it adds is kept', async () => {
    const tool = { id: 'tools', text: 'Solo tengo taladro', type: 'tool' as const, axis: null, min: null, max: null }
    const { llm } = expert({ action: 'answer', explanation: 'Se arma con tornillos.', requirements: { add: [tool], remove: ['space-width'] } })
    const { c, initial } = await start(llm)
    const state = await c.adjust({ ...initial, requirements: [space] }, '¿Cómo se arma?', newSignal())
    expect(state.requirements).toEqual([space, tool])
    expect(state.chat.at(-1)?.text).toBe('Se arma con tornillos.\n\nNo cambié «Mi espacio mide 50 cm de ancho»: es algo que tú dijiste. Si ya no aplica, quítalo en la pestaña Mueble.')
  })

  it('answering a pending proposal keeps the requirement and the decision it brought, and the expert reads them', async () => {
    const style = { id: 'style', text: 'Que se vea la veta', type: 'style' as const, axis: null, min: null, max: null }
    const asking = { action: 'plan' as const, cabinet: drawers(4), summary: 'Agregar un cajón', questions: [{ text: '¿Confirmas?', options: ['Sí', 'No'] }], requirements: { add: [style], remove: [] }, decisions: [{ topic: 'drawers', text: 'Cuatro iguales' }] }
    const { llm, requests } = expert([asking, { action: 'plan', cabinet: drawers(4), summary: 'Agregar un cajón' }])
    const { c, initial } = await start(llm)
    const pending = await c.adjust(initial, 'Ponle otro cajón igual a los de abajo', newSignal())
    expect(pending.requirements).toEqual([])
    const resolved = await c.adjust(pending, 'Sí', newSignal())
    expect(requests[1].context).toContain('- [style] Que se vea la veta')
    expect(requests[1].context).toContain('- Decision drawers: Cuatro iguales')
    expect(resolved.versions).toHaveLength(2)
    expect(resolved.requirements).toEqual([style])
    expect(resolved.decisions).toEqual([{ topic: 'drawers', text: 'Cuatro iguales' }])
  })

  it('the expert reads the limits a space requirement is checked with', async () => {
    const { llm, requests } = expert({ action: 'answer' })
    const { c, initial } = await start(llm)
    await c.adjust({ ...initial, requirements: [space] }, '¿Cabe?', newSignal())
    expect(requests[0].context).toContain('- [space-width] Mi espacio mide 50 cm de ancho (space: width at most 500 mm)')
  })

  it('a plan change that takes away the back unasked waits for the person', async () => {
    const { llm } = expert({ action: 'plan', cabinet: { ...drawers(3), construction: { ...DEFAULT_CONSTRUCTION, back: 'none' } }, summary: 'Aligerar' })
    const { c, initial } = await start(llm)
    const state = await c.adjust(initial, 'Hazla más ligera', newSignal())
    expect(state.versions).toHaveLength(1)
    expect(state.proposal?.holds).toEqual(['Quiere quitar Trasera, que sostienen el mueble y no pediste quitar.'])
    expect(currentDesign(c.applyProposal(state)).pieces.some((p) => p.role === 'back')).toBe(false)
  })

  it('a plan change that takes away the back and the anchor on request is not held for it; its critical findings wait', async () => {
    const { llm } = expert({ action: 'plan', cabinet: { ...drawers(3), wallMounted: false, construction: { ...DEFAULT_CONSTRUCTION, back: 'none' } }, summary: 'Quitar la trasera' })
    const { c, initial } = await start(llm)
    const state = await c.adjust(initial, 'Quita la trasera del mueble', newSignal())
    expect(state.proposal?.holds).toEqual([])
    expect(state.proposal?.critical.map((x) => x.code)).toContain('R5_RACKING')
  })

  it('a back taken away from a piece anchored to the wall through its top is only a recommendation, and just happens', async () => {
    const { llm } = expert({ action: 'plan', cabinet: { ...drawers(3), construction: { ...DEFAULT_CONSTRUCTION, back: 'none' } }, summary: 'Quitar la trasera' })
    const { c, initial } = await start(llm)
    const state = await c.adjust(initial, 'Quita la trasera del mueble', newSignal())
    expect(state.versions).toHaveLength(2)
    expect(state.proposal).toBeNull()
    expect(currentDesign(state).pieces.some((p) => p.role === 'back')).toBe(false)
  })

  it('a plan change that takes away the kick on request just happens', async () => {
    const { llm } = expert({ action: 'plan', cabinet: { ...drawers(3), base: 'floor' }, summary: 'Quitar el zoclo' })
    const { c, initial } = await start(llm)
    const state = await c.adjust(initial, 'Quita el zoclo de abajo', newSignal())
    expect(state.versions).toHaveLength(2)
    expect(state.proposal).toBeNull()
    expect(currentDesign(state).pieces.some((p) => p.role === 'kick')).toBe(false)
  })

  it('a plan change that takes away the kick unasked waits for the person', async () => {
    const { llm } = expert({ action: 'plan', cabinet: { ...drawers(3), base: 'floor' }, summary: 'Aligerar' })
    const { c, initial } = await start(llm)
    const state = await c.adjust(initial, 'Hazla más ligera', newSignal())
    expect(state.versions).toHaveLength(1)
    expect(state.proposal?.holds[0]).toMatch(/^Quiere quitar Zoclo/)
  })

  it('a plan change with a new critical finding waits for the person with the rules options, in a single expert call', async () => {
    const { llm, calls } = expert({ action: 'plan', cabinet: { ...drawers(3), dimensions: { width: 1200, height: 900, depth: 450 } }, summary: 'Más ancha' })
    const { c, initial } = await start(llm)
    const state = await c.adjust(initial, 'Hazla de 120 cm', newSignal())
    expect(calls).toEqual(['plan'])
    expect(state.versions).toHaveLength(1)
    expect(state.proposal).toMatchObject({ holds: [], plan: { kind: 'cabinet', dimensions: { width: 1200 } } })
    expect(state.proposal?.critical.map((x) => x.code)).toContain('R1_SAG')
    expect(state.chat.at(-1)?.questions[0]?.options?.length).toBeGreaterThan(0)
  })
})

describe('what Knotty reads alone goes through the plan with no expert call', () => {
  /** The simulated expert, counting every call made to it. */
  const counting = (base: LLMProvider = createSimulated(0)) => {
    const calls: string[] = []
    const llm = Object.fromEntries(Object.entries(base).map(([k, v]) => [k, typeof v === 'function' ? (...a: unknown[]) => (calls.push(k), (v as (...a: unknown[]) => unknown).apply(base, a)) : v])) as unknown as LLMProvider
    return { llm, calls }
  }
  const shoeRack = async () => {
    const { llm, calls } = counting()
    const c = setup(llm)
    const initial = await c.reconstruct({ measures: null, photos: [], thumbnails: [], notes: 'Una zapatera de 90 de alto para 12 pares' }, newSignal())
    calls.length = 0
    return { c, calls, initial }
  }

  it('«Sin zoclo» is a new version from the plan, with no origin and a trace line of its own', async () => {
    const { c, calls, initial } = await shoeRack()
    const state = await c.adjust(initial, 'Sin zoclo', newSignal())
    expect(calls).toEqual([])
    expect(state.versions).toHaveLength(2)
    expect(state.versions.at(-1)).toMatchObject({ summary: 'Sin zoclo', reason: 'Sin zoclo', origin: null, plan: { kind: 'shoeRack', base: 'floor' } })
    expect(currentDesign(state).pieces.some((p) => p.role === 'kick')).toBe(false)
    expect(state.chat.at(-1)).toMatchObject({ author: 'expert', alone: true, text: 'Listo, lo cambié en la ficha: sin zoclo.', version: 2 })
    expect(state.trace.at(-1)).toMatchObject({ step: 'adjust', subject: BY_KNOTTY, outcome: 'ok', promptId: null, outputTokens: null })
  })

  it('«Sin zoclo y con puertas» is one version with both changes, and the reply names both', async () => {
    const { c, calls, initial } = await shoeRack()
    const state = await c.adjust(initial, 'Sin zoclo y con puertas', newSignal())
    expect(calls).toEqual([])
    expect(state.versions).toHaveLength(2)
    expect(state.versions.at(-1)).toMatchObject({ reason: 'Sin zoclo y con puertas', origin: null, plan: { kind: 'shoeRack', base: 'floor', front: 'doors' } })
    expect(state.chat.at(-1)).toMatchObject({ text: 'Listo, lo cambié en la ficha: con puertas, sin zoclo.', version: 2 })
  })

  it('«Quítale las puertas» opens every door of a sideboard with no expert call, and the reply says what it has now', async () => {
    const { llm, calls } = counting()
    const c = setup(llm)
    const initial = c.openExample(exampleSideboard)
    expect(currentDesign(initial).pieces.some((p) => p.role === 'door')).toBe(true)
    const state = await c.adjust(initial, 'Quítale las puertas', newSignal())
    expect(calls).toEqual([])
    expect(currentDesign(state).pieces.some((p) => p.role === 'door')).toBe(false)
    expect(state.chat.at(-1)?.text).toMatch(/\d huecos abiertos, sin puertas/)
  })

  it('«¿Cuántas hojas?» and «¿Cuánto cuesta?» are answered from the purchase estimate, with no version', async () => {
    const { c, calls, initial } = await shoeRack()
    const sheets = await c.adjust(initial, '¿Cuántas hojas?', newSignal())
    const cost = await c.adjust(sheets, '¿Cuánto cuesta?', newSignal())
    expect(calls).toEqual([])
    expect(cost.versions).toHaveLength(1)
    expect(sheets.chat.at(-1)?.text).toMatch(/^\d+ hojas de triplay: /)
    expect(cost.chat.at(-1)?.text).toMatch(/^Unos \$/)
    expect(cost.trace.filter(byKnotty)).toHaveLength(2)
  })

  it('a question is answered on a design without a plan too', async () => {
    const { llm, calls } = counting()
    const c = setup(llm)
    const state = await c.adjust(c.fromExample(exampleBookcase), '¿cuánto mide?', newSignal())
    expect(calls).toEqual([])
    expect(state.chat.at(-1)?.text).toMatch(/^Mide \d+ × \d+ × \d+ mm/)
  })

  it('an example with a plan opens with its plan, and «Sin patas» is Knotty\'s alone', async () => {
    const { llm, calls } = counting()
    const c = setup(llm)
    const initial = c.openExample(exampleSideboard)
    expect(initial.versions).toMatchObject([{ n: 1, summary: 'Base: Aparador', plan: { kind: 'cabinet', base: 'legs' } }])
    expect(currentDesign(initial)).toMatchObject({ finish: 'polyurethane', wallAnchored: true })
    expect(currentPlan(initial)).toMatchObject({ since: 1, diverged: false })
    expect(initial.chat[0].text).toMatch(/^Aquí tienes una base de aparador\. Aparador de comedor/)
    expect(initial.chat[0].text).toMatch(/Cambia sus medidas y opciones con el lápiz «Exterior», arriba del mueble\.$/)
    expect(initial.chat[0].text).not.toMatch(/p[ií]deme/i)
    const state = await c.adjust(initial, 'sin patas', newSignal())
    expect(calls).toEqual([])
    expect(state.versions).toHaveLength(2)
    expect(state.versions.at(-1)).toMatchObject({ origin: null, plan: { kind: 'cabinet', base: 'floor' } })
    expect(currentDesign(state).pieces.some((p) => p.id.startsWith('leg-') || p.role === 'apron')).toBe(false)
    expect(currentDesign(state).finish).toBe('polyurethane')
  })

  it.each(testBases.map((b) => [b.name, b] as const))('the base %s opens with its plan, its name and no call to the expert', (name, base) => {
    const { llm, calls } = counting()
    const state = setup(llm).openExample(base)
    expect(calls).toEqual([])
    expect(currentPlan(state)).toMatchObject({ plan: base.plan, since: 1, diverged: false })
    expect(currentDesign(state).name).toBe(name)
  })

  it('a base remembers the ficha it was opened from, says when it changed, and a design of its own has none', () => {
    const c = setup()
    const base = testBases.find((b) => b.plan.kind === 'cabinet')!
    const opened = c.openExample(base)
    expect(fichaOrigin(opened)).toEqual({ code: base.code, version: base.version, changed: false })
    const plan = currentPlan(opened).plan as CabinetPlan
    const r = c.applyPlan(opened, { ...plan, dimensions: { ...plan.dimensions, width: plan.dimensions.width + 100 } })
    if (!r.ok) throw new Error(r.message)
    expect(fichaOrigin(r.state)).toMatchObject({ code: base.code, changed: true })
    expect(fichaOrigin(c.backToVersion(r.state, 1))).toMatchObject({ code: base.code, changed: false })
    expect(fichaOrigin(c.openExample({ name: 'Librero', design: exampleBookcase }))).toBeNull()
  })

  it('asking for what the plan has makes no version', async () => {
    const { c, calls, initial } = await shoeRack()
    const state = await c.adjust(initial, 'con zoclo', newSignal())
    expect(calls).toEqual([])
    expect(state.versions).toHaveLength(1)
    expect(state.chat.at(-1)?.text).toBe('Ya está así en la ficha; no cambié nada.')
  })

  it('a request that reads two ways asks which, with one request for each, and changes nothing', async () => {
    const { c, calls, initial } = await shoeRack()
    const asked = await c.adjust(initial, 'un nivel', newSignal())
    expect(calls).toEqual([])
    expect(asked.versions).toHaveLength(1)
    expect(asked.chat.at(-1)).toMatchObject({ text: 'Eso lo puedo leer de dos formas. ¿Cuál es?', suggestions: ['Que tenga 1 nivel', 'Agrégale 1 nivel'] })
    const chosen = await c.adjust(asked, asked.chat.at(-1)!.suggestions![1], newSignal())
    expect(calls).toEqual([])
    expect(chosen.versions).toHaveLength(2)
  })

  it('a measure without an amount asks how much, with one request for each step', async () => {
    const { c, calls, initial } = await shoeRack()
    const asked = await c.adjust(initial, 'más alta', newSignal())
    expect(calls).toEqual([])
    expect(asked.chat.at(-1)).toMatchObject({ text: '¿Cuánto? Elige uno, o pídelo con la medida.', suggestions: ['Dale 5 cm más de alto', 'Dale 10 cm más de alto', 'Dale 20 cm más de alto'] })
  })

  it('a change with a new critical finding waits for the person with the rules options, as through the expert\'s plan', async () => {
    const { llm, calls } = counting({ ...createSimulated(0), planDesign: async () => ({ value: { explanation: 'Cajonera.', ...answerWith(null), cabinet: { name: 'Cajonera', dimensions: { width: 500, height: 900, depth: 450 }, material: 'T18', base: 'kick', legHeight: 150, wallMounted: true, construction: DEFAULT_CONSTRUCTION, columns: [{ width: 1, cells: [0, 1, 2].map(() => ({ height: 1, content: 'drawer' as const, shelves: null, doors: null })) }] }, questions: [], requestedPhotos: [], requirements: [], suggestions: [] }, origin: { promptId: 'x', provider: 'x', model: 'm' }, usage: {} }) })
    const c = setup(llm)
    const initial = await c.reconstruct({ measures: null, photos: [], thumbnails: [], notes: 'Una cajonera' }, newSignal())
    calls.length = 0
    const state = await c.adjust(initial, 'Hazla de 120 cm de ancho', newSignal())
    expect(calls).toEqual([])
    expect(state.versions).toHaveLength(1)
    expect(state.proposal).toMatchObject({ origin: null, holds: [], plan: { kind: 'cabinet', dimensions: { width: 1200 } } })
    expect(state.proposal?.critical.map((x) => x.code)).toContain('R1_SAG')
    expect(state.chat.at(-1)).toMatchObject({ proposal: 'pending' })
    expect(state.chat.at(-1)?.questions[0]?.options?.length).toBeGreaterThan(0)
    const applied = c.applyProposal(state)
    expect(currentPlan(applied)).toMatchObject({ since: 2, diverged: false, plan: { dimensions: { width: 1200 } } })
    expect(applied.versions.at(-1)?.origin).toBeNull()
  })

  it('what it cannot read, a pending proposal or an answer to the expert go to the expert', async () => {
    const { c, calls, initial } = await shoeRack()
    await c.adjust(initial, 'Hazla más bonita', newSignal())
    expect(calls).toEqual(['proposeAdjustment'])
    calls.length = 0
    await c.adjust(initial, 'Sin zoclo', newSignal(), () => {}, `${initial.chat.at(-1)!.id}#p0`)
    expect(calls).toEqual(['proposeAdjustment'])
  })

  it('a change that cannot be built falls back to the expert, and the trace says so', async () => {
    const { c, calls, initial } = await shoeRack()
    const state = await c.adjust(initial, '15 cm de alto', newSignal())
    expect(calls).toEqual(['proposeAdjustment'])
    expect(state.trace.filter(byKnotty)).toMatchObject([{ outcome: 'invalid' }])
    expect(state.chat.at(-1)?.alone).toBe(false)
  })
})

describe('editing a piece by hand, without the expert', () => {
  const box = (state: DesignState, id: string) => {
    const a = analyze(currentDesign(state), testCatalog)
    if (!a.valid) throw new Error(a.errors[0].message)
    return a.geo.boxes.get(id)!
  }
  const start = () => {
    const c = setup()
    return { c, initial: c.fromExample(exampleBookcase) }
  }

  it('moves a shelf and changes its thickness, each in one version', () => {
    const { c, initial } = start()
    const moved = c.editPiece(initial, 'shelf-1', { kind: 'move', axis: 'y', delta: 50 })
    if (!moved.ok) throw new Error(moved.message)
    expect(box(moved.state, 'shelf-1').y0).toBe(box(initial, 'shelf-1').y0 + 50)
    expect(moved.state.chat.at(-1)?.text).toBe('Cambié a mano: Mover repisa 1 50 mm.')
    const thinner = c.editPiece(moved.state, 'shelf-1', { kind: 'thickness', material: 'T15' })
    if (!thinner.ok) throw new Error(thinner.message)
    expect(box(thinner.state, 'shelf-1').y1 - box(thinner.state, 'shelf-1').y0).toBe(15)
    expect(thinner.state.versions.map((v) => v.n)).toEqual([1, 2, 3])
  })

  it('a shelf longer than its opening is refused, and widening the whole piece is offered', () => {
    const { c, initial } = start()
    const r = c.editPiece(initial, 'shelf-1', { kind: 'length', axis: 'x', value: 700 })
    expect(r).toMatchObject({ ok: false, alternatives: [{ axis: 'x', value: 740, label: 'Cambiar el ancho del mueble en +190 mm' }] })
    if (r.ok) return
    const wider = c.resizeFurniture(initial, 'x', r.alternatives[0].value)
    if (!wider.ok) throw new Error(wider.message)
    expect(currentDesign(wider.state).dimensions.width).toBe(740)
    expect(box(wider.state, 'shelf-1').x1 - box(wider.state, 'shelf-1').x0).toBe(700)
  })

  it('resizing a design without a plan is named by its measure as the person reads it', () => {
    const { c, initial } = start()
    const said = (axis: 'x' | 'y' | 'z', value: number) => {
      const r = c.resizeFurniture(initial, axis, value)
      if (!r.ok) throw new Error(r.message)
      return [r.state.versions.at(-1)!.summary, r.state.chat.at(-1)!.text]
    }
    expect(said('x', 736)).toEqual(['Ancho del mueble a 736 mm', 'Cambié a mano: Ancho del mueble a 736 mm.'])
    expect(said('y', 1700)[0]).toBe('Alto del mueble a 1700 mm')
    expect(said('z', 320)[0]).toBe('Fondo del mueble a 320 mm')
  })

  it('on a design with a plan, the hand edit rides on top as an extra, and widening goes through the plan', async () => {
    const plan = { name: 'Librero', dimensions: { width: 600, height: 1800, depth: 300 }, material: 'T18', base: 'kick' as const, legHeight: 150, wallMounted: true, construction: DEFAULT_CONSTRUCTION, columns: [{ width: 1, cells: [{ height: 1, content: 'open' as const, shelves: 3, doors: null }] }] }
    const simulated = createSimulated(0)
    const c = setup({ ...simulated, planDesign: async () => ({ value: { explanation: 'Librero.', ...answerWith(null), cabinet: plan, questions: [], requestedPhotos: [], requirements: [], suggestions: [] }, origin: { promptId: 'x', provider: 'x', model: 'm' }, usage: {} }) })
    const initial = await c.reconstruct({ measures: null, photos: [], thumbnails: [], notes: 'Un librero' }, newSignal())
    const moved = c.editPiece(initial, 'c1-h1-shelf-1', { kind: 'move', axis: 'y', delta: 40 })
    if (!moved.ok) throw new Error(moved.message)
    expect(currentPlan(moved.state)).toMatchObject({ diverged: false, extras: [{ op: 'move', id: 'c1-h1-shelf-1' }] })
    const wider = c.resizeFurniture(moved.state, 'x', 800)
    if (!wider.ok) throw new Error(wider.message)
    expect((currentPlan(wider.state).plan as CabinetPlan).dimensions.width).toBe(800)
    expect(currentPlan(wider.state).extras).toHaveLength(1)
  })
})

describe('trust: nothing structural goes unasked, and any change can be undone in parts', () => {
  const answering = (value: Partial<AdjustmentResponse>) => {
    const simulated = createSimulated(0)
    return setup({ ...simulated, proposeAdjustment: async () => ({ value: { ...emptyAdjustment, summary: 'Cambio', ...value }, origin: { promptId: 'x', provider: 'x', model: 'm' }, usage: {} }) })
  }
  const removeKick: Operation[] = [{ op: 'removePiece', id: 'kick' }]

  it('taking away structure that was not asked for waits for the person, and one click applies it', () => {
    const c = answering({ operations: removeKick })
    return c.adjust(c.fromExample(exampleBookcase), 'Hazlo más ligero', newSignal()).then((state) => {
      expect(state.versions).toHaveLength(1)
      expect(state.proposal?.holds[0]).toMatch(/^Quiere quitar Zoclo/)
      const applied = c.applyProposal(state)
      expect(currentDesign(applied).pieces.some((p) => p.id === 'kick')).toBe(false)
    })
  })

  it('when the person asks to remove it, it just happens', async () => {
    const c = answering({ operations: removeKick })
    const state = await c.adjust(c.fromExample(exampleBookcase), 'Quita el zoclo', newSignal())
    expect(state.versions).toHaveLength(2)
  })

  it('changes that come with questions wait for the answers', async () => {
    const c = answering({ operations: [{ op: 'changeMaterial', ids: ['shelf-1'], material: 'T15' }], questions: [{ text: '¿Cuánto peso?', options: ['Poco', 'Mucho'] }] })
    const state = await c.adjust(c.fromExample(exampleBookcase), 'Adelgaza la repisa', newSignal())
    expect(state.versions).toHaveLength(1)
    expect(state.proposal?.holds).toEqual(['Hizo preguntas: el cambio espera tus respuestas.'])
  })

  it('brings back one piece from before an older change, and undoes a whole change', () => {
    const c = setup()
    const initial = c.fromExample(exampleBookcase)
    const thinner = c.editPiece(initial, 'shelf-2', { kind: 'thickness', material: 'T15' })
    if (!thinner.ok) throw new Error(thinner.message)
    const moved = c.editPiece(thinner.state, 'shelf-1', { kind: 'move', axis: 'y', delta: 30 })
    if (!moved.ok) throw new Error(moved.message)
    const restored = c.restoreFromVersion(moved.state, 2, ['shelf-2'])
    if (!restored.ok) throw new Error(restored.message)
    const d = currentDesign(restored.state)
    expect(d.pieces.find((p) => p.id === 'shelf-2')?.material).toBe('T18')
    expect(restored.state.chat.at(-1)?.text).toBe('Regresé Repisa 2 como estaba antes de la v2.')
    const undone = c.undoChange(restored.state, restored.state.current)
    if (!undone.ok) throw new Error(undone.message)
    expect(currentDesign(undone.state).pieces.find((p) => p.id === 'shelf-2')?.material).toBe('T15')
  })
})

describe('notices: one place for what waits for a decision', () => {
  const wide = { ...exampleBookcase, dimensions: { ...exampleBookcase.dimensions, width: 1100 } }

  it('a pending proposal counts the pieces that share a problem instead of repeating the sentence', async () => {
    const c = setup()
    const proposed = await c.adjust(await initialBookcase(c), 'Hazlo de 90 cm de ancho para mi espacio', newSignal())
    const sagging = proposed.proposal!.critical.filter((x) => x.code === 'R1_SAG')
    expect(sagging.length).toBeGreaterThan(1)

    const notice = noticeBoard(proposed, testCatalog).pending.find((n) => n.kind === 'proposal')!
    expect(notice.message).toContain(`${sagging[0].message} Y ${sagging.length - 1 === 1 ? 'otra pieza' : `${sagging.length - 1} piezas más`} igual.`)
    expect(notice.message).not.toContain(sagging[1].message)
  })

  it('a finding is pending until it is fixed by Knotty (and then shows as resolved) or accepted as it is', () => {
    const c = setup()
    const initial = c.fromExample(wide)
    const board = noticeBoard(initial, testCatalog)
    const sag = board.pending.find((n) => n.title === 'Repisas que se pandean')!
    expect(sag).toBeTruthy()
    // Every finding notice is titled by its rule in the registry.
    for (const n of board.pending.filter((n) => n.kind === 'finding')) expect(n.title).toBe(ruleTitle(n.findings[0].code))

    const accepted = c.acceptNotice(initial, sag.findings, sag.title)
    expect(noticeBoard(accepted, testCatalog).pending.some((n) => n.key === sag.key)).toBe(false)
    expect(noticeBoard(accepted, testCatalog).accepted.map((n) => n.key)).toContain(sag.key)
    expect(noticeBoard(c.reopenNotice(accepted, sag.findings), testCatalog).pending.some((n) => n.key === sag.key)).toBe(true)

    const fix = fixesFor(currentDesign(initial), testCatalog, sag.findings[0]).find((f) => f.key === 'center-divider')!
    const resolved = c.applyFix(initial, fix)
    expect(resolved.chat.at(-1)?.text).toBe(`Resolví: ${fix.label}.`)
    const piece = currentDesign(initial).pieces.find((p) => p.id === sag.findings[0].pieces[0])!.name
    expect(noticeBoard(resolved, testCatalog).resolved).toContain(`Repisas que se pandean: ${piece}`)
  })

  it('a change that leaves the design unbuildable resolves nothing, though no finding can be checked on it', () => {
    const initial = setup().fromExample(wide)
    expect(noticeBoard(initial, testCatalog).pending.some((n) => n.kind === 'finding')).toBe(true)
    const broken = { ...wide, pieces: wide.pieces.map((p, i) => (i === 0 ? { ...p, material: 'NOPE' } : p)) }
    const after = { ...initial, versions: [...initial.versions, { ...initial.versions[0], n: 2, design: broken }], current: 2 }
    expect(noticeBoard(after, testCatalog).resolved).toEqual([])
  })

  it('several solutions go in as one version, and each notice they fix shows as resolved', () => {
    const c = setup()
    const initial = c.fromExample({ ...wide, wallAnchored: false })
    const pending = noticeBoard(initial, testCatalog).pending
    const sag = pending.find((n) => n.title === 'Repisas que se pandean')!
    const tipping = pending.find((n) => n.title === 'Riesgo de vuelco')!
    const design = currentDesign(initial)
    const fixes = [fixesFor(design, testCatalog, sag.findings[0]).find((f) => f.key === 'center-divider')!, fixesFor(design, testCatalog, tipping.findings[0]).find((f) => f.key === 'anchor-to-wall')!]

    const r = c.applyFixes(initial, fixes)

    if (!r.ok) throw new Error(r.message)
    expect(r.state.versions).toHaveLength(initial.versions.length + 1)
    const after = noticeBoard(r.state, testCatalog)
    expect(after.pending.some((n) => n.key === sag.key || n.key === tipping.key)).toBe(false)
    expect(r.state.chat.at(-1)?.text).toBe(`Resolví: ${fixes[0].label}; ${fixes[1].label}.`)
  })

  it('solutions that do not fit together are not applied, and the person is told why', () => {
    const c = setup()
    const initial = c.fromExample(wide)
    const sag = noticeBoard(initial, testCatalog).pending.find((n) => n.title === 'Repisas que se pandean')!
    const fix = fixesFor(currentDesign(initial), testCatalog, sag.findings[0]).find((f) => f.key === 'center-divider')!

    const r = c.applyFixes(initial, [fix, fix])

    expect(r).toEqual({ ok: false, message: 'Esas soluciones no se pueden aplicar juntas: aplícalas una por una.' })
  })

  it('what the person accepted is not a failure in the verdict, but it is said', async () => {
    const c = setup()
    const initial = c.fromExample({ ...exampleBookcase, wallAnchored: false })
    const tipping = noticeBoard(initial, testCatalog).pending.find((n) => n.title === 'Riesgo de vuelco')!
    const accepted = c.acceptNotice(initial, tipping.findings, tipping.title)
    const verdict = await c.reviewPurchase(accepted, testCatalog, newSignal())
    expect(verdict.checks.find((x) => x.id === 'accepted')?.detail).toBe('Lo dejaste así, bajo tu riesgo: Riesgo de vuelco.')
  })

  it('a recommendation left as it is was optional, so the verdict does not call it a risk', async () => {
    const c = setup()
    const initial = c.fromExample({ ...exampleWallCabinet, wallAnchored: false })
    const recommendation = noticeBoard(initial, testCatalog).recommendations.find((n) => n.title === 'Uso del mueble')!
    const left = c.acceptNotice(initial, recommendation.findings, recommendation.title)
    const verdict = await c.reviewPurchase(left, testCatalog, newSignal())
    expect(verdict.checks.find((x) => x.id === 'accepted')).toBeUndefined()
  })

  it('two checks of one rule on the same pieces are accepted apart: leaving the wall cabinet unanchored does not drop its hanging rail', () => {
    const c = setup()
    const initial = c.fromExample({ ...exampleWallCabinet, wallAnchored: false })
    const use = analyze(currentDesign(initial), testCatalog)
    const [anchor, rail] = ['wall-cabinet.anchor', 'wall-cabinet.hanging-rail'].map((check) => use.valid && use.findings.find((h) => h.code === 'R10_USE' && h.check === check))
    expect(anchor && rail && findingKey(anchor) !== findingKey(rail)).toBe(true)

    const board0 = noticeBoard(initial, testCatalog)
    const [critical, recommendation] = [...board0.pending, ...board0.recommendations].filter((n) => n.title === 'Uso del mueble')
    expect([critical.severity, recommendation.severity]).toEqual(['critical', 'recommendation'])
    const accepted = c.acceptNotice(initial, critical.findings, critical.title)
    const board = noticeBoard(accepted, testCatalog)
    expect(board.accepted.map((n) => n.key)).toEqual([critical.key])
    expect(board.recommendations.map((n) => n.key)).toContain(recommendation.key)
  })

  it('a key saved before checks had ids (R10_USE:) hides neither finding: both show again once', () => {
    const c = setup()
    const initial = c.fromExample({ ...exampleWallCabinet, wallAnchored: false })
    const legacy = { ...initial, accepted: [{ key: 'R10_USE:', title: 'Uso del mueble', at: '2026-09-01T10:00:00Z', severity: null, version: 1 }] }
    const board = noticeBoard(legacy, testCatalog)
    expect([...board.pending, ...board.recommendations].filter((n) => n.title === 'Uso del mueble')).toHaveLength(2)
  })

  it('a recommendation accepted that becomes critical is pending again, says why, and leaves the purchase review', async () => {
    const c = setup()
    const initial = c.fromExample({ ...exampleBookcase, dimensions: { ...exampleBookcase.dimensions, width: 700 } })
    const sag = noticeBoard(initial, testCatalog).recommendations.find((n) => n.title === 'Repisas que se pandean')!
    expect(sag.severity).toBe('recommendation')
    const accepted = c.acceptNotice(initial, sag.findings, sag.title)
    expect(accepted.accepted.map((a) => a.severity)).toEqual(sag.findings.map(() => 'recommendation'))

    const wider = c.resizeFurniture(accepted, 'x', 1000)
    if (!wider.ok) throw new Error(wider.message)
    const board = noticeBoard(wider.state, testCatalog)
    const critical = board.pending.find((n) => n.title === 'Repisas que se pandean')!
    expect(critical.severity).toBe('critical')
    expect(critical.reopened).toBe('Lo habías aceptado como recomendación; ahora es crítico.')
    expect(board.accepted).toEqual([])
    const verdict = await c.reviewPurchase(wider.state, testCatalog, newSignal())
    expect(verdict.checks.find((x) => x.id === 'accepted')).toBeUndefined()

    // Accepting it again, as critical, replaces the old acceptance.
    const again = c.acceptNotice(wider.state, critical.findings, critical.title)
    expect(again.accepted.map((a) => a.severity)).toEqual(critical.findings.map(() => 'critical'))
    expect(noticeBoard(again, testCatalog).pending.some((n) => n.title === 'Repisas que se pandean')).toBe(false)
  })

  it('a critical accepted stays accepted while it is critical, and when it gets better', () => {
    const c = setup()
    const initial = c.fromExample({ ...exampleBookcase, dimensions: { ...exampleBookcase.dimensions, width: 1000 } })
    const sag = noticeBoard(initial, testCatalog).pending.find((n) => n.title === 'Repisas que se pandean')!
    expect(sag.severity).toBe('critical')
    const accepted = c.acceptNotice(initial, sag.findings, sag.title)
    const wider = c.resizeFurniture(accepted, 'x', 1100)
    if (!wider.ok) throw new Error(wider.message)
    expect(noticeBoard(wider.state, testCatalog).accepted.map((n) => n.title)).toEqual(['Repisas que se pandean'])
    const narrower = c.resizeFurniture(accepted, 'x', 700)
    if (!narrower.ok) throw new Error(narrower.message)
    expect(noticeBoard(narrower.state, testCatalog).accepted.map((n) => n.severity)).toEqual(['recommendation'])
  })

  it("the expert's pending proposal and unanswered questions are notices too", async () => {
    const initial = await initialBookcase(setup())
    const board = noticeBoard(initial, testCatalog)
    expect(board.pending.filter((n) => n.kind === 'question').map((n) => n.message)).toContain('¿Qué vas a guardar principalmente?')
  })

  it('a dismissed question leaves pending without being answered, drops its answer from the tray, survives a reload and can be reopened', async () => {
    const stored = new Map<string, string>()
    const storage = { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => void stored.set(k, v), removeItem: (k: string) => void stored.delete(k) } as Storage
    const repository = createLocalRepository(storage)
    const c = createUseCases({ llm: () => createSimulated(0), catalog: testCatalog, repository, now: () => '2026-09-24T10:00:00Z', newId: () => `d${++id}` })
    const initial = await c.reconstruct({ measures: BOOKCASE_MEASURES, photos: [{ base64: '' }], thumbnails: [], notes: '' }, newSignal())
    const question = noticeBoard(initial, testCatalog).pending.find((n) => n.message === '¿Qué vas a guardar principalmente?')!
    const { messageId, index } = question.question!
    const withAnswer = c.toggleTray(initial, answerItem(messageId, index, question.message, 'Libros'))

    const dismissed = c.dismissQuestion(withAnswer, messageId, index)

    const board = noticeBoard(dismissed, testCatalog)
    expect(board.pending.some((n) => n.key === question.key)).toBe(false)
    expect(board.dismissed.map((n) => n.key)).toEqual([question.key])
    expect(dismissed.tray).toEqual([])
    expect(dismissed.chat.find((m) => m.id === messageId)).toMatchObject({ answered: false, answers: [] })
    expect(dismissed.chat).toHaveLength(initial.chat.length)
    const reloaded = repository.load()!
    expect(noticeBoard(reloaded, testCatalog).dismissed.map((n) => n.key)).toEqual([question.key])

    const reopened = noticeBoard(c.reopenQuestion(reloaded, messageId, index), testCatalog)
    expect(reopened.pending.some((n) => n.key === question.key)).toBe(true)
    expect(reopened.dismissed).toEqual([])
  })

  it('recommendations are optional: apart from what needs a decision, and left as they are with the accept mechanism', () => {
    const c = setup()
    const initial = c.fromExample({ ...exampleBookcase, dimensions: { ...exampleBookcase.dimensions, width: 700 } })
    const board = noticeBoard(initial, testCatalog)
    const sag = board.recommendations.find((n) => n.title === 'Repisas que se pandean')!
    expect(sag.severity).toBe('recommendation')
    expect(board.pending.some((n) => n.severity === 'recommendation' || n.severity === 'detail')).toBe(false)
    expect(board.recommendations.every((n) => n.kind === 'finding' && n.severity !== 'critical')).toBe(true)

    const left = noticeBoard(c.acceptNotice(initial, sag.findings, sag.title), testCatalog)
    expect(left.recommendations.some((n) => n.key === sag.key)).toBe(false)
    expect(left.accepted.map((n) => n.key)).toContain(sag.key)
  })
})

describe('the tray: decisions for the expert go in one request', () => {
  it('sends answers and notices together, marks the questions answered and empties the tray', async () => {
    const c = setup()
    const initial = await initialBookcase(c)
    const expert = initial.chat[1]
    const [question] = expert.questions
    let state = c.toggleTray(initial, answerItem(expert.id, 0, question.text, question.options![0]))
    state = c.toggleTray(state, suggestionItem('Refuerza la base'))
    expect(c.repository.state?.tray).toHaveLength(2)
    const sent = await c.sendTray(state, 'Y hazlo de 80 cm de ancho', newSignal())
    const request = sent.chat.filter((m) => m.author === 'user').at(-1)!
    expect(request.text).toBe(`Te mando todo junto:\n1. ${question.text} ${question.options![0]}\n2. Refuerza la base\n3. Y hazlo de 80 cm de ancho`)
    expect(sent.chat.find((m) => m.id === expert.id)!.answers).toContain('p0')
    expect(sent.tray).toEqual([])
  })
})

describe('the extra round for new critical findings', () => {
  it('a valid change with a new critical finding goes back to the expert once, without spending an attempt, and then waits for the person', async () => {
    let calls = 0
    const simulated = createSimulated(0)
    const wider: Operation[] = [{ op: 'resizeFurniture', axis: 'x', value: 900, rule: 'stretch' }]
    const c = setup({
      ...simulated,
      proposeAdjustment: async () => {
        calls++
        return { value: { ...emptyAdjustment, summary: 'Más ancho', operations: wider }, origin: { promptId: 'x', provider: 'x', model: 'm' }, usage: {} }
      },
    })
    const stages: string[] = []
    const state = await c.adjust(c.fromExample(exampleBookcase), 'Hazlo de 90 cm', newSignal(), (stage, attempt) => stages.push(`${stage}:${attempt}`))
    expect(calls).toBe(2)
    expect(stages.filter((s) => !['checking', 'structure'].some((x) => s.startsWith(x)))).toEqual(['proposing:0', 'reviewing-criticals:0'])
    expect(state.trace.filter((t) => t.step === 'adjust').map((t) => [t.attempt, t.outcome])).toEqual([
      [0, 'ok'],
      [0, 'ok'],
    ])
    expect(state.proposal?.critical.map((x) => x.code)).toContain('R1_SAG')
    expect(state.versions).toHaveLength(1)
  })
})
