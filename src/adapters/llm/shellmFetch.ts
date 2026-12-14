import type { CompatibleRequest } from './compatibleFetch'

export type SheLLMReply =
  | { kind: 'headers'; status: number; contentType: string }
  | { kind: 'chunk'; data: Uint8Array }
  | { kind: 'end' | 'error' }

/** Keep user-configured origins out of the document's connect-src, including while streaming. */
export function requestSheLLM(request: CompatibleRequest, signal: AbortSignal): Promise<Response> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted()
    const worker = new Worker(new URL('./shellm.worker.ts', import.meta.url), { type: 'module' })
    let stream: ReadableStreamDefaultController<Uint8Array> | undefined
    const stop = () => {
      signal.removeEventListener('abort', abort)
      worker.terminate()
    }
    const fail = (error: unknown) => {
      stop()
      if (stream) stream.error(error)
      else reject(error)
    }
    const abort = () => fail(signal.reason)
    const offline = () => fail(new TypeError('SheLLM request failed'))
    signal.addEventListener('abort', abort, { once: true })
    worker.onerror = offline
    worker.onmessageerror = offline
    worker.onmessage = ({ data }: MessageEvent<SheLLMReply>) => {
      switch (data.kind) {
        case 'headers': {
          const body = [204, 205, 304].includes(data.status) ? null : new ReadableStream<Uint8Array>({
            start(controller) { stream = controller },
            cancel: stop,
          })
          resolve(new Response(body, { status: data.status, headers: { 'content-type': data.contentType } }))
          break
        }
        case 'chunk': stream?.enqueue(data.data); break
        case 'end': stop(); stream?.close(); break
        case 'error': offline(); break
      }
    }
    worker.postMessage(request)
  })
}
