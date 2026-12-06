import { expect } from "@playwright/test";

const kindLabels = {
  event: "事件歷程",
  survey: "現地調查",
  simulation: "模擬與分析",
  research: "研判成果",
};
export async function selectRecordKind(page, label) {
  const requested = label === "事件歷程" ? "事件時間軸" : label;
  const target = page
    .getByRole("tablist", { name: "資料分類", exact: true })
    .getByRole("tab", { name: requested, exact: true });
  if (!(await target.isVisible())) {
    const exit = page.getByRole("button", {
      name: "返回全部資料",
      exact: true,
    });
    if (await exit.isVisible()) await exit.click();
  }
  await target.click();
}

// Follow the same tour controls a reader uses; history cards are passive.
export async function readRecord(page, title) {
  const titles = () =>
    page.locator(".timeline .event-card h3").evaluateAll((nodes) =>
      nodes.map((node) => {
        const heading = node.cloneNode(true);
        heading
          .querySelectorAll('[aria-hidden="true"]')
          .forEach((hidden) => hidden.remove());
        return heading.textContent.trim();
      }),
    );
  const reader = page.getByRole("dialog", {
    name: "事件網頁閱讀區",
    exact: true,
  });
  if (!(await titles()).includes(title)) await selectRecordKind(page, "全部");
  await expect.poll(titles).toContain(title);
  if (!(await reader.isVisible())) {
    const classes = await historyCard(page, title).getAttribute("class");
    const kind = classes.match(
      /record-kind-(event|survey|simulation|research)/,
    )?.[1];
    await selectRecordKind(page, kindLabels[kind]);
    const mapTab = page.getByRole("button", { name: "地圖", exact: true });
    if (await mapTab.isVisible()) await mapTab.click();
    await page
      .getByRole("button", { name: /^(?:事件|調查)歷程$/ })
      .and(page.locator(".event-tour-actions > .primary"))
      .click();
    await expect(reader).toBeVisible();
  }
  const order = await titles();
  for (let step = 0; step < order.length; step++) {
    const current = await reader.locator("header h2").innerText();
    if (current === title) return reader;
    const direction =
      order.indexOf(title) < order.indexOf(current)
        ? "上一筆事件"
        : "下一筆事件";
    const next = reader.getByRole("button", { name: direction, exact: true });
    await expect(next).toBeEnabled();
    await next.click();
    await expect(reader.locator("header h2")).not.toHaveText(current);
  }
  await expect(reader.locator("header h2")).toHaveText(title);
  return reader;
}

export function historyCard(page, title) {
  return page.getByRole("article", {
    name: title,
    exact: true,
    includeHidden: true,
  });
}
