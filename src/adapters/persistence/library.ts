// The places where the person keeps designs, in the same database as the open one. A place is two records, so showing
// the five never loads a whole session: what the list draws in `places`, the session itself in `placeStates`.

import { Design } from '../../domain/design/schema'
import { migrateDesign, migrateState } from '../../domain/session/migrate'
import { currentDesign, currentVersion, DesignState } from '../../domain/session/state'
import { LIBRARY_PLACES, type DesignLibrary, type SavedDesign } from '../../ports/DesignLibrary'

export const PLACES = 'places'
export const PLACE_STATES = 'placeStates'
/** In `meta`: which place the open design belongs to and whether that place holds it as it is. */
export const OPEN_PLACE = 'openPlace'

type Current = { place: number | null; saved: boolean }
const NOWHERE: Current = { place: null, saved: false }

const EMPTY = (): (SavedDesign | null)[] => Array.from({ length: LIBRARY_PLACES }, () => null)
const NO_PLACES: readonly (SavedDesign | null)[] = Object.freeze(EMPTY())

/** Where there is no database: nothing can be kept beside the open design. */
export const noLibrary: DesignLibrary = {
  available: false,
  places: () => NO_PLACES,
  current: () => NOWHERE,
  subscribe: () => () => {},
  detach: () => {},
  saveTo: async () => false,
  rename: async () => false,
  remove: async () => false,
  read: async () => null,
  open: async () => null,
}

export function createPlaceStores(db: IDBDatabase) {
  for (const name of [PLACES, PLACE_STATES]) if (!db.objectStoreNames.contains(name)) db.createObjectStore(name)
}

function transact<T>(db: IDBDatabase, mode: IDBTransactionMode, work: (store: (name: string) => IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction([PLACES, PLACE_STATES, 'meta'], mode)
    let request: IDBRequest<T> | void
    tx.oncomplete = () => resolve(request ? request.result : undefined)
    tx.onabort = () => reject(tx.error ?? new Error('aborted'))
    try {
      request = work((name) => tx.objectStore(name))
    } catch (error) {
      reject(error)
      tx.abort()
    }
  })
}

const isPlace = (place: number) => Number.isInteger(place) && place >= 1 && place <= LIBRARY_PLACES
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null
const sameCurrent = (a: Current, b: Current) => a.place === b.place && a.saved === b.saved

function readSummary(raw: unknown): SavedDesign | null {
  try {
    if (!isObject(raw) || typeof raw.place !== 'number' || !isPlace(raw.place) || typeof raw.name !== 'string' || typeof raw.savedAt !== 'string' || !isObject(raw.design)) return null
    const parsed = Design.safeParse(migrateDesign(raw.design))
    if (!parsed.success) return null
    return { place: raw.place, name: raw.name, savedAt: raw.savedAt, design: parsed.data, ...(typeof raw.ficha === 'string' ? { ficha: raw.ficha } : {}) }
  } catch {
    return null
  }
}

function recoverSummary(place: number, rawState: unknown, name: string | undefined, now: () => string): SavedDesign | null {
  if (rawState === undefined || rawState === null) return null
  try {
    const parsed = DesignState.safeParse(migrateState(rawState))
    if (!parsed.success) return null
    const version = currentVersion(parsed.data)
    return {
      place,
      name: name || version.design.name,
      savedAt: version.date || now(),
      design: version.design,
      ...(parsed.data.ficha ? { ficha: parsed.data.ficha.code } : {}),
    }
  } catch {
    return null
  }
}

/** What the library needs of the open design: reading it and putting another in its place. */
export interface OpenDesign {
  state(): DesignState | null
  replace(state: DesignState): void
}

/** `changed` and `closed` are for the repository of the open design to say that it was saved again or thrown away. */
export type IndexedLibrary = DesignLibrary & { changed(state: DesignState): void; closed(): void; settled(): Promise<void> }

export async function createIndexedLibrary(db: IDBDatabase, open: OpenDesign, now: () => string): Promise<IndexedLibrary> {
  const initial = EMPTY()
  let places: readonly (SavedDesign | null)[] = initial
  let current: Current = NOWHERE
  /** The session the open design's place holds, by identity: any other object is a change. */
  let kept: DesignState | null = null
  /** Incremented whenever the active open session changes ownership (detach, close, open). */
  let sessionEpoch = 0
  let queue: Promise<unknown> = Promise.resolve()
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
  const setPlace = (place: number, value: SavedDesign | null) => {
    const next = [...places]
    next[place - 1] = value
    places = next
  }

  const healed: SavedDesign[] = []
  await transact(db, 'readonly', (store) => {
    const stateStore = store(PLACE_STATES)
    const all = store(PLACES).getAll()
    all.onsuccess = () => {
      const rawNames = new Map<number, string>()
      for (const raw of all.result) {
        const summary = readSummary(raw)
        if (summary) {
          initial[summary.place - 1] = summary
        } else if (isObject(raw) && typeof raw.place === 'number' && isPlace(raw.place) && typeof raw.name === 'string' && raw.name.trim()) {
          rawNames.set(raw.place, raw.name)
        }
      }
      for (let place = 1; place <= LIBRARY_PLACES; place++) {
        if (initial[place - 1] !== null) continue
        const req = stateStore.get(place)
        req.onsuccess = () => {
          const recovered = recoverSummary(place, req.result, rawNames.get(place), now)
          if (recovered) {
            initial[place - 1] = recovered
            healed.push(recovered)
          }
        }
      }
    }
    const pointer = store('meta').get(OPEN_PLACE)
    pointer.onsuccess = () => {
      const raw: unknown = pointer.result
      if (isObject(raw) && typeof raw.place === 'number' && isPlace(raw.place)) current = { place: raw.place, saved: raw.saved === true }
    }
  })
  if (current.place !== null && !places[current.place - 1]) current = NOWHERE
  if (current.saved) kept = open.state()

  const later = <T>(work: () => Promise<T>): Promise<T> => {
    const done = queue.then(work)
    queue = done.catch(() => undefined)
    return done
  }
  if (healed.length > 0) {
    void later(() =>
      transact(db, 'readwrite', (store) => {
        const placesStore = store(PLACES)
        for (const summary of healed) placesStore.put(summary, summary.place)
      }),
    ).catch(() => undefined)
  }
  let pointing = false
  /** Only where it points last is written: a page that goes away must not be left with a step in between. */
  const point = (next: Current, state: DesignState | null) => {
    const changed = !sameCurrent(current, next)
    if (changed) current = next
    kept = next.saved ? state : null
    if (changed) notify()
    if (pointing) return
    pointing = true
    void later(() => {
      pointing = false
      const last = current
      return transact(db, 'readwrite', (store) => void store('meta').put(last, OPEN_PLACE))
    }).catch(() => undefined)
  }

  async function read(place: number): Promise<DesignState | null> {
    if (!isPlace(place)) return null
    try {
      const raw = await later(() => transact<unknown>(db, 'readonly', (store) => store(PLACE_STATES).get(place)))
      const parsed = DesignState.safeParse(migrateState(raw))
      return parsed.success ? parsed.data : null
    } catch {
      return null
    }
  }

  return {
    available: true,
    places: () => places,
    current: () => current,
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    detach() {
      sessionEpoch += 1
      if (current.place !== null) point(NOWHERE, null)
    },
    changed: (state) => current.saved && state !== kept && point({ place: current.place, saved: false }, null),
    closed() {
      sessionEpoch += 1
      if (current.place !== null) point(NOWHERE, null)
    },

    saveTo(place, name) {
      const state = open.state()
      if (!state || !isPlace(place)) return Promise.resolve(false)
      const epoch = sessionEpoch
      return later(async () => {
        const summary: SavedDesign = { place, name, savedAt: now(), design: currentDesign(state), ...(state.ficha ? { ficha: state.ficha.code } : {}) }
        const next: Current = { place, saved: true }
        const ownsBefore = sessionEpoch === epoch && open.state() !== null
        try {
          await transact(db, 'readwrite', (store) => {
            store(PLACES).put(summary, place)
            store(PLACE_STATES).put(state, place)
            if (ownsBefore) store('meta').put(next, OPEN_PLACE)
          })
        } catch {
          return false
        }
        setPlace(place, summary)
        const ownsAfter = sessionEpoch === epoch && open.state() !== null
        if (ownsAfter) {
          const saved = open.state() === state
          current = { place, saved }
          kept = saved ? state : null
          if (!saved) {
            await transact(db, 'readwrite', (store) => void store('meta').put(current, OPEN_PLACE)).catch(() => undefined)
          }
        } else if (ownsBefore) {
          await transact(db, 'readwrite', (store) => void store('meta').put(current, OPEN_PLACE)).catch(() => undefined)
        }
        notify()
        return true
      })
    },

    rename(place, name) {
      if (!isPlace(place)) return Promise.resolve(false)
      return later(async () => {
        const summary = places[place - 1]
        if (!summary) return false
        const renamed: SavedDesign = { ...summary, name }
        try {
          await transact(db, 'readwrite', (store) => void store(PLACES).put(renamed, place))
        } catch {
          return false
        }
        setPlace(place, renamed)
        notify()
        return true
      })
    },

    remove(place) {
      if (!isPlace(place)) return Promise.resolve(false)
      return later(async () => {
        const hadPlace = places[place - 1] !== null
        const detaching = current.place === place
        try {
          await transact(db, 'readwrite', (store) => {
            store(PLACES).delete(place)
            store(PLACE_STATES).delete(place)
            if (detaching) store('meta').put(NOWHERE, OPEN_PLACE)
          })
        } catch {
          return false
        }
        if (hadPlace) setPlace(place, null)
        if (current.place === place) {
          current = NOWHERE
          kept = null
        }
        if (hadPlace || detaching) notify()
        return true
      })
    },

    read,

    async open(place) {
      const state = await read(place)
      if (!state) return null
      sessionEpoch += 1
      point({ place, saved: true }, state)
      open.replace(state)
      return state
    },

    settled: async () => void (await queue),
  }
}
