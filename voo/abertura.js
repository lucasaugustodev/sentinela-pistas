const $=id=>document.getElementById(id)

// The opening never modifies mission progress or starts the engine.
export function createOpening({enter,toggleSound}){
 const root=$('abertura'),intro=$('s-intro'),brief=$('s-brief')
 const slides=[...brief.querySelectorAll('article')]
 const progress=brief.querySelectorAll('i')
 const api=new URLSearchParams(location.search).get('api')
 if(api)for(const link of root.querySelectorAll('.painel')){
  link.href='painel.html?api='+encodeURIComponent(api)
 }
 let index=0
 function focus(el){
  root.scrollTop=0
  el.focus({preventScroll:true})
 }
 function home(){
  root.hidden=false
  intro.hidden=false
  brief.hidden=true
  focus($('intro-title'))
 }
 function step(n){
  if(n<0){home();return}
  if(n>=slides.length){exit();return}
  index=n
  intro.hidden=true
  brief.hidden=false
  slides.forEach((slide,i)=>slide.hidden=i!==index)
  progress.forEach((bar,i)=>bar.classList.toggle('on',i<=index))
  $('etapa').textContent='Missão · '+(index+1)+' de '+slides.length
  $('b-brief-next').textContent=index===slides.length-1?'Ir para o avião':'Próximo'
  focus(slides[index].querySelector('h2'))
 }
 function exit(){
  root.hidden=true
  enter()
 }
 function sync(mission,started){
  const resume=started||mission.index>0||mission.pending>0
  $('b-skip-intro').hidden=resume
  $('b-resume').hidden=!resume
  $('b-resume').textContent=mission.id?'Continuar voo':'Ver patrulha'
  $('b-start').textContent=resume?'Ver introdução':'Começar missão'
  $('b-start').classList.toggle('avancar',!resume)
  $('progresso-voo').hidden=!resume
  $('progresso-voo').textContent=mission.rank+' · '+mission.xp+' XP · '+mission.index+' de '+mission.total+' recortes'
  if(mission.pending)$('progresso-voo').textContent+=' · '+mission.pending+(mission.pending===1?' área liberada':' áreas liberadas')
  $('som-inicio').disabled=false
 }
 const captions={
  after:['em cores naturais','Experimente o infravermelho e compare com a foto de 2023.'],
  after_fc:['em infravermelho','A vegetação fica vermelha. Procure a faixa clara e reta no centro.'],
  before:['em 2023','A mesma faixa já aparecia em 2023? Volte à foto natural para comparar.']
 }
 const buttons=root.querySelectorAll('[data-photo]')
 for(const button of buttons)button.onclick=()=>{
  const layer=button.dataset.photo
  for(const b of buttons)b.setAttribute('aria-pressed',b===button)
  $('exemplo').src='img/p00_'+layer+'.jpg'
  $('exemplo').alt='Recorte de treino '+captions[layer][0]
  $('dica-camada').textContent=captions[layer][1]
 }
 $('b-start').onclick=()=>step(0)
 $('b-brief-next').onclick=()=>step(index+1)
 $('b-brief-back').onclick=()=>step(index-1)
 $('b-skip-intro').onclick=$('b-resume').onclick=$('pular-apresentacao').onclick=exit
 $('som-inicio').onclick=toggleSound
 root.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!brief.hidden)home()
 })
 return {home,sync}
}
