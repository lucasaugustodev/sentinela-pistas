p='web/index.html'; s=open(p,encoding='utf-8').read()
def rep(a,b):
    global s
    assert a in s, 'NOT FOUND: '+a[:70]
    s=s.replace(a,b,1)

# ---- HTML: botão lado a lado, container de comparação, botão pular mira
rep('<button id="t-before" aria-pressed="false" title="Segure pra comparar com 2023 (B)">2023</button>',
    '<button id="t-before" aria-pressed="false" title="Alternar com a imagem de 2023 (B)">2023</button>\n        <button id="t-side" aria-pressed="false" title="2023 e hoje lado a lado (S)">Lado a lado</button>')
rep('<div class="target-prompt" id="target-prompt"><b>Mira:</b> toque onde está a pista · <kbd>↵</kbd> pula</div>',
    '<div class="target-prompt" id="target-prompt"><span><b>Mira:</b> toque na foto onde está a pista</span> <button id="b-skip-aim">pular mira</button></div>')
rep('      <div class="coach" id="coach"></div>',
    '      <div class="compare" id="compare"><figure><img id="cmp-before" alt="Imagem de 2023"><figcaption id="cmp-before-cap">2023</figcaption></figure><figure><img id="cmp-after" alt="Imagem atual"><figcaption id="cmp-after-cap">hoje</figcaption></figure></div>\n      <div class="coach" id="coach"></div>')

# ---- CSS
rep('.target-prompt b{color:var(--accent)}',
    '.target-prompt b{color:var(--accent)}\n.target-prompt button{margin-left:8px;border:1px solid rgba(255,255,255,.35);background:transparent;color:#fff;border-radius:999px;padding:3px 10px;font-size:12px;font-family:var(--mono)}\n.target-prompt{pointer-events:auto}\n.compare{display:none;gap:8px}\n.stage.side .deck{display:none}.stage.side .compare{display:grid;grid-template-columns:1fr 1fr}\n.compare figure{margin:0;position:relative;border-radius:14px;overflow:hidden;border:1px solid var(--line2);background:#000;aspect-ratio:1/1}\n.compare img{width:100%;height:100%;object-fit:cover;display:block}\n.compare figcaption{position:absolute;left:10px;top:10px;font-family:var(--mono);font-size:11px;color:#fff;background:rgba(0,0,0,.6);padding:3px 7px;border-radius:4px}\n@media (max-width:600px){.stage.side .compare{grid-template-columns:1fr}}\n@media (hover:none){kbd{display:none}}')
rep('  .toolbar{position:static;margin-top:8px;gap:6px}', '  .toolbar{position:static;margin-top:8px;gap:6px;flex-wrap:wrap}\n  .toolbar .zoom{flex-basis:100%}')

# ---- JS: toque, textos adaptados, toggle 2023, lado a lado
rep("const MISSION_SIZE = 12, SPEED_MS = 8000;",
    "const MISSION_SIZE = 12, SPEED_MS = 8000;\nconst TOUCH = (window.matchMedia && window.matchMedia('(hover: none)').matches) || ('ontouchstart' in window && navigator.maxTouchPoints > 0);")
rep("const COACH = { p00:'<b>Treino 1.</b> Dê zoom (roda do mouse ou +) na linha clara, reta e estreita no centro, cortando a fazenda. Compare com as estradas: elas serpenteiam e continuam. Isso é uma pista. Arraste pra direita ou aperte →. Depois, toque nela pra ganhar o bônus de mira.', n03:'<b>Treino 2.</b> Só floresta. Aperte <b>F</b> pra ver em infravermelho: tudo vermelho, nenhum risco claro. Arraste pra esquerda ou aperte ←.' };",
    "const COACH = TOUCH ? { p00:'<b>Treino 1.</b> Faça a pinça pra dar zoom na linha clara, reta e estreita no centro, cortando a fazenda. Estradas serpenteiam e continuam; isso é uma pista. Arraste a foto pra direita ou toque em <b>É pista</b>. Depois, toque nela pra ganhar o bônus de mira.', n03:'<b>Treino 2.</b> Só floresta. Toque em <b>Infra</b>: tudo vermelho, nenhum risco claro. Arraste pra esquerda ou toque em <b>Não é pista</b>.' } : { p00:'<b>Treino 1.</b> Dê zoom (roda do mouse ou +) na linha clara, reta e estreita no centro, cortando a fazenda. Compare com as estradas: elas serpenteiam e continuam. Isso é uma pista. Arraste pra direita ou aperte →. Depois, clique nela pra ganhar o bônus de mira.', n03:'<b>Treino 2.</b> Só floresta. Aperte <b>F</b> pra ver em infravermelho: tudo vermelho, nenhum risco claro. Arraste pra esquerda ou aperte ←.' };")
rep("<div><b>2023 <kbd>B</kbd></b><span>Segure pra comparar com 3 anos atrás. Pista nova é a mais valiosa.</span></div><div><b>Zoom <kbd>+</kbd> <kbd>−</kbd></b><span>Roda do mouse ou botões, até 4×. Com zoom, arraste pra mover. Pista tem 2 a 3 pixels de largura.</span></div>",
    "<div><b>2023 <kbd>B</kbd> e Lado a lado <kbd>S</kbd></b><span>Alterne com a imagem de 3 anos atrás ou veja as duas juntas. Pista nova é a mais valiosa.</span></div><div><b>Zoom <kbd>+</kbd> <kbd>−</kbd></b><span>${TOUCH?'Pinça com dois dedos ou botões':'Roda do mouse ou botões'}, até 4×. Com zoom, arraste pra mover. Pista tem 2 a 3 pixels de largura.</span></div>")
rep("'Agora é pra valer: Missão 1, setor '+SECTORS[0]+'. O cronômetro de 8 s dá bônus, não penaliza.'", "'Agora é pra valer: Missão 1, setor '+SECTORS[0]+'. Responder em menos de 8 s dá bônus, não penaliza.'")
rep('<button class="next" id="b-next">Próximo ↵</button>', '<button class="next" id="b-next">Próximo</button>')

# toggle 2023 (clique) + lado a lado
rep("function beforeDown(){ if($('t-before').disabled||state.before) return; state.before=true; applyLayers(); }\nfunction beforeUp(){ if(!state.before) return; state.before=false; applyLayers(); }",
    "function beforeDown(){ if($('t-before').disabled||state.before) return; state.before=true; applyLayers(); }\nfunction beforeUp(){ if(!state.before) return; state.before=false; applyLayers(); }\nfunction beforeToggle(){ if($('t-before').disabled) return; state.before=!state.before; applyLayers(); }\nfunction sideToggle(force){ const t=cur(); if(!t||!t.date_before) return; state.side = force===undefined ? !state.side : force; $('stage').classList.toggle('side', state.side); $('t-side').setAttribute('aria-pressed', state.side); if(state.side){ $('cmp-before').src=`img/${t.id}_before.jpg`; $('cmp-after').src = state.layer==='fc' ? `img/${t.id}_after_fc.jpg` : `img/${t.id}_after.jpg`; $('cmp-before-cap').textContent=t.date_before; $('cmp-after-cap').textContent=t.date_after+(state.layer==='fc'?' · infra':''); } }")
rep("function setLayer(l){ state.layer=l; applyLayers(); }", "function setLayer(l){ state.layer=l; applyLayers(); if(state.side) sideToggle(true); }")
rep("state.answered=false; state.phase='vote'; state.pendingVote=null; state.layer='nat'; state.before=false; setZoom(1,0,0);",
    "state.answered=false; state.phase='vote'; state.pendingVote=null; state.layer='nat'; state.before=false; setZoom(1,0,0); state.side=false; $('stage').classList.remove('side'); $('t-side').setAttribute('aria-pressed',false);")
rep("$('t-before').disabled=!t.date_before;", "$('t-before').disabled=!t.date_before; $('t-side').disabled=!t.date_before;")
# ao entrar na mira ou revelar, sai do lado a lado
rep("    if (v==='yes' && (t.truth==='pista' || t.truth==='desconhecido')){ state.phase='target';", "    if(state.side) sideToggle(false);\n    if (v==='yes' && (t.truth==='pista' || t.truth==='desconhecido')){ state.phase='target';")
# eventos: clique alterna; teclado B segura; S lado a lado; botão pular mira
rep("$('t-before').addEventListener('pointerdown',beforeDown); $('t-before').addEventListener('pointerup',beforeUp); $('t-before').addEventListener('pointerleave',beforeUp); $('t-before').addEventListener('pointercancel',beforeUp); window.addEventListener('blur',beforeUp);",
    "$('t-before').onclick=beforeToggle; $('t-side').onclick=()=>sideToggle(); $('b-skip-aim').onclick=()=>{ if(state.phase==='target') resolve(null); };")
rep("else if(k==='b') beforeDown(); else if(k==='+'", "else if(k==='b') beforeDown(); else if(k==='s') sideToggle(); else if(k==='+'")
rep("document.addEventListener('keyup', e=>{ if(e.key.toLowerCase()==='b') beforeUp(); });", "document.addEventListener('keyup', e=>{ if(e.key.toLowerCase()==='b') beforeUp(); }); window.addEventListener('blur',beforeUp);")
rep("<span><kbd>B</kbd> segurar 2023</span>", "<span><kbd>B</kbd> segurar 2023</span><span><kbd>S</kbd> lado a lado</span>")
open(p,'w',encoding='utf-8').write(s); print('mobile3 patched')
