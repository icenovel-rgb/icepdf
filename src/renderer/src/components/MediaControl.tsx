import { useEffect, useState } from 'react'
import { appLabel, pickSession, type MediaApp, type MediaCommandName, type MediaSession } from '../../../shared/media'
import Icon from './Icon'
import { useStore } from '../state/store'

const PREF_KEY = 'icepdf.mediaControl'

function loadEnabled(): boolean {
  try {
    return localStorage.getItem(PREF_KEY) === '1'
  } catch {
    return false
  }
}

function saveEnabled(on: boolean): void {
  try {
    localStorage.setItem(PREF_KEY, on ? '1' : '0')
  } catch {
    /* 저장 못 해도 이번 실행에는 그대로 */
  }
}

/** 버튼을 눌러도 문서의 키보드 조작(스페이스·방향키)이 이어지게 포커스를 뺏지 않는다 */
const keepFocus = (e: React.MouseEvent): void => e.preventDefault()

/** 하단 음악 컨트롤러 — Apple Music·YouTube Music 등 켜져 있는 앱의 재생을 조종 (Windows) */
export default function MediaControl(): React.JSX.Element | null {
  const [enabled, setEnabled] = useState(loadEnabled)
  const [sessions, setSessions] = useState<MediaSession[] | null>(null)
  const [apps, setApps] = useState<MediaApp[]>([])
  const [art, setArt] = useState<Record<string, string | null>>({})
  const [preferred, setPreferred] = useState<string | null>(null)
  const supported = window.icepdf.mediaSupported

  useEffect(() => {
    if (!supported || !enabled) return
    const fail = (reason: string): void => {
      setEnabled(false)
      saveEnabled(false) // 막힌 PC에서 실행할 때마다 알림이 뜨지 않게
      useStore.getState().showToast(`음악 컨트롤러를 쓸 수 없습니다: ${reason}`)
    }
    const off = window.icepdf.onMedia((m) => {
      if (m.type === 'state') setSessions(m.sessions)
      else if (m.type === 'apps') setApps(m.apps)
      else if (m.type === 'art') setArt((a) => ({ ...a, [m.id]: m.image }))
      else fail(m.reason)
    })
    window.icepdf.mediaStart().catch((e: unknown) => fail(e instanceof Error ? e.message : String(e)))
    return () => {
      off()
      setSessions(null)
    }
  }, [supported, enabled])

  if (!supported) return null

  const toggleEnabled = (): void => {
    const next = !enabled
    setEnabled(next)
    saveEnabled(next)
    if (!next) void window.icepdf.mediaStop()
  }
  const send = (cmd: MediaCommandName, id: string): void => {
    window.icepdf.mediaCommand({ cmd, id }).catch(() => useStore.getState().showToast('음악 앱에 명령을 보내지 못했습니다'))
  }

  const cur = sessions ? pickSession(sessions, preferred) : null
  const image = cur ? art[cur.id] : null

  return (
    <span className="media">
      <button
        className={`media-btn media-power ${enabled ? 'active' : ''}`}
        onMouseDown={keepFocus}
        onClick={toggleEnabled}
        title={enabled ? '음악 컨트롤러 끄기' : '음악 컨트롤러 켜기 (Apple Music·YouTube Music 등)'}
      >
        <Icon name="music" size={14} />
      </button>
      {enabled && !sessions && <span className="media-hint">연결 중…</span>}
      {enabled && sessions && !cur && (
        <>
          <span className="media-hint">켜진 음악 앱 없음</span>
          {apps.map((a) => (
            <button key={a.id} className="media-launch" onMouseDown={keepFocus} onClick={() => send('launch', a.id)} title={`${a.name} 실행`}>
              {appLabel(a.name)}
            </button>
          ))}
        </>
      )}
      {enabled && cur && (
        <>
          <button className="media-btn media-prev" disabled={!cur.canPrev} onMouseDown={keepFocus} onClick={() => send('prev', cur.id)} title="이전 곡">
            <Icon name="skipBack" size={14} />
          </button>
          <button className="media-btn media-toggle" disabled={!cur.canToggle} onMouseDown={keepFocus} onClick={() => send('toggle', cur.id)} title={cur.playing ? '일시정지' : '재생'}>
            <Icon name={cur.playing ? 'pause' : 'play'} size={14} />
          </button>
          <button className="media-btn media-next" disabled={!cur.canNext} onMouseDown={keepFocus} onClick={() => send('next', cur.id)} title="다음 곡">
            <Icon name="skipNext" size={14} />
          </button>
          {image && <img className="media-art" src={image} alt="" draggable={false} />}
          <span className="media-title" title={[cur.title, cur.artist, cur.album].filter(Boolean).join(' · ')}>
            {[cur.title || '제목 없음', cur.artist].filter(Boolean).join(' — ')}
          </span>
          {sessions && sessions.length > 1 ? (
            <select className="media-app" value={cur.id} onChange={(e) => setPreferred(e.target.value)} title="조종할 앱">
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>{appLabel(s.id)}</option>
              ))}
            </select>
          ) : (
            <span className="media-hint">{appLabel(cur.id)}</span>
          )}
        </>
      )}
    </span>
  )
}
