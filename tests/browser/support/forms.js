import { expect } from '@playwright/test';

// Navigate the public form buttons; never set Vue state or bypass validation.
export async function recordStep(form, target) {
  const current = form.locator('.record-steps [aria-current="step"]');
  await expect(current).toBeVisible();
  let step = Number((await current.innerText()).trim().slice(0, 1));
  while (step !== target) {
    const next = step + (step < target ? 1 : -1);
    await form.getByRole('button', {name:step < target ? '下一步' : '上一步',exact:true}).click();
    await expect(current).toContainText(String(next));
    step = next;
  }
}
export async function fillRecordDate(page, value) {
  await recordStep(page.locator('dialog[open]'), 2);
  const [date,time=''] = value.split('T');
  await page.getByLabel('日期（選填）',{exact:true}).fill(date);
  await page.getByLabel('時間（選填，臺灣 UTC+8）',{exact:true}).fill(time);
}
