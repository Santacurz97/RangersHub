import { useEffect, useRef, useState } from 'react'
import {
  Activity,
  Bell,
  Check,
  Info,
  Menu,
  Search,
  Target,
  Trophy,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { PageId } from '../types'
import { PAGE_LABEL } from '../labels'
import { formatToday } from '../lib/format'
import { useTeam } from '../store'
import { Avatar } from './ui'

interface TopbarProps {
  page: PageId
  onOpenSidebar: () => void
  onOpenSearch: () => void
  onOpenSettings: () => void
}

interface Notice {
  id: string
  icon: LucideIcon
  tone: 'lime' | 'blue' | 'orange' | 'gray'
  title: string
  body: string
}

export function Topbar({
  page,
  onOpenSidebar,
  onOpenSearch,
  onOpenSettings,
}: TopbarProps) {
  const { data, players, currentUser } = useTeam()
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [allRead, setAllRead] = useState(false)
  const popoverRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!notificationsOpen) return
    const handlePointerDown = (event: MouseEvent) => {
      if (!popoverRef.current?.contains(event.target as Node)) {
        setNotificationsOpen(false)
      }
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setNotificationsOpen(false)
    }
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [notificationsOpen])

  const topScorer = [...players].sort((a, b) => b.goals - a.goals)[0]
  const topAssister = [...players].sort((a, b) => b.assists - a.assists)[0]
  const lastMatch = data.matches[data.matches.length - 1]
  const notices: Notice[] = []
  if (topScorer && topScorer.goals > 0) {
    notices.push({
      id: 'scorer',
      icon: Trophy,
      tone: 'lime',
      title: `${topScorer.name}领跑射手榜`,
      body: `本赛季已打入 ${topScorer.goals} 球，位列队内第一。`,
    })
  }
  if (topAssister && topAssister.assists > 0) {
    notices.push({
      id: 'assist',
      icon: Target,
      tone: 'blue',
      title: `助攻王：${topAssister.name}`,
      body: `已送出 ${topAssister.assists} 次助攻，是进攻端的重要发动机。`,
    })
  }
  if (lastMatch) {
    const hasScore = lastMatch.goalsFor !== null && lastMatch.goalsAgainst !== null
    const relation =
      lastMatch.result === 'win'
        ? `战胜${lastMatch.opponent}`
        : lastMatch.result === 'draw'
          ? `与${lastMatch.opponent}战平`
          : lastMatch.result === 'loss'
            ? `不敌${lastMatch.opponent}`
            : `对阵${lastMatch.opponent}`
    notices.push({
      id: 'last-match',
      icon: Activity,
      tone: 'orange',
      title: hasScore
        ? `最近一场 ${lastMatch.goalsFor} : ${lastMatch.goalsAgainst}`
        : `最近一场 · ${lastMatch.opponent}`,
      body: `${Number(lastMatch.date.slice(5, 7))} 月 ${Number(
        lastMatch.date.slice(8, 10),
      )} 日，球队${relation}。`,
    })
  }
  if (data.meta.untrackedDates.length > 0) {
    notices.push({
      id: 'data-note',
      icon: Info,
      tone: 'gray',
      title: '数据口径提醒',
      body: `${data.meta.untrackedDates.length} 场比赛暂无球员明细，不纳入球员数据排行。`,
    })
  }
  if (notices.length === 0) {
    notices.push({
      id: 'new-season',
      icon: Trophy,
      tone: 'lime',
      title: `${data.meta.season} 赛季已开启`,
      body: '导入本赛季的 Excel 数据表，或到「赛季管理」新建赛季并沿用阵容。',
    })
  }

  return (
    <header className="topbar">
      <div className="topbar__left">
        <button
          type="button"
          className="icon-btn topbar__menu"
          aria-label="打开导航"
          onClick={onOpenSidebar}
        >
          <Menu size={20} />
        </button>
        <div className="topbar__crumbs">
          <span>球队工作台</span>
          <i aria-hidden="true">/</i>
          <strong>{PAGE_LABEL[page]}</strong>
        </div>
      </div>

      <div className="topbar__right">
        <button
          type="button"
          className="topbar-search"
          onClick={onOpenSearch}
          aria-label="搜索球员、对手或比赛"
        >
          <Search size={17} aria-hidden="true" />
          <span>搜索球员、对手或比赛</span>
          <kbd>Ctrl K</kbd>
        </button>
        <span className="topbar__date">{formatToday(new Date())}</span>
        <div className="popover-anchor" ref={popoverRef}>
          <button
            type="button"
            className="icon-btn icon-btn--outline"
            aria-label={allRead ? '通知' : '通知，有未读消息'}
            aria-expanded={notificationsOpen}
            onClick={() => setNotificationsOpen((value) => !value)}
          >
            <Bell size={19} />
            {!allRead ? <i className="notify-dot" aria-hidden="true" /> : null}
          </button>
          {notificationsOpen ? (
            <div className="notify-panel">
              <div className="notify-panel__head">
                <div>
                  <strong>球队动态</strong>
                  <span>{notices.length} 条赛季摘要</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setAllRead(true)
                    setNotificationsOpen(false)
                  }}
                >
                  <Check size={14} />
                  全部已读
                </button>
              </div>
              <div className="notify-panel__list">
                {notices.map((notice) => {
                  const Icon = notice.icon
                  return (
                    <div className="notice-item" key={notice.id}>
                      <span className={`notice-item__icon notice-item__icon--${notice.tone}`}>
                        <Icon size={17} />
                      </span>
                      <div>
                        <strong>{notice.title}</strong>
                        <p>{notice.body}</p>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          ) : null}
        </div>
        <button
          type="button"
          className="topbar__avatar"
          onClick={() => {
            setNotificationsOpen(false)
            onOpenSettings()
          }}
          aria-label="打开数据与设置"
        >
          <Avatar
            name={currentUser?.displayName ?? '访客'}
            seed={currentUser?.playerId ?? currentUser?.username ?? 'guest'}
            size="sm"
          />
        </button>
      </div>
    </header>
  )
}
