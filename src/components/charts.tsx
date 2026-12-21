import { useEffect, useMemo, useState } from 'react'
import type { RawMatch } from '../types'
import {
  getMonthlyAttendance,
  getMonthlyPerformance,
  getRecentPerformance,
  type MonthAttendancePoint,
} from '../lib/analytics'
import { formatOne } from '../lib/format'

/* ----------------------- Goals: grouped bar chart ---------------------- */

export type PerformanceMode = 'monthly' | 'recent'

interface ChartPoint {
  key: string
  label: string
  title: string
  goalsFor: number
  goalsAgainst: number
}

function niceCeil(value: number): number {
  if (value <= 5) return 5
  if (value <= 10) return 10
  return Math.ceil(value / 5) * 5
}

export function PerformanceChart({
  matches,
  mode,
}: {
  matches: RawMatch[]
  mode: PerformanceMode
}) {
  const points = useMemo<ChartPoint[]>(() => {
    if (mode === 'monthly') {
      return getMonthlyPerformance(matches).map((item) => ({
        key: String(item.month),
        label: item.label,
        title: `${item.label} · ${item.played} 场`,
        goalsFor: item.goalsForAvg,
        goalsAgainst: item.goalsAgainstAvg,
      }))
    }
    return getRecentPerformance(matches, 10).map((item) => ({
      key: item.matchId,
      label: item.label,
      title: `${item.label} · 对阵 ${item.opponent}`,
      goalsFor: item.goalsFor,
      goalsAgainst: item.goalsAgainst,
    }))
  }, [matches, mode])

  const maxValue = Math.max(
    1,
    ...points.flatMap((point) => [point.goalsFor, point.goalsAgainst]),
  )
  const yMax = niceCeil(maxValue)
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((ratio) => ({
    ratio,
    value: yMax * ratio,
  }))

  if (points.length === 0) {
    return <div className="chart-empty">暂无可展示的完整比分</div>
  }

  return (
    <div
      className="trend-chart"
      role="img"
      aria-label={
        mode === 'monthly'
          ? '各月场均进球与场均失球对比柱状图'
          : '最近十场比赛进球与失球对比柱状图'
      }
    >
      <div className="trend-chart__y" aria-hidden="true">
        {ticks.map((tick) => (
          <span key={tick.ratio} style={{ bottom: `${tick.ratio * 100}%` }}>
            {formatOne(tick.value)}
          </span>
        ))}
      </div>
      <div className="trend-chart__main">
        <div className="trend-chart__canvas">
          <div className="trend-chart__grid" aria-hidden="true">
            {ticks.map((tick) => (
              <i key={tick.ratio} style={{ bottom: `${tick.ratio * 100}%` }} />
            ))}
          </div>
          <div className="trend-chart__groups">
            {points.map((point) => (
              <div
                key={point.key}
                className="trend-group"
                tabIndex={0}
                aria-label={`${point.title}，进 ${formatOne(point.goalsFor)} 球，失 ${formatOne(point.goalsAgainst)} 球`}
              >
                <span
                  className="trend-bar trend-bar--for"
                  style={{ height: `${Math.max(1.5, (point.goalsFor / yMax) * 100)}%` }}
                >
                  <span className="chart-tip">
                    <strong>{point.title}</strong>
                    <span>
                      <i className="legend-dot legend-dot--for" />
                      进球 {formatOne(point.goalsFor)}
                    </span>
                    <span>
                      <i className="legend-dot legend-dot--against" />
                      失球 {formatOne(point.goalsAgainst)}
                    </span>
                  </span>
                </span>
                <span
                  className="trend-bar trend-bar--against"
                  style={{
                    height: `${Math.max(1.5, (point.goalsAgainst / yMax) * 100)}%`,
                  }}
                />
              </div>
            ))}
          </div>
        </div>
        <div className="trend-chart__x" aria-hidden="true">
          {points.map((point) => (
            <span key={point.key}>{point.label}</span>
          ))}
        </div>
      </div>
    </div>
  )
}

/* ------------------------- Attendance line chart ------------------------ */

function smoothPath(
  points: { x: number; y: number }[],
  tension = 0.2,
): string {
  if (points.length === 0) return ''
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`
  const line = [`M ${points[0].x} ${points[0].y}`]
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[i - 1] ?? points[i]
    const p1 = points[i]
    const p2 = points[i + 1]
    const p3 = points[i + 2] ?? p2
    const cp1x = p1.x + (p2.x - p0.x) * tension
    const cp1y = p1.y + (p2.y - p0.y) * tension
    const cp2x = p2.x - (p3.x - p1.x) * tension
    const cp2y = p2.y - (p3.y - p1.y) * tension
    line.push(
      `C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
    )
  }
  return line.join(' ')
}

function AttendanceTooltip({
  point,
  x,
  chartWidth,
  top,
  compact,
}: {
  point: MonthAttendancePoint
  x: number
  chartWidth: number
  top: number
  compact: boolean
}) {
  const width = compact ? 154 : 176
  const height = compact ? 46 : 50
  const left = Math.min(Math.max(x - width / 2, 8), chartWidth - width - 8)
  return (
    <g className="line-tip" transform={`translate(${left}, ${top})`} pointerEvents="none">
      <rect width={width} height={height} rx={10} />
      <text x={12} y={compact ? 17 : 19} className="line-tip__title">
        {point.label} · {point.matches} 场
      </text>
      <text x={12} y={compact ? 35 : 38} className="line-tip__value">
        场均出勤 {formatOne(point.average)} 人次
      </text>
    </g>
  )
}

function useCompactChart(): boolean {
  const [compact, setCompact] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(max-width: 680px)').matches,
  )
  useEffect(() => {
    const query = window.matchMedia('(max-width: 680px)')
    const update = () => setCompact(query.matches)
    update()
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])
  return compact
}

export function AttendanceChart({ matches }: { matches: RawMatch[] }) {
  const points = useMemo(() => getMonthlyAttendance(matches), [matches])
  const [activeIndex, setActiveIndex] = useState<number | null>(null)
  const compact = useCompactChart()

  if (points.length === 0) {
    return <div className="chart-empty">暂无出勤数据</div>
  }

  const width = compact ? 360 : 760
  const height = compact ? 254 : 270
  const padding = compact
    ? { top: 58, right: 12, bottom: 34, left: 34 }
    : { top: 62, right: 24, bottom: 38, left: 42 }
  const plotWidth = width - padding.left - padding.right
  const plotHeight = height - padding.top - padding.bottom
  const maxValue = Math.max(...points.map((p) => p.average), 1)
  const yMax = Math.max(4, Math.ceil((maxValue + 1) / 2) * 2)
  const plotPoints = points.map((point, index) => ({
    x:
      padding.left +
      (points.length === 1 ? plotWidth / 2 : (index / (points.length - 1)) * plotWidth),
    y: padding.top + plotHeight - (point.average / yMax) * plotHeight,
  }))
  const linePath = smoothPath(plotPoints)
  const areaPath =
    plotPoints.length > 0
      ? `${linePath} L ${plotPoints[plotPoints.length - 1].x.toFixed(2)} ${padding.top + plotHeight} L ${plotPoints[0].x.toFixed(2)} ${padding.top + plotHeight} Z`
      : ''
  const ticks = [0, 0.25, 0.5, 0.75, 1]
  const active = activeIndex !== null ? points[activeIndex] : null

  return (
    <div className="line-chart">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="各月场均出勤人次折线图"
        onMouseLeave={() => setActiveIndex(null)}
      >
        <defs>
          <linearGradient id="attendance-area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#9ad436" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#9ad436" stopOpacity="0" />
          </linearGradient>
        </defs>
        {ticks.map((ratio) => {
          const y = padding.top + plotHeight - ratio * plotHeight
          return (
            <g key={ratio}>
              <line
                x1={padding.left}
                x2={width - padding.right}
                y1={y}
                y2={y}
                className="line-grid"
              />
              <text
                x={padding.left - 8}
                y={y + 4}
                textAnchor="end"
                className="line-axis line-axis--y"
              >
                {formatOne(yMax * ratio)}
              </text>
            </g>
          )
        })}
        <path d={areaPath} fill="url(#attendance-area)" />
        <path d={linePath} className="line-path" />
        {points.map((point, index) => {
          const position = plotPoints[index]
          const isActive = activeIndex === index
          return (
            <g key={point.month}>
              {isActive ? (
                <line
                  x1={position.x}
                  x2={position.x}
                  y1={padding.top - 4}
                  y2={padding.top + plotHeight}
                  className="line-cursor"
                />
              ) : null}
              <text
                x={position.x}
                y={height - 12}
                textAnchor="middle"
                className="line-axis line-axis--x"
              >
                {point.label}
              </text>
              <circle
                cx={position.x}
                cy={position.y}
                r={isActive ? 6.5 : 4.5}
                className={`line-dot ${isActive ? 'is-active' : ''}`}
              />
              {isActive ? (
                <circle
                  cx={position.x}
                  cy={position.y}
                  r={11}
                  className="line-dot-ring"
                />
              ) : null}
              <circle
                cx={position.x}
                cy={position.y}
                r={18}
                fill="transparent"
                tabIndex={0}
                role="button"
                aria-label={`${point.label}，${point.matches} 场，场均出勤 ${formatOne(point.average)} 人次`}
                onMouseEnter={() => setActiveIndex(index)}
                onFocus={() => setActiveIndex(index)}
                onBlur={() => setActiveIndex(null)}
                onClick={() => setActiveIndex(index)}
                className="line-hit"
              />
            </g>
          )
        })}
        {active && activeIndex !== null ? (
          <AttendanceTooltip
            point={active}
            x={plotPoints[activeIndex].x}
            chartWidth={width}
            top={compact ? 4 : 2}
            compact={compact}
          />
        ) : null}
      </svg>
      <p className="line-chart__hint">
        <span className="line-chart__pulse" aria-hidden="true" />
        {compact ? '点击数据点查看当月场均出勤' : '悬停或聚焦数据点查看当月场均出勤'}
      </p>
    </div>
  )
}

/* ------------------------------ Win ring ------------------------------ */

export function WinRateRing({
  rate,
  size = 148,
}: {
  rate: number
  size?: number
}) {
  const radius = 54
  const circumference = 2 * Math.PI * radius
  const clamped = Math.max(0, Math.min(100, rate))
  const dash = (clamped / 100) * circumference
  return (
    <div className="win-ring" style={{ width: size, height: size }}>
      <svg viewBox="0 0 128 128" aria-hidden="true">
        <circle cx="64" cy="64" r={radius} className="win-ring__track" />
        <circle
          cx="64"
          cy="64"
          r={radius}
          className="win-ring__value"
          strokeDasharray={`${dash} ${circumference - dash}`}
          transform="rotate(-90 64 64)"
        />
      </svg>
      <div className="win-ring__label">
        <strong>{rate.toFixed(0)}%</strong>
        <span>胜率</span>
      </div>
    </div>
  )
}
