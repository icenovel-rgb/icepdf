import { useEffect, useRef } from 'react'
import type { PixelSize } from '../lib/pixel-grid'

/**
 * 페이지 비트맵을 캔버스에 물리 픽셀 1:1로 그린다.
 * 엔진이 화면과 같은 픽셀 크기로 그려 주므로 평소엔 그대로 옮기기만 한다(리샘플 없음).
 * CSS 크기도 물리 픽셀의 정수배라 합성 때 다시 늘거나 줄지 않는다.
 * 확대 중이거나 픽셀 예산을 넘은 비트맵만 고품질 리샘플로 맞춘다.
 */
export default function PageCanvas({
  url,
  size,
  dpr
}: {
  url: string
  size: PixelSize
  dpr: number
}): React.JSX.Element {
  const ref = useRef<HTMLCanvasElement>(null)
  const { w, h } = size

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    let cancelled = false
    const img = new Image()
    img.onload = (): void => {
      if (cancelled) return
      canvas.width = w // 크기 지정은 캔버스를 비우므로 그리기 직전에
      canvas.height = h
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.imageSmoothingEnabled = img.naturalWidth !== w || img.naturalHeight !== h
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(img, 0, 0, w, h)
    }
    img.src = url
    return () => {
      cancelled = true
    }
  }, [url, w, h])

  return <canvas ref={ref} className="page-canvas" style={{ width: w / dpr, height: h / dpr }} />
}
