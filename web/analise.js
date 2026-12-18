(() => {
'use strict';
if (window.top === window.self) { location.replace('./' + location.search); return; }
const $ = id => document.getElementById(id);
const MISSION_SIZE = 12, SPEED_MS = 8000;
const TOUCH = (window.matchMedia && window.matchMedia('(hover: none)').matches) || ('ontouchstart' in window && navigator.maxTouchPoints > 0);
const API_DEFAULT = 'https://prozac-planned-furniture-interactive.trycloudflare.com';
const API = (new URLSearchParams(location.search).get('api') || new URLSearchParams(parent.location.search).get('api') || (()=>{ try{ return localStorage.getItem('pistas-api'); }catch(e){ return null; } })() || API_DEFAULT).replace(/\/$/, '');
const RANKS = [
  {xp:0,   name:'Recruta',    img:'art/patente_recruta.jpg',    perk:'começa a patrulha'},
  {xp:120, name:'Observador', img:'art/patente_observador.jpg', perk:'já reconhece pistas pelo satélite'},
  {xp:360, name:'Analista',   img:'art/patente_analista.jpg',   perk:'ajuda a revisar as candidatas'},
  {xp:800, name:'Sentinela',  img:'art/patente_sentinela.jpg',  perk:'patente máxima da patrulha'},
];
const BADGES = [
  {id:'primeiro_voo', name:'Primeiro voo', desc:'Completou uma missão', ico:'✈'},
  {id:'olho_treinado', name:'Olho treinado', desc:'5 acertos seguidos em recortes com gabarito', ico:'◎'},
  {id:'ponto_cego', name:'Ponto cego', desc:'Achou uma pista que o radar deixou passar', ico:'◉'},
  {id:'contra_radar', name:'Contra o radar', desc:'Barrou 3 alarmes falsos do radar', ico:'⊘'},
  {id:'mira', name:'Mira certeira', desc:'Marcou a pista a menos de 200 m do alvo 5 vezes', ico:'✛'},
  {id:'precisao_total', name:'Precisão total', desc:'Acertou todos os controles de uma missão', ico:'★'},
];
const state = { tiles:[], meta:null, order:[], selected:null, received:0, start:0, completed:[], xp:0, streak:0, votes:{}, badges:[], stars:[], hits:0, layer:'nat', before:false, z:1, tx:0, ty:0, answered:false, phase:'vote', pendingVote:null, sound:false, t0:0, finished:false };
const audio = { ctx:null, beep(f,d=.08,type='sine',g=.05){ if(!state.sound) return; try{ this.ctx=this.ctx||new (window.AudioContext||window.webkitAudioContext)(); const o=this.ctx.createOscillator(),gn=this.ctx.createGain(); o.type=type; o.frequency.value=f; gn.gain.value=g; o.connect(gn); gn.connect(this.ctx.destination); o.start(); gn.gain.exponentialRampToValueAtTime(.0001,this.ctx.currentTime+d); o.stop(this.ctx.currentTime+d);}catch(e){} } };
const sfx = { ok(){audio.beep(660,.09); setTimeout(()=>audio.beep(990,.12),80);}, bad(){audio.beep(180,.18,'square',.04);}, skip(){audio.beep(400,.06,'triangle');}, badge(){[523,659,784,1046].forEach((f,i)=>setTimeout(()=>audio.beep(f,.15),i*90));}, cand(){audio.beep(520,.08,'triangle');}, sweep(){audio.beep(1200,.05,'sine',.02); setTimeout(()=>audio.beep(900,.05,'sine',.02),120);}, tick(){audio.beep(1500,.03,'square',.02);} };

/* ---------- servidor: jogador, fila de votos, ranking ---------- */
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
function setSync(ok, err){ receipt(); net.ok=ok; const el=$('sync'); if(!el) return; el.className='sync'+(ok?'':' err'); el.textContent = ok ? `online · ${net.player?net.player.codename:'anônimo'} · ${net.outbox.length} na fila` : `servidor fora do ar (${err&&err.message||'?'}) · ${net.outbox.length} voto(s) guardados pra reenviar`; }
async function loadRank(){
  const el=$('rank-list'); try{ const r=await api('/v1/leaderboard?limit=20'+(net.player?'&player_id='+encodeURIComponent(net.player.id):''));
    const rows=r.top.map(p=>`<div class="rrow ${p.me?'me':''}"><span class="n">${p.rank}</span><b>${esc(p.codename)}</b><span class="n">${p.precision===null?'—':Math.round(p.precision*100)+'%'}</span><span class="pts">${p.points}</span></div>`);
    if(r.me && r.me.rank>20) rows.push(`<div class="rrow me"><span class="n">${r.me.rank}</span><b>${esc(r.me.codename)}</b><span class="n">${r.me.precision===null?'—':Math.round(r.me.precision*100)+'%'}</span><span class="pts">${r.me.points}</span></div>`);
    el.innerHTML = rows.join('') || '<div class="fine">ninguém votou ainda. Seja o primeiro.</div>';
    el.dataset.summary = `${r.players} patrulheiro${r.players===1?'':'s'}, ${r.votes} votos`; setSync(true); return r; }
  catch(e){ el.innerHTML='<div class="fine">ranking indisponível agora.</div>'; setSync(false, e); return null; }
}
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

function askName(cb){
 const dialog=$('modal-name'), input=$('codename');
 input.value=net.player && net.player.codename!=='Patrulheiro'?net.player.codename:'';
 dialog.showModal();
 input.focus();
 function done(name){
  if(!dialog.open)return;
  dialog.close();
  registerPlayer(name || 'Patrulheiro');
  if(cb)cb();
 }
 $('name-form').onsubmit=e=>{e.preventDefault();done(input.value.trim());};
 $('b-name-skip').onclick=()=>done('');
 dialog.oncancel=e=>{e.preventDefault();done(net.player?.codename);};
}

// O número da área, o total de votos e o número de imagens coletadas são
// independentes. A identidade da foto nunca depende da posição na fila.
function answered(i){
 return i<state.start || !!state.votes[state.order[i]];
}
function openPhotos(){
 const open=[];
 for(let i=0;i<state.received;i++)if(!answered(i))open.push(i);
 return open;
}
function save(){
 const {received,start,completed,xp,streak,votes,badges,stars,hits,sound}=state;
 const i=received-openPhotos().length;
 try{localStorage.setItem('patrulha-voo-v1',JSON.stringify({
  n:state.tiles.length,i,received,start,completed,xp,streak,votes,badges,stars,hits,sound
 }));}catch(e){}
}
function show(id){
 for(const s of document.querySelectorAll('.screen'))s.classList.toggle('on',s.id===id);
 window.scrollTo(0,0);
}
function snapshot(){
 const open=openPhotos(),next=open[0]??state.received;
 const m=missionOf(next),[a,b]=m<0?[0,2]:missionRange(m);
 return {id:state.order[next]??null,index:state.received-open.length,total:state.order.length,xp:state.xp,
  received:state.received,pending:open.length,order:state.order.slice(),open,
  rank:rankFor(state.xp).name,mission:m+1,step:Math.min(b-a,next-a+1),count:b-a,sound:state.sound};
}
function emit(type){
 parent.dispatchEvent(new CustomEvent('patrulha:'+type,{detail:snapshot()}));
}
let active=false, serial=0, reportId=0;
function returnToFlight(){
 if(!active || $('modal-name').open)return;
 active=false;
 serial++;
 reportId++;
 state.phase='idle';
 state.selected=null;
 state.pendingVote=null;
 state.answered=false;
 $('reveal').hidden=true;
 $('toast').classList.remove('show');
 $('logbook').close();
 show(null);
 emit('voltar');
}
function syncSound(){
 $('t-sound').setAttribute('aria-pressed',state.sound);
 $('t-sound').textContent=state.sound?'Som ligado':'Som desligado';
}
window.definirSom=on=>{state.sound=!!on;syncSound();if(state.order.length)save();};
// Uma captura atrasada ou duplicada nunca libera a foto de outra área.
window.receberFoto=expectedId=>{
 if(!active && state.received<state.order.length && expectedId===state.order[state.received]){
  state.received++;
  save();
 }
 return snapshot();
};
window.abrirAnalise=index=>{
 if(active||!state.order.length)return false;
 const open=openPhotos();
 if(index===undefined && open.length===0 && state.received===state.order.length){
  active=true;
  finishAll();
  return true;
 }
 if(index===undefined)index=open[0];
 if(!open.includes(index))return false;
 active=true;
 state.selected=index;
 show('s-game');
 showTile();
 return true;
};
window.addEventListener('online',flushVotes);
async function load(){
  const res = await fetch('data/tiles.json'); if(!res.ok) throw new Error('HTTP '+res.status); const d = await res.json();
  state.tiles = d.tiles; state.meta = d.meta; loadNet();
  const byId = Object.fromEntries(d.tiles.map(t=>[t.id,t]));
  const tut = ['p00','n03'].filter(id=>byId[id]);
  const ctrl = d.tiles.filter(t=>!tut.includes(t.id) && t.truth!=='desconhecido').map(t=>t.id);
  const cand = d.tiles.filter(t=>t.truth==='desconhecido').map(t=>t.id);
  const order = [...tut];
  while (ctrl.length || cand.length){ const block = ctrl.splice(0,10); const cc = cand.splice(0,2); cc.forEach((id,k)=>block.splice(Math.min(block.length, 3+k*5), 0, id)); order.push(...block); }
  state.order = order;
  try{ const s = JSON.parse(localStorage.getItem('patrulha-voo-v1')||'null');
    if(s && s.n===d.tiles.length && Number.isInteger(s.i) && s.i>=0 && s.i<=order.length && Number.isFinite(s.xp) && s.xp>=0 && Array.isArray(s.badges) && s.votes && typeof s.votes==='object'){
      // No formato anterior, i era a primeira foto não respondida. Mantém
      // aquele prefixo mesmo quando o jogador reiniciou pulando o treino.
      const start=Number.isInteger(s.start)&&s.start>=0&&s.start<=s.i?s.start:s.i;
      const completed=Array.isArray(s.completed)?s.completed:[];
      if(!Array.isArray(s.completed)){
       for(let m=0;m<=missionOf(order.length-1);m++)if(missionRange(m)[1]<=s.i)completed.push(m);
      }
      const received=Math.max(start,Number.isInteger(s.received)?Math.min(order.length,s.received):s.i,
       order.reduce((n,id,k)=>s.votes[id]?k+1:n,0));
      Object.assign(state,{start,received,completed,
       xp:s.xp,streak:s.streak||0,votes:s.votes,badges:s.badges,stars:Array.isArray(s.stars)?s.stars:[],hits:s.hits||0,sound:s.sound!==false});
    }
  }catch(e){}
 if(!state.tiles.length || !byId.p00 || !byId.n03)throw Error('Recortes incompletos');
 if(!Array.isArray(net.outbox))net.outbox=[];
 // Uma recarga durante o veredito não deve perder nem repetir a premiação.
 for(let m=0;m<=missionOf(order.length-1);m++)if(readyForReport(m))awardMission(m);
 syncSound();renderBadges();updateXP();
 const params=new URLSearchParams(location.search).get('api')||new URLSearchParams(parent.location.search).get('api');
 if(params)$('consensus').href='painel.html?api='+encodeURIComponent(API);
 emit('pronta');
 flushVotes();
}

const cur = ()=> state.tiles.find(t=>t.id===state.order[state.selected]);
function missionOf(i){ return i<2 ? -1 : Math.floor((i-2)/MISSION_SIZE); }
function missionRange(m){ const a = 2+m*MISSION_SIZE; return [a, Math.min(a+MISSION_SIZE, state.order.length)]; }
function readyForReport(m){
 if(m<0||state.completed.includes(m))return false;
 const [a,b]=missionRange(m);
 if(b>state.received||a>=b)return false;
 for(let i=a;i<b;i++)if(!answered(i))return false;
 return true;
}
function missionGoal(m){ const [a,b]=missionRange(m); const total=state.order.slice(a,b).filter(id=>state.tiles.find(t=>t.id===id).truth!=='desconhecido').length; return {total, goal:Math.ceil(total*.8)}; }
const tips={
 p00:'A linha reta e clara no centro é uma pista. Escolha “É pista” e toque na linha para marcar o local.',
 n03:'Experimente o Infra. A mata fica vermelha, sem uma faixa reta. Escolha “Não é pista”.'
};
function tip(){
 if(state.phase==='target')return 'Toque no ponto da imagem onde você viu a pista ou envie sem marcar.';
 if(state.side)return 'Compare a imagem antiga com a recente. Toque em Comparar para voltar.';
 if(tips[cur().id])return tips[cur().id];
 if(state.before)return 'Este é o mesmo lugar em 2023. Volte à imagem atual para dar seu voto.';
 if(state.layer==='fc')return 'A mata fica vermelha e o solo exposto se destaca. Procure uma faixa reta de largura constante.';
 return 'Procure uma faixa reta e estreita. Use o zoom e compare com 2023 antes de votar.';
}
function setChoices(enabled){
 for(const id of ['b-yes','b-no','b-skip'])$(id).disabled=!enabled;
}
function showTile(){
 const t=cur(), loadId=++serial;
 state.answered=false;
 state.finished=false;
 state.phase='loading';
 state.pendingVote=null;
 state.before=false;
 state.layer='nat';
 state.side=false;
 setZoom(1,0,0);
 $('s-game').hidden=false;
 $('s-game').inert=false;
 $('stage').classList.remove('side');
 $('view').classList.remove('target');
 $('mark-me').classList.remove('show');
 $('mark-truth').classList.remove('show');
 $('question').textContent='Você vê uma pista de pouso?';
 $('question').focus({preventScroll:true});
 $('choices').hidden=false;
 $('b-skip-aim').hidden=true;
 $('t-side').setAttribute('aria-pressed',false);
 $('t-before').disabled=!t.date_before;
 $('t-side').disabled=!t.date_before;
 $('t-before').textContent=t.date_before?t.date_before.slice(0,4):'Sem 2023';
 $('timer').classList.remove('run');
 $('img-status').hidden=false;
 $('img-status').textContent='Abrindo imagem…';
 setChoices(false);
 const mission=missionOf(state.selected);
 $('m-title').textContent='Área '+String(state.selected+1).padStart(2,'0');
 $('m-prog').textContent=mission<0?'Treino':'Missão '+(mission+1);
 $('m-sector').textContent=mission<0?'Treino sem envio de votos':'Meta de '+missionGoal(mission).goal+' acertos';
 $('ov-position').textContent=t.lat.toFixed(4)+'°, '+t.lon.toFixed(4)+'°';
 const img=$('img-after');
 img.onload=()=>{
  if(loadId!==serial || !active || state.phase!=='loading')return;
  $('img-status').hidden=true;
  state.phase='vote';
  setChoices(true);
  state.t0=performance.now();
  $('timer').classList.add('run');
  sfx.sweep();
 };
 img.onerror=()=>{
  if(loadId===serial && active)$('img-status').textContent='A imagem não abriu. Volte ao voo e tente de novo.';
 };
 img.src='img/'+t.id+'_after.jpg';
 $('img-fc').src='img/'+t.id+'_after_fc.jpg';
 if(t.date_before)$('img-before').src='img/'+t.id+'_before.jpg';
 applyLayers();
 renderStreak();renderPips();renderLog();drawMap();updateStats();
}
function renderPips(){
  const m = missionOf(state.selected); const [a,b] = m<0 ? [0,2] : missionRange(m);
  $('pips').innerHTML = state.order.slice(a,b).map((id,k)=>{ const t=state.tiles.find(x=>x.id===id); const v=state.votes[id]; let c=''; if(a+k===state.selected) c='cur'; else if(v==='skip') c='skip'; else if(v && t.truth==='desconhecido') c='cand'; else if(v) c=((v==='yes')===(t.truth==='pista'))?'ok':'bad'; return `<i class="${c}"></i>`; }).join('');
}
function renderLog(){
  const m = missionOf(state.selected); const [a,b] = m<0 ? [0,2] : missionRange(m);
  $('log').innerHTML = state.order.slice(a,b).map((id,k)=>{ const t=state.tiles.find(x=>x.id===id); const v=state.votes[id]; const idx=a+k; let c='todo', lab='';
    if(idx===state.selected){ c='cur'; } else if(v){ if(v==='skip'){ c='skip'; lab='?'; } else if(t.truth==='desconhecido'){ c='cand'; lab=v==='yes'?'P':'N'; } else { const ok=(v==='yes')===(t.truth==='pista'); c=ok?'ok':'bad'; lab=t.truth==='pista'?'P':'N'; } }
    const img = c==='todo' ? '' : `<img src="img/${id}_after.jpg" alt="">`;
    const lbl = {todo:'na fila',cur:'agora',skip:'pulou',cand:'candidata',ok:'acertou',bad:'errou'}[c];
    return `<div class="th ${c}" title="${idx-a+1}: ${lbl}">${img}<i>${lab}</i></div>`; }).join('');
}
function renderStreak(){
 $('streak').textContent='Sequência de '+state.streak+' acertos';
}
function applyLayers(){
  const fc = state.layer==='fc' && !state.before;
  $('img-fc').classList.toggle('hidden', !fc); $('img-before').classList.toggle('hidden', !state.before); $('img-after').classList.toggle('hidden', fc||state.before);
  $('t-nat').setAttribute('aria-pressed', state.layer==='nat'&&!state.before); $('t-fc').setAttribute('aria-pressed', state.layer==='fc'&&!state.before); $('t-before').setAttribute('aria-pressed', state.before);
  const t=cur(); if(t) $('ov-date').textContent = (state.before?t.date_before:t.date_after).split('-').reverse().join('/')+(state.before?' · antes':'');
 $('tips').textContent=tip();
}
function setLayer(l){state.before=false;state.layer=l;applyLayers();if(state.side)sideToggle(true);}
function beforeDown(){ if($('t-before').disabled||state.before) return; if(state.side)sideToggle(false);state.before=true; applyLayers(); }
function beforeUp(){ if(!state.before) return; state.before=false; applyLayers(); }
function beforeToggle(){ if($('t-before').disabled) return; if(state.side)sideToggle(false);state.before=!state.before; applyLayers(); }
function sideToggle(force){ const t=cur(); if(!t||!t.date_before||state.phase==='target') return; state.side = force===undefined ? !state.side : force; $('stage').classList.toggle('side', state.side); $('t-side').setAttribute('aria-pressed', state.side); $('tips').textContent=tip();if(state.side){ beforeUp(); $('cmp-before').src=`img/${t.id}_before.jpg`; $('cmp-after').src = state.layer==='fc' ? `img/${t.id}_after_fc.jpg` : `img/${t.id}_after.jpg`; $('cmp-before-cap').textContent=t.date_before; $('cmp-after-cap').textContent=t.date_after+(state.layer==='fc'?' · infra':''); } }
/* zoom como ferramenta */
const layers=$('layers'); let ztipT;
function clampT(){ const r=$('view').getBoundingClientRect(); const W=r.width,H=r.height; state.tx=Math.min(0,Math.max(W-W*state.z,state.tx)); state.ty=Math.min(0,Math.max(H-H*state.z,state.ty)); }
function setZoom(z,tx,ty){ state.z=Math.min(4,Math.max(1,z)); state.tx=tx; state.ty=ty; if(state.z===1){ state.tx=0; state.ty=0; } else clampT();
  layers.style.transform=`translate(${state.tx}px,${state.ty}px) scale(${state.z})`; $('t-zlvl').textContent=state.z.toFixed(1).replace('.0','')+'×'; $('view').classList.toggle('zoomed', state.z>1); }
function zoomAt(factor, mx, my){ const z2=Math.min(4,Math.max(1,state.z*factor)); if(z2===state.z) return; const k=z2/state.z; setZoom(z2, mx-(mx-state.tx)*k, my-(my-state.ty)*k); }
function zoomBtn(factor){ if(state.side)sideToggle(false); const r=$('view').getBoundingClientRect(); zoomAt(factor, r.width/2, r.height/2); showZtip(); }
function showZtip(){ $('zoomtip').classList.add('show'); clearTimeout(ztipT); ztipT=setTimeout(()=>$('zoomtip').classList.remove('show'),1800); }
$('view').addEventListener('wheel', e=>{ if(state.phase==='reveal') return; e.preventDefault(); const r=$('view').getBoundingClientRect(); zoomAt(e.deltaY<0?1.25:1/1.25, e.clientX-r.left, e.clientY-r.top); showZtip(); }, {passive:false});
$('view').addEventListener('dblclick', ()=>{ setZoom(1,0,0); });
function viewToImage(e){ const r=$('view').getBoundingClientRect(); const x=e.clientX-r.left, y=e.clientY-r.top; return {fx:((x-state.tx)/state.z)/r.width, fy:((y-state.ty)/state.z)/r.height}; }
function gainXP(n){state.xp+=n;updateXP();}
function rankFor(xp){ return RANKS.filter(r=>xp>=r.xp).pop(); }
function updateXP(){
  const r=rankFor(state.xp); const next=RANKS[RANKS.indexOf(r)+1];
  $('rank-name').textContent=r.name; $('rank-img').src=r.img; $('rank-img').style.display='';
  $('xp-fill').style.width = next ? ((state.xp-r.xp)/(next.xp-r.xp)*100)+'%' : '100%';
  $('xp-num').textContent = next ? `${state.xp} / ${next.xp} XP` : `${state.xp} XP · máx`;
  renderRanks();
 $('diary-xp').textContent=$('xp-num').textContent;
}
function canAct(){
 return active && !$('logbook').open && !$('modal-name').open;
}
function vote(v){
 if(!canAct()||state.phase!=='vote'||state.answered||state.votes[cur().id])return;
 state.pendingVote=v;
 state.elapsed=performance.now()-state.t0;
 $('timer').classList.remove('run');
 setChoices(false);
 if(state.side)sideToggle(false);
 if(v==='yes'&&cur().truth!=='nao'){
  state.phase='target';
  $('question').textContent='Onde está a pista?';
  $('tips').textContent=tip();
  $('view').classList.add('target');
  $('t-side').disabled=true;
  $('choices').hidden=true;
  $('b-skip-aim').hidden=false;
  $('question').focus({preventScroll:true});
  sfx.tick();
 }else resolve(null);
}
function target(e){
  if(state.phase!=='target') return; const {fx,fy}=viewToImage(e); if(fx<0||fy<0||fx>1||fy>1) return;
  $('mark-me').style.left=(fx*100)+'%'; $('mark-me').style.top=(fy*100)+'%'; $('mark-me').classList.add('show');
  resolve({fx,fy});
}
function receipt(){
 if(!active||state.phase!=='reveal')return;
 const pending=net.outbox.some(item=>item.tile_id===cur().id);
 $('receipt').textContent=missionOf(state.selected)<0?'Este treino fica só no navegador.':pending?'Voto na fila de envio.':'Voto recebido pelo servidor.';
}
function resolve(aim){
 if(!canAct()||state.answered||!state.pendingVote||!['vote','target'].includes(state.phase))return;
 state.phase='reveal';state.answered=true;
  const t=cur(), v=state.pendingVote; state.votes[t.id]=v; if(aim) state.votes[t.id+':aim']=[+aim.fx.toFixed(3),+aim.fy.toFixed(3)];
  if (missionOf(state.selected)>=0) queueVote(t, v, aim, state.elapsed);
  const prevRank=rankFor(state.xp).name; const gains=[]; let total=0;
  const dist = aim ? Math.hypot(aim.fx-.5, aim.fy-.5)*1920 : null; // metros, janela de 1,92 km
  if (t.truth==='desconhecido'){
    if(v!=='skip'){ gains.push(['análise',3]); if(aim) gains.push(['localização registrada',2]); }
    sfx.cand();

  $('outcome').textContent='Candidata em análise';
  $('r-title').textContent=v==='skip'?'Tudo bem ter dúvida.':'Resposta registrada';
  $('fb-text').textContent='Ainda não há uma resposta confirmada para esta imagem. Ela não altera sua sequência de acertos.';
  } else {
    const truth=t.truth==='pista'; const correct = v==='skip'?null:((v==='yes')===truth); const modelRight=(t.model_says==='pista')===truth;
    if(correct===true){ state.streak++; gains.push(['acerto',10]); const sb=Math.min(state.streak-1,5)*2; if(sb) gains.push([`sequência ×${state.streak}`,sb]); if(state.elapsed<SPEED_MS) gains.push(['rápido (<8 s)',3]); if(!modelRight){ gains.push(['corrigiu o radar',10]); if(truth) state.pontoCego=true; }
      if(aim){ if(dist<=200){ gains.push(['mira certeira',6]); state.hits++; } else if(dist<=350) gains.push(['mira próxima',3]); }
  sfx.ok(); }
    else if(correct===false){ state.streak=0; sfx.bad(); }
    else { state.streak=0; sfx.skip(); }
  const explain={
   nyt_2021:'Uma pista foi mapeada no centro deste recorte pelo Intercept e pelo NYT em 2021.',
   anac_registrada:'O centro da imagem mostra uma pista cadastrada na ANAC.',
   aleatorio:'Não há pista conhecida neste recorte de controle.',
   vizinho_3a8km:'Não há pista conhecida aqui. Estradas e margens de rios podem enganar o radar.'
  };
  $('outcome').textContent=correct===null?'Você escolheu “Não sei”':correct?'Você acertou!':'Confira o gabarito';
  $('r-title').textContent=truth?'Há uma pista aqui':'Sem pista conhecida';
  $('fb-text').textContent=explain[t.kind]||'Esse recorte tem uma resposta conhecida.';
  if(aim&&truth)$('fb-text').textContent+=' Sua marca ficou a '+Math.round(dist)+' m do centro.';
 }
 const prob=Math.round(t.prob*100);
 $('fb-model').textContent='Radar · '+(t.model_says==='pista'?'pista':'sem pista')+' · '+prob+'% de probabilidade';
 total=gains.reduce((sum,g)=>sum+g[1],0);
 if(total)gainXP(total);
 $('fb-gains').innerHTML=gains.map(([why,n])=>'<span>+'+n+' XP · '+why+'</span>').join('');
 $('s-game').inert=true;
 $('outcome').textContent=$('m-title').textContent+' · '+$('outcome').textContent;
 const remaining=openPhotos().length;
 const last=readyForReport(missionOf(state.selected));
 $('b-next').textContent=last?'Ver resumo da missão':'Voltar ao voo';
 $('b-more').hidden=last || remaining<=0;
 $('b-more').textContent='Próxima área · '+remaining+' na fila';
 $('reveal').hidden=false;
 $('r-title').focus({preventScroll:true});
 receipt();
 if(rankFor(state.xp).name!==prevRank){toast('▲','Promovido a '+rankFor(state.xp).name,'');sfx.badge();}
 renderStreak();checkBadges();renderPips();renderLog();updateStats();drawMap();save();
}
function openFirstOrReturn(){
 const first=openPhotos()[0];
 if(first===undefined){returnToFlight();return;}
 state.selected=first;
 show('s-game');
 showTile();
}
function next(more=false){
 if(!canAct()||state.phase!=='reveal'||!state.answered)return;
 $('reveal').hidden=true;
 state.phase='leaving';
 const m=missionOf(state.selected);
 const proceed=more?openFirstOrReturn:returnToFlight;
 if(m<0 && answered(0) && answered(1) && !net.player){askName(proceed);return;}
 if(readyForReport(m)){debrief(m);return;}
 proceed();
}
/* ---------- placar / conquistas ---------- */
function tally(ids){
  let youC=0,youN=0,mdlC=0,mdlN=0,found=0,fixed=0,cand=0,n=0;
  for(const id of ids){ const t=state.tiles.find(x=>x.id===id); const v=state.votes[id]; if(!v) continue; n++;
    if(t.truth==='desconhecido'){ if(v!=='skip') cand++; continue; }
    if(v==='skip') continue;
    const truth=t.truth==='pista'; const mr=(t.model_says==='pista')===truth; mdlN++; if(mr) mdlC++; youN++; const yr=(v==='yes')===truth; if(yr) youC++; if(yr&&truth) found++; if(yr&&!truth&&t.model_says==='pista') fixed++; }
  return {you:youN?youC/youN:null, mdl:mdlN?mdlC/mdlN:null, found, fixed, cand, n};
}
const pct = x => x===null?'—':Math.round(x*100)+'%';
function updateStats(){ const m=missionOf(state.selected); const [a,b]= m<0?[0,2]:missionRange(m); const s=tally(state.order.slice(a,b)); $('s-you').textContent=pct(s.you); $('s-model').textContent=pct(s.mdl); $('s-found').textContent=s.found; $('s-fixed').textContent=s.fixed; }
function checkBadges(){
  const all = tally(state.order); const got=[];
  const cond = { primeiro_voo: state.completed.length>0, olho_treinado: state.streak>=5, ponto_cego: !!state.pontoCego, contra_radar: all.fixed>=3, mira: state.hits>=5, precisao_total: state.perfect===true };
  for(const b of BADGES){ if(!state.badges.includes(b.id) && cond[b.id]){ state.badges.push(b.id); got.push(b); } }
  if(got.length){ renderBadges(); sfx.badge(); got.forEach((b,i)=>setTimeout(()=>toast(b.ico,'Conquista: '+b.name,b.desc), i*1800)); save(); }
  return got;
}
const badgeSvg = b => `<svg viewBox="0 0 34 34"><circle cx="17" cy="17" r="15" fill="none" stroke="currentColor" stroke-width="1.5"/><text x="17" y="22" text-anchor="middle" font-size="15" fill="currentColor">${b.ico}</text></svg>`;
function renderBadges(){ $('badges').innerHTML = BADGES.map(b=>`<div class="badge ${state.badges.includes(b.id)?'got':''}">${badgeSvg(b)}<div><b>${b.name}</b><span>${b.desc}</span></div></div>`).join(''); }
function renderRanks(){ $('ranks').innerHTML = RANKS.map(k=>`<div class="rank-card ${state.xp>=k.xp?'got':''}"><img src="${k.img}" alt="" onerror="this.style.visibility='hidden'"><b>${k.name}</b><span>${k.xp} XP</span><em>${k.perk}</em></div>`).join(''); }
let toastT; function toast(ico,title,text){ $('toast-ico').textContent=ico; $('toast-title').textContent=title; $('toast-text').textContent=text; $('toast').classList.add('show'); clearTimeout(toastT); toastT=setTimeout(()=>$('toast').classList.remove('show'),2800); }
function awardMission(m){
  state.completed.push(m);
  const [a,b]=missionRange(m); const ids=state.order.slice(a,b); const s=tally(ids);
  let hits=0, ctrls=0; for(const id of ids){ const t=state.tiles.find(x=>x.id===id); if(t.truth==='desconhecido') continue; ctrls++; const v=state.votes[id]; if(v&&v!=='skip'&&((v==='yes')===(t.truth==='pista'))) hits++; }
  const goal = missionGoal(m).goal; const star = hits>=goal; if(star && !state.stars.includes(m)){ state.stars.push(m); state.xp+=30; updateXP(); }
  state.perfect = ctrls>0 && hits===ctrls;
  const newB = checkBadges(); state.perfect=false; save();
 return {s,hits,ctrls,newB,star,goal,n:ids.length};
}
function report(s,n){
 $('d-you').textContent=pct(s.you);
 $('d-model').textContent=pct(s.mdl);
 $('d-area').textContent=(n*(state.meta.model_m/1000)**2).toFixed(1).replace('.',',')+' km²';
 $('d-cand').textContent=s.cand;
 state.phase='report';
 show('s-debrief');
 $('d-title').tabIndex=-1;
 $('d-title').focus({preventScroll:true});
}
function debrief(m){
 const {s,hits,ctrls,newB,star,goal,n}=awardMission(m);
 const version=++reportId;
 $('d-eyebrow').textContent='Missão '+(m+1)+' concluída'+(star?' · ★ +30 XP':'');
 $('d-title').textContent=star?'Você atingiu a meta!':'Setor revisado';
 $('d-text').textContent=hits+' acertos em '+ctrls+' controles. A meta era '+goal+'. Você reconheceu '+s.found+' pista(s) e descartou '+s.fixed+' alarme(s) falso(s).';
 $('d-badges').innerHTML = newB.map(x=>`<div class="badge">${badgeSvg(x)}<div><b>${x.name}</b><span>${x.desc}</span></div></div>`).join('');
 const remaining=openPhotos().length;
 $('b-next-mission').textContent=remaining?'Próxima área · '+remaining+' na fila':state.received<state.order.length?'Voltar ao voo':'Ver resultado final';
 $('b-home').hidden=!remaining;
 report(s,n);
 flushVotes().then(loadRank).then(r=>{
  if(r?.me&&version===reportId)$('d-text').textContent+=' No ranking, você está em '+r.me.rank+'º de '+r.players+' jogadores.';
 });
}
function finishAll(){
 reportId++;
 const s=tally(state.order);
 state.finished=true;
 $('d-eyebrow').textContent='Patrulha completa';
 $('d-title').textContent='Você revisou todos os recortes!';
 $('d-text').textContent=s.n+' imagens · '+state.xp+' XP · '+state.stars.length+' de 6 estrelas · '+rankFor(state.xp).name;
 $('d-badges').replaceChildren();
 $('b-next-mission').textContent='Jogar de novo';
 $('b-home').hidden=false;
 report(s,s.n);
}
$('b-next-mission').onclick=()=>{
 if(!canAct()||state.phase!=='report')return;
 if(state.finished){reset(false);returnToFlight();}
 else if(!snapshot().id)finishAll();
 else openFirstOrReturn();
};
$('b-home').onclick=returnToFlight;
function reset(hard){
 state.start=hard?0:2;
 state.received=state.start;
 state.completed=[];
 state.selected=null;
 state.finished=false;
 state.xp=0;
 state.streak=0;
 state.votes={};
 state.badges=[];
 state.stars=[];
 state.hits=0;
 state.pontoCego=false;
 save();updateXP();renderBadges();
}
$('t-reset').onclick=()=>{
 if(confirm('Zerar o progresso deste voo? O jogador e os votos já enviados serão mantidos.')){
  reset(true);
  returnToFlight();
 }
};
$('journal').onclick=()=>{if(canAct())$('logbook').showModal();};
$('close-log').onclick=()=>$('logbook').close();
$('leave').onclick=()=>{if(canAct()&&!state.answered)returnToFlight();};
$('t-sound').onclick=()=>window.definirSom(!state.sound);
$('b-codename').onclick=()=>askName(loadRank);
document.querySelectorAll('.tabs button').forEach(b=>b.onclick=()=>{ document.querySelectorAll('.tabs button').forEach(x=>x.setAttribute('aria-selected', x===b)); document.querySelectorAll('.tab').forEach(t=>t.classList.toggle('on', t.id==='tab-'+b.dataset.tab)); if(b.dataset.tab==='diario'){ drawMap(); renderLog(); } if(b.dataset.tab==='ranking'){ flushVotes().then(loadRank); } });

/* ---------- mapa ---------- */
function drawMap(){
  const c=$('map'); const ctx=c.getContext('2d'); if(!ctx) return; const W=c.width,H=c.height; const b=state.meta.box; const css=getComputedStyle(document.documentElement);
  ctx.clearRect(0,0,W,H); const pad=24; const sx=lon=>pad+(lon-b.lon_min)/(b.lon_max-b.lon_min)*(W-2*pad); const sy=lat=>H-pad-(lat-b.lat_min)/(b.lat_max-b.lat_min)*(H-2*pad);
  ctx.strokeStyle=css.getPropertyValue('--line'); ctx.lineWidth=1; ctx.setLineDash([3,4]);
  for(let lon=Math.ceil(b.lon_min*2)/2; lon<=b.lon_max; lon+=.5){ ctx.beginPath(); ctx.moveTo(sx(lon),pad); ctx.lineTo(sx(lon),H-pad); ctx.stroke(); }
  for(let lat=Math.ceil(b.lat_min*2)/2; lat<=b.lat_max; lat+=.5){ ctx.beginPath(); ctx.moveTo(pad,sy(lat)); ctx.lineTo(W-pad,sy(lat)); ctx.stroke(); }
  ctx.setLineDash([]); ctx.fillStyle=css.getPropertyValue('--muted'); ctx.font='11px "IBM Plex Mono", monospace';
  ctx.fillText(`${b.lon_min.toFixed(2)}°`,pad,H-6); ctx.textAlign='right'; ctx.fillText(`${b.lon_max.toFixed(2)}°`,W-pad,H-6); ctx.textAlign='left'; ctx.fillText(`${b.lat_max.toFixed(2)}°`,4,pad+4); ctx.fillText(`${b.lat_min.toFixed(2)}°`,4,H-pad);
  const t0=cur();
  for(const t of state.tiles){ const v=state.votes[t.id]; const truth=t.truth==='pista'; let col=css.getPropertyValue('--line2');
    if(v==='skip') col=css.getPropertyValue('--dim'); else if(v&&t.truth==='desconhecido') col=css.getPropertyValue('--model'); else if(v) col=((v==='yes')===truth)?css.getPropertyValue('--ok'):css.getPropertyValue('--bad');
    ctx.beginPath(); ctx.arc(sx(t.lon),sy(t.lat),t===t0?7:4.5,0,Math.PI*2); ctx.fillStyle=col; ctx.fill(); if(t===t0){ ctx.strokeStyle=css.getPropertyValue('--accent'); ctx.lineWidth=2; ctx.stroke(); } }
}

// Tapping to mark is separate from zooming or moving the image.
const view=$('view'), pointers=new Map();
let gesture;
function beginGesture(){
 const [a,b]=[...pointers.values()];
 if(!a){gesture=null;return;}
 const r=view.getBoundingClientRect(),x=b?(a.x+b.x)/2:a.x,y=b?(a.y+b.y)/2:a.y;
 gesture={x,y,tx:state.tx,ty:state.ty,z:state.z,dx:x-r.left-state.tx,dy:y-r.top-state.ty,
  distance:b?Math.max(1,Math.hypot(b.x-a.x,b.y-a.y)):0,moved:!!b};
}
view.addEventListener('pointerdown',e=>{
 if(!canAct()||e.button!==0||!['vote','target'].includes(state.phase))return;
 view.setPointerCapture(e.pointerId);
 pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
 beginGesture();
});
view.addEventListener('pointermove',e=>{
 if(!gesture||!pointers.has(e.pointerId))return;
 pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
 const [a,b]=[...pointers.values()],g=gesture;
 if(b){
  const z=Math.min(4,Math.max(1,g.z*Math.hypot(b.x-a.x,b.y-a.y)/g.distance));
  const k=z/g.z;
  setZoom(z,g.tx+(a.x+b.x)/2-g.x+g.dx*(1-k),g.ty+(a.y+b.y)/2-g.y+g.dy*(1-k));
 }else{
  if(Math.hypot(a.x-g.x,a.y-g.y)>5)g.moved=true;
  if(g.moved)setZoom(g.z,g.tx+a.x-g.x,g.ty+a.y-g.y);
 }
});
function endGesture(e){
 const g=gesture;
 if(!pointers.delete(e.pointerId))return;
 beginGesture();
 if(gesture)gesture.moved=true;
 if(e.type==='pointerup'&&g&&!g.moved&&pointers.size===0&&state.phase==='target')target(e);
}
for(const event of ['pointerup','pointercancel','lostpointercapture'])view.addEventListener(event,endGesture);
$('b-no').onclick=()=>vote('no'); $('b-yes').onclick=()=>vote('yes'); $('b-skip').onclick=()=>vote('skip');
$('b-next').onclick=()=>next();
$('b-more').onclick=()=>next(true);
$('t-nat').onclick=()=>setLayer('nat'); $('t-fc').onclick=()=>setLayer('fc'); $('t-zin').onclick=()=>zoomBtn(1.5); $('t-zout').onclick=()=>zoomBtn(1/1.5); $('t-zlvl').onclick=()=>setZoom(1,0,0);
$('t-before').onclick=beforeToggle; $('t-side').onclick=()=>sideToggle(); $('b-skip-aim').onclick=()=>{ if(state.phase==='target') resolve(null); };
document.addEventListener('keydown',e=>{
 if(!active)return;
 if(e.repeat){e.preventDefault();return;}
 if(!canAct()||e.target.closest('input'))return;
 const k=e.key.toLowerCase();
 if(k==='escape'){
  e.preventDefault();
  if(state.phase==='reveal')next();
  else returnToFlight();
  return;
 }
 if(k==='enter' && !e.target.closest('button')){
  e.preventDefault();
  if(state.phase==='target')resolve(null);
  else if(state.phase==='report')$('b-next-mission').click();
  else next();
  return;
 }
 if(!['vote','target'].includes(state.phase))return;
 const keys={arrowleft:()=>vote('no'),arrowright:()=>vote('yes'),arrowdown:()=>vote('skip'),n:()=>setLayer('nat'),
  f:()=>setLayer(state.layer==='fc'?'nat':'fc'),b:beforeDown,s:()=>sideToggle(),
  '+':()=>zoomBtn(1.5),'=':()=>zoomBtn(1.5),arrowup:()=>zoomBtn(1.5),'-':()=>zoomBtn(1/1.5),'_':()=>zoomBtn(1/1.5),'0':()=>setZoom(1,0,0)};
 if(Object.hasOwn(keys,k)){e.preventDefault();keys[k]();}
});
document.addEventListener('keyup',e=>{if(active&&e.key.toLowerCase()==='b')beforeUp();});
window.addEventListener('blur',()=>{if(active)beforeUp();});
load().catch(error=>{
 console.error('Falha ao abrir os recortes',error);
 parent.dispatchEvent(new CustomEvent('patrulha:erro'));
});
})();
