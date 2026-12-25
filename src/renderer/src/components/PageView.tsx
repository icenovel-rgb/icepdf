import { useEffect, useMemo, useRef, useState } from 'react'
import { useStore, type SelectedImage } from '../state/store'
import { usePageImage } from '../lib/images'
import { deviceSize, renderSize } from '../lib/pixel-grid'
import { useDevicePixelRatio } from '../lib/use-dpr'
import { useSettled } from '../lib/use-settled'
import { eng } from '../lib/engine'
import { hitsForPage } from '../lib/find'
import PageCanvas from './PageCanvas'
import {
  applyTextResize,
  bringToFront,
  commitImageTransform,
  deselectImage,
  eraseAt,
  flipImage,
  highlightSelection,
  placeImage,
  placeText,
  rerenderText,
  rotateImageBy,
  selectImageAt,
  sendToBack,
  updateSelectedImageLocal
} from '../lib/actions'
import { CURSOR_ERASER, CURSOR_ROTATE } from '../lib/cursors'
import Icon from './Icon'
import SelectionPopup from './SelectionPopup'
import { buildSelection, dragParts, selectionPart, type DragPoint } from '../lib/selection'
import type { LinkInfo, PageInfo, Quad, Rect } from '../../../shared/types'

interface Props {
  page: number
  visible: boolean
  /** 줌 대체값 (슬라이드 보기 등) — 없으면 스토어 zoom 사용 */
  scale?: number
}

type Corner = 'nw' | 'ne' | 'sw' | 'se'

function quadToBox(q: Quad, zoom: number): { left: number; top: number; width: number; height: number } {
  const x0 = Math.min(q[0], q[4])
  const y0 = Math.min(q[1], q[3])
  const x1 = Math.max(q[2], q[6])
  const y1 = Math.max(q[5], q[7])
  return { left: x0 * zoom, top: y0 * zoom, width: (x1 - x0) * zoom, height: (y1 - y0) * zoom }
}

function norm(a: number, b: number): [number, number] {
  return a <= b ? [a, b] : [b, a]
}

const ROT_HANDLE_OFFSET = 26 // px
/** 다른 문서의 찾기 결과일 때 쓰는 고정 빈 배열 (셀렉터가 매번 새 배열을 내면 무한 리렌더) */
const NO_HITS: never[] = []
/** 끌다가 보기 창 위·아래 끝 이만큼(px) 안에 들어가면 자동 스크롤 */
const AUTOSCROLL_EDGE = 44
const AUTOSCROLL_MAX = 26
/** 이만큼(px) 움직여야 끌기로 본다 — 그냥 클릭(이미지 고르기 등)이 선택·자동 스크롤이 되지 않게 */
const DRAG_THRESHOLD = 4
/** 배율이 이만큼(ms) 멈춰야 새로 그린다 — 그동안은 앞 그림을 늘려 보여준다 */
const ZOOM_SETTLE_MS = 120

/** 화면 좌표 → 그 아래(없으면 가장 가까운) 쪽과 그 쪽 좌표(pt) — 쪽을 넘어 끌 때 */
function pointOnPages(clientX: number, clientY: number, pages: PageInfo[]): DragPoint | null {
  let best: DragPoint | null = null
  let bestD = Infinity
  for (const el of document.querySelectorAll<HTMLElement>('.page-view[data-page]')) {
    const page = Number(el.dataset.page)
    const info = pages[page]
    if (!info) continue
    const r = el.getBoundingClientRect()
    const dx = clientX < r.left ? r.left - clientX : clientX > r.right ? clientX - r.right : 0
    const dy = clientY < r.top ? r.top - clientY : clientY > r.bottom ? clientY - r.bottom : 0
    const d = Math.hypot(dx, dy)
    if (d >= bestD) continue
    bestD = d
    const z = r.width / info.width || 1
    best = {
      page,
      x: Math.max(0, Math.min(info.width, (clientX - r.left) / z)),
      y: Math.max(0, Math.min(info.height, (clientY - r.top) / z))
    }
  }
  return best
}

export default function PageView({ page, visible, scale }: Props): React.JSX.Element {
  const info = useStore((s) => s.info)
  const storeZoom = useStore((s) => s.zoom)
  const activeDocId = useStore((s) => s.activeDocId)
  const zoom = scale ?? storeZoom
  const epoch = useStore((s) => s.epoch)
  const tool = useStore((s) => s.tool)
  const selection = useStore((s) => s.selection)
  const pendingImage = useStore((s) => s.pendingImage)
  const highlightColor = useStore((s) => s.highlightColor)
  const textFont = useStore((s) => s.textFont)
  const textSize = useStore((s) => s.textSize)
  const textColor = useStore((s) => s.textColor)
  const selectedImage = useStore((s) => s.selectedImage)
  const ocrWords = useStore((s) => s.ocrLayers[page])
  const panMode = useStore((s) => s.panMode)
  const set = useStore((s) => s.set)
  const findHits = useStore((s) => (s.findDocId === s.activeDocId ? s.findHits : NO_HITS))
  const findIndex = useStore((s) => s.findIndex)
  const noteMarks = useStore((s) => s.noteMarks[page])
  const darkPaper = useStore((s) => s.epubTheme === 'dark' && s.info?.kind === 'epub')
  const pageHits = useMemo(() => hitsForPage(findHits, page), [findHits, page])

  const ref = useRef<HTMLDivElement>(null)
  const drag = useRef<
    | null
    | { mode: 'select-text'; start: DragPoint; startClient: { x: number; y: number }; moved: boolean }
    | { mode: 'place-image'; start: [number, number] }
    | { mode: 'img-move'; start: [number, number]; startSel: SelectedImage }
    | { mode: 'img-resize'; corner: Corner; startSel: SelectedImage }
    | { mode: 'img-rotate'; startSel: SelectedImage }
  >(null)
  const selSeq = useRef(0)
  const rafPending = useRef(false)
  /** 끌기 중 마지막 포인터 화면 좌표 (자동 스크롤 중에도 다시 계산) */
  const lastClient = useRef<{ x: number; y: number } | null>(null)
  const autoScroll = useRef<number | null>(null)
  const pendingSel = useRef<Promise<void>>(Promise.resolve())
  /** 엔진에 보낸 선택 요청이 끝나기 전 새 좌표 — 끝나면 최신 것 하나만 다시 묻는다(큐 적체 방지) */
  const selBusy = useRef(false)
  const selQueued = useRef<{ a: DragPoint; b: DragPoint } | null>(null)
  const [placeRect, setPlaceRect] = useState<Rect | null>(null)
  /** 글자를 끌어 고르는 중(어느 쪽에서든) — 끝나야 선택 팝업을 띄운다 */
  const dragging = useStore((s) => s.dragPage !== null)
  const [links, setLinks] = useState<LinkInfo[]>([])
  // 텍스트 추가 툴: 페이지 위 인라인 편집기 (page 좌표). edit가 있으면 기존 텍스트 수정.
  const [textDraft, setTextDraft] = useState<
    { x: number; y: number; edit?: { sel: SelectedImage } } | null
  >(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const textCancel = useRef(false)
  /** 편집기가 실제로 포커스를 받았는지 — 클릭 시 포커스 가로채기로 인한 즉시 blur를 무시 */
  const textReady = useRef(false)

  // 텍스트 편집기 포커스 — 클릭의 기본 포커스 이동이 끝난 다음 프레임에 줘야
  // 갓 마운트된 textarea가 곧바로 blur되어 닫히지 않는다.
  useEffect(() => {
    if (!textDraft) {
      textReady.current = false
      return
    }
    const id = requestAnimationFrame(() => textareaRef.current?.focus())
    return () => cancelAnimationFrame(id)
  }, [textDraft])

  // 끌던 쪽이 화면에서 내려가면(슬라이드 보기에서 쪽이 바뀌는 등) 끌기 상태를 풀어 선택 막대가 다시 뜨게
  useEffect(
    () => () => {
      if (drag.current?.mode === 'select-text') useStore.getState().set({ dragPage: null })
      drag.current = null
      if (autoScroll.current !== null) cancelAnimationFrame(autoScroll.current)
    },
    []
  )

  const pageInfo = info?.pages[page]
  const dpr = useDevicePixelRatio()
  const drawnZoom = useSettled(zoom, ZOOM_SETTLE_MS)
  const pageW = pageInfo?.width ?? 612
  const pageH = pageInfo?.height ?? 792
  const target = renderSize(deviceSize(pageW * drawnZoom, pageH * drawnZoom, dpr))
  const url = usePageImage(activeDocId, page, target, epoch, visible && !!pageInfo)

  // 페이지 하이퍼링크 로드 — 편집(epoch)으로 페이지 구성이 바뀌면 다시 가져온다.
  useEffect(() => {
    if (!visible || !pageInfo) {
      setLinks([])
      return
    }
    let alive = true
    eng('getLinks', { page })
      .then((ls) => alive && setLinks(ls))
      .catch(() => alive && setLinks([]))
    return () => {
      alive = false
    }
  }, [activeDocId, page, epoch, visible, !!pageInfo])

  if (!pageInfo) return <div />

  const cssW = pageInfo.width * zoom
  const cssH = pageInfo.height * zoom
  const imgSel = tool === 'select' && selectedImage && selectedImage.page === page ? selectedImage : null

  const toPagePoint = (e: React.PointerEvent): [number, number] => {
    const r = ref.current!.getBoundingClientRect()
    const x = Math.max(0, Math.min(pageInfo.width, (e.clientX - r.left) / zoom))
    const y = Math.max(0, Math.min(pageInfo.height, (e.clientY - r.top) / zoom))
    return [x, y]
  }

  /** 끌기 시작점 → 지금 포인터까지 선택 (쪽을 넘으면 쪽마다 나눠 엔진에 묻는다) */
  const updateSelection = (a: DragPoint, b: DragPoint): Promise<void> => {
    const seq = ++selSeq.current
    const doc = useStore.getState().info
    if (!doc) return Promise.resolve()
    const reqs = dragParts(a, b, doc.pages, doc.kind)
    const run = Promise.all(reqs.map((r) => eng('selection', r).then((result) => ({ page: r.page, result }))))
      .then((results) => {
        if (seq === selSeq.current) set({ selection: buildSelection(results, b.page) })
      })
      .catch(() => undefined)
    pendingSel.current = run
    return run
  }

  /** 끌기 중 선택 — 요청은 한 번에 하나, 그 사이 움직임은 마지막 좌표만 남긴다 */
  const requestSelection = (a: DragPoint, b: DragPoint): void => {
    if (selBusy.current) {
      selQueued.current = { a, b }
      return
    }
    selBusy.current = true
    void updateSelection(a, b).finally(() => {
      selBusy.current = false
      const next = selQueued.current
      selQueued.current = null
      if (next && drag.current?.mode === 'select-text') requestSelection(next.a, next.b)
    })
  }

  /** 마지막 포인터 위치의 쪽 좌표 (쪽 밖이면 가장 가까운 쪽) */
  const dragEnd = (): DragPoint | null => {
    const c = lastClient.current
    const doc = useStore.getState().info
    return c && doc ? pointOnPages(c.x, c.y, doc.pages) : null
  }

  const stopAutoScroll = (): void => {
    if (autoScroll.current !== null) cancelAnimationFrame(autoScroll.current)
    autoScroll.current = null
  }

  /** 끌다가 보기 창 위·아래 끝에 닿으면 그쪽으로 스크롤하며 선택을 늘린다 */
  const startAutoScroll = (): void => {
    stopAutoScroll()
    const tick = (): void => {
      const d = drag.current
      const viewer = ref.current?.closest('.viewer') as HTMLElement | null
      const c = lastClient.current
      if (!d || d.mode !== 'select-text' || !viewer) {
        autoScroll.current = null
        return
      }
      if (c && d.moved) {
        const r = viewer.getBoundingClientRect()
        const top = r.top + AUTOSCROLL_EDGE
        const bottom = r.bottom - AUTOSCROLL_EDGE
        const over = c.y < top ? c.y - top : c.y > bottom ? c.y - bottom : 0
        if (over !== 0) {
          const step = Math.sign(over) * Math.min(AUTOSCROLL_MAX, 3 + Math.abs(over) * 0.45)
          const before = viewer.scrollTop
          viewer.scrollTop += step
          const end = viewer.scrollTop !== before ? dragEnd() : null
          if (end) requestSelection(d.start, end)
        }
      }
      autoScroll.current = requestAnimationFrame(tick)
    }
    autoScroll.current = requestAnimationFrame(tick)
  }

  const cornerAt = (pt: [number, number], rect: Rect): Corner | null => {
    const tol = 10 / zoom
    const [x0, y0, x1, y1] = rect
    const near = (px: number, py: number): boolean => Math.abs(pt[0] - px) < tol && Math.abs(pt[1] - py) < tol
    if (near(x0, y0)) return 'nw'
    if (near(x1, y0)) return 'ne'
    if (near(x0, y1)) return 'sw'
    if (near(x1, y1)) return 'se'
    return null
  }

  const onRotateHandle = (pt: [number, number], rect: Rect): boolean => {
    const cx = (rect[0] + rect[2]) / 2
    const hy = rect[1] - ROT_HANDLE_OFFSET / zoom
    const tol = 11 / zoom
    return Math.abs(pt[0] - cx) < tol && Math.abs(pt[1] - hy) < tol
  }

  const inRect = (pt: [number, number], rect: Rect): boolean =>
    pt[0] >= rect[0] && pt[0] <= rect[2] && pt[1] >= rect[1] && pt[1] <= rect[3]

  /** 인라인 텍스트 편집 종료 — 취소가 아니면 입력 내용을 Stamp로 배치 */
  const commitTextDraft = (): void => {
    // 편집기가 아직 포커스를 받기 전(클릭 포커스 가로채기)의 즉시 blur는 무시 — 편집 유지
    if (!textReady.current) return
    const d = textDraft
    const value = textareaRef.current?.value ?? ''
    textReady.current = false
    setTextDraft(null)
    if (!d || textCancel.current) {
      textCancel.current = false
      return
    }
    if (value.trim()) {
      if (d.edit) {
        // 기존 텍스트 내용 수정 — 그 사이 툴바로 스타일을 바꿨으면 라이브 선택을 우선
        const live = useStore.getState().selectedImage
        const base =
          live?.text && live.page === d.edit.sel.page && live.index === d.edit.sel.index ? live : d.edit.sel
        if (base.text) void rerenderText(base, { ...base.text, content: value })
      } else {
        void placeText(page, d.x, d.y, value, { font: textFont, size: textSize, color: textColor })
      }
    }
    textCancel.current = false
  }

  // 선택된 텍스트를 더블클릭하면 내용 재편집 (읽기 도구일 때)
  const onDoubleClick = async (e: React.PointerEvent | React.MouseEvent): Promise<void> => {
    if (tool !== 'select' || useStore.getState().panMode) return
    const r = ref.current!.getBoundingClientRect()
    const x = Math.max(0, Math.min(pageInfo.width, (e.clientX - r.left) / zoom))
    const y = Math.max(0, Math.min(pageInfo.height, (e.clientY - r.top) / zoom))
    const picked = await selectImageAt(page, x, y)
    const sel = useStore.getState().selectedImage
    if (picked && sel?.text && sel.page === page) {
      setTextDraft({ x: sel.rect[0], y: sel.rect[1], edit: { sel } })
    }
  }

  const onPointerDown = (e: React.PointerEvent): void => {
    if (e.button !== 0 || useStore.getState().panMode) return
    const pt = toPagePoint(e)

    if (tool === 'text') {
      // 편집 중이면 이번 클릭은 종료(블러가 커밋) 용도 — 새 편집기는 다음 클릭에서
      if (textDraft || textareaRef.current) return
      setTextDraft({ x: pt[0], y: pt[1] })
      set({ selection: null, selectedImage: null })
      return
    }

    ref.current!.setPointerCapture(e.pointerId)

    if (tool === 'eraser') {
      void eraseAt(page, pt[0], pt[1])
      return
    }
    if (tool === 'image' && pendingImage) {
      drag.current = { mode: 'place-image', start: pt }
      setPlaceRect([pt[0], pt[1], pt[0], pt[1]])
      return
    }
    if (imgSel) {
      if (onRotateHandle(pt, imgSel.rect)) {
        drag.current = { mode: 'img-rotate', startSel: imgSel }
        return
      }
      const corner = cornerAt(pt, imgSel.rect)
      if (corner) {
        drag.current = { mode: 'img-resize', corner, startSel: imgSel }
        return
      }
      if (inRect(pt, imgSel.rect)) {
        drag.current = { mode: 'img-move', start: pt, startSel: imgSel }
        return
      }
    }
    drag.current = { mode: 'select-text', start: { page, x: pt[0], y: pt[1] }, startClient: { x: e.clientX, y: e.clientY }, moved: false }
    lastClient.current = { x: e.clientX, y: e.clientY }
    set({ selection: null, dragPage: page })
    startAutoScroll()
  }

  const onPointerMove = (e: React.PointerEvent): void => {
    const d = drag.current
    if (!d) return
    const cur = toPagePoint(e)

    if (d.mode === 'place-image' && pendingImage) {
      const aspect = pendingImage.naturalW / pendingImage.naturalH || 1
      const dx = cur[0] - d.start[0]
      const dy = cur[1] - d.start[1]
      const sx = dx < 0 ? -1 : 1
      const sy = dy < 0 ? -1 : 1
      let w = Math.abs(dx)
      let h = Math.abs(dy)
      if (w / aspect > h) h = w / aspect
      else w = h * aspect
      const [x0, x1] = norm(d.start[0], d.start[0] + sx * w)
      const [y0, y1] = norm(d.start[1], d.start[1] + sy * h)
      setPlaceRect([x0, y0, x1, y1])
      return
    }

    if (d.mode === 'img-move') {
      updateSelectedImageLocal({
        cx: d.startSel.cx + (cur[0] - d.start[0]),
        cy: d.startSel.cy + (cur[1] - d.start[1])
      })
      return
    }

    if (d.mode === 'img-rotate') {
      let deg = (Math.atan2(cur[1] - d.startSel.cy, cur[0] - d.startSel.cx) * 180) / Math.PI + 90
      if (e.shiftKey) deg = Math.round(deg / 15) * 15
      updateSelectedImageLocal({ rotation: deg })
      return
    }

    if (d.mode === 'img-resize') {
      const ss = d.startSel
      if (ss.text) {
        // 텍스트 — 종횡비 고정 균일 스케일(글자 변형 없음). 커밋 시 폰트 크기로 환산해 재렌더.
        const [rx0, ry0, rx1, ry1] = ss.rect
        const anchor: [number, number] =
          d.corner === 'nw' ? [rx1, ry1] : d.corner === 'ne' ? [rx0, ry1] : d.corner === 'sw' ? [rx1, ry0] : [rx0, ry0]
        const aspect = ss.w0 / ss.h0 || 1
        let cx = cur[0]
        let cy = cur[1]
        const w = Math.abs(cx - anchor[0])
        const h = Math.abs(cy - anchor[1])
        if (w / aspect > h) cy = anchor[1] + Math.sign(cy - anchor[1] || 1) * (w / aspect)
        else cx = anchor[0] + Math.sign(cx - anchor[0] || 1) * (h * aspect)
        const [x0, x1] = norm(anchor[0], cx)
        const [y0, y1] = norm(anchor[1], cy)
        updateSelectedImageLocal({ w0: Math.max(8, x1 - x0), h0: Math.max(8, y1 - y0), cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 })
        return
      }
      if (ss.rotation === 0 && !ss.flipH && !ss.flipV) {
        // 자유 스트레치 — 반대 코너 고정
        const [rx0, ry0, rx1, ry1] = ss.rect
        const anchor: [number, number] =
          d.corner === 'nw' ? [rx1, ry1] : d.corner === 'ne' ? [rx0, ry1] : d.corner === 'sw' ? [rx1, ry0] : [rx0, ry0]
        let cx = cur[0]
        let cy = cur[1]
        if (e.shiftKey) {
          const aspect = ss.w0 / ss.h0 || 1
          const w = Math.abs(cx - anchor[0])
          const h = Math.abs(cy - anchor[1])
          if (w / aspect > h) cy = anchor[1] + Math.sign(cy - anchor[1] || 1) * (w / aspect)
          else cx = anchor[0] + Math.sign(cx - anchor[0] || 1) * (h * aspect)
        }
        const [x0, x1] = norm(anchor[0], cx)
        const [y0, y1] = norm(anchor[1], cy)
        updateSelectedImageLocal({ w0: Math.max(4, x1 - x0), h0: Math.max(4, y1 - y0), cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 })
      } else {
        // 회전·반전 상태 — 중심 기준 균일 스케일
        const [rx0, ry0, rx1, ry1] = ss.rect
        const corner: [number, number] =
          d.corner === 'nw' ? [rx0, ry0] : d.corner === 'ne' ? [rx1, ry0] : d.corner === 'sw' ? [rx0, ry1] : [rx1, ry1]
        const d0 = Math.hypot(corner[0] - ss.cx, corner[1] - ss.cy) || 1
        const d1 = Math.hypot(cur[0] - ss.cx, cur[1] - ss.cy)
        const f = Math.max(0.05, Math.min(50, d1 / d0))
        updateSelectedImageLocal({ w0: Math.max(4, ss.w0 * f), h0: Math.max(4, ss.h0 * f) })
      }
      return
    }

    // 텍스트 선택
    if (d.mode !== 'select-text') return
    lastClient.current = { x: e.clientX, y: e.clientY }
    if (!d.moved && Math.hypot(e.clientX - d.startClient.x, e.clientY - d.startClient.y) < DRAG_THRESHOLD) return
    d.moved = true
    if (rafPending.current) return
    rafPending.current = true
    requestAnimationFrame(() => {
      rafPending.current = false
      const dd = drag.current
      if (dd?.mode !== 'select-text') return
      const end = dragEnd() ?? { page, x: cur[0], y: cur[1] }
      requestSelection(dd.start, end)
    })
  }

  const onPointerUp = async (e: React.PointerEvent): Promise<void> => {
    const d = drag.current
    drag.current = null
    if (d?.mode === 'select-text') {
      stopAutoScroll()
      // 마지막 움직임까지 반영된 선택으로 마무리 (형광펜이 끝 몇 글자를 놓치지 않게)
      if (d.moved) {
        selQueued.current = null
        await pendingSel.current // 보내 둔 요청이 끝난 뒤 마지막 좌표로 한 번 더 (가장 최신이 이긴다)
        const end = dragEnd()
        if (end) await updateSelection(d.start, end)
      }
      set({ dragPage: null })
    }

    if (d?.mode === 'place-image' && placeRect) {
      const r = placeRect
      setPlaceRect(null)
      if (r[2] - r[0] > 8 && r[3] - r[1] > 8) await placeImage(page, r)
      return
    }
    if (d?.mode === 'img-move') return void commitImageTransform('move')
    if (d?.mode === 'img-resize') {
      if (d.startSel.text) {
        // 텍스트는 늘린 박스 배율만큼 폰트 크기를 키워 다시 렌더(글자 변형 없음)
        const live = useStore.getState().selectedImage
        const scale = live && d.startSel.w0 ? live.w0 / d.startSel.w0 : 1
        return void applyTextResize(scale)
      }
      return void commitImageTransform('resize')
    }
    if (d?.mode === 'img-rotate') return void commitImageTransform('rotate')

    if (d?.mode === 'select-text') {
      if (tool === 'highlight') {
        await highlightSelection()
      } else if (!d.moved) {
        const pt = toPagePoint(e)
        const picked = await selectImageAt(page, pt[0], pt[1])
        if (!picked && imgSel) deselectImage()
      }
    }
  }

  const pageCursor = panMode
    ? 'grab'
    : tool === 'eraser'
      ? CURSOR_ERASER
      : tool === 'image' && pendingImage
        ? 'crosshair'
        : 'text'
  const selPart = selectionPart(selection, page)
  const selBoxes = selPart ? selPart.quads.map((q) => quadToBox(q, zoom)) : []
  // 텍스트는 회전/반전 비활성 — 항상 축정렬 유지(폰트/크기/색상 수정만)
  const canRotate = !!imgSel && imgSel.origData.byteLength > 0 && !imgSel.text
  const r = imgSel?.rect
  const handleCursor: Record<Corner, string> = { nw: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', se: 'nwse-resize' }

  return (
    <div
      ref={ref}
      className="page-view"
      data-page={page}
      style={{ width: cssW, height: cssH, cursor: pageCursor }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => {
        if (drag.current?.mode === 'select-text') set({ dragPage: null })
        drag.current = null
        stopAutoScroll()
      }}
      onDoubleClick={onDoubleClick}
    >
      {url ? (
        <PageCanvas url={url} size={deviceSize(cssW, cssH, dpr)} dpr={dpr} />
      ) : (
        <div className="page-loading">{page + 1}</div>
      )}

      {links.length > 0 && (
        <div className="link-layer">
          {links.map((l, i) => {
            // 외부 URL이거나 해석된 내부 페이지가 있을 때만 클릭 가능
            if (!l.external && l.page < 0) return null
            // 읽기(select) 도구일 때만 클릭 — 형광펜/지우개/이미지 도구는 통과
            const active = tool === 'select' && !panMode
            return (
              <div
                key={i}
                className="link-annot"
                title={l.external ? l.uri : `${l.page + 1}쪽으로 이동`}
                style={{
                  left: l.rect[0] * zoom,
                  top: l.rect[1] * zoom,
                  width: (l.rect[2] - l.rect[0]) * zoom,
                  height: (l.rect[3] - l.rect[1]) * zoom,
                  pointerEvents: active ? 'auto' : 'none'
                }}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation()
                  if (l.external) void window.icepdf.openExternal(l.uri)
                  else useStore.getState().gotoPage(l.page)
                }}
              />
            )
          })}
        </div>
      )}

      {ocrWords && ocrWords.length > 0 && (
        <div className="ocr-layer" onPointerDown={(e) => e.stopPropagation()}>
          {ocrWords.map((w, i) => (
            <span
              key={i}
              className="ocr-word"
              style={{
                left: w.x * zoom,
                top: w.y * zoom,
                width: w.w * zoom,
                height: w.h * zoom,
                fontSize: Math.max(6, w.h * zoom * 0.82)
              }}
            >
              {w.text}
            </span>
          ))}
        </div>
      )}

      {pageHits.map((h) =>
        h.quads.map((q, qi) => (
          <div
            key={`f${h.index}-${qi}`}
            className={`find-hit${h.index === findIndex ? ' current' : ''}`}
            style={quadToBox(q, zoom)}
          />
        ))
      )}

      {noteMarks?.map((m) =>
        m.rects.map((r, ri) => (
          <div
            key={`n${m.id}-${ri}`}
            className={`note-mark ${m.style}${darkPaper ? ' on-dark' : ''}`}
            style={{
              left: r[0] * zoom,
              top: r[1] * zoom,
              width: (r[2] - r[0]) * zoom,
              height: (r[3] - r[1]) * zoom,
              ['--note' as string]: m.color
            }}
          />
        ))
      )}

      {selBoxes.map((b, i) => (
        <div
          key={i}
          className="sel-quad"
          style={{
            ...b,
            background: tool === 'highlight' ? highlightColor : 'rgba(59,130,246,0.35)',
            opacity: tool === 'highlight' ? 0.4 : 1,
            borderRadius: 0
          }}
        />
      ))}

      {tool === 'select' && !dragging && !imgSel && !panMode && selPart && selection?.focusPage === page && (
        <SelectionPopup quads={selPart.quads} zoom={zoom} pageWidth={cssW} />
      )}

      {placeRect && (
        <div
          className="image-rect"
          style={{
            left: placeRect[0] * zoom,
            top: placeRect[1] * zoom,
            width: (placeRect[2] - placeRect[0]) * zoom,
            height: (placeRect[3] - placeRect[1]) * zoom
          }}
        />
      )}

      {textDraft && (
        <textarea
          ref={textareaRef}
          className="text-draft"
          spellCheck={false}
          defaultValue={textDraft.edit?.sel.text?.content ?? ''}
          style={{
            left: textDraft.x * zoom,
            top: textDraft.y * zoom,
            fontFamily: `"${textDraft.edit?.sel.text?.font ?? textFont}", 'Segoe UI', sans-serif`,
            fontSize: (textDraft.edit?.sel.text?.size ?? textSize) * zoom,
            lineHeight: 1.32,
            color: textDraft.edit?.sel.text?.color ?? textColor
          }}
          onPointerDown={(e) => e.stopPropagation()}
          onFocus={() => {
            textReady.current = true
          }}
          onBlur={commitTextDraft}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.key === 'Escape') {
              textCancel.current = true
              e.currentTarget.blur()
            } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault()
              e.currentTarget.blur()
            }
          }}
        />
      )}

      {imgSel && r && (
        <>
          {/* 본문(이동) — 커서 move */}
          <div
            className="img-body"
            style={{ left: r[0] * zoom, top: r[1] * zoom, width: (r[2] - r[0]) * zoom, height: (r[3] - r[1]) * zoom }}
          />
          {/* 선택 박스 + 코너 핸들(스케일 커서) */}
          <div
            className="img-sel-box"
            style={{ left: r[0] * zoom, top: r[1] * zoom, width: (r[2] - r[0]) * zoom, height: (r[3] - r[1]) * zoom }}
          >
            {(['nw', 'ne', 'sw', 'se'] as Corner[]).map((c) => (
              <span key={c} className={`img-handle ${c}`} style={{ cursor: handleCursor[c] }} />
            ))}
            {canRotate && <span className="img-rot-stem" />}
          </div>
          {/* 회전 핸들 */}
          {canRotate && (
            <span
              className="img-rot-handle"
              style={{ left: ((r[0] + r[2]) / 2) * zoom, top: r[1] * zoom - ROT_HANDLE_OFFSET, cursor: CURSOR_ROTATE }}
            />
          )}
          {/* 도구툴 */}
          <div
            className="img-toolbar"
            style={{ left: r[0] * zoom, top: r[1] * zoom - ROT_HANDLE_OFFSET - 30 }}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <button title="왼쪽 90° 회전" disabled={!canRotate} onClick={() => rotateImageBy(-90)}><Icon name="rotateLeft" size={16} /></button>
            <button title="오른쪽 90° 회전" disabled={!canRotate} onClick={() => rotateImageBy(90)}><Icon name="rotateRight" size={16} /></button>
            <button title="좌우 반전" disabled={!canRotate} onClick={() => flipImage('h')}><Icon name="flipH" size={16} /></button>
            <button title="상하 반전" disabled={!canRotate} onClick={() => flipImage('v')}><Icon name="flipV" size={16} /></button>
            <span className="img-tb-sep" />
            <button title="맨 앞으로" onClick={() => void bringToFront()}><Icon name="toFront" size={16} /></button>
            <button title="맨 뒤로" onClick={() => void sendToBack()}><Icon name="toBack" size={16} /></button>
            <span className="img-tb-sep" />
            <button title="선택 해제" onClick={() => deselectImage()}><Icon name="check" size={16} /></button>
          </div>
        </>
      )}
    </div>
  )
}
