/** 쪽 렌더 행렬 — 배율(scale) 또는 정확한 픽셀 크기(size) */
import type { Matrix, Rect } from 'mupdf'

export interface RenderSpec {
  scale?: number
  size?: { w: number; h: number }
}

const valid = (n: number): boolean => Number.isFinite(n) && n > 0

export function renderMatrix(bounds: Rect, spec: RenderSpec): Matrix {
  if (spec.size) {
    const { w, h } = spec.size
    if (!valid(w) || !valid(h)) throw new Error('잘못된 렌더 크기입니다')
    return [w / (bounds[2] - bounds[0]), 0, 0, h / (bounds[3] - bounds[1]), 0, 0]
  }
  const scale = spec.scale ?? 1
  if (!valid(scale)) throw new Error('잘못된 렌더 배율입니다')
  return [scale, 0, 0, scale, 0, 0]
}
