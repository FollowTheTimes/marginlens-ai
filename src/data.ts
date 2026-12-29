import source from '../data/orders.csv?raw'
import catalog from '../data/metrics.json'
import dimensions from '../data/scope.json'
export { catalog, dimensions, source }
export type Dim = keyof typeof dimensions
export type Metric = keyof typeof catalog
export type Filters = Partial<Record<Dim, string>>
export type Plan = {
  ascending?: boolean
  metric: Metric
  group: Dim | 'all'
  period: 'both' | 'current' | 'previous'
  action: 'bridge' | 'rank' | 'trend' | 'value'
  filters: Filters
}
export type Row = {
  period: number
  segment: string
  amount: number
  gross: number
  discount_total: number
  costs: number
  promo_count: number
}
export type Answer = {
  text: string
  rows: Row[]
  sql: string
  args: (string | number)[]
  plan: Plan
  engine: string
  tokens?: number
}
export const dims = Object.keys(dimensions) as Dim[]
export const orders = source
  .trim()
  .split(/\r?\n/)
  .slice(1)
  .map((line) => {
    const [id, w, d, region, store, category, product, gross, discount, cost, eligible, stock] =
      line.split(',')
    return {
      id,
      period: +w,
      day: +d,
      region,
      store,
      category,
      product,
      gross: +gross,
      discount: +discount,
      cost: +cost,
      eligible: +eligible,
      stock: +stock,
    }
  })
export type Order = (typeof orders)[number]
export const choices = (dim: Dim, rows = orders) => Array.from(new Set(rows.map((r) => r[dim])))
export const filtered = (f: Filters, raw = orders) =>
  raw.filter((r) => dims.every((k) => !f[k] || f[k] === r[k]))
export function summarize(rows: Order[]) {
  const gross = rows.reduce((n, r) => n + r.gross, 0),
    discount = rows.reduce((n, r) => n + r.discount, 0),
    cost = rows.reduce((n, r) => n + r.cost, 0)
  const sales = gross - discount,
    profit = sales - cost
  return {
    gross: gross / 100,
    discount: discount / 100,
    cost: cost / 100,
    sales: sales / 100,
    profit: profit / 100,
    orders: rows.length,
    rate: sales ? (profit / sales) * 100 : 0,
    average: rows.length ? sales / 100 / rows.length : 0,
    promo: rows.reduce((n, r) => n + r.eligible, 0),
    stock: rows.reduce((n, r) => n + r.stock, 0),
  }
}
export type Summary = ReturnType<typeof summarize>
export const periodRows = (rows: Order[], period: number) => rows.filter((r) => r.period === period)
export const compare = (rows: Order[]) =>
  [summarize(periodRows(rows, 0)), summarize(periodRows(rows, 1))] as const
export const daily = (rows: Order[], week: number, metric: Metric) =>
  Array.from({ length: 7 }, (_, i) => summarize(rows.filter((o) => o.day === 16 + week * 7 + i))[metric])
export function forecast(now: Summary, coupon: number, costPct: number) {
  const delta = now.promo * coupon + (now.cost * costPct) / 100
  return {
    profit: now.profit + delta,
    improvement: delta,
    discount: now.discount - now.promo * coupon,
    cost: now.cost * (1 - costPct / 100),
  }
}
export const fmt = (n: number, dp = 2) => n.toLocaleString('zh-CN', { maximumFractionDigits: dp })
export const sign = (n: number, dp = 2) => (n > 0 ? '+' : '') + fmt(n, dp)
export const growth = (current: number, previous: number) =>
  previous ? ((current - previous) * 100) / Math.abs(previous) : 0
export const money = (v: number) => '¥' + fmt(v)
export const units = (v: number, k: Metric) =>
  catalog[k].unit === '元' ? money(v) : fmt(v) + catalog[k].unit
export const headline = '为什么销售额增长了，毛利却在下降？'
export const basePlan: Plan = {
  metric: 'profit',
  group: 'all',
  period: 'both',
  action: 'bridge',
  filters: {},
}
const metricWords: [RegExp, Metric][] = [
  [/毛利率|利润率/, 'rate'],
  [/客单|平均订单/, 'average'],
  [/活动订单|活动单|促销订单|促销笔/, 'promo'],
  [/库存/, 'stock'],
  [/成本|进货/, 'cost'],
  [/优惠|折扣|让利/, 'discount'],
  [/标价|吊牌/, 'gross'],
  [/订单|单量|数量|多少单/, 'orders'],
  [/利润|毛利|赚/, 'profit'],
  [/营收|销售|收入|营业额|卖/, 'sales'],
]
const dimWords: [RegExp, Dim][] = [
  [/门店|店铺|哪家店|哪个店|分店/, 'store'],
  [/区域|大区|地区/, 'region'],
  [/品类|分类|类别/, 'category'],
  [/商品|单品|SKU|产品/i, 'product'],
]
export function interpret(q: string, scope: Filters = {}, prev?: Plan): Plan {
  if (
    /删除|更新数据|drop\b|select\b|insert\b|alter\b|attach\b|\.csv|明年|去年|上月|工资|利润表|净利润|外部/i.test(
      q,
    )
  )
    throw new Error('仅支持样例企业两周内的只读经营分析。')
  const filters: Filters = /全店|全部门店|所有门店/.test(q) ? {} : { ...scope }
  const mentioned: Filters = {}
  for (const key of dims) {
    const values = choices(key)
    let candidates = values.filter((name) => q.includes(name))
    if (!candidates.length && key === 'store')
      candidates = values.filter((name) => q.includes(name.replace(/店$/, '')))
    if (!candidates.length && key === 'product' && !mentioned.category)
      candidates = values.filter((name) => q.includes(name.slice(-2)))
    if (candidates.length > 1)
      throw new Error('请每次指定一个' + dimensions[key] + '，或查看该维度的完整排行。')
    if (candidates[0]) mentioned[key] = candidates[0]
  }
  if (mentioned.store) delete filters.region
  if (mentioned.product) delete filters.category
  Object.assign(filters, mentioned)
  const reason =
    /毛利|利润/.test(q) && /为什么|原因|拆解|归因|改善|下滑|反而|利润桥/.test(q) && !/率|排名/.test(q)
  const dim = dimWords.find(([r]) => r.test(q))?.[1]
  const comparison = /对比|变化|环比|两周|相比|差异/.test(q) || (/上周/.test(q) && /本周/.test(q))
  const metric = reason
    ? 'profit'
    : (metricWords.find(([r]) => r.test(q))?.[1] ??
      (prev && /^(那|再|换|上周|本周|按|华[南北东])/.test(q) ? prev.metric : undefined))
  if (!metric) throw new Error('试试查询销售额、毛利、订单、优惠、成本、客单价或期末库存。')
  const trend = /每日|每天|按天|走势|趋势/.test(q)
  if (trend && metric === 'stock') throw new Error('库存只提供每周期末快照，无法生成每日趋势。')
  const group =
    reason || trend || (dim && filters[dim] && !/各|排名|哪[个家]/.test(q)) ? 'all' : (dim ?? 'all')
  const period =
    reason || comparison
      ? 'both'
      : /上周|上星期/.test(q)
        ? 'previous'
        : /本周|这周/.test(q) || group !== 'all'
          ? 'current'
          : 'both'
  if (!filtered(filters).length) throw new Error('当前条件下没有交易，请更换门店或商品。')
  return {
    metric,
    group,
    period,
    ascending: /最低|最少|最差|升序|倒数/.test(q),
    action: reason ? 'bridge' : trend ? 'trend' : group !== 'all' ? 'rank' : 'value',
    filters,
  }
}
export function queryOf(plan: Plan) {
  const { metric, group, period, filters, action } = plan
  const label = action === 'trend' ? 'CAST(day_no AS VARCHAR)' : group === 'all' ? "'全部'" : group
  const args: (string | number)[] = [],
    terms: string[] = []
  for (const key of dims) {
    if (filters[key]) {
      terms.push(key + ' = ?')
      args.push(filters[key]!)
    }
  }
  if (period !== 'both') {
    terms.push('period = ?')
    args.push(Number(period === 'current'))
  }
  const sql =
    'SELECT period, ' +
    label +
    ' AS segment, ' +
    catalog[metric].expr +
    ' AS amount,\n  sum(tagged)/100.0 AS gross, sum(discount)/100.0 AS discount_total,\n  sum(cogs)/100.0 AS costs, sum(eligible) AS promo_count\nFROM orders WHERE ' +
    (terms.join(' AND ') || 'TRUE') +
    '\nGROUP BY 1, 2 ORDER BY 1 DESC, ' +
    (action === 'trend' ? '2' : plan.ascending ? '3 ASC, 2' : '3 DESC, 2')
  return { sql, args }
}
export function describe(plan: Plan, rows: Row[]) {
  if (!rows.length) throw new Error('没有找到匹配的经营数据')
  const first = rows[0],
    last = rows.at(-1)!,
    name = catalog[plan.metric].name
  const prefix = first.period ? '本周' : '上周'
  if (plan.action === 'bridge' && rows.length === 2) {
    const sales = first.gross - first.discount_total
    const change = (a: number, b: number) => (b ? sign(growth(a, b)) + '%' : '无上周基数')
    const promo = last.discount_total - first.discount_total,
      cost = last.costs - first.costs
    const suggestion =
      first.promo_count && promo < Math.min(cost, 0)
        ? '建议先对 ' + fmt(first.promo_count) + ' 笔活动订单试算减少优惠的影响。'
        : cost < 0
          ? '建议按品类核对单位成本及采购变化。'
          : '建议下钻门店，对比商品结构和销量变化。'
    return (
      '销售额 ' +
      money(sales) +
      '（' +
      change(sales, last.gross - last.discount_total) +
      '），毛利 ' +
      money(first.amount) +
      '（' +
      change(first.amount, last.amount) +
      '）。' +
      '毛利变动 ' +
      sign(first.amount - last.amount) +
      ' 元。分项贡献为标价 ' +
      sign(first.gross - last.gross) +
      '、优惠 ' +
      sign(promo) +
      '、成本 ' +
      sign(cost) +
      ' 元。' +
      suggestion
    )
  }
  if (plan.action === 'trend') {
    const best = [...rows].sort((a, b) =>
      plan.ascending ? a.amount - b.amount : b.amount - a.amount,
    )[0]
    return (
      '所选周期内，11 月 ' +
      best.segment +
      ' 日的' +
      name +
      (plan.ascending ? '最低' : '最高') +
      '，为 ' +
      units(best.amount, plan.metric) +
      '。可打开查询结果核对每日明细。'
    )
  }
  if (plan.group !== 'all')
    return (
      prefix +
      first.segment +
      '的' +
      name +
      (plan.ascending ? '最低' : '最高') +
      '，为 ' +
      units(first.amount, plan.metric) +
      '。共覆盖 ' +
      rows.filter((r) => r.period === first.period).length +
      ' 个' +
      dimensions[plan.group] +
      '。'
    )
  return (
    prefix +
    name +
    '为 ' +
    units(first.amount, plan.metric) +
    (rows.length > 1
      ? '，上周为 ' +
        units(last.amount, plan.metric) +
        '，环比 ' +
        (plan.metric === 'rate'
          ? sign(first.amount - last.amount) + ' 个百分点'
          : sign(growth(first.amount, last.amount), 1) + '%') +
        '。'
      : '。')
  )
}
export function exportSummary(
  rows: Order[],
  scope: Filters,
  coupon: number,
  costPct: number,
  answer?: Answer,
) {
  const [before, now] = compare(rows),
    projection = forecast(now, coupon, costPct)
  return [
    '# MarginLens · 经营周报',
    '2026.11.23 — 11.29 / 对比 11.16 — 11.22',
    '模拟零售数据 · ' + (Object.values(scope).join(' / ') || '全部门店'),
    '',
    '| 指标 | 上周 | 本周 |',
    '|---|---:|---:|',
    ...(Object.keys(catalog) as Metric[]).map(
      (k) => '| ' + catalog[k].name + ' | ' + units(before[k], k) + ' | ' + units(now[k], k) + ' |',
    ),
    '',
    '## 毛利拆解',
    '标价贡献 ' +
      sign(now.gross - before.gross) +
      ' 元，优惠影响 ' +
      sign(before.discount - now.discount) +
      ' 元，成本影响 ' +
      sign(before.cost - now.cost) +
      ' 元。',
    '',
    '## 决策模拟',
    '在销量不变的假设下，每笔活动优惠减少 ' +
      coupon +
      ' 元，成本降低 ' +
      costPct +
      '%，预计毛利 ' +
      money(projection.profit) +
      '。此模拟不预测需求变化。',
    ...(answer
      ? [
          '',
          '## 最近一次问数（独立查询范围）',
          Object.values(answer.plan.filters).join(' / ') || '全部门店',
          answer.text,
          '',
          '~~~sql',
          answer.sql,
          '~~~',
          '参数 ' + JSON.stringify(answer.args),
        ]
      : []),
  ].join('\n')
}
