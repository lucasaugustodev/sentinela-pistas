import { chromium } from 'playwright';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1366, height: 900 }, reducedMotion: 'reduce' });
await page.goto('http://localhost:8322/?d=2#jogar', { waitUntil: 'networkidle' }); await page.waitForTimeout(600);
await page.screenshot({ path: 'pipeline/d_fresh.png' });
await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(700); await page.screenshot({ path: 'pipeline/d_reveal.png' });
await browser.close(); console.log('desktop ok');
