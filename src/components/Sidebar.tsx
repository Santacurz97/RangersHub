import {
  CalendarDays,
  ChartNoAxesColumnIncreasing,
  ChevronDown,
  ClipboardCheck,
  LayoutDashboard,
  LogOut,
  Settings,
  UsersRound,
  X,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { PageId } from '../types'
import { useTeam } from '../store'
import { Avatar } from './ui'

interface NavItem {
  id: PageId
  label: string
  icon: LucideIcon
  hint?: string
}

interface SidebarProps {
  page: PageId
  open: boolean
  onNavigate: (page: PageId) => void
  onClose: () => void
  onOpenSettings: () => void
  onOpenSeasons: () => void
}

export function Sidebar({
  page,
  open,
  onNavigate,
  onClose,
  onOpenSettings,
  onOpenSeasons,
}: SidebarProps) {
  const { players, data, currentUser, logout } = useTeam()
  const navItems: NavItem[] = [
    { id: 'dashboard', label: '赛季总览', icon: LayoutDashboard },
    { id: 'squad', label: '球队阵容', icon: UsersRound, hint: String(players.length) },
    { id: 'matches', label: '比赛记录', icon: CalendarDays, hint: String(data.matches.length) },
    { id: 'stats', label: '数据排行', icon: ChartNoAxesColumnIncreasing },
    { id: 'attendance', label: '出勤管理', icon: ClipboardCheck },
  ]

  return (
    <aside className={`sidebar ${open ? 'is-open' : ''}`} aria-label="主导航">
      <div className="sidebar__brand">
        <span className="brand-mark brand-mark--crest">
          <img src="/rangers-crest.png" alt="" />
        </span>
        <div className="brand-copy">
          <strong>RANGERS</strong>
          <span>流浪者足球俱乐部</span>
        </div>
        <button
          type="button"
          className="sidebar__close"
          aria-label="关闭导航"
          onClick={onClose}
        >
          <X size={20} />
        </button>
      </div>

      <button
        type="button"
        className="season-card"
        onClick={onOpenSeasons}
        aria-label={`管理赛季，当前 ${data.meta.season} 赛季`}
        title="切换、新建或管理赛季"
      >
        <div className="season-card__icon" aria-hidden="true">
          <span>{data.meta.season.slice(-2)}</span>
        </div>
        <div className="season-card__copy">
          <span>当前赛季</span>
          <strong>{data.meta.season} 赛季</strong>
        </div>
        <span className="season-card__status">
          <i aria-hidden="true" />
          进行中
        </span>
        <ChevronDown size={15} className="season-card__chevron" aria-hidden="true" />
      </button>

      <div className="sidebar__section-label">球队管理</div>
      <nav className="sidebar__nav">
        {navItems.map((item) => {
          const Icon = item.icon
          const active = item.id === page
          return (
            <button
              key={item.id}
              type="button"
              className={`nav-item ${active ? 'is-active' : ''}`}
              aria-current={active ? 'page' : undefined}
              onClick={() => onNavigate(item.id)}
            >
              <span className="nav-item__icon">
                <Icon size={19} strokeWidth={active ? 2.2 : 1.8} />
              </span>
              <span className="nav-item__label">{item.label}</span>
              {item.hint ? <span className="nav-item__hint">{item.hint}</span> : null}
            </button>
          )
        })}
      </nav>

      <div className="sidebar__spacer" />

      <div className="sidebar-story">
        <span className="sidebar-story__overline">SEASON {data.meta.season}</span>
        <strong>
          每一场，
          <br />
          都算数。
        </strong>
        <p>
          {data.matches.length > 0
            ? `${data.matches.length} 场比赛，一起走过。`
            : '新赛季，新的故事。'}
        </p>
        <div className="sidebar-story__art" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
      </div>

      <button type="button" className="sidebar__settings" onClick={onOpenSettings}>
        <Settings size={18} />
        <span>数据与设置</span>
      </button>

      {currentUser ? (
        <div className="sidebar__user">
          <Avatar
            name={currentUser.displayName}
            seed={currentUser.playerId ?? currentUser.username}
            size="sm"
          />
          <div>
            <strong>{currentUser.displayName}</strong>
            <span>
              {currentUser.role === 'player'
                ? `球员${currentUser.player?.number ? ` · ${currentUser.player.number} 号` : ''}`
                : '游客 · 只读浏览'}
            </span>
          </div>
          <button
            type="button"
            className="sidebar__logout"
            onClick={logout}
            aria-label="退出登录并切换用户"
            title="退出登录 / 切换用户"
          >
            <LogOut size={15} />
          </button>
        </div>
      ) : null}
    </aside>
  )
}
