import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {wingPaint, tailPaint, finPaint, fuselagePaint} from './paint.js'

const V=T.Vector3, PI=Math.PI, tau=2*PI
const gold=0xffb823, pine=0x005744, cream=0xfff5d6, dark=0x052f2e
const trim=0x172529, tire=0x151a1e, silver=0xb0bfc0, black=0x080e10
const sides=[-1,1], signPow=(n,e)=>Math.sign(n)*Math.pow(Math.abs(n),e)

// Daylight for the enamel, windscreen, undercarriage and lenses. Reflect an
// analytic horizon so the windows can follow the bank without a cube render.
function finish(sun,map){
 return new T.ShaderMaterial({
  side:T.DoubleSide,defines:map?{PAINT_MAP:1}:{},
  uniforms:{sunDir:{value:sun.position},decal:{value:map}},
  vertexShader:`
   attribute vec3 tint,rest;
   uniform vec3 sunDir;
   varying vec3 air,lightAxis;
   attribute vec2 coat;
   varying vec2 st,finish;
   varying vec3 normalV,viewV,colour;
   void main(){
    vec4 p=modelViewMatrix*vec4(position,1.);
    normalV=normalMatrix*normal;
    viewV=-p.xyz;
    colour=tint; st=uv; finish=coat;
    air=rest;lightAxis=normalize(sunDir)*mat3(modelMatrix);
    gl_Position=projectionMatrix*p;
   }`,
  fragmentShader:`
   varying vec2 st,finish;
   varying vec3 normalV,viewV,colour;
   varying vec3 air,lightAxis;
   uniform vec3 sunDir;
   uniform sampler2D decal;
   // Soft self-shadow from the high wing and fin. Only the aircraft
   // receives these shadows, no separate shadow map of the terrain.
   float shade(){
    vec3 d=lightAxis;
    float w=(1.221-air.y)/max(.065,d.y);
    vec2 hit=air.xz+w*d.xz;
    float wing=(1.-smoothstep(.963,1.218,abs(hit.y+.598)))*
     (1.-smoothstep(5.27,5.99,abs(hit.x)))*smoothstep(.056,.195,w);
    float t=-air.x*sign(d.x)/max(.05,abs(d.x));
    vec2 fin=air.yz+t*d.yz;
    float tail=smoothstep(.05,.18,t)*(1.-smoothstep(1.8,1.96,fin.x))*
     smoothstep(2.063,2.389,fin.y-.688*fin.x)*(1.-smoothstep(4.26,4.49,fin.y))*
     (1.-smoothstep(.37,.525,air.y));
    return 1.-.79*max(wing,tail);
   }
   void main(){
    vec3 n=normalize(normalV)* (gl_FrontFacing?1.:-1.);
    vec3 v=normalize(viewV), l=normalize(mat3(viewMatrix)*sunDir);
    vec3 r=reflect(-v,n)*mat3(viewMatrix);
    float up=(n*mat3(viewMatrix)).y;
    vec3 base=colour;
    #ifdef PAINT_MAP
     base*=texture2D(decal,st).rgb;
    #endif
    float sky=smoothstep(-.135,.21,r.y);
    vec3 env=mix(vec3(.028,.068,.039),mix(vec3(1.,.97,.81),vec3(.17,.53,.83),smoothstep(.01,.64,r.y)),sky);
    float ndv=max(0.,dot(n,v));
    float edge=pow(1.-ndv,4.);
    float lit=max(0.,dot(n,l));
    float spec=max(0.,dot(n,normalize(v+l)));
    float gloss=finish.x;
    vec3 ambient=mix(vec3(.236,.277,.211),vec3(.63,.726,.85),up*.5+.5);
    float light=shade();
    vec3 direct=vec3(1.,.91,.74)*lit*.76*light;
    vec3 color=base*(ambient+direct);
    color+=env*(.018+.22*edge)*gloss;
    color+=vec3(1.,.91,.78)*(.13*pow(spec,18.)+.7*pow(spec,132.))*gloss*light;
    if(gloss>1.5){
     // Tinted glass: pale strip of sky, darker roof, reflected forest below.
     float band=smoothstep(.06,.59,r.y)*(1.-smoothstep(.59,.77,r.y));
     float cloud=sin(r.x*15.+r.y*11.)*.014+sin(r.z*29.)*.012;
     color=vec3(.004,.018,.029)+env*vec3(.31,.67,.82)*(.35+.41*edge+cloud);
     color+=vec3(.17,.45,.65)*band*.27+vec3(1.,.98,.94)*pow(spec,155.)*light;
     color*=.71+.29*light;
    }
    if(gloss<-.5)color=base*1.92+vec3(.27)*ndv*ndv;
    gl_FragColor=vec4(color*finish.y,1.);
    #include <colorspace_fragment>
   }`
 })
}

// Build each skin as rings, with a shared normal across consecutive sections.
// UV coordinates are specified top down, just like the patterns in paint.js.
function skin(rows){
 const pos=[],uv=[],index=[],w=rows[0].length
 for(const row of rows)for(const [x,y,z,u=0,v=0] of row){
  const i=pos.length/3
  if(i>=w && i%w)index.push(i-w-1,i-w,i, i-w-1,i,i-1)
  pos.push(x,y,z);uv.push(u,1-v)
 }
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
 g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
 g.setIndex(index);g.computeVertexNormals()
 return g
}

export function createAircraft(sun){
 const plane=new T.Group()
 plane.name='Patrulha PP-07'
 const metal=finish(sun), batches=new Map()
 function pivot(x,y,z){
  const group=new T.Group()
  group.position.set(x,y,z);plane.add(group);return group
 }
 // Static parts are baked together once. Only the control surfaces and
 // propeller need independent transforms at runtime.
 function add(g,color,gloss=.55,ao=1,material=metal,group=plane){
  const c=new T.Color(color),p=g.attributes.position,tint=[],coat=[]
  for(let i=0;i<p.count;i++){
   tint.push(c.r,c.g,c.b)
   coat.push(gloss,typeof ao==='function'?ao(p.getX(i),p.getY(i),p.getZ(i)):ao)
  }
  g.setAttribute('tint',new T.Float32BufferAttribute(tint,3))
  g.setAttribute('coat',new T.Float32BufferAttribute(coat,2))
  g.setAttribute('rest',p.clone())
  if(group!==plane)g.translate(-group.position.x,-group.position.y,-group.position.z)
  if(!batches.has(group))batches.set(group,new Map())
  const list=batches.get(group)
  if(!list.has(material))list.set(material,[])
  list.get(material).push(g)
 }
 function oval(x,y,z,a,b,d,color,gloss=.52,group=plane){
  const g=new T.SphereGeometry(1,16,10)
  add(g.scale(a,b,d).translate(x,y,z),color,gloss,1,metal,group)
 }
 function rod(from,to,r,col,top=r,gloss=.58,group=plane){
  const a=new V(...from),b=new V(...to),mid=a.clone().lerp(b,.5)
  const q=new T.Quaternion().setFromUnitVectors(new V(0,1,0),b.sub(a).normalize())
  const g=new T.CylinderGeometry(top,r,a.distanceTo(mid)*2,12)
  add(g.applyQuaternion(q).translate(...mid.toArray()),col,gloss,1,metal,group)
 }
 const steps=(n,fn)=>Array.from({length:n+1},(_,i)=>fn(i/n))
 // Fuselage loft. Each station is z, half-width, crown, keel, roundness.
 const stations=[
  [-3.11,.032,.11,.01,1],[-3.10,.385,.365,-.37,.82],[-3.06,.49,.41,-.48,.74],
  [-2.94,.563,.445,-.56,.72],[-2.59,.61,.461,-.612,.7],[-2.23,.657,.46,-.667,.69],
  [-1.91,.705,.43,-.73,.62],[-1.56,.742,.412,-.755,.58],[-.66,.778,.402,-.737,.55],
  [0,.767,.403,-.69,.57],[.67,.722,.415,-.595,.6],[1.19,.634,.432,-.5,.65],
  [1.54,.556,.418,-.437,.69],[2.33,.407,.394,-.264,.78],[3.36,.22,.357,-.066,.88],
  [3.92,.144,.314,.026,.97],[4.25,.094,.259,.084,1],[4.34,.014,.181,.154,1]
 ]
 for(const s of sides){
  const rings=stations.map(([z,w,top,bottom,e])=>steps(24,t=>{
   const x=s*w*signPow(Math.sin(PI*t),e), y=(top+bottom+(top-bottom)*signPow(Math.cos(PI*t),e))*.5
   return [x,y,z,(z+3.3)/8,(.7-y)/1.7]
  }))
  const ao=(x,y,z)=>.99-.31*Math.exp(-((z+.1)**2/2.1))*(.65+y*.6)
  add(skin(rings),0xffffff,.78,ao,finish(sun,fuselagePaint(s)))
 }
 // Rounded wraparound cabin, pillar rails and seals.
 const windows=[
  [.218,.714,-1.977,1.41],[.29,.765,-1.931,1.362],[.39,.776,-1.896,1.27],
  [.718,.765,-1.664,.952],[.986,.717,-1.43,.63],[1.152,.652,-1.254,.406],
  [1.203,.615,-1.184,.32]
 ]
 function glassPoint([y,w,f,b],a){
  const x=w*signPow(Math.sin(a),.405)
  return [x,y,(f+b)/2+(b-f)/2*signPow(Math.cos(a),.405)]
 }
 const screen=windows.map(row=>steps(64,t=>glassPoint(row,t*tau)))
 add(skin(screen),0x173d47,2,(_,y)=>.94-.47*Math.pow(y/1.25,3))
 function rail(path,r,c){
  for(let i=1;i<path.length;i++)rod(path[i-1],path[i],r,c)
 }
 for(const s of sides){
  for(const a of [.62,1.48,2.47]){
   const path=windows.map(row=>glassPoint(row,s*a))
   rail(path,.049,trim)
   rail(path.map(([x,y,z])=>[x+.025*s,y,z+(a<1?.024:a>2?-.025:0)]),.048,a===1.48?pine:gold)
  }
 }
 rail(windows.map(row=>glassPoint(row,0)),.027,trim)
 for(let i of [2,5])rail(steps(36,t=>glassPoint(windows[i],t*tau)),.037,i===2?pine:gold)
 oval(0,1.133,-.473,.732,.13,1.095,gold)
 // Recessed engine intakes and exhaust.
 for(let s of sides){
  oval(.333*s,.081,-3.082,.19,.108,.043,dark)
  oval(.333*s,.083,-3.098,.148,.071,.046,black,.04)
  rod([s*.41,-.42,-2.415],[s*.45,-.765,-2.1],.076,trim,.089)
  rod([s*.45,-.765,-2.1],[s*.457,-.82,-2.04],.09,silver)
  oval(s*.458,-.82,-2.038,.074,.058,.066,black,.01)
 }
 oval(0,-.27,-3.08,.244,.084,.046,trim,.17)

 // Half-span, height, leading edge, trailing edge, thickness. Sample the
 // rounded leading edge more often and taper the profile towards each tip.
 const wing=[
  [0,1.182,-1.728,.526,.286],[.703,1.182,-1.728,.526,.286],
  [1.82,1.228,-1.706,.508,.278],[2.981,1.276,-1.674,.489,.264],
  [4.25,1.329,-1.59,.421,.237],[5.32,1.374,-1.519,.364,.212],
  [5.695,1.39,-1.494,.344,.203],[5.811,1.398,-1.448,.301,.192],
  [5.927,1.408,-1.29,.204,.16],[5.987,1.414,-1.11,.064,.108],
  [6.012,1.415,-.887,-.176,.061],[6.016,1.415,-.635,-.51,.008]
 ]
 const stab=[
  [0,.283,2.59,4.359,.162],[.238,.283,2.599,4.352,.154],
  [1.34,.291,2.977,4.349,.12],[1.842,.295,3.154,4.34,.107],
  [2.027,.299,3.243,4.277,.094],[2.155,.299,3.387,4.129,.081],
  [2.182,.3,3.511,3.988,.046],[2.187,.30,3.704,3.777,.007]
 ]
 const keel=[
  [.185,0,1.937,4.351,.237],[.37,0,1.991,4.389,.213],[.48,0,2.291,4.401,.192],
  [.69,0,2.657,4.408,.177],[1.21,0,2.996,4.426,.136],[1.684,0,3.308,4.397,.104],
  [1.814,0,3.437,4.322,.097],[1.876,0,3.579,4.174,.071],[1.891,0,3.76,3.967,.013]
 ]
 const elevator=pivot(0,.292,3.755),rudder=pivot(0,0,3.827)
 const ailerons=[],tailMap=finish(sun,tailPaint())
 function foil(rows,s,mat,kind,from,to,group=plane){
  const vertical=kind==='fin',main=kind==='wing'
  function section(row,t,face){
   const [span,h,f,b,thick]=row,z=f+(b-f)*t
   const half=thick*(1.48*Math.sqrt(t)-.633*t-1.758*t*t+1.422*t*t*t-.507*t*t*t*t)
   const y=h+face*half+(main?thick*.153*Math.sin(PI*t):0)
   if(vertical)return [s*y,span,z,(z-1.931)/2.5,1-span/2]
   return [s*span,y,z,span/(main?6:2.25),main?t:(z-2.59)/1.827]
  }
  const ao=(x,y,z)=>vertical?.69+.31*Math.min(1,Math.max(0,y-.34)*1.52):
   main?.97-.08*Math.exp(-x*x):1-.44*Math.exp(-x*x*3)
  function strip(grid,k=1){add(skin(grid),0xffffff,.83,(x,y,z)=>ao(x,y,z)*k,mat,group)}
  const chord=(row,edge)=>typeof edge==='function'?edge(row):edge
  const point=(row,t,face)=>section(row,T.MathUtils.lerp(chord(row,from),chord(row,to),t),face)
  const path=(row,face)=>steps(from===0?18:6,i=>point(row,from===0?i*i:i,face))
  for(const face of vertical?[1]:sides)strip(rows.map(row=>path(row,face)),face<0?.857:1)
  for(const i of [0,1]){
   if(i===0&&from===0)continue
   strip(rows.map(row=>[point(row,i,1),point(row,i,vertical?0:-1)]),i===1&&to===1?.88:.41)
  }
  for(const row of [rows[0],rows.at(-1)]){
   if(row[0]!==0)strip([path(row,1),path(row,vertical?0:-1)],.77)
  }
 }
 const split=(z,offset=0)=>row=>(z+offset-row[2])/(row[3]-row[2])
 for(const s of sides){
  const paint=finish(sun,wingPaint(s)),fin=finish(sun,finPaint(s))
  const moving=wing.slice(3,7),aileron=pivot(s*2.981,1.301,-.036)
  const axis=new V(s*2.714,.114,-.057).normalize()
  ailerons.push({group:aileron,axis})
  foil(wing.slice(0,4),s,paint,'wing',0,1)
  foil(moving,s,paint,'wing',0,.75)
  foil(moving,s,paint,'wing',.759,1,aileron)
  foil(wing.slice(6),s,paint,'wing',0,1)
  foil(stab.slice(0,2),s,tailMap,'tail',0,1)
  foil(stab.slice(1,-1),s,tailMap,'tail',0,split(3.755))
  foil(stab.slice(1,-1),s,tailMap,'tail',split(3.755,.016),1,elevator)
  foil(stab.slice(-2),s,tailMap,'tail',0,1)
  foil(keel,s,fin,'fin',0,split(3.827))
  foil(keel,s,fin,'fin',split(3.827,.017),1,rudder)

  // Two lift struts, triangular jury struts, and streamlined attachment shoes.
  for(const [z1,z2] of [[-1.21,-1.186],[-.461,-.173]]){
   rod([s*.554,-.511,z1],[s*4.014,1.278,z2],.052,pine,.042)
   oval(s*4,1.247,z2,.135,.069,.158,pine)
   oval(s*.687,-.445,z1,.128,.099,.147,gold)
   rod([s*2.164,.319,(z1+z2)*.5],[s*2.19,1.206,z2],.021,cream)
  }
  rod([s*2.164,.32,-1.19],[s*2.164,.32,-.312],.023,trim)
  oval(s*5.955,1.41,-.649,.103,.088,.284,trim)
  oval(s*6.011,1.43,-.666,.082,.07,.194,s<0?0xff1306:0x00ff67,-1)
  // Fixed bush gear. Oversized tyres, inset rims, brake discs and axle covers.
  const axle=[s*1.165,-1.095,-1.02]
  rod([s*.52,-.421,-1.684],axle,.073,pine,.055)
  rod([s*.555,-.39,.08],axle,.062,pine,.052)
  rod([0,-.681,-.941],axle,.032,silver,.032,1)
  rod([s*.06,-.707,-.941],[s*.712,-.932,-.991],.058,gold)
  rod([s*.92,-1.095,-1.02],[s*1.291,-1.095,-1.02],.074,trim)
  function wheel(x,y,z,r){
   const g=new T.TorusGeometry(.713*r,.287*r,12,28)
   add(g.scale(1,1,1.23).rotateY(PI*.5).translate(x,y,z),tire,.086)
   for(let [width,radius,color] of [[.228,.493,trim],[.253,.414,silver],[.269,.307,pine],[.298,.167,gold]]){
    rod([x-r*width,y,z],[x+r*width,y,z],r*radius,color,r*radius,.76)
   }
   for(let i of [-1,1]){
    const ring=new T.TorusGeometry(.748*r,.014*r,4,28)
    add(ring.rotateY(PI*.5).translate(x+r*.349*i,y,z),0x303639,.07)
   }
  }
  wheel(...axle,.439)
  if(s>0)wheel(0,-.335,4.156,.173)
  rod([s*.073,.114,3.677],[s*.066,-.159,4.071],.035,trim)
  rod([s*.066,-.159,4.071],[s*.069,-.334,4.161],.035,silver)
 }
 // VHF blade and low, steady navigation lights.
 rod([0,1.283,-.127],[0,1.571,.037],.042,cream,.018)
 oval(0,1.338,-.106,.076,.054,.166,pine)
 oval(0,1.877,3.72,.076,.067,.135,trim)
 oval(0,1.929,3.72,.065,.071,.098,0xff1807,-1)
 oval(0,.228,4.381,.069,.058,.051,0xffefbc,-1)
 // Spinner and an integrated shutter blur, independent of frame rate.
 oval(0,.046,-3.132,.284,.284,.211,trim)
 oval(0,.046,-3.301,.263,.263,.352,pine)
 oval(0,.046,-3.539,.19,.19,.15,gold)
 const rotor=pivot(0,.046,-3.249)
 const blur=new T.Mesh(new T.PlaneGeometry(2.814,2.814),new T.ShaderMaterial({
  transparent:true,depthWrite:false,side:T.DoubleSide,uniforms:{rpm:{value:0}},
  vertexShader:`
   varying vec2 p;
   void main(){p=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`
   varying vec2 p;
   uniform float rpm;
   void main(){
    float r=length(p);
    if(r>1.||r<.13)discard;
    float phase=atan(p.y,p.x)*3.+r*.76;
    float blade=pow(.5+.5*cos(phase),mix(12.,1.2,rpm));
    float tip=smoothstep(.847,.867,r);
    float alpha=mix(.09+.67*blade,.076+.06*blade,rpm);
    alpha*=(1.-smoothstep(.953,1.,r))*(1.+tip*.37);
    gl_FragColor=vec4(mix(vec3(.065,.107,.124),vec3(1.,.808,.351),tip),alpha);
   }`
 }))
 rotor.add(blur)

 for(const [group,materials] of batches){
  for(const [material,list] of materials){
   const geo=mergeGeometries(list)
   group.add(new T.Mesh(geo,material))
  }
 }
 let rpm=0
 function animate(dt,running,bank,pitch,speed){
  rpm=T.MathUtils.damp(rpm,running?1:0,5,dt)
  rotor.rotation.z=(rotor.rotation.z+dt*(2.45+rpm*(1.9+speed*.017)))%tau
  blur.material.uniforms.rpm.value=rpm
  // Banking to the right raises the right trailing edge and lowers the left.
  for(const {group,axis} of ailerons)group.setRotationFromAxisAngle(axis,-bank*.354)
  rudder.rotation.y=bank*.32
  elevator.rotation.x=-pitch*1.1
 }
 return {plane,animate}
}
