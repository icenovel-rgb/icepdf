/**
 * 밑줄 글자 → 문단 글. PDF·EPUB은 화면의 줄마다 줄바꿈이 들어 있어서 그대로 쓰면
 * 문장 카드·모아보기가 줄마다 끊긴다. 줄의 위치를 보고 **문단이 끝난 곳만** 줄을 바꾸고
 * 나머지 줄은 이어 붙인다. 순수 함수만 둔다 (엔진 워커·렌더러·테스트 공용).
 *
 * EPUB은 원칙적으로 책 원문(epub-source)을 쓰고, 이 함수는 PDF와 원문을 못 찾았을 때만 쓴다.
 *
 * 문단 끝 판정: ① 줄이 오른쪽 끝까지 가지 않고 끝남 ② 다음 줄이 들여쓰기 ③ 블록이 바뀌면서 열이 다르거나
 *   줄 간격이 평소보다 벌어짐. 줄 간격이 넓은 책은 mupdf가 **줄마다 블록을 따로** 만들므로 블록 경계만으로는
 *   문단을 알 수 없다 — 줄 하나짜리 블록은 블록 대신 그 열(frame)의 양 끝을 기준으로 본다.
 * 이어 붙일 때 띄어쓰기: 줄 끝/첫 공백이 있으면 띄움, 한자·가나·여는/닫는 문장부호는 붙임, 한글은
 *   줄이 꽉 찼으면 붙이고 덜 찼으면 띄움 (mupdf는 EPUB도 CSS와 상관없이 한글을 글자 사이에서 끊고,
 *   줄 끝 공백을 지운다 — 실험 확인).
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
  /** 블록의 줄 수 — 1이면 블록 대신 frame으로 판단 (없으면 여러 줄로 본다) */
  blockLines?: number
  /** 이 줄이 속한 열의 양 끝 (같은 쪽에서 왼쪽 끝이 비슷한 줄들) */
  frame?: Rect
}

/** 줄 끝 남은 폭이 이만큼(글자 크기 배수)을 넘거나… */
const SHORT_EM = 3
/** …블록 폭의 이 비율을 넘으면 문단 끝 */
const SHORT_RATIO = 0.15
/** 블록 왼쪽보다 이만큼 들어가 시작하면 들여쓰기 (너무 깊으면 가운데 정렬 등) */
const INDENT_MIN_EM = 0.8
const INDENT_MAX_EM = 6
/** 블록이 바뀔 때 줄 간격(윗줄 위 → 아랫줄 위)이 평소의 이 배수를 넘으면 문단 사이 여백 */
const PITCH_SLACK = 1.3
/** 평소 줄 간격을 모를 때(두 줄뿐) 허용하는 줄 간격 (글자 크기 배수) */
const MAX_PITCH_EM = 2.1
/** 한글 줄이 이만큼 덜 찼으면 낱말 사이에서 바뀐 줄 → 띄어 쓴다 */
const RAGGED_EM = 1.2

const width = (r: Rect): number => r[2] - r[0]

/** 줄 끝·들여쓰기를 잴 기준 — 여러 줄 블록은 블록, 줄 하나짜리 블록은 열 */
function refBox(l: FlowLine): Rect {
  return (l.blockLines ?? 2) >= 2 || !l.frame ? l.blockBox : l.frame
}

/** 줄 오른쪽에 남은 폭 */
function tail(l: FlowLine): number {
  return refBox(l)[2] - l.box[2]
}

function isShort(l: FlowLine): boolean {
  return tail(l) > Math.max(SHORT_EM * l.em, SHORT_RATIO * width(refBox(l)))
}

function indentOf(l: FlowLine): number {
  return l.box[0] - refBox(l)[0]
}

function isIndented(next: FlowLine, prev: FlowLine): boolean {
  const ind = indentOf(next)
  return ind > INDENT_MIN_EM * next.em && ind < INDENT_MAX_EM * next.em && indentOf(prev) < ind - 0.5 * next.em
}

/**
 * prev 다음에서 문단이 바뀌는가. typicalPitch = 고른 줄들의 평소 줄 간격(모르면 null).
 * PDF·EPUB 같은 규칙 — EPUB도 줄 간격이 넓으면 줄마다 블록이 따로 나와 "블록 = 문단"이 아니다.
 */
export function isParagraphBreak(prev: FlowLine, next: FlowLine, typicalPitch: number | null = null): boolean {
  if (isShort(prev) || isIndented(next, prev)) return true
  if (prev.page !== next.page || prev.block === next.block) return false
  const sameColumn = Math.abs(refBox(next)[0] - refBox(prev)[0]) < prev.em
  const pitch = next.box[1] - prev.box[1]
  const limit = typicalPitch ? typicalPitch * PITCH_SLACK : MAX_PITCH_EM * prev.em
  return !(sameColumn && pitch > 0 && pitch <= limit)
}

/** 같은 쪽 이웃 줄 사이 줄 간격의 가운데값 — 두 쌍 이상일 때만 (아니면 null) */
export function typicalPitch(lines: FlowLine[]): number | null {
  const pitches: number[] = []
  for (let i = 1; i < lines.length; i++) {
    const d = lines[i].box[1] - lines[i - 1].box[1]
    if (lines[i].page === lines[i - 1].page && d > 0) pitches.push(d)
  }
  if (pitches.length < 2) return null
  pitches.sort((a, b) => a - b)
  return pitches[Math.floor((pitches.length - 1) / 2)]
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
export function joinLines(left: string, prev: FlowLine, nextText: string): string {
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
    // 한글: 줄이 꽉 찼으면 글자 단위로 끊은 것(책 조판·mupdf EPUB 배치), 덜 찼으면 낱말 사이
    return tail(prev) >= RAGGED_EM * prev.em ? `${a} ${b}` : a + b
  }
  return `${a} ${b}`
}

/** 줄들 → 문단 글 (문단 사이만 줄바꿈 하나). kind는 예전 호출과의 호환용 (규칙은 같다) */
export function flowText(lines: FlowLine[], _kind?: DocKind): string {
  const kept = lines.filter((l) => l.text.trim())
  const pitch = typicalPitch(kept)
  let out = ''
  kept.forEach((line, i) => {
    if (i === 0) {
      out = line.text.replace(/^\s+/, '')
      return
    }
    const prev = kept[i - 1]
    out = isParagraphBreak(prev, line, pitch)
      ? `${out.replace(/\s+$/, '')}\n${line.text.replace(/^\s+/, '')}`
      : joinLines(out, prev, line.text)
  })
  return out.replace(/[ \t]{2,}/g, ' ').trim()
}
