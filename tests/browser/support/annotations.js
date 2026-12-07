import { expect } from "@playwright/test";

export async function saveAnnotations(dialog) {
  const page = dialog.page();
  const alerts = async () =>
    (await dialog.locator('[role="alert"]').allTextContents()).join("；") ||
    "無";
  let response;
  try {
    [response] = await Promise.all([
      page.waitForResponse((result) => {
        const path = new URL(result.url()).pathname,
          method = result.request().method();
        return (
          (method === "PUT" && /^\/api\/features\/[^/]+$/.test(path)) ||
          (method === "POST" && /^\/api\/projects\/[^/]+\/features$/.test(path))
        );
      }),
      dialog.getByRole("button", { name: "儲存標註", exact: true }).click(),
    ]);
  } catch (error) {
    throw new Error(`${error.message}\n標註畫面警示：${await alerts()}`, {
      cause: error,
    });
  }
  const data = await response.json().catch(() => null);
  const path = new URL(response.url()).pathname,
    method = response.request().method();
  const diagnostic = `${method} ${path} HTTP ${response.status()}；回應 ${JSON.stringify(data).slice(0, 1200)}；畫面警示：${await alerts()}`;
  expect(response.ok(), diagnostic).toBe(true);
  const features = method === "PUT" ? [data] : data?.items;
  expect(Array.isArray(features) && features.length > 0, diagnostic).toBe(true);
  for (const feature of features)
    expect(feature, diagnostic).toMatchObject({
      id: expect.any(String),
      name: expect.any(String),
      geometry: { type: expect.any(String) },
    });
  if (method === "PUT") {
    expect(data.id, diagnostic).toBe(
      decodeURIComponent(path.split("/").at(-1)),
    );
    expect(data.name, diagnostic).toBe(response.request().postDataJSON().name);
  }
  try {
    await expect(dialog, diagnostic).not.toBeVisible();
  } catch (error) {
    throw new Error(`${error.message}\n標註畫面警示：${await alerts()}`, {
      cause: error,
    });
  }
}
