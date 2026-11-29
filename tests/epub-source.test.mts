/**
 * EPUB 원문으로 밑줄 글 만들기 (실제 mupdf) — 사용자 책(세이노의 가르침)처럼 줄 간격 1.9em·글자 단위
 * 줄바꿈·양쪽 정렬·첫 줄 들여쓰기인 EPUB에서, 여러 줄·여러 쪽을 골라도 책에 쓰인 그대로(문단 하나,
 * 띄어쓰기 원래대로) 나오는지. zip 읽기·읽는 순서·XHTML → 글·같은 문장이 두 번 나올 때 문맥으로 고르기도.
 */
import { deflateRawSync } from 'node:zlib'
import * as mupdf from 'mupdf'
import { openEngineDoc } from '../src/main/engine/open'
import { anchorForParts, pageText } from '../src/main/engine/notes'
import { buildBookText, epubBookText, findSourceText, readZip, readZipEntry, xhtmlText } from '../src/main/engine/epub-source'
import { pageLayout, selectLines } from '../src/main/engine/page-layout'
import { flowText } from '../src/shared/flow-text'
import type { Quad } from '../src/shared/types'

let fail = 0
const check = (n: string, cond: boolean, d = ''): void => {
  console.log(`[${cond ? 'PASS' : 'FAIL'}] ${n}${d ? ' — ' + d : ''}`)
  if (!cond) fail++
}

// ── 시험용 zip 만들기 (stored/deflate 섞어서) ──
function crc32(buf: Uint8Array): number {
  let c = ~0
  for (const b of buf) {
    c ^= b
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1
  }
  return ~c >>> 0
}
function zip(files: [string, string, boolean][]): Uint8Array {
  const enc = new TextEncoder()
  const locals: Buffer[] = []
  const centrals: Buffer[] = []
  let offset = 0
  for (const [name, text, deflate] of files) {
    const raw = enc.encode(text)
    const data = deflate ? deflateRawSync(raw) : Buffer.from(raw)
    const nameB = Buffer.from(enc.encode(name))
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0x0800, 6)
    local.writeUInt16LE(deflate ? 8 : 0, 8)
    local.writeUInt32LE(crc32(raw), 14)
    local.writeUInt32LE(data.length, 18)
    local.writeUInt32LE(raw.length, 22)
    local.writeUInt16LE(nameB.length, 26)
    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(0x0800, 8)
    central.writeUInt16LE(deflate ? 8 : 0, 10)
    central.writeUInt32LE(crc32(raw), 16)
    central.writeUInt32LE(data.length, 20)
    central.writeUInt32LE(raw.length, 24)
    central.writeUInt16LE(nameB.length, 28)
    central.writeUInt32LE(offset, 42)
    locals.push(local, nameB, data)
    centrals.push(central, nameB)
    offset += local.length + nameB.length + data.length
  }
  const cd = Buffer.concat(centrals)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(files.length, 8)
  end.writeUInt16LE(files.length, 10)
  end.writeUInt32LE(cd.length, 12)
  end.writeUInt32LE(offset, 16)
  return new Uint8Array(Buffer.concat([...locals, cd, end]))
}

// 세이노 책과 같은 조판: 줄 간격 1.9em · 글자 단위 줄바꿈 · 양쪽 정렬 · 첫 줄 1em 들여쓰기 · 문단 여백 0
const CSS = 'p.txt{line-height:1.9em;word-break:break-all;text-align:justify;text-indent:1em;margin:0}'
const P1 =
  '“야, 이 녀석아. 내 이야기 똑바로 들어라. 현재까지 노력이라고는 개뿔도 안 하고 살다가 이제 와서 오퍼상이나 해 보려고 한다고? 하다못해 구멍가게를 하더라도 공부할 게 많은데 무역에 관한 책 한 권 안 본 사람이 오퍼상이나? 그런 정신 자세로 얼마 전까지 회사를 다녔다는 게 정말 신통방통하다.”'
const P2 = '그의 눈에는 눈물이 고이기 시작했지만 나는 말을 멈추지 않았다.'
const P3 = '자, 독자들은 내가 뭘 말하는지 이미 너무나 잘 알 것이다. 그게 사업이건 장사건 처음에 가져야 할 자세이기 때문이다.'
const filler = Array.from({ length: 14 }, (_, i) => `<p class="txt">앞 문단 ${i + 1}번 — 이 문단은 쪽을 채우려고 넣은 글로 여러 줄에 걸쳐 이어지도록 충분히 길게 씁니다. 같은 문장이 반복됩니다.</p>`).join('\n')
const chapter = (body: string): string =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<html xmlns="http://www.w3.org/1999/xhtml"><head><title>t</title><style>${CSS}</style></head>\n<body>\n${body}\n</body></html>`
const epubBytes = zip([
  ['mimetype', 'application/epub+zip', false],
  ['META-INF/container.xml', '<?xml version="1.0"?><container><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>', true],
  [
    'OEBPS/content.opf',
    '<?xml version="1.0"?><package version="3.0"><metadata/><manifest>' +
      '<item href="Text/ch2.xhtml" id="c2" media-type="application/xhtml+xml"/>' +
      '<item id="c1" media-type="application/xhtml+xml" href="Text/ch1.xhtml"/>' +
      '</manifest><spine><itemref idref="c1"/><itemref idref="c2"/></spine></package>',
    true
  ],
  ['OEBPS/Text/ch1.xhtml', chapter(`${filler}\n  <p class="txt">${P1}</p>\n  <p class="txt">${P2}</p>\n  <p class="txt">${P3}</p>`), true],
  ['OEBPS/Text/ch2.xhtml', chapter('<p class="txt">둘째 장 &amp; 끝. 이 문단은 쪽을 채우려고 넣은 글로 여러 줄에 걸쳐 이어지도록 충분히 길게 씁니다. 같은 문장이 반복됩니다.</p>'), false]
])

// ── zip·읽는 순서 ──
const entries = readZip(epubBytes)
check('zip 목록 읽기 (stored·deflate)', entries.size === 5 && entries.has('OEBPS/Text/ch1.xhtml'))
check('deflate 항목 풀기', new TextDecoder().decode(readZipEntry(epubBytes, entries.get('META-INF/container.xml')!)).includes('full-path'))
const book = epubBookText(epubBytes)
check('읽는 순서 = spine (manifest 순서 아님)', book.text.indexOf('앞 문단 1번') < book.text.indexOf('둘째 장'))
check('엔티티 풀기 (&amp;)', book.text.includes('둘째 장 & 끝.'))

// ── XHTML → 글 ──
const x = xhtmlText('<body><h1>제목</h1>\n<p>첫 줄<br/>둘째   줄\n이어짐 <ruby>漢<rt>한</rt></ruby>字 &#44032;&#x00A0;끝</p></body>')
const PS = String.fromCharCode(0x2029)
const shown = x.split(PS).join('|').split('||').join('|').split('||').join('|')
check('블록·br은 문단 경계, 소스 줄바꿈은 띄어쓰기', shown === '|제목| |첫 줄|둘째 줄 이어짐 漢字 가' + String.fromCharCode(0xa0) + '끝|', JSON.stringify(shown))

// ── 같은 문장이 두 번 — 문맥으로 고른다 ──
const dup = buildBookText(['가나다 라마바. 첫째 끝', '가나다 라마바. 둘째 끝'])
check('문맥(뒤)으로 둘째 출현 고름', findSourceText(dup, { exact: '가나다라마바.', prefix: '', suffix: '둘째끝', ratio: 0 }) === '가나다 라마바.')
check('못 찾으면 null', findSourceText(dup, { exact: '없는글', prefix: '', suffix: '', ratio: 0 }) === null)

// ── 실제 mupdf 배치에서 여러 줄·여러 쪽 선택 → 원문 그대로 ──
const doc = openEngineDoc('seino-like.epub', epubBytes).doc
const n = doc.countPages()
let page = -1
for (let p = 0; p < n && page < 0; p++) if (doc.loadPage(p).toStructuredText().asText().includes('이 녀석아')) page = p
const st = doc.loadPage(page).toStructuredText('preserve-whitespace')
const lay = pageLayout(st, 680)
check('줄 간격이 넓으면 mupdf가 줄마다 블록을 따로 만든다 (재현)', lay.blocks.length === lay.lines.length && lay.lines.length > 5, `${lay.blocks.length}블록/${lay.lines.length}줄`)
const textOf = (p: number): string => (p >= 0 && p < n ? pageText(doc.loadPage(p).toStructuredText('preserve-whitespace')).text : '')
const charsOf = (p: number) => (p >= 0 && p < n ? pageText(doc.loadPage(p).toStructuredText('preserve-whitespace')) : null)
const q0 = st.search('“야, 이 녀석아')[0][0] as unknown as number[]
/** 쪽에서 (공백 뺀) 글의 마지막 글자 쿼드 — 줄이 글자 사이에서 끊겨도 찾는다 */
function lastCharQuad(p: number, needle: string): number[] | null {
  const pt = charsOf(p)
  const compact = needle.replace(/\s/g, '')
  const at = pt ? pt.text.indexOf(compact) : -1
  return pt && at >= 0 ? (pt.chars[pt.map[at + compact.length - 1]].quad as number[]) : null
}
const endPage = lastCharQuad(page, P2) ? page : page + 1
const stEnd = doc.loadPage(endPage).toStructuredText('preserve-whitespace')
const q1 = lastCharQuad(endPage, endPage === page ? P2 : '않았다.') as number[]
const parts =
  endPage === page
    ? [{ page, quads: st.highlight([q0[0] + 1, (q0[1] + q0[5]) / 2], [q1[2] - 1, (q1[1] + q1[5]) / 2]) as unknown as Quad[] }]
    : [
        { page, quads: st.highlight([q0[0] + 1, (q0[1] + q0[5]) / 2], [480, 680]) as unknown as Quad[] },
        { page: endPage, quads: stEnd.highlight([0, 0], [q1[2] - 1, (q1[1] + q1[5]) / 2]) as unknown as Quad[] }
      ]
const anchor = anchorForParts(textOf, charsOf, n, parts)
const source = anchor ? findSourceText(book, anchor) : null
check('원문 = 문단 두 개, 띄어쓰기 원래대로', source === `${P1}\n${P2}`, JSON.stringify(source))

// ── 원문을 못 찾았을 때 줄 위치로 잇기 (열 기준) — 문단 경계는 맞아야 한다 ──
const allLines = parts.flatMap((p) => {
  const s = doc.loadPage(p.page).toStructuredText('preserve-whitespace')
  return selectLines(pageLayout(s, 680), p.page, p.quads).lines
})
const flow = flowText(allLines)
check('줄 위치로 이어도 문단은 두 개 (줄마다 블록이어도)', flow.split('\n').length === 2, JSON.stringify(flow.split('\n').map((l) => l.slice(0, 12))))
check('글자 단위로 끊긴 줄은 붙여 씀 (공백 뺀 글 일치)', flow.replace(/\s/g, '') === `${P1}${P2}`.replace(/\s/g, ''))

// ── 손상된 파일 ──
let threw = false
try {
  readZip(new Uint8Array(100))
} catch {
  threw = true
}
check('zip이 아니면 오류 (엔진은 원문 없이 줄 위치로)', threw)
void mupdf

console.log(fail ? `\n${fail}개 실패` : '\n모두 통과')
process.exit(fail ? 1 : 0)
