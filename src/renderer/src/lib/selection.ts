/**
 * 글자 선택 — 쪽을 넘어 끈 선택을 쪽별 요청으로 나누고, 고른 글자를 문단 글로 잇는다.
 * 순수 함수만 둔다 (테스트 가능). 화면 처리는 PageView.
 */
import { flowText } from '../../../shared/flow-text'
import type { DocKind } from '../../../shared/doc-kind'
import type { MarginTrim, PageInfo, SelectionResult } from '../../../shared/types'
import type { Selection, SelectionPart } from '../state/store'

/** 끌기 시작·끝 한 점 (쪽 좌표 pt) */
export interface DragPoint {
  page: number
  x: number
  y: number
}

/** 엔진 'selection' 한 번 분량 */
export interface PartRequest {
  page: number
  ax: number
  ay: number
  bx: number
  by: number
  trim?: MarginTrim
  /** 쪽 처음부터 / 쪽 끝까지 — 엔진이 읽는 순서의 첫·마지막 글자로 바꾼다(모서리 좌표는 대비용) */
  fromStart?: boolean
  toEnd?: boolean
}

/** 한 번에 이어 그을 수 있는 쪽 수 (가운데 쪽은 통째로 칠해지므로 너무 멀리 끌지 않게) */
export const MAX_SPAN_PAGES = 20

/**
 * 끌기 → 쪽별 선택 요청. 같은 쪽이면 하나, 쪽을 넘으면 첫 쪽은 끝까지·가운데 쪽은 통째·
 * 마지막 쪽은 처음부터. 위로 끌어도 쪽 순서로 돌려준다. PDF는 쪽 경계의 머리말·꼬리말을 뺀다.
 */
export function dragParts(a: DragPoint, b: DragPoint, pages: PageInfo[], kind: DocKind): PartRequest[] {
  if (a.page === b.page) return [{ page: a.page, ax: a.x, ay: a.y, bx: b.x, by: b.y }]
  const [s, e] = a.page < b.page ? [a, b] : [b, a]
  const last = Math.min(e.page, s.page + MAX_SPAN_PAGES)
  const size = (p: number): PageInfo => pages[p] ?? { width: 612, height: 792 }
  // 머리말·꼬리말은 위·아래 모두 뺀다 — 꼬리말을 본문보다 먼저 그린 PDF는 읽는 순서로
  // "쪽 처음 → 끌기 끝"에 꼬리말이 끼므로, 위치(위/아래)만 보고 한쪽만 빼면 안 된다
  const trim = kind === 'pdf' ? ('both' as const) : undefined
  const whole = (p: number): PartRequest => ({ page: p, ax: 0, ay: 0, bx: size(p).width, by: size(p).height, trim, fromStart: true, toEnd: true })
  const out: PartRequest[] = [{ page: s.page, ax: s.x, ay: s.y, bx: size(s.page).width, by: size(s.page).height, trim, toEnd: true }]
  for (let p = s.page + 1; p < last; p++) out.push(whole(p))
  out.push(last === e.page ? { page: last, ax: 0, ay: 0, bx: e.x, by: e.y, trim, fromStart: true } : whole(last))
  return out
}

/** 쪽별 엔진 결과 → 선택 상태 (글자를 하나도 못 고른 쪽은 뺀다) */
export function buildSelection(results: { page: number; result: SelectionResult }[], focusPage: number): Selection | null {
  const parts: SelectionPart[] = results
    .filter((r) => r.result.quads.length > 0)
    .map((r) => ({ page: r.page, quads: r.result.quads, text: r.result.text, lines: r.result.lines ?? [] }))
  if (!parts.length) return null
  const focus = parts.some((p) => p.page === focusPage) ? focusPage : parts[parts.length - 1].page
  return { parts, text: parts.map((p) => p.text).join('\n'), focusPage: focus }
}

/** 밑줄·문장 카드에 쓰는 글 — 화면 줄바꿈은 잇고 문단 끝만 줄을 바꾼다 */
export function selectionFlowText(sel: Selection, kind: DocKind): string {
  const lines = sel.parts.flatMap((p) => p.lines ?? [])
  return lines.length ? flowText(lines, kind) : sel.text.trim()
}

export function selectionPart(sel: Selection | null, page: number): SelectionPart | null {
  return sel?.parts.find((p) => p.page === page) ?? null
}

export function hasSelectedText(sel: Selection | null): sel is Selection {
  return !!sel && sel.parts.some((p) => p.quads.length > 0) && !!sel.text.trim()
}
