import * as duckdb from '@duckdb/duckdb-wasm'
import workerUrl from '@duckdb/duckdb-wasm/dist/duckdb-browser-eh.worker.js?url'
import { source, queryOf, describe, type Answer, type Plan, type Row } from './data'

async function connect() {
  const response = await fetch('./sql-engine.bin')
  if (!response.ok || !response.body) throw new Error('无法加载查询引擎，请检查网络后重试')
  const binary = await new Response(
    response.body.pipeThrough(new DecompressionStream('gzip')),
  ).arrayBuffer()
  const url = URL.createObjectURL(new Blob([binary], { type: 'application/wasm' }))
  const db = new duckdb.AsyncDuckDB(new duckdb.VoidLogger(), new Worker(workerUrl))
  try {
    await db.instantiate(url)
    await db.registerFileText('orders.csv', source)
    const conn = await db.connect()
    await conn.query("CREATE TABLE orders AS SELECT * FROM read_csv_auto('orders.csv',header=true)")
    await conn.query('SET enable_external_access=false')
    return { db, conn }
  } catch (e) {
    await db.terminate()
    throw e
  } finally {
    URL.revokeObjectURL(url)
  }
}
let current: ReturnType<typeof connect> | undefined
export function warm() {
  if (!current)
    current = connect().catch((e) => {
      current = undefined
      throw e
    })
  return current
}
export async function query(plan: Plan): Promise<Answer> {
  const { conn } = await warm()
  const { sql, args } = queryOf(plan)
  const statement = await conn.prepare(sql)
  try {
    const result = await statement.query(...args)
    const rows: Row[] = result
      .toArray()
      .map((r) => ({
        period: Number(r.period),
        segment: r.segment,
        amount: Number(r.amount),
        gross: Number(r.gross),
        discount_total: Number(r.discount_total),
        costs: Number(r.costs),
        promo_count: Number(r.promo_count),
      }))
    return { rows, sql, args, plan, text: describe(plan, rows), engine: 'DuckDB-Wasm' }
  } finally {
    await statement.close()
  }
}
