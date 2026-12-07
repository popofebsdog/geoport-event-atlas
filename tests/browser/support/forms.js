export async function fillRecordDate(page, value) {
  const [date,time=''] = value.split('T');
  await page.getByLabel('日期（選填）',{exact:true}).fill(date);
  await page.getByLabel('時間（選填，臺灣 UTC+8）',{exact:true}).fill(time);
}
