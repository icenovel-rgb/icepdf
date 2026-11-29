/**
 * 밑줄 글 문단 잇기(flowText) + 쪽을 넘는 끌기 나누기(dragParts·buildSelection) 단위 검증.
 * 줄 위치는 손으로 만든 가짜 줄 — 실제 PDF·EPUB은 page-layout.test.mts에서.
 */
import { flowText, isParagraphBreak, joinLines, typicalPitch, type FlowLine } from '../src/shared/flow-text'
import { buildSelection, dragParts, selectionFlowText, MAX_SPAN_PAGES } from '../src/renderer/src/lib/selection'
import type { Rect, SelectionResult } from '../src/shared/types'

let fail = 0
const check = (n: string, cond: boolean, d = ''): void => {
  console.log(`[${cond ? 'PASS' : 'FAIL'}] ${n}${d ? ' — ' + d : ''}`)
  if (!cond) fail++
}

const BLOCK: Rect = [50, 100, 550, 300]
const EM = 12
/** 가짜 줄 — right: 줄 오른쪽 끝, left: 줄 왼쪽 시작, y: 줄 위 */
function line(text: string, o: { right?: number; left?: number; y?: number; block?: number; page?: number; blockBox?: Rect } = {}): FlowLine {
  const y = o.y ?? 100
  return {
    page: o.page ?? 0,
    block: o.block ?? 0,
    text,
    box: [o.left ?? 50, y, o.right ?? 550, y + 14],
    blockBox: o.blockBox ?? BLOCK,
    em: EM
  }
}

// ── 문단 판정 ──
check('꽉 찬 줄 다음 = 같은 문단', !isParagraphBreak(line('가'), line('나', { y: 116 }), 'pdf'))
check('짧게 끝난 줄 다음 = 문단 끝', isParagraphBreak(line('가', { right: 300 }), line('나', { y: 116 }), 'pdf'))
check('글자 몇 개 덜 찬 줄은 같은 문단 (3em 이내)', !isParagraphBreak(line('가', { right: 550 - 2.5 * EM }), line('나', { y: 116 }), 'pdf'))
check('다음 줄 들여쓰기 = 새 문단', isParagraphBreak(line('가'), line('나', { y: 116, left: 50 + 1.5 * EM }), 'pdf'))
check('너무 깊은 들여쓰기는 문단 판정에 안 씀', !isParagraphBreak(line('가'), line('나', { y: 116, left: 50 + 10 * EM }), 'pdf'))
check('블록이 바뀌고 줄 간격이 벌어지면 새 문단 (EPUB 문단 여백)', isParagraphBreak(line('가', { block: 0 }), line('나', { block: 1, y: 140 }), 'epub'))
check(
  'PDF 블록이 바뀌어도 줄 간격 그대로·꽉 찬 줄이면 같은 문단',
  !isParagraphBreak(line('가', { block: 0 }), line('나', { block: 1, y: 116 }))
)
check('PDF 블록이 바뀌고 줄 간격이 벌어지면 새 문단', isParagraphBreak(line('가', { block: 0 }), line('나', { block: 1, y: 140 }), 'pdf'))
check(
  '쪽이 넘어가도 꽉 찬 줄이면 같은 문단',
  !isParagraphBreak(line('가', { page: 0, y: 700 }), line('나', { page: 1, y: 80, block: 0 }))
)

// ── 이어 붙이기 띄어쓰기 ──
const full = line('x')
check('영어는 띄어 씀', joinLines('the quick', full, 'brown fox', 'pdf') === 'the quick brown fox')
check('줄 끝 공백이 있으면 하나만', joinLines('나는 ', full, '  너를', 'pdf') === '나는 너를')
check('PDF 한글 꽉 찬 줄 = 글자 단위로 끊긴 것 → 붙임', joinLines('핵심 기능', full, '과 한글', 'pdf') === '핵심 기능과 한글')
check('PDF 한글 덜 찬 줄 = 낱말 사이 → 띄움', joinLines('첫눈을', line('x', { right: 550 - 2 * EM }), '기다렸다', 'pdf') === '첫눈을 기다렸다')
check('EPUB도 꽉 찬 한글 줄은 붙임 (mupdf는 CSS와 상관없이 글자 사이에서 끊는다 — 원문을 못 찾을 때만 쓰임)', joinLines('신통방통하', full, '다', 'epub') === '신통방통하다')
check('한자·가나는 붙임', joinLines('東京', full, '大学', 'pdf') === '東京大学' && joinLines('ありが', full, 'とう', 'epub') === 'ありがとう')
check('하이픈 끝은 붙임', joinLines('well-', full, 'known', 'pdf') === 'well-known')
check('소프트 하이픈은 지우고 붙임', joinLines('infor­', full, 'mation', 'pdf') === 'information')
check('닫는 부호로 시작하면 붙임', joinLines('그랬다', full, '." 그가', 'epub') === '그랬다." 그가')
check('여는 부호 뒤는 붙임', joinLines('그는 「', full, '안녕', 'epub') === '그는 「안녕')

// ── 전체 흐름 ──
const para = flowText(
  [
    line('이 문서는 ICEPDF의 한글 변환 파이프라인을 검증하기 위한 표본입니다. 아크로벳 리더의 핵심 기능', { y: 100 }),
    line('과 한글 문서 변환을 함께 시험합니다.', { y: 116, right: 250 }),
    line('1. 추진 배경', { y: 150, block: 1, blockBox: [50, 150, 160, 166], right: 160 }),
    line('PDF 문서를 한글(HWPX) 문서와 마크다운으로', { y: 180, block: 2, blockBox: [50, 180, 550, 210], right: 550 - 2 * EM }),
    line('변환하는 기능이 필요하다.', { y: 196, block: 2, blockBox: [50, 180, 550, 210], right: 230 })
  ],
  'pdf'
)
check(
  '화면 줄바꿈은 잇고 문단 끝만 줄바꿈',
  para === '이 문서는 ICEPDF의 한글 변환 파이프라인을 검증하기 위한 표본입니다. 아크로벳 리더의 핵심 기능과 한글 문서 변환을 함께 시험합니다.\n1. 추진 배경\nPDF 문서를 한글(HWPX) 문서와 마크다운으로 변환하는 기능이 필요하다.',
  JSON.stringify(para)
)
check('빈 줄·앞뒤 공백은 버림', flowText([line('  가나 '), line('   ', { y: 116 }), line('다라', { y: 132 })], 'epub') === '가나 다라')
check('여러 칸 공백은 하나로', flowText([line('가   나')], 'pdf') === '가 나')
check('줄이 없으면 빈 글', flowText([], 'pdf') === '')

// ── 줄마다 블록이 따로인 책 (줄 간격 1.9em — 세이노의 가르침) — 블록 대신 열(frame)로 판단 ──
const FRAME: Rect = [56, 0, 424, 680]
const solo = (text: string, y: number, o: { left?: number; right?: number } = {}): FlowLine => ({
  page: 0,
  block: y, // 줄마다 다른 블록
  text,
  box: [o.left ?? 56, y, o.right ?? 424, y + 21],
  blockBox: [o.left ?? 56, y, o.right ?? 424, y + 21],
  blockLines: 1,
  frame: FRAME,
  em: 14
})
const seino = flowText([
  solo('“최근에 오퍼상에 대해 공부한 적 있니? 무역업무 관련 서적', 178, { left: 70 }),
  solo('을 읽었거나 학원에 다닌 적 있니?”', 204, { right: 260 }),
  solo('“아니, 이제 해야겠지, 뭐.”', 231, { left: 70, right: 225 }),
  solo('여기까지 이야기를 하고 나서 나는 식사를 중단하고 수저를', 258, { left: 70 }),
  solo('팽개치다시피 내려놓았다.', 284, { right: 209 }),
  solo('“야, 이 10새끼야. 내 이야기 똑바로 들어라. 나는 너 같은 새', 311, { left: 70 }),
  solo('끼가 제일 싫다.', 337)
])
check(
  '줄마다 블록이어도 문단만 줄바꿈 (들여쓴 줄·짧은 줄 기준)',
  seino ===
    '“최근에 오퍼상에 대해 공부한 적 있니? 무역업무 관련 서적을 읽었거나 학원에 다닌 적 있니?”\n“아니, 이제 해야겠지, 뭐.”\n여기까지 이야기를 하고 나서 나는 식사를 중단하고 수저를팽개치다시피 내려놓았다.\n“야, 이 10새끼야. 내 이야기 똑바로 들어라. 나는 너 같은 새끼가 제일 싫다.',
  JSON.stringify(seino)
)
check('평소 줄 간격 = 가운데값', typicalPitch([solo('a', 0), solo('b', 26), solo('c', 52), solo('d', 100)]) === 26)
check('두 줄뿐이면 평소 줄 간격 모름', typicalPitch([solo('a', 0), solo('b', 26)]) === null)

// ── 쪽을 넘는 끌기 → 쪽별 요청 ──
const pages = Array.from({ length: 40 }, () => ({ width: 600, height: 800 }))
const same = dragParts({ page: 3, x: 10, y: 20 }, { page: 3, x: 300, y: 400 }, pages, 'pdf')
check('같은 쪽 = 요청 하나 (머리말 빼기 없음)', same.length === 1 && same[0].trim === undefined && same[0].bx === 300)
const down = dragParts({ page: 2, x: 100, y: 500 }, { page: 4, x: 200, y: 100 }, pages, 'pdf')
check(
  '아래로 두 쪽 넘김 = 첫 쪽 끝까지·가운데 통째·마지막 쪽 처음부터 (PDF는 모든 쪽에서 머리말·꼬리말 빼기)',
  down.length === 3 &&
    down[0].page === 2 && down[0].ax === 100 && down[0].bx === 600 && down[0].by === 800 && down[0].trim === 'both' &&
    down[1].page === 3 && down[1].ax === 0 && down[1].trim === 'both' &&
    down[2].page === 4 && down[2].ax === 0 && down[2].ay === 0 && down[2].bx === 200 && down[2].trim === 'both',
  JSON.stringify(down)
)
check(
  '쪽 처음/끝은 읽는 순서 끝점 플래그로 (모서리 좌표만 믿지 않음)',
  down[0].toEnd === true && !down[0].fromStart && down[1].fromStart === true && down[1].toEnd === true && down[2].fromStart === true && !down[2].toEnd,
  JSON.stringify(down.map((d) => [d.fromStart, d.toEnd]))
)
check('같은 쪽 선택엔 플래그 없음', !same[0].fromStart && !same[0].toEnd)
const up =dragParts({ page: 5, x: 50, y: 50 }, { page: 4, x: 300, y: 600 }, pages, 'pdf')
check('위로 끌어도 쪽 순서로', up.length === 2 && up[0].page === 4 && up[0].ax === 300 && up[1].page === 5 && up[1].bx === 50, JSON.stringify(up))
check('EPUB은 머리말 빼기 없음', dragParts({ page: 0, x: 0, y: 0 }, { page: 1, x: 5, y: 5 }, pages, 'epub').every((r) => r.trim === undefined))
const far = dragParts({ page: 0, x: 0, y: 0 }, { page: 39, x: 5, y: 5 }, pages, 'pdf')
check(`한 번에 최대 ${MAX_SPAN_PAGES}쪽까지`, far.length === MAX_SPAN_PAGES + 1 && far[far.length - 1].page === MAX_SPAN_PAGES && far[far.length - 1].trim === 'both')

// ── 결과 묶기 ──
const r = (quads: number, text: string, lines: FlowLine[] = []): SelectionResult => ({
  quads: Array.from({ length: quads }, () => [0, 0, 1, 0, 0, 1, 1, 1]),
  text,
  lines
})
const sel = buildSelection(
  [
    { page: 2, result: r(1, '첫 쪽 끝', [line('첫 쪽 끝', { page: 2, y: 700, right: 550 - 2 * EM })]) },
    { page: 3, result: r(0, '') },
    { page: 4, result: r(1, '다음 쪽', [line('다음 쪽', { page: 4, y: 80 })]) }
  ],
  4
)
check('글자 없는 쪽은 빼고 묶음', !!sel && sel.parts.length === 2 && sel.parts.map((p) => p.page).join() === '2,4', JSON.stringify(sel?.parts.map((p) => p.page)))
check('복사용 원문은 쪽 사이 줄바꿈', sel?.text === '첫 쪽 끝\n다음 쪽')
check('막대는 끌기를 끝낸 쪽', sel?.focusPage === 4)
check('밑줄 글은 쪽을 넘어도 한 문단', !!sel && selectionFlowText(sel, 'epub') === '첫 쪽 끝 다음 쪽', sel ? selectionFlowText(sel, 'epub') : '')
check('끝낸 쪽에 글자가 없으면 마지막 쪽에 막대', buildSelection([{ page: 1, result: r(1, 'a') }, { page: 2, result: r(0, '') }], 2)?.focusPage === 1)
check('아무것도 못 고르면 null', buildSelection([{ page: 1, result: r(0, '') }], 1) === null)

console.log(fail ? `\n${fail}개 실패` : '\n모두 통과')
process.exit(fail ? 1 : 0)
