import { useEffect, useState } from 'react'
import { useStore } from '../state/store'
import Icon from './Icon'
import PrinterFields, { type PrinterFieldValues } from './PrinterFields'
import {
  ORIENTATION_OPTIONS,
  PER_SHEET_OPTIONS,
  PRINT_SCALE,
  buildPrintHtml,
  chunkSheets,
  gridFor,
  isLandscapePage,
  parsePageSpec,
  renderPagesForPrint,
  type Orientation,
  type PerSheet,
  type RenderedPage
} from '../lib/print'
import { loadPrintPrefs, pickPrinter, savePrintPrefs } from '../lib/print-prefs'
import { faceLabel, paperSheets, paperSizeMm, type PrintJob } from '../../../shared/print-options'

type PrinterInfo = { name: string; displayName: string }

/**
 * 인쇄 창 — 왼쪽에서 프린터·매수·컬러·양면·용지·모아찍기·방향·범위를 고르면 오른쪽 미리보기에
 * 바로 반영되고, [인쇄]는 그 설정 그대로 고른 프린터로 보낸다(미리보기 없는 OS 창을 거치지 않음).
 * 드라이버 세부 설정이 필요하면 [고급 설정…]이 OS 인쇄 대화상자를 연다.
 */
export default function PrintModal(): React.JSX.Element | null {
  const show = useStore((s) => s.showPrint)
  const info = useStore((s) => s.info)
  const set = useStore((s) => s.set)

  const [perSheet, setPerSheet] = useState<PerSheet>(1)
  const [orientation, setOrientation] = useState<Orientation>('portrait')
  const [rangeSpec, setRangeSpec] = useState('')
  const [rendered, setRendered] = useState<RenderedPage[] | null>(null)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [printing, setPrinting] = useState(false)
  const [printers, setPrinters] = useState<PrinterInfo[] | null>(null)
  const [fields, setFields] = useState<PrinterFieldValues>(() => ({ ...loadPrintPrefs(), copies: 1 }))

  const close = (): void => set({ showPrint: false })
  const toast = (m: string): void => useStore.getState().showToast(m)

  // 범위 사양으로 페이지를 렌더해 미리보기 생성 (용지·모아찍기·방향·색 변경은 재렌더 불필요 — 레이아웃만)
  const buildPreview = async (spec: string): Promise<void> => {
    if (!info) return
    const pages = parsePageSpec(spec, info.pageCount)
    if (!pages.length) {
      setRendered([])
      toast('유효한 페이지 범위가 아닙니다 (예: 1-5,8)')
      return
    }
    setProgress({ done: 0, total: pages.length })
    try {
      setRendered(await renderPagesForPrint(pages, PRINT_SCALE, (done, total) => setProgress({ done, total })))
    } catch (err) {
      setRendered([])
      toast(`미리보기 생성 실패: ${err instanceof Error ? err.message : err}`)
    } finally {
      setProgress(null)
    }
  }

  // 열릴 때 전체 페이지 미리보기 + 프린터 목록, 닫힐 때 매번 바뀌는 값만 초기화
  useEffect(() => {
    if (!show) {
      setRendered(null)
      setRangeSpec('')
      setPerSheet(1)
      setOrientation('portrait')
      setProgress(null)
      setFields((f) => ({ ...f, copies: 1 }))
      return
    }
    void buildPreview('')
    let alive = true
    window.icepdf
      .listPrinters()
      .then(({ printers: list, defaultName }) => {
        if (!alive) return
        setPrinters(list)
        setFields((f) => ({ ...f, printer: pickPrinter(list.map((p) => p.name), f.printer, defaultName) }))
      })
      .catch(() => alive && setPrinters([]))
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show, info])

  // Esc로 닫기
  useEffect(() => {
    if (!show) return
    const esc = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && !printing) close()
    }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show, printing])

  if (!show) return null

  const single = perSheet === 1
  const gray = fields.color === 'gray'
  const sheets = rendered ? chunkSheets(rendered, perSheet) : []
  const busy = progress !== null
  const { rows, cols } = gridFor(perSheet, orientation)
  const changeFields = (patch: Partial<PrinterFieldValues>): void => {
    setFields((f) => {
      const next = { ...f, ...patch }
      savePrintPrefs({ printer: next.printer, color: next.color, duplex: next.duplex, paper: next.paper })
      return next
    })
  }

  const html = (): string => buildPrintHtml(rendered ?? [], perSheet, orientation, { paper: fields.paper, gray })

  const doPrint = async (advanced: boolean): Promise<void> => {
    if (!rendered?.length) return
    const printer = printers?.find((p) => p.name === fields.printer)
    if (!advanced && !printer) return toast('프린터를 골라 주세요')
    const job: PrintJob | undefined =
      advanced || !printer
        ? undefined
        : {
            deviceName: printer.name,
            copies: fields.copies,
            color: !gray,
            duplex: fields.duplex,
            paper: fields.paper,
            // 1쪽 인쇄는 쪽마다 방향이 정해진다 — 전부 가로일 때만 가로 용지로 보낸다
            landscape: single ? rendered.every(isLandscapePage) : orientation === 'landscape'
          }
    setPrinting(true)
    try {
      const sent = await window.icepdf.printHtml(html(), job)
      if (sent && job) {
        toast(`${printer?.displayName}(으)로 ${fields.copies}부 인쇄를 보냈습니다`)
        close()
      }
    } catch (err) {
      toast(`인쇄 실패: ${err instanceof Error ? err.message : err}`)
    } finally {
      setPrinting(false)
    }
  }

  // 미리보기 시트 1장의 종횡비/격자 — 1쪽은 페이지 방향 자동(여백 없이 꽉), 모아찍기는 용지 방향
  const sheetView = (sheet: RenderedPage[]): { aspect: string; cols: number; rows: number } => {
    const land = single ? isLandscapePage(sheet[0]) : orientation === 'landscape'
    const { w, h } = paperSizeMm(fields.paper, land)
    return { aspect: `${w} / ${h}`, cols: single ? 1 : cols, rows: single ? 1 : rows }
  }

  const faces = sheets.length
  const paperCount = paperSheets(faces, fields.duplex, fields.copies)

  return (
    <div className="modal-backdrop" onMouseDown={() => !printing && close()}>
      <div className="print-modal" onMouseDown={(e) => e.stopPropagation()}>
        <button className="modal-close" onClick={close} title="닫기">
          <Icon name="x" size={16} />
        </button>

        {/* 좌측 설정 패널 */}
        <aside className="print-side">
          <div className="print-title">
            <Icon name="printer" size={20} /> 인쇄
          </div>

          <PrinterFields printers={printers} values={fields} onChange={changeFields} />

          <label className="print-field">
            모아찍기
            <select className="print-nup" value={perSheet} onChange={(e) => setPerSheet(Number(e.target.value) as PerSheet)}>
              {PER_SHEET_OPTIONS.map((n) => (
                <option key={n} value={n}>
                  {n === 1 ? '1쪽 (일반)' : `한 장에 ${n}쪽`}
                </option>
              ))}
            </select>
          </label>

          <label className="print-field">
            용지 방향
            <select
              className="print-orient"
              value={orientation}
              disabled={single}
              title={single ? '1쪽 인쇄는 페이지 방향에 자동으로 맞춰집니다' : '모아찍기 용지 방향'}
              onChange={(e) => setOrientation(e.target.value as Orientation)}
            >
              {single ? (
                <option value={orientation}>자동 (페이지에 맞춤)</option>
              ) : (
                ORIENTATION_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))
              )}
            </select>
          </label>

          <label className="print-field">
            페이지
            <input
              className="print-range"
              placeholder="전체 (예: 1-5,8)"
              value={rangeSpec}
              onChange={(e) => setRangeSpec(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void buildPreview(rangeSpec)
              }}
            />
          </label>

          <button className="print-apply" disabled={busy} onClick={() => void buildPreview(rangeSpec)}>
            미리보기 갱신
          </button>

          {rendered && !busy && (
            <div className="print-meta">
              {rendered.length}쪽 · {faces}면 · 종이 {paperCount}장{fields.copies > 1 ? ` (${fields.copies}부)` : ''}
            </div>
          )}

          <div className="print-side-flex" />

          <button
            className="print-advanced"
            disabled={busy || printing || !rendered?.length}
            title="프린터 드라이버 설정(해상도·급지 등)이 필요할 때 — 운영체제 인쇄 창을 엽니다"
            onClick={() => void doPrint(true)}
          >
            고급 설정...
          </button>
          <div className="print-actions">
            <button className="print-cancel" disabled={printing} onClick={close}>
              취소
            </button>
            <button
              className="print-go"
              disabled={busy || printing || !rendered?.length || !fields.printer}
              onClick={() => void doPrint(false)}
            >
              {printing ? '보내는 중...' : '인쇄'}
            </button>
          </div>
        </aside>

        {/* 우측 미리보기 — 고른 용지 비율·흑백·양면 앞뒤 그대로 */}
        <div className={`print-preview${gray ? ' gray' : ''}`}>
          {busy && (
            <div className="print-status">
              미리보기 생성 중... {progress?.done}/{progress?.total}쪽
            </div>
          )}
          {!busy && rendered && rendered.length === 0 && <div className="print-status">표시할 페이지가 없습니다.</div>}
          {!busy &&
            sheets.map((sheet, i) => {
              const v = sheetView(sheet)
              return (
                <figure className="print-face" key={i}>
                  <div
                    className={`print-sheet${single ? ' single' : ''}`}
                    style={{
                      aspectRatio: v.aspect,
                      gridTemplateColumns: `repeat(${v.cols}, 1fr)`,
                      gridTemplateRows: `repeat(${v.rows}, 1fr)`
                    }}
                  >
                    {sheet.map((p) => (
                      <div className="print-cell" key={p.page}>
                        <img src={p.src} alt={`${p.page + 1}쪽`} />
                      </div>
                    ))}
                  </div>
                  <figcaption className="print-face-label">{faceLabel(i, fields.duplex)}</figcaption>
                </figure>
              )
            })}
        </div>
      </div>
    </div>
  )
}
