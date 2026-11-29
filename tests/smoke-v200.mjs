/**
 * v2.0 e2e (실제 마우스·클릭) —
 * ① 형광펜을 쪽 넘어 하나로: PDF(머리말·꼬리말 빼고 두 쪽 주석 = 모아보기 1건, Ctrl+Z 한 번, 삭제 한 번),
 *    끌다가 화면 아래 끝에 대면 자동 스크롤, EPUB 선택 막대로 쪽 넘김 밑줄
 * ② 진짜 줄바꿈만: 한글 PDF 여러 줄 밑줄·문장 카드에 화면 줄바꿈이 없다
 * ③ 문장 카드 출처 줄표 끄기 — 캔버스가 바뀌고, 다시 열어도·앱을 다시 켜도 기억
 * ④ 인쇄: 프린터 목록·기본 프린터, 미리보기(용지 비율·흑백·양면 앞뒤), [인쇄] = 고른 설정으로 바로 보냄,
 *    [고급 설정] = OS 인쇄 창, 설정 기억. 실제 프린터 대신 printToPDF로 가로채 결과 PDF를 확인한다.
 * 실제 사용자 데이터를 건드리지 않게 임시 폴더를 ICEPDF_USER_DATA 로 넘겨 띄운다.
 */
import { _electron as electron } from 'playwright-core'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import * as mupdf from 'mupdf'
import { createHash } from 'node:crypto'

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'icepdf-v200-'))
const userData = path.join(tmp, 'userdata')
const bookPdf = path.join(tmp, '쪽넘김.pdf')
const colorPdf = path.join(tmp, '색.pdf')
const koreanPdf = path.join(root, 'samples', 'korean.pdf')
const epub = path.join(root, 'samples', 'sample.epub')

let fail = 0
const report = (n, ok, d = '') => {
  console.log(`[${ok ? 'PASS' : 'FAIL'}] ${n}${d ? ' — ' + d : ''}`)
  if (!ok) fail++
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// ── 시험 문서: 쪽마다 머리말·쪽 번호 + 본문 33줄(줄마다 꽉 찬 한글 20자) ──
const hex = (s) => [...s].map((c) => c.codePointAt(0).toString(16).padStart(4, '0')).join('')
const LINES = 33
const lineText = (p, k) =>
  Array.from({ length: 20 }, (_, j) => String.fromCharCode(0xac00 + (((p * LINES + k) * 20 + j) * 37) % 11172)).join('')
{
  const doc = new mupdf.PDFDocument()
  const cjk = doc.addCJKFont(new mupdf.Font('ko'), 'ko', 0, true)
  for (let p = 0; p < 3; p++) {
    const ops = [`BT /K1 9 Tf 72 812 Td <${hex('머리말 시험 문서')}> Tj ET`, `BT /K1 9 Tf 290 26 Td <${hex(`- ${p + 1} -`)}> Tj ET`]
    for (let k = 0; k < LINES; k++) ops.push(`BT /K1 14 Tf 72 ${742 - k * 20} Td <${hex(lineText(p, k))}> Tj ET`)
    doc.insertPage(-1, doc.addPage([0, 0, 595, 842], 0, doc.addObject({ Font: { K1: cjk } }), ops.join('\n')))
  }
  fs.writeFileSync(bookPdf, doc.saveToBuffer('').asUint8Array())
  // 인쇄 흑백 확인용 — 빨간 사각형 3쪽
  const c = new mupdf.PDFDocument()
  for (let p = 0; p < 3; p++) c.insertPage(-1, c.addPage([0, 0, 595, 842], 0, c.newDictionary(), '1 0 0 rg 100 300 395 300 re f'))
  fs.writeFileSync(colorPdf, c.saveToBuffer('').asUint8Array())
}

// ── 사용자 책(세이노의 가르침)과 같은 조판의 EPUB — 줄 간격 1.9em·글자 단위 줄바꿈·양쪽 정렬·들여쓰기 ──
// mupdf는 이런 책에서 줄마다 블록을 따로 만들고 줄 끝 띄어쓰기를 지운다 → 원문으로 문단·띄어쓰기를 되찾아야 한다
const seinoEpub = path.join(tmp, '세이노같은책.epub')
const SP1 = '“야, 이 녀석아. 내 이야기 똑바로 들어라. 현재까지 노력이라고는 개뿔도 안 하고 살다가 이제 와서 오퍼상이나 해 보려고 한다고? 하다못해 구멍가게를 하더라도 공부할 게 많은데 무역에 관한 책 한 권 안 본 사람이 오퍼상이나? 그런 정신 자세로 얼마 전까지 회사를 다녔다는 게 정말 신통방통하다.”'
const SP2 = '그의 눈에는 눈물이 고이기 시작했지만 나는 말을 멈추지 않았다.'
{
  /** 압축 없는 zip (EPUB) */
  const crc32 = (buf) => {
    let c = ~0
    for (const b of buf) {
      c ^= b
      for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1
    }
    return ~c >>> 0
  }
  const files = [
    ['mimetype', 'application/epub+zip'],
    ['META-INF/container.xml', '<?xml version="1.0"?><container><rootfiles><rootfile full-path="OEBPS/content.opf"/></rootfiles></container>'],
    ['OEBPS/content.opf', '<?xml version="1.0"?><package version="3.0"><metadata/><manifest><item id="c1" href="ch1.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="c1"/></spine></package>'],
    [
      'OEBPS/ch1.xhtml',
      `<?xml version="1.0" encoding="UTF-8"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>t</title><style>p{line-height:1.9em;word-break:break-all;text-align:justify;text-indent:1em;margin:0}</style></head><body>\n<p>${SP1}</p>\n<p>${SP2}</p>\n<p>자, 독자들은 내가 뭘 말하는지 이미 너무나 잘 알 것이다.</p>\n</body></html>`
    ]
  ]
  const locals = []
  const centrals = []
  let offset = 0
  for (const [name, text] of files) {
    const data = Buffer.from(text, 'utf-8')
    const nameB = Buffer.from(name, 'utf-8')
    const l = Buffer.alloc(30)
    l.writeUInt32LE(0x04034b50, 0)
    l.writeUInt16LE(20, 4)
    l.writeUInt16LE(0x0800, 6)
    l.writeUInt32LE(crc32(data), 14)
    l.writeUInt32LE(data.length, 18)
    l.writeUInt32LE(data.length, 22)
    l.writeUInt16LE(nameB.length, 26)
    const c = Buffer.alloc(46)
    c.writeUInt32LE(0x02014b50, 0)
    c.writeUInt16LE(20, 4)
    c.writeUInt16LE(20, 6)
    c.writeUInt16LE(0x0800, 8)
    c.writeUInt32LE(crc32(data), 16)
    c.writeUInt32LE(data.length, 20)
    c.writeUInt32LE(data.length, 24)
    c.writeUInt16LE(nameB.length, 28)
    c.writeUInt32LE(offset, 42)
    locals.push(l, nameB, data)
    centrals.push(c, nameB)
    offset += 30 + nameB.length + data.length
  }
  const cd = Buffer.concat(centrals)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(files.length, 8)
  end.writeUInt16LE(files.length, 10)
  end.writeUInt32LE(cd.length, 12)
  end.writeUInt32LE(offset, 16)
  const bytes = Buffer.concat([...locals, cd, end])
  fs.writeFileSync(seinoEpub, bytes)
  // v2.0 이전에 저장된 밑줄처럼 화면 줄마다 줄바꿈이 든 기록 — 모아보기에서 원문으로 보여야 한다
  const key = 'epub:' + createHash('sha1').update(bytes).digest('hex')
  const compact = (s) => s.replace(/\s+/g, '')
  const old = {
    id: 'n-old-1',
    color: '#ffe04d',
    style: 'highlight',
    text: '그의 눈에는 눈물이 고이기 시작했지만 나는 말을 멈추지 않\n았다.',
    anchor: { exact: compact(SP2), prefix: compact(SP1).slice(-32), suffix: '자,독자들은내가뭘말하는지', ratio: 0 },
    createdAt: 1700000000000
  }
  fs.mkdirSync(userData, { recursive: true })
  fs.writeFileSync(
    path.join(userData, 'library.json'),
    JSON.stringify({ version: 1, settings: { epubTheme: 'light', epubFont: '' }, books: { [key]: { title: '세이노같은책.epub', path: seinoEpub, kind: 'epub', lastPage: 0, pageCount: 1, fontSize: null, updatedAt: 1, notes: [old] } } })
  )
}

const exe = process.env.ICEPDF_EXE
async function launch(file) {
  const env = { ...process.env, ICEPDF_USER_DATA: userData }
  const app = await electron.launch(exe ? { executablePath: exe, args: [file], env } : { args: ['.', file], cwd: root, env })
  const win = await app.firstWindow()
  win.on('console', (m) => {
    if (m.type() === 'error') console.log('  [err]', m.text())
  })
  await win.waitForLoadState('domcontentloaded')
  await win.waitForSelector('.page-canvas', { timeout: 20000 })
  await app.evaluate(({ dialog }) => {
    dialog.showMessageBox = async () => ({ response: 1 }) // 닫을 때 저장 확인 → 저장 안 함 (시험 파일 보존)
  })
  return { app, win }
}
const state = (win) => win.evaluate(() => window.__icepdf.state())
async function waitFor(win, fn, arg, ms = 15000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    if (await win.evaluate(fn, arg)) return true
    await sleep(100)
  }
  return false
}
async function openDoc(win, file, kind) {
  await win.evaluate((p) => window.__icepdf.actions.openFile(p), file)
  await waitFor(win, ([p, k]) => window.__icepdf.state().info?.filePath === p && window.__icepdf.state().info?.kind === k, [file, kind])
  await sleep(900)
}
/** 엔진에 물어본 쪽의 글줄 상자들 (fitz pt) */
const pageLines = (win, page) =>
  win.evaluate(async (pg) => {
    const s = window.__icepdf.state()
    const info = s.info.pages[pg]
    const r = await window.icepdf.engine(s.activeDocId, 'selection', {
      page: pg,
      ax: 0,
      ay: 0,
      bx: info.width,
      by: info.height,
      fromStart: true,
      toEnd: true
    })
    return r.lines.map((l) => ({ text: l.text, box: l.box }))
  }, page)
/** 쪽 좌표(pt) → 화면 좌표 */
async function screenPoint(win, page, x, y) {
  const box = await win.locator(`.page-view[data-page="${page}"]`).boundingBox()
  const { zoom } = await state(win)
  return [box.x + x * zoom, box.y + y * zoom]
}
/** 두 쪽 경계가 화면 가운데 오게 */
async function centerBoundary(win, page) {
  await win.evaluate((pg) => {
    const v = document.querySelector('.viewer')
    const el = document.querySelector(`.page-view[data-page="${pg}"]`)
    const r = el.getBoundingClientRect()
    const vr = v.getBoundingClientRect()
    v.scrollTop += r.bottom - (vr.top + vr.height / 2)
  }, page)
  await sleep(600)
}
async function drag(win, from, to, steps = 25) {
  await win.mouse.move(from[0], from[1])
  await win.mouse.down()
  await win.mouse.move(to[0], to[1], { steps })
  await win.mouse.up()
}
const squares = (win, page) =>
  win.evaluate(async (pg) => {
    const s = window.__icepdf.state()
    const list = await window.icepdf.engine(s.activeDocId, 'listAnnots', { page: pg })
    return list.filter((a) => a.type === 'Square').length
  }, page)

// ════════ ① PDF 형광펜 쪽 넘김 ════════
let { app, win } = await launch(bookPdf)
await win.evaluate(() => window.__icepdf.state().set({ zoom: 0.55 }))
await sleep(600)
await centerBoundary(win, 0)
const p0 = await pageLines(win, 0)
const p1 = await pageLines(win, 1)
report('엔진 줄 정보 (머리말·본문·꼬리말)', p0.length === LINES + 2 && p1.length === LINES + 2, `${p0.length}/${p1.length}`)
const last0 = p0.find((l) => l.text === lineText(0, LINES - 1))
const first1 = p1.find((l) => l.text === lineText(1, 0))
await win.locator('.tb-tool-highlight').click()
const from = await screenPoint(win, 0, last0.box[0] + 1, (last0.box[1] + last0.box[3]) / 2)
const to = await screenPoint(win, 1, first1.box[2] - 1, (first1.box[1] + first1.box[3]) / 2)
await drag(win, from, to)
report('두 쪽에 걸친 형광펜 → 모아보기 1건', await waitFor(win, () => window.__icepdf.state().notes.length === 1))
let s = await state(win)
const expected = lineText(0, LINES - 1) + lineText(1, 0)
report('밑줄 글 = 두 쪽 본문 이어 붙임 (쪽 번호·머리말 없음)', s.notes[0]?.text === expected, JSON.stringify(s.notes[0]?.text))
report('주석은 두 쪽에 (꼬리말·머리말 자리엔 없음)', (await squares(win, 0)) === 1 && (await squares(win, 1)) === 1, `${await squares(win, 0)}+${await squares(win, 1)}`)
report('모아보기 쪽 = 시작 쪽', s.notes[0]?.page === 0)
report('끌기 끝나면 시작 쪽 고정 풀림', s.dragPage === null)

// 모아보기 목록은 밑줄 탭이 열려 있을 때 편집(되돌리기)마다 다시 읽는다
await win.locator('.sidebar-tabs button', { hasText: '밑줄' }).click()
await sleep(400)
await win.keyboard.press('Control+z')
report('Ctrl+Z 한 번에 두 쪽 모두 사라짐', await waitFor(win, () => window.__icepdf.state().notes.length === 0))
report('두 쪽 주석 0개', (await squares(win, 0)) + (await squares(win, 1)) === 0)
await win.keyboard.press('Control+y')
report('다시 실행 → 1건', await waitFor(win, () => window.__icepdf.state().notes.length === 1))

await win.locator('.note-row').first().hover()
await win.locator('.note-row').first().locator('button[title="삭제"]').click()
report('모아보기에서 삭제 → 두 쪽 모두 지워짐', await waitFor(win, () => window.__icepdf.state().notes.length === 0))
report('두 쪽 주석 0개 (삭제)', (await squares(win, 0)) + (await squares(win, 1)) === 0)

// 자동 스크롤 — 화면 아래 끝에 대고 있으면 다음 쪽까지 늘어난다
await win.evaluate(() => window.__icepdf.state().set({ zoom: 1 }))
await sleep(500)
await win.evaluate(() => {
  document.querySelector('.viewer').scrollTop = 0
})
await sleep(500)
const line3 = p0.find((l) => l.text === lineText(0, 3))
const start = await screenPoint(win, 0, line3.box[0] + 1, (line3.box[1] + line3.box[3]) / 2)
const vr = await win.locator('.viewer').boundingBox()
const top0 = await win.evaluate(() => document.querySelector('.viewer').scrollTop)
await win.mouse.move(start[0], start[1])
await win.mouse.down()
await win.mouse.move(start[0] + 100, vr.y + vr.height - 6, { steps: 10 })
await sleep(1100)
const scrolled = await win.evaluate(() => document.querySelector('.viewer').scrollTop)
await win.mouse.move(start[0] + 120, vr.y + vr.height - 30, { steps: 3 })
await sleep(150)
await win.mouse.up()
report('아래 끝에 대면 저절로 스크롤', scrolled - top0 > 400, `${top0} → ${scrolled}`)
report('자동 스크롤로 넘어간 쪽까지 형광펜 1건', await waitFor(win, () => window.__icepdf.state().notes.length === 1))
report('다음 쪽에도 주석', (await squares(win, 1)) > 0, `${await squares(win, 0)}+${await squares(win, 1)}`)
s = await state(win)
report('자동 스크롤 형광펜 글에 쪽 번호 없음', !/- \d -/.test(s.notes[0]?.text ?? '') && !(s.notes[0]?.text ?? '').includes('머리말'))

// 끌지 않고 아래 끝 근처를 그냥 누르면 — 스크롤도 형광펜도 없어야 한다 (리뷰 지적)
const vb = await win.locator('.viewer').boundingBox()
const beforeTop = await win.evaluate(() => document.querySelector('.viewer').scrollTop)
await win.mouse.move(vb.x + vb.width / 2, vb.y + vb.height - 10)
await win.mouse.down()
await sleep(700)
await win.mouse.up()
await sleep(500)
const afterTop = await win.evaluate(() => document.querySelector('.viewer').scrollTop)
report('가장자리 그냥 클릭 → 자동 스크롤 없음', afterTop === beforeTop, `${beforeTop} → ${afterTop}`)
report('가장자리 그냥 클릭 → 형광펜 안 생김', (await state(win)).notes.length === 1 && (await state(win)).dragPage === null)

// ════════ ② 진짜 줄바꿈만 (한글 PDF) ════════
await openDoc(win, koreanPdf, 'pdf')
await win.evaluate(() => window.__icepdf.state().set({ zoom: 1 }))
await sleep(500)
await win.locator('.tb-btn[title="텍스트 선택"]').click()
const kl = await pageLines(win, 0)
const ka = kl.find((l) => l.text.startsWith('이 문서는'))
const kb = kl.find((l) => l.text.startsWith('과 한글'))
await win.evaluate(() => {
  document.querySelector('.viewer').scrollTop = 0
})
await sleep(400)
await drag(win, await screenPoint(win, 0, ka.box[0] + 1, (ka.box[1] + ka.box[3]) / 2), await screenPoint(win, 0, kb.box[2] - 1, (kb.box[1] + kb.box[3]) / 2), 15)
await sleep(500)
report('선택 막대 표시', await win.locator('.sel-popup').isVisible())
const raw = (await state(win)).selection?.text ?? ''
report('복사용 원문은 화면 줄마다 끊김 (그대로)', raw.includes('\n'), JSON.stringify(raw))
await win.locator('.sel-popup .sel-card').click()
await win.waitForSelector('.card-modal')
const cardText = await win.locator('.card-modal textarea').inputValue()
report('문장 카드 = 줄바꿈 없이 한 문단', !cardText.includes('\n') && cardText.includes('핵심 기능과 한글 문서 변환을'), JSON.stringify(cardText))

// ════════ ③ 문장 카드 출처 줄표 ════════
const sourceSig = () =>
  win.evaluate(() => {
    const c = document.querySelector('.card-canvas')
    const d = c.getContext('2d').getImageData(0, Math.round(c.height * 0.88), c.width, Math.round(c.height * 0.12)).data
    let h = 0
    for (let i = 0; i < d.length; i += 13) h = (h * 31 + d[i]) >>> 0
    return h
  })
const activeMark = () => win.locator('.card-source-mark button.active').innerText()
report('출처 줄표 기본 = 줄표', (await activeMark()).includes('줄표'))
const withDash = await sourceSig()
await win.locator('.card-source-mark button', { hasText: '없음' }).click()
await sleep(300)
report('줄표 끄기 → 출처 그림이 바뀜', (await sourceSig()) !== withDash)
report('줄표 끄기 선택됨', (await activeMark()) === '없음')
await win.locator('.card-actions button', { hasText: '닫기' }).click()
await win.evaluate(() => window.__icepdf.state().set({ cardDraft: { text: '다시 연 문장', source: '시험 책' } }))
await win.waitForSelector('.card-modal')
report('다시 열어도 줄표 없음 유지', (await activeMark()) === '없음')
await win.keyboard.press('Escape')

// 같은 문단 밑줄로 저장 → 줄바꿈 없음
await drag(win, await screenPoint(win, 0, ka.box[0] + 1, (ka.box[1] + ka.box[3]) / 2), await screenPoint(win, 0, kb.box[2] - 1, (kb.box[1] + kb.box[3]) / 2), 15)
await sleep(500)
await win.locator('.sel-popup .sel-swatch').first().click()
report('한글 PDF 밑줄 저장', await waitFor(win, () => window.__icepdf.state().notes.length === 1))
const kNote = (await state(win)).notes[0]?.text ?? ''
report('밑줄 글에 화면 줄바꿈 없음', !kNote.includes('\n') && kNote.endsWith('함께 시험합니다.'), JSON.stringify(kNote))
await app.close()

// 앱을 다시 켜도 줄표 설정 기억
;({ app, win } = await launch(bookPdf))
await win.evaluate(() => window.__icepdf.state().set({ cardDraft: { text: '재시작 후 문장', source: '시험 책' } }))
await win.waitForSelector('.card-modal')
report('재시작 후에도 줄표 없음 기억', (await activeMark()) === '없음')
await win.keyboard.press('Escape')

// ════════ EPUB 선택 막대로 쪽 넘김 밑줄 ════════
await openDoc(win, epub, 'epub')
await win.evaluate(() => window.__icepdf.state().set({ zoom: 0.8 }))
await sleep(600)
await centerBoundary(win, 1)
await win.locator('.tb-btn[title="텍스트 선택"]').click()
const e1 = await pageLines(win, 1)
const e2 = await pageLines(win, 2)
const eLast = e1[e1.length - 1]
const eFirst = e2[0]
await drag(win, await screenPoint(win, 1, eLast.box[0] + 1, (eLast.box[1] + eLast.box[3]) / 2), await screenPoint(win, 2, eFirst.box[2] - 1, (eFirst.box[1] + eFirst.box[3]) / 2))
await sleep(500)
s = await state(win)
report('EPUB 쪽 넘김 선택 = 두 쪽', s.selection?.parts.length === 2, JSON.stringify(s.selection?.parts.map((p) => p.page)))
report('선택 막대는 끝낸 쪽(2쪽)에', s.selection?.focusPage === 2 && (await win.locator('.page-view[data-page="2"] .sel-popup').count()) === 1)
await win.locator('.sel-popup .sel-swatch').nth(2).click()
report('EPUB 밑줄 1개', await waitFor(win, () => window.__icepdf.state().epubNotes.length === 1))
await waitFor(win, () => Object.keys(window.__icepdf.state().noteMarks).length === 2)
s = await state(win)
report('밑줄 표시가 두 쪽에', !!s.noteMarks[1]?.length && !!s.noteMarks[2]?.length, Object.keys(s.noteMarks).join(','))
const eNote = s.epubNotes[0]?.text ?? ''
report('EPUB 밑줄 글 = 쪽을 넘어 띄어 써서 한 문단', eNote === `${eLast.text} ${eFirst.text}`.replace(/\s+/g, ' ').trim(), JSON.stringify(eNote))

// ════════ ⑤ 사용자 책과 같은 조판의 EPUB — 원문 그대로 (카드·복사·밑줄·예전 밑줄) ════════
await openDoc(win, seinoEpub, 'epub')
await win.evaluate(() => window.__icepdf.state().set({ zoom: 1 }))
await sleep(500)
await win.evaluate(() => {
  document.querySelector('.viewer').scrollTop = 0
})
await sleep(400)
await win.locator('.sidebar-tabs button', { hasText: '밑줄' }).click()
await waitFor(win, () => window.__icepdf.state().notes.length === 1)
s = await state(win)
report('예전 밑줄(화면 줄마다 줄바꿈)은 원문으로 보임', s.notes[0]?.text === SP2, JSON.stringify(s.notes[0]?.text))
report('예전 밑줄 기록 자체는 그대로 (파일을 고치지 않음)', s.epubNotes[0]?.text.includes('\n'))
await win.locator('.tb-btn[title="텍스트 선택"]').click()
const sl = await pageLines(win, 0)
const sFirst = sl.find((l) => l.text.startsWith('“야,'))
const sLast = sl[sl.findIndex((l) => l.text.startsWith('자,')) - 1] // 둘째 문단 마지막 줄 (셋째 문단 바로 앞)
await drag(win, await screenPoint(win, 0, sFirst.box[0] + 1, (sFirst.box[1] + sFirst.box[3]) / 2), await screenPoint(win, 0, sLast.box[2] - 1, (sLast.box[1] + sLast.box[3]) / 2), 20)
await sleep(500)
const rawSel = (await state(win)).selection?.text ?? ''
report('(재현) 화면 줄은 글자 사이에서 끊겨 있음', rawSel.split('\n').length > 4, `${rawSel.split('\n').length}줄`)
await win.locator('.sel-popup .sel-card').click()
await win.waitForSelector('.card-modal')
const sCard = await win.locator('.card-modal textarea').inputValue()
report('문장 카드 = 원문 (문단 2개, 띄어쓰기 원래대로)', sCard === `${SP1}\n${SP2}`, JSON.stringify(sCard))
await win.keyboard.press('Escape')
await drag(win, await screenPoint(win, 0, sFirst.box[0] + 1, (sFirst.box[1] + sFirst.box[3]) / 2), await screenPoint(win, 0, sLast.box[2] - 1, (sLast.box[1] + sLast.box[3]) / 2), 20)
await sleep(500)
await win.locator('.sel-popup .sel-btn[title^="복사"]').click()
await sleep(500)
const clip = (await app.evaluate(({ clipboard }) => clipboard.readText())).split(String.fromCharCode(13)).join('') // 윈도우 클립보드는 줄바꿈을 CRLF로 둔다
report('복사 버튼 = 원문 (화면 줄바꿈 없음)', clip === `${SP1}\n${SP2}`, JSON.stringify(clip))
await win.locator('.sel-popup .sel-swatch').first().click()
report('밑줄 저장', await waitFor(win, () => window.__icepdf.state().epubNotes.length === 2))
s = await state(win)
const newNote = s.epubNotes.find((n) => n.id !== 'n-old-1')
report('새 밑줄 글 = 원문 그대로 저장', newNote?.text === `${SP1}\n${SP2}`, JSON.stringify(newNote?.text))

// ════════ ④ 인쇄 ════════
await openDoc(win, colorPdf, 'pdf')
await app.evaluate(({ webContents }) => {
  const proto = Object.getPrototypeOf(webContents.getAllWebContents()[0])
  globalThis.__prints = []
  globalThis.__pdf = null
  proto.print = function (opts, cb) {
    globalThis.__prints.push(JSON.parse(JSON.stringify(opts)))
    if (!opts.silent) return cb(false, 'cancelled') // 고급 설정(OS 창) — 사용자가 취소한 셈
    const ps = typeof opts.pageSize === 'object' ? { width: opts.pageSize.width / 25400, height: opts.pageSize.height / 25400 } : 'A4'
    this.printToPDF({ pageSize: ps, landscape: !!opts.landscape, margins: { top: 0, bottom: 0, left: 0, right: 0 }, printBackground: true })
      .then((buf) => {
        globalThis.__pdf = buf.toString('base64')
        cb(true, '')
      })
      .catch((e) => cb(false, String(e)))
  }
})
const real = await win.evaluate(() => window.icepdf.listPrinters())
await win.locator('button[title^="인쇄"]').click()
await win.waitForSelector('.print-modal')
await waitFor(win, () => document.querySelectorAll('.print-sheet').length === 3)
await waitFor(win, () => document.querySelectorAll('.print-printer option').length > 0 && !!document.querySelector('.print-printer').value)
const optCount = await win.locator('.print-printer option').count()
const chosen = await win.locator('.print-printer').inputValue()
report('프린터 목록 = 설치된 프린터', real.printers.length === 0 || optCount === real.printers.length, `${optCount}개`)
report('처음엔 운영체제 기본 프린터', !real.defaultName || chosen === real.defaultName, `${chosen} / 기본 ${real.defaultName}`)

await win.locator('.print-copies').fill('2')
await win.locator('.print-color').selectOption('gray')
await win.locator('.print-duplex').selectOption('longEdge')
await win.locator('.print-paper').selectOption('A5')
await sleep(300)
const pv = await win.evaluate(() => {
  const sh = document.querySelector('.print-sheet')
  return {
    gray: !!document.querySelector('.print-preview.gray'),
    filter: getComputedStyle(document.querySelector('.print-cell img')).filter,
    aspect: sh.getBoundingClientRect().width / sh.getBoundingClientRect().height,
    labels: [...document.querySelectorAll('.print-face-label')].map((e) => e.textContent),
    meta: document.querySelector('.print-meta').textContent
  }
})
report('미리보기 흑백', pv.gray && pv.filter.includes('grayscale'), pv.filter)
report('미리보기 용지 비율 = A5', Math.abs(pv.aspect - 148 / 210) < 0.01, pv.aspect.toFixed(3))
report('양면 미리보기 앞면·뒷면', pv.labels.join('|') === '1장 앞면|1장 뒷면|2장 앞면', pv.labels.join('|'))
report('종이 장 수 = 양면 3면 × 2부 = 4장', pv.meta.includes('종이 4장') && pv.meta.includes('2부'), pv.meta)

if (chosen) {
  await win.locator('.print-go').click()
  await waitFor(win, () => !document.querySelector('.print-modal'), null, 30000)
  const sent = await app.evaluate(() => globalThis.__prints)
  const o = sent[0] ?? {}
  report('[인쇄] = 창 없이 고른 프린터로 바로', sent.length === 1 && o.silent === true && o.deviceName === chosen, JSON.stringify(o).slice(0, 200))
  report('매수·흑백·양면·용지가 그대로', o.copies === 2 && o.color === false && o.duplexMode === 'longEdge' && o.pageSize?.width === 148000 && o.pageSize?.height === 210000 && o.landscape === false)
  report('여백 없음 (미리보기와 같게)', o.margins?.marginType === 'none')
  report('인쇄 후 창 닫힘 + 안내', (await win.locator('.print-modal').count()) === 0 && ((await state(win)).toast ?? '').includes('2부'), (await state(win)).toast)
  const b64 = await app.evaluate(() => globalThis.__pdf)
  const out = mupdf.Document.openDocument(Buffer.from(b64, 'base64'), 'application/pdf')
  const b = out.loadPage(0).getBounds()
  report('결과 3쪽', out.countPages() === 3, `${out.countPages()}쪽`)
  report('결과 용지 = A5', Math.abs(b[2] - b[0] - 419.5) < 2 && Math.abs(b[3] - b[1] - 595.3) < 2, b.map((v) => v.toFixed(1)).join(','))
  const pix = out.loadPage(0).toPixmap(mupdf.Matrix.scale(0.5, 0.5), mupdf.ColorSpace.DeviceRGB, false)
  const px = pix.getPixels()
  const w = pix.getWidth()
  const i = (Math.round(pix.getHeight() * 0.5) * w + Math.round(w * 0.5)) * 3
  report('결과가 흑백 (빨강 → 회색)', Math.abs(px[i] - px[i + 1]) < 8 && Math.abs(px[i + 1] - px[i + 2]) < 8 && px[i] < 200, `${px[i]},${px[i + 1]},${px[i + 2]}`)

  // 다시 열면 매수만 1로, 나머지 설정은 기억
  await win.locator('button[title^="인쇄"]').click()
  await win.waitForSelector('.print-modal')
  await waitFor(win, () => document.querySelectorAll('.print-sheet').length === 3)
  report(
    '다시 열면 프린터·흑백·양면·용지 기억, 매수는 1',
    (await win.locator('.print-copies').inputValue()) === '1' &&
      (await win.locator('.print-color').inputValue()) === 'gray' &&
      (await win.locator('.print-duplex').inputValue()) === 'longEdge' &&
      (await win.locator('.print-paper').inputValue()) === 'A5' &&
      (await win.locator('.print-printer').inputValue()) === chosen
  )
  await win.locator('.print-advanced').click()
  await waitFor(win, () => true, null, 500)
  await sleep(1500)
  const adv = await app.evaluate(() => globalThis.__prints)
  report('[고급 설정] = OS 인쇄 창 (silent 아님)', adv.length === 2 && adv[1].silent === false)
  report('OS 창에서 취소해도 미리보기 창 유지', (await win.locator('.print-modal').count()) === 1)
  await win.locator('.print-cancel').click()
} else {
  report('프린터가 없는 PC — [인쇄] 버튼 꺼짐', await win.locator('.print-go').isDisabled())
}

await app.close()
console.log(fail ? `\n${fail}개 실패` : '\n모두 통과')
process.exit(fail ? 1 : 0)
