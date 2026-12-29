import { test, expect } from 'vitest'
import { interpret, forecast, compare, orders, filtered, queryOf } from './data'

const inputs = [
  ['全店销售额', 'sales', 'all'],
  ['为什么销售额增长，毛利却下降？', 'profit', 'all'],
  ['毛利率是多少', 'rate', 'all'],
  ['上周客单价', 'average', 'all'],
  ['门店订单排名', 'orders', 'store'],
  ['本周优惠金额', 'discount', 'all'],
  ['各地区成本', 'cost', 'region'],
  ['商品库存', 'stock', 'product'],
  ['本周活动订单', 'promo', 'all'],
  ['标价总额', 'gross', 'all'],
  ['华南销售趋势', 'sales', 'all'],
  ['本周各品类利润', 'profit', 'category'],
  ['上周商品毛利率', 'rate', 'product'],
  ['天河城店订单', 'orders', 'all'],
  ['华北地区库存', 'stock', 'all'],
  ['华东门店销售额', 'sales', 'store'],
  ['折扣成本拆解', 'cost', 'all'],
  ['本周各单品营收', 'sales', 'product'],
  ['国贸店上周毛利', 'profit', 'all'],
  ['哪个门店毛利最高？', 'profit', 'store'],
  ['上周促销订单', 'promo', 'all'],
  ['香氛本周收入', 'sales', 'all'],
  ['本周水瓶商品销售额', 'sales', 'product'],
]
for (const [q, m, d] of inputs)
  test(q, () => {
    const p = interpret(q)
    expect([p.metric, p.group]).toEqual([m, d])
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
