import re
p='web/index.html'; s=open(p,encoding='utf-8').read()
def rep(a,b,count=1):
    global s
    assert a in s, 'NOT FOUND: '+a[:70]
    s=s.replace(a,b,count)

# ---------- CSS ----------
rep('.view{position:absolute;inset:0;cursor:none}\n.view.target{cursor:crosshair}\n.view img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block;transition:opacity .15s;user-select:none;-webkit-user-drag:none;pointer-events:none}',
    '.view{position:absolute;inset:0;cursor:grab;overflow:hidden}\n.view:active{cursor:grabbing}\n.view.target{cursor:crosshair}\n.view.zoomed{cursor:move}\n.layers{position:absolute;inset:0;transform-origin:0 0;will-change:transform}\n.view img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block;transition:opacity .15s;user-select:none;-webkit-user-drag:none;pointer-events:none}')
s=re.sub(r'/\* lupa \*/.*?\.lens\.show\{display:block\}\n','',s,flags=re.S)
rep('.toolbar{position:absolute;left:12px;right:12px;bottom:12px;display:flex;gap:6px;z-index:2}',
    '.toolbar{position:absolute;left:12px;right:12px;bottom:12px;display:flex;gap:6px;z-index:2}\n.toolbar .zoom{display:flex;gap:0;flex:1.3}\n.toolbar .zoom button{flex:1;border-radius:0}\n.toolbar .zoom button:first-child{border-radius:8px 0 0 8px}.toolbar .zoom button:last-child{border-radius:0 8px 8px 0}\n.toolbar .zoom .lvl{flex:.9;font-variant-numeric:tabular-nums}\n.zoomtip{position:absolute;right:12px;top:68px;font-family:var(--mono);font-size:10.5px;color:#fff;background:rgba(0,0,0,.55);padding:3px 7px;border-radius:4px;pointer-events:none;opacity:0;transition:opacity .2s}\n.zoomtip.show{opacity:1}')
rep('.fine{font-size:11.5px;color:var(--dim);margin-top:14px}',
    '.fine{font-size:11.5px;color:var(--dim);margin-top:14px}\n.sub{font-family:var(--display);font-weight:600;font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:var(--muted);margin:14px 0 8px}\n.log{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}\n.th{aspect-ratio:1/1;border-radius:8px;overflow:hidden;background:var(--surface);border:2px solid var(--line);position:relative}\n.th img{width:100%;height:100%;object-fit:cover;display:block}\n.th.todo::after{content:"?";position:absolute;inset:0;display:grid;place-items:center;font-family:var(--mono);color:var(--dim)}\n.th.cur{border-color:var(--accent);box-shadow:0 0 10px rgba(242,169,59,.4)}\n.th.ok{border-color:var(--ok)}.th.bad{border-color:var(--bad)}.th.skip{border-color:var(--dim);opacity:.6}.th.cand{border-color:var(--model)}\n.th i{position:absolute;right:3px;bottom:2px;font-family:var(--mono);font-size:10px;color:#fff;text-shadow:0 1px 2px #000;font-style:normal}\ncanvas#map{margin-top:10px}')

# ---------- HTML ----------
rep('<img id="img-after" alt="Recorte Sentinel-2 em cor natural">\n            <img id="img-fc" class="hidden" alt="Recorte Sentinel-2 em falsa cor (infravermelho)">\n            <img id="img-before" class="hidden" alt="Mesmo recorte em 2023">',
    '<div class="layers" id="layers"><img id="img-after" alt="Recorte Sentinel-2 em cor natural"><img id="img-fc" class="hidden" alt="Recorte Sentinel-2 em falsa cor (infravermelho)"><img id="img-before" class="hidden" alt="Mesmo recorte em 2023"></div>')
rep('<div class="lens" id="lens"></div>\n','<div class="zoomtip" id="zoomtip">roda do mouse: zoom · arraste: mover · 0: reset</div>\n')
rep('<button id="t-lens" aria-pressed="true" title="Lupa 2,5× (L)">Lupa</button>',
    '<div class="zoom"><button id="t-zout" title="Afastar (−)">−</button><button class="lvl" id="t-zlvl" title="Zoom atual · clique pra resetar (0)">1×</button><button id="t-zin" title="Aproximar (+)">+</button></div>')
rep('<div class="keys"><span><kbd>N</kbd> natural</span><span><kbd>F</kbd> infra</span><span><kbd>B</kbd> segurar 2023</span><span><kbd>L</kbd> lupa</span><span><kbd>↵</kbd> próximo</span></div>',
    '<div class="keys"><span><kbd>N</kbd> natural</span><span><kbd>F</kbd> infra</span><span><kbd>B</kbd> segurar 2023</span><span><kbd>+</kbd><kbd>−</kbd> zoom</span><span><kbd>0</kbd> reset</span><span><kbd>↵</kbd> próximo</span></div>')
old_aside = s[s.index('      <button role="tab" aria-selected="true" data-tab="placar">'):s.index('    <div class="tab" id="tab-patentes">')]
new_aside = '''      <button role="tab" aria-selected="true" data-tab="diario">Diário</button><button role="tab" aria-selected="false" data-tab="patentes">Patentes</button><button role="tab" aria-selected="false" data-tab="conquistas">Conquistas</button>
    </div>
    <div class="tab on" id="tab-diario">
      <div class="stats">
        <div class="stat you"><b id="s-you">—</b><span>sua precisão</span></div>
        <div class="stat model"><b id="s-model">—</b><span>radar</span></div>
        <div class="stat"><b id="s-found">0</b><span>pistas confirmadas</span></div>
        <div class="stat"><b id="s-fixed">0</b><span>alarmes barrados</span></div>
      </div>
      <div class="sub">Diário de bordo</div>
      <div class="log" id="log"></div>
      <div class="sub">Mapa da célula</div>
      <canvas id="map" width="640" height="456"></canvas>
      <div class="legend"><span><i style="background:var(--line2)"></i>na fila</span><span><i style="background:var(--ok)"></i>acertou</span><span><i style="background:var(--bad)"></i>errou</span><span><i style="background:var(--dim)"></i>pulou</span><span><i style="background:var(--model)"></i>candidata</span></div>
      <p class="fine">Precisão conta só recortes com gabarito que você respondeu; o radar é avaliado nos mesmos. Imagens Copernicus Sentinel-2 via Earth Search. Modelo Sec365/sec365-snn-pistas.</p>
    </div>
'''
s = s.replace(old_aside, new_aside)

# ---------- JS ----------
rep("state = { tiles:[], meta:null, order:[], i:0, xp:0, streak:0, votes:{}, badges:[], stars:[], hits:0, layer:'nat', before:false, lens:true,",
    "state = { tiles:[], meta:null, order:[], i:0, xp:0, streak:0, votes:{}, badges:[], stars:[], hits:0, layer:'nat', before:false, z:1, tx:0, ty:0,")
rep("sound:state.sound, lens:state.lens}", "sound:state.sound}")
rep(",sound:s.sound!==false,lens:s.lens!==false});", ",sound:s.sound!==false});")
rep("$('t-sound').setAttribute('aria-pressed', state.sound); $('t-lens').setAttribute('aria-pressed', state.lens);", "$('t-sound').setAttribute('aria-pressed', state.sound);")
rep("<div><b>Lupa <kbd>L</kbd></b><span>Zoom de 2,5× seguindo o mouse. Pista tem 2 a 3 pixels de largura.</span></div>",
    "<div><b>Zoom <kbd>+</kbd> <kbd>−</kbd></b><span>Roda do mouse ou botões, até 4×. Com zoom, arraste pra mover. Pista tem 2 a 3 pixels de largura.</span></div>")
rep("p00:'<b>Treino 1.</b> Passe a lupa na linha clara", "p00:'<b>Treino 1.</b> Dê zoom (roda do mouse ou +) na linha clara")
rep("state.answered=false; state.phase='vote'; state.pendingVote=null; state.layer='nat'; state.before=false;",
    "state.answered=false; state.phase='vote'; state.pendingVote=null; state.layer='nat'; state.before=false; setZoom(1,0,0);")
rep("  renderStreak(); renderPips(); drawMap(); ringAnim(); updateStats();\n}", "  renderStreak(); renderPips(); renderLog(); drawMap(); ringAnim(); updateStats();\n}")
start=s.index('/* lupa */'); end=s.index('/* XP */')
zoom='''/* zoom como ferramenta */
const layers=$('layers'); let ztipT;
function clampT(){ const r=$('view').getBoundingClientRect(); const W=r.width,H=r.height; state.tx=Math.min(0,Math.max(W-W*state.z,state.tx)); state.ty=Math.min(0,Math.max(H-H*state.z,state.ty)); }
function setZoom(z,tx,ty){ state.z=Math.min(4,Math.max(1,z)); state.tx=tx; state.ty=ty; if(state.z===1){ state.tx=0; state.ty=0; } else clampT();
  layers.style.transform=`translate(${state.tx}px,${state.ty}px) scale(${state.z})`; $('t-zlvl').textContent=state.z.toFixed(1).replace('.0','')+'×'; $('view').classList.toggle('zoomed', state.z>1); }
function zoomAt(factor, mx, my){ const z2=Math.min(4,Math.max(1,state.z*factor)); if(z2===state.z) return; const k=z2/state.z; setZoom(z2, mx-(mx-state.tx)*k, my-(my-state.ty)*k); }
function zoomBtn(factor){ const r=$('view').getBoundingClientRect(); zoomAt(factor, r.width/2, r.height/2); showZtip(); }
function showZtip(){ $('zoomtip').classList.add('show'); clearTimeout(ztipT); ztipT=setTimeout(()=>$('zoomtip').classList.remove('show'),1800); }
$('view').addEventListener('wheel', e=>{ if(state.phase==='reveal') return; e.preventDefault(); const r=$('view').getBoundingClientRect(); zoomAt(e.deltaY<0?1.25:1/1.25, e.clientX-r.left, e.clientY-r.top); showZtip(); }, {passive:false});
$('view').addEventListener('dblclick', ()=>{ setZoom(1,0,0); });
function viewToImage(e){ const r=$('view').getBoundingClientRect(); const x=e.clientX-r.left, y=e.clientY-r.top; return {fx:((x-state.tx)/state.z)/r.width, fy:((y-state.ty)/state.z)/r.height}; }

'''
s=s[:start]+zoom+s[end:]
rep("if(state.phase!=='target') return; const r=$('view').getBoundingClientRect(); const fx=(e.clientX-r.left)/r.width, fy=(e.clientY-r.top)/r.height; if(fx<0||fy<0||fx>1||fy>1) return;",
    "if(state.phase!=='target') return; const {fx,fy}=viewToImage(e); if(fx<0||fy<0||fx>1||fy>1) return;")
rep("  state.phase='reveal'; state.answered=true; $('view').classList.remove('target'); $('target-prompt').classList.remove('show');",
    "  state.phase='reveal'; state.answered=true; $('view').classList.remove('target'); $('target-prompt').classList.remove('show'); setZoom(1,0,0);")
rep("['b-no','b-yes','b-skip'].forEach(id=>$(id).disabled=true); lens.classList.remove('show');", "['b-no','b-yes','b-skip'].forEach(id=>$(id).disabled=true);")
rep("  lensSrc();\n}", "}")
rep("view.addEventListener('pointerdown', e=>{ if(e.button!==0) return; if(state.phase==='target'){ target(e); return; } if(state.answered) return; x0=e.clientX; y0=e.clientY; dx=0; moved=false; dragging=true; card.classList.add('drag'); view.setPointerCapture(e.pointerId); lens.classList.remove('show'); });\n  view.addEventListener('pointermove', e=>{ if(!dragging) return; dx=e.clientX-x0; if(Math.abs(dx)>6) moved=true; card.style.transform=`translateX(${dx}px) rotate(${dx/22}deg)`; hy.style.opacity=Math.min(1,Math.max(0,dx/90)); hn.style.opacity=Math.min(1,Math.max(0,-dx/90)); });\n  const end=()=>{ if(!dragging) return; dragging=false; card.classList.remove('drag'); card.classList.add('snap'); hy.style.opacity=0; hn.style.opacity=0;\n    if(dx>110) vote('yes'); else if(dx<-110) vote('no'); else { card.style.transform=''; setTimeout(()=>card.classList.remove('snap'),260); } };",
    "let panning=false, px=0, py=0, ptx=0, pty=0;\n  view.addEventListener('pointerdown', e=>{ if(e.button!==0) return; if(state.phase==='target'){ target(e); return; } if(state.answered) return; view.setPointerCapture(e.pointerId);\n    if(state.z>1){ panning=true; px=e.clientX; py=e.clientY; ptx=state.tx; pty=state.ty; return; }\n    x0=e.clientX; y0=e.clientY; dx=0; moved=false; dragging=true; card.classList.add('drag'); });\n  view.addEventListener('pointermove', e=>{ if(panning){ setZoom(state.z, ptx+(e.clientX-px), pty+(e.clientY-py)); return; } if(!dragging) return; dx=e.clientX-x0; if(Math.abs(dx)>6) moved=true; card.style.transform=`translateX(${dx}px) rotate(${dx/22}deg)`; hy.style.opacity=Math.min(1,Math.max(0,dx/90)); hn.style.opacity=Math.min(1,Math.max(0,-dx/90)); });\n  const end=()=>{ if(panning){ panning=false; return; } if(!dragging) return; dragging=false; card.classList.remove('drag'); card.classList.add('snap'); hy.style.opacity=0; hn.style.opacity=0;\n    if(dx>110) vote('yes'); else if(dx<-110) vote('no'); else { card.style.transform=''; setTimeout(()=>card.classList.remove('snap'),260); } };")
rep("$('t-nat').onclick=()=>setLayer('nat'); $('t-fc').onclick=()=>setLayer('fc'); $('t-lens').onclick=toggleLens;",
    "$('t-nat').onclick=()=>setLayer('nat'); $('t-fc').onclick=()=>setLayer('fc'); $('t-zin').onclick=()=>zoomBtn(1.5); $('t-zout').onclick=()=>zoomBtn(1/1.5); $('t-zlvl').onclick=()=>setZoom(1,0,0);")
rep("else if(k==='b') beforeDown(); else if(k==='l') toggleLens(); });",
    "else if(k==='b') beforeDown(); else if(k==='+'||k==='='||k==='arrowup') zoomBtn(1.5); else if(k==='-'||k==='_') zoomBtn(1/1.5); else if(k==='0') setZoom(1,0,0); });")
rep("document.querySelectorAll('.tab').forEach(t=>t.classList.toggle('on', t.id==='tab-'+b.dataset.tab)); if(b.dataset.tab==='mapa') drawMap(); });",
    "document.querySelectorAll('.tab').forEach(t=>t.classList.toggle('on', t.id==='tab-'+b.dataset.tab)); if(b.dataset.tab==='diario'){ drawMap(); renderLog(); } });")
rep("if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !$('tab-mapa').classList.contains('on')) return;",
    "if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !$('tab-diario').classList.contains('on')) return;")
rep("function renderStreak(){", '''function renderLog(){
  const m = missionOf(state.i); const [a,b] = m<0 ? [0,2] : missionRange(m);
  $('log').innerHTML = state.order.slice(a,b).map((id,k)=>{ const t=state.tiles.find(x=>x.id===id); const v=state.votes[id]; const idx=a+k; let c='todo', lab='';
    if(idx===state.i){ c='cur'; } else if(v){ if(v==='skip'){ c='skip'; lab='?'; } else if(t.truth==='desconhecido'){ c='cand'; lab=v==='yes'?'P':'N'; } else { const ok=(v==='yes')===(t.truth==='pista'); c=ok?'ok':'bad'; lab=t.truth==='pista'?'P':'N'; } }
    const img = c==='todo' ? '' : `<img src="img/${id}_after.jpg" alt="">`;
    const lbl = {todo:'na fila',cur:'agora',skip:'pulou',cand:'candidata',ok:'acertou',bad:'errou'}[c];
    return `<div class="th ${c}" title="${idx-a+1}: ${lbl}">${img}<i>${lab}</i></div>`; }).join('');
}
function renderStreak(){''')
rep("  renderStreak(); checkBadges(); renderPips(); updateStats(); drawMap(); save(); $('b-next').focus();",
    "  renderStreak(); checkBadges(); renderPips(); renderLog(); updateStats(); drawMap(); save(); $('b-next').focus();")
open(p,'w',encoding='utf-8').write(s)
print('lens refs left:', len(re.findall(r'\blens\b', s)), '| toggleLens:', s.count('toggleLens'), '| lensSrc:', s.count('lensSrc'), '| tab-placar:', s.count('tab-placar'))
