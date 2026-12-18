// Execute com npm test. Todos os pedidos externos são interceptados, inclusive no iframe.
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const http = require('node:http')
const path = require('node:path')
const { chromium } = require('playwright')

const root = path.resolve(__dirname, '..', 'web')
const progress = 'patrulha-voo-v1'
const guide = 'patrulha-guia-voo-v1'
const outbox = 'patrulha-outbox'
const veteran = {
  n: 72, i: 2, xp: 217, hits: 2, streak: 2, badges: [], stars: [], sound: false,
  votes: { p00: 'yes', n03: 'no' }
}
const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript',
  '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png',
  '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2'
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost')
    const name = decodeURIComponent(url.pathname)
    const file = path.resolve(root, name.slice(5) || 'index.html')
    if (req.method !== 'GET' || !name.startsWith('/web/') || !file.startsWith(root + path.sep)) {
      return res.writeHead(404).end()
    }
    const buf = await fs.readFile(file)
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' })
    res.end(buf)
  } catch {
    res.writeHead(404).end()
  }
})

async function simulateNetwork(page, origin) {
  const api = { online: false, attempts: [], sent: [] }
  await page.route('**/*', route => {
    const req = route.request()
    const url = new URL(req.url())
    const reply = json => route.fulfill({ json, headers: { 'access-control-allow-origin': '*' } })
    if (url.pathname.endsWith('/v1/votes') && req.method() === 'POST') {
      const vote = req.postDataJSON()
      api.attempts.push(vote)
      if (!api.online) return route.abort('internetdisconnected')
      api.sent.push(vote)
      return reply({ ok: true })
    }
    if (url.pathname.endsWith('/v1/players') && req.method() === 'POST') return reply(req.postDataJSON())
    if (url.pathname.endsWith('/v1/leaderboard')) return reply({ players: 0, votes: 0, top: [] })
    if (url.origin === origin && url.pathname.startsWith('/web/')) return route.continue()
    return route.abort('blockedbyclient')
  })
  return api
}

const read = (page, key) => page.evaluate(k => JSON.parse(localStorage.getItem(k)), key)

async function testFlight(browser, origin, mobile) {
  const viewport = mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 }
  const context = await browser.newContext({
    viewport, hasTouch: mobile, isMobile: mobile, serviceWorkers: 'block', locale: 'pt-BR'
  })
  try {
    const page = await context.newPage()
    page.setDefaultTimeout(12000)
    const errors = []
    page.on('pageerror', e => errors.push(e.message.slice(0, 250)))
    page.on('console', msg => {
      if (msg.type() === 'error' && /THREE\.|WebGL/i.test(msg.text())) errors.push(msg.text().slice(0, 300))
    })
    const api = await simulateNetwork(page, origin)
    const frame = page.frameLocator('#analysis')
    const press = (id, scope = page) => scope.locator(id)[mobile ? 'tap' : 'click']()
    const gone = id => page.locator(id).waitFor({ state: 'hidden' })
    const signal = 'body[data-signal="ready"]'
    async function stillOnGround() {
      assert.ok(await page.isHidden('#tutorial'), 'O guia apareceu por cima da abertura')
      assert.ok(await page.isHidden('#analysis'))
      const status = await page.getAttribute('body', 'data-signal')
      assert.ok(!['flying', 'ready', 'paused'].includes(status), 'Atalho de voo ativo durante a abertura')
    }
    async function enterGame(path) {
      await page.waitForSelector('#s-intro')
      await stillOnGround()
      assert.match(await page.innerText('#s-intro'), /pista/i)
      if (path === 'briefing') {
        // As setas não pilotam por baixo da abertura. Enter só ativa o botão focado.
        await page.keyboard.press('ArrowLeft')
        await stillOnGround()
        await page.locator('#b-start').press('Enter')
        await page.waitForSelector('#s-brief')
        await stillOnGround()
        const first = await page.innerText('#s-brief')
        await page.keyboard.press('w')
        await stillOnGround()
        await press('#b-brief-next')
        const second = await page.innerText('#s-brief')
        assert.notEqual(second, first)
        await stillOnGround()
        await press('#b-brief-back')
        assert.equal(await page.innerText('#s-brief'), first)
        await page.locator('#b-brief-next').press('Enter')
        assert.equal(await page.innerText('#s-brief'), second)
        await stillOnGround()
        await press('#b-brief-next')
        const third = await page.innerText('#s-brief')
        assert.ok(third !== first && third !== second)
        assert.match([first, second, third].join(' '), /satélite|Sentinel/i)
        await stillOnGround()
        await page.locator('#b-brief-next').press('Enter')
      } else {
        await press(path === 'resume' ? '#b-resume' : '#b-skip-intro')
      }
      await gone('#s-intro')
      await gone('#s-brief')
      await page.waitForSelector('#action:enabled', { timeout: 25000 })
      assert.equal(await page.getAttribute('body', 'data-signal'), 'idle', 'O voo começou sem comando')
      assert.equal(await page.locator('body.radar').count(), 0, 'O teste exige o voo 3D')
    }
    async function fly(guided = false) {
      await press('#action')
      if (guided) assert.equal(await page.innerText('#stepNo'), '2')
      await press('#warp')
      await page.waitForSelector(signal, { state: 'attached', timeout: 15000 })
      assert.match(await page.innerText('#action'), /Analisar imagem/i)
      if (guided) {
        assert.equal(await page.innerText('#stepNo'), '3')
        assert.match(await page.innerText('#tipBody'), /Analisar imagem/i)
      }
      await page.waitForSelector('#pin:enabled')
      assert.ok(await page.isHidden('#analysis'), 'A análise abriu sem a pessoa tocar')
    }
    async function open(id, tile) {
      await press(id)
      await page.waitForSelector('#analysis')
      await frame.locator('#b-yes:enabled').waitFor()
      const img = frame.locator('#img-after')
      await img.evaluate(el => el.decode())
      assert.ok((await img.getAttribute('src')).endsWith(tile + '_after.jpg'), 'Recorte esperado ' + tile)
    }
    async function resume() {
      await press('#b-next', frame)
      await gone('#analysis')
      await page.waitForSelector('body[data-signal="flying"]', { state: 'attached' })
    }

    // Uma partida 2D salva não pode marcar como concluído o tutorial nem o treino de voo.
    await page.addInitScript(old => {
      if (window === window.top && !sessionStorage.getItem('inicializado')) {
        localStorage.setItem('patrulha-v3', JSON.stringify(old))
        sessionStorage.setItem('inicializado', '1')
      }
    }, veteran)
    await page.goto(origin + '/web/')
    await enterGame(mobile ? 'skip' : 'briefing')
    await page.waitForSelector('#tutorial')
    assert.equal(await page.innerText('#stepNo'), '1')
    await press('#skipTutor')
    await gone('#tutorial')
    assert.equal(await page.evaluate(k => localStorage.getItem(k), guide), '1')
    await page.reload()
    await enterGame('skip')
    assert.ok(await page.isHidden('#tutorial'))
    assert.equal(Number(await page.innerText('#xp')), 0)
    if (mobile) {
      await press('#help')
      await press('#replay')
      await page.waitForSelector('#tutorial')
    }
    await fly(mobile)
    await open(mobile ? '#pin' : '#action', 'p00')
    if (mobile) {
      await press('#leave', frame)
      await gone('#analysis')
      await page.waitForSelector(signal, { state: 'attached' })
      assert.equal((await read(page, progress))?.i ?? 0, 0)
      await open('#action', 'p00')
    }
    await press('#b-yes', frame)
    await press('#b-skip-aim', frame)
    await resume()
    const trained = await read(page, progress)
    assert.equal(trained.i, 1)
    assert.equal(trained.votes.p00, 'yes')
    assert.equal(Number(await page.innerText('#xp')), trained.xp)
    assert.equal(api.attempts.length, 0, 'Treino não deve enviar votos')
    assert.deepEqual(await read(page, outbox) ?? [], [])
    console.log(viewport.width, 'abertura, tutorial, recarga, sinal, treino e retorno ao voo OK')

    if (mobile) {
      await page.reload()
      await enterGame('resume')
      assert.ok(await page.isHidden('#tutorial'))
      assert.equal(Number(await page.innerText('#xp')), trained.xp)
      assert.equal((await read(page, progress)).i, 1)
    } else {
      const player = { id: '064239b6-d089-42b2-8922-e27819e88710', codename: 'Teste', synced: true }
      await page.evaluate(({ progress, veteran, player }) => {
        localStorage.setItem(progress, JSON.stringify(veteran))
        localStorage.setItem('patrulha-player', JSON.stringify(player))
      }, { progress, veteran, player })
      await page.reload()
      await enterGame('resume')
      assert.ok(await page.isHidden('#tutorial'))
      assert.equal(Number(await page.innerText('#xp')), veteran.xp)
      await fly()
      await open('#pin', 'n16')
      await press('#b-no', frame)
      await resume()
      const saved = await read(page, progress)
      assert.equal(saved.i, 3)
      assert.equal(saved.votes.n16, 'no')
      assert.ok(saved.xp >= veteran.xp)
      const queue = await read(page, outbox)
      assert.equal(queue.length, 1)
      assert.equal(queue[0].player_id, player.id)
      assert.equal(queue[0].tile_id, 'n16')
      assert.equal(queue[0].vote, 'no')
      assert.equal(api.sent.length, 0)
      await page.reload()
      await enterGame('resume')
      assert.deepEqual(await read(page, outbox), queue)
      assert.equal(Number(await page.innerText('#xp')), saved.xp)
      api.online = true
      await frame.locator('body').evaluate(() => window.dispatchEvent(new Event('online')))
      await page.waitForFunction(k => JSON.parse(localStorage.getItem(k))?.length === 0, outbox)
      assert.deepEqual(api.sent, queue)
      console.log('progresso do voo, XP, fila offline e reenvio ao servidor simulado OK')
    }
    assert.deepEqual(errors, [])
  } finally {
    await context.close()
  }
}

async function run() {
  await new Promise((ok, fail) => server.once('error', fail).listen(0, '127.0.0.1', ok))
  const origin = 'http://127.0.0.1:' + server.address().port
  let browser
  try {
    browser = await chromium.launch({ headless: true, channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
    for (const mobile of [false, true]) await testFlight(browser, origin, mobile)
  } finally {
    server.close()
    await browser?.close()
  }
}

run().catch(e => {
  console.error(e.stack.slice(0, 1800))
  process.exitCode = 1
})
