/**
 * 인쇄 — 렌더러가 만든 자기완결 HTML(미리보기와 같은 것)을 숨김 창에 올려 인쇄한다.
 * 작업(job)이 있으면 그 프린터·매수·컬러·양면·용지로 바로 보내고(미리보기 창이 곧 인쇄 창),
 * 없으면 운영체제 인쇄 대화상자를 연다(고급 설정).
 */
import { BrowserWindow, type WebContents } from 'electron'
import { execFile } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pageSizeMicrons, parseWindowsDefaultPrinter, sanitizePrintJob, type PrintJob } from '../shared/print-options'

export interface PrinterList {
  printers: { name: string; displayName: string }[]
  /** 운영체제 기본 프린터 (모르면 null) */
  defaultName: string | null
}

/** macOS·리눅스(CUPS) 기본 프린터 — `lpstat -d` = "system default destination: 이름" */
function cupsDefaultPrinter(): Promise<string | null> {
  return new Promise((resolve) => {
    execFile('lpstat', ['-d'], { timeout: 3000 }, (err, stdout) => {
      if (err) return resolve(null)
      resolve(/:\s*(\S.*)$/m.exec(String(stdout))?.[1]?.trim() || null)
    })
  })
}

/** 운영체제 기본 프린터. 윈도우는 레지스트리 값 — 한글 이름은 콘솔 코드 페이지(cp949)로 나올 수 있다 */
function defaultPrinter(): Promise<string | null> {
  if (process.platform !== 'win32') return cupsDefaultPrinter()
  return new Promise((resolve) => {
    execFile(
      'reg',
      ['query', 'HKCU\\Software\\Microsoft\\Windows NT\\CurrentVersion\\Windows', '/v', 'Device'],
      { encoding: 'buffer', windowsHide: true, timeout: 3000 },
      (err, stdout) => {
        if (err) return resolve(null)
        const utf8 = new TextDecoder('utf-8').decode(stdout)
        const text = utf8.includes('�') ? new TextDecoder('euc-kr').decode(stdout) : utf8
        resolve(parseWindowsDefaultPrinter(text))
      }
    )
  })
}

export async function listPrinters(sender: WebContents): Promise<PrinterList> {
  const [printers, defaultName] = await Promise.all([sender.getPrintersAsync(), defaultPrinter()])
  const list = printers.map((p) => ({ name: p.name, displayName: p.displayName || p.name }))
  return { printers: list, defaultName: list.some((p) => p.name === defaultName) ? defaultName : null }
}

function printOptions(job: PrintJob | null): Electron.WebContentsPrintOptions {
  if (!job) return { silent: false, printBackground: true }
  return {
    silent: true,
    printBackground: true,
    deviceName: job.deviceName,
    copies: job.copies,
    collate: true,
    color: job.color,
    duplexMode: job.duplex,
    landscape: job.landscape,
    pageSize: pageSizeMicrons(job.paper),
    // 여백은 HTML(@page margin 0 + 용지 크기 그대로의 시트)이 정한다 — 미리보기와 같게
    margins: { marginType: 'none' }
  }
}

/**
 * HTML 인쇄. rawJob은 렌더러가 보낸 값이라 아는 프린터·값인지 확인한 뒤에만 바로 보낸다.
 * 반환: 보냈으면 true, 사용자가 대화상자를 취소했으면 false.
 */
export async function runPrint(sender: WebContents, html: string, rawJob?: unknown): Promise<boolean> {
  if (typeof html !== 'string' || !html.startsWith('<!doctype html>')) throw new Error('인쇄할 내용이 올바르지 않습니다')
  let job: PrintJob | null = null
  if (rawJob !== undefined && rawJob !== null) {
    const { printers } = await listPrinters(sender)
    job = sanitizePrintJob(rawJob, printers.map((p) => p.name))
    if (!job) throw new Error('프린터 설정이 올바르지 않습니다 — 프린터를 다시 골라 주세요')
  }
  const dir = mkdtempSync(join(tmpdir(), 'icepdf-print-'))
  const htmlPath = join(dir, 'print.html')
  writeFileSync(htmlPath, html, 'utf-8')
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true } })
  // 인쇄용 문서는 그림뿐 — 다른 곳으로 이동하거나 새 창을 여는 일은 막는다
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  try {
    await win.loadFile(htmlPath)
    // data URL 이미지가 실제로 디코드된 뒤 인쇄해야 빈 쪽이 안 나온다
    await win.webContents.executeJavaScript('Promise.all([...document.images].map((i) => i.decode().catch(() => {})))')
    return await new Promise<boolean>((resolve, reject) => {
      win.webContents.print(printOptions(job), (success, reason) => {
        if (success) resolve(true)
        else if (!reason || /cancel/i.test(reason)) resolve(false)
        else reject(new Error(`인쇄하지 못했습니다 (${reason})`))
      })
    })
  } finally {
    if (!win.isDestroyed()) win.close()
    try {
      rmSync(dir, { recursive: true, force: true })
    } catch {
      /* 임시 파일 정리 실패는 무시 */
    }
  }
}
