import type { PageId } from './types'

export const PAGE_LABEL: Record<PageId, string> = {
  dashboard: '赛季总览',
  squad: '球队阵容',
  matches: '比赛记录',
  stats: '数据排行',
  attendance: '出勤管理',
}

export const PAGE_IDS: PageId[] = [
  'dashboard',
  'squad',
  'matches',
  'stats',
  'attendance',
]
