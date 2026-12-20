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
const firstTiles = ['p00', 'n03', 'n16', 'h03', 'n07']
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
  const landscape = { width: 844, height: 390 }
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
    const status = () => page.getAttribute('body', 'data-signal')
    const autopilot = () => page.getAttribute('#auto', 'aria-pressed')
    async function checkFlightBounds() {
      const { sky, hud, buffer, expected } = await page.evaluate(() => {
        const canvas = document.querySelector('#sky')
        const bounds = el => {
          const { left, top, right, bottom } = el.getBoundingClientRect()
          return [left, top, right, bottom]
        }
        const ratio = Math.min(devicePixelRatio, 1.45)
        return {
          sky: bounds(canvas), hud: bounds(document.querySelector('#hud')),
          buffer: [canvas.width, canvas.height],
          expected: [canvas.clientWidth, canvas.clientHeight].map(v => Math.floor(v * ratio))
        }
      })
      assert.deepEqual(sky, hud, 'O cenário precisa cobrir toda a tela atrás dos controles')
      assert.deepEqual(buffer, expected, 'A resolução do voo ficou desatualizada')
    }
    async function rotate(size) {
      await page.setViewportSize(size)
      await page.waitForFunction(({ width, height }) => innerWidth === width && innerHeight === height, size)
      // Espere o navegador atualizar o layout e a câmera depois do giro.
      if (size.width > size.height) await gone('#rotateHint')
      await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))))
      assert.ok(await page.isHidden('#rotateHint'), 'A dica reapareceu depois de girar o celular')
      await checkFlightBounds()
    }
    async function photoCount() {
      const value = (await page.textContent('#photoCount')).trim()
      assert.match(value, /^\d+$/, 'O contador precisa exibir a quantidade de fotos')
      return Number(value)
    }
    async function checkVerdictButton() {
      if (await photoCount() === 0) {
        assert.ok(await page.isHidden('#photos'), 'Sem áreas na fila, o botão deve ficar oculto')
        return
      }
      const button = page.locator('#photos:enabled')
      await button.waitFor({ state: 'visible' })
      await button.locator('#photoCount').waitFor({ state: 'visible' })
      assert.match(await button.innerText(), /Dar\s+veredito/i)
      const controls = page.locator('#action:visible, #tools:visible, #stats:visible, [data-key]:visible')
      const { rect, overlaps } = await controls.evaluateAll(elements => {
        const rect = document.querySelector('#photos').getBoundingClientRect()
        const overlaps = elements.filter(el => {
          const box = el.getBoundingClientRect()
          return rect.left < box.right && rect.right > box.left &&
            rect.top < box.bottom && rect.bottom > box.top
        }).map(el => el.id || el.dataset.key)
        return { rect: rect.toJSON(), overlaps }
      })
      const { width, height } = page.viewportSize()
      const message = 'Dar veredito em ' + width + 'px ' + JSON.stringify(rect)
      assert.ok(rect.top + rect.height / 2 >= height * .65, 'Botão muito alto ' + message)
      assert.ok(rect.left >= 0 && rect.top >= 0 && rect.right <= width &&
        rect.bottom <= height, 'Botão fora da tela ' + message)
      assert.deepEqual(overlaps, [], 'Controles sobrepostos a ' + message + ' ' + overlaps.join(', '))
    }
    async function stillOnGround() {
      assert.ok(await page.isHidden('#rotateHint'), 'A dica de rotação apareceu na abertura')
      assert.ok(await page.isHidden('#tutorial'), 'O guia apareceu por cima da abertura')
      assert.ok(await page.isHidden('#analysis'))
      assert.ok(!['flying', 'ready', 'paused'].includes(await status()), 'Atalho de voo ativo durante a abertura')
    }
    async function enterGame(path) {
      await page.waitForSelector('#s-intro')
      await stillOnGround()
      assert.match(await page.innerText('#s-intro'), /pista/i)
      assert.match(await page.innerText('#s-intro'), /áreas ainda não mapeadas, todo voto importa/i)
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
        assert.match(second, /coordenadas.*órgãos responsáveis/i)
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
      } else if (path === 'pending') {
        // Já há fotos, mas ainda não há respostas.
        await press('#b-resume:visible, #b-skip-intro:visible')
      } else {
        await press(path === 'resume' ? '#b-resume' : '#b-skip-intro')
      }
      await gone('#s-intro')
      await gone('#s-brief')
      await page.waitForSelector('#action:enabled', { timeout: 25000 })
      assert.equal(await page.getAttribute('body', 'data-signal'), 'idle', 'O voo começou sem comando')
      assert.equal(await page.locator('body.radar').count(), 0, 'O teste exige o voo 3D')
      if (!mobile) assert.ok(await page.isHidden('#rotateHint'), 'A dica de rotação apareceu no computador')
      await checkVerdictButton()
    }
    async function waitForPhotos(minimum) {
      await page.waitForFunction(n => Number(document.querySelector('#photoCount').textContent) >= n ||
        document.body.dataset.signal !== 'flying' || !document.querySelector('#analysis').hidden,
        minimum, { timeout: 45000 })
      assert.equal(await status(), 'flying', 'O avião parou ao receber uma foto')
      assert.ok(await page.isHidden('#analysis'), 'A análise abriu sem a pessoa tocar')
      assert.ok(await photoCount() >= minimum)
      await checkVerdictButton()
      const saved = await read(page, progress)
      assert.ok(saved.received >= saved.i + minimum, 'A fila de fotos não foi salva')
      // O HUD e o salvo são atualizados em momentos diferentes. Compare os dois
      // no mesmo quadro, mesmo que o piloto já tenha alcançado outro ponto.
      const marker = await page.waitForFunction(key => {
        const { received } = JSON.parse(localStorage.getItem(key))
        const pin = document.querySelector('#pin')
        const next = pin.innerText.match(/área\s*(\d{2})\b/i)
        if (!pin.getClientRects().length || !next || Number(next[1]) !== received || !pin.classList.contains('inside')) return false
        return { received, activeTile: pin.dataset.tile, latestTile: document.querySelector('#photos').dataset.tile }
      }, progress, { timeout: 10000 })
      const { received, activeTile, latestTile } = await marker.jsonValue()
      assert.equal(activeTile, firstTiles[received - 1], 'O marcador deve identificar a área sobrevoada')
      assert.equal(latestTile, firstTiles[received - 1], 'Dar veredito deve abrir a última área sobrevoada')
    }
    async function fly(guided = false, pending = 0) {
      assert.equal(await photoCount(), pending)
      await press('#action')
      await checkVerdictButton()
      if (guided) assert.equal(await page.innerText('#stepNo'), '2')
      await press('#warp')
      await waitForPhotos(pending + 1)
      if (guided) {
        assert.equal(await page.innerText('#stepNo'), '3')
        const hints = await page.locator('#tipBody:visible, #guide:visible').allInnerTexts()
        const instruction = /(?:toque|clique|aperte|pressione)[^.!?]{0,70}(?:botão|veredito|foto|imagem)|(?:abra|abrir|veja|ver)\s+(?:as?\s+)?(?:foto|imagem)/i
        assert.ok(hints.some(text => instruction.test(text)), 'Falta orientar como abrir a foto ' + hints.join(' / '))
      }
    }
    async function pauseManualFlight() {
      await page.keyboard.down('ArrowRight')
      try {
        await page.waitForSelector('#auto[aria-pressed="false"]', { state: 'attached' })
      } finally {
        await page.keyboard.up('ArrowRight')
      }
      assert.equal(await status(), 'flying')
      await press('#pause')
      assert.equal(await status(), 'paused')
      assert.equal(await autopilot(), 'false')
    }
    async function checkPhoto(tile, area) {
      await page.waitForSelector('#analysis')
      await frame.locator('#b-yes:enabled').waitFor()
      const img = frame.locator('#img-after[src$="' + tile + '_after.jpg"]')
      await img.waitFor({ state: 'attached' })
      await img.evaluate(el => el.decode())
      if (area) assert.match(await frame.locator('#m-title').innerText(), area)
    }
    async function openPhoto(tile, area) {
      assert.equal(await page.getAttribute('#photos', 'data-tile'), tile)
      await press('#photos')
      await checkPhoto(tile, area)
    }
    async function loadQueue(received) {
      const save = { ...veteran, received, i: 0, xp: 0, hits: 0, streak: 0, votes: {} }
      await page.evaluate(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)), { key: progress, save })
      await page.reload()
      await enterGame('pending')
      assert.equal(await photoCount(), received)
      await openPhoto('p00', /Área\s+01\b/i)
    }
    async function returnToFlight(expected, button = '#b-next') {
      await press(button, frame)
      await gone('#analysis')
      assert.equal(await status(), expected, 'Analisar uma foto mudou o estado do voo')
      if (expected === 'paused') assert.equal(await autopilot(), 'false', 'A análise reativou o piloto automático')
      await checkVerdictButton()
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
    if (mobile) {
      await page.waitForSelector('#rotateHint')
      await press('#stayPortrait')
      await gone('#rotateHint')
      assert.equal(await status(), 'idle')
    }
    await page.waitForSelector('#tutorial')
    assert.equal(await page.innerText('#stepNo'), '1')
    await press('#skipTutor')
    await gone('#tutorial')
    assert.equal(await page.evaluate(k => localStorage.getItem(k), guide), '1')
    await page.reload()
    await enterGame('skip')
    if (mobile) {
      await page.waitForSelector('#rotateHint')
      // Na horizontal, a barra do navegador pode recolher e deslocar o documento.
      await rotate({ width: 752, height: 335 })
      await rotate({ width: 752, height: 383 })
      await page.evaluate(() => {
        document.body.style.minHeight = 'calc(100dvh + 48px)'
        window.scrollTo(0, 48)
      })
      assert.equal(await page.evaluate(() => scrollY), 48)
      await checkFlightBounds()
      await page.evaluate(() => {
        window.scrollTo(0, 0)
        document.body.style.removeProperty('min-height')
      })
      await rotate(viewport)
      assert.equal(await status(), 'idle')
    }
    assert.ok(await page.isHidden('#tutorial'))
    assert.equal(Number(await page.innerText('#xp')), 0)
    if (mobile) {
      await press('#help')
      await press('#replay')
      await page.waitForSelector('#tutorial')
    }
    await fly(mobile)
    if (mobile) {
      await press('#warp')
      assert.match(await page.innerText('#warp'), /1×/)
      const before = await autopilot()
      assert.equal(await photoCount(), 1)
      const tile = await page.getAttribute('#photos', 'data-tile')
      assert.equal(tile, 'p00')
      for (const size of [landscape, viewport]) {
        await rotate(size)
        assert.equal(await status(), 'flying')
        assert.equal(await autopilot(), before)
        assert.equal(await photoCount(), 1)
        assert.equal(await page.getAttribute('#photos', 'data-tile'), tile)
        assert.ok(await page.isHidden('#analysis'))
        await checkVerdictButton()
      }
    } else {
      // O marcador pode estar desabilitado. Não deve existir outra forma de abrir a análise por ele.
      await page.locator('#pin').evaluate(pin => pin.click())
      assert.ok(await page.isHidden('#analysis'))
      assert.equal(await status(), 'flying')
      await press('#action')
      assert.match(await page.innerText('#warp'), /1×/)
      await press('#action')
      assert.match(await page.innerText('#warp'), /3×/)
      await waitForPhotos(2)
      await pauseManualFlight()
      const pending = await photoCount()
      assert.equal(pending, 2)
      await openPhoto('n03', /Área\s+02\b/i)
      await returnToFlight('paused', '#leave')
      await press('#previous')
      await checkPhoto('p00', /Área\s+01\b/i)
      await returnToFlight('paused', '#leave')
      assert.equal(await photoCount(), pending, 'Sair sem votar descartou uma foto')
      const before = await read(page, progress)
      assert.equal(before.i, 0)
      assert.equal(before.received, pending)
      assert.deepEqual(before.votes, {})
      await page.reload()
      await enterGame('pending')
      assert.equal(await photoCount(), pending, 'A fila não sobreviveu à recarga')
    }
    await openPhoto('p00', /Área\s+01\b/i)
    await press('#b-yes', frame)
    await press('#b-skip-aim', frame)
    assert.doesNotMatch(await frame.locator('body').textContent(), /navegador|voto na fila|voto recebido/i)
    await returnToFlight(mobile ? 'flying' : 'idle')
    const trained = await read(page, progress)
    assert.equal(trained.i, 1)
    assert.equal(trained.votes.p00, 'yes')
    assert.equal(await photoCount(), trained.received - trained.i)
    if (!mobile) assert.ok(trained.received >= 2)
    assert.equal(Number(await page.innerText('#xp')), trained.xp)
    assert.equal(api.attempts.length, 0, 'Treino não deve enviar votos')
    assert.deepEqual(await read(page, outbox) ?? [], [])
    console.log(viewport.width, 'abertura, tutorial, voo contínuo, fila de fotos e treino OK')

    if (mobile) {
      await page.reload()
      await enterGame('resume')
      assert.ok(await page.isHidden('#tutorial'))
      assert.equal(Number(await page.innerText('#xp')), trained.xp)
      assert.equal((await read(page, progress)).i, 1)
      // O aviso recomenda a posição horizontal sem impedir a decolagem em retrato.
      await page.waitForSelector('#rotateHint')
      await press('#action')
      await gone('#rotateHint')
      assert.equal(await status(), 'flying')
      console.log('dica de orientação, voo em retrato e rotação durante o voo OK')
    } else {
      // Restaure um salvo anterior com p00 na fila. Sobrevoe e avalie n03 antes de p00.
      await loadQueue(1)
      await returnToFlight('idle', '#leave')
      await fly(false, 1)
      await pauseManualFlight()
      await openPhoto('n03', /Área\s+02\b/i)
      await press('#b-no', frame)
      await returnToFlight('paused')
      assert.equal(await photoCount(), 1)
      await page.reload()
      await enterGame('pending')
      const outOfOrder = await read(page, progress)
      assert.equal(outOfOrder.received, 2)
      assert.equal(outOfOrder.votes.n03, 'no')
      assert.equal(outOfOrder.votes.p00, undefined)
      assert.equal(await photoCount(), 1)
      await openPhoto('p00', /Área\s+01\b/i)
      await returnToFlight('idle', '#leave')
      assert.equal(api.attempts.length, 0, 'O voto fora de ordem continua sendo treino')
      assert.deepEqual(await read(page, outbox) ?? [], [])
      console.log('área sobrevoada, anteriores e voto fora de ordem após recarga OK')

      // Duas áreas na mesma sessão de análise, com veredito apenas para a primeira.
      await loadQueue(3)
      await press('#b-yes', frame)
      await press('#b-skip-aim', frame)
      await press('#b-more', frame)
      await checkPhoto('n03', /Área\s+02\b/i)
      await returnToFlight('idle', '#leave')
      assert.equal(await photoCount(), 2)
      const sequential = await read(page, progress)
      assert.equal(sequential.received, 3)
      assert.equal(sequential.i, 1)
      assert.equal(sequential.votes.p00, 'yes')
      assert.equal(sequential.votes.n03, undefined)

      // A última área liberada não significa que o jogador já avaliou todas.
      await loadQueue(72)
      await returnToFlight('idle', '#leave')
      assert.equal(await photoCount(), 72)
      const full = await read(page, progress)
      assert.equal(full.i, 0)
      assert.equal(full.received, 72)
      assert.deepEqual(full.votes, {})
      assert.equal(api.attempts.length, 0)
      console.log('veredito sequencial, saída sem votar e limite de áreas OK')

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
      await pauseManualFlight()
      await openPhoto('n16')
      await press('#b-no', frame)
      assert.doesNotMatch(await frame.locator('#reveal').innerText(), /fila de envio|voto recebido/i)
      await returnToFlight('paused')
      const saved = await read(page, progress)
      assert.equal(saved.i, 3)
      assert.equal(saved.votes.n16, 'no')
      assert.ok(saved.received >= saved.i)
      assert.equal(await photoCount(), saved.received - saved.i)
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

      // Primeira área sem gabarito. O resultado mostra o impacto da análise.
      const candidate = { ...veteran, i: 5, received: 6 }
      await page.evaluate(({ progress, candidate }) => localStorage.setItem(progress, JSON.stringify(candidate)), { progress, candidate })
      await page.reload()
      await enterGame('resume')
      await openPhoto('g056')
      await press('#b-no', frame)
      await frame.locator('#reveal').waitFor()
      assert.equal(await frame.locator('#r-title').innerText(), 'Todo voto importa')
      assert.match(await frame.locator('#fb-text').innerText(), /órgãos responsáveis/i)
      await page.waitForFunction(k => JSON.parse(localStorage.getItem(k))?.length === 0, outbox)
      assert.equal(api.sent.at(-1).tile_id, 'g056')
      assert.doesNotMatch(await frame.locator('#reveal').innerText(), /fila de envio|voto recebido/i)
      console.log('impacto da análise em área sem gabarito e envio em segundo plano OK')
    }
    assert.deepEqual(errors, [])
  } finally {
    await context.close()
  }
}

async function checkTerrain(browser, origin) {
  const page = await browser.newPage()
  try {
    await simulateNetwork(page, origin)
    await page.goto(origin + '/web/voo/setores/rota.json')
    const catalog = require('../web/data/tiles.json')
    const route = require('../web/voo/setores/rota.json')
    assert.equal(route.length, 72)
    assert.equal(new Set(route.map(s => s.id)).size, route.length)
    assert.equal((await fs.stat(path.join(root, 'voo/setores-dem.bin'))).size, 72 * 64 * 64 * 2)
    for (const s of route) assert.equal(catalog.tiles[s.dem].id, s.id)
    // Compare the 128 x 128 native pixels around every ring against the
    // actual review image. Allow the normal JPEG to WebP encoding error.
    const worst = await page.evaluate(async sectors => {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 128
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      async function image(url) {
        const img = new Image()
        img.src = url
        await img.decode()
        return img
      }
      const maps = await Promise.all(['rio', 'area'].map(m => image('/web/voo/setores/' + m + '-flight.webp')))
      let worst = { error: 0 }
      for (const { id, x, z } of sectors) {
        const photo = await image('/web/img/' + id + '_after.jpg')
        ctx.drawImage(photo, 64, 64, 256, 256, 0, 0, 128, 128)
        const expected = ctx.getImageData(0, 0, 128, 128).data
        for (const map of maps) {
          ctx.drawImage(map, 1000 + x / 10 - 64, 1000 + z / 10 - 64, 128, 128, 0, 0, 128, 128)
          const actual = ctx.getImageData(0, 0, 128, 128).data
          let sum = 0
          for (let i = 0; i < actual.length; i++) sum += Math.abs(expected[i] - actual[i])
          const error = sum / (128 * 128 * 3)
          if (error > worst.error) worst = { error, id, file: map.src }
        }
      }
      return worst
    }, route)
    assert.ok(worst.error < 8, 'Área divergente da imagem de análise ' + JSON.stringify(worst))
    console.log('72 áreas nos dois mapas conferidas com as fotos e os índices do relevo. Maior erro médio RGB', worst.error.toFixed(2))
  } finally {
    await page.close()
  }
}

async function run() {
  await new Promise((ok, fail) => server.once('error', fail).listen(0, '127.0.0.1', ok))
  const origin = 'http://127.0.0.1:' + server.address().port
  let browser
  try {
    browser = await chromium.launch({ headless: true, channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
    await checkTerrain(browser, origin)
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
