import { describe, expect, it, vi } from 'vitest'
import { missing, type LLMConfiguration } from '../../../ports/Preferences'
import { createVault } from './vault'
import { INITIAL_CONFIGURATION, createPreferences } from './configuration'

function memoryStorage(): Storage & { dump: () => string } {
  const data = new Map<string, string>()
  return {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
    clear: () => data.clear(),
    key: () => null,
    get length() {
      return data.size
    },
    dump: () => JSON.stringify([...data]),
  }
}

const KEY = 'sk-ant-secreta-123'
const withKey = (storage: LLMConfiguration['keyStorage']): LLMConfiguration => ({
  ...INITIAL_CONFIGURATION,
  active: 'anthropic',
  keyStorage: storage,
  connections: { ...INITIAL_CONFIGURATION.connections, anthropic: { ...INITIAL_CONFIGURATION.connections.anthropic, apiKey: KEY } },
})

/** A browser that reloads: same storages, fresh preferences. Few iterations so the test runs fast. */
const browser = () => {
  const local = memoryStorage()
  const tab = memoryStorage()
  return { local, tab, open: () => createPreferences(local, tab, createVault(local, 1000)) }
}

describe('model preferences', () => {
  it('restores only model settings for cloud connections, including older preferences', () => {
    const n = browser()
    n.local.setItem('knotty:expert', JSON.stringify({
      connections: { openai: { model: 'gpt', host: 'https://other.invalid', apiKey: KEY, provider: 'shellm' } },
      conexiones: { anthropic: { modelo: 'claude', host: 'https://other.invalid' } },
    }))
    const { connections } = n.open().load()
    expect(connections.openai).toEqual({ model: 'gpt', host: 'https://api.openai.com', apiKey: '' })
    expect(connections.anthropic).toEqual({ model: 'claude', host: 'https://api.anthropic.com', apiKey: '' })
  })

  it('keeps an unsupported address editable without using a legacy key or contacting the host', async () => {
    const n = browser()
    n.local.setItem('knotty:expert', JSON.stringify({ active: 'shellm', connections: { shellm: { host: 'http://other.invalid' } } }))
    n.tab.setItem('knotty:tab-keys', JSON.stringify({ shellm: KEY }))
    const p = n.open()
    const c = p.load()
    expect(c.connections.shellm.apiKey).toBe('')
    expect(missing(c)).toMatch(/HTTPS/)
    await expect(p.save(c)).rejects.toThrow(/HTTPS/)
    using fetch = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Unexpected request'))
    await expect(p.listModels('shellm', c.connections.shellm)).rejects.toThrow(/HTTPS/)
    expect(fetch).not.toHaveBeenCalled()
    await p.save({ ...c, active: 'simulated' })
    expect(n.open().load().active).toBe('simulated')
  })

  it.each(['tab', 'encrypted'] as const)('binds the %s SheLLM key to the saved origin across reloads', async (keyStorage) => {
    const n = browser()
    const c = withKey(keyStorage)
    c.connections.shellm = { model: 'claude', apiKey: 'local-only', host: 'http://localhost:6200/v1/' }
    await n.open().save({ ...c, active: 'shellm' }, 'test phrase')
    const reload = async () => {
      const p = n.open()
      if (keyStorage === 'encrypted') await p.unlock('test phrase')
      return p.load().connections
    }
    expect((await reload()).shellm).toMatchObject({ host: 'http://localhost:6200', apiKey: 'local-only' })
    const saved = n.local.getItem('knotty:expert')!
    n.local.setItem('knotty:expert', saved.replace(':6200', ':6201'))
    const changed = await reload()
    expect(changed.shellm.apiKey).toBe('')
    expect(changed.anthropic.apiKey).toBe(KEY)
  })

  it('keeps a remote instance separate from other instances on the same domain', async () => {
    const n = browser()
    const c = withKey('tab')
    c.connections.shellm = { model: 'claude', apiKey: 'instance-key', host: 'https://example.org/first/v1' }
    await n.open().save({ ...c, active: 'shellm' })
    expect(n.open().load().connections.shellm.apiKey).toBe('instance-key')
    const saved = n.local.getItem('knotty:expert')!
    n.local.setItem('knotty:expert', saved.replace('/first', '/second'))
    const { connections } = n.open().load()
    expect(connections.shellm.apiKey).toBe('')
    expect(connections.anthropic.apiKey).toBe(KEY)
  })

  it('does not move a key when an address change is queued behind an unlock', async () => {
    const n = browser()
    const c = withKey('encrypted')
    c.connections.shellm = { ...c.connections.shellm, apiKey: 'local-only' }
    await n.open().save(c, 'test phrase')
    const p = n.open()
    const draft = p.load()
    const unlock = p.unlock('test phrase')
    const save = p.save({
      ...draft,
      connections: { ...draft.connections, shellm: { ...draft.connections.shellm, host: 'http://localhost:6200' } },
    })
    await Promise.all([unlock, save])
    expect(p.load().connections.shellm.apiKey).toBe('')
    expect(p.load().connections.anthropic.apiKey).toBe(KEY)
  })

  it('ignores stale tab keys after choosing memory or locking a vault in another tab', async () => {
    const n = browser()
    await n.open().save(withKey('memory'))
    n.tab.setItem('knotty:tab-keys', JSON.stringify({ anthropic: 'stale-key' }))
    expect(n.open().load().connections.anthropic.apiKey).toBe('')
    await n.open().save(withKey('tab'))
    await createVault(n.local, 1000).seal({ anthropic: 'vault-key' }, 'test phrase')
    const locked = n.open()
    expect(locked.vaultState()).toBe('locked')
    expect(locked.load().connections.anthropic.apiKey).toBe('')
    await locked.unlock('test phrase')
    expect(locked.load().connections.anthropic.apiKey).toBe('vault-key')
  })

  it('in memory: never writes the key and loses it on reload', async () => {
    const n = browser()
    await n.open().save(withKey('memory'))
    expect(n.local.dump() + n.tab.dump()).not.toContain(KEY)
    const reloaded = n.open()
    expect(reloaded.load().active).toBe('anthropic')
    expect(reloaded.load().connections.anthropic.apiKey).toBe('')
  })

  it('in the tab: survives a reload, never in localStorage', async () => {
    const n = browser()
    await n.open().save(withKey('tab'))
    expect(n.local.dump()).not.toContain(KEY)
    expect(n.open().load().connections.anthropic.apiKey).toBe(KEY)
  })

  it('encrypted: save, reload, unlock and forget', async () => {
    const n = browser()
    await n.open().save(withKey('encrypted'), 'frase larga y secreta')
    expect(n.local.dump()).not.toContain(KEY)

    const reloaded = n.open()
    expect(reloaded.vaultState()).toBe('locked')
    expect(reloaded.load().keyStorage).toBe('encrypted')
    expect(reloaded.load().connections.anthropic.apiKey).toBe('')
    await expect(reloaded.unlock('otra frase cualquiera')).rejects.toThrow('La frase no es correcta.')
    await reloaded.unlock('frase larga y secreta')
    expect(reloaded.vaultState()).toBe('open')
    expect(reloaded.load().connections.anthropic.apiKey).toBe(KEY)

    const change = reloaded.load()
    await reloaded.save({ ...change, connections: { ...change.connections, openai: { ...change.connections.openai, apiKey: 'sk-openai-9' } } })
    const again = n.open()
    await again.unlock('frase larga y secreta')
    expect(again.load().connections.openai.apiKey).toBe('sk-openai-9')

    again.forgetKeys()
    expect(n.open().vaultState()).toBe('none')
  })

  it('asks for a long enough passphrase and does not overwrite a locked vault', async () => {
    const n = browser()
    await expect(n.open().save(withKey('encrypted'), 'corta')).rejects.toThrow('al menos 8')
    await n.open().save(withKey('encrypted'), 'frase larga y secreta')
    const locked = n.open()
    await locked.save({ ...locked.load(), active: 'simulated' }, 'otra frase larga')
    const after = n.open()
    expect(after.load().active).toBe('simulated')
    await after.unlock('frase larga y secreta')
    expect(after.load().connections.anthropic.apiKey).toBe(KEY)
  })

  it('going from encrypted to memory deletes the vault', async () => {
    const n = browser()
    const p = n.open()
    await p.save(withKey('encrypted'), 'frase larga y secreta')
    await p.save(withKey('memory'))
    expect(n.open().vaultState()).toBe('none')
  })

  it('migrates the old remember-in-tab option', () => {
    const n = browser()
    n.local.setItem('despiece:v1:llm', JSON.stringify({ activo: 'openai', recordarEnPestana: true, conexiones: {} }))
    expect(n.open().load().keyStorage).toBe('tab')
  })

  it('reads what the version with Spanish fields saved', () => {
    const n = browser()
    n.local.setItem('despiece:v1:llm', JSON.stringify({ activo: 'shellm', guardado: 'pestana', conexiones: { shellm: { modelo: 'claude-x', apiKey: '', host: 'http://otra:6100' } } }))
    const config = n.open().load()
    expect(config).toMatchObject({ active: 'shellm', keyStorage: 'tab', connections: { shellm: { model: 'claude-x', host: 'http://otra:6100' } } })
    const other = browser()
    other.local.setItem('despiece:v1:llm', JSON.stringify({ activo: 'simulado', guardado: 'memoria', conexiones: {} }))
    expect(other.open().load()).toMatchObject({ active: 'simulated', keyStorage: 'memory' })
  })

  it.each([
    ['cut short', '{"v":2,"iterations":10,"salt'],
    ['with a salt that is not base64', JSON.stringify({ v: 2, iterations: 10, salt: '¡no!', iv: 'AAAA', data: 'AAAA' })],
    ['without its iterations', JSON.stringify({ v: 2, salt: 'AAAA', iv: 'AAAAAAAAAAAAAAAA', data: 'AAAAAAAAAAAAAAAAAAAAAAAA' })],
    ['with an empty iv', JSON.stringify({ v: 2, iterations: 10, salt: 'AAAA', iv: '', data: 'AAAAAAAAAAAAAAAAAAAAAAAA' })],
    ['as a bare value', '0'],
  ])('a stored vault that is damaged (%s) says so, in Spanish, and how to get out', async (_, damaged) => {
    const storage = memoryStorage()
    storage.setItem('knotty:vault', damaged)
    await expect(createVault(storage, 10).open('frase larga y secreta')).rejects.toThrow('Las llaves guardadas están dañadas: olvídalas y vuelve a ponerlas.')
  })

  it('a vault from a later version is told apart from a damaged one', async () => {
    const storage = memoryStorage()
    storage.setItem('knotty:vault', JSON.stringify({ v: 3, iterations: 10, salt: 'AAAA', iv: 'AAAA', data: 'AAAA' }))
    await expect(createVault(storage, 10).open('frase larga y secreta')).rejects.toThrow('Las llaves guardadas son de otra versión; olvídalas y vuelve a ponerlas.')
  })

  it('opens a vault sealed by the version with Spanish fields', async () => {
    const n = browser()
    await n.open().save(withKey('encrypted'), 'frase larga y secreta')
    // The older version kept it under its own key and with its fields in Spanish.
    const sealed = JSON.parse(n.local.getItem('knotty:vault')!)
    n.local.removeItem('knotty:vault')
    n.local.setItem('despiece:v1:boveda', JSON.stringify({ v: 1, iter: sealed.iterations, sal: sealed.salt, iv: sealed.iv, datos: sealed.data }))
    const reopened = n.open()
    await reopened.unlock('frase larga y secreta')
    expect(reopened.load().connections.anthropic.apiKey).toBe(KEY)
  })

  it('moves what the older version saved to the new keys, keys and vault included', async () => {
    const n = browser()
    await n.open().save(withKey('encrypted'), 'frase larga y secreta')
    for (const [key, older] of [['knotty:vault', 'despiece:v1:boveda'], ['knotty:expert', 'despiece:v1:llm']]) {
      n.local.setItem(older, n.local.getItem(key)!)
      n.local.removeItem(key)
    }
    const reopened = n.open()
    expect(reopened.vaultState()).toBe('locked')
    await reopened.unlock('frase larga y secreta')
    expect(reopened.load().connections.anthropic.apiKey).toBe(KEY)
    expect(n.local.getItem('despiece:v1:boveda')).toBeNull()
    expect(n.local.getItem('knotty:vault')).not.toBeNull()
  })

  it('notifies subscribers on save, unlock and forgetKeys, stops after unsubscribe, and keeps load() stable between changes', async () => {
    const n = browser()
    const p = n.open()
    const listener = vi.fn<() => void>()
    const unsubscribe = p.subscribe(listener)

    const initialRef = p.load()
    expect(p.load()).toBe(initialRef)

    await p.save(withKey('encrypted'), 'frase larga y secreta')
    expect(listener).toHaveBeenCalledTimes(1)
    const savedRef = p.load()
    expect(savedRef).not.toBe(initialRef)
    expect(p.load()).toBe(savedRef)

    const reopened = n.open()
    const reopenedListener = vi.fn<() => void>()
    const stopReopened = reopened.subscribe(reopenedListener)
    await reopened.unlock('frase larga y secreta')
    expect(reopenedListener).toHaveBeenCalledTimes(1)

    reopened.forgetKeys()
    expect(reopenedListener).toHaveBeenCalledTimes(2)

    stopReopened()
    await reopened.save(withKey('memory'))
    expect(reopenedListener).toHaveBeenCalledTimes(2)

    unsubscribe()
    await p.save(withKey('memory'))
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('does not notify or mutate state when save or unlock fails', async () => {
    const n = browser()
    const p = n.open()
    const listener = vi.fn<() => void>()
    p.subscribe(listener)
    const before = p.load()

    await expect(p.save(withKey('encrypted'), 'corta')).rejects.toThrow('al menos 8')
    expect(listener).not.toHaveBeenCalled()
    expect(p.load()).toBe(before)
    expect(p.vaultState()).toBe('none')

    const failingVault = {
      exists: () => false,
      seal: vi.fn<() => Promise<void>>(async () => {
        throw new Error('crypto failed')
      }),
      open: vi.fn<() => Promise<Record<string, string>>>(async () => ({})),
      forget: vi.fn<() => void>(),
    }
    const broken = createPreferences(memoryStorage(), memoryStorage(), failingVault)
    const brokenListener = vi.fn<() => void>()
    broken.subscribe(brokenListener)
    const brokenBefore = broken.load()

    await expect(broken.save(withKey('encrypted'), 'frase larga y secreta')).rejects.toThrow('crypto failed')
    expect(brokenListener).not.toHaveBeenCalled()
    expect(broken.load()).toBe(brokenBefore)
    expect(broken.vaultState()).toBe('none')

    await p.save(withKey('encrypted'), 'frase larga y secreta')
    const locked = n.open()
    const lockedListener = vi.fn<() => void>()
    locked.subscribe(lockedListener)
    const lockedBefore = locked.load()
    await expect(locked.unlock('frase equivocada')).rejects.toThrow('La frase no es correcta.')
    expect(lockedListener).not.toHaveBeenCalled()
    expect(locked.load()).toBe(lockedBefore)
    expect(locked.vaultState()).toBe('locked')
  })

  it('forgetKeys clears apiKey in memory, tab storage, persisted keyStorage and the vault', async () => {
    const n = browser()
    const p = n.open()
    await p.save({
      ...withKey('tab'),
      connections: {
        ...withKey('tab').connections,
        openai: { ...INITIAL_CONFIGURATION.connections.openai, apiKey: 'sk-openai-tab' },
      },
    })
    expect(n.tab.dump()).toContain(KEY)

    p.forgetKeys()
    expect(p.load().keyStorage).toBe('memory')
    expect(p.load().connections.anthropic.apiKey).toBe('')
    expect(p.load().connections.openai.apiKey).toBe('')
    expect(p.load().connections.shellm.apiKey).toBe('')
    expect(n.tab.dump()).not.toContain(KEY)
    expect(n.tab.dump()).not.toContain('sk-openai-tab')
    expect(n.open().load().keyStorage).toBe('memory')
    expect(n.open().load().connections.anthropic.apiKey).toBe('')
  })

  it('forgetKeys racing with an in-flight encrypted save does not resurrect keys or the vault', async () => {
    const local = memoryStorage()
    const tab = memoryStorage()
    let sealed = false
    let sealStarted!: () => void
    const sealReady = new Promise<void>((resolve) => {
      sealStarted = resolve
    })
    let resolveSeal!: () => void
    const deferredVault = {
      exists: () => sealed,
      seal: vi.fn<() => Promise<void>>(
        () =>
          new Promise<void>((resolve) => {
            sealStarted()
            resolveSeal = () => {
              sealed = true
              resolve()
            }
          }),
      ),
      open: vi.fn<() => Promise<Record<string, string>>>(async () => ({})),
      forget: vi.fn<() => void>(() => {
        sealed = false
      }),
    }
    const p = createPreferences(local, tab, deferredVault)
    const listener = vi.fn<() => void>()
    p.subscribe(listener)

    const pendingSave = p.save(withKey('encrypted'), 'frase larga y secreta')
    await sealReady
    p.forgetKeys()
    expect(listener).toHaveBeenCalledTimes(1)
    expect(p.vaultState()).toBe('none')

    resolveSeal()
    await pendingSave

    expect(deferredVault.forget).toHaveBeenCalledTimes(2)
    expect(p.vaultState()).toBe('none')
    expect(p.load().keyStorage).toBe('memory')
    expect(p.load().connections.anthropic.apiKey).toBe('')
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('forgetKeys racing with an in-flight unlock does not resurrect keys or reopen the vault', async () => {
    const local = memoryStorage()
    const tab = memoryStorage()
    await createPreferences(local, tab, createVault(local, 1000)).save(withKey('encrypted'), 'frase larga y secreta')

    const baseVault = createVault(local, 1000)
    const decrypted = await baseVault.open('frase larga y secreta')
    let openStarted!: () => void
    const openReady = new Promise<void>((resolve) => {
      openStarted = resolve
    })
    let resolveOpen!: () => void
    const deferredVault = {
      exists: () => baseVault.exists(),
      seal: baseVault.seal,
      open: vi.fn<typeof baseVault.open>(async () => {
        openStarted()
        await new Promise<void>((resolve) => {
          resolveOpen = resolve
        })
        return decrypted
      }),
      forget: vi.fn<typeof baseVault.forget>(() => baseVault.forget()),
    }
    const p = createPreferences(local, tab, deferredVault)
    const listener = vi.fn<() => void>()
    p.subscribe(listener)

    const pendingUnlock = p.unlock('frase larga y secreta')
    await openReady
    p.forgetKeys()
    expect(listener).toHaveBeenCalledTimes(1)
    expect(p.vaultState()).toBe('none')

    resolveOpen()
    await pendingUnlock

    expect(p.vaultState()).toBe('none')
    expect(baseVault.exists()).toBe(false)
    expect(p.load().keyStorage).toBe('memory')
    expect(p.load().connections.anthropic.apiKey).toBe('')
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('serializes save(encrypted) followed immediately by save(memory) without leaving an orphaned vault', async () => {
    const local = memoryStorage()
    const tab = memoryStorage()
    const baseVault = createVault(local, 1000)
    let sealStarted!: () => void
    const sealReady = new Promise<void>((resolve) => {
      sealStarted = resolve
    })
    let resolveSeal!: () => void
    const deferredVault = {
      exists: () => baseVault.exists(),
      seal: vi.fn<typeof baseVault.seal>(async (keys, phrase) => {
        sealStarted()
        await new Promise<void>((resolve) => {
          resolveSeal = resolve
        })
        await baseVault.seal(keys, phrase)
      }),
      open: baseVault.open,
      forget: vi.fn<typeof baseVault.forget>(() => baseVault.forget()),
    }
    const p = createPreferences(local, tab, deferredVault)

    const saveEncrypted = p.save(withKey('encrypted'), 'frase larga y secreta')
    const saveMemory = p.save(withKey('memory'))

    await sealReady
    resolveSeal()
    await Promise.all([saveEncrypted, saveMemory])

    expect(p.vaultState()).toBe('none')
    expect(baseVault.exists()).toBe(false)
    expect(p.load().keyStorage).toBe('memory')

    const reloaded = createPreferences(local, tab, createVault(local, 1000))
    expect(reloaded.vaultState()).toBe('none')
    expect(reloaded.load().keyStorage).toBe('memory')
  })

  it('serializes save(encrypted) followed immediately by save(tab) without leaving an orphaned vault', async () => {
    const local = memoryStorage()
    const tab = memoryStorage()
    const baseVault = createVault(local, 1000)
    let sealStarted!: () => void
    const sealReady = new Promise<void>((resolve) => {
      sealStarted = resolve
    })
    let resolveSeal!: () => void
    const deferredVault = {
      exists: () => baseVault.exists(),
      seal: vi.fn<typeof baseVault.seal>(async (keys, phrase) => {
        sealStarted()
        await new Promise<void>((resolve) => {
          resolveSeal = resolve
        })
        await baseVault.seal(keys, phrase)
      }),
      open: baseVault.open,
      forget: vi.fn<typeof baseVault.forget>(() => baseVault.forget()),
    }
    const p = createPreferences(local, tab, deferredVault)

    const saveEncrypted = p.save(withKey('encrypted'), 'frase larga y secreta')
    const saveTab = p.save(withKey('tab'))

    await sealReady
    resolveSeal()
    await Promise.all([saveEncrypted, saveTab])

    expect(p.vaultState()).toBe('none')
    expect(baseVault.exists()).toBe(false)
    expect(p.load().keyStorage).toBe('tab')

    const reloaded = createPreferences(local, tab, createVault(local, 1000))
    expect(reloaded.vaultState()).toBe('none')
    expect(reloaded.load().keyStorage).toBe('tab')
    expect(reloaded.load().connections.anthropic.apiKey).toBe(KEY)
  })

  it('serializes unlock followed immediately by save(encrypted) so the vault stays open and re-seals', async () => {
    const local = memoryStorage()
    const tab = memoryStorage()
    await createPreferences(local, tab, createVault(local, 1000)).save(withKey('encrypted'), 'frase larga y secreta')

    const baseVault = createVault(local, 1000)
    let openStarted!: () => void
    const openReady = new Promise<void>((resolve) => {
      openStarted = resolve
    })
    let resolveOpen!: () => void
    const deferredVault = {
      exists: () => baseVault.exists(),
      seal: baseVault.seal,
      open: vi.fn<typeof baseVault.open>(async (phrase) => {
        openStarted()
        await new Promise<void>((resolve) => {
          resolveOpen = resolve
        })
        return baseVault.open(phrase)
      }),
      forget: baseVault.forget,
    }
    const p = createPreferences(local, tab, deferredVault)
    expect(p.vaultState()).toBe('locked')

    const updated: LLMConfiguration = {
      ...withKey('encrypted'),
      connections: {
        ...withKey('encrypted').connections,
        openai: { ...INITIAL_CONFIGURATION.connections.openai, apiKey: 'sk-openai-after-unlock' },
      },
    }
    const pendingUnlock = p.unlock('frase larga y secreta')
    const pendingSave = p.save(updated)

    await openReady
    resolveOpen()
    await Promise.all([pendingUnlock, pendingSave])

    expect(p.vaultState()).toBe('open')
    expect(p.load().connections.openai.apiKey).toBe('sk-openai-after-unlock')

    const reloaded = createPreferences(local, tab, createVault(local, 1000))
    await reloaded.unlock('frase larga y secreta')
    expect(reloaded.load().connections.openai.apiKey).toBe('sk-openai-after-unlock')
  })

  it('serializes unlock followed immediately by save(memory) so the vault ends forgotten', async () => {
    const local = memoryStorage()
    const tab = memoryStorage()
    await createPreferences(local, tab, createVault(local, 1000)).save(withKey('encrypted'), 'frase larga y secreta')

    const baseVault = createVault(local, 1000)
    let openStarted!: () => void
    const openReady = new Promise<void>((resolve) => {
      openStarted = resolve
    })
    let resolveOpen!: () => void
    const deferredVault = {
      exists: () => baseVault.exists(),
      seal: baseVault.seal,
      open: vi.fn<typeof baseVault.open>(async (phrase) => {
        openStarted()
        await new Promise<void>((resolve) => {
          resolveOpen = resolve
        })
        return baseVault.open(phrase)
      }),
      forget: baseVault.forget,
    }
    const p = createPreferences(local, tab, deferredVault)
    expect(p.vaultState()).toBe('locked')

    const pendingUnlock = p.unlock('frase larga y secreta')
    const pendingSave = p.save(withKey('memory'))

    await openReady
    resolveOpen()
    await Promise.all([pendingUnlock, pendingSave])

    expect(p.vaultState()).toBe('none')
    expect(baseVault.exists()).toBe(false)
    expect(p.load().keyStorage).toBe('memory')

    const reloaded = createPreferences(local, tab, createVault(local, 1000))
    expect(reloaded.vaultState()).toBe('none')
    expect(reloaded.load().keyStorage).toBe('memory')
  })

  it('still clears tab keys when localStorage.setItem throws during save', async () => {
    const local = memoryStorage()
    const tab = memoryStorage()
    const p = createPreferences(local, tab, createVault(local, 1000))
    await p.save(withKey('tab'))
    expect(tab.dump()).toContain(KEY)

    const throwingLocal: Storage = {
      ...local,
      setItem: () => {
        throw new DOMException('full', 'QuotaExceededError')
      },
    }
    const p2 = createPreferences(throwingLocal, tab, createVault(local, 1000))
    await p2.save(withKey('memory'))
    expect(tab.dump()).not.toContain(KEY)
  })

  it('isolates subscriber errors inside notify so remaining listeners still run', async () => {
    const n = browser()
    const p = n.open()
    const second = vi.fn<() => void>()
    p.subscribe(() => {
      throw new Error('listener boom')
    })
    p.subscribe(second)

    await p.save(withKey('memory'))
    expect(second).toHaveBeenCalledTimes(1)
  })

  it('preserves unlocked keys when a pre-unlock save with empty keys runs after unlock', async () => {
    const local = memoryStorage()
    const tab = memoryStorage()
    await createPreferences(local, tab, createVault(local, 1000)).save(withKey('encrypted'), 'frase larga y secreta')

    const baseVault = createVault(local, 1000)
    let openStarted!: () => void
    const openReady = new Promise<void>((resolve) => {
      openStarted = resolve
    })
    let resolveOpen!: () => void
    const deferredVault = {
      exists: () => baseVault.exists(),
      seal: baseVault.seal,
      open: vi.fn<typeof baseVault.open>(async (phrase) => {
        openStarted()
        await new Promise<void>((resolve) => {
          resolveOpen = resolve
        })
        return baseVault.open(phrase)
      }),
      forget: baseVault.forget,
    }
    const p = createPreferences(local, tab, deferredVault)
    expect(p.vaultState()).toBe('locked')
    expect(p.load().connections.anthropic.apiKey).toBe('')

    const pendingUnlock = p.unlock('frase larga y secreta')
    const pendingSave = p.save({ ...p.load(), active: 'simulated' })

    await openReady
    resolveOpen()
    await Promise.all([pendingUnlock, pendingSave])

    expect(p.vaultState()).toBe('open')
    expect(p.load().active).toBe('simulated')
    expect(p.load().connections.anthropic.apiKey).toBe(KEY)

    const reloaded = createPreferences(local, tab, createVault(local, 1000))
    expect(reloaded.load().active).toBe('simulated')
    await reloaded.unlock('frase larga y secreta')
    expect(reloaded.load().connections.anthropic.apiKey).toBe(KEY)
  })

  it('merges a pre-unlock partial key save with unlocked keys instead of wiping other providers', async () => {
    const local = memoryStorage()
    const tab = memoryStorage()
    await createPreferences(local, tab, createVault(local, 1000)).save(withKey('encrypted'), 'frase larga y secreta')

    const baseVault = createVault(local, 1000)
    let openStarted!: () => void
    const openReady = new Promise<void>((resolve) => {
      openStarted = resolve
    })
    let resolveOpen!: () => void
    const deferredVault = {
      exists: () => baseVault.exists(),
      seal: baseVault.seal,
      open: vi.fn<typeof baseVault.open>(async (phrase) => {
        openStarted()
        await new Promise<void>((resolve) => {
          resolveOpen = resolve
        })
        return baseVault.open(phrase)
      }),
      forget: baseVault.forget,
    }
    const p = createPreferences(local, tab, deferredVault)
    expect(p.vaultState()).toBe('locked')

    const lockedSnapshot = p.load()
    const pendingUnlock = p.unlock('frase larga y secreta')
    const pendingSave = p.save({
      ...lockedSnapshot,
      connections: {
        ...lockedSnapshot.connections,
        openai: { ...lockedSnapshot.connections.openai, apiKey: 'sk-openai-partial' },
      },
    })

    await openReady
    resolveOpen()
    await Promise.all([pendingUnlock, pendingSave])

    expect(p.vaultState()).toBe('open')
    expect(p.load().connections.anthropic.apiKey).toBe(KEY)
    expect(p.load().connections.openai.apiKey).toBe('sk-openai-partial')

    const reloaded = createPreferences(local, tab, createVault(local, 1000))
    await reloaded.unlock('frase larga y secreta')
    expect(reloaded.load().connections.anthropic.apiKey).toBe(KEY)
    expect(reloaded.load().connections.openai.apiKey).toBe('sk-openai-partial')
  })

  it('ignores unlock when no vault exists and does not leak a passphrase', async () => {
    const n = browser()
    const p = n.open()
    const listener = vi.fn<() => void>()
    p.subscribe(listener)

    expect(p.vaultState()).toBe('none')
    await p.unlock('frase larga y secreta')
    expect(p.vaultState()).toBe('none')
    expect(p.load().keyStorage).toBe('memory')
    expect(listener).not.toHaveBeenCalled()
    await expect(p.save(withKey('encrypted'))).rejects.toThrow('al menos 8')
    expect(p.vaultState()).toBe('none')

    // Also when queued right after switching from encrypted to memory.
    await p.save(withKey('encrypted'), 'frase larga y secreta')
    expect(p.vaultState()).toBe('open')
    const pendingMemory = p.save(withKey('memory'))
    const pendingUnlock = p.unlock('otra frase larga')
    await Promise.all([pendingMemory, pendingUnlock])

    expect(p.vaultState()).toBe('none')
    expect(p.load().keyStorage).toBe('memory')
    await expect(p.save(withKey('encrypted'))).rejects.toThrow('al menos 8')
    expect(p.vaultState()).toBe('none')
  })

  it('recovers the operation queue after a concurrent unlock or save rejection', async () => {
    const n = browser()
    await n.open().save(withKey('encrypted'), 'frase larga y secreta')
    const p = n.open()

    const badUnlock = p.unlock('frase equivocada')
    const goodUnlock = p.unlock('frase larga y secreta')
    await expect(badUnlock).rejects.toThrow('La frase no es correcta.')
    await goodUnlock
    expect(p.vaultState()).toBe('open')
    expect(p.load().connections.anthropic.apiKey).toBe(KEY)

    const failingVault = {
      exists: () => false,
      seal: vi.fn<() => Promise<void>>(async () => {
        throw new Error('seal failed')
      }),
      open: vi.fn<() => Promise<Record<string, string>>>(async () => ({})),
      forget: vi.fn<() => void>(),
    }
    const p2 = createPreferences(memoryStorage(), memoryStorage(), failingVault)
    const badSave = p2.save(withKey('encrypted'), 'frase larga y secreta')
    const goodSave = p2.save(withKey('memory'))
    await expect(badSave).rejects.toThrow('seal failed')
    await goodSave
    expect(p2.load().active).toBe('anthropic')
    expect(p2.load().keyStorage).toBe('memory')
  })
})
