/**
 * 인쇄 설정 — 용지·컬러·양면·매수·프린터. 미리보기(렌더러)와 실제 인쇄(메인)가 같은 값을 쓰고,
 * 메인은 IPC로 받은 설정을 sanitizePrintJob으로만 받아들인다. 순수 함수만 둔다.
 */

export type PaperId = 'A4' | 'A3' | 'A5' | 'B5' | 'Letter' | 'Legal'
export type ColorMode = 'color' | 'gray'
export type DuplexMode = 'simplex' | 'longEdge' | 'shortEdge'

interface PaperDef {
  id: PaperId
  label: string
  /** 세로 기준 mm */
  w: number
  h: number
  /** CSS @page 크기 이름 (없으면 mm로 쓴다) */
  css?: string
}

export const PAPERS: PaperDef[] = [
  { id: 'A4', label: 'A4 (210×297)', w: 210, h: 297, css: 'A4' },
  { id: 'A3', label: 'A3 (297×420)', w: 297, h: 420, css: 'A3' },
  { id: 'A5', label: 'A5 (148×210)', w: 148, h: 210, css: 'A5' },
  { id: 'B5', label: 'B5 (182×257)', w: 182, h: 257 },
  { id: 'Letter', label: 'Letter (216×279)', w: 215.9, h: 279.4, css: 'letter' },
  { id: 'Legal', label: 'Legal (216×356)', w: 215.9, h: 355.6, css: 'legal' }
]

export const COLOR_OPTIONS: { value: ColorMode; label: string }[] = [
  { value: 'color', label: '컬러' },
  { value: 'gray', label: '흑백' }
]

export const DUPLEX_OPTIONS: { value: DuplexMode; label: string }[] = [
  { value: 'simplex', label: '단면' },
  { value: 'longEdge', label: '양면 (긴 쪽 넘김)' },
  { value: 'shortEdge', label: '양면 (짧은 쪽 넘김)' }
]

export const MAX_COPIES = 99

export function paperOf(id: string): PaperDef {
  return PAPERS.find((p) => p.id === id) ?? PAPERS[0]
}

export function isPaperId(v: unknown): v is PaperId {
  return PAPERS.some((p) => p.id === v)
}

/** 용지 mm 크기 (방향 반영) */
export function paperSizeMm(paper: PaperId, landscape: boolean): { w: number; h: number } {
  const p = paperOf(paper)
  return landscape ? { w: p.h, h: p.w } : { w: p.w, h: p.h }
}

/** CSS @page size 값 — 이름이 있으면 "A4 portrait", 없으면 mm 두 개 */
export function cssPageSize(paper: PaperId, landscape: boolean): string {
  const p = paperOf(paper)
  if (p.css) return `${p.css} ${landscape ? 'landscape' : 'portrait'}`
  const { w, h } = paperSizeMm(paper, landscape)
  return `${w}mm ${h}mm`
}

/** Electron print pageSize — 마이크론, 세로 기준 (방향은 landscape 옵션으로) */
export function pageSizeMicrons(paper: PaperId): { width: number; height: number } {
  const p = paperOf(paper)
  return { width: Math.round(p.w * 1000), height: Math.round(p.h * 1000) }
}

/** 렌더러 → 메인 인쇄 작업 */
export interface PrintJob {
  deviceName: string
  copies: number
  color: boolean
  duplex: DuplexMode
  paper: PaperId
  landscape: boolean
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** IPC로 받은 인쇄 작업 — 아는 프린터·값만 통과, 아니면 null (인쇄하지 않는다) */
export function sanitizePrintJob(raw: unknown, printerNames: string[]): PrintJob | null {
  if (!isObj(raw)) return null
  const { deviceName, copies, color, duplex, paper, landscape } = raw
  if (typeof deviceName !== 'string' || !printerNames.includes(deviceName)) return null
  if (typeof copies !== 'number' || !Number.isInteger(copies) || copies < 1 || copies > MAX_COPIES) return null
  if (typeof color !== 'boolean' || typeof landscape !== 'boolean') return null
  if (!DUPLEX_OPTIONS.some((d) => d.value === duplex) || !isPaperId(paper)) return null
  return { deviceName, copies, color, duplex: duplex as DuplexMode, paper, landscape }
}

/** 실제로 쓰는 종이 장 수 — 양면이면 두 면에 한 장 */
export function paperSheets(faces: number, duplex: DuplexMode, copies: number): number {
  const perCopy = duplex === 'simplex' ? faces : Math.ceil(faces / 2)
  return perCopy * copies
}

/** 미리보기 면 이름 — 단면 "1장", 양면 "1장 앞면"·"1장 뒷면" */
export function faceLabel(index: number, duplex: DuplexMode): string {
  if (duplex === 'simplex') return `${index + 1}장`
  return `${Math.floor(index / 2) + 1}장 ${index % 2 === 0 ? '앞면' : '뒷면'}`
}

/** 윈도우 기본 프린터 — `reg query ...\Windows /v Device` 출력의 "이름,winspool,포트" 에서 이름 */
export function parseWindowsDefaultPrinter(regOutput: string): string | null {
  const m = /^\s*Device\s+REG_SZ\s+(.+)$/m.exec(regOutput)
  if (!m) return null
  const value = m[1].trim()
  const cut = value.lastIndexOf(',', value.lastIndexOf(',') - 1)
  return (cut > 0 ? value.slice(0, cut) : value).trim() || null
}
