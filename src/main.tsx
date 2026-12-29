import { useState, useMemo, useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  ArrowUp,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  CodeXml,
  Database,
  Download,
  Filter,
  LoaderCircle,
  Maximize2,
  RotateCcw,
  Sparkle,
  TableProperties,
} from 'lucide-react'
import { motion } from 'motion/react'
import { Connectivity, Sheet, exportFile, live, request } from './ui'
import {
  type Metric,
  type Dim,
  type Filters,
  type Answer,
  catalog,
  dimensions,
  dims,
  daily,
  compare,
  filtered,
  choices,
  units,
  periodRows,
  money,
  growth,
  sign,
  fmt,
  interpret,
  forecast,
  headline,
  basePlan,
  queryOf,
  exportSummary,
} from './data'
import { Chart, Spark, type ChartMode } from './Chart'
import '@fontsource-variable/fraunces/index.css'
import './style.css'

const examples = ['哪家门店毛利最高？', '按品类分析销售额', '本周每天的销售趋势', '华南库存是多少？']
const tabs = ['经营概览', '智能问数', '决策模拟', '分析报告']
const graphs: Record<ChartMode, string> = { bridge: '毛利拆解', trend: '销售趋势', rank: '门店排行' }
const kpis: Metric[] = ['sales', 'profit', 'rate', 'average']
const linkNames = ['上周毛利', '标价增量', '优惠变化', '成本变化', '本周毛利']
function App() {
  const [filters, setFilters] = useState<Filters>({}),
    [metric, metricTo] = useState<Metric>('sales'),
    [group, groupBy] = useState<Dim>('store')
  const [mode, chart] = useState<ChartMode>('bridge'),
    [tab, setTab] = useState(0),
    [modal, show] = useState('')
  const [coupon, cut] = useState(0),
    [rate, reduce] = useState(0)
  const [question, edit] = useState(''),
    [asked, setAsked] = useState(headline),
    [answer, setAnswer] = useState<Answer>(),
    [busy, wait] = useState(false),
    [error, warn] = useState('')
  const [detail, setDetail] = useState(''),
    [currentPage, turn] = useState(0),
    [ready, mark] = useState(live)
  const [draft, setDraft] = useState<Filters>({})
  const input = useRef<HTMLInputElement>(null),
    sim = useRef<HTMLElement>(null),
    assistant = useRef<HTMLElement>(null)
  const rows = useMemo(() => filtered(filters), [filters])
  const [prior, now] = useMemo(() => compare(rows), [rows])
  const projected = forecast(now, coupon, rate)
  const scope = Object.values(filters).join(' · ') || '全部门店'
  const prompt = answer ? asked : Object.keys(filters).length ? '本周毛利为什么变化？' : headline
  const viewPlan = answer?.plan ?? { ...basePlan, filters }
  const sql = answer ?? queryOf(viewPlan)
  const range = periodRows(rows, 1)
  const diff = now.profit - prior.profit
  const applyFilter = (scope: Filters) => {
    setFilters(scope)
    setAnswer(undefined)
    setAsked(headline)
    warn('')
    edit('')
    cut(0)
    reduce(0)
  }
  const drill = (key: Dim, s: string) => {
    if (key === 'store') groupBy('category')
    if (key === 'region') groupBy('store')
    if (key === 'category') groupBy('product')
    applyFilter({ ...filters, [key]: s })
    chart('bridge')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  const reset = () => {
    applyFilter({})
    groupBy('store')
    metricTo('sales')
    chart('bridge')
    setTab(0)
    show('')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  const close = () => {
    show('')
    if (tab === 3) setTab(0)
  }
  useEffect(() => {
    if (!live) {
      const timer = setTimeout(
        () =>
          import('./duck')
            .then((m) => m.warm())
            .then(() => mark(true))
            .catch(() => mark(false)),
        350,
      )
      return () => clearTimeout(timer)
    }
  }, [])
  async function ask(raw: string) {
    const q = raw.trim()
    if (!q || busy) return
    wait(true)
    warn('')
    setTab(1)
    try {
      const data = live
        ? await request<Answer>('analyze', { q, filters, previous: answer ? asked : '' })
        : await (await import('./duck')).query(interpret(q, filters, answer?.plan))
      const p = data.plan
      if (!data.rows.length) throw new Error('没有匹配的数据，请调整筛选')
      setFilters(p.filters)
      setAnswer(data)
      setAsked(q)
      mark(true)
      edit('')
      cut(0)
      reduce(0)
      if (p.group !== 'all') groupBy(p.group)
      metricTo(p.metric)
      chart(
        p.action === 'bridge'
          ? 'bridge'
          : p.action === 'trend'
            ? 'trend'
            : p.group !== 'all' || p.metric === 'stock'
              ? 'rank'
              : 'trend',
      )
    } catch (e) {
      edit(q)
      warn(
        e instanceof Error && /[\u4e00-\u9fff]/.test(e.message)
          ? e.message
          : '未能完成查询，请检查网络和服务后重试。',
      )
    } finally {
      wait(false)
    }
  }
  function navigate(i: number) {
    setTab(i)
    if (i === 0) {
      window.scrollTo({ top: 0, behavior: 'smooth' })
      chart('bridge')
    }
    if (i === 1) {
      assistant.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      input.current?.focus({ preventScroll: true })
    }
    if (i === 2) sim.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    if (i === 3) show('report')
  }
  function pickMode(m: ChartMode) {
    chart(m)
    if (m === 'trend') metricTo('sales')
    if (m === 'rank') {
      groupBy('store')
      metricTo('profit')
    }
  }
  function openData(filter = '交易明细') {
    setDetail(filter)
    turn(0)
    show('orders')
  }
  const selectedOrders = (detail === '上周毛利' ? periodRows(rows, 0) : range).filter(
    (r) => detail !== '活动订单' || r.eligible,
  )
  const ranking = answer?.plan.group === group && answer.plan.metric === metric ? answer.plan : undefined
  const sorted = choices(group, range)
    .map((name) => {
      const [a, b] = compare(rows.filter((r) => r[group] === name))
      return { name, a, b }
    })
    .sort((a, b) => b.b[metric] - a.b[metric])
  const losses = choices('store', range)
    .map((name) => {
      const [a, b] = compare(rows.filter((o) => o.store === name))
      return { name, delta: b.profit - a.profit }
    })
    .sort((a, b) => a.delta - b.delta)
  const statement = exportSummary(rows, filters, coupon, rate, answer)
  const viewLabel =
    mode === 'bridge'
      ? '毛利变动归因'
      : mode === 'rank'
        ? (ranking?.period === 'previous' ? '上周' : '本周') +
          dimensions[group] +
          catalog[metric].name +
          '排行'
        : catalog[metric].name + '周趋势'
  const chartClick = (name: string) => {
    if (mode === 'rank') {
      drill(group, name)
      return
    }
    openData(mode === 'bridge' ? (linkNames[Number(name)] ?? name) : '交易明细')
  }
  const exportReport = () => exportFile('MarginLens-经营周报-2026W48.md', statement)
  return (
    <>
      <Connectivity />
      <header className="top">
        <div className="wrap mast">
          <button className="brand" aria-label="回到概览" onClick={reset}>
            <img src="./mark.svg" />
            <strong>MarginLens</strong>
            <span>利镜</span>
          </button>
          <nav>
            {tabs.map((name, i) => (
              <button key={i} className={tab === i ? 'chosen' : ''} onClick={() => navigate(i)}>
                {name}
              </button>
            ))}
          </nav>
          <div className="ops">
            <button onClick={() => show('help')} className="badge">
              <i />
              {live ? '本机 AI' : '演示模式'}
            </button>
            <button aria-label="重置演示" title="重置演示" disabled={busy} onClick={reset}>
              <RotateCcw size={16} />
            </button>
            <button aria-label="使用指南" onClick={() => show('help')}>
              <CircleHelp size={17} />
            </button>
          </div>
        </div>
      </header>
      <main className="wrap">
        <div className="titleline">
          <div className="headline">
            <h1>经营周报</h1>
            <span className="issue">W48</span>
            <span className="date">
              <CalendarDays size={15} />
              2026.11.23 — 11.29
            </span>
          </div>
          <div className="filters">
            <button
              className={'button ' + (Object.keys(filters).length ? 'accented' : '')}
              disabled={busy}
              onClick={() => {
                setDraft(filters)
                show('filters')
              }}
            >
              <Filter size={15} />
              {scope}
              <ChevronDown size={14} />
            </button>
            <button className="button black" onClick={() => show('report')}>
              <Download size={15} />
              导出周报
            </button>
          </div>
        </div>
        <section className="figures">
          {kpis.map((key) => {
            const change = key === 'rate' ? now.rate - prior.rate : growth(now[key], prior[key])
            const color = change >= 0 ? '#267563' : '#d74226',
              Trend = change >= 0 ? ArrowUpRight : ArrowDownRight
            return (
              <button
                key={key}
                className="kpi"
                onClick={() => {
                  metricTo(key)
                  chart(key === 'profit' ? 'bridge' : 'trend')
                }}
              >
                <span>
                  {catalog[key].name}
                  <ArrowUpRight size={13} />
                </span>
                <div>
                  <b>
                    {key !== 'rate' && <em>¥</em>}
                    {key === 'rate' || key === 'average' ? now[key].toFixed(2) : fmt(now[key])}
                    {key === 'rate' && <em>%</em>}
                  </b>
                  <Spark values={[...daily(rows, 0, key), ...daily(rows, 1, key)]} color={color} />
                </div>
                <small>
                  <strong style={{ color }}>
                    <Trend size={14} />
                    {Math.abs(change).toFixed(key === 'rate' ? 2 : 1)}
                    {key === 'rate' ? ' 个百分点' : '%'}
                  </strong>
                  较上周
                </small>
              </button>
            )
          })}
        </section>
        <div className="overview">
          <div className="chartcol">
            <div className="plothead">
              <div>
                <div className="eyebrow">
                  <i /> PERFORMANCE
                </div>
                <h2>{viewLabel}</h2>
              </div>
              <div className="switch">
                {(Object.keys(graphs) as ChartMode[]).map((k) => (
                  <button key={k} className={mode === k ? 'sel' : ''} onClick={() => pickMode(k)}>
                    {k === mode && mode !== 'bridge'
                      ? mode === 'trend'
                        ? catalog[metric].name + '趋势'
                        : dimensions[group] + '排行'
                      : graphs[k]}
                  </button>
                ))}
              </div>
            </div>
            <div className="graphmeta">
              <span>{mode === 'bridge' ? '单位 · 元' : '单位 · ' + catalog[metric].unit}</span>
              {mode === 'bridge' && (
                <>
                  <span>
                    <i />
                    贡献增加
                  </span>
                  <span>
                    <i className="neg" />
                    贡献减少
                  </span>
                </>
              )}
              <button aria-label="展开图表" title="展开图表" onClick={() => show('graph')}>
                <Maximize2 size={15} />
              </button>
            </div>
            <Chart
              mode={mode}
              ranking={ranking}
              rows={rows}
              metric={metric}
              group={group}
              onPoint={chartClick}
            />
            <div className="graphbase">
              <button onClick={() => openData()}>
                <TableProperties size={15} />
                {fmt(range.length)} 笔交易明细
                <ChevronRight size={13} />
              </button>
              <button onClick={() => show('metrics')}>
                指标口径
                <CircleHelp size={13} />
              </button>
            </div>
          </div>
          <aside ref={assistant} className="analyst">
            <div className="analysttop">
              <span className="aiburst">
                <Sparkle fill="currentColor" size={21} />
              </span>
              <b>AI 经营分析师</b>
              <button title="查看 SQL 和计算过程" onClick={() => show('sql')}>
                <CodeXml size={15} /> SQL
              </button>
            </div>
            <div className="insight" aria-live="polite">
              {busy ? (
                <div className="wait">
                  <LoaderCircle size={20} />
                  正在查询并核对交易数据…
                </div>
              ) : (
                <>
                  <button className="question" onClick={() => ask(prompt)}>
                    {prompt}
                    <ArrowUpRight size={16} />
                  </button>
                  {answer ? (
                    <>
                      <p>{answer.text.replace(/\*\*/g, '')}</p>
                      <button className="inline" onClick={() => show('sql')}>
                        查看 {answer.rows.length} 条结果及依据
                        <ArrowRight size={14} />
                      </button>
                    </>
                  ) : (
                    <>
                      <p>
                        本周销售额{now.sales >= prior.sales ? '上升' : '下降'}{' '}
                        <b>{Math.abs(growth(now.sales, prior.sales)).toFixed(1)}%</b>，毛利
                        {diff < 0 ? '减少' : '增加'} <b className="red">{money(Math.abs(diff))}</b>
                        。标价总额的变化为 {sign(now.gross - prior.gross)} 元。
                      </p>
                      <div className="breakdown">
                        <button onClick={() => openData('活动订单')}>
                          <span>
                            <i />
                            优惠变化的影响
                          </span>
                          <b>{sign(prior.discount - now.discount)} 元</b>
                        </button>
                        <button onClick={() => openData('成本变化')}>
                          <span>
                            <i />
                            成本变化的影响
                          </span>
                          <b>{sign(prior.cost - now.cost)} 元</b>
                        </button>
                      </div>
                      <button className="inline" onClick={() => navigate(2)}>
                        试算减少每单优惠的影响 <ArrowRight size={15} />
                      </button>
                    </>
                  )}
                </>
              )}
            </div>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <div className="askbox">
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  ask(question || prompt)
                }}
              >
                <input
                  ref={input}
                  aria-label="经营问题"
                  value={question}
                  maxLength={400}
                  onChange={(e) => edit(e.target.value)}
                  placeholder="向我提问，探索经营数据…"
                />
                <button aria-label="运行分析" disabled={busy}>
                  <ArrowUp size={17} />
                </button>
              </form>
              <div className="quick">
                <button onClick={() => show('queries')}>
                  示例问题 <ChevronDown size={13} />
                </button>
                <span>
                  <Database size={12} />
                  {live ? '千问 · DuckDB' : ready ? 'DuckDB-Wasm' : '浏览器计算'}
                </span>
              </div>
            </div>
          </aside>
        </div>
        <section ref={sim} className="simulator" id="simulation">
          <div className="simhead">
            <div className="eyebrow">
              <i /> WHAT IF
            </div>
            <h2>决策模拟器</h2>
            <button onClick={() => openData('活动订单')}>
              {fmt(now.promo)} 笔活动订单 <ChevronRight size={13} />
            </button>
          </div>
          <div className="sliders">
            <label>
              <span>
                每单优惠减少<b>¥{coupon.toFixed(1)}</b>
              </span>
              <input
                type="range"
                aria-label="每单优惠减少"
                min={0}
                max={4}
                step={0.5}
                value={coupon}
                style={{ backgroundSize: (coupon / 4) * 100 + '% 100%' }}
                onChange={(e) => cut(+e.target.value)}
              />
            </label>
            <label>
              <span>
                商品成本降低<b>{rate.toFixed(1)}%</b>
              </span>
              <input
                type="range"
                aria-label="商品成本降低"
                min={0}
                max={10}
                step={0.5}
                value={rate}
                style={{ backgroundSize: rate * 10 + '% 100%' }}
                onChange={(e) => reduce(+e.target.value)}
              />
            </label>
            <small>假设销量、商品结构不变，仅作敏感性分析。</small>
          </div>
          <div className="forecast">
            <div>
              预计毛利{' '}
              <button
                title="重置参数"
                aria-label="重置参数"
                onClick={() => {
                  cut(0)
                  reduce(0)
                }}
              >
                <RotateCcw size={13} />
              </button>
            </div>
            <motion.b
              key={projected.profit}
              initial={{ opacity: 0.65, y: 3 }}
              animate={{ opacity: 1, y: 0 }}
            >
              {money(projected.profit)}
            </motion.b>
            <span>
              {projected.improvement ? '较当前增加 ' + money(projected.improvement) : '拖动滑块查看变化'}
            </span>
          </div>
          <button
            className="try"
            onClick={() => {
              cut(2)
              reduce(0)
            }}
          >
            试算减 ¥2 <ArrowUpRight size={15} />
          </button>
        </section>
        <section className="distribution">
          <div className="plothead">
            <div>
              <div className="eyebrow">
                <i /> BREAKDOWN
              </div>
              <h2>经营明细</h2>
            </div>
            <div className="switch">
              {dims.map((k) => (
                <button key={k} onClick={() => groupBy(k)} className={group === k ? 'sel' : ''}>
                  {dimensions[k]}
                </button>
              ))}
            </div>
          </div>
          {losses[0]?.delta < 0 && (
            <button className="anomaly" onClick={() => drill('store', losses[0].name)}>
              <span>异常提示</span>
              {losses[0].name}毛利减少 {money(-losses[0].delta)}，为所选范围内最大降额。
              <ArrowUpRight size={14} />
            </button>
          )}
          <p className="swipeHint">左右滑动查看全部指标</p>
          <div className="scrolltable" tabIndex={0} aria-label="经营明细表">
            <table>
              <thead>
                <tr>
                  <th>{dimensions[group]} / 点击下钻</th>
                  <th>销售额</th>
                  <th>毛利</th>
                  <th>毛利环比</th>
                  <th>毛利率</th>
                  <th>活动订单</th>
                  <th>库存</th>
                </tr>
              </thead>
              <tbody>
                {sorted.map(({ name, a, b }) => (
                  <tr key={name}>
                    <td>
                      <button onClick={() => drill(group, name)}>
                        {name}
                        <ArrowUpRight size={13} />
                      </button>
                    </td>
                    <td>{money(b.sales)}</td>
                    <td>{money(b.profit)}</td>
                    <td className={b.profit < a.profit ? 'red' : 'green'}>
                      {sign(growth(b.profit, a.profit), 1)}%
                    </td>
                    <td>{fmt(b.rate)}%</td>
                    <td>{b.promo}</td>
                    <td>{b.stock}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <footer>
          MarginLens · 模拟零售数据，分析结果仅供演示{' '}
          <button onClick={reset}>
            重置演示 <RotateCcw size={13} />
          </button>
        </footer>
      </main>

      {modal === 'filters' && (
        <Sheet title="筛选交易范围" onClose={close}>
          <div className="selectors">
            {dims.map((key) => {
              const base =
                key === 'store'
                  ? { region: draft.region }
                  : key === 'product'
                    ? { category: draft.category }
                    : {}
              return (
                <label key={key}>
                  {dimensions[key]}
                  <select
                    aria-label={dimensions[key]}
                    value={draft[key] ?? ''}
                    onChange={(e) => {
                      const patch = { ...draft }
                      if (key === 'region') delete patch.store
                      if (key === 'category') delete patch.product
                      if (e.target.value) patch[key] = e.target.value
                      else delete patch[key]
                      setDraft(patch)
                    }}
                  >
                    <option value="">全部{dimensions[key]}</option>
                    {choices(key, filtered(base)).map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </label>
              )
            })}
          </div>
          <div className="actions">
            <button className="button" onClick={() => setDraft({})}>
              清除条件
            </button>
            <button
              className="button black"
              disabled={!filtered(draft).length}
              onClick={() => {
                applyFilter(draft)
                close()
              }}
            >
              应用筛选
            </button>
          </div>
        </Sheet>
      )}
      {modal === 'queries' && (
        <Sheet title="选择经营问题" onClose={close}>
          {[headline, ...examples].map((item) => (
            <button
              className="example"
              key={item}
              onClick={() => {
                close()
                ask(item)
              }}
            >
              {item}
              <ArrowUpRight size={16} />
            </button>
          ))}
          <p className="note">
            问数范围为 2026 年第 47、48 周的模拟零售交易。
            {live
              ? '千问将生成受约束的查询计划，在本机数据库执行。'
              : '公开版采用中文规则识别指标，在浏览器内运行 SQL。'}
          </p>
        </Sheet>
      )}
      {modal === 'report' && (
        <Sheet title="导出经营周报" wide onClose={close}>
          <div className="report">
            <img src="./mark.svg" />
            <h2>经营周报 · W48</h2>
            <p>{scope} / 2026.11.23 — 11.29</p>
            <table>
              <thead>
                <tr>
                  <th>经营指标</th>
                  <th>上周</th>
                  <th>本周</th>
                </tr>
              </thead>
              <tbody>
                {(Object.keys(catalog) as Metric[]).map((k) => (
                  <tr key={k}>
                    <td>{catalog[k].name}</td>
                    <td>{units(prior[k], k)}</td>
                    <td>{units(now[k], k)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <h3>决策模拟</h3>
            <p>
              每笔活动优惠减少 {coupon} 元，成本降低 {rate}%。若销量不变，预计毛利为{' '}
              {money(projected.profit)}。
            </p>
            {answer && (
              <>
                <h3>{asked}</h3>
                <p>{answer.text.replace(/\*\*/g, '')}</p>
              </>
            )}
          </div>
          <div className="actions">
            <button className="button" onClick={() => window.print()}>
              打印 / 保存 PDF
            </button>
            <button onClick={exportReport} className="button black">
              <Download size={15} />
              下载 Markdown
            </button>
          </div>
        </Sheet>
      )}
      {modal === 'sql' && (
        <Sheet title="查询依据" wide onClose={close}>
          <p className="note">
            {prompt} · {answer?.engine ?? '内置复核查询'}{' '}
            {answer?.tokens ? ' / ' + answer.tokens + ' tokens' : ''}
          </p>
          <pre>{sql.sql}</pre>
          <p className="note">
            绑定参数　{JSON.stringify(sql.args)}　·　数据源　orders.csv　·　金额已从分换算为元
          </p>
          <div className="scrolltable">
            <table>
              <thead>
                <tr>
                  <th>时间</th>
                  <th>维度</th>
                  <th>{catalog[viewPlan.metric].name}</th>
                  <th>标价</th>
                  <th>优惠</th>
                  <th>成本</th>
                </tr>
              </thead>
              <tbody>
                {answer
                  ? answer.rows.map((r, i) => (
                      <tr key={i}>
                        <td>{r.period ? '本周' : '上周'}</td>
                        <td>{viewPlan.action === 'trend' ? '11 月 ' + r.segment + ' 日' : r.segment}</td>
                        <td>{units(r.amount, viewPlan.metric)}</td>
                        <td>{money(r.gross)}</td>
                        <td>{money(r.discount_total)}</td>
                        <td>{money(r.costs)}</td>
                      </tr>
                    ))
                  : [now, prior].map((r, i) => (
                      <tr key={i}>
                        <td>{i ? '上周' : '本周'}</td>
                        <td>{scope}</td>
                        <td>{money(r.profit)}</td>
                        <td>{money(r.gross)}</td>
                        <td>{money(r.discount)}</td>
                        <td>{money(r.cost)}</td>
                      </tr>
                    ))}
              </tbody>
            </table>
          </div>
          {!answer && (
            <div className="actions">
              <button
                className="button black"
                onClick={() => {
                  close()
                  ask(prompt)
                }}
              >
                执行此问题 <ArrowRight size={14} />
              </button>
            </div>
          )}
        </Sheet>
      )}
      {modal === 'metrics' && (
        <Sheet title="指标口径与数据来源" onClose={close}>
          <div className="guide">
            <h3>合成订单明细</h3>
            <p>
              2026 年 11 月 16 日至 29 日，共 4,400
              笔。每笔对应一件商品，所有金额以分存储。两周均按周一至周日统计。
            </p>
            <h3>金额与比率</h3>
            <p>
              销售额 = 标价总额 − 优惠。毛利 = 销售额 − 商品成本。毛利率 = 毛利 ÷ 销售额。客单价 = 销售额
              ÷ 订单量。毛利率变化用百分点展示。
            </p>
            <h3>库存与促销</h3>
            <p>
              库存为各门店各商品期末快照，按周汇总。优惠减少仅作用于带活动标记的订单。模拟不考虑价格变化对需求的影响。
            </p>
          </div>
        </Sheet>
      )}
      {modal === 'graph' && (
        <Sheet title={viewLabel} wide onClose={close}>
          <div className="bigplot">
            <Chart
              mode={mode}
              ranking={ranking}
              rows={rows}
              metric={metric}
              group={group}
              onPoint={(v) => {
                close()
                chartClick(v)
              }}
            />
          </div>
        </Sheet>
      )}
      {modal === 'orders' && (
        <Sheet title={detail + ' · ' + fmt(selectedOrders.length) + ' 笔'} wide onClose={close}>
          <div className="scrolltable">
            <table>
              <thead>
                <tr>
                  <th>订单</th>
                  <th>日期</th>
                  <th>门店</th>
                  <th>商品</th>
                  <th>标价</th>
                  <th>优惠</th>
                  <th>成本</th>
                  <th>活动</th>
                </tr>
              </thead>
              <tbody>
                {selectedOrders.slice(currentPage * 10, currentPage * 10 + 10).map((o) => (
                  <tr key={o.id}>
                    <td>{o.id}</td>
                    <td>11 / {o.day}</td>
                    <td>{o.store}</td>
                    <td>{o.product}</td>
                    <td>{money(o.gross / 100)}</td>
                    <td>{money(o.discount / 100)}</td>
                    <td>{money(o.cost / 100)}</td>
                    <td>{o.eligible ? '是' : '否'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="actions">
            <button className="button" disabled={!currentPage} onClick={() => turn(currentPage - 1)}>
              上一页
            </button>
            {currentPage + 1} / {Math.ceil(selectedOrders.length / 10)}
            <button
              className="button"
              disabled={(currentPage + 1) * 10 >= selectedOrders.length}
              onClick={() => turn(currentPage + 1)}
            >
              下一页
            </button>
          </div>
        </Sheet>
      )}
      {modal === 'help' && (
        <Sheet title="90 秒体验利镜" onClose={close}>
          <div className="guide">
            <h3>01　定位毛利异常</h3>
            <p>点击经营分析师的问题，查看贡献瀑布图和 SQL 明细。柱子可点击，支持查看原始订单。</p>
            <h3>02　核对门店表现</h3>
            <p>输入“哪家门店毛利最高？”，点击排行进入该店。筛选器还可以选定区域、品类与商品。</p>
            <h3>03　验证决策</h3>
            <p>回到全部门店试算每单优惠减少 2 元，检查 1,800 笔活动订单的毛利变化，导出周报。</p>
            <p>
              {live
                ? '本机模式采用千问工具调用与 DuckDB。'
                : '演示模式使用浏览器规则解析和 DuckDB-Wasm，首次问数需加载本地查询引擎，不消耗模型额度。'}
            </p>
          </div>
        </Sheet>
      )}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
