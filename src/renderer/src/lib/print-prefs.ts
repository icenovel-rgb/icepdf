/**
 * 인쇄 설정 기억 — 프린터·컬러·양면·용지는 다음 인쇄에도 그대로(매수·범위·모아찍기는 매번 처음부터).
 * 이 PC의 편의 설정이라 localStorage에 둔다(못 읽으면 기본값).
 */
import {
  COLOR_OPTIONS,
  DUPLEX_OPTIONS,
  isPaperId,
  type ColorMode,
  type DuplexMode,
  type PaperId
} from '../../../shared/print-options'

export interface PrintPrefs {
  printer: string | null
  color: ColorMode
  duplex: DuplexMode
  paper: PaperId
}

export const PRINT_PREFS_KEY = 'icepdf.printPrefs'
export const DEFAULT_PRINT_PREFS: PrintPrefs = { printer: null, color: 'color', duplex: 'simplex', paper: 'A4' }

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

export function sanitizePrintPrefs(raw: unknown): PrintPrefs {
  const d = DEFAULT_PRINT_PREFS
  if (!isObj(raw)) return d
  return {
    printer: typeof raw.printer === 'string' && raw.printer.length <= 512 ? raw.printer : null,
    color: COLOR_OPTIONS.some((o) => o.value === raw.color) ? (raw.color as ColorMode) : d.color,
    duplex: DUPLEX_OPTIONS.some((o) => o.value === raw.duplex) ? (raw.duplex as DuplexMode) : d.duplex,
    paper: isPaperId(raw.paper) ? raw.paper : d.paper
  }
}

export function loadPrintPrefs(): PrintPrefs {
  try {
    const raw = localStorage.getItem(PRINT_PREFS_KEY)
    return raw ? sanitizePrintPrefs(JSON.parse(raw)) : DEFAULT_PRINT_PREFS
  } catch {
    return DEFAULT_PRINT_PREFS
  }
}

export function savePrintPrefs(prefs: PrintPrefs): void {
  try {
    localStorage.setItem(PRINT_PREFS_KEY, JSON.stringify(prefs))
  } catch {
    /* 저장 못 해도 이번 인쇄는 그대로 */
  }
}

/** 고를 프린터 — 지난번 것 → 운영체제 기본 → 목록 첫째 (목록에 없는 이름은 버린다) */
export function pickPrinter(names: string[], remembered: string | null, osDefault: string | null): string | null {
  if (remembered && names.includes(remembered)) return remembered
  if (osDefault && names.includes(osDefault)) return osDefault
  return names[0] ?? null
}
