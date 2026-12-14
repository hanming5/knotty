import type { LLMConfiguration, VaultState, Preferences, RealProvider, Provider, KeyStorage } from '../../../ports/Preferences'
import { MIN_PASSPHRASE } from '../../../ports/Preferences'
import { PROVIDER_HOSTS, SHELLM_ERROR, shellmBaseUrl } from '../../../ports/providerHosts'
import { anthropicModels } from '../anthropic'
import { compatibleModels } from '../compatibleOpenAI'
import { createVault, type Keyring } from './vault'
import { KEYS, readStored, removeStored } from '../../storedKey'

// Taken from ai-town: the configuration is saved without keys; keys live in memory, in the tab or encrypted with a passphrase.

const PROVIDERS: RealProvider[] = ['anthropic', 'openai', 'shellm']
const [STORAGE_KEY, OLDER_KEY] = KEYS.expert
const [TAB_KEY, OLDER_TAB_KEY] = KEYS.tabKeys

export const INITIAL_CONFIGURATION: LLMConfiguration = {
  active: 'simulated',
  connections: {
    anthropic: { model: 'claude-opus-5', apiKey: '', host: PROVIDER_HOSTS.anthropic },
    openai: { model: '', apiKey: '', host: PROVIDER_HOSTS.openai },
    shellm: { model: 'claude', apiKey: '', host: PROVIDER_HOSTS.shellm },
  },
  keyStorage: 'memory',
}

// Legacy SheLLM keys have no verifiable destination. Ask for them again once.
const keyId = (c: LLMConfiguration, p: RealProvider) => p === 'shellm' ? `shellm@${shellmBaseUrl(c.connections.shellm.host)}` : p
const keyring = (c: LLMConfiguration): Keyring => Object.fromEntries(PROVIDERS.filter((p) => c.connections[p].apiKey).map((p) => [keyId(c, p), c.connections[p].apiKey]))
const withKeys = (c: LLMConfiguration, keys: Keyring): LLMConfiguration => ({
  ...c,
  connections: Object.fromEntries(PROVIDERS.map((p) => [p, { ...c.connections[p], apiKey: keys[keyId(c, p)] ?? c.connections[p].apiKey }])) as LLMConfiguration['connections'],
})
const stripKeys = (c: LLMConfiguration): LLMConfiguration => ({
  ...c,
  connections: Object.fromEntries(PROVIDERS.map((p) => [p, { ...c.connections[p], apiKey: '' }])) as LLMConfiguration['connections'],
})

/** How older versions saved it: fields in Spanish, and before that a `recordarEnPestana` flag. */
interface SavedV1 {
  activo?: string
  guardado?: string
  recordarEnPestana?: boolean
  conexiones?: Partial<Record<RealProvider, { modelo?: string; host?: string }>>
}
const OLD_PROVIDER: Record<string, Provider> = { simulado: 'simulated' }
const OLD_STORAGE: Record<string, KeyStorage> = { memoria: 'memory', pestana: 'tab', cifrada: 'encrypted' }

function read(storage: Storage, tab: Storage): LLMConfiguration {
  try {
    const saved = JSON.parse(readStored(storage, STORAGE_KEY, OLDER_KEY) ?? 'null') as (Partial<LLMConfiguration> & SavedV1) | null
    const active = saved?.active ?? (saved?.activo ? (OLD_PROVIDER[saved.activo] ?? (saved.activo as Provider)) : INITIAL_CONFIGURATION.active)
    const keyStorage = saved?.keyStorage ?? (saved?.guardado ? OLD_STORAGE[saved.guardado] : undefined) ?? (saved?.recordarEnPestana ? 'tab' : 'memory')
    const connection = (p: RealProvider) => {
      const now = saved?.connections?.[p]
      const old = saved?.conexiones?.[p]
      const model = now?.model ?? old?.modelo
      const host = now?.host ?? old?.host
      return {
        model: typeof model === 'string' ? model : INITIAL_CONFIGURATION.connections[p].model,
        host: p === 'shellm' && typeof host === 'string' ? host : PROVIDER_HOSTS[p],
        apiKey: '',
      }
    }
    const base: LLMConfiguration = {
      active: PROVIDERS.includes(active as RealProvider) || active === 'simulated' ? active : INITIAL_CONFIGURATION.active,
      keyStorage,
      connections: Object.fromEntries(PROVIDERS.map((p) => [p, connection(p)])) as LLMConfiguration['connections'],
    }
    if (keyStorage !== 'tab') return base
    const keys = JSON.parse(readStored(tab, TAB_KEY, OLDER_TAB_KEY) ?? '{}') as Keyring
    return withKeys(base, keys)
  } catch {
    return INITIAL_CONFIGURATION
  }
}

export function createPreferences(storage: Storage = localStorage, tab: Storage = sessionStorage, vault = createVault(storage)): Preferences {
  let current = read(storage, tab)
  /** The passphrase of an open vault, only in this tab's memory, to encrypt every change again without asking. */
  let passphrase: string | null = null
  let resetCount = 0
  let queue: Promise<unknown> = Promise.resolve()
  const later = <T>(work: () => Promise<T>): Promise<T> => {
    const done = queue.then(work)
    queue = done.catch(() => undefined)
    return done
  }
  if (vault.exists()) current = stripKeys({ ...current, keyStorage: 'encrypted' })

  const listeners = new Set<() => void>()
  const notify = () => {
    for (const fn of listeners) {
      try {
        fn()
      } catch {
        /* isolate listener error */
      }
    }
  }
  const state = (): VaultState => (!vault.exists() ? 'none' : passphrase === null ? 'locked' : 'open')

  return {
    load: () => current,
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    vaultState: state,
    save(c, newPassphrase) {
      const startedReset = resetCount
      const startedLocked = state() === 'locked'
      return later(async () => {
        if (resetCount !== startedReset) return
        const { anthropic, openai, shellm } = c.connections
        const baseUrl = shellmBaseUrl(shellm.host)
        if (!baseUrl && c.active === 'shellm') throw new Error(SHELLM_ERROR)
        const next = {
          ...c,
          connections: {
            anthropic: { ...anthropic, host: PROVIDER_HOSTS.anthropic },
            openai: { ...openai, host: PROVIDER_HOSTS.openai },
            shellm: baseUrl ? { ...shellm, host: baseUrl } : current.connections.shellm,
          },
        }
        const justUnlocked = startedLocked && state() === 'open' && c.keyStorage === 'encrypted'
        const effective = justUnlocked ? withKeys(next, { ...keyring(current), ...keyring(next) }) : next
        let nextPassphrase = passphrase
        if (effective.keyStorage === 'encrypted' && state() === 'none') {
          if (!newPassphrase || newPassphrase.length < MIN_PASSPHRASE) throw new Error(`La frase necesita al menos ${MIN_PASSPHRASE} caracteres.`)
          nextPassphrase = newPassphrase
        }
        if (effective.keyStorage !== 'encrypted') {
          if (state() === 'open') vault.forget()
          nextPassphrase = null
        }
        // With the vault locked it is not sealed again: the keys it keeps would be lost.
        if (effective.keyStorage === 'encrypted' && nextPassphrase !== null) {
          await vault.seal(keyring(effective), nextPassphrase)
          if (resetCount !== startedReset) {
            vault.forget()
            return
          }
        }
        passphrase = nextPassphrase
        current = effective
        const withoutKeys = stripKeys(effective)
        try {
          storage.setItem(STORAGE_KEY, JSON.stringify(withoutKeys))
        } catch {
          /* no storage (private window): the configuration lasts the session */
        }
        try {
          if (effective.keyStorage === 'tab') tab.setItem(TAB_KEY, JSON.stringify(keyring(effective)))
          else removeStored(tab, TAB_KEY, OLDER_TAB_KEY)
        } catch {
          /* no session storage: keys stay only in memory */
        }
        notify()
      })
    },
    unlock(attempt) {
      const startedReset = resetCount
      return later(async () => {
        if (resetCount !== startedReset || !vault.exists()) return
        const keys = await vault.open(attempt)
        if (resetCount !== startedReset || !vault.exists()) return
        passphrase = attempt
        current = withKeys({ ...current, keyStorage: 'encrypted' }, keys)
        notify()
      })
    },
    forgetKeys() {
      resetCount += 1
      passphrase = null
      vault.forget()
      try {
        removeStored(tab, TAB_KEY, OLDER_TAB_KEY)
      } catch {
        /* no session storage */
      }
      const cleared = stripKeys({ ...current, keyStorage: 'memory' })
      current = cleared
      try {
        storage.setItem(STORAGE_KEY, JSON.stringify(cleared))
      } catch {
        /* no storage (private window): the configuration lasts the session */
      }
      notify()
    },
    listModels: (provider, connection) => (provider === 'anthropic' ? anthropicModels(connection.apiKey) : compatibleModels(connection, provider === 'openai')),
  }
}
