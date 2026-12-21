import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type KeyboardEvent,
} from 'react'
import {
  Check,
  FileSpreadsheet,
  Info,
  Sparkles,
  TriangleAlert,
  Upload,
} from 'lucide-react'
import { useTeam } from '../store'
import {
  parseTeamWorkbook,
  REQUIRED_SHEETS,
  TeamWorkbookError,
  type ImportPreview,
} from '../lib/teamWorkbook'
import { formatNumber } from '../lib/format'
import { Modal } from './ui'

type ImportStage = 'idle' | 'parsing' | 'preview' | 'error'

interface ImportModalProps {
  open: boolean
  onClose: () => void
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function deltaLabel(next: number, current: number, unit: string): string {
  const delta = next - current
  if (delta === 0) return '与当前一致'
  return `较当前 ${delta > 0 ? '+' : ''}${delta} ${unit}`
}

export function ImportModal({ open, onClose }: ImportModalProps) {
  const { data, state, importDataset } = useTeam()
  const [stage, setStage] = useState<ImportStage>('idle')
  const [fileName, setFileName] = useState('')
  const [preview, setPreview] = useState<ImportPreview | null>(null)
  const [issues, setIssues] = useState<string[]>([])
  const [dragging, setDragging] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const sequence = useRef(0)

  useEffect(() => {
    if (!open) {
      sequence.current += 1
      return
    }
    sequence.current += 1
    setStage('idle')
    setFileName('')
    setPreview(null)
    setIssues([])
    setDragging(false)
  }, [open])

  const openPicker = () => {
    inputRef.current?.click()
  }

  const inspectFile = async (file: File) => {
    const ticket = sequence.current + 1
    sequence.current = ticket
    setFileName(file.name)
    setPreview(null)
    setIssues([])
    setStage('parsing')
    try {
      const result = await parseTeamWorkbook(file)
      if (sequence.current !== ticket) return
      setPreview(result)
      setStage('preview')
    } catch (error) {
      if (sequence.current !== ticket) return
      setIssues(
        error instanceof TeamWorkbookError
          ? error.issues
          : [error instanceof Error ? error.message : '读取文件时发生未知错误，请重试。'],
      )
      setStage('error')
    }
  }

  const handleInput = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (file) void inspectFile(file)
  }

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setDragging(false)
    const file = event.dataTransfer.files?.[0]
    if (file) void inspectFile(file)
  }

  const handleDropzoneKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      openPicker()
    }
  }

  const handleConfirm = () => {
    if (!preview) return
    importDataset({ data: preview.data, fileName: preview.fileName })
    onClose()
  }

  const currentPlayers = data.players.length
  const incomingSeason = preview?.data.meta.season ?? ''
  const targetExisting = preview
    ? state.seasons.find((season) => season.id === incomingSeason)
    : undefined
  const isNewSeason = Boolean(preview) && !targetExisting
  const isOtherExisting = Boolean(targetExisting && targetExisting.id !== state.activeSeasonId)
  const stepIndex = stage === 'idle' ? 0 : stage === 'preview' ? 2 : 1
  const visibleIssues = issues.slice(0, 36)
  const parsedSummary = preview?.data.players
    ? (() => {
        const matches = preview.data.matches
        const count = (kind: 'win' | 'draw' | 'loss' | 'unknown') =>
          matches.filter((match) => match.result === kind).length
        return {
          wins: count('win'),
          draws: count('draw'),
          losses: count('loss'),
          unknown: count('unknown'),
        }
      })()
    : null

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="导入数据表"
      description="选择新的赛季统计表，校验通过后更新当前浏览器中的球队数据。"
      size="lg"
      className="import-modal"
    >
      <input
        ref={inputRef}
        type="file"
        accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        className="sr-only"
        tabIndex={-1}
        onChange={handleInput}
        aria-label="选择 Excel 数据表"
      />

      <ol className="import-steps" aria-label="导入步骤">
        <li className={stepIndex === 0 ? 'is-active' : 'is-done'}>
          <span>{stepIndex > 0 ? <Check size={13} /> : '1'}</span>
          选择文件
        </li>
        <i aria-hidden="true" />
        <li
          className={
            stepIndex === 1 ? 'is-active' : stepIndex === 2 ? 'is-done' : ''
          }
        >
          <span>{stepIndex === 2 ? <Check size={13} /> : '2'}</span>
          校验预览
        </li>
        <i aria-hidden="true" />
        <li className={stepIndex === 2 ? 'is-active' : ''}>
          <span>3</span>
          确认更新
        </li>
      </ol>

      {stage === 'idle' ? (
        <>
          <div
            className={`import-dropzone ${dragging ? 'is-dragging' : ''}`}
            role="button"
            tabIndex={0}
            aria-label="选择或拖入 Excel 数据表"
            onClick={openPicker}
            onKeyDown={handleDropzoneKeyDown}
            onDragOver={(event) => {
              event.preventDefault()
              setDragging(true)
            }}
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                setDragging(false)
              }
            }}
            onDrop={handleDrop}
          >
            <span className="import-dropzone__icon" aria-hidden="true">
              <FileSpreadsheet size={30} />
            </span>
            <strong>把 Excel 数据表拖到这里</strong>
            <p>或点击选择文件 · 仅支持 .xlsx，文件不超过 20 MB</p>
            <span className="btn btn--primary btn--sm import-dropzone__cta">
              <Upload size={16} />
              选择 Excel 文件
            </span>
          </div>

          <div className="import-guide">
            <div className="import-guide__row">
              <span className="import-guide__label">需要的工作表</span>
              <span className="import-sheet-list">
                {REQUIRED_SHEETS.map((sheet) => (
                  <code key={sheet}>{sheet}</code>
                ))}
              </span>
            </div>
            <p>
              请保持原始模板的表头与日期写法（如 <code>1.8</code>、
              <code>7月11日</code>）。导入只会更新此浏览器中的赛季数据，不会修改你选择的
              Excel 文件。
            </p>
          </div>

          <div className="import-current">
            <span>当前赛季数据</span>
            <strong>
              {data.meta.sourceFile} · {data.meta.totalMatches} 场 · {currentPlayers} 名队员
            </strong>
          </div>
        </>
      ) : null}

      {stage === 'parsing' ? (
        <div className="import-loading" role="status" aria-live="polite">
          <span className="import-spinner" aria-hidden="true" />
          <strong>正在读取并校验数据表…</strong>
          <p>
            {fileName || '数据表.xlsx'} · 检查四张工作表、日期对齐与数字格式
          </p>
        </div>
      ) : null}

      {stage === 'error' ? (
        <>
          <div className="import-error" role="alert">
            <span className="import-error__icon">
              <TriangleAlert size={22} />
            </span>
            <div>
              <strong>这份表暂时不能导入</strong>
              <p>
                {fileName ? `「${fileName}」` : '所选文件'}存在以下问题，修正后重新选择即可。
              </p>
            </div>
          </div>
          <ul className="import-issues">
            {visibleIssues.map((issue, index) => (
              <li key={`${index}-${issue}`}>{issue}</li>
            ))}
          </ul>
          {issues.length > visibleIssues.length ? (
            <p className="import-issues__more">
              还有 {issues.length - visibleIssues.length} 个问题未显示。
            </p>
          ) : null}
          <div className="form-actions">
            <span className="form-actions__spacer" />
            <button type="button" className="btn btn--ghost" onClick={onClose}>
              取消
            </button>
            <button type="button" className="btn btn--primary" onClick={openPicker}>
              <Upload size={16} />
              重新选择文件
            </button>
          </div>
        </>
      ) : null}

      {stage === 'preview' && preview && parsedSummary ? (
        <div className="import-preview">
          <div className="import-file">
            <span className="import-file__icon">
              <FileSpreadsheet size={22} />
            </span>
            <div>
              <strong>{preview.fileName}</strong>
              <span>{formatFileSize(preview.fileSize)} · 四张工作表读取成功</span>
            </div>
            <button type="button" className="link-btn" onClick={openPicker}>
              更换文件
            </button>
          </div>

          <div className="import-pass">
            <span className="import-pass__badge">
              <Check size={14} strokeWidth={2.7} />
              结构校验通过
            </span>
            <p>
              已识别 <strong>{preview.data.meta.season} 赛季</strong>{' '}
              的 {preview.data.matches.length} 场比赛与 {preview.data.players.length} 名队员
            </p>
          </div>

          <div className="import-summary-grid">
            <div>
              <span>比赛场次</span>
              <strong>{preview.data.meta.totalMatches}</strong>
              <small>
                {deltaLabel(
                  preview.data.meta.totalMatches,
                  data.meta.totalMatches,
                  '场',
                )}
              </small>
            </div>
            <div>
              <span>导入表内球员</span>
              <strong>{preview.data.players.length}</strong>
              <small>
                {deltaLabel(preview.data.players.length, currentPlayers, '人')}
              </small>
            </div>
            <div>
              <span>球员明细覆盖</span>
              <strong>{preview.data.meta.statsMatches}</strong>
              <small>场 · 其余只导战绩与出勤</small>
            </div>
            <div>
              <span>完整比分</span>
              <strong>{preview.data.meta.completeScoreMatches}</strong>
              <small>场 · 用于场均进失球</small>
            </div>
          </div>

          <dl className="import-facts">
            <div>
              <dt>赛果</dt>
              <dd>
                {parsedSummary.wins} 胜 {parsedSummary.draws} 平 {parsedSummary.losses} 负
                {parsedSummary.unknown > 0 ? ` ${parsedSummary.unknown} 待定` : ''}
              </dd>
            </div>
            <div>
              <dt>球员进球</dt>
              <dd>{formatNumber(preview.data.meta.totalPlayerGoals)}</dd>
            </div>
            <div>
              <dt>球员助攻</dt>
              <dd>{formatNumber(preview.data.meta.totalPlayerAssists)}</dd>
            </div>
            <div>
              <dt>赛季出勤</dt>
              <dd>{formatNumber(preview.data.meta.totalAttendance)}</dd>
            </div>
          </dl>

          <div
            className={`import-season-banner ${
              isNewSeason
                ? 'import-season-banner--new'
                : isOtherExisting
                  ? 'import-season-banner--other'
                  : 'import-season-banner--same'
            }`}
          >
            <span className="import-season-banner__icon">
              {isNewSeason ? <Sparkles size={18} /> : <Info size={18} />}
            </span>
            {isNewSeason ? (
              <div>
                <strong>检测到新赛季 {incomingSeason}</strong>
                <p>
                  确认后会新建 {incomingSeason} 赛季并归档保留当前 {data.meta.season}{' '}
                  赛季，已有的 {state.seasons.length} 个赛季都不会丢失。
                  球员号码、位置与备注会按姓名延续，待开赛赛程留在旧赛季。
                </p>
              </div>
            ) : isOtherExisting && targetExisting ? (
              <div>
                <strong>导入到已有的 {incomingSeason} 赛季</strong>
                <p>
                  将覆盖 {incomingSeason} 赛季的统计并切换到它；当前 {data.meta.season}{' '}
                  赛季会原样保留。
                </p>
              </div>
            ) : (
              <div>
                <strong>更新当前 {incomingSeason} 赛季</strong>
                <p>只替换当前赛季的统计与排行，其他历史赛季不受影响。</p>
              </div>
            )}
          </div>

          <div className="import-notices">
            <div className="import-notices__head">
              <strong>校验提示</strong>
              <span>这些是原表口径提醒，不影响导入</span>
            </div>
            {preview.notices.length > 0 ? (
              <ul>
                {preview.notices.map((notice, index) => (
                  <li key={index} className={`import-notice import-notice--${notice.tone}`}>
                    {notice.tone === 'warning' ? (
                      <TriangleAlert size={16} />
                    ) : (
                      <Info size={16} />
                    )}
                    <div>
                      <strong>{notice.title}</strong>
                      <p>{notice.message}</p>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="import-notices__empty">没有发现需要特别注意的数据差异。</p>
            )}
          </div>

          <div className="import-preserve">
            <Info size={17} />
            {isNewSeason ? (
              <p>
                确认后会建立 <strong>{incomingSeason} 赛季</strong>，当前 {data.meta.season}{' '}
                赛季完整归档保留。球员资料（号码、位置、备注）按姓名延续，出战状态重置为「可出战」；
                自建队员会带入新赛季，待开赛赛程留在旧赛季。导入前会自动备份完整状态，可在「数据与设置」中撤销。
              </p>
            ) : (
              <p>
                确认后，<strong>{incomingSeason} 赛季的统计、战绩、排行与出勤</strong>
                会按新表刷新；该赛季手动添加的队员、待开赛赛程与球员资料修改会尽量保留（按球员姓名匹配），其他赛季不受影响。
                导入前会自动备份完整状态，可在「数据与设置」中撤销。
              </p>
            )}
          </div>

          <div className="form-actions import-footer">
            <span className="import-footer__source">
              当前：{data.meta.season} 赛季 · {data.meta.sourceFile} ·{' '}
              {formatNumber(data.meta.totalMatches)} 场 · 共 {state.seasons.length} 个赛季
            </span>
            <span className="form-actions__spacer" />
            <button type="button" className="btn btn--ghost" onClick={onClose}>
              取消
            </button>
            <button type="button" className="btn btn--primary" onClick={handleConfirm}>
              <Upload size={17} />
              {isNewSeason ? `创建 ${incomingSeason} 赛季并导入` : '确认覆盖并更新'}
            </button>
          </div>
        </div>
      ) : null}
    </Modal>
  )
}
