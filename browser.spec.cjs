const { test, expect } = require("@playwright/test");
test("filter, review, select evidence and export", async ({ page }) => {
  await page.goto("/");
  await page.getByText("Load sample").click();
  await page.getByRole("button", { name: /Role changed/ }).click();
  await page.getByLabel("Include E1").check();
  await page.getByLabel("Reviewer").fill("Alex");
  await page.getByRole("combobox", { name: "Decision" }).selectOption("closed");
  await page
    .getByLabel("Review note")
    .fill("Verified against the change request.");
  await page.getByText("Save decision").click();
  await expect(page.getByText("Review saved")).toBeVisible();
  if (process.env.CAPTURE)
    await page.screenshot({ path: "preview.png", fullPage: true });
  await page.getByLabel("Hide closed").check();
  await expect(page.getByText("Role changed")).toHaveCount(0);
  await page.getByText("Handoff (1)").click();
  await expect(page.locator("dialog pre")).toContainText("[E1]");
  const dl = page.waitForEvent("download");
  await page.getByText("Download text").click();
  expect((await dl).suggestedFilename()).toBe("handoff.txt");
});
