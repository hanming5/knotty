import { createAnthropic } from './adapters/llm/anthropic'
import { createPreferences } from './adapters/llm/common/configuration'
import { shellmBaseUrl } from './ports/providerHosts'
import { createCompatible } from './adapters/llm/compatibleOpenAI'
import { createAbsent } from './adapters/llm/absent/absent'
import { createSimulated } from './adapters/llm/simulated/simulated'
import { applySettings } from './domain/materials/catalog'
import { createJsonCatalog } from './adapters/catalog/json'
import { createLocalDebugAccess, dropOldDebugLog } from './adapters/debug/access'
import { createCanvasProcessor } from './adapters/image/canvas'
import { createGzipDesignFileCodec } from './adapters/designFile/gzip'
import { createIndexedRepository } from './adapters/persistence/indexedDb'
import { createBundledReferences } from './adapters/references/store'
import { createUseCases } from './application/useCases'
import type { LLMProvider } from './ports/LLMProvider'
import { PRESETS, type LLMConfiguration } from './ports/Preferences'
import type { Services } from './ui/services'

// Composition root: the only place that knows the concrete adapters.

export interface ComposeOptions {
  isSimulatedChosen?: () => boolean
}

/** The simulated expert answers only for whoever chose it in this session: without a key it is nobody, not a stand-in. */
function providerFor(c: LLMConfiguration, simulatedChosen: boolean): LLMProvider {
  if (c.active === 'anthropic') return createAnthropic(c.connections.anthropic.apiKey, c.connections.anthropic.model)
  if (c.active === 'openai' || c.active === 'shellm') {
    const connection = c.connections[c.active]
    const host = c.active === 'shellm' ? shellmBaseUrl(connection.host) : connection.host
    if (!host) return createAbsent()
    return createCompatible({ ...connection, provider: c.active, host, label: `${PRESETS[c.active].label} · ${connection.model}` })
  }
  return simulatedChosen ? createSimulated() : createAbsent()
}

export async function compose({ isSimulatedChosen = () => false }: ComposeOptions = {}): Promise<Services> {
  const materials = createJsonCatalog('../catalog/catalog.json')
  const catalog = await materials.load()
  const preferences = createPreferences()
  dropOldDebugLog()
  const repository = await createIndexedRepository()
  const useCases = createUseCases({ llm: () => providerFor(preferences.load(), isSimulatedChosen()), catalog, promptCatalog: () => applySettings(catalog, materials.settings()), toolLevel: () => materials.settings().toolLevel, repository })
  return { useCases, catalog, materials, images: createCanvasProcessor(), files: createGzipDesignFileCodec(__APP_VERSION__), library: repository.library, references: createBundledReferences(), preferences, debug: createLocalDebugAccess() }
}
