p='web/index.html'; s=open(p,encoding='utf-8').read()
def rep(a,b):
    global s
    assert a in s, 'NOT FOUND: '+a[:70]
    s=s.replace(a,b,1)

# ---------- CSS ----------
rep('.fine{font-size:11.5px;color:var(--dim);margin-top:14px}',
'''.fine{font-size:11.5px;color:var(--dim);margin-top:14px}
.rank-list{display:grid;gap:4px}
.rrow{display:grid;grid-template-columns:28px 1fr auto auto;gap:8px;align-items:center;padding:6px 10px;border:1px solid var(--line);border-radius:8px;background:var(--surface);font-size:13px}
.rrow.me{border-color:var(--accent);background:linear-gradient(90deg,rgba(242,169,59,.12),var(--surface))}
.rrow b{font-family:var(--display)}.rrow .n{font-family:var(--mono);font-size:12px;color:var(--muted);font-variant-numeric:tabular-nums}
.rrow .pts{font-family:var(--display);font-weight:800;color:var(--accent)}
.sync{font-family:var(--mono);font-size:11px;color:var(--muted);margin-top:8px}
.sync.err{color:var(--bad)}
.modal{position:fixed;inset:0;background:rgba(6,14,12,.78);display:none;align-items:center;justify-content:center;z-index:20;padding:16px}
.modal.show{display:flex}
.modal .box{background:var(--surface);border:1px solid var(--accent);border-radius:16px;padding:22px;max-width:420px;width:100%;box-shadow:var(--shadow)}
.modal h3{font-family:var(--display);font-weight:800;font-size:22px;margin:0 0 6px;letter-spacing:-.02em}
.modal p{color:var(--muted);font-size:14px;margin:0 0 14px}
.modal input{width:100%;font:inherit;font-size:16px;padding:11px 12px;border-radius:10px;border:1px solid var(--line2);background:var(--ground2);color:var(--ink);margin-bottom:12px}
.modal .row{display:flex;gap:8px;justify-content:flex-end}''')

# ---------- HTML ----------
rep('<button role="tab" aria-selected="false" data-tab="conquistas">Conquistas</button>',
    '<button role="tab" aria-selected="false" data-tab="conquistas">Conquistas</button><button role="tab" aria-selected="false" data-tab="ranking">Ranking</button>')
rep('    <div class="tab" id="tab-conquistas"><div class="badges" id="badges"></div></div>',
'''    <div class="tab" id="tab-conquistas"><div class="badges" id="badges"></div></div>
    <div class="tab" id="tab-ranking">
      <div class="rank-list" id="rank-list"><div class="fine">carregando…</div></div>
      <div class="sync" id="sync">—</div>
      <p class="fine">Pontos e precisão são calculados no servidor a partir do gabarito, não do XP local. Votos nas candidatas alimentam o <a href="painel.html" style="color:var(--accent)">painel de consenso</a>, que gera o CSV para o órgão competente.</p>
      <button class="btn ghost sm" id="b-codename" style="margin-top:8px">Trocar codinome</button>
    </div>''')
rep('<div class="toast" id="toast">',
'''<div class="modal" id="modal-name"><div class="box"><h3>Seu codinome de patrulheiro</h3><p>Aparece no ranking público. Sem e-mail, sem senha: seu progresso fica neste navegador e seus votos vão pro servidor com esse nome.</p><input id="codename" maxlength="24" placeholder="ex.: Gavião do Tapajós" autocomplete="off"><div class="row"><button class="btn ghost sm" id="b-name-skip">Jogar anônimo</button><button class="btn sm" id="b-name-ok">Confirmar</button></div></div></div>
<div class="toast" id="toast">''')

# ---------- JS ----------
rep("const MISSION_SIZE = 12, SPEED_MS = 8000;",
'''const MISSION_SIZE = 12, SPEED_MS = 8000;
const API_DEFAULT = 'https://prozac-planned-furniture-interactive.trycloudflare.com';
const API = (new URLSearchParams(location.search).get('api') || (()=>{ try{ return localStorage.getItem('pistas-api'); }catch(e){ return null; } })() || API_DEFAULT).replace(/\\/$/, '');''')

rep("function save(){ try{ localStorage.setItem('patrulha-v3',",
'''/* ---------- servidor: jogador, fila de votos, ranking ---------- */
const net = { player:null, outbox:[], busy:false, ok:null };
function loadNet(){ try{ net.player=JSON.parse(localStorage.getItem('patrulha-player')||'null'); net.outbox=JSON.parse(localStorage.getItem('patrulha-outbox')||'[]'); }catch(e){} }
function saveNet(){ try{ localStorage.setItem('patrulha-player', JSON.stringify(net.player)); localStorage.setItem('patrulha-outbox', JSON.stringify(net.outbox)); }catch(e){} }
function uuid(){ return (crypto.randomUUID ? crypto.randomUUID() : 'p-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,10)); }
async function api(path, body){ const r = await fetch(API+path, body ? {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)} : undefined); if(!r.ok) throw new Error('HTTP '+r.status); return r.json(); }
async function registerPlayer(codename){
  if(!net.player) net.player={id:uuid(), codename:codename||'Patrulheiro', synced:false}; else net.player.codename=codename||net.player.codename;
  saveNet(); try{ const r=await api('/v1/players',{id:net.player.id, codename:net.player.codename}); net.player.id=r.id; net.player.synced=true; saveNet(); setSync(true); }catch(e){ setSync(false, e); }
}
function queueVote(t, v, aim, elapsed){ if(!net.player) net.player={id:uuid(), codename:'Patrulheiro', synced:false}; net.outbox.push({player_id:net.player.id, tile_id:t.id, vote:v, aim:aim?[+aim.fx.toFixed(3),+aim.fy.toFixed(3)]:null, elapsed_ms:Math.round(elapsed||0)}); saveNet(); flushVotes(); }
async function flushVotes(){
  if(net.busy || !net.outbox.length) return; net.busy=true;
  try{ if(net.player && !net.player.synced) await api('/v1/players',{id:net.player.id, codename:net.player.codename}).then(()=>{ net.player.synced=true; saveNet(); });
    while(net.outbox.length){ await api('/v1/votes', net.outbox[0]); net.outbox.shift(); saveNet(); }
    setSync(true); }
  catch(e){ setSync(false, e); }
  finally{ net.busy=false; }
}
function setSync(ok, err){ net.ok=ok; const el=$('sync'); if(!el) return; el.className='sync'+(ok?'':' err'); el.textContent = ok ? `sincronizado · ${net.player?net.player.codename:'anônimo'} · ${net.outbox.length} na fila` : `servidor fora do ar (${err&&err.message||'?'}) · ${net.outbox.length} voto(s) guardados pra reenviar`; }
async function loadRank(){
  const el=$('rank-list'); try{ const r=await api('/v1/leaderboard?limit=20'+(net.player?'&player_id='+encodeURIComponent(net.player.id):''));
    const rows=r.top.map(p=>`<div class="rrow ${p.me?'me':''}"><span class="n">${p.rank}</span><b>${esc(p.codename)}</b><span class="n">${p.precision===null?'—':Math.round(p.precision*100)+'%'}</span><span class="pts">${p.points}</span></div>`);
    if(r.me && r.me.rank>20) rows.push(`<div class="rrow me"><span class="n">${r.me.rank}</span><b>${esc(r.me.codename)}</b><span class="n">${r.me.precision===null?'—':Math.round(r.me.precision*100)+'%'}</span><span class="pts">${r.me.points}</span></div>`);
    el.innerHTML = rows.join('') || '<div class="fine">ninguém votou ainda. Seja o primeiro.</div>';
    el.dataset.summary = `${r.players} patrulheiro${r.players===1?'':'s'}, ${r.votes} votos`; setSync(true); return r; }
  catch(e){ el.innerHTML='<div class="fine">ranking indisponível agora.</div>'; setSync(false, e); return null; }
}
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function askName(cb){ const m=$('modal-name'); $('codename').value = net.player ? (net.player.codename==='Patrulheiro'?'':net.player.codename) : ''; m.classList.add('show'); setTimeout(()=>$('codename').focus(),50);
  const done=(name)=>{ m.classList.remove('show'); registerPlayer(name); if(cb) cb(); };
  $('b-name-ok').onclick=()=>done($('codename').value.trim()||'Patrulheiro'); $('b-name-skip').onclick=()=>done('Patrulheiro'); $('codename').onkeydown=e=>{ if(e.key==='Enter') $('b-name-ok').click(); }; }

function save(){ try{ localStorage.setItem('patrulha-v3',''')

# chamar loadNet no load()
rep("  state.tiles = d.tiles; state.meta = d.meta;", "  state.tiles = d.tiles; state.meta = d.meta; loadNet(); flushVotes(); loadRank();")

# pedir codinome ao entrar na missão 1 (primeiro recorte fora do treino)
rep("  if (m<0 && state.i===2){ showTile(); toast('✓','Treino concluído','Agora é pra valer: Missão 1, setor '+SECTORS[0]+'. O cronômetro de 8 s dá bônus, não penaliza.'); return; }",
    "  if (m<0 && state.i===2){ showTile(); toast('✓','Treino concluído','Agora é pra valer: Missão 1, setor '+SECTORS[0]+'. O cronômetro de 8 s dá bônus, não penaliza.'); if(!net.player) askName(); return; }")
rep("$('b-skip-intro').onclick = ()=>{ state.i = Math.max(state.i, 2); show('s-game'); showTile(); };",
    "$('b-skip-intro').onclick = ()=>{ state.i = Math.max(state.i, 2); show('s-game'); showTile(); if(!net.player) askName(); };")

# enviar voto no resolve (controles e candidatas), com mira e tempo
rep("  const t=cur(), v=state.pendingVote; state.votes[t.id]=v; if(aim) state.votes[t.id+':aim']=[+aim.fx.toFixed(3),+aim.fy.toFixed(3)];",
    "  const t=cur(), v=state.pendingVote; state.votes[t.id]=v; if(aim) state.votes[t.id+':aim']=[+aim.fx.toFixed(3),+aim.fy.toFixed(3)];\n  if (missionOf(state.i)>=0) queueVote(t, v, aim, state.elapsed);")

# ranking no debrief
rep("  $('b-next-mission').textContent = state.i>=state.order.length ? 'Ver resultado final' : `Missão ${m+2}: setor ${SECTORS[(m+1)%SECTORS.length]}`;\n  show('s-debrief');",
    "  $('b-next-mission').textContent = state.i>=state.order.length ? 'Ver resultado final' : `Missão ${m+2}: setor ${SECTORS[(m+1)%SECTORS.length]}`;\n  show('s-debrief');\n  flushVotes().then(loadRank).then(r=>{ if(r&&r.me) $('d-text').textContent += ` No ranking público você está em ${r.me.rank}º de ${r.players}, com ${r.me.points} pontos.`; });")

# botão trocar codinome + aba ranking recarrega
rep("document.querySelectorAll('.tabs button').forEach(b=>b.onclick=()=>{",
    "$('b-codename').onclick=()=>askName(loadRank);\ndocument.querySelectorAll('.tabs button').forEach(b=>b.onclick=()=>{")
rep("if(b.dataset.tab==='diario'){ drawMap(); renderLog(); } });", "if(b.dataset.tab==='diario'){ drawMap(); renderLog(); } if(b.dataset.tab==='ranking'){ flushVotes().then(loadRank); } });")
open(p,'w',encoding='utf-8').write(s)

# painel: default da API
q='web/painel.html'; t=open(q,encoding='utf-8').read()
t=t.replace("(location.hostname.endsWith('github.io') ? 'https://pistas-api.newage.games' : '')", "'https://prozac-planned-furniture-interactive.trycloudflare.com'")
open(q,'w',encoding='utf-8').write(t)
print('patched')
