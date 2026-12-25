/** 음악 컨트롤러 — 보조 프로세스 출력·명령 검증, 보여줄 앱 고르기, 앱 이름 */
import fs from 'node:fs'
import { appLabel, parseMediaCommand, parseMediaLine, pickSession, type MediaSession } from '../src/shared/media'

let fail = 0
const check = (n: string, cond: boolean, d = ''): void => {
  console.log(`[${cond ? 'PASS' : 'FAIL'}] ${n}${d ? ' — ' + d : ''}`)
  if (!cond) fail++
}
const s = (id: string, playing: boolean): MediaSession => ({ id, title: 't', artist: '', album: '', playing, canToggle: true, canNext: true, canPrev: true })
const apple = 'AppleInc.AppleMusicWin_nzyj5cx40ttqa!App'

check('깨진 줄은 무시', parseMediaLine('{oops') === null && parseMediaLine('null') === null && parseMediaLine('{"type":"x"}') === null)
const st = parseMediaLine(JSON.stringify({ type: 'state', sessions: [{ id: apple, title: 'ㄱ'.repeat(999), playing: 'yes' }, { title: 'id 없음' }] }))
check('상태: id 없는 항목 버림·긴 제목 자름·불리언만', st?.type === 'state' && st.sessions.length === 1 && st.sessions[0].title.length === 300 && !st.sessions[0].playing)
const art = parseMediaLine('{"type":"art","id":"a","data":"QUJD","mime":"image/svg+xml"}')
check('표지는 png/jpeg로만', art?.type === 'art' && art.image === 'data:image/jpeg;base64,QUJD')
const bad = parseMediaLine('{"type":"art","id":"a","data":"\\"><script>"}')
check('base64가 아닌 표지는 버림', bad?.type === 'art' && bad.image === null)
check('명령 검증', parseMediaCommand({ cmd: 'next', id: apple })?.cmd === 'next' && !parseMediaCommand({ cmd: 'rm', id: apple }) && !parseMediaCommand({ cmd: 'next' }) && !parseMediaCommand('next'))
check('재생 중인 음악 앱 우선', pickSession([s('Netflix.App', true), s(apple, true)], null)?.id === apple)
check('멈춘 음악 앱보다 재생 중인 앱', pickSession([s(apple, false), s('Chrome', true)], null)?.id === 'Chrome')
check('직접 고른 앱이 먼저, 사라지면 자동', pickSession([s(apple, true), s('Chrome', false)], 'Chrome')?.id === 'Chrome' && pickSession([s(apple, false)], 'Chrome')?.id === apple)
check('앱 없음', pickSession([], null) === null)
check('앱 이름', appLabel(apple) === 'Apple Music' && appLabel('com.squirrel.youtube_music_desktop_app.youtube-music-desktop-app') === 'YouTube Music' && appLabel('C:\\x\\foo.exe') === 'foo')
const ps = fs.readFileSync(new URL('../build/media-control.ps1', import.meta.url))
check('보조 스크립트는 ASCII만 (PowerShell 5.1이 한글을 깨뜨린다)', ps.every((b) => b < 128))

console.log(fail ? `\n${fail}개 실패` : '\n전부 통과')
process.exit(fail ? 1 : 0)
