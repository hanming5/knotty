export interface CompatibleRequest {
  host: string
  apiKey: string
  body?: string
}

export function fetchCompatible({ host, apiKey, body }: CompatibleRequest, signal?: AbortSignal) {
  const route = body === undefined ? 'models' : 'chat/completions'
  return fetch(`${host}/v1/${route}`, {
    method: body === undefined ? 'GET' : 'POST',
    body,
    signal,
    redirect: 'error',
    credentials: 'omit',
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
    headers: { 'content-type': 'application/json', ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}) },
  })
}
