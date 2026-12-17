// Smoke test: carrega web/index.html em jsdom, joga tudo com votos aleatórios e checa o fluxo.
import { JSDOM } from 'jsdom';
import fs from 'node:fs';
const html = fs.readFileSync('web/index.html', 'utf8');
const tiles = fs.readFileSync('web/data/tiles.json', 'utf8');
const apiCalls = [];
const dom = new JSDOM('<!doctype html><html><head></head><body>' + html + '</body></html>', { runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/' , beforeParse(w){
  w.fetch = async (url, opt) => { if (String(url).includes('tiles.json')) return { ok: true, json: async () => JSON.parse(tiles) }; apiCalls.push(String(url).replace(/^https?:\/\/[^/]+/, '') + (opt ? ' ' + opt.method : '')); return { ok: true, json: async () => ({ id: 'srv-id', codename: 'T', stored: true, first: true, players: 1, votes: 1, top: [{rank:1,codename:'T',points:5,precision:0.5,votes:1,cand:0,aims:0,me:true}], me: {rank:1,codename:'T',points:5,precision:0.5} }) }; };
  const noop = new Proxy({}, { get: (_, k) => k === 'measureText' ? () => ({ width: 0 }) : () => 0 });
  w.HTMLCanvasElement.prototype.getContext = () => noop;
  w.requestAnimationFrame = cb => setTimeout(() => cb(performance.now()), 0);
  w.cancelAnimationFrame = () => {};
  w.matchMedia = () => ({ matches: false, addEventListener(){} });
  w.AudioContext = undefined; w.webkitAudioContext = undefined;
  w.confirm = () => true;
  w.console.error = (...a) => { console.log('CONSOLE.ERROR', ...a); process.exitCode = 1; };
  w.addEventListener('error', e => { console.log('WINDOW ERROR', e.message); process.exitCode = 1; });
}});
const w = dom.window, d = w.document;
const sleep = ms => new Promise(r => setTimeout(r, ms));
await sleep(200);
const on = () => [...d.querySelectorAll('.screen')].find(s => s.classList.contains('on'))?.id;
const $ = id => d.getElementById(id);
const key = k => d.dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true }));
console.log('tela inicial:', on(), '| xpbar hidden:', $('xpbar').hidden);
$('b-start').click(); console.log('briefing:', on(), $('brief-body').querySelector('h2')?.textContent);
$('b-brief-next').click(); $('b-brief-next').click(); $('b-brief-next').click(); console.log('jogo:', on(), $('m-title').textContent.trim().replace(/\s+/g,' '));
let votes = 0, debriefs = 0, targets = 0, aimed = 0;
for (let k = 0; k < 200; k++) {
  if (on() === 's-debrief') { debriefs++; console.log('  debrief:', $('d-eyebrow').textContent, '|', $('d-title').textContent, '|', $('d-you').textContent, $('d-model').textContent); if ($('b-next-mission').textContent === 'Jogar de novo') break; $('b-next-mission').click(); continue; }
  if (d.querySelector('#modal-name.show')) { $('codename').value = 'Robô'; $('b-name-ok').click(); }
  if (on() !== 's-game') { console.log('tela inesperada', on()); break; }
  const r = Math.random(); key(r < .45 ? 'ArrowRight' : r < .9 ? 'ArrowLeft' : 'ArrowDown'); votes++;
  await sleep(420);
  if ($('target-prompt').classList.contains('show')) { targets++; if (Math.random() < .5) { key('Enter'); } else { aimed++; $('view').dispatchEvent(new w.PointerEvent('pointerdown', { button: 0, clientX: 0, clientY: 0, bubbles: true })); } }
  if (!$('reveal').classList.contains('show')) { console.log('reveal não apareceu no voto', votes, 'phase prompt', $('target-prompt').className); process.exitCode = 1; break; }
  if (k === 2) console.log('  exemplo reveal:', $('fb-pill').textContent, '|', $('fb-gains').textContent, '|', $('fb-text').textContent.slice(0, 60));
  key('Enter');
}
console.log('votos:', votes, '| miras pedidas:', targets, '| miradas:', aimed, '| debriefs:', debriefs, '| XP:', $('xp-num').textContent, '| patente:', $('rank-name').textContent, '| conquistas:', d.querySelectorAll('#badges .badge.got').length);
const saved = JSON.parse(w.localStorage.getItem('patrulha-v3'));
console.log('salvo: i=%d xp=%d stars=%j hits=%d', saved.i, saved.xp, saved.stars, saved.hits);
await sleep(300);
console.log('api calls:', apiCalls.length, '| votes POST:', apiCalls.filter(x=>x.startsWith('/v1/votes')).length, '| players POST:', apiCalls.filter(x=>x.startsWith('/v1/players')).length, '| modal shown:', !!d.querySelector('#modal-name.show'));
console.log(process.exitCode ? 'SMOKE FAIL' : 'SMOKE OK');
