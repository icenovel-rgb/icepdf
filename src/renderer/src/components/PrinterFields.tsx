/**
 * 인쇄 창 위쪽 — 프린터·매수·컬러·양면·용지. 값은 PrintModal이 들고, 여기는 칸만 그린다.
 */
import {
  COLOR_OPTIONS,
  DUPLEX_OPTIONS,
  MAX_COPIES,
  PAPERS,
  type ColorMode,
  type DuplexMode,
  type PaperId
} from '../../../shared/print-options'

export interface PrinterFieldValues {
  printer: string | null
  copies: number
  color: ColorMode
  duplex: DuplexMode
  paper: PaperId
}

interface Props {
  printers: { name: string; displayName: string }[] | null
  values: PrinterFieldValues
  onChange: (patch: Partial<PrinterFieldValues>) => void
}

export default function PrinterFields({ printers, values, onChange }: Props): React.JSX.Element {
  return (
    <>
      <label className="print-field">
        프린터
        <select
          className="print-printer"
          value={values.printer ?? ''}
          disabled={!printers?.length}
          onChange={(e) => onChange({ printer: e.target.value })}
        >
          {printers === null && <option value="">프린터 찾는 중...</option>}
          {printers?.length === 0 && <option value="">설치된 프린터 없음</option>}
          {printers?.map((p) => (
            <option key={p.name} value={p.name}>
              {p.displayName}
            </option>
          ))}
        </select>
      </label>

      <div className="print-row">
        <label className="print-field">
          매수
          <input
            className="print-copies"
            type="number"
            min={1}
            max={MAX_COPIES}
            value={values.copies}
            onChange={(e) => {
              const n = Math.round(Number(e.target.value))
              onChange({ copies: Number.isFinite(n) ? Math.max(1, Math.min(MAX_COPIES, n)) : 1 })
            }}
          />
        </label>
        <label className="print-field">
          색
          <select className="print-color" value={values.color} onChange={(e) => onChange({ color: e.target.value as ColorMode })}>
            {COLOR_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <label className="print-field">
        양면
        <select className="print-duplex" value={values.duplex} onChange={(e) => onChange({ duplex: e.target.value as DuplexMode })}>
          {DUPLEX_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </label>

      <label className="print-field">
        용지
        <select className="print-paper" value={values.paper} onChange={(e) => onChange({ paper: e.target.value as PaperId })}>
          {PAPERS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
      </label>
    </>
  )
}
