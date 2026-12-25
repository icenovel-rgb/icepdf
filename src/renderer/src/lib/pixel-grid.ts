/** 화면 픽셀에 1:1로 맞추는 크기 계산 — 다시 줄이거나 늘리면 글자 획이 번진다 */

/** 물리 픽셀 크기 (정수) */
export interface PixelSize {
  w: number
  h: number
}

/** 한 쪽 비트맵 상한 (백만 픽셀) — 넘으면 이 안에서 그려 화면에서 늘린다 */
export const MAX_MEGAPIXELS = 24

/** CSS 크기 → 물리 픽셀 크기 */
export function deviceSize(cssW: number, cssH: number, dpr: number): PixelSize {
  return { w: Math.max(1, Math.round(cssW * dpr)), h: Math.max(1, Math.round(cssH * dpr)) }
}

/** 엔진에 요청할 크기 — 평소엔 화면과 같고, 지나친 확대에서만 메모리를 지키려 줄인다 */
export function renderSize(size: PixelSize): PixelSize {
  const mp = (size.w * size.h) / 1e6
  if (mp <= MAX_MEGAPIXELS) return size
  const k = Math.sqrt(MAX_MEGAPIXELS / mp)
  return { w: Math.max(1, Math.floor(size.w * k)), h: Math.max(1, Math.floor(size.h * k)) }
}
