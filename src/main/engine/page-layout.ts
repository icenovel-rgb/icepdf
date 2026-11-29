/**
 * 쪽의 줄·블록 위치 — 밑줄 글자를 문단으로 잇고(flow-text), 쪽을 넘는 밑줄에서
 * 머리말·꼬리말(쪽 번호 등)을 빼는 데 쓴다. 쪽마다 한 번 뽑아 캐시해 둔다.
 */
import type * as mupdf from 'mupdf'
import type { FlowLine } from '../../shared/flow-text'
import type { MarginTrim, Quad, Rect } from '../../shared/types'

export type { MarginTrim }

interface LayoutChar {
  c: string
  cx: number
  cy: number
  /** 글자 상자 왼쪽·오른쪽 (선택 끝점 — 가운데를 찍으면 그 글자가 빠질 수 있다) */
  x0: number
  x1: number
}

export interface LayoutLine {
  block: number
  box: Rect
  em: number
  chars: LayoutChar[]
}

interface LayoutBlock {
  box: Rect
  lines: number
}

export interface PageLayout {
  height: number
  lines: LayoutLine[]
  blocks: LayoutBlock[]
  /** 줄마다 그 줄이 속한 열의 양 끝 (lines와 같은 순서) */
  frames: Rect[]
}

/** 같은 열로 보는 왼쪽 끝 차이 (글자 크기 배수 — 첫 줄 들여쓰기를 품는다) */
const FRAME_LEFT_EM = 3
/** 열 오른쪽 끝 = 같은 열 줄들의 오른쪽 끝 중 이 백분위 (제목처럼 튀는 긴 줄 하나에 끌려가지 않게) */
const FRAME_RIGHT_PCT = 0.75

/**
 * 줄마다 열(frame) — 왼쪽 끝이 비슷하고 가로로 겹치는 줄들의 왼쪽 최소·오른쪽 75% 지점.
 * 줄 간격이 넓은 책은 mupdf가 줄마다 블록을 따로 만들어 블록 상자로는 줄 끝·들여쓰기를 못 잰다.
 */
export function lineFrames(lines: LayoutLine[]): Rect[] {
  return lines.map((l) => {
    const em = l.em || l.box[3] - l.box[1]
    const peers = lines.filter(
      (o) => Math.abs(o.box[0] - l.box[0]) <= FRAME_LEFT_EM * em && o.box[2] > l.box[0] && o.box[0] < l.box[2]
    )
    const rights = peers.map((o) => o.box[2]).sort((a, b) => a - b)
    const right = Math.max(l.box[2], rights[Math.floor((rights.length - 1) * FRAME_RIGHT_PCT)] ?? l.box[2])
    return [Math.min(...peers.map((o) => o.box[0])), l.box[1], right, l.box[3]]
  })
}

/** 머리말·꼬리말로 보는 쪽 위·아래 띠 (쪽 높이 비율) */
const MARGIN_BAND = 0.09
/** 머리말·꼬리말은 짧다 (줄 수) */
const MARGIN_MAX_LINES = 2

function quadBox(q: Quad | number[]): Rect {
  const xs = [q[0], q[2], q[4], q[6]]
  const ys = [q[1], q[3], q[5], q[7]]
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
}

const rect = (r: mupdf.Rect | number[]): Rect => [r[0], r[1], r[2], r[3]]

export function pageLayout(st: mupdf.StructuredText, height: number): PageLayout {
  const lines: LayoutLine[] = []
  const blocks: LayoutBlock[] = []
  let line: LayoutLine | null = null
  st.walk({
    beginTextBlock(bbox) {
      blocks.push({ box: rect(bbox), lines: 0 })
    },
    beginLine(bbox) {
      line = { block: Math.max(0, blocks.length - 1), box: rect(bbox), em: 0, chars: [] }
    },
    onChar(c, _origin, _font, size, quad) {
      if (!line) return
      const [x0, y0, x1, y1] = quadBox(quad as unknown as number[])
      line.chars.push({ c, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, x0, x1 })
      line.em = Math.max(line.em, size)
    },
    endLine() {
      if (line) {
        lines.push(line)
        const b = blocks[line.block]
        if (b) b.lines++
      }
      line = null
    }
  })
  return { height, lines, blocks, frames: lineFrames(lines) }
}

/** 위·아래 띠 안에 따로 떨어져 있는 짧은 블록 = 머리말·꼬리말 */
export function marginBlocks(layout: PageLayout, trim: MarginTrim | undefined): Set<number> {
  const out = new Set<number>()
  if (!trim) return out
  const band = layout.height * MARGIN_BAND
  layout.blocks.forEach((b, i) => {
    if (b.lines === 0 || b.lines > MARGIN_MAX_LINES) return
    const lineH = (b.box[3] - b.box[1]) / b.lines
    const others = layout.blocks.filter((o, j) => j !== i && o.lines > 0)
    if (trim !== 'foot' && b.box[3] <= band) {
      const below = others.filter((o) => o.box[1] >= b.box[3]).map((o) => o.box[1] - b.box[3])
      if (!below.length || Math.min(...below) >= lineH) out.add(i)
    }
    if (trim !== 'head' && b.box[1] >= layout.height - band) {
      const above = others.filter((o) => o.box[3] <= b.box[1]).map((o) => b.box[1] - o.box[3])
      if (!above.length || Math.min(...above) >= lineH) out.add(i)
    }
  })
  return out
}

const inside = (x: number, y: number, r: Rect): boolean => x >= r[0] && x <= r[2] && y >= r[1] && y <= r[3]

/**
 * 선택 양 끝점 — "쪽 처음/끝"은 쪽 모서리가 아니라 **읽는 순서의 첫/마지막 글자**.
 * mupdf 선택은 읽는 순서(내용 순서)를 따르는데, 꼬리말·머리말을 본문보다 먼저 그린 PDF
 * (InDesign 마스터 페이지 등)는 오른쪽 아래 모서리에 가장 가까운 글자가 꼬리말이라
 * 모서리로 끝을 잡으면 본문이 통째로 빠진다.
 */
export function selectionEnds(
  layout: PageLayout,
  a: [number, number],
  b: [number, number],
  fromStart: boolean,
  toEnd: boolean
): { a: [number, number]; b: [number, number] } {
  const withChars = layout.lines.filter((l) => l.chars.length > 0)
  const first = withChars[0]?.chars[0]
  const lastLine = withChars[withChars.length - 1]
  const last = lastLine?.chars[lastLine.chars.length - 1]
  return {
    a: fromStart && first ? [first.x0, first.cy] : a,
    b: toEnd && last ? [last.x1, last.cy] : b
  }
}

/**
 * 선택 쿼드 → 고른 글자를 줄 단위로 (위치 정보 포함). trim이 있으면 머리말·꼬리말 줄과
 * 그 쿼드를 뺀다 (쪽을 넘어 끈 밑줄).
 */
export function selectLines(
  layout: PageLayout,
  page: number,
  quads: Quad[],
  trim?: MarginTrim
): { quads: Quad[]; lines: FlowLine[] } {
  const dropped = marginBlocks(layout, trim)
  const droppedBoxes = [...dropped].map((i) => layout.blocks[i].box)
  const keptQuads = quads.filter((q) => {
    const [x0, y0, x1, y1] = quadBox(q)
    const cx = (x0 + x1) / 2
    const cy = (y0 + y1) / 2
    return !droppedBoxes.some((b) => inside(cx, cy, b))
  })
  const boxes = keptQuads.map(quadBox)
  const lines: FlowLine[] = []
  for (const [idx, l] of layout.lines.entries()) {
    if (dropped.has(l.block)) continue
    // 이 줄에 걸친 쿼드만 — 줄 간격이 좁아 위아래 쿼드가 겹쳐도 옆 줄 글자를 끌어오지 않게
    const mine = boxes.filter((b) => {
      const cy = (b[1] + b[3]) / 2
      return cy >= l.box[1] && cy <= l.box[3]
    })
    if (!mine.length) continue
    const text = l.chars
      .filter((ch) => mine.some((b) => ch.cx >= b[0] && ch.cx <= b[2]))
      .map((ch) => ch.c)
      .join('')
    if (!text) continue
    lines.push({
      page,
      block: l.block,
      text,
      box: l.box,
      blockBox: layout.blocks[l.block]?.box ?? l.box,
      em: l.em || l.box[3] - l.box[1],
      blockLines: layout.blocks[l.block]?.lines ?? 1,
      frame: layout.frames[idx] ?? l.box
    })
  }
  return { quads: keptQuads, lines }
}
