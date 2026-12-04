import { test } from "@playwright/test";
import { API_BASE, UI_ORIGIN } from "./support/api.js";
import { feedbackApiContract } from "../support/feedback-api.js";

test("feedback data and annotation contracts survive real HTTP in the selected runtime", async () => {
  await feedbackApiContract(API_BASE, {
    origin: UI_ORIGIN,
    token: "local-development-only-not-for-production",
  });
});
