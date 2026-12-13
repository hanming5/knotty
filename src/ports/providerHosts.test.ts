import { expect, it } from 'vitest'
import { shellmBaseUrl } from './providerHosts'

it.each([
  ['http://127.0.0.1:6100/', 'http://127.0.0.1:6100'],
  [' https://LOCALHOST:1234/v1/ ', 'https://localhost:1234'],
  ['http://localhost/v1', 'http://localhost'],
  ['https://My-SheLLM.example/v1/', 'https://my-shellm.example'],
  ['https://api.example:8443/shellm/v1', 'https://api.example:8443/shellm'],
])('normalizes the API address %s', (address, origin) => {
  expect(shellmBaseUrl(address)).toBe(origin)
})

it.each([
  '', 'localhost', 'ftp://localhost', 'http://localhost:0', 'http://localhost:65536',
  'http://127.1', 'http://localhost.example', 'http://user@localhost', 'http://localhost/path',
  'https://user:pass@example.org', 'https://example.org?key=test', 'https://example.org/v1#test',
  'http://localhost?key=test', 'http://localhost#test',
])('rejects an unsupported SheLLM address %s', (address) => {
  expect(shellmBaseUrl(address)).toBeNull()
})
