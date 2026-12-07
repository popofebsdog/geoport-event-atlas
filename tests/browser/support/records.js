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
      name: "返回導覽",
      exact: true,
    });
    if (await exit.isVisible()) await exit.click();
  }
  await target.click();
}

// Follow the same tour controls a reader uses; history cards are passive.
export async function readRecord(page, title) {
  await goGuide(page);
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
    await showHistoryEntries(page);
    await page
      .getByRole("button", { name: /^(?:事件|調查)歷程$/ })
      .and(page.locator(".event-tour-actions > .primary"))
      .click();
    await expect(reader).toBeVisible();
  }
  await expect(
    reader,
    "等待真正的定位提交，不接受取消或消失的Reader",
  ).toHaveAttribute("aria-busy", "false", { timeout: 15000 });
  await expect(reader.locator("header h2")).toBeVisible();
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
    await expect(reader, "等待下一筆真正完成定位").toHaveAttribute(
      "aria-busy",
      "false",
      { timeout: 15000 },
    );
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

export async function showRecordManagement(page) {
  await enterEditMode(page);
  const info = page.getByRole("button", { name: /^(時間軸|資料清單)$/ });
  if (await info.isVisible()) await info.click();
  const panel = page.locator(".timeline-management");
  if (!(await panel.evaluate((node) => node.open)))
    await panel.locator(":scope > summary").click();
}

async function chooseWorkspaceMode(page, name) {
  const button = page
    .getByRole("group", { name: "專案模式", exact: true })
    .getByRole("button", { name, exact: true });
  if ((await button.getAttribute("aria-pressed")) !== "true")
    await button.click();
  await expect(button).toHaveAttribute("aria-pressed", "true");
}
export async function enterEditMode(page) {
  await chooseWorkspaceMode(page, "新增模式");
}
export async function goGuide(page) {
  await chooseWorkspaceMode(page, "導覽模式");
}

export async function showHistoryEntries(page) {
  await goGuide(page);
  const info = page.getByRole("button", { name: /^(時間軸|資料清單)$/ });
  if (await info.isVisible()) await info.click();
}
