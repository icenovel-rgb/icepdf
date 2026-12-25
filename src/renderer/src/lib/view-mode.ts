import { useStore } from '../state/store'

/** 그리드·슬라이드 보기 켜기/끄기 — 끄면 일반 보기에서 보던 쪽으로 이어진다 */
export function toggleViewMode(mode: 'grid' | 'slide'): void {
  const s = useStore.getState()
  if (!s.info) return
  if (s.viewMode !== mode) {
    s.set({ viewMode: mode })
    return
  }
  s.set({ viewMode: 'scroll' })
  s.gotoPage(s.currentPage)
}
