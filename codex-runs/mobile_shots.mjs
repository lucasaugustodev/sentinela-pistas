// Screenshots mobile usando o Google Chrome instalado (channel 'chrome'), com emulação Pixel 7.
import { chromium, devices } from 'playwright';
const base = process.argv[2] || 'http://localhost:8322';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ ...devices['Pixel 7'], reducedMotion: 'reduce' });
const page = await ctx.newPage();
for (const [name, path, after] of [['m_intro', '/', null], ['m_jogo', '/?a=1#jogar', null], ['m_reveal', '/?b=2#jogar', 'vote']]) {
  await page.goto(base + path, { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  if (after === 'vote') { await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(900); }
  await page.screenshot({ path: `pipeline/${name}.png`, fullPage: true });
  console.log(name, 'ok');
}
await browser.close();
