/**
 * 음악 컨트롤러 — Windows의 미디어 제어(SMTC)로 다른 앱의 재생을 조종한다.
 * Node에서 바로 부를 수 없는 API라 작은 PowerShell 보조 프로세스를 띄운다.
 * 사용자가 컨트롤러를 켠 동안만 돌고, 앱이 끝나면 stdin이 닫혀 스스로 끝난다.
 */
import { app, ipcMain, type WebContents } from 'electron'
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { parseMediaCommand, parseMediaLine, type MediaMessage } from '../shared/media'

let helper: ChildProcessWithoutNullStreams | null = null
let target: WebContents | null = null
/** 마지막 메시지들 — 화면이 다시 붙으면 그대로 보내준다 */
let latest = new Map<string, MediaMessage>()

function scriptPath(): string {
  return app.isPackaged
    ? join(process.resourcesPath, 'build', 'media-control.ps1')
    : join(import.meta.dirname, '../../build/media-control.ps1')
}

function publish(msg: MediaMessage): void {
  latest.set(msg.type === 'art' ? `art:${msg.id}` : msg.type, msg)
  if (target && !target.isDestroyed()) target.send('media:message', msg)
}

function startMedia(sender: WebContents): void {
  target = sender
  if (process.platform !== 'win32') throw new Error('음악 컨트롤러는 Windows에서만 쓸 수 있습니다')
  if (helper) {
    for (const m of latest.values()) sender.send('media:message', m)
    return
  }
  const script = scriptPath()
  if (!existsSync(script)) throw new Error('음악 컨트롤러 파일이 없습니다')
  const exe = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  const child = spawn(exe, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script], { windowsHide: true })
  helper = child
  latest = new Map()
  let errors = ''
  child.stderr.setEncoding('utf8')
  child.stderr.on('data', (d: string) => {
    errors = (errors + d).slice(-2000)
  })
  child.stdin.on('error', () => undefined) // 이미 끝난 프로세스에 쓴 경우 — exit에서 처리
  createInterface({ input: child.stdout.setEncoding('utf8') }).on('line', (line) => {
    if (helper !== child) return
    const msg = parseMediaLine(line)
    if (msg) publish(msg)
  })
  const ended = (reason: string): void => {
    if (helper !== child) return // 사용자가 끈 것
    helper = null
    console.error('음악 컨트롤러 종료:', reason, errors)
    publish({ type: 'stopped', reason })
  }
  child.on('error', (e) => ended(e.message))
  child.on('exit', (code) => ended(`종료 코드 ${code}`))
}

export function stopMedia(): void {
  const child = helper
  helper = null
  latest = new Map()
  if (!child) return
  child.stdin.end()
  child.kill()
}

export function registerMediaIpc(): void {
  ipcMain.handle('media:start', (e) => startMedia(e.sender))
  ipcMain.handle('media:stop', () => stopMedia())
  ipcMain.handle('media:command', (_e, raw: unknown) => {
    const cmd = parseMediaCommand(raw)
    if (!cmd) throw new Error('잘못된 음악 명령입니다')
    helper?.stdin.write(JSON.stringify(cmd) + '\n')
  })
}
