/**
 * 밑줄(형광펜) 엔진 측 — EPUB은 텍스트 앵커 생성·해석, PDF는 그룹 단위 형광펜 주석.
 * PDF 형광펜은 quad마다 테두리 없는 Square(각진 형광펜)로 그리고, 같은 그룹 id와
 * 칠한 원문을 주석 사전에 넣어 모아보기·그룹 삭제가 가능하게 한다.
 */
import * as mupdf from 'mupdf'
import {
  buildAnchor,
  charsInQuads,
  compactChars,
  rectsForRange,
  resolveAnchor,
  type PageChar,
  type TextAnchor
} from '../../shared/anchor'
import { colorToHex, type NoteStyle } from '../../shared/reading'
import type { Quad, Rect } from '../../shared/types'

export interface PageText {
  chars: PageChar[]
  text: string
  map: number[]
}

/** 쪽 글자 + 공백 제거 문자열 (재배치·편집 전까지 캐시) */
export function pageText(st: mupdf.StructuredText): PageText {
  const chars: PageChar[] = []
  let line = -1
  st.walk({
    beginLine() {
      line++
    },
    onChar(c, _origin, _font, _size, quad) {
      chars.push({ c, quad: Array.from(quad as unknown as number[]), line: Math.max(0, line) })
    }
  })
  const { text, map } = compactChars(chars)
  return { chars, text, map }
}

/** 공백 뺀 쪽 문자열 (범위 밖 '') — 전 쪽 탐색용, 가볍다 */
export type TextOf = (page: number) => string
/** 쪽 글자 좌표 (범위 밖 null) — 표시할 쪽에서만 */
export type CharsOf = (page: number) => PageText | null

/** 선택 쿼드 → 앵커 (선택이 글자를 못 덮으면 null) */
export function anchorForQuads(
  textOf: TextOf,
  charsOf: CharsOf,
  page: number,
  pageCount: number,
  quads: Quad[]
): TextAnchor | null {
  const cur = charsOf(page)
  if (!cur) return null
  const range = charsInQuads(cur.chars, quads)
  if (!range) return null
  const start = cur.map.indexOf(range[0])
  const end = cur.map.indexOf(range[1]) + 1
  if (start < 0 || end <= start) return null
  return buildAnchor(
    { prev: textOf(page - 1), cur: cur.text, next: textOf(page + 1) },
    start,
    end,
    pageCount > 0 ? page / pageCount : 0
  )
}

/** 쪽 안 선택 → 공백 뺀 인덱스 [start, end) (선택이 글자를 못 덮으면 null) */
function compactRange(cur: PageText, quads: Quad[]): [number, number] | null {
  const range = charsInQuads(cur.chars, quads)
  if (!range) return null
  const start = cur.map.indexOf(range[0])
  const end = cur.map.indexOf(range[1]) + 1
  return start < 0 || end <= start ? null : [start, end]
}

/**
 * 여러 쪽에 걸친 선택 → 앵커 하나. 첫 쪽은 선택 시작부터 쪽 끝까지, 가운데 쪽은 통째,
 * 마지막 쪽은 쪽 처음부터 선택 끝까지 이어 붙인다 (해석기는 이미 쪽을 넘는 앵커를 찾는다).
 */
export function anchorForParts(
  textOf: TextOf,
  charsOf: CharsOf,
  pageCount: number,
  parts: { page: number; quads: Quad[] }[]
): TextAnchor | null {
  const found = [...parts]
    .sort((a, b) => a.page - b.page)
    .map((p) => {
      const cur = charsOf(p.page)
      const range = cur ? compactRange(cur, p.quads) : null
      return cur && range ? { page: p.page, cur, range } : null
    })
    .filter((x): x is { page: number; cur: PageText; range: [number, number] } => x !== null)
  if (!found.length) return null
  const first = found[0]
  const last = found[found.length - 1]
  const ratio = pageCount > 0 ? first.page / pageCount : 0
  if (first === last) {
    return buildAnchor({ prev: textOf(first.page - 1), cur: first.cur.text, next: textOf(first.page + 1) }, first.range[0], first.range[1], ratio)
  }
  let middle = ''
  for (let p = first.page + 1; p < last.page; p++) middle += textOf(p)
  // 첫 쪽부터 마지막 쪽까지를 한 문자열로 보고 그 안의 [시작, 끝)을 잡는다
  const span = first.cur.text + middle + last.cur.text
  const end = first.cur.text.length + middle.length + last.range[1]
  return buildAnchor({ prev: textOf(first.page - 1), cur: span, next: textOf(last.page + 1) }, first.range[0], end, ratio)
}

export interface ResolvedNote {
  id: string
  /** 쪽별 사각형 — 못 찾았으면 빈 배열 */
  marks: { page: number; rects: Rect[] }[]
}

export function resolveNotes(
  textOf: TextOf,
  charsOf: CharsOf,
  pageCount: number,
  anchors: { id: string; anchor: TextAnchor }[]
): ResolvedNote[] {
  // 1) 위치는 가벼운 문자열로만 찾고
  const found = anchors.map(({ id, anchor }) => ({ id, segments: resolveAnchor(anchor, pageCount, textOf)?.segments ?? [] }))
  // 2) 글자 좌표는 쪽 순서대로 한 번씩 — 밑줄이 여러 쪽에 흩어져도 좌표 캐시가 계속 뒤바뀌지 않게
  const rectsByKey = new Map<string, Rect[]>()
  const segs = found.flatMap((f, i) => f.segments.map((seg, j) => ({ seg, key: `${i}:${j}` })))
  segs.sort((a, b) => a.seg.page - b.seg.page)
  for (const { seg, key } of segs) {
    const pt = charsOf(seg.page)
    rectsByKey.set(key, pt ? rectsForRange(pt.chars, pt.map, seg.start, seg.end) : [])
  }
  return found.map((f, i) => ({
    id: f.id,
    marks: f.segments.map((seg, j) => ({ page: seg.page, rects: rectsByKey.get(`${i}:${j}`) ?? [] }))
  }))
}

// ── PDF 형광펜 그룹 ──

const KEY_GROUP = 'ICEPDFHighlight'
const KEY_STYLE = 'ICEPDFHighlightStyle'
/** 밑줄 두께 = 줄 높이 비율 */
const UNDERLINE_RATIO = 0.12

export interface PdfHighlight {
  id: string
  page: number
  y: number
  text: string
  color: string
  style: NoteStyle
  createdAt: number
}

function quadBounds(q: Quad): Rect {
  return [Math.min(q[0], q[4]), Math.min(q[1], q[3]), Math.max(q[2], q[6]), Math.max(q[5], q[7])]
}

/**
 * 원문을 모든 Square에 넣어 둘 최대 분량(글자 수 × 쿼드 수). 짧은 밑줄은 어느 조각을 지워도 원문이
 * 남게 모두에 넣고, 쪽을 여럿 넘는 긴 밑줄은 쪽마다 첫 조각에만 넣어 파일이 불어나지 않게 한다.
 */
export const CONTENTS_BUDGET = 20000

export function contentsOnFirstOnly(text: string, quadCount: number): boolean {
  return text.length * quadCount > CONTENTS_BUDGET
}

/** quad마다 각진 Square를 그리고 그룹 id·원문·스타일을 주석 사전에 남긴다 */
export function addPdfHighlight(
  pdf: mupdf.PDFDocument,
  page: number,
  args: {
    quads: Quad[]
    color: [number, number, number]
    opacity: number
    style: NoteStyle
    text: string
    id: string
    /** 원문을 이 쪽 첫 조각에만 (긴 밑줄) */
    contentsOnFirst?: boolean
  }
): void {
  const p = pdf.loadPage(page)
  for (const [i, q] of args.quads.entries()) {
    const [x0, y0, x1, y1] = quadBounds(q)
    const rect: Rect =
      args.style === 'underline' ? [x0, y1 - Math.max(1, (y1 - y0) * UNDERLINE_RATIO), x1, y1] : [x0, y0, x1, y1]
    const annot = p.createAnnotation('Square')
    annot.setRect(rect)
    annot.setColor([]) // 테두리 없음
    annot.setInteriorColor(args.color)
    annot.setBorderWidth(0)
    annot.setOpacity(args.style === 'underline' ? 0.9 : args.opacity)
    if (args.text && (!args.contentsOnFirst || i === 0)) annot.setContents(args.text)
    const obj = annot.getObject()
    obj.put(KEY_GROUP, pdf.newString(args.id))
    obj.put(KEY_STYLE, pdf.newName(args.style))
    annot.update()
  }
}

/** 형광펜 Square의 원문·그룹·스타일 — z-순서 변경(삭제 후 재생성) 때 옮겨 담는 용도 */
export interface HighlightMeta {
  contents: string
  group: string | null
  style: string | null
}

export function readHighlightMeta(annot: mupdf.PDFAnnotation): HighlightMeta {
  const style = annot.getObject().get(KEY_STYLE)
  return { contents: annot.getContents(), group: groupOf(annot), style: style.isName() ? style.asName() : null }
}

export function writeHighlightMeta(pdf: mupdf.PDFDocument, annot: mupdf.PDFAnnotation, meta: HighlightMeta): void {
  if (meta.contents) annot.setContents(meta.contents)
  if (meta.group) annot.getObject().put(KEY_GROUP, pdf.newString(meta.group))
  if (meta.style) annot.getObject().put(KEY_STYLE, pdf.newName(meta.style))
}

function groupOf(annot: mupdf.PDFAnnotation): string | null {
  const v = annot.getObject().get(KEY_GROUP)
  return v && v.isString() ? v.asString() : null
}

function hasAnnots(pdf: mupdf.PDFDocument, page: number): boolean {
  const annots = pdf.findPage(page).get('Annots')
  return annots.isArray() && annots.length > 0
}

/**
 * 문서 전체의 형광펜 그룹 (원문이 있는 것만 — 예전 버전 형광펜은 원문이 없어 제외).
 * 쪽을 넘어 그은 그룹은 여러 쪽에 같은 id로 있으므로 처음 나온 쪽(시작 쪽) 하나만.
 */
export function listPdfHighlights(pdf: mupdf.PDFDocument): PdfHighlight[] {
  // 위치·색은 그룹의 처음 나온 조각, 원문은 원문이 든 첫 조각 (긴 밑줄은 일부 조각에만 원문이 있다)
  const groups = new Map<string, PdfHighlight>()
  const n = pdf.countPages()
  for (let page = 0; page < n; page++) {
    // 쪽 사전만 보고 주석이 없으면 건너뛴다 — 큰 PDF에서 모든 쪽을 로드하지 않게
    if (!hasAnnots(pdf, page)) continue
    const p = pdf.loadPage(page)
    for (const a of p.getAnnotations()) {
      if (a.getType() !== 'Square') continue
      const id = groupOf(a)
      if (!id) continue
      const seen = groups.get(id)
      if (seen) {
        if (!seen.text) seen.text = a.getContents()
        continue
      }
      groups.set(id, {
        id,
        page,
        y: (a.getBounds() as unknown as Rect)[1],
        text: a.getContents(),
        color: colorToHex(a.getInteriorColor() as number[]),
        style: readHighlightMeta(a).style === 'underline' ? 'underline' : 'highlight',
        createdAt: Number(/^hl-(\d+)/.exec(id)?.[1] ?? 0)
      })
    }
  }
  return [...groups.values()].filter((h) => h.text)
}

/** 그룹 id의 Square 전부 삭제 — 지운 개수 */
export function deletePdfHighlight(pdf: mupdf.PDFDocument, id: string): number {
  let removed = 0
  const n = pdf.countPages()
  for (let page = 0; page < n; page++) {
    // 쪽 사전만 보고 주석이 없으면 건너뛴다 — 큰 PDF에서 모든 쪽을 로드하지 않게
    if (!hasAnnots(pdf, page)) continue
    const p = pdf.loadPage(page)
    for (const a of p.getAnnotations().slice()) {
      if (a.getType() === 'Square' && groupOf(a) === id) {
        p.deleteAnnotation(a)
        removed++
      }
    }
  }
  return removed
}
