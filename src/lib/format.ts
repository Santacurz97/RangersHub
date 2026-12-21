import type { PlayerStatus, ResultKind } from '../types'

const NUMBER_FORMAT = new Intl.NumberFormat('zh-CN', {
  maximumFractionDigits: 2,
})

export function formatNumber(value: number): string {
  return NUMBER_FORMAT.format(value)
}

export function formatOne(value: number): string {
  const rounded = Math.round(value * 10) / 10
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)
}

export function formatPercent(value: number, digits = 0): string {
  return `${value.toFixed(digits)}%`
}

export function parseIsoDate(iso: string): Date {
  const [year, month, day] = iso.split('-').map(Number)
  return new Date(year, (month || 1) - 1, day || 1)
}

export function toLocalIsoDate(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function addDays(date: Date, days: number): Date {
  const next = new Date(date)
  next.setDate(next.getDate() + days)
  return next
}

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

export function getWeekday(iso: string): string {
  return WEEKDAYS[parseIsoDate(iso).getDay()]
}

export function formatMonthDay(iso: string): string {
  const d = parseIsoDate(iso)
  return `${d.getMonth() + 1}月${d.getDate()}日`
}

export function formatMonthDayPadded(iso: string): string {
  return iso.slice(5).replace('-', '.')
}

export function formatFullDate(iso: string): string {
  const d = parseIsoDate(iso)
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`
}

export function formatDateWithWeekday(iso: string): string {
  return `${formatMonthDay(iso)} · ${getWeekday(iso)}`
}

export function formatToday(date: Date): string {
  const week = WEEKDAYS[date.getDay()]
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日 · ${week}`
}

export function greetingForHour(hour: number): string {
  if (hour < 5) return '夜深了'
  if (hour < 11) return '上午好'
  if (hour < 13) return '中午好'
  if (hour < 18) return '下午好'
  return '晚上好'
}

export function getInitials(name: string): string {
  const trimmed = name.trim()
  if (!trimmed) return '?'
  if (/^[\x00-\x7F]+$/.test(trimmed)) {
    return trimmed.slice(0, 2).toUpperCase()
  }
  return Array.from(trimmed).slice(0, 1).join('')
}

export function avatarTone(seed: string): number {
  let hash = 0
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0
  }
  return hash % 6
}

export const RESULT_LABEL: Record<ResultKind, string> = {
  win: '胜',
  draw: '平',
  loss: '负',
  unknown: '待定',
}

export const STATUS_LABEL: Record<PlayerStatus, string> = {
  available: '可出战',
  injured: '伤停',
  leave: '请假',
}

export const POSITION_OPTIONS = ['', '门将', '后卫', '中场', '前锋'] as const

export function formatAttendanceValue(value: number): string {
  if (Number.isInteger(value)) return String(value)
  // Keep the workbook's quarter / half values readable.
  return String(Number(value.toFixed(2)))
}

export function downloadTextFile(filename: string, content: string, mime: string): void {
  const blob = new Blob(['\ufeff', content], { type: mime })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function toCsv(rows: (string | number)[][]): string {
  return rows
    .map((row) =>
      row
        .map((cell) => {
          const text = String(cell ?? '')
          return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
        })
        .join(','),
    )
    .join('\r\n')
}
