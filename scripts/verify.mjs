/**
 * End-to-end smoke test for the built site.
 *
 * It starts the zero-dependency production server on port 4179, opens it in
 * headless Chrome / Edge via playwright-core, exercises the main flows and
 * checks desktop + mobile layouts.
 *
 * Requirements: Node.js 20.19+, `pnpm install`, Chrome or Edge installed.
 * Usage: pnpm test:e2e
 *        BASE_URL=http://127.0.0.1:4173 pnpm test:e2e   (use an existing server)
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wanderers-verify-'))
const port = Number(process.env.VERIFY_PORT || 4179)
const externalBase = process.env.BASE_URL
const base = externalBase || `http://127.0.0.1:${port}`
const executablePath =
  process.env.CHROME_PATH ||
  [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ].find((candidate) => fs.existsSync(candidate))

if (!executablePath) {
  console.error('未找到 Chrome 或 Edge，请设置 CHROME_PATH 后重试。')
  process.exit(1)
}

function waitForServer(url, attempts = 40) {
  return new Promise((resolve, reject) => {
    let remaining = attempts
    const check = () => {
      const request = http.get(url, (response) => {
        response.resume()
        if (response.statusCode === 200) resolve()
        else retry()
      })
      request.on('error', retry)
    }
    const retry = () => {
      remaining -= 1
      if (remaining <= 0) reject(new Error(`服务未就绪: ${url}`))
      else setTimeout(check, 180)
    }
    check()
  })
}

let server
let browser
const errors = []

async function useFreshContext(viewport) {
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: 1,
    acceptDownloads: true,
  })
  const page = await context.newPage()
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`)
  })
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`))
  return { context, page }
}

async function settle(page, ms = 460) {
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(ms)
}

async function signIn(page, username) {
  const loginPage = page.locator('.login-page')
  await loginPage.waitFor()
  await page.getByLabel('用户名').fill(username)
  await page.locator('.login-submit').click()
  await loginPage.waitFor({ state: 'detached' })
  await settle(page, 220)
}

try {
  if (!externalBase) {
    server = spawn(process.execPath, [path.join(root, 'start.mjs')], {
      cwd: root,
      env: { ...process.env, PORT: String(port) },
      stdio: 'ignore',
    })
    await waitForServer(base)
  }

  browser = await chromium.launch({
    headless: true,
    executablePath,
    args: ['--no-sandbox'],
  })

  /* ----------------------------- Desktop pass ---------------------------- */
  const { context, page } = await useFreshContext({ width: 1440, height: 1000 })
  const nav = (name) => page.locator('.sidebar .nav-item').filter({ hasText: name })

  await page.goto(base, { waitUntil: 'networkidle' })
  await settle(page)
  // The gate is username-only: an empty submit is rejected, a roster name is a player.
  assert.equal(await page.locator('.login-page').isVisible(), true)
  assert.equal(await page.title(), 'RANGERS FC · 球队管理台')
  assert.match(await page.locator('.login-brand').innerText(), /RANGERS/)
  assert.equal(
    await page.locator('.login-brand img').evaluate((img) => img.complete && img.naturalWidth > 0),
    true,
  )
  await page.locator('.login-submit').click()
  await page.locator('.field__error').waitFor()
  assert.match(await page.locator('.field__error').innerText(), /请输入你的名字/)
  await signIn(page, '马帅')
  assert.match(await page.locator('.sidebar__brand').innerText(), /RANGERS/)
  assert.equal(
    await page.locator('.sidebar__brand img').evaluate((img) => img.complete && img.naturalWidth > 0),
    true,
  )
  assert.match(await page.locator('.sidebar__user').innerText(), /马帅[\s\S]*球员/)
  assert.match(await page.locator('.my-season').innerText(), /马帅[\s\S]*球员/)
  assert.match(await page.locator('h1').innerText(), /马帅/)
  assert.equal(await page.locator('.hero-card .win-ring__label strong').innerText(), '66%')
  assert.equal(await page.locator('.kpi-card').count(), 4)
  assert.equal(await page.locator('.topbar__menu').isVisible(), false)
  assert.equal(await page.locator('.leader-row').first().innerText().then((text) => text.includes('杨守龙')), true)

  // Clicking the avatar opens a personal data overview with logout and profile shortcuts.
  await page.locator('.topbar__avatar').click()
  let accountPanel = page.getByRole('dialog', { name: '个人数据概览' })
  await accountPanel.waitFor()
  await settle(page, 250)
  assert.match(await accountPanel.innerText(), /马帅[\s\S]*球员/)
  assert.match(await accountPanel.innerText(), /进球[\s\S]*助攻[\s\S]*参与进球[\s\S]*出勤/)
  assert.equal(await accountPanel.getByRole('button', { name: '退出登录' }).count(), 1)
  await accountPanel.getByRole('button', { name: '查看完整球员档案' }).click()
  await accountPanel.waitFor({ state: 'detached' })
  await page.locator('.player-drawer').waitFor()
  await settle(page)
  assert.match(await page.locator('.player-drawer__name h2').innerText(), /马帅/)
  await page.locator('.drawer__close').click()
  await page.locator('.drawer').waitFor({ state: 'detached' })

  // Player drawer + edit + reflect in squad filters
  await page.locator('.leader-row').first().click()
  const drawer = page.locator('.drawer')
  await drawer.waitFor()
  await settle(page)
  assert.match(await page.locator('.player-stat-grid').innerText(), /137/)
  await page.locator('.player-drawer__edit').click()
  const editDialog = page.getByRole('dialog', { name: '编辑球员资料' })
  await editDialog.waitFor()
  await page.waitForTimeout(140)
  await editDialog.locator('input').nth(1).fill('10')
  await editDialog.locator('select').selectOption('前锋')
  await editDialog.locator('.status-choice__item--leave').click()
  await editDialog.getByRole('button', { name: '保存修改' }).click()
  await editDialog.waitFor({ state: 'detached' })
  const drawerTags = await page.locator('.player-drawer__tags').innerText()
  assert.match(drawerTags, /#10/)
  assert.match(drawerTags, /前锋/)
  assert.match(drawerTags, /请假/)
  await page.locator('.drawer__close').click()
  await drawer.waitFor({ state: 'detached' })

  await nav('球队阵容').click()
  await page.locator('h1').filter({ hasText: '球队阵容' }).waitFor()
  await page.getByLabel('搜索队员').fill('杨守龙')
  assert.equal(await page.locator('.player-card').count(), 1)
  assert.equal(await page.locator('.jersey-number').innerText(), '10')
  await page.locator('.search-field > button').click()
  await page.locator('.squad-toolbar .segmented__item').filter({ hasText: '伤停 / 请假' }).click()
  assert.equal(await page.locator('.player-card').count(), 1)
  await page.locator('.squad-toolbar .segmented__item').filter({ hasText: '全部' }).click()
  assert.equal(await page.locator('.player-card').count(), 39)
  assert.equal(await page.locator('.player-card.is-me').count(), 1)
  assert.match(await page.locator('.player-card.is-me').innerText(), /马帅/)

  // Add, persist and remove a custom player
  await page.getByRole('button', { name: '添加队员' }).click()
  let dialog = page.getByRole('dialog', { name: '添加新队员' })
  await dialog.waitFor()
  await page.waitForTimeout(140)
  await dialog.locator('input').nth(0).fill('测试新援')
  await dialog.locator('input').nth(1).fill('77')
  await dialog.locator('select').selectOption('中场')
  await dialog.locator('textarea').fill('烟测球员')
  await dialog.getByRole('button', { name: '加入阵容' }).click()
  await page.locator('.player-drawer').waitFor()
  await settle(page, 800)
  assert.match(await page.locator('.player-drawer__name h2').innerText(), /测试新援/)
  assert.match(await page.locator('.player-drawer__tags').innerText(), /#77/)
  await page.locator('.drawer__close').click()
  await page.locator('.drawer').waitFor({ state: 'detached' })
  await page.reload({ waitUntil: 'networkidle' })
  await settle(page)
  await page.getByLabel('搜索队员').fill('测试新援')
  assert.equal(await page.locator('.player-card').count(), 1)
  await page.locator('.player-card').click()
  await page.locator('.player-drawer').waitFor()
  await page.locator('.player-drawer__edit').click()
  dialog = page.getByRole('dialog', { name: '编辑球员资料' })
  await dialog.getByRole('button', { name: '移除队员' }).click()
  await dialog.getByRole('button', { name: '确认移除' }).click()
  await page.locator('.drawer').waitFor({ state: 'detached' })
  assert.equal(await page.locator('.player-card').count(), 0)
  await page.locator('.search-field > button').click()

  // Matches: filters, search and detail drawer
  await nav('比赛记录').click()
  await page.locator('h1').filter({ hasText: '比赛记录' }).waitFor()
  assert.equal(await page.locator('.match-row:not(.match-row--head)').count(), 12)
  await page.locator('.match-row:not(.match-row--head)').first().click()
  await page.locator('.match-drawer').waitFor()
  await settle(page)
  assert.match(await page.locator('.match-score').innerText(), /11\s*:\s*5/)
  assert.equal(await page.locator('.match-drawer__team--home small').innerText(), 'RANGERS')
  assert.equal(
    await page.locator('.match-drawer__team--home img').evaluate((img) => img.complete && img.naturalWidth > 0),
    true,
  )
  await page.locator('.drawer__close').click()
  await page.locator('.drawer').waitFor({ state: 'detached' })
  await page.locator('.match-toolbar .segmented__item').filter({ hasText: '负' }).click()
  assert.match(await page.locator('.pagination').innerText(), /共 16 场/)
  await page.getByLabel('搜索比赛').fill('凯尔特人')
  assert.equal(await page.locator('.match-row:not(.match-row--head)').count(), 1)
  await page.locator('.search-field > button').click()
  await page.locator('.match-toolbar .segmented__item').filter({ hasText: '全部' }).click()

  // Global search shortcut
  await page.keyboard.press('Control+K')
  const searchDialog = page.getByRole('dialog', { name: '全局搜索' })
  await searchDialog.waitFor()
  await searchDialog.locator('input').fill('范晓萌')
  await page.waitForTimeout(180)
  assert.match(await searchDialog.locator('.search-result').first().innerText(), /范晓萌/)
  await searchDialog.locator('input').press('Enter')
  await page.locator('.player-drawer').waitFor()
  await settle(page)
  assert.match(await page.locator('.player-drawer__name h2').innerText(), /范晓萌/)
  await page.locator('.drawer__close').click()

  // Stats metric switch + CSV export
  await nav('数据排行').click()
  await page.locator('h1').filter({ hasText: '数据排行' }).waitFor()
  await page.locator('.metric-tab').filter({ hasText: '助攻' }).click()
  assert.match(await page.locator('.podium-card--first').innerText(), /范晓萌/)
  assert.match(await page.locator('.podium-card--first .podium-card__value').innerText(), /100\.9/)
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: '导出榜单' }).click(),
  ])
  assert.match(download.suggestedFilename(), /助攻排行\.csv/)

  // Attendance chart tooltip and search
  await nav('出勤管理').click()
  await page.locator('h1').filter({ hasText: '出勤管理' }).waitFor()
  assert.equal(await page.locator('.attendance-row:not(.attendance-row--head)').count(), 39)
  await page.locator('.line-hit').nth(3).click()
  assert.match((await page.locator('.line-tip').textContent()) || '', /4月/)
  await page.getByLabel('在出勤明细中搜索球员').fill('胡杨')
  assert.equal(await page.locator('.attendance-row:not(.attendance-row--head)').count(), 1)
  await page.locator('.attendance-search button').click()

  // Fixture create → edit → delete
  await nav('赛季总览').click()
  await page.locator('h1').filter({ hasText: '马帅' }).waitFor()
  await page.locator('.page-heading__actions').getByRole('button', { name: '添加赛程' }).click()
  let fixtureDialog = page.getByRole('dialog', { name: '添加赛程' })
  await fixtureDialog.waitFor()
  await page.waitForTimeout(140)
  await fixtureDialog.locator('input').nth(0).fill('烟测联队')
  const fixtureDate = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10)
  await fixtureDialog.locator('input[type="date"]').fill(fixtureDate)
  await fixtureDialog.locator('input[type="time"]').fill('19:30')
  await fixtureDialog.locator('textarea').fill('烟测赛程备注')
  await fixtureDialog.getByRole('button', { name: '保存赛程' }).click()
  await fixtureDialog.waitFor({ state: 'detached' })
  assert.match(await page.locator('.next-fixture').innerText(), /烟测联队/)
  await nav('比赛记录').click()
  await page.locator('.fixture-card').waitFor()
  await page.locator('.fixture-card').click()
  fixtureDialog = page.getByRole('dialog', { name: '编辑赛程' })
  await fixtureDialog.waitFor()
  await page.waitForTimeout(140)
  await fixtureDialog.locator('input').nth(0).fill('烟测联队二队')
  await fixtureDialog.getByRole('button', { name: '保存修改' }).click()
  await fixtureDialog.waitFor({ state: 'detached' })
  assert.match(await page.locator('.fixture-card').innerText(), /烟测联队二队/)
  await page.locator('.fixture-card').click()
  fixtureDialog = page.getByRole('dialog', { name: '编辑赛程' })
  await fixtureDialog.getByRole('button', { name: '删除赛程' }).click()
  await fixtureDialog.getByRole('button', { name: '确认删除' }).click()
  await fixtureDialog.waitFor({ state: 'detached' })
  assert.equal(await page.locator('.fixture-card').count(), 0)

  // Settings: backup + restore initial state
  await page.locator('.sidebar__settings').click()
  const settings = page.getByRole('dialog', { name: '数据与设置' })
  await settings.waitFor()
  const [backup] = await Promise.all([
    page.waitForEvent('download'),
    settings.getByRole('button', { name: '导出本地备份' }).click(),
  ])
  assert.match(backup.suggestedFilename(), /本地数据备份.*\.json/)
  await settings.getByRole('button', { name: '恢复初始数据' }).click()
  await settings.getByRole('button', { name: '确认恢复' }).click()
  await settings.waitFor({ state: 'detached' })
  await page.waitForTimeout(300)
  await nav('球队阵容').click()
  await page.getByLabel('搜索队员').fill('杨守龙')
  assert.equal(await page.locator('.jersey-number').count(), 0)
  assert.match(await page.locator('.player-card').innerText(), /可出战/)

  /* --------------------------- Excel import pass -------------------------- */
  // Prepare data that must survive an import: a profile edit and a custom player.
  await page.locator('.player-card').click()
  await page.locator('.player-drawer').waitFor()
  await settle(page)
  await page.locator('.player-drawer__edit').click()
  dialog = page.getByRole('dialog', { name: '编辑球员资料' })
  await dialog.waitFor()
  await page.waitForTimeout(140)
  await dialog.locator('input').nth(1).fill('10')
  await dialog.locator('select').selectOption('前锋')
  await dialog.getByRole('button', { name: '保存修改' }).click()
  await dialog.waitFor({ state: 'detached' })
  await page.locator('.drawer__close').click()
  await page.locator('.drawer').waitFor({ state: 'detached' })
  await page.locator('.search-field > button').click()
  await page.getByRole('button', { name: '添加队员' }).click()
  dialog = page.getByRole('dialog', { name: '添加新队员' })
  await dialog.waitFor()
  await page.waitForTimeout(140)
  await dialog.locator('input').nth(0).fill('导入保留队员')
  await dialog.locator('input').nth(1).fill('88')
  await dialog.locator('select').selectOption('中场')
  await dialog.getByRole('button', { name: '加入阵容' }).click()
  await page.locator('.player-drawer').waitFor()
  await settle(page, 700)
  await page.locator('.drawer__close').click()
  await page.locator('.drawer').waitFor({ state: 'detached' })
  assert.equal(await page.locator('.player-card').count(), 40)

  await nav('赛季总览').click()
  await page.locator('h1').filter({ hasText: '马帅' }).waitFor()
  await settle(page)
  await page.locator('.dashboard-import-btn').click()
  const importDialog = page.getByRole('dialog', { name: '导入数据表' })
  await importDialog.waitFor()
  await settle(page, 350)
  assert.equal(await importDialog.locator('.import-steps').isVisible(), true)

  // A broken workbook is rejected with a clear, inline explanation.
  const badWorkbook = path.join(tempDir, '不是工作簿.xlsx')
  fs.writeFileSync(badWorkbook, 'this is not an xlsx file')
  await importDialog.locator('input[type=file]').setInputFiles(badWorkbook)
  await importDialog.locator('.import-error').waitFor()
  assert.match(
    await importDialog.locator('.import-issues').innerText(),
    /不是有效的 \.xlsx 文件/,
  )

  // The updated fixture changes the last match 11:5 → 14:5 and 杨守龙 137 → 140 goals.
  const updatedWorkbook = path.join(
    root,
    'tests',
    'fixtures',
    '数据表-更新测试.xlsx',
  )
  const season2027Workbook = path.join(root, 'tests', 'fixtures', '数据表-2027测试.xlsx')
  await importDialog.locator('input[type=file]').setInputFiles(updatedWorkbook)
  await importDialog.locator('.import-preview').waitFor()
  await page.waitForTimeout(250)
  assert.match(await importDialog.locator('.import-summary-grid').innerText(), /65/)
  assert.match(await importDialog.locator('.import-facts').innerText(), /563/)
  assert.match(await importDialog.locator('.import-notices').innerText(), /611/)
  await importDialog.getByRole('button', { name: '确认覆盖并更新' }).click()
  await importDialog.waitFor({ state: 'detached' })
  await page.waitForTimeout(500)
  assert.match(await page.locator('.kpi-card').nth(0).innerText(), /10\.4/)
  assert.match(await page.locator('.leader-row').first().innerText(), /140/)
  assert.match(await page.locator('.match-mini').first().innerText(), /14\s*:\s*5/)

  // Imported data persists after a full page reload.
  await page.reload({ waitUntil: 'networkidle' })
  await settle(page)
  assert.match(await page.locator('.kpi-card').nth(0).innerText(), /10\.4/)
  assert.match(await page.locator('.match-mini').first().innerText(), /14\s*:\s*5/)

  // Profile edits and manually added players survive, matched by player name.
  await nav('球队阵容').click()
  await page.locator('h1').filter({ hasText: '球队阵容' }).waitFor()
  assert.equal(await page.locator('.player-card').count(), 40)
  await page.getByLabel('搜索队员').fill('杨守龙')
  const yangCard = page.locator('.player-card').first()
  assert.match(await yangCard.innerText(), /140/)
  assert.equal(await yangCard.locator('.jersey-number').innerText(), '10')
  await page.locator('.search-field > button').click()
  await page.getByLabel('搜索队员').fill('导入保留队员')
  assert.equal(await page.locator('.player-card').count(), 1)
  assert.match(await page.locator('.player-card').innerText(), /新加入/)
  await page.locator('.search-field > button').click()

  // Settings shows the new source and a pre-import backup; undo restores old stats.
  await page.locator('.sidebar__settings').click()
  let settingsDialog = page.getByRole('dialog', { name: '数据与设置' })
  await settingsDialog.waitFor()
  await settle(page, 350)
  assert.match(await settingsDialog.locator('.settings-import-card').innerText(), /数据表-更新测试\.xlsx/)
  assert.match(await settingsDialog.locator('.settings-backup').innerText(), /撤销上次导入/)
  await settingsDialog.getByRole('button', { name: '撤销上次导入' }).click()
  await settingsDialog.getByRole('button', { name: '确认撤销' }).click()
  await settingsDialog.waitFor({ state: 'detached' })
  await page.waitForTimeout(450)
  await nav('赛季总览').click()
  await settle(page)
  assert.match(await page.locator('.kpi-card').nth(0).innerText(), /10\.3/)
  assert.match(await page.locator('.match-mini').first().innerText(), /11\s*:\s*5/)
  await nav('球队阵容').click()
  await page.getByLabel('搜索队员').fill('杨守龙')
  assert.equal(await page.locator('.jersey-number').innerText(), '10')
  assert.match(await page.locator('.player-card').innerText(), /137/)
  await page.locator('.search-field > button').click()
  assert.equal(await page.locator('.player-card').count(), 40)

  /* ------------------------- Multi-season pass --------------------------- */
  await nav('赛季总览').click()
  await page.locator('h1').filter({ hasText: '马帅' }).waitFor()
  await settle(page)
  await page.locator('.page-heading__actions').getByRole('button', { name: '添加赛程' }).click()
  fixtureDialog = page.getByRole('dialog', { name: '添加赛程' })
  await fixtureDialog.waitFor()
  await page.waitForTimeout(140)
  await fixtureDialog.locator('input').nth(0).fill('跨年测试赛程')
  await fixtureDialog.getByRole('button', { name: '保存赛程' }).click()
  await fixtureDialog.waitFor({ state: 'detached' })
  assert.match(await page.locator('.next-fixture').innerText(), /跨年测试赛程/)

  // Opening Season Manager and jumping straight into importing the next year's Excel.
  await page.locator('.season-card').click()
  let seasonDialog = page.getByRole('dialog', { name: '赛季管理' })
  await seasonDialog.waitFor()
  await settle(page, 400)
  assert.match(await seasonDialog.locator('.season-list').innerText(), /2026/)
  await seasonDialog.locator('.season-current').getByRole('button', { name: '导入 Excel' }).click()
  const season2027Import = page.getByRole('dialog', { name: '导入数据表' })
  await season2027Import.waitFor()
  await page.waitForTimeout(300)
  await season2027Import.locator('input[type=file]').setInputFiles(season2027Workbook)
  await season2027Import.locator('.import-preview').waitFor()
  await page.waitForTimeout(300)
  assert.match(
    await season2027Import.locator('.import-season-banner').innerText(),
    /检测到新赛季 2027/,
  )
  assert.match(
    await season2027Import.locator('.import-footer .btn--primary').innerText(),
    /创建 2027 赛季并导入/,
  )
  await season2027Import.locator('.import-footer .btn--primary').click()
  await season2027Import.waitFor({ state: 'detached' })
  await page.waitForTimeout(550)
  assert.match(await page.locator('.season-card').innerText(), /2027 赛季/)
  assert.match(await page.locator('.hero-card__badge').innerText(), /2027 SEASON/)
  assert.match(await page.locator('.kpi-card').nth(0).innerText(), /10\.3/)
  assert.equal(await page.locator('.next-fixture').count(), 0, '新赛季不应带入旧赛季待开赛赛程')

  // A new-year import carries the roster profile and custom player but archives 2026.
  await nav('球队阵容').click()
  await page.locator('h1').filter({ hasText: '球队阵容' }).waitFor()
  assert.equal(await page.locator('.player-card').count(), 40)
  await page.getByLabel('搜索队员').fill('杨守龙')
  assert.equal(await page.locator('.jersey-number').innerText(), '10')
  assert.match(await page.locator('.player-card').innerText(), /137/)
  assert.match(await page.locator('.player-card').innerText(), /前锋/)
  await page.locator('.search-field > button').click()
  await page.getByLabel('搜索队员').fill('导入保留队员')
  assert.equal(await page.locator('.player-card').count(), 1)
  await page.locator('.search-field > button').click()

  // 2026 is still present and unchanged, including its profile edits and fixture.
  await page.locator('.season-card').click()
  seasonDialog = page.getByRole('dialog', { name: '赛季管理' })
  await seasonDialog.waitFor()
  await settle(page, 300)
  assert.equal(await seasonDialog.locator('.season-row').count(), 2)
  assert.match(await seasonDialog.locator('.season-list').innerText(), /2026/)
  await seasonDialog
    .locator('.season-row')
    .filter({ has: page.locator('.season-row__year', { hasText: '2026' }) })
    .getByRole('button', { name: /切换/ })
    .click()
  await seasonDialog.waitFor({ state: 'detached' })
  await page.waitForTimeout(500)
  await page.locator('h1').filter({ hasText: '球队阵容' }).waitFor()
  await page.getByLabel('搜索队员').fill('杨守龙')
  assert.equal(await page.locator('.jersey-number').innerText(), '10')
  assert.match(await page.locator('.player-card').innerText(), /137/)
  await page.locator('.search-field > button').click()
  assert.equal(await page.locator('.player-card').count(), 40)
  await nav('赛季总览').click()
  await settle(page)
  assert.match(await page.locator('.next-fixture').innerText(), /跨年测试赛程/)
  assert.match(await page.locator('.season-card').innerText(), /2026 赛季/)

  // Edit a profile in 2027 and prove it does not leak into 2026.
  await page.locator('.season-card').click()
  seasonDialog = page.getByRole('dialog', { name: '赛季管理' })
  await seasonDialog.waitFor()
  await settle(page, 300)
  await seasonDialog
    .locator('.season-row')
    .filter({ hasText: '2027' })
    .getByRole('button', { name: /切换/ })
    .click()
  await seasonDialog.waitFor({ state: 'detached' })
  await page.waitForTimeout(500)
  await nav('球队阵容').click()
  await page.getByLabel('搜索队员').fill('杨守龙')
  await page.locator('.player-card').first().click()
  await page.locator('.player-drawer').waitFor()
  await settle(page)
  await page.locator('.player-drawer__edit').click()
  dialog = page.getByRole('dialog', { name: '编辑球员资料' })
  await dialog.waitFor()
  await page.waitForTimeout(140)
  await dialog.locator('input').nth(1).fill('27')
  await dialog.getByRole('button', { name: '保存修改' }).click()
  await dialog.waitFor({ state: 'detached' })
  await page.locator('.drawer__close').click()
  await page.locator('.drawer').waitFor({ state: 'detached' })
  assert.equal(await page.locator('.jersey-number').innerText(), '27')
  await page.locator('.season-card').click()
  seasonDialog = page.getByRole('dialog', { name: '赛季管理' })
  await seasonDialog.waitFor()
  await settle(page, 300)
  await seasonDialog
    .locator('.season-row')
    .filter({ hasText: '2026' })
    .getByRole('button', { name: /切换/ })
    .click()
  await seasonDialog.waitFor({ state: 'detached' })
  await page.waitForTimeout(500)
  await page.getByLabel('搜索队员').fill('杨守龙')
  assert.equal(await page.locator('.jersey-number').innerText(), '10')
  await page.locator('.search-field > button').click()

  // Create a blank 2028 season from the current roster and verify graceful empty states.
  await page.locator('.season-card').click()
  seasonDialog = page.getByRole('dialog', { name: '赛季管理' })
  await seasonDialog.waitFor()
  await settle(page, 300)
  assert.equal(await seasonDialog.locator('.season-year-field input').inputValue(), '2028')
  await seasonDialog.locator('.season-create__submit').click()
  await seasonDialog.waitFor({ state: 'detached' })
  await page.waitForTimeout(500)
  await page.locator('h1').filter({ hasText: '球队阵容' }).waitFor()
  assert.match(await page.locator('.season-card').innerText(), /2028 赛季/)
  assert.equal(await page.locator('.player-card').count(), 40)
  await nav('赛季总览').click()
  await settle(page)
  assert.doesNotMatch(await page.locator('.kpi-grid').innerText(), /NaN/)
  assert.match(await page.locator('.recent-card').innerText(), /还没有比赛记录/)
  await nav('数据排行').click()
  await settle(page)
  assert.match(await page.locator('.ranking-card').innerText(), /本赛季还没有进球统计/)
  assert.doesNotMatch(await page.locator('main').innerText(), /NaN/)
  await nav('出勤管理').click()
  await settle(page)
  assert.match(await page.locator('.attendance-table-card').innerText(), /还没有出勤记录/)
  assert.doesNotMatch(await page.locator('main').innerText(), /NaN/)
  await nav('比赛记录').click()
  await settle(page)
  assert.match(await page.locator('.match-table-card').innerText(), /2028 赛季还没有比赛记录/)
  assert.equal(await page.locator('.match-table-card').getByRole('button', { name: '导入数据表' }).count(), 1)

  // All three seasons are listed; reload keeps every season.
  await page.locator('.season-card').click()
  seasonDialog = page.getByRole('dialog', { name: '赛季管理' })
  await seasonDialog.waitFor()
  await settle(page, 300)
  assert.equal(await seasonDialog.locator('.season-row').count(), 3)
  assert.match(await seasonDialog.locator('.season-list').innerText(), /2026/)
  assert.match(await seasonDialog.locator('.season-list').innerText(), /2027/)
  assert.match(await seasonDialog.locator('.season-list').innerText(), /2028/)
  await seasonDialog.locator('.modal__head .icon-btn').click()
  await seasonDialog.waitFor({ state: 'detached' })
  await page.reload({ waitUntil: 'networkidle' })
  await settle(page)
  assert.match(await page.locator('.season-card').innerText(), /2028 赛季/)
  const persisted = await page.evaluate(() =>
    JSON.parse(window.localStorage.getItem('wanderers-fc-state-v1') || '{}'),
  )
  assert.equal(persisted.version, 2)
  assert.equal(persisted.seasons.length, 3)
  assert.match(await page.locator('.sidebar__user').innerText(), /马帅[\s\S]*球员/)

  // Creating a roster-less season must not lock the player out of importing data into it.
  await page.locator('.season-card').click()
  seasonDialog = page.getByRole('dialog', { name: '赛季管理' })
  await seasonDialog.waitFor()
  await settle(page, 300)
  await seasonDialog.locator('.season-year-field input').fill('2029')
  await seasonDialog.locator('.season-carry').click()
  await seasonDialog.locator('.season-create__submit').click()
  await seasonDialog.waitFor({ state: 'detached' })
  await settle(page, 520)
  assert.match(await page.locator('.season-card').innerText(), /2029 赛季/)
  assert.match(await page.locator('.sidebar__user').innerText(), /马帅[\s\S]*球员/)
  await nav('赛季总览').click()
  await settle(page, 520)
  assert.match(await page.locator('.my-season').innerText(), /球员[\s\S]*不在 2029/)
  assert.equal(await page.locator('.dashboard-import-btn').count(), 1)
  await page.locator('.season-card').click()
  seasonDialog = page.getByRole('dialog', { name: '赛季管理' })
  await seasonDialog.waitFor()
  await settle(page, 300)
  await seasonDialog
    .locator('.season-row')
    .filter({ has: page.locator('.season-row__year', { hasText: '2027' }) })
    .getByRole('button', { name: /切换/ })
    .click()
  await seasonDialog.waitFor({ state: 'detached' })
  await settle(page, 520)
  assert.match(await page.locator('.season-card').innerText(), /2027 赛季/)

  // A username that is not in the current roster becomes a read-only guest.
  await page.locator('.topbar__avatar').click()
  accountPanel = page.getByRole('dialog', { name: '个人数据概览' })
  await accountPanel.waitFor()
  await settle(page, 250)
  assert.match(await accountPanel.innerText(), /马帅[\s\S]*球员[\s\S]*退出登录/)
  await accountPanel.getByRole('button', { name: '退出登录' }).click()
  await page.locator('.login-page').waitFor()
  assert.equal(await page.evaluate(() => localStorage.getItem('wanderers-fc-session-v1')), null)
  await signIn(page, '访客小明')
  assert.match(await page.locator('.sidebar__user').innerText(), /访客小明[\s\S]*游客/)
  await nav('赛季总览').click()
  await settle(page, 520)
  assert.match(await page.locator('h1').innerText(), /访客小明/)
  assert.match(await page.locator('.my-season--guest').innerText(), /游客[\s\S]*只读/)
  await page.locator('.topbar__avatar').click()
  accountPanel = page.getByRole('dialog', { name: '个人数据概览' })
  await accountPanel.waitFor()
  await settle(page, 250)
  assert.match(await accountPanel.innerText(), /访客小明[\s\S]*游客[\s\S]*没有匹配到球队名单/)
  assert.equal(await accountPanel.getByRole('button', { name: '退出登录' }).count(), 1)
  await page.keyboard.press('Escape')
  await accountPanel.waitFor({ state: 'detached' })
  assert.equal(await page.locator('.dashboard-import-btn').count(), 0)
  assert.equal(await page.getByRole('button', { name: '添加赛程' }).count(), 0)
  await nav('球队阵容').click()
  await settle(page)
  assert.equal(await page.getByRole('button', { name: '添加队员' }).count(), 0)
  assert.equal(await page.locator('.player-card.is-me').count(), 0)
  await page.locator('.player-card').first().click()
  await page.locator('.player-drawer').waitFor()
  await settle(page)
  assert.equal(await page.locator('.player-drawer__edit').count(), 0)
  await page.locator('.drawer__close').click()
  await page.locator('.drawer').waitFor({ state: 'detached' })
  await page.locator('.sidebar__settings').click()
  let guestSettings = page.getByRole('dialog', { name: '数据与设置' })
  await guestSettings.waitFor()
  await settle(page, 300)
  assert.equal(await guestSettings.locator('.settings-readonly').isVisible(), true)
  assert.equal(await guestSettings.getByRole('button', { name: '导入数据表' }).count(), 0)
  assert.equal(await guestSettings.getByRole('button', { name: '恢复初始数据' }).count(), 0)
  await guestSettings.locator('.modal__head .icon-btn').click()
  await guestSettings.waitFor({ state: 'detached' })
  await page.locator('.season-card').click()
  seasonDialog = page.getByRole('dialog', { name: '赛季管理' })
  await seasonDialog.waitFor()
  await settle(page, 300)
  assert.equal(await seasonDialog.locator('.season-create').count(), 0)
  assert.equal(await seasonDialog.locator('.season-current .btn').count(), 0)
  assert.equal(await seasonDialog.locator('.season-guest-note').isVisible(), true)
  await seasonDialog
    .locator('.season-row')
    .filter({ has: page.locator('.season-row__year', { hasText: '2026' }) })
    .getByRole('button', { name: /切换/ })
    .click()
  await seasonDialog.waitFor({ state: 'detached' })
  await settle(page)
  assert.match(await page.locator('.season-card').innerText(), /2026 赛季/)
  await page.reload({ waitUntil: 'networkidle' })
  await settle(page)
  assert.equal(await page.locator('.login-page').count(), 0)
  assert.match(await page.locator('.sidebar__user').innerText(), /访客小明[\s\S]*游客/)

  await context.close()

  /* ------------------------------ Mobile pass ---------------------------- */
  const mobilePass = await useFreshContext({ width: 390, height: 844 })
  const mobile = mobilePass.page
  await mobile.goto(base, { waitUntil: 'networkidle' })
  await settle(mobile)
  assert.equal(await mobile.locator('.login-page').isVisible(), true)
  const loginWidths = await mobile.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }))
  assert.equal(loginWidths.scroll, loginWidths.client, '手机端登录页不应出现横向溢出')
  await signIn(mobile, '马帅')
  await mobile.locator('.topbar__avatar').click()
  const mobileAccount = mobile.getByRole('dialog', { name: '个人数据概览' })
  await mobileAccount.waitFor()
  await mobile.waitForTimeout(300)
  const mobileAccountBox = await mobileAccount.boundingBox()
  assert.ok(mobileAccountBox && mobileAccountBox.width <= 366, '手机端个人数据面板应完整适配屏幕')
  const mobileAccountSizes = await mobileAccount.evaluate((element) => ({
    scrollWidth: element.scrollWidth,
    clientWidth: element.clientWidth,
  }))
  assert.equal(mobileAccountSizes.scrollWidth, mobileAccountSizes.clientWidth)
  assert.equal(await mobileAccount.getByRole('button', { name: '退出登录' }).count(), 1)
  await mobile.keyboard.press('Escape')
  await mobileAccount.waitFor({ state: 'detached' })
  assert.equal(await mobile.locator('.topbar__menu').isVisible(), true)
  await mobile.locator('.topbar__menu').click()
  await mobile.locator('.sidebar.is-open').waitFor()
  await mobile.waitForTimeout(380)
  await mobile.locator('.sidebar .nav-item').filter({ hasText: '出勤管理' }).click()
  await mobile.locator('h1').filter({ hasText: '出勤管理' }).waitFor()
  await mobile.waitForTimeout(460)
  const chart = await mobile.locator('.line-chart svg').boundingBox()
  assert.ok(chart && chart.width <= 350, '手机端出勤图表应完整适配屏幕宽度')
  for (const route of ['dashboard', 'squad', 'matches', 'stats', 'attendance']) {
    await mobile.goto(`${base}/#/${route}`, { waitUntil: 'networkidle' })
    await mobile.waitForTimeout(320)
    const widths = await mobile.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      client: document.documentElement.clientWidth,
    }))
    assert.equal(widths.scroll, widths.client, `手机端 ${route} 页面不应出现横向溢出`)
  }
  await mobile.goto(`${base}/#/stats`, { waitUntil: 'networkidle' })
  await mobile.waitForTimeout(300)
  await mobile.locator('.metric-tab').filter({ hasText: '出勤' }).click()
  await mobile.locator('.ranking-card').scrollIntoViewIfNeeded()
  await mobile.waitForTimeout(250)
  const visibleMetrics = await mobile
    .locator('.ranking-table__body .ranking-row')
    .first()
    .locator('.ranking-row__metric:visible')
    .count()
  assert.equal(visibleMetrics, 1, '手机端完整排行榜应只展示当前所选指标列')

  await mobile.goto(base, { waitUntil: 'networkidle' })
  await settle(mobile)
  await mobile.locator('.dashboard-import-btn').click()
  const mobileImport = mobile.getByRole('dialog', { name: '导入数据表' })
  await mobileImport.waitFor()
  await mobile.waitForTimeout(350)
  const importBox = await mobileImport.boundingBox()
  assert.ok(importBox && importBox.width <= 376, '手机端导入弹窗应适配屏幕宽度')
  await mobileImport.locator('input[type=file]').setInputFiles(updatedWorkbook)
  await mobileImport.locator('.import-preview').waitFor()
  await mobile.waitForTimeout(250)
  const importSizes = await mobileImport.evaluate((element) => ({
    scrollWidth: element.scrollWidth,
    clientWidth: element.clientWidth,
  }))
  assert.equal(importSizes.scrollWidth, importSizes.clientWidth)
  await mobileImport.getByRole('button', { name: '取消' }).click()
  await mobileImport.waitFor({ state: 'detached' })

  await mobile.locator('.topbar__menu').click()
  await mobile.locator('.sidebar.is-open').waitFor()
  await mobile.waitForTimeout(380)
  await mobile.locator('.season-card').click()
  const mobileSeason = mobile.getByRole('dialog', { name: '赛季管理' })
  await mobileSeason.waitFor()
  await mobile.waitForTimeout(400)
  const mobileSeasonBox = await mobileSeason.boundingBox()
  assert.ok(mobileSeasonBox && mobileSeasonBox.width <= 376, '手机端赛季管理弹窗应适配屏幕宽度')
  const seasonSizes = await mobileSeason.evaluate((element) => ({
    scrollWidth: element.scrollWidth,
    clientWidth: element.clientWidth,
  }))
  assert.equal(seasonSizes.scrollWidth, seasonSizes.clientWidth)
  await mobileSeason.locator('.modal__head .icon-btn').click()
  await mobileSeason.waitFor({ state: 'detached' })
  await mobilePass.context.close()

  assert.deepEqual(errors, [], `浏览器控制台出现错误: ${errors.join(' | ')}`)
  console.log('✓ 桌面端：总览、阵容、比赛、数据排行、出勤管理均通过')
  console.log('✓ 交互：球员资料、搜索、筛选、导出、赛程与本地备份均通过')
  console.log('✓ Excel 导入：错误提示、预览校验、覆盖更新、刷新持久化、资料保留与撤销均通过')
  console.log('✓ 多赛季：赛季管理、2027 导入自动归档、跨赛季切换、资料隔离、沿用阵容与空白赛季均通过')
  console.log('✓ 登录与身份：空名校验、球员识别、我的赛季、游客只读、退出切换与刷新持久化均通过')
  console.log('✓ 移动端：登录页、导航、导入/赛季弹窗、图表与表格适配、无横向溢出均通过')
  console.log('E2E VERIFICATION PASSED')
} finally {
  if (browser) await browser.close()
  if (server) server.kill()
  fs.rmSync(tempDir, { recursive: true, force: true })
}
