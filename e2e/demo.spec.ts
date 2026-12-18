import { test, expect } from "./fixtures";

// Smoke tests of the main paths in demo mode. Each test loads its own page with ?demo.

const roomList = (page: import("@playwright/test").Page) => page.getByRole("navigation", { name: "Room list" });
const composer = (page: import("@playwright/test").Page) => page.getByRole("textbox", { name: "Message" });

/** Opens the command palette. A key press is not retried, so the helper presses again until the palette shows. */
async function openPalette(page: import("@playwright/test").Page) {
  const palette = page.getByRole("dialog", { name: "Command palette" });
  await expect(async () => {
    if (!(await palette.isVisible())) await page.keyboard.press("ControlOrMeta+k");
    await expect(palette).toBeVisible({ timeout: 500 });
  }).toPass({ timeout: 4_000 });
  return palette;
}

test("opens a space from the room list", async ({ demo }) => {
  const page = await demo();
  await roomList(page).getByRole("button", { name: /^Lunch crew / }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Lunch crew" })).toBeVisible();
  await expect(composer(page)).toHaveAttribute("placeholder", "Message Lunch crew");
});

test("sends a message", async ({ demo }) => {
  const page = await demo();
  await composer(page).fill("Smoke test message");
  await composer(page).press("Enter");
  await expect(page.getByRole("log", { name: "Messages" }).getByRole("article").last()).toContainText("Smoke test message");
  await expect(composer(page)).toHaveValue("");
});

test("opens the reaction popover with the people who reacted", async ({ demo }) => {
  const page = await demo();
  const pill = page.getByRole("group", { name: "Reactions" }).last().getByRole("button").first();
  const pop = page.getByRole("dialog", { name: /^Reactions with / });
  await expect(async () => {
    if (!(await pop.isVisible())) await pill.click();
    await expect(pop).toBeVisible({ timeout: 500 });
  }).toPass({ timeout: 5_000 });
  await expect(pop.getByRole("listitem").first()).toBeVisible();
  // The button at the bottom adds or removes my reaction. Its label flips and the pill count changes.
  const flip = pop.getByRole("button", { name: /^(Add|Remove) / });
  const label = await flip.innerText();
  const pillText = await pill.innerText();
  await flip.click();
  await expect(flip).not.toHaveText(label);
  await expect(pill).not.toHaveText(pillText);
  await page.keyboard.press("Escape");
  await expect(pop).toBeHidden();
});

test("settings keep one dialog size on every tab", async ({ demo }) => {
  const page = await demo();
  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Settings", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Settings" });
  await expect(dialog).toBeVisible();
  const tabs = dialog.getByRole("tablist", { name: "Settings groups" }).getByRole("tab");
  await expect(tabs.nth(3)).toBeVisible();
  const count = await tabs.count();
  const first = await dialog.boundingBox();
  for (let i = 0; i < count; i++) {
    const tab = tabs.nth(i);
    const name = await tab.innerText();
    await tab.click();
    await expect(tab).toHaveAttribute("aria-selected", "true");
    await expect(dialog.getByRole("tabpanel")).toBeVisible();
    const box = await dialog.boundingBox();
    expect(Math.abs(box!.width - first!.width), name + " width").toBeLessThanOrEqual(1);
    expect(Math.abs(box!.height - first!.height), name + " height").toBeLessThanOrEqual(1);
  }
});

test("filters the room list by name", async ({ demo }) => {
  const page = await demo();
  await page.getByRole("button", { name: "Filter rooms by name" }).click();
  await page.getByLabel("Filter rooms", { exact: true }).fill("Lunch");
  await expect(roomList(page).getByRole("button", { name: /^Lunch crew / })).toBeVisible();
  await expect(roomList(page).getByRole("button", { name: /^Book club / })).toHaveCount(0);
});

test("a narrow sidebar turns the room filters into a menu", async ({ demo }) => {
  const page = await demo("&left=280");
  await expect(page.getByRole("group", { name: "Room filters" })).toBeHidden();
  await page.getByRole("button", { name: "Room filter: All" }).click();
  const menu = page.getByRole("menu", { name: "Room filter: All" });
  await expect(menu.getByRole("menuitem")).toHaveText(["All", "Unread", "Direct", "Spaces"]);
  await menu.getByRole("menuitem", { name: "Direct" }).click();
  await expect(page.getByRole("button", { name: "Room filter: Direct" })).toBeVisible();
  await expect(roomList(page).getByRole("button", { name: /^Lunch crew / })).toHaveCount(0);
  await expect(roomList(page).getByRole("button", { name: /Priya Nair/ }).first()).toBeVisible();
});

test("the command palette runs an action", async ({ demo }) => {
  const page = await demo();
  const palette = await openPalette(page);
  await palette.getByRole("combobox", { name: "Command" }).fill("open settings");
  await expect(palette.getByRole("option", { name: /Open settings/ })).toBeVisible();
  await palette.getByRole("combobox", { name: "Command" }).press("Enter");
  await expect(palette).toBeHidden();
  await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
});

test("inbox triage keys select and mark a space as done", async ({ demo }) => {
  const page = await demo();
  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Inbox", exact: true }).click();
  const inbox = page.getByRole("region", { name: "Inbox" });
  const rows = inbox.getByRole("list").first().getByRole("listitem");
  await expect(rows.first()).toBeVisible();
  const before = await rows.count();
  await page.keyboard.press("j");
  await expect(inbox.locator("[data-triage].sel")).toHaveCount(1);
  await page.keyboard.press("e");
  await expect.poll(() => rows.count()).toBeLessThan(before);
  await expect(inbox.getByLabel("Keyboard shortcuts of the list")).toBeVisible();
});

test("a snippet expands in the composer", async ({ demo }) => {
  const page = await demo();
  await composer(page).fill(";tha");
  const list = page.getByRole("listbox", { name: "Snippets" });
  await expect(list.getByRole("option").first()).toContainText(";thanks");
  await composer(page).press("Enter");
  await expect(composer(page)).toHaveValue("Thanks there. I will look at it today.");
});

test("a space becomes a favorite", async ({ demo }) => {
  const page = await demo();
  await page.getByRole("button", { name: "Actions for Lunch crew" }).click();
  await page.getByRole("menuitem", { name: "Add to favorites" }).click();
  // The Favorites section is the first section, so the room now comes before the Pinned header.
  await expect.poll(async () => {
    const text = await roomList(page).innerText();
    const at = text.indexOf("Lunch crew");
    return at >= 0 && at < text.indexOf("Pinned");
  }).toBe(true);
  await page.getByRole("button", { name: "Actions for Lunch crew" }).click();
  await expect(page.getByRole("menuitem", { name: "Remove from favorites" })).toBeVisible();
});

test("focus mode turns on and off from the palette", async ({ demo }) => {
  const page = await demo();
  const palette = await openPalette(page);
  await palette.getByRole("combobox", { name: "Command" }).fill("toggle focus");
  await palette.getByRole("option", { name: /Toggle focus mode/ }).click();
  const bar = page.getByRole("complementary", { name: "Rooms" }).getByRole("status");
  await expect(bar).toContainText("Focus mode is on");
  await bar.getByRole("button", { name: "Turn off" }).click();
  await expect(bar).toHaveCount(0);
});

test("the search view finds a message", async ({ demo }) => {
  const page = await demo();
  await page.keyboard.press("ControlOrMeta+Shift+F");
  const search = page.getByRole("dialog", { name: "Search messages, files and people" });
  await expect(search).toBeVisible();
  await search.getByRole("combobox", { name: "Search query" }).fill("latency");
  await expect(search.getByRole("listbox", { name: "Results" }).getByRole("option").first()).toContainText("latency");
  await page.keyboard.press("Escape");
  await expect(search).toBeHidden();
});

test("a compose link fills the draft and does not send", async ({ demo }) => {
  const link = "rustyex://compose?space=r-14&text=" + encodeURIComponent("Hello from a link");
  const page = await demo("&link=" + encodeURIComponent(link));
  await expect(page.getByRole("heading", { level: 1, name: "Lunch crew" })).toBeVisible();
  await expect(composer(page)).toHaveValue("Hello from a link");
  await expect(page.getByRole("status").filter({ hasText: "A link filled this draft" }).first()).toBeVisible();
  await expect(page.getByRole("log", { name: "Messages" }).getByText("Hello from a link")).toHaveCount(0);
});

test("a join link asks before it joins", async ({ demo }) => {
  const link = "rustyex://join?link=" + encodeURIComponent("https://example.webex.com/meet/a") + "&title=Standup";
  const page = await demo("&link=" + encodeURIComponent(link));
  const dialog = page.getByRole("dialog", { name: "Join a meeting?" });
  await expect(dialog).toContainText('A link wants to join "Standup" at example.webex.com.');
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
});

test("a thread opens from its reply count", async ({ demo }) => {
  const page = await demo();
  await page.getByRole("button", { name: /^Open thread\. / }).first().click();
  await expect(page.getByRole("textbox", { name: /reply/i }).first()).toBeVisible();
});

test("the welcome sheet opens after the first login", async ({ page }) => {
  // Without ?demo the mock starts logged out and shows the login screen.
  await page.goto("/");
  await expect(page.getByLabel("Client secret")).toBeVisible();
  await expect(page.getByRole("link", { name: "Guide in the README" })).toBeVisible();
  await page.getByLabel("Personal access token").fill("mock-token-123");
  await page.getByRole("button", { name: "Sign in" }).click();
  const sheet = page.getByRole("dialog", { name: "Welcome to rustyex" });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole("listitem")).toHaveCount(3);
  await sheet.getByRole("button", { name: "Get started" }).click();
  await expect(sheet).toBeHidden();
});

test("the login setup asks for the client secret", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Client ID").fill("my-client-id");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("alert")).toContainText("Paste the client secret");
});

test("the demo welcome shows once and Settings shows it again", async ({ demo }) => {
  const page = await demo("&welcome=1");
  const sheet = page.getByRole("dialog", { name: "Welcome to rustyex" });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole("heading", { name: "Optional. The Webex SDK file" })).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Open the install guide" })).toBeVisible();
  await expect(sheet.getByRole("heading", { name: "The global shortcut" })).toBeVisible();
  await sheet.getByRole("button", { name: "Get started" }).click();
  await expect(sheet).toBeHidden();
  await page.reload();
  await expect(page.getByRole("navigation", { name: "Room list" })).toBeVisible();
  await page.waitForTimeout(500);
  await expect(sheet).toHaveCount(0);
  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Settings", exact: true }).click();
  const settings = page.getByRole("dialog", { name: "Settings" });
  await settings.getByRole("tab", { name: "General" }).click();
  await settings.getByRole("button", { name: "Show the welcome again" }).click();
  await expect(settings).toBeHidden();
  await expect(sheet).toBeVisible();
  // The SDK button leads to the helper in Settings, Advanced.
  await sheet.getByRole("button", { name: "Open the SDK helper" }).click();
  await expect(sheet).toBeHidden();
  await expect(settings.getByRole("tab", { name: "Advanced" })).toHaveAttribute("aria-selected", "true");
  await expect(settings.getByRole("region", { name: "Install the Webex SDK file" })).toBeVisible();
});

test("the SDK helper opens the folder and checks the file", async ({ demo }) => {
  const page = await demo("&sdk=missing");
  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Settings", exact: true }).click();
  const settings = page.getByRole("dialog", { name: "Settings" });
  await settings.getByRole("tab", { name: "Advanced" }).click();
  const helper = settings.getByRole("region", { name: "Install the Webex SDK file" });
  await expect(helper).toContainText("webex-sdk.js");
  const verdict = helper.getByRole("status", { name: "SDK file check" });
  await expect(verdict).toContainText("No file named webex-sdk.js");
  await helper.getByRole("button", { name: /^Open (in Finder|in Explorer|the folder)$/ }).click();
  await helper.getByRole("button", { name: "Check the file" }).click();
  await expect(verdict).toContainText("No file named webex-sdk.js");
});

test("the SDK helper reports a valid file", async ({ demo }) => {
  const page = await demo();
  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Settings", exact: true }).click();
  const settings = page.getByRole("dialog", { name: "Settings" });
  await settings.getByRole("tab", { name: "Advanced" }).click();
  const helper = settings.getByRole("region", { name: "Install the Webex SDK file" });
  await helper.getByRole("button", { name: "Check the file" }).click();
  await expect(helper.getByRole("status", { name: "SDK file check" })).toContainText("Found. Version 3.13.1.");
});
