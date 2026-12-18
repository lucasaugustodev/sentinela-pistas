import * as T from 'three'

// Each paint layout uses metres. Moving and fixed pieces share the same UVs.
const amber='#ffb823', pine='#005744', ink='#053f35', cream='#fff5d6', mint='#16a889'
const seam='rgba(61,37,12,.34)', glint='rgba(255,252,206,.50)'
function layout(w,h,width,height,draw){
 const canvas=document.createElement('canvas')
 canvas.width=w;canvas.height=h
 const c=canvas.getContext('2d')
 c.scale(w/width,h/height)
 function rect(x,y,a,b,col){c.fillStyle=col;c.fillRect(x,y,a,b)}
 function dot(x,y,r,col){
  c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=col;c.fill()
 }
 function line(x,y,a,b,col=seam,n=.009){
  c.strokeStyle=col;c.lineWidth=n;c.beginPath();c.moveTo(x,y);c.lineTo(a,b);c.stroke()
 }
 function label(text,x,y,size,w,col){
  c.save();c.translate(x,y);c.transform(1,0,-.14,1,0,0);c.fillStyle=col
  c.font='900 120px "Arial Black", Arial, sans-serif';c.textAlign='center'
  c.scale(w/c.measureText(text).width,size/89)
  c.fillText(text,0,42);c.restore()
 }
 draw(c,{dot,rect,line,label})
 const tex=new T.CanvasTexture(canvas)
 tex.anisotropy=4
 tex.colorSpace=T.SRGBColorSpace
 return tex
}

// A winged forest roundel, readable from the chase camera.
function crest(c,{dot,rect},x,y,scale){
 c.save();c.translate(x,y);c.scale(scale,scale)
 for(let s of [-1,1]){
  c.save();c.scale(s,1)
  for(let i=0;i<3;i++)rect(.23,-.202+i*.134,.815-i*.145,.088,ink)
  c.restore()
 }
 dot(0,0,.55,ink);dot(0,0,.50,cream);dot(0,0,.44,pine)
 dot(0,-.055,.295,amber)
 c.fillStyle=ink;c.beginPath();c.arc(0,0,.444,0,Math.PI);c.lineTo(-.24,-.19);c.lineTo(-.09,.01)
 c.lineTo(.16,-.11);c.lineTo(.444,0);c.fill()
 c.fillStyle=cream
 for(const s of [-1,1]){
  c.save();c.scale(s,1);c.beginPath();c.moveTo(0,-.36)
  c.quadraticCurveTo(.05,-.35,.055,-.14);c.lineTo(.34,-.015);c.lineTo(.34,.067)
  c.lineTo(.046,.016);c.lineTo(.03,.216);c.lineTo(.129,.277);c.lineTo(.129,.318)
  c.lineTo(0,.294);c.closePath();c.fill();c.restore()
 }
 c.restore()
}

export function wingPaint(side){
 return layout(1536,512,6,2,(c,tools)=>{
  const {line,dot,rect,label}=tools
  rect(0,0,6,2,amber)
  // Swept bands run continuously over the leading edge, tip and aileron.
  c.save();c.transform(1,0,.26,1,0,0)
  for(const [x,col] of [[3.76,ink],[3.812,amber],[3.9,pine],[4.11,cream],[4.47,pine],[4.6,mint],[4.655,ink],[5.35,amber]])
   rect(x,-.1,3,2.2,col)
  c.restore()
  for(let i=0;i<26;i++){
   const x=.79+i*.196
   line(x,.3,x,1.49,'#ffe9a42a',.021)
   line(x+.018,.3,x+.018,1.49,'#3321000f',.012)
  }
  for(let x of [.71,1.8,2.98,4.21,5.69]){
   line(x,0,x,2,'#24170245');line(x+.013,0,x+.013,2,'#fff7bb5c')
   for(let y=.05;y<1.48;y+=.102)dot(x-.027,y,.009,seam)
  }
  for(let y of [.29,1.47,1.565,1.96]){
   line(0,y,6,y,seam,.011);line(0,y+.012,6,y+.012,glint,.009)
  }
  line(.72,1.515,5.7,1.515,'#482913',.026)
  for(let x of [1.02,2.71,3.32,5.38]){
   rect(x-.064,1.502,.128,.1,ink);rect(x-.057,1.51,.114,.044,'#d8c390')
  }
  for(let x of [1,3.65]){
   dot(x,.514,.094,seam);dot(x,.514,.074,'#ffe293');dot(x,.514,.052,'#846c49')
   line(x-.039,.514,x+.039,.514,cream,.017)
  }
  if(side<0)crest(c,tools,2.33,.927,1.13)
  else label('PP-07',2.39,.933,.684,2.59,ink)
  const wash=c.createLinearGradient(0,0,0,2)
  for(let [n,col] of [[0,'#7d310033'],[.16,'#fffcdd29'],[.58,'#fff0bd00'],[.74,'#69240018'],[.8,'#fff7df22'],[1,'#270e0029']])wash.addColorStop(n,col)
  rect(0,0,6,2,wash)
 })
}

export function tailPaint(){
 return layout(640,384,2.25,1.4,(c,{line,rect})=>{
  rect(0,0,2.25,1.4,amber)
  c.save();c.transform(1,0,.21,1,0,0)
  rect(1.15,0,1.3,1.4,pine);rect(1.23,0,.19,1.4,cream);rect(1.48,0,.045,1.4,mint)
  rect(1.9,0,1,1.4,amber)
  c.restore()
  line(.235,.892,2.16,.892,'#3f220e',.023)
  line(.235,.918,2.16,.918,glint,.015)
  for(let x=.43;x<2;x+=.27)line(x,.03,x,1.4,'#44331735')
  for(let x of [.52,1.71])rect(x,.86,.09,.075,ink)
 })
}

export function finPaint(side){
 return layout(640,512,2.5,2,(c,{line,rect,label})=>{
  rect(0,0,2.5,2,pine)
  c.save();c.transform(1,0,.19,1,0,0)
  rect(0,0,2.5,.23,amber);rect(0,.215,2.5,.078,cream);rect(0,.36,2.5,.05,mint)
  c.restore()
  line(1.895,0,1.895,2,'#021811aa',.022)
  line(1.916,0,1.916,2,'#ffffc75e')
  for(let y of [.56,1.54])rect(1.839,y,.126,.08,ink)
  c.save()
  c.translate(1.523,1.055);c.scale(-side,1)
  label('07',0,0,.514,.75,cream)
  c.restore()
  rect(0,1.55,2.5,.046,mint);rect(0,1.65,2.5,.35,amber)
 })
}

export function fuselagePaint(side){
 // Horizontal coordinate is z + 3.3. Vertical coordinate is .7 - y.
 return layout(2048,512,8,1.7,(c,{line,dot,rect,label})=>{
  rect(0,0,8,1.7,amber)
  function sweep(h,col){
   c.beginPath();c.moveTo(0,h+.13);c.bezierCurveTo(3,h+.37,4.4,h+.28,8,h-.34)
   c.lineTo(8,2);c.lineTo(0,2);c.fillStyle=col;c.fill()
  }
  sweep(.315,cream);sweep(.705,ink);sweep(.783,mint);sweep(.82,pine)
  sweep(.945,amber);sweep(.981,ink)
  for(let x of [.245,.965,1.62,2.88,3.9,5.71,6.58,7.22]){
   line(x,.02,x,1.68,seam,.012);line(x+.012,.02,x+.012,1.68,glint)
   for(let y=.08;y<1.62;y+=.095)dot(x-.024,y,.007,seam)
  }
  c.save();c.translate(4.89,.667);c.rotate(-.098);c.scale(-side,1)
  label('PATRULHA',0,0,.183,1.194,ink);c.restore()
  // Engine cooling slots.
  for(let x=.49;x<.88;x+=.089){
   line(x,.536,x-.071,.79,ink,.048);line(x+.031,.536,x-.04,.79,glint,.013)
  }
  for(let x of [1.71,2.79])rect(x,.609,.052,.162,ink)
  rect(2.459,.629,.205,.048,ink)
 })
}
