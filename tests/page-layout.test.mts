/**
 * 실제 mupdf로 — 줄·블록 위치 뽑기(pageLayout) → 선택 줄(selectLines) → 문단 글(flowText),
 * 쪽을 넘는 선택에서 머리말·꼬리말 빼기, 여러 쪽 형광펜 그룹, 여러 쪽 EPUB 앵커.
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import * as mupdf from 'mupdf'
import { marginBlocks, pageLayout, selectionEnds, selectLines } from '../src/main/engine/page-layout'
import { addPdfHighlight, anchorForParts, contentsOnFirstOnly, deletePdfHighlight, listPdfHighlights, pageText, resolveNotes } from '../src/main/engine/notes'
import { openEngineDoc } from '../src/main/engine/open'
import { epubBookText, findSourceText } from '../src/main/engine/epub-source'
import { flowText } from '../src/shared/flow-text'
import type { MarginTrim, Quad } from '../src/shared/types'

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))

let fail = 0
const check = (n: string, cond: boolean, d = ''): void => {
  console.log(`[${cond ? 'PASS' : 'FAIL'}] ${n}${d ? ' — ' + d : ''}`)
  if (!cond) fail++
}

/** 엔진 selection 연산과 같은 경로 (ends = 쪽 처음부터/끝까지 플래그) */
function select(
  doc: mupdf.Document,
  page: number,
  a: [number, number],
  b: [number, number],
  trim?: MarginTrim,
  ends: { fromStart?: boolean; toEnd?: boolean } = {}
) {
  const p = doc.loadPage(page)
  const [, y0, , y1] = p.getBounds()
  const st = p.toStructuredText('preserve-whitespace')
  const layout = pageLayout(st, y1 - y0)
  const e = selectionEnds(layout, a, b, ends.fromStart === true, ends.toEnd === true)
  const quads = st.highlight(e.a, e.b, 1000) as unknown as Quad[]
  return selectLines(layout, page, quads, trim)
}

// ── 한글 PDF (Electron 인쇄 = 한글을 글자 단위로 줄바꿈) ──
const korean = mupdf.Document.openDocument(readFileSync(path.join(root, 'samples', 'korean.pdf')), 'application/pdf')
const ks = select(korean, 0, [0, 0], [612, 792])
const kText = flowText(ks.lines, 'pdf')
check('한 단어가 줄에서 잘린 곳은 붙여 씀', kText.includes('핵심 기능과 한글 문서 변환을'), kText)
check('제목·소제목은 따로 줄', kText.startsWith('공문서 변환 시험\n이 문서는') && kText.includes('\n1. 추진 배경\n'), JSON.stringify(kText.slice(0, 60)))
check('원래 복사 글은 화면 줄마다 끊김 (비교용)', ks.lines.length > kText.split('\n').length)

// ── EPUB (mupdf가 낱말 사이에서만 줄을 바꾼다) ──
const epub = openEngineDoc(path.join(root, 'samples', 'sample.epub'), readFileSync(path.join(root, 'samples', 'sample.epub'))).doc
const es = select(epub, 1, [0, 0], [480, 680])
const eText = flowText(es.lines, 'epub')
const eParas = eText.split('\n')
const sampleBook = epubBookText(readFileSync(path.join(root, 'samples', 'sample.epub')))
const eTextOf = (p: number): string => (p >= 0 && p < epub.countPages() ? pageText(epub.loadPage(p).toStructuredText('preserve-whitespace')).text : '')
const eCharsOf = (p: number) => (p >= 0 && p < epub.countPages() ? pageText(epub.loadPage(p).toStructuredText('preserve-whitespace')) : null)
const eAnchor = anchorForParts(eTextOf, eCharsOf, epub.countPages(), [{ page: 1, quads: es.quads }])
const eSource = eAnchor ? findSourceText(sampleBook, eAnchor) : null
check('EPUB은 원문으로 — 문단 안 띄어쓰기 그대로', eSource?.split('\n')[0] === '차가운 바람이 마을을 휘감았다. 아이는 창밖을 바라보며 첫눈을 기다렸다 (12번째 문단) Snowflake 펭귄.', eSource?.split('\n')[0])
check('EPUB 원문 문단 수 = 쪽의 문단 수', eSource?.split('\n').length === new Set(es.lines.map((l) => l.block)).size)
check('EPUB 문단마다 한 줄', eParas.length === new Set(es.lines.map((l) => l.block)).size, `${eParas.length}문단`)

// ── 머리말·꼬리말이 있는 두 쪽 PDF ──
function utf16beHex(s: string): string {
  let hex = ''
  for (const ch of s) hex += (ch.codePointAt(0) as number).toString(16).padStart(4, '0')
  return hex
}
const A4: [number, number, number, number] = [0, 0, 595, 842]
const built = new mupdf.PDFDocument()
const cjk = built.addCJKFont(new mupdf.Font('ko'), 'ko', 0, true)
const body = [
  ['가나다라마바사아자차카타파하거너더러머버', '서어저처커터퍼허고노도로모보소오조초코토', '포호구누두루무부수우주추쿠투푸후그느드르'],
  ['므브스으즈츠크트프흐기니디리미비시이지치', '끝.', '키티피히개내대래매배새애재채캐태패해게네']
]
body.forEach((lines, i) => {
  const ops = [
    `BT /K1 9 Tf 72 812 Td <${utf16beHex('머리말 시험 문서')}> Tj ET`,
    ...lines.map((t, k) => `BT /K1 14 Tf ${k === 2 && i === 1 ? 72 + 28 : 72} ${700 - k * 20} Td <${utf16beHex(t)}> Tj ET`),
    `BT /K1 9 Tf 290 28 Td <${utf16beHex(`- ${i + 1} -`)}> Tj ET`
  ]
  built.insertPage(-1, built.addPage(A4, 0, built.addObject({ Font: { K1: cjk } }), ops.join('\n')))
})
const two = mupdf.Document.openDocument(built.saveToBuffer('').asUint8Array(), 'application/pdf')

const p0 = two.loadPage(0)
const lay0 = pageLayout(p0.toStructuredText('preserve-whitespace'), 842)
check('머리말·꼬리말 블록을 찾음', marginBlocks(lay0, 'both').size === 2, `${marginBlocks(lay0, 'both').size}개`)
check('trim 없으면 아무것도 안 뺌', marginBlocks(lay0, undefined).size === 0)
check('foot만 빼면 1개', marginBlocks(lay0, 'foot').size === 1)

// 첫 쪽 둘째 줄 가운데부터 → 둘째 쪽 첫 줄 끝까지 (쪽을 넘는 끌기와 같은 요청)
const firstPart = select(two, 0, [72 + 14 * 5 + 1, 842 - 680 - 5], [595, 842], 'foot')
const lastPart = select(two, 1, [0, 0], [72 + 14 * 20 - 1, 842 - 700 - 5], 'head')
const crossText = flowText([...firstPart.lines, ...lastPart.lines], 'pdf')
check('꼬리말(쪽 번호) 안 들어감', !crossText.includes('- 1 -') && !firstPart.lines.some((l) => l.text.includes('-')), crossText)
check('머리말 안 들어감', !crossText.includes('머리말'), crossText)
check('쪽을 넘어 한 문단으로 이어짐', crossText === '터퍼허고노도로모보소오조초코토포호구누두루무부수우주추쿠투푸후그느드르므브스으즈츠크트프흐기니디리미비시이지치', crossText)
check('빼낸 줄의 쿼드도 빠짐', firstPart.quads.length === 2 && lastPart.quads.length === 1, `${firstPart.quads.length}+${lastPart.quads.length}`)

// 꼬리말·머리말을 본문보다 먼저 그린 PDF (InDesign 마스터 페이지처럼) — 읽는 순서가 머리말→꼬리말→본문
const ff = new mupdf.PDFDocument()
const ffFont = ff.addCJKFont(new mupdf.Font('ko'), 'ko', 0, true)
ff.insertPage(
  -1,
  ff.addPage(
    A4,
    0,
    ff.addObject({ Font: { K1: ffFont } }),
    [
      `BT /K1 9 Tf 72 812 Td <${utf16beHex('머리말 시험 문서')}> Tj ET`,
      `BT /K1 9 Tf 290 28 Td <${utf16beHex('- 1 -')}> Tj ET`,
      ...body[0].map((t, k) => `BT /K1 14 Tf 72 ${700 - k * 20} Td <${utf16beHex(t)}> Tj ET`)
    ].join('\n')
  )
)
const footerFirst = mupdf.Document.openDocument(ff.saveToBuffer('').asUint8Array(), 'application/pdf')
const midStart: [number, number] = [72 + 14 * 5 + 1, 842 - 680 - 5]
const byCorner = select(footerFirst, 0, midStart, [595, 842], 'foot')
const byOrder = select(footerFirst, 0, midStart, [595, 842], 'foot', { toEnd: true })
check('(예전 방식) 오른쪽 아래 모서리로 끝을 잡으면 본문이 빠짐 — 재현', !byCorner.lines.some((l) => l.text.startsWith('포호')), JSON.stringify(byCorner.lines.map((l) => l.text)))
check('읽는 순서의 마지막 글자로 끝을 잡으면 본문 끝까지', flowText(byOrder.lines, 'pdf') === '터퍼허고노도로모보소오조초코토포호구누두루무부수우주추쿠투푸후그느드르', flowText(byOrder.lines, 'pdf'))
const ffWhole = flowText(select(footerFirst, 0, [0, 0], [595, 842], 'both', { fromStart: true, toEnd: true }).lines, 'pdf')
check('쪽 통째(가운데 쪽)도 본문 전부·머리말 꼬리말 없음', ffWhole === body[0].join(''), ffWhole)

const restOfPage = flowText(select(two, 1, [0, 0], [595, 842], 'both').lines, 'pdf')
check('짧게 끝난 줄·들여쓴 줄에서만 문단이 바뀜', restOfPage === '므브스으즈츠크트프흐기니디리미비시이지치끝.\n키티피히개내대래매배새애재채캐태패해게네', JSON.stringify(restOfPage))

// ── 여러 쪽 형광펜 = 그룹 하나 ──
const pdf = two.asPDF() as mupdf.PDFDocument
pdf.enableJournal()
pdf.beginOperation('hl')
for (const part of [{ page: 0, quads: firstPart.quads }, { page: 1, quads: lastPart.quads }]) {
  addPdfHighlight(pdf, part.page, { quads: part.quads, color: [1, 0.9, 0.3], opacity: 0.45, style: 'highlight', text: crossText, id: 'hl-1700000000000-abc' })
}
pdf.endOperation()
const list = listPdfHighlights(pdf)
check('두 쪽에 걸친 형광펜이 모아보기 1건', list.length === 1 && list[0].page === 0 && list[0].text === crossText, JSON.stringify(list.map((h) => [h.page, h.text.length])))
pdf.beginOperation('del')
const removed = deletePdfHighlight(pdf, 'hl-1700000000000-abc')
pdf.endOperation()
check('삭제하면 두 쪽 모두 지워짐', removed === 3 && listPdfHighlights(pdf).length === 0, `${removed}개`)

// ── 긴 밑줄은 원문을 쪽마다 첫 조각에만 (파일이 불어나지 않게) ──
check('짧은 밑줄은 모든 조각에 원문', !contentsOnFirstOnly('가'.repeat(200), 10))
check('긴 밑줄(20쪽 분량)은 첫 조각에만', contentsOnFirstOnly('가'.repeat(20000), 600))
pdf.beginOperation('long')
for (const part of [{ page: 0, quads: firstPart.quads }, { page: 1, quads: lastPart.quads }]) {
  addPdfHighlight(pdf, part.page, { quads: part.quads, color: [1, 0.9, 0.3], opacity: 0.45, style: 'highlight', text: crossText, id: 'hl-1700000000001-lng', contentsOnFirst: true })
}
pdf.endOperation()
const withText = (page: number): number =>
  pdf.loadPage(page).getAnnotations().filter((a) => a.getType() === 'Square' && a.getContents()).length
check('쪽마다 원문 든 조각 1개', withText(0) === 1 && withText(1) === 1, `${withText(0)}+${withText(1)}`)
check('모아보기 원문은 그대로', listPdfHighlights(pdf)[0]?.text === crossText)
// 원문 든 첫 조각을 지워도(지우개) 다른 조각의 원문으로 모아보기에 남는다
pdf.beginOperation('erase')
const firstSq = pdf.loadPage(0).getAnnotations().find((a) => a.getType() === 'Square' && a.getContents())!
pdf.loadPage(0).deleteAnnotation(firstSq)
pdf.endOperation()
const afterErase = listPdfHighlights(pdf)
check('원문 든 조각을 지워도 그룹은 남음', afterErase.length === 1 && afterErase[0].text === crossText && afterErase[0].page === 0, JSON.stringify(afterErase.map((h) => [h.page, h.text.length])))

// ── 여러 쪽 EPUB 앵커 ──
const textOf = (p: number): string => (p >= 0 && p < epub.countPages() ? pageText(epub.loadPage(p).toStructuredText('preserve-whitespace')).text : '')
const charsOf = (p: number) => (p >= 0 && p < epub.countPages() ? pageText(epub.loadPage(p).toStructuredText('preserve-whitespace')) : null)
const ep1 = epub.loadPage(1).toStructuredText('preserve-whitespace')
const ep2 = epub.loadPage(2).toStructuredText('preserve-whitespace')
const qa = ep1.highlight([42, 615], [480, 680]) as unknown as Quad[] // 1쪽 마지막 줄
const qb = ep2.highlight([0, 0], [200, 48]) as unknown as Quad[] // 2쪽 첫 줄 앞부분
const anchor = anchorForParts(textOf, charsOf, epub.countPages(), [{ page: 2, quads: qb }, { page: 1, quads: qa }])
check('쪽을 넘는 앵커 생성 (순서 뒤섞여도)', !!anchor && anchor.exact.startsWith('차가운바람이') && anchor.exact.length > textOf(1).slice(-30).length, anchor?.exact)
const resolved = resolveNotes(textOf, charsOf, epub.countPages(), [{ id: 'x', anchor: anchor! }])[0]
check(
  '해석하면 두 쪽에 표시',
  resolved.marks.length === 2 && resolved.marks[0].page === 1 && resolved.marks[1].page === 2 && resolved.marks.every((m) => m.rects.length > 0),
  JSON.stringify(resolved.marks.map((m) => [m.page, m.rects.length]))
)
const single = anchorForParts(textOf, charsOf, epub.countPages(), [{ page: 1, quads: qa }])
check(
  '한 쪽 앵커 = 1쪽 끝까지, 여러 쪽 앵커는 그 뒤로 2쪽 앞부분까지',
  !!single && textOf(1).endsWith(single.exact) && anchor!.exact.startsWith(single.exact) && anchor!.exact.length > single.exact.length,
  `${single?.exact.length} → ${anchor?.exact.length}`
)

console.log(fail ? `\n${fail}개 실패` : '\n모두 통과')
process.exit(fail ? 1 : 0)
