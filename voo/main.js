import {createAircraft} from './aircraft.js'
import {createOpening} from './abertura.js'
import {createSurface} from './surface.js'
import {sectors,matchesMap,terrain} from './setores.js'
import * as T from 'three'
const $=id=>document.getElementById(id), PI=Math.PI, clamp=T.MathUtils.clamp, V=T.Vector3
const file=n=>'voo/'+n
const canvas=$('sky')
const gl=canvas.getContext('webgl2',{antialias:true,alpha:false,powerPreference:'high-performance'})
const renderer=gl?new T.WebGLRenderer({canvas,context:gl}):null
const scene=new T.Scene(),camera=new T.PerspectiveCamera(57,1,.3,45000)
let clearBelow,dirty=true,viewWidth=0,viewHeight=0,pixelRatio=0
function resize(){
 // The fixed flight surface can change size independently of the document
 // when the mobile browser shows or hides its toolbar.
 const {clientWidth:w,clientHeight:h}=canvas
 if(!w||!h)return
 const ratio=Math.min(devicePixelRatio,1.45)
 if(w===viewWidth&&h===viewHeight&&ratio===pixelRatio)return
 viewWidth=w;viewHeight=h;pixelRatio=ratio;dirty=true
 camera.aspect=w/h; camera.fov=camera.aspect<1?68:56
 camera.updateProjectionMatrix()
 if(renderer){
  renderer.setDrawingBufferSize(w,h,ratio)
 }else{
  canvas.width=w;canvas.height=h
 }
 measureControls()
}
function measureControls(){
 clearBelow=1-2*($('main').getBoundingClientRect().top-15)/viewHeight
}
if(window.ResizeObserver)new ResizeObserver(resize).observe(canvas)
onresize=resize;resize()
scene.background=new T.Color(0xffefc7)
scene.fog=new T.FogExp2(0xc9e4d4,.000165)
scene.add(new T.HemisphereLight(0xfffbed,0xb1cfa4,1.8))
const sun=new T.DirectionalLight(0xffedcb,2.03)
sun.position.set(-500,660,370);scene.add(sun)
const vault=new T.Mesh(new T.SphereGeometry(32000,44,30),new T.ShaderMaterial({
 side:T.BackSide,depthWrite:false,
 vertexShader:'varying vec3 v;void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
 fragmentShader:`varying vec3 v;void main(){
 vec3 d=normalize(v);float h=clamp(d.y*2.3,0.,1.);
 vec3 c=mix(vec3(.79,.896,.84),vec3(.18,.60,.8),pow(h,.6));
 float l=max(dot(d,normalize(vec3(-.9,.28,-.34))),0.);
 c+=vec3(.33,.22,.095)*pow(l,12.)+vec3(.7,.55,.32)*smoothstep(.9992,.9995,l);
 gl_FragColor=vec4(c,1.);}`}))
scene.add(vault)
let seed=8326
function rnd(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
const cloudCanvas=document.createElement('canvas');cloudCanvas.width=512;cloudCanvas.height=160
const cc=cloudCanvas.getContext('2d')
for(let i=0;i<130;i++){
 let x=65+rnd()*380,y=100-rnd()*67*Math.sin(x/512*PI),r=9+rnd()*31
 let g=cc.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,'#fffcedad');g.addColorStop(.66,'#fffdf127');g.addColorStop(1,'#fff9ef00')
 cc.fillStyle=g;cc.fillRect(x-r,y-r,r*2,r*2)
}
let cloudTex=new T.CanvasTexture(cloudCanvas);cloudTex.colorSpace=T.SRGBColorSpace
const atmosphere=new T.Group();scene.add(atmosphere)
for(let i=0;i<52;i++){
 const c=new T.Sprite(new T.SpriteMaterial({map:cloudTex,transparent:true,opacity:.25+rnd()*.48,depthWrite:false,fog:false}))
 const a=i*2.40,r=9300+rnd()*8000,w=1800+rnd()*4500
 c.position.set(Math.cos(a)*r,700+rnd()*3900,Math.sin(a)*r);c.scale.set(w,w*(.14+rnd()*.14),1);atmosphere.add(c)
}
// Aircraft in metres, facing local -Z.
const {plane,animate}=createAircraft(sun)
scene.add(plane)

// Both backdrops use the same charted Sentinel-2 areas.
const regions={
 rio:{title:'Tapajós',course:-.71,alt:215},
 area:{title:'Floresta',course:-.49,alt:235}
}
const loader=new T.TextureLoader(),keys=new Set(),focus=new V(),frame=$('analysis')
const tutorialKey='patrulha-guia-voo-v1',range=415
const portrait=matchMedia('(pointer:coarse) and (orientation:portrait)')
let orientationChosen=false
let mode='rio',region,ground,heights,flight,loaded=false,ready=false,loading=0,visuals,failed=false
let mission=null,guide=true,reviewing=false,returnToFlight=false,resumeReview=false
let started=false,run=false,auto=true,cam=0,warp=1,trip=0
let x,z,alt,heading,bank,pitch,speed,fuel,bearing,dist,target
let crossed=null,fade=0,latest=-1,patrol=0,direction=-1,centering=false
const chosen=()=>mission.open.includes(latest)?latest:mission.open[0]
const other=()=>mission.open.find(i=>i!==chosen())
const area=n=>'Área '+String(n).padStart(2,'0')
const hasTarget=()=>mission.received<mission.total
try{guide=localStorage.getItem(tutorialKey)!=='1'}catch{}
function blocked(){return !$('abertura').hidden||reviewing||$('instructions').open}
function notice(text,ms=2600){
 clearTimeout(notice.timer)
 $('notice').textContent=text;$('notice').hidden=!text
 notice.timer=setTimeout(()=>$('notice').hidden=true,ms)
}
function height(x,z){
 const a=clamp((x+10000)*.03335-.5,0,665.9999),b=clamp((z+10000)*.03335-.5,0,665.9999)
 const i=Math.floor(a),j=Math.floor(b),k=i+667*j,A=a-i,B=b-j,d=heights
 return (d[k]*(1-A)+d[k+1]*A)*(1-B)+(d[k+667]*(1-A)+d[k+668]*A)*B
}
function error(message){
 ready=run=false;failed=true
 $('action').disabled=false;$('action').textContent='Tentar novamente'
 $('task').hidden=false;$('photos').hidden=true;$('task').textContent='Falha ao carregar';$('guide').textContent=message
}
async function load(m){
 const ticket=++loading
 ready=run=loaded=false;keys.clear()
 $('action').disabled=true;$('action').textContent='Preparando voo…'
 $('pin').hidden=$('tutorial').hidden=true
 try{
  const tex=name=>loader.loadAsync(file(name))
  const data=async()=>{
   const read=async name=>{
    const r=await fetch(file(name))
    if(!r.ok)throw Error('Relevo indisponível')
    return r.arrayBuffer()
   }
   const [base,dem]=await Promise.all([read(m+'.bin'),read('setores-dem.bin')])
   return terrain(new Uint8Array(base),dem)
  }
  visuals??=gl?Promise.all(['copa.webp','waves.png','terras.webp','copas.webp'].map(tex)):null
  const [elev,rgb,mask,land,materials]=await Promise.all([
   data(),tex('setores/'+m+'-flight.webp'),gl&&tex('setores/'+m+'mask.webp'),gl&&tex('setores/'+m+'land.webp'),visuals
  ])
  if(ticket!==loading){rgb.dispose();if(gl){mask.dispose();land.dispose()}return}
  if(ground){scene.remove(ground);ground.release()}
  mode=m;region=regions[m];heights=elev;flight=rgb.image
  if(gl){
   ground=createSurface(rgb,mask,land,materials,heights,0)
   scene.add(ground)
  }else rgb.dispose()
  $('place').textContent=region.title
  loaded=true;prepare()
 }catch(e){if(ticket===loading){console.error(e);error('Não foi possível carregar o mapa.')}}
}
function prepare(){
 if(!mission||!loaded||failed)return
 if(!matchesMap(mission.order)){error('Atualize a página para sincronizar as áreas.');return}
 ready=true;$('action').disabled=false
 reset()
}
function angles(){
 dist=Math.hypot(target[0]-x,target[1]-z)
 bearing=Math.atan2(target[0]-x,z-target[1])
}
function route(){
 const index=hasTarget()?mission.received:patrol
 target=sectors[index].point
 $('pin').dataset.tile=sectors[index].id
 angles()
}
function reset(){
 if(!ready)return
 keys.clear();clearTimeout(tutorial.timer)
 orbit.yaw=.70;orbit.elevation=.39;orbit.mix=1;orbit.drag=null
 trip=0;warp=1;fuel=100;alt=region.alt;speed=82;cam=bank=pitch=0
 started=run=centering=false;auto=true;crossed=null;fade=0;latest=-1
 patrol=sectors.length-1;direction=-1
 const i=Math.min(mission.received,patrol),[cx,cz]=sectors[i].point
 heading=region.course
 if(i){
  const [px,pz]=sectors[i-1].point
  heading=Math.atan2(cx-px,pz-cz)
 }
 x=cx-Math.sin(heading)*900;z=cz+Math.cos(heading)*900
 route();updateUI();view(1);notice('')
}
function label(el,text){if(el.textContent!==text)el.textContent=text}
// Offer wider framing once on entry. Rotating never starts or resets a flight.
function acceptOrientation(){
 orientationChosen=true
 $('rotateHint').hidden=true
}
portrait.addEventListener('change',()=>{
 if(!portrait.matches&&$('abertura').hidden){
  acceptOrientation()
  tutorial()
 }
})
$('stayPortrait').onclick=()=>{
 acceptOrientation()
 tutorial()
 $('action').focus({preventScroll:true})
}
function tutorial(){
 const box=$('tutorial'),stage=trip?2:started?1:0
 const hint=$('rotateHint')
 hint.hidden=orientationChosen||!portrait.matches||started||!ready||!mission.id||blocked()
 box.hidden=!hint.hidden||!guide||!ready||!hasTarget()||blocked()||(started&&!run)
 if(box.hidden)return
 box.classList.toggle('unlocked',stage===2)
 const verb=matchMedia('(pointer:coarse)').matches?'Toque':'Clique'
 const steps=[
  ['Encontre pistas de pouso',verb+' em “Iniciar voo”. O piloto automático leva você à primeira área.'],
  ['Sobrevoe o círculo amarelo',auto?'Ao entrar na área, você libera uma foto de satélite e segue voando.':'Use as setas para pilotar ou toque em Rota para voltar ao piloto automático.'],
  ['Área liberada',verb+' em “Dar veredito” para abrir a foto desta área.']
 ]
 label($('stepNo'),String(stage+1))
 label($('stepLabel'),'PRIMEIRO VOO  ·  '+(stage+1)+' DE 3')
 label($('tipTitle'),steps[stage][0]);label($('tipBody'),steps[stage][1])
}
function dismiss(){
 clearTimeout(tutorial.timer)
 guide=false;$('tutorial').hidden=true
 try{localStorage.setItem(tutorialKey,'1')}catch{}
}
function updateUI(){
 dirty=true
 const complete=!mission.id
 document.body.dataset.signal=run?'flying':started?'paused':'idle'
 $('count').textContent=complete?'PATRULHA':mission.index+' / '+mission.total+' AVALIADAS'
 $('task').hidden=!complete
 $('task').textContent=complete?'Concluída':''
 const selected=chosen(),previous=other()
 $('main').classList.toggle('cruise',started||mission.pending>0)
 $('main').classList.toggle('available',mission.pending>0)
 $('photos').hidden=$('photos').disabled=!mission.pending
 $('previous').hidden=previous===undefined
 if(previous!==undefined){
  label($('previous'),'Ver '+area(previous+1)+' ↗')
  $('previous').ariaLabel='Abrir outra foto pendente · '+area(previous+1)
 }
 label($('photoCount'),String(mission.pending))
 if(selected!==undefined){
  const place=area(selected+1)
  $('photos').dataset.tile=sectors[selected].id
  $('photos').ariaLabel='Dar veredito · Abrir foto da '+place+' · '+mission.pending+' na fila'
  label($('photoLabel'),place+' · '+(selected===latest?'Abrir foto':'Pendente'))
 }else delete $('photos').dataset.tile
 $('progress').style.setProperty('--progress',100*mission.index/mission.total+'%')
 $('xp').textContent=mission.xp
 $('auto').classList.toggle('active',auto);$('auto').textContent=auto?'Rota ✓':'Rota'
 $('auto').setAttribute('aria-pressed',auto)
 $('pause').textContent=run?'Ⅱ':'▶';$('pause').ariaLabel=run?'Pausar':'Iniciar voo'
 for(const id of ['pause','auto','warp'])$(id).disabled=complete
 $('warp').textContent=warp+'×'
 $('action').textContent=complete?'Ver resultado':!started?(mission.index||mission.pending?'Continuar voo →':'Iniciar voo →'):!run?'Retomar voo':!auto?'Voltar à rota':warp===1?'Acelerar 3×':'Velocidade 1×'
 label($('guide'),complete?'Todos os recortes analisados':
  !started?(gl&&cam===0?'Arraste para ver o avião':'Sobrevoe a área amarela'):!run?'Voo pausado':
  !hasTarget()?'Todas as áreas liberadas':auto?'Sobrevoe o círculo amarelo':'Voo livre · siga o círculo')
 tutorial();measureControls()
}
function start(){
 if(!ready||blocked()||!mission.id)return
 acceptOrientation()
 if(fuel<=0)reset()
 if(sound)enableAudio()
 started=run=true;updateUI()
}
function pause(){
 if(run){run=false;keys.clear();updateUI()}
}
function toggle(){if(run)pause();else start()}
function autopilot(){if(ready&&mission.id){auto=!auto;updateUI()}}
function accelerate(){if(ready&&mission.id){warp=warp===1?3:1;updateUI()}}
function highlight(index){
 latest=index;crossed=sectors[index].point;fade=1
 updateUI()
 if(!reduce.matches){
  $('photos').animate([{transform:'translateY(6px)',filter:'brightness(1.25)'},{transform:'none',filter:'none'}],{duration:340,easing:'ease-out'})
 }
}
function receive(){
 // The next ID is anchored to these exact coordinates in both charts.
 if(!hasTarget()){
  if(patrol===0||patrol===sectors.length-1)direction=patrol?-1:1
  patrol+=direction;route();return
 }
 const index=mission.received
 mission=frame.contentWindow.receberFoto(sectors[index].id)
 if(mission.received!==index+1){error('Atualize a página para sincronizar as áreas.');return}
 if(!hasTarget())patrol=sectors.length-2
 trip++;centering=auto;route();highlight(index)
 if(guide&&trip===1)tutorial.timer=setTimeout(dismiss,5200)
 if(sound&&ctx){
  const tone=ctx.createOscillator(),env=ctx.createGain(),now=ctx.currentTime
  tone.connect(env);env.connect(ctx.destination)
  tone.frequency.setValueAtTime(680,now);tone.frequency.setValueAtTime(970,now+.105)
  env.gain.setValueAtTime(.022,now);env.gain.exponentialRampToValueAtTime(.0001,now+.43)
  tone.start(now);tone.stop(now+.44)
 }
}
function simulate(dt){
 const key=(a,b)=>+(keys.has(a)||keys.has(b))
 let turn=key('ArrowRight','KeyD')-key('ArrowLeft','KeyA'),up=key('ArrowUp','KeyW')-key('ArrowDown','KeyS')
 if(auto&&turn){auto=false;updateUI()}
 if(!auto)centering=false
 if(auto){
  let course=bearing
  // Unlock at the rim, but fly over the center before banking away.
  if(centering){
   const dx=crossed[0]-x,dz=z-crossed[1]
   if(Math.hypot(dx,dz)<45)centering=false
   else course=Math.atan2(dx,dz)
  }
  turn=clamp(Math.atan2(Math.sin(course-heading),Math.cos(course-heading))*2.8,-1,1)
 }
 bank+=(turn*.68-bank)*(1-Math.exp(-dt*4))
 heading+=bank*.72*dt
 pitch+=(up*.24-pitch)*(1-Math.exp(-dt*3))
 speed+=((keys.has('ShiftLeft')?115:keys.has('Space')?46:82)-speed)*dt*2
 alt=clamp(alt+pitch*dt*310,155,1300)
 x+=Math.sin(heading)*speed*dt;z-=Math.cos(heading)*speed*dt
 if(Math.max(Math.abs(x),Math.abs(z))>8900){
  if(!auto)notice('Limite do setor · voltando à rota')
  keys.clear();if(!auto){auto=true;updateUI()}
 }
 if(fade>0&&Math.hypot(x-crossed[0],z-crossed[1])>range)fade=Math.max(0,fade-dt/2)
 // Returning to a pending zone selects its image again.
 for(const i of mission.open){
  if(i===latest)continue
  const [cx,cz]=sectors[i].point
  if((cx-x)**2+(cz-z)**2<=range**2){highlight(i);break}
 }
 fuel=Math.max(0,fuel-dt*.045)
 angles()
 if(dist<=range)receive()
 else if(fuel<=0){pause();notice('Reabasteça ao retomar o voo')}
}
// Allow a walkaround before launch. The flight camera takes over on start.
const orbit={yaw:.70,elevation:.39,mix:1,drag:null}
const reduce=matchMedia('(prefers-reduced-motion: reduce)')
canvas.onpointerdown=e=>{
 if(!ready||blocked()||started||cam!==0||!e.isPrimary||e.button!==0)return
 canvas.setPointerCapture(e.pointerId)
 orbit.drag={id:e.pointerId,x:e.clientX,y:e.clientY,yaw:orbit.yaw,elevation:orbit.elevation}
}
canvas.onpointermove=e=>{
 const d=orbit.drag
 if(!d||e.pointerId!==d.id||started||cam!==0)return
 orbit.yaw=d.yaw+(e.clientX-d.x)*PI*1.6/Math.min(900,viewWidth)
 orbit.elevation=clamp(d.elevation+(e.clientY-d.y)*2.2/viewHeight,-.055,1.08)
}
canvas.onlostpointercapture=()=>{orbit.drag=null}
// Keep the projected outline clear of the controls, even on short screens.
const outline=[new V(0,-.525,4.17),new V(0,-1.38,-3.25),new V(0,1.99,3.72)]
for(const s of [-1,1]){
 outline.push(new V(s*1.17,-1.54,-1.02),new V(s*2.06,.24,4.29),
  new V(s*5.96,1.32,.125),new V(s*5.86,1.34,-1.35))
}
const screenPoint=new V(),projection=new T.Matrix4()
function frameAircraft(){
 plane.updateMatrix();camera.updateMatrixWorld()
 projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(plane.matrix)
 let lowest=1
 for(const edge of outline)lowest=Math.min(lowest,screenPoint.copy(edge).applyMatrix4(projection).y)
 if(lowest<clearBelow){
  const focal=camera.projectionMatrix.elements[5]
  camera.rotateX(Math.atan(lowest/focal)-Math.atan(clearBelow/focal))
 }
}
let planeY=0
function view(dt){
 planeY+=(height(x,z)+alt-planeY)*Math.min(1,dt*1.7)
 plane.position.set(x,Math.max(height(x,z)+125,planeY),z)
 plane.rotation.set(pitch,-heading,-bank,'YXZ')
 const portrait=camera.aspect<1
 const back=cam===0?(portrait?Math.max(22,10/camera.aspect):14):cam===1?2:0
 const up=cam===0?(portrait?back*.436:6):cam===1?46:0
 plane.visible=cam!==2
 if(started)orbit.mix=reduce.matches||cam!==0?0:Math.max(0,orbit.mix-(run?dt:0)*1.14)
 const blend=cam===0?T.MathUtils.smoothstep(orbit.mix,0,1):0
 const rot=Math.atan2(Math.sin(orbit.yaw),Math.cos(orbit.yaw))
 const turn=cam===0?T.MathUtils.lerp(-bank*.23,rot,blend):0
 const az=heading+turn
 const radius=Math.max(11.65,(portrait?10.5:13.6)/camera.aspect)*
  Math.sqrt(1-(portrait?.38:.08)*Math.sin(turn)**2)
 const eye=orbit.elevation
 const range=T.MathUtils.lerp(back,radius*Math.cos(eye),blend)
 const lift=T.MathUtils.lerp(up-(cam===0?back*pitch*.45:0),radius*Math.sin(eye)+.36,blend)
 camera.position.set(x-Math.sin(az)*range,plane.position.y+lift,z+Math.cos(az)*range)
 const slope=cam===0?.278:cam===1?4:.72
 const look=T.MathUtils.lerp(Math.atan2(slope*200+up-pitch*65,200+back),eye-(portrait?.047:.072),blend)
 camera.rotation.set(-look,-az,0,'YXZ')
 // Recenter the projected wingspan when one wing is closer to the lens.
 camera.rotateY(blend*Math.sin(2*turn)*Math.cos(eye)*(portrait?17:13)/(radius*radius))
 camera.rotateZ(-bank*.22)
 if(cam===0)frameAircraft()
 camera.updateMatrixWorld();vault.position.copy(camera.position);atmosphere.position.set(x,0,z)
}
const map=$('map').getContext('2d'),tape=$('tape').getContext('2d')

function hud(){
 const a=target,angle=bearing-heading,pin=$('pin')
 const inside=fade===1&&mission.open.includes(latest)
 const point=inside?crossed:a
 focus.set(point[0],height(point[0],point[1])+26,point[1]).project(camera)
 const visible=gl&&focus.z<1&&focus.z>-1&&Math.abs(focus.x)<.88&&Math.abs(focus.y)<.82
 pin.hidden=!run||(!hasTarget()&&!inside)||orbit.mix>.42
 // The marker is a direction cue, never a button for reviewing the photo.
 if(!pin.hidden){
  const tip=$('tutorial'),guided=!tip.hidden&&!tip.classList.contains('unlocked')
  const direction=visible||!gl?'':Math.sin(angle)>0?'↷ ':'↶ '
  const distance=Math.max(0,dist-range)
  pin.classList.toggle('inside',inside)
  const tile=inside?sectors[latest].id:sectors[mission.received].id
  if(pin.dataset.tile!==tile)pin.dataset.tile=tile
  label(pin.firstChild,inside?'✓ '+area(latest+1)+' liberada':direction+area(mission.received+1)+' · '+(distance<1000?Math.ceil(distance)+' m':(distance/1000).toFixed(1).replace('.',',')+' km'))
  pin.children[1].style.opacity=visible||!gl?1:.4
  const margin=pin.offsetWidth/2+10,h=pin.offsetHeight+10
  let px=viewWidth*(visible?.5+focus.x*.5:!gl?.5:Math.sin(angle)>0?.82:.18)
  let py=viewHeight*(visible?clamp(.5-focus.y*.5,.32,.46):.46)
  if(inside){px=viewWidth/2;py=.34*viewHeight}
  if(guided)py=Math.max(py,tip.getBoundingClientRect().bottom+h)
  // Route labels stay outside the verdict control, chart and first-flight hint.
  const left=$('goal').getBoundingClientRect(),right=$('mapBox').getBoundingClientRect()
  const hint=tip.hidden||guided?left:tip.getBoundingClientRect()
  if(viewWidth>viewHeight){
   const minX=Math.max(hint.right,left.right)+margin,maxX=(right.left||viewWidth)-margin
   px=minX<maxX?clamp(px,minX,maxX):viewWidth/2
  }else{
   px=clamp(px,margin,viewWidth-margin)
   if(px<Math.max(hint.right,left.right)+margin)py=Math.max(py,Math.max(hint.bottom,left.bottom)+h)
   if(px>right.left-margin)py=Math.max(py,right.bottom+h)
  }
  pin.style.left=Math.round(px)+'px'
  pin.style.top=Math.round(py)+'px'
 }
 // North-up chart. The circle and the terrain use the same entry radius.
 const scale=151/Math.max(1730,dist),size=360/scale,ox=clamp(x,-10000+size/2,10000-size/2),oz=clamp(z,-10000+size/2,10000-size/2)
 const u=180+(x-ox)*scale,v=180+(z-oz)*scale,tx=180+(a[0]-ox)*scale,tz=180+(a[1]-oz)*scale
 map.fillStyle='#123831';map.fillRect(0,0,360,360)
 map.drawImage(flight,(10000+ox-size/2)/10,(10000+oz-size/2)/10,size/10,size/10,0,0,360,360)
 map.fillStyle='#06382840';map.fillRect(0,0,360,360)
 function zone(px,pz,color){
  map.beginPath();map.arc(px,pz,range*scale,0,2*PI)
  map.fillStyle=color+'42';map.fill();map.strokeStyle=color;map.lineWidth=6;map.stroke()
 }
 if(fade>0){
  map.globalAlpha=Math.min(1,fade*2)
  zone(180+(crossed[0]-ox)*scale,180+(crossed[1]-oz)*scale,'#64f7b4')
  map.globalAlpha=1
 }
 if(hasTarget()){
  map.beginPath();map.moveTo(u,v);map.lineTo(tx,tz)
  map.setLineDash([8,7]);map.strokeStyle='#ffdb70';map.lineWidth=4;map.stroke();map.setLineDash([])
  zone(tx,tz,'#ffcc49')
  map.save();map.translate(tx,tz);map.rotate(PI/4)
  map.fillStyle='#ffcc49';map.fillRect(-12,-12,24,24);map.strokeStyle='#073428';map.strokeRect(-12,-12,24,24);map.restore()
 }
 map.strokeStyle='#073428';map.lineWidth=4
 map.save();map.translate(u,v);map.rotate(heading);map.fillStyle='white'
 map.beginPath();map.moveTo(0,-18);map.lineTo(13,14);map.lineTo(0,8);map.lineTo(-13,14);map.closePath();map.fill();map.stroke();map.restore()
 if(!gl){
  const c=canvas.getContext('2d'),w=canvas.width,h=canvas.height
  c.drawImage($('map'),(w-h)*.5,0,h,h)
 }
 const degrees=(Math.round(heading*180/PI)%360+360)%360
 $('degree').textContent=String(degrees).padStart(3,'0')+'°'
 tape.clearRect(0,0,540,76);tape.textAlign='center';tape.font='bold 23px Consolas';tape.shadowBlur=5;tape.shadowColor='#003429'
 for(let k=-45;k<=45;k++){
  let m=(degrees+k+360)%360;if(m%5)continue
  let pos=270+k*6;tape.fillStyle='#fff7d8';tape.fillRect(pos,10,3,m%15===0?20:10)
  if(m%45===0)tape.fillText(['N','NE','L','SE','S','SO','O','NO'][m/45],pos,58)
 }
 tape.fillStyle='#ffce41';tape.fillRect(268,0,5,26)
 for(const [id,value,unit] of [['alt',plane.position.y-height(x,z),'m'],['speed',speed*3.6,'km/h'],['fuel',fuel,'%']]){
 const text=Math.round(value)+' <em>'+unit+'</em>';if($(id).innerHTML!==text)$(id).innerHTML=text
 }
}

// The review sheet owns tile order, saved progress, votes and XP.
function review(index){
 if(!ready||blocked()||(mission.id&&!mission.open.includes(index)))return
 acceptOrientation()
 resumeReview=run
 dismiss();keys.clear();pause();reviewing=true
 $('hud').inert=true
 frame.hidden=false
 frame.contentWindow.focus()
 if(!frame.contentWindow.abrirAnalise(index)){
  reviewing=false;frame.hidden=true;$('hud').inert=false;run=resumeReview;updateUI()
 }
}
function action(){
 if(failed){location.reload();return}
 if(!ready||blocked())return
 if(!mission.id)review()
 else if(!run)start()
 else if(!auto)autopilot()
 else accelerate()
}
addEventListener('patrulha:pronta',e=>{
 mission=e.detail;setSound(mission.sound);opening.sync(mission,started);prepare()
})
addEventListener('patrulha:erro',()=>error('Não foi possível carregar os recortes.'))
addEventListener('patrulha:voltar',e=>{
 if(!reviewing)return
 const old=mission;mission=e.detail;setSound(mission.sound)
 reviewing=false;frame.hidden=true;$('hud').inert=false
 window.focus();$('action').focus({preventScroll:true})
 if(!mission.id||mission.index<old.index||!old.id||mission.received<old.received){reset();return}
 run=resumeReview&&!document.hidden
 updateUI();hud()
})
$('action').onclick=action
$('photos').onclick=()=>review(chosen())
$('previous').onclick=()=>review(other())
$('warp').onclick=accelerate;$('auto').onclick=autopilot;$('pause').onclick=toggle
$('restart').onclick=reset;$('skipTutor').onclick=()=>{dismiss();updateUI();hud()}
$('region').onchange=()=>{$('region').blur();load($('region').value)}
$('cam').onclick=()=>{
 if(!ready)return
 cam=(cam+1)%3;updateUI()
 if(!guide)notice(['Câmera externa','Vista superior','Câmera de observação'][cam],1000)
}
function help(){
 if(!ready||blocked())return
 returnToFlight=run;pause();$('instructions').showModal()
}
$('help').onclick=help
$('close').onclick=()=>$('instructions').close()
$('instructions').onclose=()=>{if(returnToFlight)start();returnToFlight=false}
$('replay').onclick=()=>{
 acceptOrientation()
 returnToFlight=false;guide=true
 $('instructions').close();reset()
}
let ctx,gain,motor,sound=false
function setSound(on){
 sound=on;$('sound').classList.toggle('active',sound);$('sound').setAttribute('aria-pressed',sound)
 $('som-inicio').setAttribute('aria-pressed',sound)
}
function enableAudio(){
 if(!window.AudioContext)return
 if(!ctx){
  ctx=new AudioContext();gain=ctx.createGain();gain.gain.value=0;gain.connect(ctx.destination)
  motor=ctx.createOscillator();motor.type='triangle';motor.connect(gain);motor.start()
 }
 ctx.resume()
}
$('sound').onclick=()=>{
 setSound(!sound)
 if(sound)enableAudio()
 frame.contentWindow.definirSom?.(sound)
}
const opening=createOpening({
 toggleSound:()=>$('sound').click(),
 enter(){
  if(!portrait.matches)acceptOrientation()
  resize()
  if(ready){updateUI();view(1);hud()}
  $('action').focus({preventScroll:true})
 }
})
$('sobre').onclick=()=>{
 returnToFlight=false
 $('instructions').close()
 $('tutorial').hidden=$('rotateHint').hidden=true
 opening.sync(mission,started)
 opening.home()
}
onkeydown=e=>{
 if(blocked()||!ready||e.target.tagName==='SELECT')return
 if(e.code==='Enter'&&e.target.tagName==='BUTTON'&&e.target.matches(':focus-visible')&&e.target!==$('action'))return
 if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Space','Enter'].includes(e.code))e.preventDefault()
 if(e.repeat)return
 if(e.code==='Enter'){action();return}
 if(e.code==='KeyH'){help();return}
 if(e.code==='KeyC'){$('cam').click();return}
 if(!mission.id)return
 if(e.code==='KeyP'||e.key==='Escape')toggle()
 if(e.code==='KeyR')autopilot()
 if(e.code==='KeyF')accelerate()
 if(e.code.startsWith('Arrow')||['KeyW','KeyA','KeyS','KeyD'].includes(e.code))start()
 keys.add(e.code)
}
onkeyup=e=>keys.delete(e.code)
for(const b of document.querySelectorAll('[data-key]')){
 b.onpointerdown=e=>{
  if(!ready||blocked()||!mission.id)return
  b.setPointerCapture(e.pointerId);start();keys.add(b.dataset.key);b.classList.add('active')
 }
 b.onlostpointercapture=()=>{keys.delete(b.dataset.key);b.classList.remove('active')}
}
onblur=()=>{keys.clear();pause()}
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()})
let then=performance.now(),lastHUD=0
function loop(now){
 requestAnimationFrame(loop)
 const dt=clamp((now-then)/1000,0,.1);then=now
 if(gain){
  gain.gain.setTargetAtTime(sound&&run?.045:0,ctx.currentTime,.08)
  motor.frequency.value=37+(speed||0)*.38+Math.sin(now*.003)
 }
 if(!ready||blocked()||document.hidden||(!dirty&&started&&!run))return
 if(run)for(let i=0;i<warp&&run;i++)simulate(dt)
 const elapsed=started&&!run?0:dt
 animate(elapsed,run,bank,pitch,speed)
 view(dt)
 if(dirty||now-lastHUD>65){hud();lastHUD=now}
 dirty=false
 if(renderer){
  ground.setZones(started&&hasTarget()?target:null,range,crossed,fade)
  ground.advance(renderer,x,z,elapsed)
  renderer.render(scene,camera)
 }
}
if(!gl){
 document.body.classList.add('radar')
 $('cam').hidden=true
}
canvas.addEventListener('webglcontextlost',()=>error('A exibição 3D foi interrompida.'))
frame.src='analise.html?v=setores-1'+(location.search?'&'+location.search.slice(1):'')
$('region').value='rio';load('rio');requestAnimationFrame(loop)
