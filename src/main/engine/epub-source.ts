/**
 * EPUB 원문 — 밑줄 글을 화면 줄이 아니라 **책에 쓰인 그대로**(문단 = <p>, 띄어쓰기 원래대로) 얻는다.
 * mupdf가 그린 쪽에서는 줄 끝 띄어쓰기가 사라지고(낱말 사이에서 바뀌었는지 글자 사이에서 바뀌었는지
 * 알 수 없음), 줄 간격이 넓은 책은 줄마다 블록이 따로 나와 문단을 알아볼 수 없다.
 * 그래서 EPUB(zip) 안의 XHTML을 읽어 본문 글을 만들고, 밑줄 앵커(공백 뺀 글 + 앞뒤 문맥)로 찾는다.
 */
import { inflateRawSync } from 'node:zlib'
import type { TextAnchor } from '../../shared/anchor'

/** 문단 경계 표시 (본문 글 안에서만 쓰고 결과에서는 줄바꿈으로) */
const PARA = ' '
const utf8 = new TextDecoder('utf-8')

// ── zip ──

interface ZipEntry {
  method: number
  compSize: number
  offset: number
}

/** EPUB(zip) 목록 — 이름 → 항목. 중앙 디렉터리만 읽는다 */
export function readZip(bytes: Uint8Array): Map<string, ZipEntry> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let eocd = -1
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i
      break
    }
  }
  if (eocd < 0) throw new Error('zip 목차를 찾지 못했습니다')
  const count = view.getUint16(eocd + 10, true)
  let p = view.getUint32(eocd + 16, true)
  const out = new Map<string, ZipEntry>()
  for (let n = 0; n < count && view.getUint32(p, true) === 0x02014b50; n++) {
    const nameLen = view.getUint16(p + 28, true)
    const extraLen = view.getUint16(p + 30, true)
    const commentLen = view.getUint16(p + 32, true)
    const name = utf8.decode(bytes.subarray(p + 46, p + 46 + nameLen))
    out.set(name, {
      method: view.getUint16(p + 10, true),
      compSize: view.getUint32(p + 20, true),
      offset: view.getUint32(p + 42, true)
    })
    p += 46 + nameLen + extraLen + commentLen
  }
  return out
}

export function readZipEntry(bytes: Uint8Array, e: ZipEntry): Uint8Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (view.getUint32(e.offset, true) !== 0x04034b50) throw new Error('zip 항목이 깨졌습니다')
  const start = e.offset + 30 + view.getUint16(e.offset + 26, true) + view.getUint16(e.offset + 28, true)
  const data = bytes.subarray(start, start + e.compSize)
  if (e.method === 0) return data
  if (e.method === 8) return inflateRawSync(data)
  throw new Error(`지원하지 않는 압축 방식(${e.method})`)
}

// ── OPF 읽는 순서 ──

function attr(tag: string, name: string): string | null {
  const m = new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i').exec(tag)
  return m ? (m[2] ?? m[3] ?? null) : null
}

function resolvePath(base: string, href: string): string {
  const parts = (base ? `${base}/${href}` : href).split('/')
  const out: string[] = []
  for (const seg of parts) {
    if (seg === '..') out.pop()
    else if (seg && seg !== '.') out.push(seg)
  }
  return out.join('/')
}

/** 책 읽는 순서대로 본문 XHTML 경로 */
export function spinePaths(zip: Map<string, ZipEntry>, read: (e: ZipEntry) => Uint8Array): string[] {
  const container = zip.get('META-INF/container.xml')
  if (!container) throw new Error('container.xml이 없습니다')
  const rootTag = /<rootfile\b[^>]*>/i.exec(utf8.decode(read(container)))?.[0] ?? ''
  const opfPath = attr(rootTag, 'full-path')
  const opfEntry = opfPath ? zip.get(opfPath) : undefined
  if (!opfPath || !opfEntry) throw new Error('OPF를 찾지 못했습니다')
  const opf = utf8.decode(read(opfEntry))
  const base = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/')) : ''
  const hrefs = new Map<string, string>()
  for (const tag of opf.match(/<item\b[^>]*>/gi) ?? []) {
    const id = attr(tag, 'id')
    const href = attr(tag, 'href')
    if (id && href) hrefs.set(id, resolvePath(base, decodeURIComponent(href.split('#')[0])))
  }
  const order: string[] = []
  for (const tag of opf.match(/<itemref\b[^>]*>/gi) ?? []) {
    const href = hrefs.get(attr(tag, 'idref') ?? '')
    if (href && zip.has(href)) order.push(href)
  }
  return order
}

// ── XHTML → 글 ──

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }

function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m
    }
    return NAMED[e.toLowerCase()] ?? m
  })
}

const BLOCK = 'p|div|h[1-6]|li|blockquote|tr|td|th|section|article|header|footer|figure|figcaption|dd|dt|pre|table|ul|ol|aside|nav|hr'

/** 본문 글 — 블록 경계는 PARA, 원래 공백·줄바꿈은 띄어쓰기 하나로 */
export function xhtmlText(html: string): string {
  const body = /<body\b[^>]*>([\s\S]*)<\/body>/i.exec(html)?.[1] ?? html
  return decodeEntities(
    body
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<(script|style|rt|rp|head)\b[\s\S]*?<\/\1>/gi, '')
      .replace(/\s+/g, ' ') // 소스의 줄바꿈·들여쓰기는 의미 없는 공백
      .replace(new RegExp(`<\\/?(?:${BLOCK})\\b[^>]*>|<br\\b[^>]*>`, 'gi'), PARA)
      .replace(/<[^>]+>/g, '')
  )
}

// ── 본문 전체 + 공백 뺀 글 ──

export interface BookText {
  text: string
  /** 공백·문단 표시를 뺀 글 (앵커와 같은 기준) */
  compact: string
  /** compact 글자 i → text 위치 */
  map: number[]
}

const isSpace = (c: string): boolean => /\s/.test(c)

export function buildBookText(chapters: string[]): BookText {
  const text = chapters.join(PARA)
  let compact = ''
  const map: number[] = []
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (isSpace(c)) continue
    compact += c
    map.push(i)
  }
  return { text, compact, map }
}

export function epubBookText(bytes: Uint8Array): BookText {
  const zip = readZip(bytes)
  const read = (e: ZipEntry): Uint8Array => readZipEntry(bytes, e)
  const chapters = spinePaths(zip, read).map((p) => xhtmlText(utf8.decode(read(zip.get(p) as ZipEntry))))
  return buildBookText(chapters)
}

function commonSuffixLen(a: string, b: string): number {
  let n = 0
  while (n < a.length && n < b.length && a[a.length - 1 - n] === b[b.length - 1 - n]) n++
  return n
}

function commonPrefixLen(a: string, b: string): number {
  let n = 0
  while (n < a.length && n < b.length && a[n] === b[n]) n++
  return n
}

/** 찾을 후보 수 상한 — 아주 짧은 밑줄(한두 글자)이 책 전체에서 수천 번 나와도 멈추지 않게 */
const MAX_CANDIDATES = 2000

/**
 * 앵커가 가리키는 원문 — 문단은 줄바꿈 하나, 그 밖의 공백은 띄어쓰기 하나. 못 찾으면 null
 * (CSS가 만든 글자·목록 번호처럼 원문에 없는 글자가 섞이면 못 찾는다 → 호출부가 줄 위치로 대신 잇는다)
 */
export function findSourceText(book: BookText, a: TextAnchor): string | null {
  if (!a.exact) return null
  const guess = a.ratio * book.compact.length
  let best = -1
  let bestScore = -1
  let bestDist = Infinity
  let i = book.compact.indexOf(a.exact)
  for (let n = 0; i >= 0 && n < MAX_CANDIDATES; n++) {
    const before = book.compact.slice(Math.max(0, i - a.prefix.length), i)
    const after = book.compact.slice(i + a.exact.length, i + a.exact.length + a.suffix.length)
    const score = commonSuffixLen(a.prefix, before) + commonPrefixLen(a.suffix, after)
    const dist = Math.abs(i - guess)
    if (score > bestScore || (score === bestScore && dist < bestDist)) {
      best = i
      bestScore = score
      bestDist = dist
    }
    i = book.compact.indexOf(a.exact, i + 1)
  }
  if (best < 0) return null
  const from = book.map[best]
  const to = book.map[best + a.exact.length - 1] + 1
  return book.text
    .slice(from, to)
    .replace(/\s+/g, (ws) => (ws.includes(PARA) ? '\n' : ' '))
    .trim()
}
