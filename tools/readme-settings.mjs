// The README's picture of the settings: the short panel beside the settings window, from the preview
// with invented data. Start `npm run pi:preview` first.
//   node tools/readme-settings.mjs     → docs/screenshots/settings.png
import puppeteer from "puppeteer-core";
import sharp from "sharp";

const CHROME = process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const BASE = `http://localhost:${process.env.PORT ?? 5399}`;
const settings = { source: "ha", entityId: "light.flur", valueAttribute: "brightness" };
const HEIGHT = 760;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** The preview's names are German. */
const english = () => {
    const words = [["Flur Deckenlicht", "Hallway Light"], ["light.flur", "light.hallway"]];
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) for (const [de, en] of words) if (walk.currentNode.data.includes(de)) walk.currentNode.data = walk.currentNode.data.replace(de, en);
};

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ["--hide-scrollbars"] });
try {
    const page = await browser.newPage();
    let popup;
    page.on("popup", (p) => (popup = p));
    await page.setViewport({ width: 360, height: HEIGHT });
    await page.goto(`${BASE}/switch.html?scenario=online&lang=en&settings=${encodeURIComponent(JSON.stringify(settings))}`);
    await sleep(2500);
    await page.evaluate(english);
    const panel = await page.screenshot();
    await page.evaluate(() => document.querySelector("pi-more button").click());
    await sleep(3000);
    await popup.setViewport({ width: 500, height: HEIGHT });
    await popup.evaluate(english);
    await popup.evaluate(() => [...document.querySelectorAll("pi-section")].find((s) => s.querySelector("pi-color"))?.scrollIntoView());
    await popup.evaluate(() => scrollBy(0, -80));
    await sleep(400);
    const window = await popup.screenshot();
    await sharp({ create: { width: 884, height: HEIGHT, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
        .composite([{ input: panel, left: 0, top: 0 }, { input: window, left: 384, top: 0 }])
        .png({ palette: true })
        .toFile("docs/screenshots/settings.png");
} finally {
    await browser.close();
}
