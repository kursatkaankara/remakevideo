import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { apiProvider } from '../src/main/claude/api'

let server: Server
let respond: (body: any) => { status: number; events?: object[]; error?: object }
let seen: any

const answer = (text: string, stop = 'end_turn'): object[] => [
  { type: 'message_start', message: { id: 'm', type: 'message', role: 'assistant', model: 'x', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1000, output_tokens: 1 } } },
  { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
  { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } },
  { type: 'content_block_stop', index: 0 },
  { type: 'message_delta', delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 500 } },
  { type: 'message_stop' }
]

beforeAll(async () => {
  server = createServer((req, res) => {
    let body = ''
    req.on('data', (d) => (body += d))
    req.on('end', () => {
      seen = { headers: req.headers, body: JSON.parse(body) }
      const r = respond(seen.body)
      res.writeHead(r.status, { 'content-type': r.events ? 'text/event-stream' : 'application/json' })
      res.end(r.events ? r.events.map((e) => `event: ${(e as { type: string }).type}\ndata: ${JSON.stringify(e)}\n\n`).join('') : JSON.stringify({ type: 'error', error: r.error }))
    })
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  process.env.REMAKEVIDEO_API_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})
afterAll(() => server.close())

const ask = (key = 'k') => apiProvider(key, 'opus').ask({ system: 's', content: [{ type: 'text', text: 'hi' }, { type: 'image', jpeg: Buffer.from('abc') }], effort: 'high', signal: new AbortController().signal })

it('streams an answer and adds up its cost', async () => {
  respond = () => ({ status: 200, events: answer('{"ok":true}') })
  const r = await ask()
  expect(r.text).toBe('{"ok":true}')
  expect(r.usage).toEqual({ input: 1000, output: 500, usd: (1000 * 4 + 500 * 20) / 1e6 })
  expect(seen.headers.authorization).toBe('Bearer k')
  expect(seen.body.output_config).toEqual({ effort: 'high' })
  expect(seen.body.messages[0].content[1].source.data).toBe('YWJj')
})

it('turns failures into something the user can act on', async () => {
  respond = () => ({ status: 401, error: { type: 'authentication_error', message: 'invalid x-api-key' } })
  await expect(ask()).rejects.toMatchObject({ kind: 'auth' })
  respond = () => ({ status: 400, error: { type: 'invalid_request_error', message: 'Your credit balance is too low' } })
  await expect(ask()).rejects.toMatchObject({ kind: 'credit' })
  respond = () => ({ status: 200, events: answer('', 'refusal') })
  await expect(ask()).rejects.toMatchObject({ kind: 'refused' })
})
