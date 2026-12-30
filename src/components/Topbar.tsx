import { useEffect, useRef, useState } from 'react'
import {
  Activity,
  ArrowUpRight,
  Bell,
  Check,
  ChevronRight,
  Info,
  LogOut,
  Menu,
  Search,
  Settings,
  Target,
  Trophy,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { PageId } from '../types'
import { PAGE_LABEL } from '../labels'
import { formatNumber, formatToday } from '../lib/format'
import { useTeam } from '../store'
import { Avatar } from './ui'

interface TopbarProps {
  page: PageId
  onOpenSidebar: () => void
  onOpenSearch: () => void
  onOpenSettings: () => void
  onOpenPlayer: (playerId: string) => void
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
  onOpenPlayer,
}: TopbarProps) {
  const { data, players, currentUser, logout } = useTeam()
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [accountOpen, setAccountOpen] = useState(false)
  const [allRead, setAllRead] = useState(false)
  const popoverRef = useRef<HTMLDivElement>(null)
  const accountRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!notificationsOpen && !accountOpen) return
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node
      if (notificationsOpen && !popoverRef.current?.contains(target)) {
        setNotificationsOpen(false)
      }
      if (accountOpen && !accountRef.current?.contains(target)) {
        setAccountOpen(false)
      }
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setNotificationsOpen(false)
        setAccountOpen(false)
      }
    }
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [accountOpen, notificationsOpen])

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
  const currentPlayer = currentUser?.player ?? null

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
            onClick={() => {
              setAccountOpen(false)
              setNotificationsOpen((value) => !value)
            }}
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
        <div className="account-anchor" ref={accountRef}>
          <button
            type="button"
            className="topbar__avatar"
            onClick={() => {
              setNotificationsOpen(false)
              setAccountOpen((value) => !value)
            }}
            aria-label={`打开 ${currentUser?.displayName ?? '个人'} 的个人数据概览`}
            aria-haspopup="dialog"
            aria-expanded={accountOpen}
          >
            <Avatar
              name={currentUser?.displayName ?? '访客'}
              seed={currentUser?.playerId ?? currentUser?.username ?? 'guest'}
              size="sm"
            />
          </button>

          {accountOpen && currentUser ? (
            <div
              className="account-panel"
              id="account-panel"
              role="dialog"
              aria-label="个人数据概览"
            >
              <div className="account-panel__head">
                <Avatar
                  name={currentUser.displayName}
                  seed={currentUser.playerId ?? currentUser.username}
                  size="md"
                />
                <div>
                  <span className="account-panel__eyebrow">
                    {data.meta.season} SEASON · {currentUser.role === 'player' ? 'PLAYER' : 'GUEST'}
                  </span>
                  <h2>{currentUser.displayName}</h2>
                  <div className="account-panel__meta">
                    <span className={`role-chip role-chip--${currentUser.role}`}>
                      {currentUser.role === 'player' ? '球员' : '游客'}
                    </span>
                    {currentPlayer?.number ? (
                      <span className="account-panel__tag">#{currentPlayer.number}</span>
                    ) : null}
                    {currentPlayer?.position ? (
                      <span className="account-panel__tag">{currentPlayer.position}</span>
                    ) : null}
                    {currentUser.role === 'player' && !currentPlayer ? (
                      <span className="account-panel__tag">不在当前赛季名单</span>
                    ) : null}
                    {currentUser.role === 'guest' ? <span>只读浏览</span> : null}
                  </div>
                </div>
              </div>

              {currentPlayer ? (
                <>
                  <p className="account-panel__section-label">
                    MY SEASON · {data.meta.season} 个人数据
                  </p>
                  <div className="account-panel__stats">
                    {[
                      { label: '进球', value: currentPlayer.goals },
                      { label: '助攻', value: currentPlayer.assists },
                      { label: '参与进球', value: currentPlayer.goals + currentPlayer.assists },
                      { label: '出勤', value: currentPlayer.attendance },
                    ].map((item) => (
                      <div className="account-panel__stat" key={item.label}>
                        <span>{item.label}</span>
                        <strong>{formatNumber(item.value)}</strong>
                      </div>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="btn btn--primary btn--sm account-panel__profile-btn"
                    onClick={() => {
                      setAccountOpen(false)
                      onOpenPlayer(currentPlayer.id)
                    }}
                  >
                    <ArrowUpRight size={15} />
                    查看完整球员档案
                  </button>
                </>
              ) : currentUser.role === 'player' ? (
                <p className="account-panel__guest-copy">
                  你不在 {data.meta.season}{' '}
                  赛季的当前名单中，但仍可以导入该赛季数据，或到赛季管理切换历史赛季。
                </p>
              ) : (
                <p className="account-panel__guest-copy">
                  用户名「{currentUser.username}」没有匹配到球队名单，当前以游客身份只读浏览。
                </p>
              )}

              <div className="account-panel__divider" />
              <div className="account-panel__menu">
                <button
                  type="button"
                  className="account-panel__item"
                  onClick={() => {
                    setAccountOpen(false)
                    onOpenSettings()
                  }}
                >
                  <Settings size={16} />
                  <span>数据与设置</span>
                  <ChevronRight size={15} />
                </button>
                <button
                  type="button"
                  className="account-panel__item account-panel__item--logout"
                  onClick={() => {
                    setAccountOpen(false)
                    logout()
                  }}
                >
                  <LogOut size={16} />
                  <span>退出登录</span>
                </button>
              </div>
              <p className="account-panel__foot">登录身份保存在当前浏览器，可随时切换用户名。</p>
            </div>
          ) : null}
        </div>
      </div>
    </header>
  )
}
