/**
 * Replaces the placeholder product art with real, openly licensed photographs
 * from Wikimedia Commons.
 *
 *   bun scripts/fetch-images.ts           # report what it would pick
 *   bun scripts/fetch-images.ts --write   # download the picks and write credits
 *
 * Only CC0 / public domain / CC BY / CC BY-SA files are accepted, only JPEGs with
 * a sane crop ratio, and never a logo, map or store interior. Attribution is
 * written to src/data/imageCredits.ts, which the About page renders.
 */
import { mkdir, writeFile } from 'node:fs/promises'

import { products, sellerBySlug } from '../src/data/products'

const WRITE = process.argv.includes('--write')
const API = 'https://commons.wikimedia.org/w/api.php'
const UA = 'IcePawsHubDemo/1.0 (catalogue image fetch; contact: demo@icepawshub.com)'

const departmentWords: Record<string, string> = {
  food: 'pet food',
  treats: 'dog treat',
  toiletries: 'cat litter',
  toys: 'pet toy',
  accessories: 'dog bed',
  health: 'pet vitamins',
  habitats: 'bird cage',
}

interface Candidate {
  title: string
  url: string
  page: string
  creator: string
  license: string
  width: number
  height: number
}

const allowedLicense = (name: string) => {
  const n = name.toLowerCase()
  if (/(nc|non-commercial|nd|no ?deriv)/.test(n)) return false
  return /(cc0|public domain|pdm|^cc by( |-sa|\/)|cc by-sa|cc by $|cc by 2|cc by 3|cc by 4)/.test(n) || n === 'cc by' || n.startsWith('cc by')
}

const banned = /logo|map|diagram|factory|building|supermarket|aisle|shelf|store|shop front|sign|poster|pdf|\.svg/i

async function search(query: string, limit = 12): Promise<Candidate[]> {
  const url = `${API}?action=query&format=json&formatversion=2&generator=search&gsrnamespace=6&gsrlimit=${limit}&gsrsearch=${encodeURIComponent(query)}&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=880`
  const response = await fetch(url, { headers: { 'User-Agent': UA } })
  if (!response.ok) return []
  const data = (await response.json()) as {
    query?: { pages?: { title: string; imageinfo?: { thumburl?: string; url?: string; width: number; height: number; mime?: string; extmetadata?: Record<string, { value?: unknown }> }[] }[] }
  }
  const pages = data.query?.pages ?? []
  const out: Candidate[] = []
  for (const page of pages) {
    const info = page.imageinfo?.[0]
    if (!info?.thumburl || !info.url) continue
    if (info.mime !== 'image/jpeg') continue
    const meta = info.extmetadata ?? {}
    const license = String(meta.LicenseShortName?.value ?? '')
    const creator = String(meta.Artist?.value ?? '')
      .replace(/<[^>]+>/g, '')
      .replace(/\s+/g, ' ')
      .trim()
    if (!allowedLicense(license)) continue
    if (banned.test(page.title)) continue
    const ratio = info.width / info.height
    if (ratio < 0.55 || ratio > 1.45) continue
    if (info.width < 500) continue
    out.push({ title: page.title.replace(/^File:/, ''), url: info.thumburl, page: info.url, creator: creator || 'Unknown', license, width: info.width, height: info.height })
  }
  return out
}

const strip = (s: string) => s.replace(/[^a-z0-9 ]/gi, ' ').toLowerCase()
const words = (s: string) => new Set(strip(s).split(/\s+/).filter((w) => w.length > 3))

async function pick(slug: string) {
  const product = products.find((p) => p.slug === slug)!
  const seller = sellerBySlug(product.seller)
  const brand = seller?.name ?? ''
  const thing = departmentWords[product.department] ?? 'pet supplies'
  const queries = [`${brand} ${thing}`, `${brand} ${product.category}`, thing, strip(product.short)]
  const tried = new Set<string>()
  const goal = words(`${brand} ${product.short}`)
  for (const q of queries) {
    if (!q.trim() || tried.has(q)) continue
    tried.add(q)
    const results = await search(q)
    if (!results.length) continue
    const scored = results
      .map((r) => {
        const title = strip(r.title)
        let score = 0
        for (const w of goal) if (title.includes(w)) score += 2
        if (brand && title.includes(strip(brand).trim())) score += 4
        if (/can|tin|pouch|bag|pack|bottle|box/i.test(title)) score += 1
        return { r, score }
      })
      .sort((a, b) => b.score - a.score)
    const best = scored[0]
    if (best.score >= 2) return best.r
  }
  return null
}

const chosen: { slug: string; name: string; candidate: Candidate | null }[] = []
for (const product of products) {
  const candidate = await pick(product.slug)
  chosen.push({ slug: product.slug, name: product.name, candidate })
  console.log(`${candidate ? 'ok ' : 'MISS'} ${product.slug.padEnd(32)} ${candidate ? `${candidate.title} [${candidate.license}]` : ''}`)
  await new Promise((r) => setTimeout(r, 250))
}

const found = chosen.filter((c) => c.candidate)
console.log(`\n${found.length}/${chosen.length} products have a real photo`)

if (WRITE) {
  await mkdir('public/images/products', { recursive: true })
  const credits: string[] = []
  for (const item of found) {
    const c = item.candidate!
    const response = await fetch(c.url, { headers: { 'User-Agent': UA } })
    if (!response.ok) {
      console.log(`download failed for ${item.slug}`)
      continue
    }
    const buffer = new Uint8Array(await response.arrayBuffer())
    await writeFile(`public/images/products/${item.slug}.jpg`, buffer)
    credits.push(
      `  { slug: ${JSON.stringify(item.slug)}, title: ${JSON.stringify(c.title)}, creator: ${JSON.stringify(c.creator)}, license: ${JSON.stringify(c.license)}, source: ${JSON.stringify(c.page)} },`,
    )
    console.log(`saved public/images/products/${item.slug}.jpg (${Math.round(buffer.length / 1024)} kB)`)
    await new Promise((r) => setTimeout(r, 200))
  }
  await writeFile(
    'src/data/imageCredits.ts',
    `// Generated by scripts/fetch-images.ts. Product photos are real photographs from\n// Wikimedia Commons, used under the licence noted against each one.\nexport interface ImageCredit {\n  slug: string\n  title: string\n  creator: string\n  license: string\n  source: string\n}\n\nexport const imageCredits: ImageCredit[] = [\n${credits.join('\n')}\n]\n`,
  )
  console.log(`wrote src/data/imageCredits.ts with ${credits.length} credits`)
}
