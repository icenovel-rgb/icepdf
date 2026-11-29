/**
 * 밑줄 글자 → 문단 글. PDF·EPUB은 화면의 줄마다 줄바꿈이 들어 있어서 그대로 쓰면
 * 문장 카드·모아보기가 줄마다 끊긴다. 줄의 위치를 보고 **문단이 끝난 곳만** 줄을 바꾸고
 * 나머지 줄은 이어 붙인다. 순수 함수만 둔다 (엔진 워커·렌더러·테스트 공용).
 *
 * 문단 끝 판정: ① 글 덩어리(블록)가 바뀜 ② 줄이 오른쪽 끝까지 가지 않고 끝남 ③ 다음 줄이 들여쓰기
 * 이어 붙일 때 띄어쓰기: 줄 끝/첫 공백이 있으면 띄움, 한자·가나·여는/닫는 문장부호는 붙임,
 * 한글은 EPUB이면 띄움(낱말 사이에서만 줄을 바꾼다), PDF면 줄이 꽉 찼을 때 붙이고 덜 찼으면 띄움.
 */
import type { DocKind } from './doc-kind'
import type { Rect } from './types'

/** 밑줄 친 줄 하나 — 글자는 고른 부분만, 위치는 줄·블록 전체 */
export interface FlowLine {
  page: number
  /** 쪽 안 블록 번호 */
  block: number
  /** 이 줄에서 고른 글자 (공백 그대로) */
  text: string
  /** 줄 전체 상자 */
  box: Rect
  /** 줄이 든 블록 상자 */
  blockBox: Rect
  /** 글자 크기 (pt) */
  em: number
}

/** 줄 끝 남은 폭이 이만큼(글자 크기 배수)을 넘거나… */
const SHORT_EM = 3
/** …블록 폭의 이 비율을 넘으면 문단 끝 */
const SHORT_RATIO = 0.15
/** 블록 왼쪽보다 이만큼 들어가 시작하면 들여쓰기 (너무 깊으면 가운데 정렬 등) */
const INDENT_MIN_EM = 0.8
const INDENT_MAX_EM = 6
/** PDF 블록이 바뀌어도 줄 간격이 이 비율 이하면 같은 문단으로 본다 (mupdf가 문단을 쪼갠 경우) */
const SAME_PARA_GAP = 0.5
/** 한글 줄이 이만큼 덜 찼으면 낱말 사이에서 바뀐 줄 → 띄어 쓴다 */
const RAGGED_EM = 1.2

const width = (r: Rect): number => r[2] - r[0]

/** 줄 오른쪽에 남은 폭 */
function tail(l: FlowLine): number {
  return l.blockBox[2] - l.box[2]
}

function isShort(l: FlowLine): boolean {
  return tail(l) > Math.max(SHORT_EM * l.em, SHORT_RATIO * width(l.blockBox))
}

function indentOf(l: FlowLine): number {
  return l.box[0] - l.blockBox[0]
}

function isIndented(next: FlowLine, prev: FlowLine): boolean {
  const ind = indentOf(next)
  return ind > INDENT_MIN_EM * next.em && ind < INDENT_MAX_EM * next.em && indentOf(prev) < ind - 0.5 * next.em
}

/** prev 다음에서 문단이 바뀌는가 */
export function isParagraphBreak(prev: FlowLine, next: FlowLine, kind: DocKind): boolean {
  if (prev.page === next.page && prev.block !== next.block) {
    if (kind === 'epub') return true // EPUB 블록 = 문단(<p>)
    const lineH = prev.box[3] - prev.box[1]
    const gap = next.box[1] - prev.box[3]
    const sameColumn = Math.abs(next.blockBox[0] - prev.blockBox[0]) < prev.em
    const continues = sameColumn && !isShort(prev) && !isIndented(next, prev) && gap <= SAME_PARA_GAP * lineH
    return !continues
  }
  // 같은 블록이거나 쪽이 넘어감 — 줄 모양으로만 판단
  return isShort(prev) || isIndented(next, prev)
}

const HANGUL = /[ᄀ-ᇿ㄰-㆏ꥠ-꥿가-힯ힰ-퟿]/
/** 띄어쓰기를 쓰지 않는 글자 — 한자·가나·전각 문장부호 */
const NO_SPACE_SCRIPT = /[⺀-⿿　-〿぀-ヿㇰ-ㇿ㐀-䶿一-鿿豈-﫿＀-￯]/
/** 앞에 붙는 닫는 부호 (곧은따옴표는 여는지 닫는지 몰라 뺀다) */
const CLOSING = /[.,;:!?)\]}%’”」』〉》】…]/
/** 뒤에 붙는 여는 부호 */
const OPENING = /[([{‘“「『〈《【]/
const HYPHEN = /[-‐‑]/

function lastChar(s: string): string {
  const cs = [...s]
  return cs[cs.length - 1] ?? ''
}

/** 줄 두 개를 이어 붙인다 (left는 지금까지 모은 글) */
export function joinLines(left: string, prev: FlowLine, nextText: string, kind: DocKind): string {
  const a = left.replace(/\s+$/, '')
  const b = nextText.replace(/^\s+/, '')
  if (!a || !b) return a + b
  if (a.length !== left.length || b.length !== nextText.length) return `${a} ${b}`
  const x = lastChar(a)
  const y = b[0]
  if (x === '­') return a.slice(0, -1) + b // 소프트 하이픈 — 낱말을 다시 붙인다
  if (HYPHEN.test(x)) return a + b
  if (NO_SPACE_SCRIPT.test(x) || NO_SPACE_SCRIPT.test(y) || CLOSING.test(y) || OPENING.test(x)) return a + b
  if (HANGUL.test(x) || HANGUL.test(y)) {
    if (kind === 'epub') return `${a} ${b}`
    // PDF 한글: 줄이 꽉 찼으면 글자 단위로 끊은 것(책·웹 인쇄에 흔함), 덜 찼으면 낱말 사이
    return tail(prev) >= RAGGED_EM * prev.em ? `${a} ${b}` : a + b
  }
  return `${a} ${b}`
}

/** 줄들 → 문단 글 (문단 사이만 줄바꿈 하나) */
export function flowText(lines: FlowLine[], kind: DocKind): string {
  const kept = lines.filter((l) => l.text.trim())
  let out = ''
  kept.forEach((line, i) => {
    if (i === 0) {
      out = line.text.replace(/^\s+/, '')
      return
    }
    const prev = kept[i - 1]
    out = isParagraphBreak(prev, line, kind)
      ? `${out.replace(/\s+$/, '')}\n${line.text.replace(/^\s+/, '')}`
      : joinLines(out, prev, line.text, kind)
  })
  return out.replace(/[ \t]{2,}/g, ' ').trim()
}
