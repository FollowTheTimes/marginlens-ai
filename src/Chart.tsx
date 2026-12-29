import { useEffect, useRef } from 'react'
import * as echarts from 'echarts/core'
import { BarChart, LineChart, CustomChart, type CustomSeriesOption } from 'echarts/charts'
import { TooltipComponent, GridComponent, LegendComponent } from 'echarts/components'
import { SVGRenderer } from 'echarts/renderers'
import {
  catalog,
  compare,
  periodRows,
  choices,
  summarize,
  daily,
  fmt,
  sign,
  units,
  type Metric,
  type Dim,
  type Order,
  type Plan,
} from './data'

echarts.use([
  CustomChart,
  BarChart,
  LineChart,
  TooltipComponent,
  GridComponent,
  LegendComponent,
  SVGRenderer,
])
const dark = '#292824',
  red = '#dc462a',
  green = '#267563'
export type ChartMode = 'bridge' | 'trend' | 'rank'
export function Spark({ values, color }: { values: number[]; color: string }) {
  const low = Math.min(...values),
    high = Math.max(...values)
  const path = values.map((v, i) => [
    (i * 92) / (values.length - 1),
    28 - ((v - low) / (high - low || 1)) * 24,
  ])
  return (
    <svg
      className="spark"
      width="94"
      height="35"
      viewBox="-2 0 98 34"
      role="img"
      aria-label="近两周走势"
    >
      <path d={'M0 32L' + path.join('L') + 'L92 32Z'} fill={color} opacity=".07" />
      <polyline
        points={path.join(' ')}
        stroke={color}
        fill="none"
        strokeWidth="1.5"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <circle cx="92" cy={path.at(-1)![1]} r="2.4" fill={color} />
    </svg>
  )
}
export function Chart({
  mode,
  metric,
  rows,
  group,
  onPoint,
  ranking,
}: {
  ranking?: Plan
  mode: ChartMode
  metric: Metric
  group: Dim
  rows: Order[]
  onPoint: (s: string) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const click = useRef(onPoint)
  click.current = onPoint
  useEffect(() => {
    if (!ref.current) return
    const chart = echarts.init(ref.current, undefined, { renderer: 'svg' })
    const small = ref.current.clientWidth < 515
    const xStyle = {
      axisLine: { lineStyle: { color: '#d7d7ce' } },
      axisTick: { show: false },
      axisLabel: { color: '#62625b', fontSize: small ? 10 : 12, interval: 0, margin: 13 },
    }
    const yStyle = {
      axisLabel: {
        color: '#85837d',
        fontSize: 10,
        formatter: (v: number) => (Math.abs(v) >= 1000 ? fmt(v / 1000, 1) + 'k' : fmt(v, 1)),
      },
      splitLine: { lineStyle: { color: '#e3e1da', type: 'dashed' } },
    }
    const common = {
      animationDuration: 480,
      grid: { top: 25, bottom: 35, left: small ? 32 : 47, right: 13 },
      textStyle: { fontFamily: '"Inter Variable","Microsoft YaHei",sans-serif' },
      tooltip: {
        confine: true,
        backgroundColor: '#24251f',
        borderWidth: 0,
        padding: 12,
        textStyle: { fontSize: 12, color: '#fff' },
      },
    }
    if (mode === 'bridge') {
      const [a, b] = compare(rows)
      const values = [a.profit, b.gross - a.gross, a.discount - b.discount, a.cost - b.cost, b.profit]
      const labels = ['上周毛利', '标价增量', '优惠变化', '成本变化', '本周毛利']
      const starts = [0, a.profit, a.profit + values[1], a.profit + values[1] + values[2], 0]
      const ends = values.map((v, i) => v + starts[i])
      const renderItem: NonNullable<CustomSeriesOption['renderItem']> = (par, api) => {
        const i = par.dataIndex
        const [x, y] = api.coord!([i, starts[i]]),
          end = api.coord!([i, ends[i]])[1]
        const col = Math.abs(api.coord!([1, 0])[0] - api.coord!([0, 0])[0])
        const width = Math.min(col * 0.56, 89)
        const total = i === 0 || i === 4
        const color = total ? dark : values[i] < 0 ? red : green
        return {
          type: 'group',
          children: [
            {
              type: 'line',
              shape: { x1: x + width / 2, y1: end, x2: x + col - width / 2, y2: end },
              style: { stroke: i === 4 ? 'transparent' : '#aaa89f', lineDash: [4, 4] },
            },
            {
              type: 'rect',
              shape: {
                x: x - width / 2,
                y: Math.min(end, y),
                width,
                height: Math.max(1, Math.abs(end - y)),
                r: [2, 2, 1, 1],
              },
              style: { fill: color },
            },
            {
              type: 'text',
              style: {
                text: total ? fmt(values[i], small ? 0 : 2) : sign(values[i], small ? 0 : 2),
                x,
                y: Math.min(end, y) - 11,
                fill: color,
                align: 'center',
                verticalAlign: 'middle',
                font: '600 ' + (small ? '10' : '12') + 'px "Inter Variable",sans-serif',
              },
            },
          ],
        }
      }
      chart.setOption({
        ...common,
        xAxis: { ...xStyle, type: 'category', data: labels },
        yAxis: {
          ...yStyle,
          type: 'value',
          max: Math.ceil((Math.max(...ends, 1) * 1.13) / 100) * 100,
          min: Math.min(0, ...ends),
          splitNumber: 4,
        },
        series: [
          {
            type: 'custom',
            renderItem,
            encode: { x: 0, y: 1 },
            data: ends.map((v, i) => [i, v]),
            tooltip: {
              formatter: (p: { dataIndex: number }) =>
                labels[p.dataIndex] + '　¥' + fmt(values[p.dataIndex]),
            },
          },
        ],
      })
    } else if (mode === 'trend') {
      chart.setOption({
        ...common,
        grid: { ...common.grid, top: 37 },
        legend: { right: 10, top: 0, itemWidth: 18, itemHeight: 7, textStyle: { color: '#686762' } },
        xAxis: {
          ...xStyle,
          type: 'category',
          boundaryGap: true,
          data: ['周一', '周二', '周三', '周四', '周五', '周六', '周日'],
        },
        yAxis: { ...yStyle, type: 'value', scale: true, splitNumber: 4 },
        tooltip: { ...common.tooltip, trigger: 'axis', valueFormatter: (v: number) => units(v, metric) },
        series: [0, 1].map((i) => ({
          type: 'line',
          data: daily(rows, i, metric),
          name: i ? '本周' : '上周',
          symbol: 'circle',
          symbolSize: i ? 7 : 4,
          smooth: 0.25,
          itemStyle: { color: i ? red : '#a7a8a2' },
          lineStyle: { width: i ? 2.7 : 1.8, type: i ? 'solid' : 'dashed' },
          areaStyle: i
            ? {
                color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                  { offset: 0, color: '#ef654332' },
                  { offset: 1, color: '#ec6c4400' },
                ]),
              }
            : undefined,
        })),
      })
    } else {
      const now = periodRows(rows, ranking?.period === 'previous' ? 0 : 1)
      const bars = choices(group, now)
        .map((name) => ({ name, value: summarize(now.filter((r) => r[group] === name))[metric] }))
        .sort((a, b) => (ranking?.ascending ? a.value - b.value : b.value - a.value))
        .slice(0, small ? 5 : 7)
      chart.setOption({
        ...common,
        grid: { left: small ? 78 : 92, right: 88, bottom: 8, top: 6 },
        xAxis: { type: 'value', show: false },
        yAxis: {
          ...xStyle,
          type: 'category',
          data: bars.map((b) => b.name),
          inverse: true,
          axisLine: { show: false },
        },
        tooltip: { ...common.tooltip, valueFormatter: (n: number) => units(n, metric) },
        series: [
          {
            type: 'bar',
            barMaxWidth: 19,
            label: {
              position: 'right',
              show: true,
              color: dark,
              formatter: (p: { value: number }) => units(p.value, metric),
              fontSize: 11,
            },
            data: bars.map((b, i) => ({
              ...b,
              itemStyle: { color: i === 0 ? red : '#4b5d57', borderRadius: 2 },
            })),
          },
        ],
      })
    }
    chart.on('click', (event) => click.current(String(event.name || event.dataIndex)))
    const observer = new ResizeObserver(() => chart.resize())
    observer.observe(ref.current)
    return () => {
      observer.disconnect()
      chart.dispose()
    }
  }, [rows, mode, metric, group, ranking])
  return (
    <div
      ref={ref}
      className="plot"
      role="img"
      aria-label={mode === 'bridge' ? '上周到本周毛利贡献瀑布图' : catalog[metric].name + '经营图表'}
    />
  )
}
