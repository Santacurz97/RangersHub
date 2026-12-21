import type {
  AttendanceMark,
  Contribution,
  RawMatch,
  RawPlayer,
  ResultKind,
  TeamData,
} from '../types'
import { readXlsx, type XlsxCell } from './xlsx'

export const MAX_IMPORT_BYTES = 20 * 1024 * 1024
export const REQUIRED_SHEETS = ['进球', '助攻', '出勤', '战绩'] as const

export interface ImportNotice {
  tone: 'info' | 'warning'
  title: string
  message: string
}

export interface ImportPreview {
  fileName: string
  fileSize: number
  importedAt: string
  data: TeamData
  notices: ImportNotice[]
}

export class TeamWorkbookError extends Error {
  readonly issues: string[]

  constructor(issues: string[]) {
    super(issues[0] || '数据表无法导入')
    this.name = 'TeamWorkbookError'
    this.issues = issues.length > 0 ? issues : ['数据表无法导入']
  }
}

interface PendingEntry {
  name: string
  value: number
}

interface PendingMatch {
  scorers: PendingEntry[]
  assisters: PendingEntry[]
  attendees: PendingEntry[]
}

interface StatColumn {
  col: number
  date: string
}

type SheetRows = XlsxCell[][]

function cleanText(value: XlsxCell | undefined): string {
  if (value === null || value === undefined) return ''
  return String(value).replace(/\s+/g, ' ').trim()
}

function excerpt(value: XlsxCell | undefined): string {
  const text = cleanText(value)
  if (!text) return '空白'
  return text.length > 28 ? `${text.slice(0, 28)}…` : text
}

function normalizeName(name: string): string {
  return name.normalize('NFKC').trim().toLowerCase()
}

function round4(value: number): number {
  return Math.round((value + Number.EPSILON) * 10000) / 10000
}

function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

function makeIsoDate(year: number, month: number, day: number): string | null {
  if (year < 1900 || year > 2200 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null
  }
  const probe = new Date(Date.UTC(year, month - 1, day))
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return null
  }
  return `${year}-${pad2(month)}-${pad2(day)}`
}

function excelSerialToIso(serial: number, date1904: boolean): string | null {
  if (!Number.isFinite(serial)) return null
  const days = Math.floor(serial)
  if (days < (date1904 ? 0 : 1) || days > 2958465) return null
  const epoch = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30)
  const date = new Date(epoch + days * 86_400_000)
  return makeIsoDate(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate())
}

function parseFullDate(value: XlsxCell | undefined, date1904: boolean): string | null {
  if (value === null || value === undefined || typeof value === 'boolean') return null
  if (typeof value === 'number') return excelSerialToIso(value, date1904)
  const text = cleanText(value)
  if (!text) return null
  if (/^\d+(?:\.\d+)?$/.test(text)) return excelSerialToIso(Number(text), date1904)
  const match = /^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?(?:\s.*)?$/.exec(text)
  if (!match) return null
  return makeIsoDate(Number(match[1]), Number(match[2]), Number(match[3]))
}

function parseStatHeaderDate(value: XlsxCell | undefined, seasonYear: number): string | null {
  const text = cleanText(value)
  const match = /^(\d{1,2})[.月](\d{1,2})日?/.exec(text)
  if (!match) return null
  return makeIsoDate(seasonYear, Number(match[1]), Number(match[2]))
}

function parseAttendanceHeaderDate(
  value: XlsxCell | undefined,
  date1904: boolean,
  seasonYear: number,
): string | null {
  return parseFullDate(value, date1904) ?? parseStatHeaderDate(value, seasonYear)
}

function parseStrictNumber(value: XlsxCell | undefined): number | null {
  if (value === null || value === undefined || typeof value === 'boolean') return null
  if (typeof value === 'number') return Number.isFinite(value) ? round4(value) : null
  const text = value.trim()
  if (!text) return null
  const numeric = Number(text)
  return Number.isFinite(numeric) ? round4(numeric) : null
}

function isEmptyRow(row: XlsxCell[]): boolean {
  return !row.some((cell) => cleanText(cell) !== '')
}

function findHeaderRow(rows: SheetRows, required: string[], maxScan = 15): number {
  return findHeaderRowAny(rows, [required], maxScan)
}

function findHeaderRowAny(rows: SheetRows, alternatives: string[][], maxScan = 15): number {
  const limit = Math.min(rows.length, maxScan)
  for (let rowIndex = 0; rowIndex < limit; rowIndex += 1) {
    const row = rows[rowIndex] ?? []
    const texts: string[] = []
    for (let column = 0; column < row.length; column += 1) {
      texts.push(cleanText(row[column]))
    }
    if (
      alternatives.some((required) =>
        required.every((keyword) => texts.some((text) => text.includes(keyword))),
      )
    ) {
      return rowIndex
    }
  }
  return -1
}

function findNameColumn(header: string[]): number {
  return findColumn(header, (text) => text.includes('姓名') || text.includes('名字'))
}

function findColumn(header: string[], test: (text: string) => boolean, start = 0): number {
  for (let index = start; index < header.length; index += 1) {
    if (test(header[index] || '')) return index
  }
  return -1
}

function classifyResult(raw: string): {
  result: ResultKind
  goalsFor: number | null
  goalsAgainst: number | null
} {
  const score = /(\d+)\s*比\s*(\d+)/.exec(raw)
  if (score) {
    const goalsFor = Number(score[1])
    const goalsAgainst = Number(score[2])
    return {
      result: goalsFor > goalsAgainst ? 'win' : goalsFor < goalsAgainst ? 'loss' : 'draw',
      goalsFor,
      goalsAgainst,
    }
  }
  if (raw.includes('胜')) return { result: 'win', goalsFor: null, goalsAgainst: null }
  if (raw.includes('平')) return { result: 'draw', goalsFor: null, goalsAgainst: null }
  if (raw.includes('负')) return { result: 'loss', goalsFor: null, goalsAgainst: null }
  return { result: 'unknown', goalsFor: null, goalsAgainst: null }
}

function modeYear(dates: string[]): number {
  const counts = new Map<number, number>()
  for (const date of dates) {
    const year = Number(date.slice(0, 4))
    counts.set(year, (counts.get(year) ?? 0) + 1)
  }
  let bestYear = Number(dates[0]?.slice(0, 4)) || new Date().getFullYear()
  let bestCount = -1
  for (const [year, count] of counts) {
    if (count > bestCount) {
      bestYear = year
      bestCount = count
    }
  }
  return bestYear
}

function fnv1a(text: string): number {
  let hash = 0x811c9dc5
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}

function stablePlayerId(name: string, usedIds: Set<string>): string {
  const base = `p-${fnv1a(normalizeName(name)).toString(36)}`
  let candidate = base
  let suffix = 2
  while (usedIds.has(candidate)) {
    candidate = `${base}-${suffix}`
    suffix += 1
  }
  usedIds.add(candidate)
  return candidate
}

function summarizeDates(dates: string[]): string {
  return dates
    .map((date) => `${Number(date.slice(5, 7))}月${Number(date.slice(8, 10))}日`)
    .join('、')
}

function readSheetOrThrow(rows: SheetRows | undefined, sheetName: string, issues: string[]): SheetRows {
  if (!rows) {
    issues.push(`无法读取「${sheetName}」工作表`)
    return []
  }
  return rows
}

export async function parseTeamWorkbook(file: File): Promise<ImportPreview> {
  const fileName = file.name || '数据表.xlsx'
  if (!fileName.toLowerCase().endsWith('.xlsx')) {
    throw new TeamWorkbookError([
      '仅支持 .xlsx 文件。如果是旧版 .xls 或 .csv，请先在 Excel / WPS 中另存为 .xlsx。',
    ])
  }
  if (file.size === 0) {
    throw new TeamWorkbookError(['这个文件是空的，请选择有效的 .xlsx 数据表。'])
  }
  if (file.size > MAX_IMPORT_BYTES) {
    throw new TeamWorkbookError(['文件超过 20 MB，无法在浏览器中导入。请精简表格后重试。'])
  }

  let bytes: Uint8Array
  try {
    bytes = new Uint8Array(await file.arrayBuffer())
  } catch {
    throw new TeamWorkbookError(['浏览器无法读取这个文件，请检查文件是否被占用或损坏。'])
  }
  return parseTeamWorkbookBytes(bytes, fileName, file.size)
}

export async function parseTeamWorkbookBytes(
  bytes: Uint8Array,
  fileName: string,
  fileSize: number,
): Promise<ImportPreview> {
  const issues: string[] = []
  const notices: ImportNotice[] = []

  let workbook
  try {
    workbook = await readXlsx(bytes)
  } catch (error) {
    const message = error instanceof Error ? error.message : '文件结构无法识别'
    throw new TeamWorkbookError([`无法读取 ${fileName}：${message}`])
  }

  const missingSheets = REQUIRED_SHEETS.filter((name) => !workbook.sheetNames.includes(name))
  if (missingSheets.length > 0) {
    throw new TeamWorkbookError([
      `缺少工作表：${missingSheets.map((name) => `「${name}」`).join('、')}。`,
      `当前文件包含的工作表：${workbook.sheetNames.map((name) => `「${name}」`).join('、') || '无'}。请使用原始模板的四张表结构。`,
    ])
  }

  const sheetEntries = await Promise.all(
    REQUIRED_SHEETS.map(async (name) => {
      try {
        return [name, await workbook.readSheet(name)] as const
      } catch (error) {
        const message = error instanceof Error ? error.message : '工作表内容无法读取'
        issues.push(`读取「${name}」工作表失败：${message}`)
        return [name, undefined] as const
      }
    }),
  )
  const sheetMap = new Map(sheetEntries)
  const goalsRows = readSheetOrThrow(sheetMap.get('进球'), '进球', issues)
  const assistsRows = readSheetOrThrow(sheetMap.get('助攻'), '助攻', issues)
  const attendanceRows = readSheetOrThrow(sheetMap.get('出勤'), '出勤', issues)
  const matchRows = readSheetOrThrow(sheetMap.get('战绩'), '战绩', issues)
  if (issues.length > 0) throw new TeamWorkbookError(issues)

  /* ------------------------------- 战绩 ------------------------------- */
  const matchHeaderIndex = findHeaderRow(matchRows, ['日期', '对手', '结果'])
  if (matchHeaderIndex < 0) {
    throw new TeamWorkbookError([
      '「战绩」表中没有找到包含“日期 / 对手 / 结果”的表头行。',
      '请保留原始模板的列标题与四张工作表的名称。',
    ])
  }
  const matchHeader = (matchRows[matchHeaderIndex] ?? []).map((cell) => cleanText(cell))
  const dateCol = findColumn(matchHeader, (text) => text.includes('日期'))
  const opponentCol = findColumn(matchHeader, (text) => text.includes('对手'))
  const resultCol = findColumn(matchHeader, (text) => text.includes('结果'))
  const venueCol = findColumn(matchHeader, (text) => text.includes('球场') || text.includes('场地'))
  const formatCol = findColumn(matchHeader, (text) => text.includes('赛制'))
  const attendanceRawCol = findColumn(matchHeader, (text) => text.includes('出勤'))
  const seqCol = findColumn(matchHeader, (text) => text.includes('序号'))
  const guestCols: number[] = []
  for (let column = 0; column < matchHeader.length; column += 1) {
    if (matchHeader[column].includes('外援')) guestCols.push(column)
  }
  if (dateCol < 0 || opponentCol < 0 || resultCol < 0) {
    const missing = [
      dateCol < 0 ? '日期' : '',
      opponentCol < 0 ? '对手' : '',
      resultCol < 0 ? '结果' : '',
    ].filter(Boolean)
    throw new TeamWorkbookError([
      `「战绩」表缺少必要列：${missing.join('、')}。`,
      '请保留原始模板的列标题；外援与出勤列可以留空。',
    ])
  }

  const matches: RawMatch[] = []
  const pending: PendingMatch[] = []
  const indexByDate = new Map<string, number>()
  for (let rowIndex = matchHeaderIndex + 1; rowIndex < matchRows.length; rowIndex += 1) {
    const row = matchRows[rowIndex] ?? []
    if (isEmptyRow(row)) continue
    const excelRow = rowIndex + 1
    const date = parseFullDate(row[dateCol], workbook.date1904)
    if (!date) {
      issues.push(
        `「战绩」第 ${excelRow} 行：日期「${excerpt(row[dateCol])}」无法识别，应为 Excel 日期或 YYYY-MM-DD 格式。`,
      )
      continue
    }
    const opponent = cleanText(row[opponentCol])
    if (!opponent) {
      issues.push(`「战绩」第 ${excelRow} 行：对手名称为空。`)
      continue
    }
    const resultRaw = cleanText(row[resultCol])
    if (!resultRaw) {
      issues.push(`「战绩」第 ${excelRow} 行（${opponent}）：比赛结果为空。`)
      continue
    }
    if (indexByDate.has(date)) {
      issues.push(`「战绩」第 ${excelRow} 行：日期 ${date} 与前面的比赛日期重复。`)
      continue
    }

    const parsed = classifyResult(resultRaw)
    if (parsed.result === 'unknown' && !/\d/.test(resultRaw)) {
      notices.push({
        tone: 'warning',
        title: '存在待定赛果',
        message: `「战绩」第 ${excelRow} 行（${opponent}）的赛果「${resultRaw}」无法判断，已按「待定」处理。`,
      })
    }
    const seqNumber = parseStrictNumber(row[seqCol])
    const guests = guestCols.map((column) => cleanText(row[column])).filter(Boolean)
    const match: RawMatch = {
      id: `m${pad2(matches.length + 1)}`,
      seq: seqNumber !== null ? Math.trunc(seqNumber) : matches.length + 1,
      date,
      venue: venueCol >= 0 ? cleanText(row[venueCol]) : '',
      format: formatCol >= 0 ? cleanText(row[formatCol]) : '',
      attendanceRaw: attendanceRawCol >= 0 ? cleanText(row[attendanceRawCol]) : '',
      opponent,
      resultRaw,
      result: parsed.result,
      goalsFor: parsed.goalsFor,
      goalsAgainst: parsed.goalsAgainst,
      guests,
      scorers: [],
      assisters: [],
      attendees: [],
      hasPlayerStats: false,
    }
    indexByDate.set(date, matches.length)
    matches.push(match)
    pending.push({ scorers: [], assisters: [], attendees: [] })
  }

  if (matches.length === 0) {
    throw new TeamWorkbookError([
      ...issues,
      '「战绩」表中没有可导入的比赛记录，请确认第 3 行开始有比赛数据。',
    ])
  }

  const seasonYear = modeYear(matches.map((match) => match.date))
  const years = Array.from(new Set(matches.map((match) => match.date.slice(0, 4))))
  if (years.length > 1) {
    notices.push({
      tone: 'warning',
      title: '战绩跨越多个年份',
      message: `比赛日期包含 ${years.join('、')} 年；「进球 / 助攻 / 出勤」的月日表头将按出现最多的 ${seasonYear} 年对齐。`,
    })
  }

  const playerOrder: string[] = []
  const playerOrderKeys = new Set<string>()
  const registerPlayer = (name: string): void => {
    const key = normalizeName(name)
    if (!playerOrderKeys.has(key)) {
      playerOrderKeys.add(key)
      playerOrder.push(name)
    }
  }
  const observedTotals: Record<'goals' | 'assists' | 'attendance', Map<string, number>> = {
    goals: new Map<string, number>(),
    assists: new Map<string, number>(),
    attendance: new Map<string, number>(),
  }
  const totalMismatches: { sheet: string; name: string }[] = []
  let negativeAdjustments = 0

  /* ------------------------------- 出勤 ------------------------------- */
  const attendanceHeaderIndex = findHeaderRowAny(attendanceRows, [
    ['姓名', '总出勤'],
    ['名字', '总出勤'],
    ['姓名'],
    ['名字'],
  ])
  if (attendanceHeaderIndex < 0) {
    issues.push('「出勤」表中没有找到包含“姓名”的表头行。')
  } else {
    const header = (attendanceRows[attendanceHeaderIndex] ?? []).map((cell) => cleanText(cell))
    const nameCol = findNameColumn(header)
    const totalCol = findColumn(header, (text) => text.includes('总出勤'), nameCol + 1)
    const dateStart = totalCol >= 0 ? totalCol + 1 : nameCol + 1
    if (nameCol < 0) {
      issues.push('「出勤」表缺少“姓名”列。')
    } else {
      const attendanceCols: StatColumn[] = []
      const seenAttendanceDates = new Set<string>()
      for (let column = dateStart; column < header.length; column += 1) {
        if (!header[column]) continue
        const date = parseAttendanceHeaderDate(
          attendanceRows[attendanceHeaderIndex]?.[column],
          workbook.date1904,
          seasonYear,
        )
        if (!date) {
          issues.push(
            `「出勤」表第 ${column + 1} 列：日期表头「${excerpt(
              attendanceRows[attendanceHeaderIndex]?.[column],
            )}」无法识别。`,
          )
          continue
        }
        if (!indexByDate.has(date)) {
          issues.push(`「出勤」表第 ${column + 1} 列日期 ${date} 不在「战绩」表中，无法对应比赛。`)
          continue
        }
        if (seenAttendanceDates.has(date)) {
          issues.push(`「出勤」表存在重复日期列：${date}。`)
          continue
        }
        seenAttendanceDates.add(date)
        attendanceCols.push({ col: column, date })
      }

      const seenAttendanceNames = new Set<string>()
      for (let rowIndex = attendanceHeaderIndex + 1; rowIndex < attendanceRows.length; rowIndex += 1) {
        const row = attendanceRows[rowIndex] ?? []
        if (isEmptyRow(row)) continue
        const excelRow = rowIndex + 1
        const name = cleanText(row[nameCol])
        if (!name) {
          issues.push(`「出勤」第 ${excelRow} 行：球员姓名为空。`)
          continue
        }
        const key = normalizeName(name)
        if (seenAttendanceNames.has(key)) {
          issues.push(`「出勤」第 ${excelRow} 行：球员「${name}」重复出现。`)
          continue
        }
        seenAttendanceNames.add(key)
        registerPlayer(name)
        let detailSum = 0
        let hasDetail = false
        for (const column of attendanceCols) {
          const raw = row[column.col]
          if (cleanText(raw) === '') continue
          const value = parseStrictNumber(raw)
          if (value === null) {
            issues.push(
              `「出勤」第 ${excelRow} 行「${name}」的 ${column.date} 单元格「${excerpt(raw)}」不是有效数字。`,
            )
            continue
          }
          detailSum += value
          hasDetail = true
          if (value < 0) negativeAdjustments += 1
          if (value > 0) {
            pending[indexByDate.get(column.date)!].attendees.push({ name, value })
          }
        }
        const cachedTotal = totalCol >= 0 ? parseStrictNumber(row[totalCol]) : null
        observedTotals.attendance.set(key, cachedTotal ?? (hasDetail ? detailSum : 0))
        if (cachedTotal !== null && hasDetail && Math.abs(cachedTotal - detailSum) > 0.004) {
          totalMismatches.push({ sheet: '出勤', name })
        }
      }
    }
  }

  /* ---------------------------- 进球 / 助攻 ---------------------------- */
  const statsDateSets: Record<'进球' | '助攻', Set<string>> = {
    进球: new Set<string>(),
    助攻: new Set<string>(),
  }

  const parseContributionSheet = (
    sheetName: '进球' | '助攻',
    rows: SheetRows,
    field: 'scorers' | 'assisters',
  ): void => {
    const headerIndex = findHeaderRowAny(rows, [
      ['姓名', '累计'],
      ['名字', '累计'],
      ['姓名'],
      ['名字'],
    ])
    if (headerIndex < 0) {
      issues.push(`「${sheetName}」表中没有找到包含“姓名”的表头行。`)
      return
    }
    const headerRow = rows[headerIndex] ?? []
    const header = headerRow.map((cell) => cleanText(cell))
    const nameCol = findNameColumn(header)
    const totalCol = findColumn(header, (text) => text.includes('累计'), nameCol + 1)
    const dateStart = totalCol >= 0 ? totalCol + 1 : nameCol + 1
    if (nameCol < 0) {
      issues.push(`「${sheetName}」表缺少“姓名”列。`)
      return
    }

    const dateCols: StatColumn[] = []
    const seenDates = new Set<string>()
    for (let column = dateStart; column < header.length; column += 1) {
      if (!header[column]) continue
      const date = parseStatHeaderDate(headerRow[column], seasonYear)
      if (!date) {
        issues.push(
          `「${sheetName}」表第 ${column + 1} 列：日期表头「${excerpt(headerRow[column])}」无法识别（应类似「1.8」或「7月11日」）。`,
        )
        continue
      }
      if (!indexByDate.has(date)) {
        issues.push(`「${sheetName}」表第 ${column + 1} 列日期 ${date} 不在「战绩」表中。`)
        continue
      }
      if (seenDates.has(date)) {
        issues.push(`「${sheetName}」表存在重复日期列：${date}。`)
        continue
      }
      seenDates.add(date)
      statsDateSets[sheetName].add(date)
      dateCols.push({ col: column, date })
    }

    const seenNames = new Set<string>()
    for (let rowIndex = headerIndex + 1; rowIndex < rows.length; rowIndex += 1) {
      const row = rows[rowIndex] ?? []
      if (isEmptyRow(row)) continue
      const excelRow = rowIndex + 1
      const name = cleanText(row[nameCol])
      if (!name) {
        issues.push(`「${sheetName}」第 ${excelRow} 行：球员姓名为空。`)
        continue
      }
      const key = normalizeName(name)
      if (seenNames.has(key)) {
        issues.push(`「${sheetName}」第 ${excelRow} 行：球员「${name}」重复出现。`)
        continue
      }
      seenNames.add(key)
      registerPlayer(name)
      let detailSum = 0
      let hasDetail = false
      for (const column of dateCols) {
        const raw = row[column.col]
        if (cleanText(raw) === '') continue
        const value = parseStrictNumber(raw)
        if (value === null) {
          issues.push(
            `「${sheetName}」第 ${excelRow} 行「${name}」的 ${column.date} 单元格「${excerpt(raw)}」不是有效数字。`,
          )
          continue
        }
        detailSum += value
        hasDetail = true
        if (value < 0) negativeAdjustments += 1
        if (value > 0) {
          pending[indexByDate.get(column.date)!][field].push({ name, value })
        }
      }
      const cachedTotal = totalCol >= 0 ? parseStrictNumber(row[totalCol]) : null
      const totalKey = sheetName === '进球' ? 'goals' : 'assists'
      observedTotals[totalKey].set(key, cachedTotal ?? (hasDetail ? detailSum : 0))
      if (cachedTotal !== null && hasDetail && Math.abs(cachedTotal - detailSum) > 0.004) {
        totalMismatches.push({ sheet: sheetName, name })
      }
    }
  }

  parseContributionSheet('进球', goalsRows, 'scorers')
  parseContributionSheet('助攻', assistsRows, 'assisters')

  if (issues.length > 0) throw new TeamWorkbookError(issues)

  /* ------------------------- assemble normalized data ------------------------ */
  for (const date of new Set([...statsDateSets.进球, ...statsDateSets.助攻])) {
    const index = indexByDate.get(date)
    if (index !== undefined && !matches[index].hasPlayerStats) matches[index].hasPlayerStats = true
  }

  const onlyInGoals = [...statsDateSets.进球].filter((date) => !statsDateSets.助攻.has(date))
  const onlyInAssists = [...statsDateSets.助攻].filter((date) => !statsDateSets.进球.has(date))
  if (onlyInGoals.length > 0 || onlyInAssists.length > 0) {
    const parts: string[] = []
    if (onlyInGoals.length > 0) parts.push(`仅进球表：${summarizeDates(onlyInGoals)}`)
    if (onlyInAssists.length > 0) parts.push(`仅助攻表：${summarizeDates(onlyInAssists)}`)
    notices.push({
      tone: 'warning',
      title: '进球表与助攻表覆盖的场次不同',
      message: `${parts.join('；')}。这些比赛仍按已有的一侧明细展示。`,
    })
  }

  const idByName = new Map<string, string>()
  const usedIds = new Set<string>()
  for (const name of playerOrder) {
    idByName.set(normalizeName(name), stablePlayerId(name, usedIds))
  }

  const records = matches.map((match, index) => ({
    match: { ...match },
    pending: pending[index],
  }))
  records.sort((a, b) => a.match.date.localeCompare(b.match.date) || a.match.id.localeCompare(b.match.id))

  const finalMatches: RawMatch[] = records.map((record, index) => {
    const { match, pending: entries } = record
    const makeContributions = (source: PendingEntry[]): Contribution[] => {
      const mapped = source.map((entry) => {
        const playerId = idByName.get(normalizeName(entry.name))!
        return { playerId, name: entry.name, value: round4(entry.value) }
      })
      return mapped.sort(
        (a, b) => b.value - a.value || a.name.localeCompare(b.name, 'zh-Hans-CN'),
      )
    }
    const scorers = makeContributions(entries.scorers)
    const assisters = makeContributions(entries.assisters)
    const attendees: AttendanceMark[] = entries.attendees
      .map((entry) => {
        return {
          playerId: idByName.get(normalizeName(entry.name))!,
          name: entry.name,
          value: round4(entry.value),
        }
      })
      .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name, 'zh-Hans-CN'))
    return {
      ...match,
      id: `m${pad2(index + 1)}`,
      scorers,
      assisters,
      attendees,
    }
  })

  const players: RawPlayer[] = playerOrder.map((name) => {
    const key = normalizeName(name)
    return {
      id: idByName.get(key)!,
      name,
      goals: round4(observedTotals.goals.get(key) ?? 0),
      assists: round4(observedTotals.assists.get(key) ?? 0),
      attendance: round4(observedTotals.attendance.get(key) ?? 0),
    }
  })

  const completeMatches = finalMatches.filter(
    (match) => match.goalsFor !== null && match.goalsAgainst !== null,
  )
  const totalPlayerGoals = round4(players.reduce((sum, player) => sum + player.goals, 0))
  const totalPlayerAssists = round4(players.reduce((sum, player) => sum + player.assists, 0))
  const totalAttendance = round4(players.reduce((sum, player) => sum + player.attendance, 0))
  const goalsFor = completeMatches.reduce((sum, match) => sum + (match.goalsFor ?? 0), 0)
  const untrackedDates = finalMatches
    .filter((match) => !match.hasPlayerStats)
    .map((match) => match.date)
    .sort()
  const trackedCount = finalMatches.filter((match) => match.hasPlayerStats).length

  if (negativeAdjustments > 0) {
    notices.push({
      tone: 'info',
      title: '原表包含负数调整值',
      message: `球员明细中共有 ${negativeAdjustments} 处负数调整。个人合计已按原表的累计值（或含负数调整的明细）计算，比赛详情只展示正数贡献。`,
    })
  }
  if (totalMismatches.length > 0) {
    const grouped = new Map<string, string[]>()
    for (const mismatch of totalMismatches) {
      const names = grouped.get(mismatch.sheet) ?? []
      names.push(mismatch.name)
      grouped.set(mismatch.sheet, names)
    }
    notices.push({
      tone: 'warning',
      title: '累计列与逐场明细合计不一致',
      message: `${Array.from(grouped.entries())
        .map(
          ([sheet, names]) =>
            `「${sheet}」：${names.slice(0, 4).join('、')}${names.length > 4 ? ' 等' : ''}`,
        )
        .join('；')}。个人合计优先采用原表的累计列，比赛详情仍按逐场正数记录展示。`,
    })
  }
  if (untrackedDates.length > 0) {
    notices.push({
      tone: 'info',
      title: '部分比赛没有球员明细',
      message: `共 ${untrackedDates.length} 场（${summarizeDates(
        untrackedDates,
      )}）未出现在「进球 / 助攻」表中，不计入个人排行，但战绩与出勤仍会导入。`,
    })
  }
  if (completeMatches.length < finalMatches.length) {
    notices.push({
      tone: 'info',
      title: '部分比分不完整',
      message: `有 ${finalMatches.length - completeMatches.length} 场不是完整的「X比Y」比分；场均进失球只按 ${completeMatches.length} 场完整比分计算。`,
    })
  }
  if (Math.abs(goalsFor - totalPlayerGoals) > 0.01) {
    notices.push({
      tone: 'info',
      title: '个人进球合计与球队比分不同',
      message: `完整比分总进球为 ${goalsFor}，球员进球合计为 ${totalPlayerGoals}，相差 ${round4(
        goalsFor - totalPlayerGoals,
      )}。两项数据会按原表分别保留，不自动配平。`,
    })
  }
  if (trackedCount === 0) {
    notices.push({
      tone: 'warning',
      title: '没有球员明细',
      message: '「进球 / 助攻」表没有识别到任何比赛列，导入后个人排行榜将为空。',
    })
  }

  const generatedAt = new Date().toISOString()
  const data: TeamData = {
    meta: {
      teamName: '流浪者',
      teamNameEn: 'WANDERERS FC',
      season: String(seasonYear),
      sourceFile: fileName,
      generatedAt,
      totalMatches: finalMatches.length,
      statsMatches: trackedCount,
      untrackedDates,
      completeScoreMatches: completeMatches.length,
      totalPlayerGoals,
      totalPlayerAssists,
      totalAttendance,
    },
    players,
    matches: finalMatches,
  }

  return { fileName, fileSize, importedAt: generatedAt, data, notices }
}
