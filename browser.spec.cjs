const { test, expect } = require("@playwright/test");
test("filter, review, select evidence and export", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText(/Record an event or import/)).toBeVisible();
  await page.getByText("Record event").click();
  await page.getByLabel("Event name").fill("Role changed");
  await page.getByLabel("Actor", {exact:true}).fill("Reviewer");
  await page.getByLabel("Asset",{exact:true}).fill("Database");
  await page.getByLabel(/Source ID/).fill("E1");
  await page.getByText("Save event").click();
  await expect(page.getByText("Event recorded")).toBeVisible();
  await page.reload();
  await page.getByLabel("Include E1").waitFor();
  const res=await page.request.post("/api/import",{data:[{id:"E2",actor:"Operator",asset:"Service",ts:new Date().toISOString(),kind:"Deployment completed",level:"low"}]});
  expect(res.ok()).toBeTruthy();
  await expect(page.getByText("Deployment completed")).toBeVisible({timeout:12000});
  await page.getByRole("button", { name: /Role changed/ }).click();
  await page.getByLabel("Include E1").check();
  await page.getByLabel("Reviewer").fill("Alex");
  await page.getByRole("combobox", { name: "Decision" }).selectOption("closed");
  await page
    .getByLabel("Review note")
    .fill("Verified against the change request.");
  await page.getByText("Save decision").click();
  await expect(page.getByText("Review saved")).toBeVisible();
  if (process.env.CAPTURE) {
    await page.screenshot({path:"preview.png", fullPage:true});
  }
  await page.setViewportSize({width:390,height:844});
  await expect(page.locator("h1")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.setViewportSize({width:1280,height:720});
  await page.getByLabel("Hide closed").check();
  await expect(page.getByText("Role changed")).toHaveCount(0);
  await page.getByText("Handoff (1)").click();
  await expect(page.locator("dialog pre")).toContainText("[E1]");
  const dl = page.waitForEvent("download");
  await page.getByText("Download text").click();
  expect((await dl).suggestedFilename()).toBe("handoff.txt");
});
