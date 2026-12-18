// Screenshots mobile usando o Google Chrome instalado (channel 'chrome'), com emulação Pixel 7.
import { chromium, devices } from 'playwright';
const base = process.argv[2] || 'http://localhost:8322';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ ...devices['Pixel 7'], reducedMotion: 'reduce' });
const page = await ctx.newPage();
const shot = async name => { await page.screenshot({ path: `pipeline/${name}.png`, fullPage: true }); console.log(name, 'ok'); };
await page.goto(base + '/', { waitUntil: 'networkidle' }); await page.waitForTimeout(600); await shot('m_intro');
await page.click('#b-start'); for (let i = 0; i < 3; i++) await page.click('#b-brief-next'); await page.waitForTimeout(600); await shot('m_treino');
await page.click('#t-side'); await page.waitForTimeout(400); await shot('m_side');
await page.click('#t-side'); await page.click('#b-yes'); await page.waitForTimeout(700); await shot('m_mira');
await page.click('#b-skip-aim'); await page.waitForTimeout(500); await shot('m_reveal');
await browser.close();
