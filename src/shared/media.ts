/** 음악 컨트롤러 — 다른 앱(Apple Music·YouTube Music 등)의 재생 상태와 명령. 보조 프로세스의 출력은 여기서 검증한다 */

export interface MediaSession {
  /** 재생 앱의 Windows 앱 id */
  id: string
  title: string
  artist: string
  album: string
  playing: boolean
  canToggle: boolean
  canNext: boolean
  canPrev: boolean
}

export interface MediaApp {
  id: string
  name: string
}

export type MediaMessage =
  | { type: 'state'; sessions: MediaSession[] }
  | { type: 'apps'; apps: MediaApp[] }
  /** 앨범 표지 (없으면 null) */
  | { type: 'art'; id: string; image: string | null }
  /** 보조 프로세스가 끝났다 */
  | { type: 'stopped'; reason: string }

export type MediaCommandName = 'toggle' | 'next' | 'prev' | 'launch'
const COMMANDS: readonly MediaCommandName[] = ['toggle', 'next', 'prev', 'launch']

export interface MediaCommand {
  cmd: MediaCommandName
  id: string
}

const MAX_TEXT = 300
const MAX_ID = 512
const MAX_ART = 4_000_000

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const text = (v: unknown): string => (typeof v === 'string' ? v.slice(0, MAX_TEXT) : '')
const isId = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= MAX_ID

export function parseMediaCommand(raw: unknown): MediaCommand | null {
  if (!isObj(raw) || !isId(raw.id) || !COMMANDS.includes(raw.cmd as MediaCommandName)) return null
  return { cmd: raw.cmd as MediaCommandName, id: raw.id }
}

function parseSession(raw: unknown): MediaSession[] {
  if (!isObj(raw) || !isId(raw.id)) return []
  return [
    {
      id: raw.id,
      title: text(raw.title),
      artist: text(raw.artist),
      album: text(raw.album),
      playing: raw.playing === true,
      canToggle: raw.canToggle === true,
      canNext: raw.canNext === true,
      canPrev: raw.canPrev === true
    }
  ]
}

/** 보조 프로세스의 한 줄(JSON) → 메시지. 모르는 줄은 null */
export function parseMediaLine(line: string): MediaMessage | null {
  let raw: unknown
  try {
    raw = JSON.parse(line)
  } catch {
    return null
  }
  if (!isObj(raw)) return null
  if (raw.type === 'state' && Array.isArray(raw.sessions)) return { type: 'state', sessions: raw.sessions.flatMap(parseSession) }
  if (raw.type === 'apps' && Array.isArray(raw.apps)) {
    return { type: 'apps', apps: raw.apps.flatMap((a) => (isObj(a) && isId(a.id) && text(a.name) ? [{ id: a.id, name: text(a.name) }] : [])) }
  }
  if (raw.type === 'art' && isId(raw.id)) {
    const ok = typeof raw.data === 'string' && raw.data.length <= MAX_ART && /^[A-Za-z0-9+/]+=*$/.test(raw.data)
    const mime = raw.mime === 'image/png' ? 'image/png' : 'image/jpeg'
    return { type: 'art', id: raw.id, image: ok ? `data:${mime};base64,${raw.data as string}` : null }
  }
  return null
}

const MUSIC_APP = /music|spotify|melon|genie|bugs|flo|vibe|tidal|foobar|itunes/i

/** 보여줄 앱 — 직접 고른 앱 → 재생 중인 음악 앱 → 재생 중인 앱 → 음악 앱 → 첫째 */
export function pickSession(sessions: MediaSession[], preferred: string | null): MediaSession | null {
  const music = (s: MediaSession): boolean => MUSIC_APP.test(s.id)
  return (
    sessions.find((s) => s.id === preferred) ??
    sessions.find((s) => s.playing && music(s)) ??
    sessions.find((s) => s.playing) ??
    sessions.find(music) ??
    sessions[0] ??
    null
  )
}

const LABELS: readonly [RegExp, string][] = [
  [/apple.?music/i, 'Apple Music'],
  [/youtube.?music/i, 'YouTube Music'],
  [/spotify/i, 'Spotify'],
  [/netflix/i, 'Netflix'],
  [/msedge/i, 'Edge'],
  [/chrome/i, 'Chrome'],
  [/firefox/i, 'Firefox']
]

export function appLabel(id: string): string {
  const known = LABELS.find(([re]) => re.test(id))
  if (known) return known[1]
  const name = id.split('!')[0].split(/[\\/]/).pop() ?? id
  return name.replace(/\.exe$/i, '').slice(0, 40)
}
