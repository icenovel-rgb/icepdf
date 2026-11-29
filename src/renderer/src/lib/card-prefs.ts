/**
 * 문장 카드 꾸밈 기억 — 배경·비율·글꼴·크기·정렬·줄표·글자색·막을 다음에 열 때도 그대로.
 * 이 PC의 이 앱에서만 쓰는 편의 설정이라 localStorage에 둔다(못 읽으면 기본값).
 */
import {
  CARD_ALIGNS,
  CARD_RATIOS,
  SOURCE_ALIGNS,
  SOURCE_MARKS,
  type CardAlign,
  type CardRatio,
  type SourceAlign,
  type SourceMark
} from './quote-card'

export interface CardPrefs {
  bgId: string
  ratio: CardRatio
  font: string
  fontSize: number
  align: CardAlign
  sourceAlign: SourceAlign
  sourceMark: SourceMark
  ink: string
  shade: number
}

export const CARD_PREFS_KEY = 'icepdf.cardPrefs'
const FONT_MIN = 32
const FONT_MAX = 110
const SHADE_MAX = 0.7
const HEX = /^#[0-9a-f]{6}$/i

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const oneOf = <T extends string>(v: unknown, list: { id: T }[]): v is T => list.some((x) => x.id === v)

/** 저장된 값 → 알려진 값만 통과, 나머지는 기본값 */
export function sanitizeCardPrefs(raw: unknown, defaults: CardPrefs, bgIds: string[], fonts: string[]): CardPrefs {
  if (!isObj(raw)) return defaults
  const num = (v: unknown, min: number, max: number, d: number): number =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : d
  return {
    bgId: typeof raw.bgId === 'string' && bgIds.includes(raw.bgId) ? raw.bgId : defaults.bgId,
    ratio: oneOf(raw.ratio, CARD_RATIOS) ? raw.ratio : defaults.ratio,
    font: typeof raw.font === 'string' && fonts.includes(raw.font) ? raw.font : defaults.font,
    fontSize: Math.round(num(raw.fontSize, FONT_MIN, FONT_MAX, defaults.fontSize)),
    align: oneOf(raw.align, CARD_ALIGNS) ? raw.align : defaults.align,
    sourceAlign: oneOf(raw.sourceAlign, SOURCE_ALIGNS) ? raw.sourceAlign : defaults.sourceAlign,
    sourceMark: oneOf(raw.sourceMark, SOURCE_MARKS) ? raw.sourceMark : defaults.sourceMark,
    ink: typeof raw.ink === 'string' && HEX.test(raw.ink) ? raw.ink : defaults.ink,
    shade: num(raw.shade, 0, SHADE_MAX, defaults.shade)
  }
}

export function loadCardPrefs(defaults: CardPrefs, bgIds: string[], fonts: string[]): CardPrefs {
  try {
    const raw = localStorage.getItem(CARD_PREFS_KEY)
    return raw ? sanitizeCardPrefs(JSON.parse(raw), defaults, bgIds, fonts) : defaults
  } catch {
    return defaults // 사생활 보호 창·손상된 값 — 기본값으로
  }
}

export function saveCardPrefs(prefs: CardPrefs): void {
  try {
    localStorage.setItem(CARD_PREFS_KEY, JSON.stringify(prefs))
  } catch {
    /* 저장 못 해도 이번 창에서는 그대로 쓴다 */
  }
}
