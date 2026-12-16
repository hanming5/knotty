import { IDBFactory, IDBObjectStore } from 'fake-indexeddb'
import { afterEach, describe, expect, it, vi } from 'vitest'
import savedV1 from '../../domain/session/state-v1.fixture.json'
import { savedState } from '../../domain/session/state.fixture'
import { currentDesign, type DesignState } from '../../domain/session/state'
import { LIBRARY_PLACES } from '../../ports/DesignLibrary'
import { createIndexedRepository, DATABASE, DESIGNS, META } from './indexedDb'
import { noLibrary, OPEN_PLACE, PLACE_STATES, PLACES } from './library'
import { KEYS } from '../storedKey'

function storage(): Storage {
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
  }
}

const named = (name: string, versions = 1): DesignState => {
  const state = savedState(versions)
  return { ...state, versions: state.versions.map((v) => ({ ...v, design: { ...v.design, name } })) }
}

const start = (factory: IDBFactory, now = '2026-10-13T10:00:00.000Z') => createIndexedRepository({ factory, storage: storage(), now: () => now, page: null })

afterEach(() => vi.restoreAllMocks())

describe('the places of the library', () => {
  it('starts with five empty places and an open design that belongs to none', async () => {
    const { library } = await start(new IDBFactory())
    expect(library.available).toBe(true)
    expect(library.places()).toEqual(Array.from({ length: LIBRARY_PLACES }, () => null))
    expect(library.current()).toEqual({ place: null, saved: false })
  })

  it('keeps the open design in a place under a name, and still there after a restart', async () => {
    const factory = new IDBFactory()
    const repo = await start(factory)
    repo.save(named('Librero'))
    expect(await repo.library.saveTo(2, 'El del estudio')).toBe(true)
    expect(repo.library.places()[1]).toEqual({ place: 2, name: 'El del estudio', savedAt: '2026-10-13T10:00:00.000Z', design: currentDesign(named('Librero')) })
    expect(repo.library.current()).toEqual({ place: 2, saved: true })
    await repo.settled()

    const again = await start(factory)
    expect(again.library.places()[1]?.name).toBe('El del estudio')
    expect(again.library.current()).toEqual({ place: 2, saved: true })
    expect(await again.library.read(2)).toEqual(named('Librero'))
  })

  it('keeps the ficha a design came from with its place, also after a restart', async () => {
    const factory = new IDBFactory()
    const repo = await start(factory)
    repo.save({ ...named('Librero'), ficha: { code: 'KC-LIB-03', version: 3 } })
    expect(await repo.library.saveTo(1, 'Mi librero')).toBe(true)
    await repo.settled()
    expect((await start(factory)).library.places()[0]?.ficha).toBe('KC-LIB-03')
  })

  it('knows the place no longer holds the open design once it changes, also after a restart', async () => {
    const factory = new IDBFactory()
    const repo = await start(factory)
    const first = named('Librero')
    repo.save(first)
    await repo.library.saveTo(1, 'Librero')
    repo.save(first)
    expect(repo.library.current().saved).toBe(true)
    repo.save(named('Librero', 2))
    expect(repo.library.current()).toEqual({ place: 1, saved: false })
    await repo.settled()

    const again = await start(factory)
    expect(again.library.current()).toEqual({ place: 1, saved: false })
    expect((await again.library.read(1))?.versions).toHaveLength(1)
    expect(again.load()?.versions).toHaveLength(2)
  })

  it('opens a place as the open design, leaving the place as it was', async () => {
    const factory = new IDBFactory()
    const repo = await start(factory)
    repo.save(named('Librero'))
    await repo.library.saveTo(1, 'Librero')
    repo.save(named('Mesa'))
    repo.library.detach()
    await repo.library.saveTo(3, 'Mesa')

    expect(await repo.library.open(1)).toEqual(named('Librero'))
    expect(repo.load()).toEqual(named('Librero'))
    expect(repo.library.current()).toEqual({ place: 1, saved: true })
    await repo.settled()
    const again = await start(factory)
    expect(currentDesign(again.load()!).name).toBe('Librero')
    expect(again.library.current()).toEqual({ place: 1, saved: true })
    expect((await again.library.read(3)) && currentDesign((await again.library.read(3))!).name).toBe('Mesa')
  })

  it('still holds the open design in its place when the page was hidden in the middle of a write and left a copy behind', async () => {
    const factory = new IDBFactory()
    const local = storage()
    const page = new EventTarget()
    const repo = await createIndexedRepository({ factory, storage: local, page })
    repo.save(named('Librero'))
    await repo.library.saveTo(1, 'Librero')
    await repo.library.open(1)
    page.dispatchEvent(new Event('pagehide'))
    const left = storage()
    left.setItem(KEYS.design[0], local.getItem(KEYS.design[0])!)
    await repo.settled()

    const again = await createIndexedRepository({ factory, storage: left, page: null })
    expect(again.library.current()).toEqual({ place: 1, saved: true })
    await again.settled()
    expect(again.library.current()).toEqual({ place: 1, saved: true })
  })

  it('does not take another design for the one a place holds', async () => {
    const repo = await start(new IDBFactory())
    repo.save(named('Librero'))
    await repo.library.saveTo(1, 'Librero')
    repo.save(named('Mesa'))
    repo.library.detach()
    expect(repo.library.current()).toEqual({ place: null, saved: false })
    expect(repo.library.places()[0]?.design.name).toBe('Librero')
  })

  it('forgets the place when the open design is thrown away, and keeps what the place holds', async () => {
    const repo = await start(new IDBFactory())
    repo.save(named('Librero'))
    await repo.library.saveTo(4, 'Librero')
    repo.clear()
    expect(repo.library.current()).toEqual({ place: null, saved: false })
    expect(await repo.library.read(4)).toEqual(named('Librero'))
  })

  it('renames and removes a place, and neither comes back after a restart', async () => {
    const factory = new IDBFactory()
    const repo = await start(factory)
    repo.save(named('Librero'))
    await repo.library.saveTo(1, 'Librero')
    await repo.library.saveTo(2, 'Copia')
    expect(await repo.library.rename(1, 'El bueno')).toBe(true)
    expect(await repo.library.remove(2)).toBe(true)
    expect(repo.library.current()).toEqual({ place: null, saved: false })
    expect(repo.load()).toEqual(named('Librero'))
    await repo.settled()

    const again = await start(factory)
    expect(again.library.places().map((p) => p?.name ?? null)).toEqual(['El bueno', null, null, null, null])
    expect(again.library.current()).toEqual({ place: null, saved: false })
    expect(await again.library.read(2)).toBeNull()
  })

  it('replaces what a place held', async () => {
    const repo = await start(new IDBFactory())
    repo.save(named('Librero'))
    await repo.library.saveTo(1, 'Librero')
    repo.save(named('Mesa'))
    repo.library.detach()
    await repo.library.saveTo(1, 'Mesa')
    expect(repo.library.places()[0]?.name).toBe('Mesa')
    expect(currentDesign((await repo.library.read(1))!).name).toBe('Mesa')
  })

  it('says so when there was no room, and the place stays as it was', async () => {
    const repo = await start(new IDBFactory())
    repo.save(named('Librero'))
    await repo.library.saveTo(1, 'Librero')
    repo.save(named('Mesa'))
    repo.library.detach()
    const put = IDBObjectStore.prototype.put
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, value, key) {
      if (this.name === PLACE_STATES) throw new DOMException('full', 'QuotaExceededError')
      return put.call(this, value, key)
    })
    expect(await repo.library.saveTo(1, 'Mesa')).toBe(false)
    expect(repo.library.places()[0]?.name).toBe('Librero')
    expect(repo.library.current()).toEqual({ place: null, saved: false })
  })

  it('refuses a place that does not exist and saving with nothing open', async () => {
    const repo = await start(new IDBFactory())
    expect(await repo.library.saveTo(1, 'Nada')).toBe(false)
    repo.save(named('Librero'))
    expect(await repo.library.saveTo(0, 'x')).toBe(false)
    expect(await repo.library.saveTo(6, 'x')).toBe(false)
    expect(await repo.library.open(3)).toBeNull()
    expect(repo.load()).toEqual(named('Librero'))
  })

  it('gains its places over a database made before there were any, keeping the open design', async () => {
    const factory = new IDBFactory()
    await new Promise<void>((resolve, reject) => {
      const request = factory.open(DATABASE, 1)
      request.onupgradeneeded = () => {
        request.result.createObjectStore(DESIGNS, { keyPath: 'id' }).put({ id: 'a', name: 'Librero', updatedAt: '', state: named('Librero') })
        request.result.createObjectStore(META).put('a', 'open')
      }
      request.onsuccess = () => (request.result.close(), resolve())
      request.onerror = () => reject(request.error)
    })
    const repo = await start(factory)
    expect(repo.load()).toEqual(named('Librero'))
    expect(await repo.library.saveTo(5, 'Librero')).toBe(true)
  })

  it('offers no places where there is no database', async () => {
    const repo = await createIndexedRepository({ factory: null, storage: storage(), page: null })
    expect(repo.library).toBe(noLibrary)
    expect(repo.library.available).toBe(false)
    expect(repo.library.places()).toBe(repo.library.places())
    expect(repo.library.current()).toBe(repo.library.current())
    repo.save(named('Librero'))
    expect(await repo.library.saveTo(1, 'Librero')).toBe(false)
    expect(await repo.library.rename(1, 'Otro')).toBe(false)
    expect(await repo.library.remove(1)).toBe(false)
    expect(repo.library.current()).toEqual({ place: null, saved: false })
  })

  it('notifies subscribers on every state change and keeps snapshots referentially stable between changes', async () => {
    const repo = await start(new IDBFactory())
    const listener = vi.fn<() => void>()
    const unsubscribe = repo.library.subscribe(listener)

    const p0 = repo.library.places()
    const c0 = repo.library.current()
    expect(repo.library.places()).toBe(p0)
    expect(repo.library.current()).toBe(c0)

    repo.save(named('Librero'))
    expect(await repo.library.saveTo(1, 'Librero')).toBe(true)
    expect(listener).toHaveBeenCalledTimes(1)
    const p1 = repo.library.places()
    const c1 = repo.library.current()
    expect(p1).not.toBe(p0)
    expect(c1).not.toBe(c0)
    expect(repo.library.places()).toBe(p1)
    expect(repo.library.current()).toBe(c1)

    expect(await repo.library.rename(1, 'Renombrado')).toBe(true)
    expect(listener).toHaveBeenCalledTimes(2)
    expect(repo.library.places()).not.toBe(p1)

    repo.save(named('Librero', 2))
    expect(listener).toHaveBeenCalledTimes(3)
    expect(repo.library.current()).toEqual({ place: 1, saved: false })

    repo.library.detach()
    expect(listener).toHaveBeenCalledTimes(4)
    expect(repo.library.current()).toEqual({ place: null, saved: false })

    expect(await repo.library.open(1)).not.toBeNull()
    expect(listener).toHaveBeenCalledTimes(5)

    expect(await repo.library.remove(1)).toBe(true)
    expect(listener).toHaveBeenCalledTimes(6)

    unsubscribe()
    repo.save(named('Otro'))
    expect(await repo.library.saveTo(2, 'Otro')).toBe(true)
    expect(listener).toHaveBeenCalledTimes(6)
  })

  it('skips corrupt summaries on startup when no valid placeState exists and resets openPlace when it pointed to one', async () => {
    const factory = new IDBFactory()
    const repo = await start(factory)
    repo.save(named('Librero'))
    await repo.library.saveTo(1, 'Librero')
    await repo.settled()

    await new Promise<void>((resolve, reject) => {
      const req = factory.open(DATABASE, 2)
      req.onsuccess = () => {
        const db = req.result
        const tx = db.transaction([PLACES, PLACE_STATES, META], 'readwrite')
        tx.objectStore(PLACES).put({ place: 1, name: 'Corrupto', savedAt: '2026-10-13T10:00:00.000Z', design: { broken: true } }, 1)
        tx.objectStore(PLACE_STATES).delete(1)
        tx.objectStore(META).put({ place: 1, saved: true }, OPEN_PLACE)
        tx.oncomplete = () => {
          db.close()
          resolve()
        }
        tx.onabort = () => {
          db.close()
          reject(tx.error)
        }
      }
      req.onerror = () => reject(req.error)
    })

    const again = await start(factory)
    expect(again.library.places()[0]).toBeNull()
    expect(again.library.current()).toEqual({ place: null, saved: false })
  })

  it('recovers corrupt summaries from valid placeStates, keeps openPlace intact, and heals PLACES in IndexedDB', async () => {
    const factory = new IDBFactory()
    const repo = await start(factory)
    repo.save(named('Librero'))
    await repo.library.saveTo(1, 'Mi librero')
    repo.save(named('Mesa'))
    repo.library.detach()
    await repo.library.saveTo(2, 'Mesa del taller')
    await repo.library.open(1)
    await repo.settled()

    // Corrupt slot 1 summary (keeping custom name) and wipe slot 2 summary name (should fall back to design.name).
    await new Promise<void>((resolve, reject) => {
      const req = factory.open(DATABASE, 2)
      req.onsuccess = () => {
        const db = req.result
        const tx = db.transaction([PLACES, META], 'readwrite')
        tx.objectStore(PLACES).put({ place: 1, name: 'Mi librero', savedAt: '2026-10-13T10:00:00.000Z', design: { broken: true } }, 1)
        tx.objectStore(PLACES).put({ place: 2, name: '', savedAt: '2026-10-13T10:00:00.000Z', design: { broken: true } }, 2)
        tx.objectStore(META).put({ place: 1, saved: true }, OPEN_PLACE)
        tx.oncomplete = () => {
          db.close()
          resolve()
        }
        tx.onabort = () => {
          db.close()
          reject(tx.error)
        }
      }
      req.onerror = () => reject(req.error)
    })

    const recovered = await start(factory)
    expect(recovered.library.places()[0]).toMatchObject({
      place: 1,
      name: 'Mi librero',
      design: currentDesign(named('Librero')),
    })
    expect(recovered.library.places()[1]).toMatchObject({
      place: 2,
      name: 'Mesa',
      design: currentDesign(named('Mesa')),
    })
    expect(recovered.library.current()).toEqual({ place: 1, saved: true })
    await recovered.settled()

    // Verify PLACES was healed in IndexedDB and PLACE_STATES remained intact.
    const rawPlaces = await new Promise<unknown[]>((resolve, reject) => {
      const req = factory.open(DATABASE, 2)
      req.onsuccess = () => {
        const db = req.result
        const tx = db.transaction([PLACES], 'readonly')
        const getAll = tx.objectStore(PLACES).getAll()
        tx.oncomplete = () => {
          db.close()
          resolve(getAll.result)
        }
        tx.onabort = () => {
          db.close()
          reject(tx.error)
        }
      }
      req.onerror = () => reject(req.error)
    })
    expect(rawPlaces).toHaveLength(2)
    expect(rawPlaces[0]).toMatchObject({ place: 1, name: 'Mi librero', design: currentDesign(named('Librero')) })
    expect(rawPlaces[1]).toMatchObject({ place: 2, name: 'Mesa', design: currentDesign(named('Mesa')) })
    expect(await recovered.library.read(1)).toEqual(named('Librero'))
    expect(await recovered.library.read(2)).toEqual(named('Mesa'))
  })

  it('migrates legacy design summaries on startup', async () => {
    const factory = new IDBFactory()
    const repo = await start(factory)
    await repo.settled()

    const legacyDesign = savedV1.versiones.find((v) => v.n === savedV1.actual)!.diseno
    await new Promise<void>((resolve, reject) => {
      const req = factory.open(DATABASE, 2)
      req.onsuccess = () => {
        const db = req.result
        const tx = db.transaction([PLACES], 'readwrite')
        tx.objectStore(PLACES).put({ place: 3, name: 'Antiguo', savedAt: '2026-10-13T10:00:00.000Z', design: legacyDesign }, 3)
        tx.oncomplete = () => {
          db.close()
          resolve()
        }
        tx.onabort = () => {
          db.close()
          reject(tx.error)
        }
      }
      req.onerror = () => reject(req.error)
    })

    const again = await start(factory)
    const migrated = again.library.places()[2]
    expect(migrated).not.toBeNull()
    expect(migrated?.name).toBe('Antiguo')
    expect(migrated?.design.schema).toBe(1)
    expect(migrated?.design.pieces.length).toBe(legacyDesign.piezas.length)
    expect(JSON.stringify(migrated?.design)).not.toContain('mueble.')
  })

  it('returns false without mutating memory or notifying subscribers when rename, remove or saveTo fail', async () => {
    const repo = await start(new IDBFactory())
    repo.save(named('Librero'))
    await repo.library.saveTo(1, 'Librero')

    const listener = vi.fn<() => void>()
    repo.library.subscribe(listener)
    const placesBefore = repo.library.places()
    const currentBefore = repo.library.current()

    const origPut = IDBObjectStore.prototype.put
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, value, key) {
      if (this.name === PLACES) throw new DOMException('full', 'QuotaExceededError')
      return origPut.call(this, value, key)
    })
    expect(await repo.library.rename(1, 'Nuevo')).toBe(false)
    expect(repo.library.places()).toBe(placesBefore)
    expect(repo.library.places()[0]?.name).toBe('Librero')
    expect(listener).not.toHaveBeenCalled()

    expect(await repo.library.saveTo(2, 'Otro')).toBe(false)
    expect(repo.library.places()).toBe(placesBefore)
    expect(repo.library.current()).toBe(currentBefore)
    expect(listener).not.toHaveBeenCalled()
    vi.restoreAllMocks()

    const origDelete = IDBObjectStore.prototype.delete
    vi.spyOn(IDBObjectStore.prototype, 'delete').mockImplementation(function (this: IDBObjectStore, key) {
      if (this.name === PLACE_STATES) throw new DOMException('abort', 'AbortError')
      return origDelete.call(this, key)
    })
    expect(await repo.library.remove(1)).toBe(false)
    expect(repo.library.places()).toBe(placesBefore)
    expect(repo.library.places()[0]?.name).toBe('Librero')
    expect(repo.library.current()).toBe(currentBefore)
    expect(listener).not.toHaveBeenCalled()
  })

  it('survives corrupt summaries with prototype keys or cyclic refs without degrading other valid places', async () => {
    const factory = new IDBFactory()
    const repo = await start(factory)
    repo.save(named('Librero'))
    await repo.library.saveTo(2, 'Bueno')
    await repo.settled()

    const cyclicDesign: Record<string, unknown> = { constructor: 'bad', toString: 'bad', esquema: 1 }
    cyclicDesign.self = cyclicDesign

    await new Promise<void>((resolve, reject) => {
      const req = factory.open(DATABASE, 2)
      req.onsuccess = () => {
        const db = req.result
        const tx = db.transaction([PLACES], 'readwrite')
        tx.objectStore(PLACES).put({ place: 1, name: 'Ciclico', savedAt: '2026-10-13T10:00:00.000Z', design: cyclicDesign }, 1)
        tx.oncomplete = () => {
          db.close()
          resolve()
        }
        tx.onabort = () => {
          db.close()
          reject(tx.error)
        }
      }
      req.onerror = () => reject(req.error)
    })

    const again = await start(factory)
    expect(again.library.available).toBe(true)
    expect(again.library.places()[0]).toBeNull()
    expect(again.library.places()[1]?.name).toBe('Bueno')
  })

  it('does not hijack current or meta.openPlace when detach or clear runs while saveTo is queued or in flight', async () => {
    const factory = new IDBFactory()
    const repo = await start(factory)

    // Case 1: clear() runs while saveTo is queued.
    repo.save(named('Librero'))
    const queuedSave = repo.library.saveTo(1, 'Librero')
    repo.clear()
    expect(await queuedSave).toBe(true)
    expect(repo.library.places()[0]?.name).toBe('Librero')
    expect(repo.library.current()).toEqual({ place: null, saved: false })
    await repo.settled()

    const afterClear = await start(factory)
    expect(afterClear.library.places()[0]?.name).toBe('Librero')
    expect(afterClear.library.current()).toEqual({ place: null, saved: false })

    // Case 2: detach() runs mid-transaction while saveTo is in flight.
    afterClear.save(named('Mesa'))
    const origPut = IDBObjectStore.prototype.put
    let detachedInFlight = false
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, value, key) {
      const res = origPut.call(this, value, key)
      if (this.name === PLACE_STATES && !detachedInFlight) {
        detachedInFlight = true
        afterClear.library.detach()
      }
      return res
    })
    expect(await afterClear.library.saveTo(2, 'Mesa')).toBe(true)
    vi.restoreAllMocks()
    expect(detachedInFlight).toBe(true)
    expect(afterClear.library.places()[1]?.name).toBe('Mesa')
    expect(afterClear.library.current()).toEqual({ place: null, saved: false })
    await afterClear.settled()

    const afterDetach = await start(factory)
    expect(afterDetach.library.places()[1]?.name).toBe('Mesa')
    expect(afterDetach.library.current()).toEqual({ place: null, saved: false })
  })

  it('isolates throwing subscribers so operations succeed, other listeners run, and point() persists openPlace', async () => {
    const factory = new IDBFactory()
    const repo = await start(factory)
    const healthy = vi.fn<() => void>()
    repo.library.subscribe(() => {
      throw new Error('subscriber boom')
    })
    repo.library.subscribe(healthy)

    repo.save(named('Librero'))
    expect(await repo.library.saveTo(1, 'Librero')).toBe(true)
    expect(healthy).toHaveBeenCalledTimes(1)

    expect(await repo.library.rename(1, 'Renombrado')).toBe(true)
    expect(healthy).toHaveBeenCalledTimes(2)

    repo.library.detach()
    expect(healthy).toHaveBeenCalledTimes(3)
    expect(repo.library.current()).toEqual({ place: null, saved: false })
    await repo.settled()

    const afterDetach = await start(factory)
    expect(afterDetach.library.current()).toEqual({ place: null, saved: false })

    expect(await repo.library.open(1)).not.toBeNull()
    expect(healthy).toHaveBeenCalledTimes(4)
    await repo.settled()

    const afterOpen = await start(factory)
    expect(afterOpen.library.current()).toEqual({ place: 1, saved: true })

    expect(await repo.library.remove(1)).toBe(true)
    expect(healthy).toHaveBeenCalledTimes(5)
  })
})
