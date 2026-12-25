import { useEffect, useState } from 'react'

/** 값이 delay(ms) 동안 그대로일 때만 따라간다 — 휠로 확대하는 동안 매번 새로 그리지 않게. 첫 값은 바로 쓴다 */
export function useSettled(value: number, delay: number): number {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    if (value === settled) return
    const id = setTimeout(() => setSettled(value), delay)
    return () => clearTimeout(id)
  }, [value, settled, delay])
  return settled
}
