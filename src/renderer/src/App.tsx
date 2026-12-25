import { useEffect, useRef, useState } from 'react'
import { useStore } from './state/store'
import Toolbar from './components/Toolbar'
import TabBar from './components/TabBar'
import Viewer from './components/Viewer'
import GridView from './components/GridView'
import SlideView from './components/SlideView'
import { toggleViewMode } from './lib/view-mode'
import ThumbnailPanel from './components/ThumbnailPanel'
import BookmarkPanel from './components/BookmarkPanel'
import StatusBar from './components/StatusBar'
import SupportModal from './components/SupportModal'
import PrintModal from './components/PrintModal'
import FindBar from './components/FindBar'
import UpdateBanner from './components/UpdateBanner'
import NotesPanel from './components/NotesPanel'
import QuoteCardModal from './components/QuoteCardModal'
import { exitChrome, toggleChrome, toggleFullscreen } from './lib/chrome'
import { initReading, setEpubTheme } from './lib/reading'
import { AUTO_CHECK_DELAY, runUpdateCheck } from './lib/update'
import { closeFind, findStep, installFindAutoRerun, openFind } from './lib/finder'
import { EPUB_FONT, isOpenableDocPath } from '../../shared/doc-kind'
import {
  addBookmarkAtCurrentPage,
  changeEpubFontSize,
  closeTabById,
  convertEpubToPdf,
  copySelection,
  deleteSelectedOrPage,
  deselectImage,
  exportDoc,
  exportImagesToFolder,
  ocrCurrentPage,
  openFile,
  redo,
  refreshPages,
  saveAllAndClose,
  saveFile,
  undo
} from './lib/actions'
import * as actions from './lib/actions'
import type { MenuAction } from '../../shared/types'

declare global {
  interface Window {
    __icepdf?: { actions: typeof actions; state: () => ReturnType<typeof useStore.getState> }
  }
}

/** 활성 탭 기준 이웃 탭으로 순환 전환 */
function cycleTab(dir: 1 | -1): void {
  const s = useStore.getState()
  if (s.tabs.length < 2 || s.activeTabId == null) return
  const i = s.tabs.findIndex((t) => t.id === s.activeTabId)
  const next = s.tabs[(i + dir + s.tabs.length) % s.tabs.length]
  s.switchTab(next.id)
}

function handleMenuAction(action: MenuAction): void {
  const s = useStore.getState()
  switch (action) {
    case 'open':
    case 'newTab':
      void openFile()
      break
    case 'closeTab':
      if (s.activeTabId != null) void closeTabById(s.activeTabId)
      break
    case 'nextTab':
      cycleTab(1)
      break
    case 'prevTab':
      cycleTab(-1)
      break
    case 'save':
      void saveFile()
      break
    case 'saveAs':
      void saveFile(true)
      break
    case 'print':
      if (s.info) s.set({ showPrint: true })
      break
    case 'convertToPdf':
      void convertEpubToPdf()
      break
    case 'find':
      if (!s.showPrint && !s.showSupport) openFind()
      break
    case 'findNext':
      if (!s.showPrint && !s.showSupport) findStep(1)
      break
    case 'findPrev':
      if (!s.showPrint && !s.showSupport) findStep(-1)
      break
    case 'epubFontUp':
      void changeEpubFontSize(EPUB_FONT.step)
      break
    case 'epubFontDown':
      void changeEpubFontSize(-EPUB_FONT.step)
      break
    case 'undo':
      void undo()
      break
    case 'redo':
      void redo()
      break
    case 'exportMarkdown':
      void exportDoc('markdown')
      break
    case 'exportHwpx':
      void exportDoc('hwpx')
      break
    case 'exportImages':
      void exportImagesToFolder()
      break
    case 'addBookmark':
      void addBookmarkAtCurrentPage()
      break
    case 'ocr':
      void ocrCurrentPage()
      break
    case 'zoomIn':
      s.set({ zoom: Math.min(8, s.zoom * 1.2) })
      break
    case 'zoomOut':
      s.set({ zoom: Math.max(0.1, s.zoom / 1.2) })
      break
    case 'fitWidth':
      s.set({ fitWidthTick: s.fitWidthTick + 1 })
      break
    case 'fitPage':
      s.set({ fitPageTick: s.fitPageTick + 1 })
      break
    case 'toggleGrid':
      toggleViewMode('grid')
      break
    case 'toggleSlide':
      toggleViewMode('slide')
      break
    case 'toggleSidebar':
      s.set({ sidebar: s.sidebar ? null : 'thumbnails' })
      break
    case 'toggleFullscreen':
      toggleFullscreen()
      break
    case 'toggleChrome':
      toggleChrome()
      break
    case 'themeLight':
      void setEpubTheme('light')
      break
    case 'themeSepia':
      void setEpubTheme('sepia')
      break
    case 'themeDark':
      void setEpubTheme('dark')
      break
    case 'showNotes':
      if (s.info) s.set({ sidebar: 'notes', chromeHidden: false, chromePeek: false })
      break
    case 'support':
      s.set({ showSupport: true })
      break
    case 'checkUpdate':
      void runUpdateCheck(true)
      break
  }
}

/** 숨긴 도구가 위쪽 끝에서 잠깐 나타났다가, 마우스가 떠나면 이만큼 뒤에 다시 숨는다 (ms) */
const PEEK_HIDE_DELAY = 450

export default function App(): React.JSX.Element {
  const info = useStore((s) => s.info)
  const sidebar = useStore((s) => s.sidebar)
  const sidebarWidth = useStore((s) => s.sidebarWidth)
  const viewMode = useStore((s) => s.viewMode)
  const busy = useStore((s) => s.busy)
  const toast = useStore((s) => s.toast)
  const dirty = useStore((s) => s.dirty)
  // 문서가 없으면(마지막 탭을 닫으면) 도구는 항상 보인다 — 숨긴 채 닫아도 되살릴 길이 남게
  const chromeHidden = useStore((s) => s.chromeHidden && !!s.info)
  const chromePeek = useStore((s) => s.chromePeek)
  const readingTheme = useStore((s) => (s.info?.kind === 'epub' ? s.epubTheme : undefined))
  const set = useStore((s) => s.set)
  const peekTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [dragOver, setDragOver] = useState(false)
  const contentRef = useRef<HTMLDivElement>(null)
  const resizing = useRef(false)

  useEffect(() => window.icepdf.onMenuAction(handleMenuAction), [])

  // 저장된 EPUB 읽기 테마 적용 + 읽던 곳 추적 시작
  useEffect(() => {
    void initReading()
  }, [])

  // 연결 프로그램으로 열기 / 두 번째 인스턴스
  useEffect(() => {
    window.icepdf.getInitialFile().then((p) => {
      if (p) void openFile(p)
    })
    return window.icepdf.onOpenFile((p) => void openFile(p))
  }, [])

  // e2e 테스트 훅
  useEffect(() => {
    window.__icepdf = { actions, state: () => useStore.getState() }
  }, [])

  // 찾기 막대가 열린 채 문서가 바뀌면(탭 전환·편집·EPUB 글자 크기) 자동 재검색
  useEffect(() => installFindAutoRerun(), [])

  // 버전 표시 + 실행 직후 새 버전 확인 (설치본에서만 실제 요청 — 메인이 판단)
  useEffect(() => {
    void window.icepdf.getVersion().then((v) => useStore.getState().set({ appVersion: v }))
    const t = setTimeout(() => void runUpdateCheck(false), AUTO_CHECK_DELAY)
    return () => clearTimeout(t)
  }, [])

  useEffect(() => {
    const title = info ? `${dirty ? '● ' : ''}${info.title} — ICEPDF` : 'ICEPDF'
    void window.icepdf.setTitle(title)
  }, [info, dirty])

  // 저장 안 한 변경 여부를 메인에 동기화 → 창 닫기 시 확인 다이얼로그 판단용
  const hasUnsaved = useStore(
    (s) => s.dirty || s.tabs.some((t) => t.id !== s.activeTabId && t.snapshot.dirty)
  )
  useEffect(() => {
    void window.icepdf.setUnsaved(hasUnsaved)
  }, [hasUnsaved])

  // 창 닫기 다이얼로그에서 "저장" 선택 → 전부 저장 후 닫기
  useEffect(() => window.icepdf.onSaveAllThenClose(() => void saveAllAndClose()), [])

  // 사이드바 리사이즈 (#4)
  useEffect(() => {
    const onMove = (e: PointerEvent): void => {
      if (!resizing.current) return
      const w = Math.max(140, Math.min(480, e.clientX))
      useStore.getState().set({ sidebarWidth: w })
    }
    const onUp = (): void => {
      resizing.current = false
      document.body.style.cursor = ''
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
  }, [])

  // 스페이스바 손도구 패닝 (#D)
  useEffect(() => {
    const isTyping = (): boolean => {
      const tag = document.activeElement?.tagName
      return tag === 'INPUT' || tag === 'TEXTAREA'
    }
    const down = (e: KeyboardEvent): void => {
      // 스페이스 반복 keydown도 기본 스크롤을 막아야 손툴만 동작 (#a)
      if (e.code === 'Space' && !isTyping()) {
        e.preventDefault()
        if (!e.repeat) useStore.getState().set({ panMode: true })
      }
    }
    const up = (e: KeyboardEvent): void => {
      if (e.code === 'Space') useStore.getState().set({ panMode: false })
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
    }
  }, [])

  // 단축키
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const tag = (e.target as HTMLElement).tagName
      const inInput = tag === 'INPUT' || tag === 'TEXTAREA'
      const s = useStore.getState()
      // 새로고침은 입력 포커스 중에도 동작 (멈춘 페이지 복구)
      if (e.key === 'F5' || (e.ctrlKey && e.key.toLowerCase() === 'r')) {
        e.preventDefault()
        refreshPages()
        return
      }
      // 찾기도 입력 포커스 중에 동작 (찾기 입력칸에서 Ctrl+F = 다시 전체 선택).
      // e.code로 판별 — 한글 입력 상태에서는 e.key가 'ㄹ'이 된다.
      // 문장 카드 창이 떠 있으면 뒤 문서 단축키(Delete=쪽 삭제 등)를 막고 Esc만 받는다
      if (s.cardDraft) {
        if (e.key === 'Escape') s.set({ cardDraft: null })
        return
      }
      // 모달(인쇄·후원)이 떠 있으면 무시 — 뒤에서 찾기 막대가 포커스를 가져가 모달 입력이 뒤 문서로 새는 것 방지
      const modalOpen = s.showPrint || s.showSupport
      const isFind = e.ctrlKey && !e.altKey && !e.shiftKey && e.code === 'KeyF'
      if ((isFind || e.key === 'F3') && modalOpen) return
      if (isFind) {
        e.preventDefault()
        openFind()
        return
      }
      if (e.key === 'F3') {
        e.preventDefault()
        findStep(e.shiftKey ? -1 : 1)
        return
      }
      // PageUp/PageDown은 쪽 번호·찾기 입력칸 포커스 중에도 보기 방식에 맞춰 이동.
      // 텍스트 편집(textarea)에서는 커서 이동이 우선이므로 제외.
      const slide = s.viewMode === 'slide'
      if ((e.key === 'PageDown' || e.key === 'PageUp') && s.info && !modalOpen && tag !== 'TEXTAREA') {
        e.preventDefault()
        const direction = e.key === 'PageDown' ? 1 : -1
        if (slide) {
          s.gotoPage(s.currentPage + direction)
        } else {
          const scroller = contentRef.current?.querySelector<HTMLElement>(
            s.viewMode === 'grid' ? '.grid-body' : '.viewer'
          )
          // 읽던 문맥이 이어지도록 화면의 10%를 겹쳐 스크롤한다.
          scroller?.scrollBy({ top: direction * scroller.clientHeight * 0.9, behavior: 'smooth' })
        }
        return
      }
      // Tab = 도구 숨기기/보이기. 입력칸 중에는 쪽 번호·찾기 칸에서만 (책갈피 이름 바꾸기 등
      // 다른 칸의 Tab·Shift+Tab 포커스 이동은 그대로 둔다)
      const navInput = inInput && !!(e.target as HTMLElement).closest('.tb-page, .find-bar')
      if (e.key === 'Tab' && !e.ctrlKey && !e.altKey && s.info && !modalOpen && (!inInput || (navInput && !e.shiftKey))) {
        e.preventDefault()
        if (inInput) (e.target as HTMLElement).blur()
        toggleChrome()
        return
      }
      if (inInput) return
      // 되돌리기 / 다시하기 (텍스트 편집 중에는 textarea가 stopPropagation → 네이티브 실행취소)
      if (e.ctrlKey && (e.key === 'z' || e.key === 'Z')) {
        e.preventDefault()
        if (e.shiftKey) void redo()
        else void undo()
        return
      }
      if (e.ctrlKey && (e.key === 'y' || e.key === 'Y')) {
        e.preventDefault()
        void redo()
        return
      }
      if (e.ctrlKey && e.key === 'Tab') {
        // Ctrl+T / Ctrl+W는 메뉴 가속기가 담당 (중복 발화 방지). 순환만 여기서.
        e.preventDefault()
        cycleTab(e.shiftKey ? -1 : 1)
      } else if (e.ctrlKey && e.key.toLowerCase() === 'c') {
        // OCR 텍스트 레이어 등 네이티브 선택이 있으면 브라우저 기본 복사에 맡긴다
        if ((window.getSelection()?.toString() ?? '').trim()) return
        void copySelection()
      } else if (e.key === 'Delete' && s.info) {
        void deleteSelectedOrPage()
      } else if (e.key === 'Escape') {
        if (s.findOpen) closeFind()
        else if (s.fullscreen || s.chromeHidden) exitChrome()
        else if (s.selectedImage) deselectImage()
        else if (slide && !s.selection && !s.pendingImage && s.tool !== 'image') toggleViewMode('slide')
        else s.set({ selection: null, pendingImage: null, tool: s.tool === 'image' ? 'select' : s.tool })
      } else if (slide && (e.key === 'ArrowRight' || e.key === 'ArrowDown') && s.info) {
        e.preventDefault()
        s.gotoPage(s.currentPage + 1)
      } else if (slide && (e.key === 'ArrowLeft' || e.key === 'ArrowUp') && s.info) {
        e.preventDefault()
        s.gotoPage(s.currentPage - 1)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // 외부 파일 드래그인지(책갈피 등 내부 드래그와 구분) — 내부 드래그는 자식이 처리
  const isFileDrag = (e: React.DragEvent): boolean =>
    Array.from(e.dataTransfer?.types ?? []).includes('Files')

  // 드래그드롭으로 PDF·EPUB 열기 (#1)
  const onDrop = (e: React.DragEvent): void => {
    if (!isFileDrag(e)) return
    e.preventDefault()
    setDragOver(false)
    const file = e.dataTransfer.files[0]
    if (!file) return
    if (!isOpenableDocPath(file.name)) {
      useStore.getState().showToast('PDF 또는 EPUB 파일만 열 수 있습니다')
      return
    }
    const path = window.icepdf.pathForFile(file)
    if (path) void openFile(path)
  }

  const showPeek = (): void => {
    if (peekTimer.current) clearTimeout(peekTimer.current)
    peekTimer.current = null
    if (!useStore.getState().chromePeek) set({ chromePeek: true })
  }
  const hidePeekSoon = (): void => {
    if (peekTimer.current) clearTimeout(peekTimer.current)
    peekTimer.current = setTimeout(() => set({ chromePeek: false }), PEEK_HIDE_DELAY)
  }

  return (
    <div
      data-reading-theme={readingTheme}
      className="app"
      onDragOver={(e) => {
        if (!isFileDrag(e)) return // 책갈피 순서 변경 등 내부 드래그는 가로채지 않음
        e.preventDefault()
        if (!dragOver) setDragOver(true)
      }}
      onDragLeave={(e) => {
        if (e.relatedTarget === null) setDragOver(false)
      }}
      onDrop={onDrop}
    >
      {!chromeHidden && <TabBar />}
      {!chromeHidden && <Toolbar />}
      {chromeHidden && (
        // 숨긴 도구: 위쪽 끝에 마우스를 대면 탭 막대·툴바가 문서 위에 겹쳐 잠깐 나타난다
        <div className="chrome-hotzone" onMouseEnter={showPeek} />
      )}
      {chromeHidden && chromePeek && (
        <div className="chrome-peek" onMouseEnter={showPeek} onMouseLeave={hidePeekSoon}>
          <TabBar />
          <Toolbar />
        </div>
      )}
      <div className="main">
        {info && sidebar && !chromeHidden && (
          <>
            <div className="sidebar" style={{ width: sidebarWidth }}>
              <div className="sidebar-tabs">
                <button className={sidebar === 'thumbnails' ? 'active' : ''} onClick={() => set({ sidebar: 'thumbnails' })}>페이지</button>
                <button className={sidebar === 'bookmarks' ? 'active' : ''} onClick={() => set({ sidebar: 'bookmarks' })}>
                  {info.kind === 'epub' ? '목차' : '책갈피'}
                </button>
                <button className={sidebar === 'notes' ? 'active' : ''} onClick={() => set({ sidebar: 'notes' })}>밑줄</button>
              </div>
              <div className="sidebar-body">
                {sidebar === 'thumbnails' ? <ThumbnailPanel /> : sidebar === 'notes' ? <NotesPanel /> : <BookmarkPanel />}
              </div>
            </div>
            <div
              className="sidebar-resizer"
              onPointerDown={() => {
                resizing.current = true
                document.body.style.cursor = 'col-resize'
              }}
              title="드래그하여 너비 조정"
            />
          </>
        )}
        <div ref={contentRef} className="content">
          {info && <FindBar />}
          {!info ? (
            <div className="welcome">
              <h1>ICEPDF</h1>
              <p>PDF 보기 · 편집 · 한글(HWPX)/Markdown 변환 · EPUB 읽기/PDF 변환</p>
              <button onClick={() => void openFile()}>📂 PDF·EPUB 열기 (Ctrl+O)</button>
              <p className="welcome-hint">또는 이 창에 PDF·EPUB 파일을 끌어다 놓으세요</p>
            </div>
          ) : viewMode === 'grid' ? (
            <GridView />
          ) : viewMode === 'slide' ? (
            <SlideView />
          ) : (
            <Viewer />
          )}
        </div>
      </div>
      {!chromeHidden && <StatusBar />}
      {busy && (
        <div className="busy-overlay">
          <div className="busy-box">{busy}</div>
        </div>
      )}
      {dragOver && <div className="drop-overlay">여기에 PDF·EPUB을 놓으세요</div>}
      <SupportModal />
      <PrintModal />
      <QuoteCardModal />
      <UpdateBanner />
      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}
