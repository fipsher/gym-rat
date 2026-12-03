// Run by hand: node scripts/check-videos.mjs. Fails when a video is gone or may not be embedded.
import { readFileSync } from 'node:fs'

const source = readFileSync(new URL('../src/content/videos.ts', import.meta.url), 'utf8')
const videos = [...source.matchAll(/^\s+'?([a-z-]+)'?: '([\w-]{11})'/gm)]
let failed = 0
for (const [, exercise, id] of videos) {
  const url = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`
  const res = await fetch(url)
  if (!res.ok) failed++
  const info = res.ok ? await res.json() : null
  console.log(res.ok ? `ok      ${exercise}: ${info.title} (${info.author_name}) https://youtu.be/${id}` : `FAILED  ${exercise}: ${id}, HTTP ${res.status}`)
}
console.log(`${videos.length} videos, ${failed} failed`)
process.exit(failed || !videos.length ? 1 : 0)
