/**
 * v2.1 e2e — ① 쪽이 화면 픽셀에 1:1 (PDF·EPUB, 보기 방식·확대·배율 바뀜) ② 슬라이드 단축키 F6·Ctrl+Shift+P·Esc
 * ③ 음악 컨트롤러: 시험용 재생기를 따로 띄워 제목·표지·일시정지·다음/이전 곡 (Windows)
 * 실제 사용자 데이터·음악 앱을 건드리지 않는다 (임시 폴더, 시험용 재생기의 제목일 때만 버튼을 누름).
 */
import { _electron as electron } from 'playwright-core'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'icepdf-v210-'))
const exe = process.env.ICEPDF_EXE
let fail = 0
const report = (n, ok, d = '') => {
  console.log(`[${ok ? 'PASS' : 'FAIL'}] ${n}${d ? ' — ' + d : ''}`)
  if (!ok) fail++
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const until = async (fn, ms = 12000) => {
  const end = Date.now() + ms
  for (;;) {
    const v = await fn().catch(() => null)
    if (v || Date.now() > end) return v
    await sleep(200)
  }
}

const launch = (file) =>
  electron.launch({
    ...(exe ? { executablePath: path.resolve(root, exe), args: [file] } : { args: [root, file] }),
    cwd: root,
    env: { ...process.env, ICEPDF_USER_DATA: path.join(tmp, path.basename(file)) }
  })

/** 보이는 쪽의 캔버스가 엔진이 같은 크기로 그린 그림과 픽셀까지 같은지 */
const exact = (win) =>
  win.evaluate(async () => {
    const c = [...document.querySelectorAll('.page-canvas')].find((e) => e.getBoundingClientRect().bottom > 200)
    const s = window.__icepdf.state()
    const r = await window.icepdf.engine(s.activeDocId, 'render', { page: Number(c.closest('.page-view').dataset.page), size: { w: c.width, h: c.height } })
    const o = new OffscreenCanvas(c.width, c.height)
    o.getContext('2d').drawImage(await createImageBitmap(new Blob([r.png])), 0, 0)
    const a = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
    const b = o.getContext('2d').getImageData(0, 0, c.width, c.height).data
    let diff = 0
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) diff++
    const css = c.getBoundingClientRect().width * devicePixelRatio
    const row = c.closest('.page-row')
    return { diff, w: c.width, engine: r.width, css: +css.toFixed(2), dpr: devicePixelRatio, transform: row ? getComputedStyle(row).transform : 'none' }
  })
const isExact = (r) => r.diff === 0 && r.engine === r.w && Math.abs(r.css - r.w) < 0.1 && r.transform === 'none'

for (const f of ['korean.pdf', 'sample.epub']) {
  const app = await launch(path.join(root, 'samples', f))
  try {
    const win = await app.firstWindow()
    await win.waitForSelector('.page-canvas', { timeout: 20000 })
    const check = async (name) => {
      await sleep(900)
      const r = await exact(win)
      report(`${f} 픽셀 1:1 — ${name}`, isExact(r), JSON.stringify(r))
      return r
    }
    await check('처음')
    await win.click('[title^="폭 맞춤"]')
    await check('폭 맞춤')
    await win.click('[title^="쪽 맞춤"]')
    await check('쪽 맞춤')
    await win.evaluate(() => {
      for (let i = 0; i < 5; i++) document.querySelector('.viewer').dispatchEvent(new WheelEvent('wheel', { deltaY: -100, ctrlKey: true, bubbles: true, cancelable: true }))
    })
    await check('Ctrl+휠 확대')
    const before = await exact(win)
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.setZoomFactor(1.3))
    const after = await check('화면 배율 바뀜')
    report(`${f} 배율이 바뀌면 새 크기로 다시 그림`, after.dpr !== before.dpr && after.w !== before.w, `${before.w} → ${after.w}`)
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.setZoomFactor(1))
    await sleep(500)

    const press = (keyCode, modifiers = []) =>
      app.evaluate(({ BrowserWindow }, k) => {
        const w = BrowserWindow.getAllWindows()[0]
        w.focus()
        for (const type of ['keyDown', 'keyUp']) w.webContents.sendInputEvent({ type, ...k })
      }, { keyCode, modifiers })
    const mode = () => win.evaluate(() => window.__icepdf.state().viewMode)
    const page = () => win.evaluate(() => window.__icepdf.state().currentPage)
    const zoomBefore = await win.evaluate(() => window.__icepdf.state().zoom)
    await press('F6')
    report(`${f} F6 → 슬라이드`, !!(await until(async () => (await mode()) === 'slide', 3000)))
    await check('슬라이드')
    await win.evaluate(() => window.__icepdf.state().gotoPage(1))
    const want = await page()
    await sleep(400)
    await press('Escape')
    report(`${f} Esc → 일반 보기`, !!(await until(async () => (await mode()) === 'scroll', 3000)))
    await sleep(500)
    report(`${f} 보던 쪽 유지`, (await page()) === want, JSON.stringify(await win.evaluate((w) => { const s = window.__icepdf.state(); const v = document.querySelector('.viewer'); return { want: w, page: s.currentPage, target: s.scrollTarget, seq: s.navSeq, zoom: s.zoom, top: v?.scrollTop, height: v?.scrollHeight, view: v?.clientHeight } }, want)))
    const zoom = await win.evaluate(() => window.__icepdf.state().zoom)
    report(`${f} 확대 배율 유지 (예전 쪽 맞춤이 되살아나지 않음)`, Math.abs(zoom - zoomBefore) < 1e-6, `${zoomBefore.toFixed(3)} → ${zoom.toFixed(3)}`)
    await press('P', ['control', 'shift'])
    report(`${f} 예전 단축키 Ctrl+Shift+P도 동작`, !!(await until(async () => (await mode()) === 'slide', 3000)))
    await press('F6')
    report(`${f} F6 다시 → 일반 보기`, !!(await until(async () => (await mode()) === 'scroll', 3000)))
  } finally {
    await app.close()
  }
}

if (process.platform === 'win32') {
  const TITLE = '겨울 노래 (ICEPDF 시험)'
  const dir = path.join(tmp, 'player')
  fs.mkdirSync(dir)
  fs.writeFileSync(path.join(dir, 'package.json'), '{"name":"icepdf-test-player","main":"main.cjs"}')
  fs.writeFileSync(path.join(dir, 'index.html'), '<meta charset="utf-8"><audio id="a" loop></audio>')
  fs.writeFileSync(
    path.join(dir, 'main.cjs'),
    `const { app, BrowserWindow } = require('electron')
app.setAppUserModelId('ICEPDF.Test.Music')
app.setPath('userData', ${JSON.stringify(path.join(dir, 'ud'))})
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')
app.whenReady().then(() => new BrowserWindow({ width: 300, height: 200 }).loadFile('index.html'))`
  )
  const player = await electron.launch({ args: [dir], cwd: dir })
  const app = await launch(path.join(root, 'samples', 'korean.pdf'))
  try {
    const pw = await player.firstWindow()
    await pw.evaluate(async (title) => {
      const rate = 8000
      const n = rate * 30
      const v = new DataView(new ArrayBuffer(44 + n))
      const str = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)))
      str(0, 'RIFF'); v.setUint32(4, 36 + n, true); str(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true)
      v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true)
      str(36, 'data'); v.setUint32(40, n, true)
      for (let i = 0; i < n; i++) v.setUint8(44 + i, 128) // 무음
      const c = document.createElement('canvas')
      c.width = c.height = 128
      c.getContext('2d').fillStyle = '#c33'
      c.getContext('2d').fillRect(0, 0, 128, 128)
      navigator.mediaSession.metadata = new MediaMetadata({ title, artist: '시험 가수', album: '시험 앨범', artwork: [{ src: c.toDataURL('image/png'), sizes: '128x128', type: 'image/png' }] })
      window.calls = []
      for (const k of ['nexttrack', 'previoustrack']) navigator.mediaSession.setActionHandler(k, () => window.calls.push(k))
      const a = document.getElementById('a')
      a.src = URL.createObjectURL(new Blob([v.buffer], { type: 'audio/wav' }))
      await a.play()
    }, TITLE)
    const win = await app.firstWindow()
    await win.waitForSelector('.page-canvas', { timeout: 20000 })
    report('음악 컨트롤러는 처음엔 꺼져 있음', (await win.locator('.media-power').count()) === 1 && (await win.locator('.media-title, .media-hint').count()) === 0)
    await win.click('.media-power')
    const mine = () => win.evaluate((t) => document.querySelector('.media-title')?.textContent.includes(t) ?? false, TITLE)
    const shown = await until(mine, 25000)
    report('재생 중인 곡 제목·가수 (한글)', !!shown, await win.evaluate(() => document.querySelector('.media')?.textContent))
    if (shown) {
      report('앨범 표지', !!(await until(() => win.evaluate(() => (document.querySelector('.media-art')?.naturalWidth ?? 0) > 0))))
      const paused = () => pw.evaluate(() => document.getElementById('a').paused)
      const click = async (sel) => {
        if (!(await mine())) throw new Error('시험용 재생기가 아닙니다')
        await win.click(sel)
      }
      await click('.media-toggle')
      report('일시정지 → 실제로 멈춤', !!(await until(paused)))
      report('버튼이 재생으로 바뀜', !!(await until(() => win.evaluate(() => document.querySelector('.media-toggle').title === '재생'))))
      await click('.media-toggle')
      report('재생 → 실제로 이어짐', !!(await until(async () => !(await paused()))))
      await click('.media-next')
      await click('.media-prev')
      report('다음 곡·이전 곡', !!(await until(() => pw.evaluate(() => window.calls.join() === 'nexttrack,previoustrack'))), await pw.evaluate(() => window.calls.join()))
      await win.screenshot({ path: path.join(tmp, 'media.png') })
      await win.click('.media-power')
      report('끄면 사라짐', !!(await until(() => win.evaluate(() => !document.querySelector('.media-title, .media-hint')))))
    }
  } finally {
    await app.close()
    await player.close()
  }
}

console.log(`임시 폴더: ${tmp}`)
console.log(fail ? `\n${fail}개 실패` : '\n전부 통과')
process.exit(fail ? 1 : 0)
