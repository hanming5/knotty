import { shellmBaseUrl } from '../../ports/providerHosts'
import { fetchCompatible, type CompatibleRequest } from './compatibleFetch'
import type { SheLLMReply } from './shellmFetch'

const reply = (message: SheLLMReply) => self.postMessage(message)

self.onmessage = async ({ data }: MessageEvent<CompatibleRequest>) => {
  try {
    const { host, apiKey, body } = data
    const base = shellmBaseUrl(host)
    if (!base || typeof apiKey !== 'string' || (body !== undefined && typeof body !== 'string')) return reply({ kind: 'error' })
    const response = await fetchCompatible({ host: base, apiKey, body })
    reply({ kind: 'headers', status: response.status, contentType: response.headers.get('content-type') ?? '' })
    if (response.body) {
      const reader = response.body.getReader()
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        reply({ kind: 'chunk', data: value })
      }
    }
    reply({ kind: 'end' })
  } catch {
    reply({ kind: 'error' })
  }
}
