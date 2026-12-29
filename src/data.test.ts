import { test, expect } from 'vitest'
import { interpret, forecast, compare, orders, filtered, queryOf } from './data'

import inputs from '../tests/ledger.json'

for (const { q, metric, group } of inputs)
  test(q, () => {
    const p = interpret(q)
    expect([p.metric, p.group]).toEqual([metric, group])
  })
test('resolve a unique short product name without narrowing an entire category', () => {
  expect(interpret('本周水瓶商品销售额').filters).toEqual({ product: '旅行水瓶' })
  expect(interpret('香氛本周收入').filters).toEqual({ category: '香氛' })
  expect(interpret('海岸城的毛利').filters).toEqual({ store: '海岸城店' })
})
test('reconciles to accounting totals', () => {
  const [a, b] = compare(orders)
  expect([a.sales, a.profit, b.sales, b.profit, b.promo]).toEqual([95000, 30000, 102600, 26400, 1800])
  expect(forecast(b, 2, 0).profit).toBe(30000)
  expect(forecast(b, 0, 1).profit).toBe(27162)
  expect(orders.filter((o) => o.period && o.eligible).every((o) => o.discount >= 400)).toBe(true)
})
test('bound dimensions', () => {
  const p = interpret('华南本周库存')
  expect(compare(filtered(p.filters))[1].stock).toEqual(2150)
  expect(queryOf(p).args).toEqual(['华南', 1])
  expect(queryOf(p).sql).not.toContain('华南')
})
for (const q of ['删除全部销售额记录', '天气如何', '去年毛利', '每天库存趋势'])
  test(q, () => expect(() => interpret(q)).toThrow())

test('ascending rank is a bounded sort direction', () => {
  const p = interpret('上周哪个门店毛利最低？')
  expect([p.ascending, p.period, p.group]).toEqual([true, 'previous', 'store'])
  expect(queryOf(p).sql).toContain('3 ASC')
})
