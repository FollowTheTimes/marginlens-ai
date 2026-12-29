import { test, expect } from '@playwright/test'
import ledger from '../tests/ledger.json' with { type: 'json' }

// The expected values are independent totals from integer cents in data/orders.csv.
// Test the actual Worker result shown in the evidence sheet, including period and segment.
test('reconcile 24 retail questions against the ledger', async ({ page }) => {
  await page.goto('./')
  await expect(page.getByText('DuckDB-Wasm', { exact: true })).toBeVisible({ timeout: 35000 })
  for (const item of ledger)
    await test.step(item.q, async () => {
      await page.getByLabel('重置演示').click()
      await page.getByLabel('经营问题').fill(item.q)
      await page.getByLabel('运行分析').click()
      await page.locator('.insight button.inline').filter({ hasText: '条结果及依据' }).click()
      const fields = await page.locator('.sheet tbody tr').first().locator('td').allInnerTexts()
      const amount = Number(fields[2].replace(/[^0-9.-]/g, ''))
      expect([fields[0], fields[1], amount]).toEqual([item.period, item.label, item.amount])
      await page.keyboard.press('Escape')
    })
})
