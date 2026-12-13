export const PROVIDER_HOSTS = {
  anthropic: 'https://api.anthropic.com',
  openai: 'https://api.openai.com',
  shellm: 'http://127.0.0.1:6100',
} as const

export const LOCAL_SHELLM_HOSTS = ['localhost', '127.0.0.1']
export const SHELLM_ERROR = 'Usa HTTPS para tu servidor o HTTP en localhost o 127.0.0.1. Escribe la llave en su propio campo.'

/** A reverse proxy may serve multiple instances under different paths on the same host. */
export function shellmBaseUrl(host: string): string | null {
  const value = host.trim()
  const address = /^https?:\/\/([^/:]+|\[[^\]]+\])(?::\d+)?(?:\/.*)?$/i.exec(value)
  if (!address || /[\s\\@?#]/.test(value)) return null
  try {
    const url = new URL(value)
    if (url.port === '0') return null
    const path = url.pathname.replace(/\/+$/, '').replace(/\/v1$/, '')
    if (url.protocol === 'http:' && (!LOCAL_SHELLM_HOSTS.includes(address[1].toLowerCase()) || path)) return null
    if (path.endsWith('/') || path.endsWith('/v1')) return null
    return url.origin + path
  } catch {
    return null
  }
}
