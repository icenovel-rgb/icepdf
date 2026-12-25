/** 화면 픽셀 1:1 렌더 — 크기 계산·픽셀 예산 + 실제 mupdf가 요청한 픽셀 크기 그대로 내는지 */
import fs from 'node:fs'
import * as mupdf from 'mupdf'
import { deviceSize, renderSize, MAX_MEGAPIXELS } from '../src/renderer/src/lib/pixel-grid'
import { renderMatrix } from '../src/main/engine/render-matrix'

let fail = 0
const check = (n: string, cond: boolean, d = ''): void => {
  console.log(`[${cond ? 'PASS' : 'FAIL'}] ${n}${d ? ' — ' + d : ''}`)
  if (!cond) fail++
}

// ── 화면 크기 ──
const s = deviceSize(612 * 1.03, 792 * 1.03, 1.25)
check('물리 픽셀은 정수', Number.isInteger(s.w) && Number.isInteger(s.h), JSON.stringify(s))
check('반올림 오차 반 픽셀 이내', Math.abs(s.w - 612 * 1.03 * 1.25) <= 0.5 && Math.abs(s.h - 792 * 1.03 * 1.25) <= 0.5)
check('아주 작아도 1픽셀', deviceSize(0.1, 0.1, 1).w === 1)

// ── 렌더 크기: 평소엔 화면과 같고, 너무 크면 예산 안으로 ──
check('평소엔 화면 크기 그대로 (다시 줄이지 않는다)', JSON.stringify(renderSize(s)) === JSON.stringify(s))
const big = renderSize({ w: 7438, h: 10525 })
check('픽셀 예산 상한', (big.w * big.h) / 1e6 <= MAX_MEGAPIXELS, JSON.stringify(big))
check('줄여도 비율 유지', Math.abs(big.w / big.h - 7438 / 10525) < 0.001)

// ── 엔진이 정확히 그 픽셀 크기로 그린다 ──
const doc = mupdf.Document.openDocument(fs.readFileSync(new URL('../samples/korean.pdf', import.meta.url)), 'application/pdf')
const page = doc.loadPage(0)
for (const zoom of [0.37, 0.827, 1, 1.0339, 1.7156, 2.61]) {
  const b = page.getBounds()
  const want = deviceSize((b[2] - b[0]) * zoom, (b[3] - b[1]) * zoom, 1.25)
  const pix = page.toPixmap(renderMatrix(b, { size: want }), mupdf.ColorSpace.DeviceRGB, false, true)
  check(`mupdf 크기 일치 (${zoom})`, pix.getWidth() === want.w && pix.getHeight() === want.h, `${pix.getWidth()}x${pix.getHeight()} / ${want.w}x${want.h}`)
}
check('배율만 주면 예전과 같다', JSON.stringify(renderMatrix(page.getBounds(), { scale: 2.5 })) === JSON.stringify(mupdf.Matrix.scale(2.5, 2.5)))

console.log(fail ? `\n${fail}개 실패` : '\n전부 통과')
process.exit(fail ? 1 : 0)
