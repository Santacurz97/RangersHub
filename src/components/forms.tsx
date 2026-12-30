import { useEffect, useState, type FormEvent } from 'react'
import {
  CalendarPlus,
  Database,
  Download,
  FileSpreadsheet,
  History,
  Info,
  RotateCcw,
  Save,
  Trash2,
  TriangleAlert,
  Undo2,
  Upload,
  UserPlus,
} from 'lucide-react'
import type {
  Fixture,
  FixtureInput,
  Player,
  PlayerInput,
  PlayerPosition,
  PlayerStatus,
} from '../types'
import { useTeam } from '../store'
import {
  addDays,
  formatNumber,
  POSITION_OPTIONS,
  STATUS_LABEL,
  toLocalIsoDate,
} from '../lib/format'
import { Modal } from './ui'

/* --------------------------- Player form modal -------------------------- */

interface PlayerFormModalProps {
  open: boolean
  mode: 'add' | 'edit'
  player?: Player
  onClose: () => void
  onSaved?: (playerId: string) => void
}

export function PlayerFormModal({
  open,
  mode,
  player,
  onClose,
  onSaved,
}: PlayerFormModalProps) {
  const { data, players, addPlayer, updateProfile, removeCustomPlayer, notify } = useTeam()
  const [name, setName] = useState('')
  const [number, setNumber] = useState('')
  const [position, setPosition] = useState<PlayerPosition>('')
  const [status, setStatus] = useState<PlayerStatus>('available')
  const [note, setNote] = useState('')
  const [errors, setErrors] = useState<{ name?: string; number?: string }>({})
  const [confirmDelete, setConfirmDelete] = useState(false)

  useEffect(() => {
    if (!open) return
    if (mode === 'edit' && player) {
      setName(player.name)
      setNumber(player.number)
      setPosition(player.position)
      setStatus(player.status)
      setNote(player.note)
    } else {
      setName('')
      setNumber('')
      setPosition('')
      setStatus('available')
      setNote('')
    }
    setErrors({})
    setConfirmDelete(false)
  }, [open, mode, player])

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    const nextErrors: { name?: string; number?: string } = {}
    const trimmedName = name.trim()
    const trimmedNumber = number.trim()
    if (!trimmedName) {
      nextErrors.name = '请填写球员姓名'
    } else if (
      players.some(
        (item) =>
          item.id !== player?.id &&
          item.name.trim().toLowerCase() === trimmedName.toLowerCase(),
      )
    ) {
      nextErrors.name = '球队中已有同名球员，请添加区分说明'
    }
    if (trimmedNumber && (!/^\d{1,2}$/.test(trimmedNumber) || Number(trimmedNumber) > 99)) {
      nextErrors.number = '球衣号码请填写 0–99 的数字'
    }
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    const input: PlayerInput = {
      name: trimmedName,
      number: trimmedNumber,
      position,
      status,
      note: note.trim(),
    }
    if (mode === 'add') {
      const id = addPlayer(input)
      notify(`${trimmedName} 已加入球队阵容`)
      onClose()
      onSaved?.(id)
    } else if (player) {
      updateProfile(player.id, input)
      notify(`${trimmedName} 的资料已更新`)
      onClose()
      onSaved?.(player.id)
    }
  }

  const handleDelete = () => {
    if (!player) return
    removeCustomPlayer(player.id)
    notify(`已从阵容中移除 ${player.name}`, 'info')
    onClose()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={mode === 'add' ? '添加新队员' : '编辑球员资料'}
      description={
        mode === 'add'
          ? `把新队友加入 ${data.meta.season} 赛季阵容，资料仅保存在当前浏览器。`
          : '调整号码、位置或出战状态，修改会立即同步到阵容与出勤页面。'
      }
      size="md"
    >
      <form className="form" onSubmit={handleSubmit} noValidate>
        <div className="form-grid">
          <label className="field field--full">
            <span className="field__label">
              球员姓名 <em>*</em>
            </span>
            <input
              data-autofocus
              className={`input ${errors.name ? 'has-error' : ''}`}
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="例如：林宇"
              maxLength={24}
              aria-invalid={Boolean(errors.name)}
            />
            {errors.name ? <small className="field__error">{errors.name}</small> : null}
          </label>

          <label className="field">
            <span className="field__label">球衣号码</span>
            <input
              className={`input ${errors.number ? 'has-error' : ''}`}
              value={number}
              onChange={(event) => setNumber(event.target.value.replace(/\D/g, ''))}
              placeholder="选填"
              inputMode="numeric"
              maxLength={2}
              aria-invalid={Boolean(errors.number)}
            />
            {errors.number ? <small className="field__error">{errors.number}</small> : null}
          </label>

          <label className="field">
            <span className="field__label">场上位置</span>
            <select
              className="input select"
              value={position}
              onChange={(event) => setPosition(event.target.value as PlayerPosition)}
            >
              {POSITION_OPTIONS.map((option) => (
                <option key={option || 'none'} value={option}>
                  {option || '未设置'}
                </option>
              ))}
            </select>
          </label>

          <label className="field field--full">
            <span className="field__label">出战状态</span>
            <div className="status-choice" role="group" aria-label="选择出战状态">
              {(Object.keys(STATUS_LABEL) as PlayerStatus[]).map((option) => (
                <button
                  key={option}
                  type="button"
                  className={`status-choice__item status-choice__item--${option} ${
                    status === option ? 'is-active' : ''
                  }`}
                  aria-pressed={status === option}
                  onClick={() => setStatus(option)}
                >
                  <i aria-hidden="true" />
                  {STATUS_LABEL[option]}
                </button>
              ))}
            </div>
          </label>

          <label className="field field--full">
            <span className="field__label">备注</span>
            <textarea
              className="input textarea"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="选填：擅长位置、伤病情况、入队时间等"
              rows={3}
              maxLength={160}
            />
          </label>
        </div>

        <div className="form-note">
          <Info size={15} />
          <span>
            {mode === 'add'
              ? '新队员的赛季个人数据从 0 开始，后续可在资料中继续补充。'
              : '原始赛季统计不会被修改，这里只会更新你的本地资料。'}
          </span>
        </div>

        {confirmDelete && player ? (
          <div className="delete-confirm" role="alert">
            <TriangleAlert size={18} />
            <div>
              <strong>确认移除 {player.name}？</strong>
              <p>该队员由你手动添加，移除后无法恢复；其资料将从当前浏览器清除。</p>
            </div>
            <div className="delete-confirm__actions">
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => setConfirmDelete(false)}
              >
                取消
              </button>
              <button
                type="button"
                className="btn btn--danger btn--sm"
                onClick={handleDelete}
              >
                确认移除
              </button>
            </div>
          </div>
        ) : null}

        <div className="form-actions">
          {mode === 'edit' && player?.custom ? (
            <button
              type="button"
              className="btn btn--text-danger"
              onClick={() => setConfirmDelete(true)}
            >
              <Trash2 size={16} />
              移除队员
            </button>
          ) : null}
          <span className="form-actions__spacer" />
          <button type="button" className="btn btn--ghost" onClick={onClose}>
            取消
          </button>
          <button type="submit" className="btn btn--primary">
            {mode === 'add' ? <UserPlus size={17} /> : <Save size={17} />}
            {mode === 'add' ? '加入阵容' : '保存修改'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

/* --------------------------- Fixture form modal ------------------------- */

interface FixtureFormModalProps {
  open: boolean
  fixture?: Fixture
  onClose: () => void
  onSaved?: (fixtureId: string) => void
}

const EMPTY_FIXTURE: FixtureInput = {
  opponent: '',
  date: '',
  time: '19:00',
  venue: '三镇',
  format: '8人',
  note: '',
}

export function FixtureFormModal({
  open,
  fixture,
  onClose,
  onSaved,
}: FixtureFormModalProps) {
  const { data, addFixture, updateFixture, deleteFixture, notify } = useTeam()
  const [form, setForm] = useState<FixtureInput>(EMPTY_FIXTURE)
  const [errors, setErrors] = useState<{ opponent?: string; date?: string }>({})
  const [confirmDelete, setConfirmDelete] = useState(false)

  useEffect(() => {
    if (!open) return
    if (fixture) {
      setForm({
        opponent: fixture.opponent,
        date: fixture.date,
        time: fixture.time,
        venue: fixture.venue,
        format: fixture.format,
        note: fixture.note,
      })
    } else {
      setForm({
        ...EMPTY_FIXTURE,
        date: toLocalIsoDate(addDays(new Date(), 7)),
      })
    }
    setErrors({})
    setConfirmDelete(false)
  }, [open, fixture])

  const setField = <K extends keyof FixtureInput>(key: K, value: FixtureInput[K]) => {
    setForm((current) => ({ ...current, [key]: value }))
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    const nextErrors: { opponent?: string; date?: string } = {}
    if (!form.opponent.trim()) nextErrors.opponent = '请填写对手名称'
    if (!form.date) nextErrors.date = '请选择比赛日期'
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    if (fixture) {
      updateFixture(fixture.id, form)
      notify(`对阵 ${form.opponent.trim()} 的赛程已更新`)
      onClose()
      onSaved?.(fixture.id)
    } else {
      const id = addFixture(form)
      notify(`已添加对阵 ${form.opponent.trim()} 的赛程`)
      onClose()
      onSaved?.(id)
    }
  }

  const handleDelete = () => {
    if (!fixture) return
    deleteFixture(fixture.id)
    notify(`已删除对阵 ${fixture.opponent} 的赛程`, 'info')
    onClose()
  }

  const venues = Array.from(
    new Set([...data.matches.map((match) => match.venue).filter(Boolean), '三镇', '汉加', '聚星']),
  )
  const formats = ['6人', '7人', '8人', '9人', '11人']

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={fixture ? '编辑赛程' : '添加赛程'}
      description={
        fixture
          ? '调整比赛时间、场地或备注，修改会立即显示在总览页。'
          : '把约好的比赛记下来，总览页会为你显示开赛倒计时。'
      }
      size="md"
    >
      <form className="form" onSubmit={handleSubmit} noValidate>
        <div className="form-grid">
          <label className="field field--full">
            <span className="field__label">
              对手名称 <em>*</em>
            </span>
            <input
              data-autofocus
              className={`input ${errors.opponent ? 'has-error' : ''}`}
              value={form.opponent}
              onChange={(event) => setField('opponent', event.target.value)}
              placeholder="例如：海尔兄弟"
              maxLength={32}
              aria-invalid={Boolean(errors.opponent)}
            />
            {errors.opponent ? <small className="field__error">{errors.opponent}</small> : null}
          </label>

          <label className="field">
            <span className="field__label">
              比赛日期 <em>*</em>
            </span>
            <input
              type="date"
              className={`input ${errors.date ? 'has-error' : ''}`}
              value={form.date}
              onChange={(event) => setField('date', event.target.value)}
              aria-invalid={Boolean(errors.date)}
            />
            {errors.date ? <small className="field__error">{errors.date}</small> : null}
          </label>

          <label className="field">
            <span className="field__label">开球时间</span>
            <input
              type="time"
              className="input"
              value={form.time}
              onChange={(event) => setField('time', event.target.value)}
            />
          </label>

          <label className="field">
            <span className="field__label">比赛场地</span>
            <input
              className="input"
              value={form.venue}
              onChange={(event) => setField('venue', event.target.value)}
              placeholder="例如：三镇"
              list="venue-options"
              maxLength={24}
            />
            <datalist id="venue-options">
              {venues.map((venue) => (
                <option key={venue} value={venue} />
              ))}
            </datalist>
          </label>

          <label className="field">
            <span className="field__label">赛制</span>
            <select
              className="input select"
              value={form.format}
              onChange={(event) => setField('format', event.target.value)}
            >
              {formats.map((format) => (
                <option key={format} value={format}>
                  {format}
                </option>
              ))}
            </select>
          </label>

          <label className="field field--full">
            <span className="field__label">备注</span>
            <textarea
              className="input textarea"
              value={form.note}
              onChange={(event) => setField('note', event.target.value)}
              placeholder="选填：集合时间、球衣颜色、外援安排等"
              rows={3}
              maxLength={160}
            />
          </label>
        </div>

        <div className="form-note">
          <Info size={15} />
          <span>赛程仅保存在当前浏览器中，不会改动原始比赛战绩。</span>
        </div>

        {confirmDelete && fixture ? (
          <div className="delete-confirm" role="alert">
            <TriangleAlert size={18} />
            <div>
              <strong>删除这场赛程？</strong>
              <p>即将删除对阵 {fixture.opponent} 的待开赛日程，此操作不可撤销。</p>
            </div>
            <div className="delete-confirm__actions">
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => setConfirmDelete(false)}
              >
                取消
              </button>
              <button
                type="button"
                className="btn btn--danger btn--sm"
                onClick={handleDelete}
              >
                确认删除
              </button>
            </div>
          </div>
        ) : null}

        <div className="form-actions">
          {fixture ? (
            <button
              type="button"
              className="btn btn--text-danger"
              onClick={() => setConfirmDelete(true)}
            >
              <Trash2 size={16} />
              删除赛程
            </button>
          ) : null}
          <span className="form-actions__spacer" />
          <button type="button" className="btn btn--ghost" onClick={onClose}>
            取消
          </button>
          <button type="submit" className="btn btn--primary">
            {fixture ? <Save size={17} /> : <CalendarPlus size={17} />}
            {fixture ? '保存修改' : '保存赛程'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

/* ---------------------------- Settings modal ---------------------------- */

export function SettingsModal({
  open,
  onClose,
  onOpenImport,
}: {
  open: boolean
  onClose: () => void
  onOpenImport: () => void
}) {
  const { data, state, activeSeason, resetAll, exportBackup, undoImport, currentUser } = useTeam()
  const [confirmReset, setConfirmReset] = useState(false)
  const [confirmUndo, setConfirmUndo] = useState(false)
  const canEdit = currentUser?.role === 'player'

  useEffect(() => {
    if (open) {
      setConfirmReset(false)
      setConfirmUndo(false)
    }
  }, [open])

  const modifiedCount = Object.keys(activeSeason.profiles).length
  const generated = new Date(data.meta.generatedAt)
  const generatedLabel = Number.isNaN(generated.getTime())
    ? `${data.meta.season} 赛季`
    : generated.toLocaleString('zh-CN', {
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
  const backup = state.importBackup
  const sourceLabel =
    activeSeason.source === 'builtin'
      ? '项目内置'
      : activeSeason.source === 'created'
        ? '手动新建'
        : '网页导入'
  const backupSaved = backup ? new Date(backup.savedAt) : null
  const backupSavedLabel =
    backupSaved && !Number.isNaN(backupSaved.getTime())
      ? backupSaved.toLocaleString('zh-CN', {
          month: 'numeric',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })
      : ''

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="数据与设置"
      description="用 Excel 更新数据、查看口径、备份本地资料，或恢复初始状态。"
      size="lg"
    >
      <div className="settings">
        <div className="settings-stats">
          <div>
            <span>对局记录</span>
            <strong>{data.matches.length}</strong>
            <small>场 · 当前数据</small>
          </div>
          <div>
            <span>自定义队员</span>
            <strong>{activeSeason.customPlayers.length}</strong>
            <small>人</small>
          </div>
          <div>
            <span>待开赛日程</span>
            <strong>{activeSeason.fixtures.length}</strong>
            <small>场</small>
          </div>
          <div>
            <span>本赛季资料修改</span>
            <strong>{modifiedCount}</strong>
            <small>项</small>
          </div>
        </div>

        <div className="settings-section">
          <div className="settings-section__title">
            <span className="settings-icon settings-icon--lime">
              <FileSpreadsheet size={18} />
            </span>
            <div>
              <h3>Excel 数据更新</h3>
              <p>
                选择与原始模板相同结构的 .xlsx 文件，先校验预览，再更新当前浏览器中的赛季数据。
              </p>
            </div>
          </div>
          <div className="settings-import-card">
            <div>
              <span>当前数据来源</span>
              <strong>{data.meta.sourceFile}</strong>
              <small>
                {sourceLabel} · {data.meta.season} 赛季 · {data.meta.totalMatches} 场 /{' '}
                {data.players.length + activeSeason.customPlayers.length} 名队员 · 共{' '}
                {state.seasons.length} 个赛季
              </small>
            </div>
            {canEdit ? (
              <button type="button" className="btn btn--primary btn--sm" onClick={onOpenImport}>
                <Upload size={16} />
                导入数据表
              </button>
            ) : (
              <span className="settings-readonly">游客只读 · 球员可导入</span>
            )}
          </div>
          {canEdit ? (
            backup ? (
              <div className="settings-backup">
                <div>
                  <History size={15} />
                  <span>
                    导入前已自动备份：<strong>{backup.sourceLabel}</strong>
                    {backupSavedLabel ? ` · ${backupSavedLabel}` : ''}
                  </span>
                </div>
                <button
                  type="button"
                  className="btn btn--ghost btn--sm settings-undo-trigger"
                  onClick={() => setConfirmUndo(true)}
                >
                  <Undo2 size={15} />
                  撤销上次导入
                </button>
              </div>
            ) : (
              <p className="settings-import-hint">
                每次导入前都会自动备份当前完整状态，可在导入后撤销。
              </p>
            )
          ) : (
            <p className="settings-import-hint">
              当前为游客只读模式，只有使用球队名单中的姓名登录后才能导入或撤销数据。
            </p>
          )}
        </div>

        <div className="settings-section">
          <div className="settings-section__title">
            <span className="settings-icon">
              <Database size={18} />
            </span>
            <div>
              <h3>数据来源与口径</h3>
              <p>当前文件：{data.meta.sourceFile} · 数据校验时间 {generatedLabel}</p>
            </div>
          </div>
          <ul className="settings-notes">
            <li>
              <strong>战绩与出勤</strong>来自「战绩」「出勤」工作表，覆盖全部{' '}
              {data.meta.totalMatches} 场比赛。
            </li>
            <li>
              <strong>进球与助攻明细</strong>来自对应工作表，覆盖{' '}
              {data.meta.statsMatches} 场比赛；{data.meta.untrackedDates.length}{' '}
              场无球员明细的比赛已按日期对齐并排除，不会发生错位。
            </li>
            <li>
              <strong>场均进失球</strong>按 {data.meta.completeScoreMatches}{' '}
              场完整比分计算；「胜率」为胜场数除以全部已赛场次。
            </li>
            <li>
              <strong>个人合计</strong>保留原始表中的折算值：球员进球{' '}
              {formatNumber(data.meta.totalPlayerGoals)}、助攻{' '}
              {formatNumber(data.meta.totalPlayerAssists)}、出勤{' '}
              {formatNumber(data.meta.totalAttendance)}。
            </li>
          </ul>
        </div>

        <div className="settings-section">
          <div className="settings-section__title">
            <span className="settings-icon">
              <Save size={18} />
            </span>
            <div>
              <h3>本地保存与备份</h3>
              <p>新增队员、资料修改、导入的赛季数据与待开赛赛程都保存在当前浏览器中。</p>
            </div>
          </div>
          <div className="settings-actions">
            <button type="button" className="btn btn--ghost" onClick={exportBackup}>
              <Download size={17} />
              导出本地备份
            </button>
            {canEdit ? (
              <button
                type="button"
                className="btn btn--ghost settings-reset-trigger"
                onClick={() => setConfirmReset(true)}
              >
                <RotateCcw size={17} />
                恢复初始数据
              </button>
            ) : null}
          </div>
        </div>

        {canEdit && confirmUndo && backup ? (
          <div className="delete-confirm" role="alert">
            <TriangleAlert size={18} />
            <div>
              <strong>撤销上次导入？</strong>
              <p>
                 将恢复到「{backup.sourceLabel}」在导入前的完整状态，包括导入了哪个赛季、球员资料、自建队员与赛程。
                  导入之后新增或修改的内容也会一并回滚；磁盘上的 Excel 文件不受影响。
              </p>
            </div>
            <div className="delete-confirm__actions">
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => setConfirmUndo(false)}
              >
                取消
              </button>
              <button
                type="button"
                className="btn btn--danger btn--sm"
                onClick={() => {
                  undoImport()
                  setConfirmUndo(false)
                  onClose()
                }}
              >
                确认撤销
              </button>
            </div>
          </div>
        ) : null}

        {canEdit && confirmReset ? (
          <div className="delete-confirm" role="alert">
            <TriangleAlert size={18} />
            <div>
              <strong>恢复初始数据？</strong>
              <p>
                将清空当前浏览器中的全部 {state.seasons.length} 个赛季（含导入、手动新建的赛季）、
                自定义队员、{activeSeason.fixtures.length} 条待开赛赛程与所有资料修改，只保留项目内置的
                2026 赛季原始数据。磁盘上的 Excel 文件不受影响。
              </p>
            </div>
            <div className="delete-confirm__actions">
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => setConfirmReset(false)}
              >
                取消
              </button>
              <button
                type="button"
                className="btn btn--danger btn--sm"
                onClick={() => {
                  resetAll()
                  setConfirmReset(false)
                  onClose()
                }}
              >
                确认恢复
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </Modal>
  )
}
