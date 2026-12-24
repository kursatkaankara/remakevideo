// Collects the programs that ship inside the app into vendor/<platform>-<arch>/.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const dir = join('vendor', `${process.platform}-${process.arch}`)
mkdirSync(dir, { recursive: true })

const ffmpeg = join(dir, 'ffmpeg')
if (!existsSync(ffmpeg)) execFileSync('bash', ['scripts/build-ffmpeg.sh', ffmpeg], { stdio: 'inherit' })

const ytdlp = join(dir, 'yt-dlp')
if (!existsSync(ytdlp)) {
  // Always the newest release: sites change often, and an old downloader is a broken one.
  const base = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/'
  const name = process.platform === 'darwin' ? 'yt-dlp_macos' : 'yt-dlp_linux'
  const get = async (file) => {
    const r = await fetch(base + file)
    if (!r.ok) throw new Error(`${file}: HTTP ${r.status}`)
    return Buffer.from(await r.arrayBuffer())
  }
  const [program, sums] = await Promise.all([get(name), get('SHA2-256SUMS')])
  const expected = sums.toString().split('\n').find((l) => l.endsWith(`  ${name}`))?.split(' ')[0]
  if (createHash('sha256').update(program).digest('hex') !== expected) throw new Error(`${name} does not match its published checksum`)
  writeFileSync(ytdlp, program, { mode: 0o755 })
}
console.log(execFileSync(ytdlp, ['--version']).toString().trim(), 'yt-dlp ready')
