import { useRef, useState, type FormEvent } from 'react'
import {
  ArrowRight,
  ShieldCheck,
  Trophy,
  UserRound,
  UsersRound,
} from 'lucide-react'
import { useTeam } from '../store'
import { getTeamSummary } from '../lib/analytics'
import { formatNumber, formatPercent } from '../lib/format'

export function LoginPage() {
  const { data, players, matches, login } = useTeam()
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const summary = getTeamSummary(matches)

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    const normalized = name.replace(/\s+/g, ' ').trim()
    if (!normalized) {
      setError('请输入你的名字，再进入球队工作台。')
      inputRef.current?.focus()
      return
    }
    setError('')
    login(normalized)
  }

  return (
    <main className="login-page">
      <div className="login-page__shell">
        <section className="login-hero" aria-label="流浪者足球俱乐部">
          <div className="login-hero__pitch" aria-hidden="true">
            <span className="login-pitch-circle" />
            <span className="login-pitch-line" />
            <span className="login-pitch-box" />
          </div>
          <span className="login-hero__ghost" aria-hidden="true">
            {data.meta.season.slice(-2)}
          </span>

          <div className="login-brand">
            <span className="brand-mark" aria-hidden="true">
              <span>W</span>
              <i />
            </span>
            <div className="brand-copy login-brand__copy">
              <strong>WANDERERS</strong>
              <span>流浪者足球俱乐部</span>
            </div>
          </div>

          <div className="login-hero__copy">
            <span className="login-hero__overline">
              {data.meta.season} SEASON · TEAM ACCESS
            </span>
            <h1>
              输入你的名字，
              <br />
              <em>找到你的球队。</em>
            </h1>
            <p>
              这里是流浪者 {data.meta.season} 赛季的工作台。
              <br />
              球员查看自己的赛季数据，游客浏览球队的赛季记录。
            </p>
          </div>

          <div className="login-hero__stats" aria-label="当前赛季概览">
            <div>
              <span>比赛场次</span>
              <strong>{summary.total}</strong>
              <small>场</small>
            </div>
            <i aria-hidden="true" />
            <div>
              <span>球队阵容</span>
              <strong>{players.length}</strong>
              <small>人</small>
            </div>
            <i aria-hidden="true" />
            <div>
              <span>赛季胜率</span>
              <strong>{formatPercent(summary.winRate, 0)}</strong>
              <small>胜率</small>
            </div>
            <i aria-hidden="true" />
            <div>
              <span>球员进球</span>
              <strong>{formatNumber(data.meta.totalPlayerGoals)}</strong>
              <small>球</small>
            </div>
          </div>

          <p className="login-hero__footer">
            <span>WANDERERS FC</span>
            <span>{data.meta.season} SEASON</span>
            <span>每一场，都算数。</span>
          </p>
        </section>

        <section className="login-panel" aria-label="登录">
          <form className="login-card" onSubmit={handleSubmit} noValidate>
            <div className="login-card__mark" aria-hidden="true">
              <UserRound size={23} />
            </div>
            <span className="section-kicker">TEAM ACCESS</span>
            <h2>欢迎回来</h2>
            <p className="login-card__lead">输入你在球队里的名字，进入工作台。</p>

            <label className="field login-field">
              <span className="field__label">用户名</span>
              <div className={`login-input ${error ? 'has-error' : ''}`}>
                <UserRound size={18} aria-hidden="true" />
                <input
                  ref={inputRef}
                  autoFocus
                  value={name}
                  onChange={(event) => {
                    setName(event.target.value)
                    if (error) setError('')
                  }}
                  placeholder="请输入你的名字"
                  autoComplete="nickname"
                  maxLength={32}
                  aria-label="用户名"
                  aria-invalid={Boolean(error)}
                  aria-describedby={error ? 'login-error' : 'login-username-hint'}
                />
              </div>
              {error ? (
                <small id="login-error" className="field__error" role="alert">
                  {error}
                </small>
              ) : (
                <small id="login-username-hint" className="login-field__hint">
                  名字需与球队名单一致（含历史赛季），例如：杨守龙
                </small>
              )}
            </label>

            <button type="submit" className="btn btn--primary login-submit">
              进入球队工作台
              <ArrowRight size={18} />
            </button>

            <div className="login-roles">
              <div className="login-role">
                <span className="login-role__icon login-role__icon--player">
                  <Trophy size={16} />
                </span>
                <div>
                  <strong>
                    球员 <em>匹配名单</em>
                  </strong>
                  <p>显示你的名字与球员身份，总览里会有「我的赛季」，并可管理球队数据。</p>
                </div>
              </div>
              <div className="login-role">
                <span className="login-role__icon login-role__icon--guest">
                  <UsersRound size={16} />
                </span>
                <div>
                  <strong>
                    游客 <em>未匹配名单</em>
                  </strong>
                  <p>以只读方式浏览球队的赛季记录、比赛和统计。</p>
                </div>
              </div>
            </div>

            <div className="login-security">
              <ShieldCheck size={16} aria-hidden="true" />
              <p>
                只输入名字即可登录，不设密码。这是队内的身份识别，不是真正安全的账号系统；用户名只保存在当前浏览器。
              </p>
            </div>
          </form>

          <p className="login-panel__footer">
            <span>数据保存在此浏览器中</span>
            <span>不收集、不上传用户名</span>
          </p>
        </section>
      </div>
    </main>
  )
}
