p='web/index.html'; s=open(p,encoding='utf-8').read()
def rep(a,b):
    global s
    assert a in s, 'NOT FOUND: '+a[:70]
    s=s.replace(a,b,1)

# CSS: reveal vira modal central com blur
rep('.reveal{position:absolute;left:0;right:0;bottom:0;border-radius:0 0 18px 18px;background:linear-gradient(180deg,rgba(12,24,22,0),rgba(12,24,22,.92) 22%,rgba(12,24,22,.97));padding:34px 16px 14px;transform:translateY(100%);transition:transform .3s cubic-bezier(.2,.9,.3,1);z-index:6;display:grid;gap:8px}\n.reveal{visibility:hidden;pointer-events:none}\n.reveal.show{transform:none;visibility:visible;pointer-events:auto}',
'''.reveal{position:fixed;inset:0;display:none;align-items:center;justify-content:center;padding:16px;background:rgba(6,14,12,.62);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);z-index:30}
.reveal.show{display:flex;animation:fadein .2s}
@keyframes fadein{from{opacity:0}}
.rbox{width:100%;max-width:460px;background:var(--surface);border:1px solid var(--line2);border-radius:18px;padding:22px 20px 18px;box-shadow:0 30px 80px rgba(0,0,0,.6);display:grid;gap:10px;animation:popin .35s cubic-bezier(.2,1.3,.4,1)}
@keyframes popin{from{transform:translateY(24px) scale(.88);opacity:0}}
.rtitle{font-family:var(--display);font-weight:800;font-size:clamp(30px,6vw,42px);letter-spacing:-.02em;line-height:1;margin:0 0 2px}
.rtitle.ok{color:var(--ok)}.rtitle.bad{color:var(--bad)}.rtitle.cand{color:var(--model)}
.rbox .fine{margin:0}''')
rep('  .reveal{position:static;transform:none;display:none;margin-top:8px;background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:12px}\n  .reveal.show{display:grid}', '  .rbox{padding:18px 16px 14px}')
rep('@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}.verdict.show span{opacity:1;transform:rotate(-6deg)}.reveal{transform:none}.reveal:not(.show){display:none}}',
    '@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}.verdict.show span{opacity:1;transform:rotate(-6deg)}}')
rep('.reveal .next{margin-left:auto;border:none;background:var(--accent);color:var(--accent-ink);border-radius:8px;padding:9px 16px;font-family:var(--display);font-weight:800}',
    '.reveal .next{margin-left:auto;border:none;background:var(--accent);color:var(--accent-ink);border-radius:10px;padding:12px 22px;font-family:var(--display);font-weight:800;font-size:16px}')

# HTML: caixa + título
rep('<div class="reveal" id="reveal">\n', '<div class="reveal" id="reveal"><div class="rbox">\n        <div class="rtitle" id="r-title"></div>\n')
rep('<button class="next" id="b-next">Próximo</button></div>\n', '<button class="next" id="b-next">Próximo</button></div>\n        <p class="fine" id="r-hint"></p>\n      </div>\n')

# JS: título e dica no popup
rep("$('fb-prob').textContent=t.prob.toFixed(2);", "$('r-title').textContent=$('verdict-txt').textContent; $('r-title').className='rtitle '+($('verdict').classList.contains('bad')?'bad':$('verdict').classList.contains('cand')?'cand':'ok'); $('r-hint').textContent = TOUCH ? '' : 'Enter avança';\n  $('fb-prob').textContent=t.prob.toFixed(2);")
open(p,'w',encoding='utf-8').write(s); print('popup patched')
