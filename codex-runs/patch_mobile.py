p='web/index.html'; s=open(p,encoding='utf-8').read()
def rep(a,b):
    global s
    assert a in s, 'NOT FOUND: '+a[:70]
    s=s.replace(a,b,1)

# CSS mobile
rep('.view{position:absolute;inset:0;cursor:grab;overflow:hidden}', '.view{position:absolute;inset:0;cursor:grab;overflow:hidden;touch-action:none}')
rep('.toolbar button{flex:1;border:1px solid rgba(255,255,255,.25);background:rgba(10,20,18,.72);backdrop-filter:blur(6px);color:#fff;border-radius:8px;padding:7px 6px;font-family:var(--mono);font-size:11.5px;letter-spacing:.04em}',
    '.toolbar button{flex:1;border:1px solid rgba(255,255,255,.25);background:rgba(10,20,18,.72);backdrop-filter:blur(6px);color:#fff;border-radius:8px;padding:9px 6px;min-height:40px;font-family:var(--mono);font-size:11.5px;letter-spacing:.04em}\n.view.revealed .toolbar,.view.revealed .zoomtip{display:none}')
rep('@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}.verdict.show span{opacity:1;transform:rotate(-6deg)}.reveal{transform:none}.reveal:not(.show){display:none}}',
'''@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}.verdict.show span{opacity:1;transform:rotate(-6deg)}.reveal{transform:none}.reveal:not(.show){display:none}}
@media (hover:none){.keys{display:none}.zoomtip{display:none!important}}
@media (max-width:600px){
  .wrap{padding:12px 12px calc(40px + env(safe-area-inset-bottom))}
  .top{gap:10px;padding-bottom:10px;margin-bottom:12px}.brand h1{font-size:19px}.brand img{width:38px;height:38px}
  .xpbar{order:3;min-width:100%;max-width:none}.topbtns{margin-left:auto}
  .hud h2{font-size:17px}.hud .right{gap:8px}
  .actions{grid-template-columns:1fr .62fr 1fr;gap:8px;margin-top:12px}
  .actions button{padding:18px 4px;min-height:74px;font-size:18px;border-radius:14px}
  .actions .skip{font-size:15px}
  .actions button small{display:none}
  .toolbar{left:8px;right:8px;bottom:8px;gap:5px}.toolbar button{padding:10px 3px;font-size:11px;min-height:42px}
  .ov{font-size:10px}.ov.tl,.ov.tr{top:8px}.ov.tl{left:8px}.ov.tr{right:8px}
  .scale{bottom:58px;left:8px}
  .reveal{padding:28px 12px 12px}.reveal p{font-size:13px}
  .stats{grid-template-columns:repeat(2,1fr)}
  .log{grid-template-columns:repeat(6,1fr);gap:5px}.th{border-radius:6px}
}''')

# JS: marca .revealed; pinça pra zoom
rep("  state.phase='reveal'; state.answered=true; $('view').classList.remove('target'); $('target-prompt').classList.remove('show'); setZoom(1,0,0);",
    "  state.phase='reveal'; state.answered=true; $('view').classList.remove('target'); $('view').classList.add('revealed'); $('target-prompt').classList.remove('show'); setZoom(1,0,0);")
rep("  $('mark-me').classList.remove('show'); $('mark-truth').classList.remove('show'); $('view').classList.remove('target');",
    "  $('mark-me').classList.remove('show'); $('mark-truth').classList.remove('show'); $('view').classList.remove('target'); $('view').classList.remove('revealed');")

rep("let panning=false, px=0, py=0, ptx=0, pty=0;\n  view.addEventListener('pointerdown', e=>{ if(e.button!==0) return; if(state.phase==='target'){ target(e); return; } if(state.answered) return; view.setPointerCapture(e.pointerId);\n    if(state.z>1){ panning=true; px=e.clientX; py=e.clientY; ptx=state.tx; pty=state.ty; return; }\n    x0=e.clientX; y0=e.clientY; dx=0; moved=false; dragging=true; card.classList.add('drag'); });\n  view.addEventListener('pointermove', e=>{ if(panning){ setZoom(state.z, ptx+(e.clientX-px), pty+(e.clientY-py)); return; } if(!dragging) return;",
'''let panning=false, px=0, py=0, ptx=0, pty=0; const pts=new Map(); let pinch=null;
  const dist=()=>{ const [a,b]=[...pts.values()]; return Math.hypot(a.x-b.x,a.y-b.y); };
  const mid=()=>{ const [a,b]=[...pts.values()]; const r=view.getBoundingClientRect(); return {x:(a.x+b.x)/2-r.left, y:(a.y+b.y)/2-r.top}; };
  view.addEventListener('pointerdown', e=>{ if(e.pointerType==='mouse' && e.button!==0) return; if(state.phase==='target'){ target(e); return; } if(state.answered) return; view.setPointerCapture(e.pointerId);
    pts.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(pts.size===2){ pinch={d0:dist(), z0:state.z}; dragging=false; panning=false; card.classList.remove('drag'); card.style.transform=''; hy.style.opacity=0; hn.style.opacity=0; return; }
    if(state.z>1){ panning=true; px=e.clientX; py=e.clientY; ptx=state.tx; pty=state.ty; return; }
    x0=e.clientX; y0=e.clientY; dx=0; moved=false; dragging=true; card.classList.add('drag'); });
  view.addEventListener('pointermove', e=>{ if(pts.has(e.pointerId)) pts.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(pinch && pts.size===2){ const z=Math.min(4,Math.max(1,pinch.z0*dist()/pinch.d0)); const m=mid(); const k=z/state.z; setZoom(z, m.x-(m.x-state.tx)*k, m.y-(m.y-state.ty)*k); return; }
    if(panning){ setZoom(state.z, ptx+(e.clientX-px), pty+(e.clientY-py)); return; } if(!dragging) return;''')
rep("  const end=()=>{ if(panning){ panning=false; return; } if(!dragging) return;",
    "  const end=(e)=>{ if(e&&pts.has(e.pointerId)) pts.delete(e.pointerId); if(pinch){ if(pts.size<2){ pinch=null; if(state.z>1&&pts.size===1){ const [a]=[...pts.values()]; panning=true; px=a.x; py=a.y; ptx=state.tx; pty=state.ty; } } return; } if(panning){ panning=false; return; } if(!dragging) return;")
rep("view.addEventListener('pointerup', end); view.addEventListener('pointercancel', ()=>{ dx=0; end(); });",
    "view.addEventListener('pointerup', end); view.addEventListener('pointercancel', e=>{ dx=0; end(e); });")
open(p,'w',encoding='utf-8').write(s); print('mobile patched')
