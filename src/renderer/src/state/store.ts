import { create } from 'zustand'
import type { DocInfo, Quad, Rect, SearchHit } from '../../../shared/types'
import type { FindStatus } from '../lib/find'
import type { LatestRelease } from '../../../shared/version'
import type { EpubNote, EpubTheme, NoteItem, NoteMark, NoteStyle, ReadingFontOption } from '../../../shared/reading'
import type { FlowLine } from '../../../shared/flow-text'

export type Tool = 'select' | 'highlight' | 'eraser' | 'image' | 'text'
export type ViewMode = 'scroll' | 'grid' | 'slide'
export type SidebarTab = 'thumbnails' | 'bookmarks' | 'notes'

/** 문장 카드 편집 창에 넘기는 내용 */
export interface CardDraft {
  text: string
  /** 책 제목 (카드 아래 출처) */
  source: string
}

/** 선택의 한 쪽 분량 */
export interface SelectionPart {
  page: number
  quads: Quad[]
  /** 복사용 원문 */
  text: string
  /** 고른 글자를 줄 단위로 + 위치 (문단으로 잇기) */
  lines: FlowLine[]
}

export interface Selection {
  /** 쪽 순서대로 — 쪽을 넘어 끌면 여러 개 */
  parts: SelectionPart[]
  /** 복사용 원문 (쪽 사이 줄바꿈) */
  text: string
  /** 선택 막대를 띄울 쪽 — 끌기를 끝낸 쪽 */
  focusPage: number
}

export interface OcrWord {
  x: number
  y: number
  w: number
  h: number
  text: string
}

export interface PendingImage {
  path: string
  data: ArrayBuffer
  naturalW: number
  naturalH: number
}

/** 삽입된 이미지(Stamp 주석)의 편집 상태 — 자유 회전/반전/리사이즈 (#9, #C) */
export interface SelectedImage {
  page: number
  index: number
  /** 원본 PNG (회전/반전/스트레치 재변환용) */
  origData: ArrayBuffer
  naturalW: number
  naturalH: number
  /** 중심 좌표 (fitz pt) */
  cx: number
  cy: number
  /** 회전 전 표시 크기 (pt) */
  w0: number
  h0: number
  /** 자유 회전 각도 (도) */
  rotation: number
  flipH: boolean
  flipV: boolean
  /** 파생된 축정렬 바운딩박스 (엔진/오버레이용) */
  rect: Rect
  /** 텍스트 주석이면 원본 텍스트/스타일(재편집·비례 크기조절용). 일반 삽입 이미지면 undefined */
  text?: { content: string; font: string; size: number; color: string }
}

/** 문서(탭)마다 독립적으로 보존되는 상태 슬라이스 */
export interface DocSlice {
  info: DocInfo | null
  dirty: boolean
  currentPage: number
  zoom: number
  fitWidthTick: number
  fitPageTick: number
  viewMode: ViewMode
  spread: 1 | 2
  cover: boolean
  tool: Tool
  pendingImage: PendingImage | null
  selection: Selection | null
  selectedImage: SelectedImage | null
  ocrLayers: Record<number, OcrWord[]>
  epoch: number
  scrollTarget: number | null
  /** scrollTarget 쪽 안에서 보여줄 y(pt) — 찾기 결과로 이동할 때만, 평소엔 null(쪽 맨 위) */
  scrollTargetY: number | null
  navSeq: number
  /** 되돌리기/다시하기 가능 여부 (문서별) */
  canUndo: boolean
  canRedo: boolean
  /** 밑줄 모아보기 목록 (EPUB=서재 기록, PDF=형광펜 주석) */
  notes: NoteItem[]
  /** EPUB 쪽 위에 그리는 밑줄 표시 (쪽 번호 → 표시들) */
  noteMarks: Record<number, NoteMark[]>
  /** EPUB 밑줄 원본 기록 — library.json에 그대로 저장 */
  epubNotes: EpubNote[]
}

/** 윈도우 탐색기 스타일 탭 — 각자 독립 문서(docId)와 슬라이스 보유 */
export interface Tab {
  id: number
  docId: number
  /** 비활성 시 보존되는 상태 (활성 탭은 라이브 스토어가 진실) */
  snapshot: DocSlice
}

const SLICE_KEYS = [
  'info', 'dirty', 'currentPage', 'zoom', 'fitWidthTick', 'fitPageTick', 'viewMode',
  'spread', 'cover', 'tool', 'pendingImage', 'selection', 'selectedImage', 'ocrLayers',
  'epoch', 'scrollTarget', 'scrollTargetY', 'navSeq', 'canUndo', 'canRedo', 'notes', 'noteMarks', 'epubNotes'
] as const

const EMPTY_SLICE: DocSlice = {
  info: null,
  dirty: false,
  currentPage: 0,
  zoom: 1,
  fitWidthTick: 0,
  fitPageTick: 0,
  viewMode: 'scroll',
  spread: 1,
  cover: true,
  tool: 'select',
  pendingImage: null,
  selection: null,
  selectedImage: null,
  ocrLayers: {},
  epoch: 0,
  scrollTarget: null,
  scrollTargetY: null,
  navSeq: 0,
  canUndo: false,
  canRedo: false,
  notes: [],
  noteMarks: {},
  epubNotes: []
}

let nextTabId = 1

interface AppState extends DocSlice {
  // ── 탭(윈도우 단위, 문서 무관) ──
  tabs: Tab[]
  activeTabId: number | null
  /** 활성 탭의 엔진 문서 id — 모든 engine 호출이 이걸로 라우팅 */
  activeDocId: number

  // ── 윈도우 전역 상태 (탭 전환에도 유지) ──
  sidebar: SidebarTab | null
  sidebarWidth: number
  highlightColor: string
  /** 텍스트 툴 스타일 (탭 전환에도 유지) */
  textFont: string
  textSize: number
  textColor: string
  /** 스페이스바 손도구 패닝 모드 (#D) */
  panMode: boolean
  /** 크롬(툴바/사이드바/상태바) 숨김 — Tab */
  chromeHidden: boolean
  /** 창 전체화면 — Ctrl+L (크롬 숨김 동반) */
  fullscreen: boolean
  /** 도구를 숨긴 상태에서 마우스를 위쪽 끝에 대 잠깐 보이는 중 */
  chromePeek: boolean
  /** EPUB 읽기 테마 (앱 전역 — mupdf CSS가 전역이라 열린 EPUB 전체에 적용) */
  epubTheme: EpubTheme
  /** EPUB 본문 글꼴 가족 이름 ('' = 책 기본 글꼴, 앱 전역) */
  epubFont: string
  /** 설치된 한글 글꼴 목록 — 처음 EPUB을 볼 때 불러온다 (null = 아직) */
  readingFonts: ReadingFontOption[] | null
  /** 새 밑줄 스타일 (형광/밑줄) */
  highlightStyle: NoteStyle
  /** 문장 카드 편집 창 — null이면 닫힘 */
  cardDraft: CardDraft | null
  /** 후원 모달 표시 */
  showSupport: boolean
  /** 인쇄 미리보기 모달 표시 */
  showPrint: boolean
  /** 글자를 끌어 고르는 중인 시작 쪽 — 자동 스크롤로 멀어져도 그 쪽을 화면에서 내리지 않는다 */
  dragPage: number | null
  busy: string | null
  toast: string | null

  // ── 찾기 (Ctrl+F) — 검색어는 탭 전환에도 유지, 결과는 findDocId 문서 것 ──
  findOpen: boolean
  findQuery: string
  findHits: SearchHit[]
  /** 현재 결과 인덱스 (-1 = 없음) */
  findIndex: number
  findDocId: number
  findStatus: FindStatus
  /** 결과가 상한(FIND_MAX_HITS)에 걸려 잘렸는지 */
  findCapped: boolean
  /** 증가 시 찾기 입력칸에 포커스+전체선택 (이미 열려 있을 때 Ctrl+F) */
  findFocusTick: number

  /** 실행 중인 앱 버전 (정보 창 표시) */
  appVersion: string
  /** 새 버전이 있으면 알림 카드 표시 — 닫으면 null */
  update: LatestRelease | null

  set: (partial: Partial<AppState>) => void
  applyEdit: (info: DocInfo) => void
  gotoPage: (page: number) => void
  /** 쪽 안의 특정 y(pt)가 보이도록 이동 — 찾기 결과용 */
  gotoPageAt: (page: number, y: number) => void
  /**
   * 특정 문서의 슬라이스 갱신 — 활성 탭이면 라이브 상태, 아니면 그 탭의 스냅샷(닫힌 문서면 무시).
   * 비동기 작업이 끝났을 때 그 사이 탭이 바뀌었어도 결과가 엉뚱한 탭에 들어가지 않게 한다.
   */
  updateDoc: (docId: number, fn: (slice: DocSlice) => Partial<DocSlice>) => void
  showToast: (message: string) => void
  /** 새 문서를 탭으로 열고 활성화 — page는 처음 보여줄 쪽(읽던 곳) */
  openTab: (docId: number, info: DocInfo, page?: number) => void
  /** 탭 전환 (현재 슬라이스 보존 후 대상 복원) */
  switchTab: (tabId: number) => void
  /** 탭 제거 (엔진 문서 해제는 호출부 책임) — 활성 탭이면 이웃으로 전환 */
  removeTab: (tabId: number) => void
}

/** 현재 라이브 스토어에서 문서 슬라이스만 추출 */
function sliceOf(s: AppState): DocSlice {
  const out: Record<string, unknown> = {}
  for (const k of SLICE_KEYS) out[k] = s[k]
  return out as unknown as DocSlice
}

let toastTimer: ReturnType<typeof setTimeout> | null = null

export const useStore = create<AppState>((set, get) => ({
  info: null,
  dirty: false,
  currentPage: 0,
  zoom: 1,
  fitWidthTick: 0,
  fitPageTick: 0,
  viewMode: 'scroll',
  spread: 1,
  cover: true,
  tabs: [],
  activeTabId: null,
  activeDocId: 0,
  sidebar: 'thumbnails',
  sidebarWidth: 210,
  tool: 'select',
  highlightColor: '#ffe04d',
  textFont: 'Malgun Gothic',
  textSize: 18,
  textColor: '#d11a1a',
  pendingImage: null,
  selection: null,
  selectedImage: null,
  panMode: false,
  chromeHidden: false,
  fullscreen: false,
  chromePeek: false,
  epubTheme: 'light',
  epubFont: '',
  readingFonts: null,
  highlightStyle: 'highlight',
  cardDraft: null,
  ocrLayers: {},
  notes: [],
  noteMarks: {},
  epubNotes: [],
  showSupport: false,
  showPrint: false,
  dragPage: null,
  epoch: 0,
  busy: null,
  toast: null,
  scrollTarget: null,
  scrollTargetY: null,
  navSeq: 0,
  canUndo: false,
  canRedo: false,
  findOpen: false,
  findQuery: '',
  findHits: [],
  findIndex: -1,
  findDocId: 0,
  findStatus: 'idle',
  findCapped: false,
  findFocusTick: 0,
  appVersion: '',
  update: null,

  set: (partial) => set(partial),

  applyEdit: (info) =>
    set({
      info,
      dirty: true,
      epoch: get().epoch + 1,
      currentPage: Math.min(get().currentPage, info.pageCount - 1),
      selection: null,
      selectedImage: null
    }),

  gotoPage: (page) => {
    const info = get().info
    if (!info) return
    const p = Math.max(0, Math.min(info.pageCount - 1, page))
    set({ scrollTarget: p, scrollTargetY: null, currentPage: p, navSeq: get().navSeq + 1 })
  },

  gotoPageAt: (page, y) => {
    const info = get().info
    if (!info) return
    const p = Math.max(0, Math.min(info.pageCount - 1, page))
    set({ scrollTarget: p, scrollTargetY: y, currentPage: p, navSeq: get().navSeq + 1 })
  },

  updateDoc: (docId, fn) => {
    const s = get()
    if (s.activeTabId != null && s.activeDocId === docId) {
      set(fn(sliceOf(s)))
      return
    }
    if (!s.tabs.some((t) => t.docId === docId)) return
    set({
      tabs: s.tabs.map((t) => (t.docId === docId ? { ...t, snapshot: { ...t.snapshot, ...fn(t.snapshot) } } : t))
    })
  },

  showToast: (message) => {
    if (toastTimer) clearTimeout(toastTimer)
    set({ toast: message })
    toastTimer = setTimeout(() => set({ toast: null }), 4000)
  },

  openTab: (docId, info, page = 0) => {
    const s = get()
    const saved =
      s.activeTabId != null
        ? s.tabs.map((t) => (t.id === s.activeTabId ? { ...t, snapshot: sliceOf(s) } : t))
        : s.tabs
    const id = nextTabId++
    const start = Math.max(0, Math.min(info.pageCount - 1, page))
    const slice: DocSlice = { ...EMPTY_SLICE, info, currentPage: start, scrollTarget: start }
    set({
      tabs: [...saved, { id, docId, snapshot: slice }],
      activeTabId: id,
      activeDocId: docId,
      ...slice
    })
  },

  switchTab: (tabId) => {
    const s = get()
    if (tabId === s.activeTabId) return
    const target = s.tabs.find((t) => t.id === tabId)
    if (!target) return
    const saved =
      s.activeTabId != null
        ? s.tabs.map((t) => (t.id === s.activeTabId ? { ...t, snapshot: sliceOf(s) } : t))
        : s.tabs
    set({
      tabs: saved,
      activeTabId: tabId,
      activeDocId: target.docId,
      ...target.snapshot,
      scrollTarget: target.snapshot.currentPage,
      scrollTargetY: null,
      navSeq: target.snapshot.navSeq + 1
    })
  },

  removeTab: (tabId) => {
    const s = get()
    const idx = s.tabs.findIndex((t) => t.id === tabId)
    if (idx < 0) return
    const remaining = s.tabs.filter((t) => t.id !== tabId)
    // 비활성 탭 닫기 — 활성 상태 그대로
    if (s.activeTabId !== tabId) {
      set({ tabs: remaining })
      return
    }
    // 마지막 탭 닫기 → 시작 화면
    if (remaining.length === 0) {
      set({ tabs: [], activeTabId: null, activeDocId: 0, ...EMPTY_SLICE })
      return
    }
    // 활성 탭 닫기 → 이웃 탭 활성화
    const next = remaining[Math.min(idx, remaining.length - 1)]
    set({
      tabs: remaining,
      activeTabId: next.id,
      activeDocId: next.docId,
      ...next.snapshot,
      scrollTarget: next.snapshot.currentPage,
      scrollTargetY: null,
      navSeq: next.snapshot.navSeq + 1
    })
  }
}))
