import { net, protocol } from 'electron'
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { join, normalize, sep } from 'node:path'
import { Readable } from 'node:stream'
import { pathToFileURL } from 'node:url'
import { dataDir, projectsDir } from './paths'

const TYPES: Record<string, string> = { mp4: 'video/mp4', vtt: 'text/vtt', wav: 'audio/wav', jpg: 'image/jpeg' }

export function declareMedia(): void {
  protocol.registerSchemesAsPrivileged([{ scheme: 'media', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } }])
}

/**
 * Serves `media://project/<id>/…` and `media://preview/…` from the data folder.
 * Range requests are answered in full so the player can seek in long lessons.
 */
export function serveMedia(): void {
  protocol.handle('media', async (request) => {
    const url = new URL(request.url)
    const root = url.host === 'project' ? projectsDir() : url.host === 'preview' ? dataDir('preview') : null
    if (!root) return new Response(null, { status: 404 })
    const file = normalize(join(root, decodeURIComponent(url.pathname)))
    if (!file.startsWith(root + sep)) return new Response(null, { status: 403 })
    const info = await stat(file).catch(() => null)
    if (!info?.isFile()) return new Response(null, { status: 404 })
    const type = TYPES[file.split('.').pop() ?? '']
    if (!type) return new Response(null, { status: 403 })
    const headers: Record<string, string> = { 'content-type': type, 'accept-ranges': 'bytes', 'cache-control': 'no-cache', 'access-control-allow-origin': '*' }
    const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range') ?? '')
    if (!range || (!range[1] && !range[2])) {
      if (type.startsWith('image') || type.startsWith('text')) return net.fetch(pathToFileURL(file).href)
      return new Response(Readable.toWeb(createReadStream(file)) as ReadableStream, { headers: { ...headers, 'content-length': String(info.size) } })
    }
    const start = range[1] ? Number(range[1]) : Math.max(0, info.size - Number(range[2]))
    const end = range[1] && range[2] ? Math.min(Number(range[2]), info.size - 1) : info.size - 1
    if (start > end) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${info.size}` } })
    return new Response(Readable.toWeb(createReadStream(file, { start, end })) as ReadableStream, {
      status: 206,
      headers: { ...headers, 'content-length': String(end - start + 1), 'content-range': `bytes ${start}-${end}/${info.size}` }
    })
  })
}
