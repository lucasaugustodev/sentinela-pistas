import { chromium } from 'playwright';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1366, height: 900 }, reducedMotion: 'reduce' });
await page.goto('http://localhost:8322/?d=1#jogar', { waitUntil: 'networkidle' }); await page.waitForTimeout(600);
await page.keyboard.press('s'); await page.waitForTimeout(300); await page.screenshot({ path: 'pipeline/d_side.png' });
await page.keyboard.press('s'); await page.keyboard.press('ArrowRight'); await page.waitForTimeout(700); await page.screenshot({ path: 'pipeline/d_mira.png' });
await page.keyboard.press('Enter'); await page.waitForTimeout(500); await page.screenshot({ path: 'pipeline/d_reveal.png' });
await browser.close(); console.log('desktop ok');
