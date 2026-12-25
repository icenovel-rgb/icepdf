import { useEffect, useState } from 'react'

const current = (): number => window.devicePixelRatio || 1

/** 화면 배율 — 배율이 다른 모니터로 창을 옮기거나 설정을 바꾸면 갱신된다 */
export function useDevicePixelRatio(): number {
  const [dpr, setDpr] = useState(current)
  useEffect(() => {
    const mq = window.matchMedia(`(resolution: ${dpr}dppx)`)
    const update = (): void => setDpr(current())
    mq.addEventListener('change', update)
    update() // 구독하기 전에 바뀌었을 수도 있다
    return () => mq.removeEventListener('change', update)
  }, [dpr])
  return dpr
}
