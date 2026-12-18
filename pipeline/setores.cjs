// Compile the 3D flight maps from the SAME north-up Sentinel-2 images as
// the review sheet. No network requests, labels or AI predictions are used
// to draw the terrain. The 1.28 km analysis core never blends with scenery.
const fs=require('node:fs'),path=require('node:path')
const {execFileSync}=require('node:child_process')
const { chromium }=require('playwright')
const root=path.join(__dirname,'..'),web=path.join(root,'web'),base=path.join(web,'voo')
const out=path.join(base,'setores')
const {tiles,meta}=require('../web/data/tiles.json')
const positions=[]
function column(col,first,last){
 for(let row=first;;row+=Math.sign(last-first)){
  positions.push([(col-3.5)*2100,(row-4)*2000])
  if(row===last)break
 }
}
// A winding route through 8 x 9 distinct local maps. Only the connectors
// compress distances. Each chart uses 10 m/px, with north at the top.
column(5,8,1);column(6,1,8);column(7,8,0);column(6,0,0);column(5,0,0)
for(let i=4;i>=0;i--)column(i,i%2?8:0,i%2?0:8)
const order=['p00','n03']
const controls=tiles.filter(t=>!order.includes(t.id)&&t.truth!=='desconhecido')
const unknown=tiles.filter(t=>t.truth==='desconhecido')
while(controls.length||unknown.length){
 const block=controls.splice(0,10)
 unknown.splice(0,2).forEach((t,i)=>block.splice(Math.min(block.length,3+i*5),0,t))
 order.push(...block.map(t=>t.id))
}
if(order.length!==positions.length || new Set(order).size!==tiles.length || meta.display_m!==1920 || meta.model_m!==1280)throw Error('Catálogo incompatível com o trajeto')
const route=positions.map(([x,z],i)=>({id:order[i],x,z,dem:tiles.findIndex(t=>t.id===order[i])}))
const url=file=>'data:image/'+path.extname(file).slice(1)+';base64,'+fs.readFileSync(file).toString('base64')

async function compile(){
 fs.mkdirSync(out,{recursive:true})
 const browser=await chromium.launch({channel:'chrome',headless:true})
 try{
  const page=await browser.newPage()
  const chips=route.map(({id})=>['after','after_fc'].map(layer=>url(path.join(web,'img',id+'_'+layer+'.jpg'))))
  for(const name of ['rio','area']){
   const files=[name+'-flight.webp',name+'mask.png',name+'land.png']
   const input=files.map(file=>url(path.join(base,file)))
   const maps=await page.evaluate(async({input,chips,route})=>{
    const grid=(n)=>{const c=document.createElement('canvas');c.width=c.height=n;return c.getContext('2d',{willReadFrequently:true})}
    async function pixels(ctx,uri){
     const img=new Image();img.src=uri;await img.decode()
     const n=ctx.canvas.width
     if(img.width!==img.height || img.width!==(n===192?384:n))throw Error('Invalid input size')
     ctx.drawImage(img,0,0,n,n)
     return ctx.getImageData(0,0,n,n)
    }
    const small=grid(192),big=grid(2000),maps=[]
    for(const uri of input)maps.push(await pixels(big,uri))
    const ramp=(x,a,b)=>{const k=Math.min(1,Math.max(0,(x-a)/(b-a)));return k*k*(3-2*k)}
    for(let k=0;k<route.length;k++){
     const {x,z}=route[k]
     const rgb=(await pixels(small,chips[k][0])).data,fc=(await pixels(small,chips[k][1])).data
     const count=192*192,wet=new Float32Array(count),veg=new Float32Array(count),red=new Float32Array(count)
     // Undo the two display transfer curves from build_demo.py. Reconstructed
     // NIR is used for visual shading only; JPEG is not scientific band data.
     for(let i=0;i<count;i++){
      const n=5000*(fc[i*4]/255)**1.25,r=1600*(rgb[i*4]/255)**(1/.65),g=1600*(rgb[i*4+1]/255)**(1/.65)
      red[i]=r;veg[i]=(n-r)/Math.max(1,n+r)
      wet[i]=ramp(n,1130,530)*ramp((g-n)/Math.max(1,n+g),-.23,.17)*ramp(veg[i],.38,.02)
     }
     const depth=wet.slice(),bank=wet.slice()
     for(let pass=0;pass<2;pass++){
      const d=pass?-1:1
      for(let j=1;j<191;j++)for(let l=1;l<191;l++){
       const i=pass?count-1-(192*j+l):192*j+l
       depth[i]=Math.min(depth[i],Math.min(depth[i-d],depth[i-192*d])+1/22)
       bank[i]=Math.max(bank[i],Math.max(bank[i-d],bank[i-192*d])-.125)
      }
     }
     for(let i=0;i<count;i++){
      const u=i%192-96,v=Math.floor(i/192)-96,offset=4*(1000+x/10+u+2000*(1000+z/10+v))
      // Feather only the contextual margin of each independent chart.
      const extent=Math.max(Math.abs(u+.5),Math.abs(v+.5))
      const alpha=1-ramp(extent,65,95.5)
      const tree=ramp(veg[i],.545,.82)*ramp(red[i],800,295)*(1-wet[i])
      const values=[
       [rgb[i*4],rgb[i*4+1],rgb[i*4+2]],
       [255*tree,255*wet[i],255*depth[i]*wet[i]],
       tree>.97&&bank[i]===0?[58,255,0]:
        [255*Math.sqrt(red[i]/4600),255*Math.min(1,Math.max(0,(veg[i]+.15)/.95)),255*bank[i]]
      ]
      for(let m=0;m<3;m++)for(let ch=0;ch<3;ch++){
       const buf=maps[m].data,p=offset+ch
       const val=m===0?values[m][ch]:Math.round(values[m][ch]/4)*4
       buf[p]+=alpha*(val-buf[p])
      }
     }
    }
    return maps.map((map,i)=>{
     big.putImageData(map,0,0)
     return big.canvas.toDataURL(i?'image/png':'image/webp',.94).split(',')[1]
    })
   },{input,chips,route})
   files.forEach((file,i)=>{
    const bytes=Buffer.from(maps[i],'base64')
    if(!i){fs.writeFileSync(path.join(out,file),bytes);return}
    // Preserve all channels of the terrain masks, including narrow river banks.
    execFileSync('ffmpeg',['-loglevel','error','-y','-i','pipe:0','-c:v','libwebp','-lossless','1',
     '-pix_fmt','bgra','-compression_level','5',path.join(out,file.replace('.png','.webp'))],{input:bytes,windowsHide:true})
   })
   console.log(name,route.length,'setores')
  }
  fs.writeFileSync(path.join(out,'rota.json'),JSON.stringify(route,null,1)+'\n')
 }finally{await browser.close()}
}
compile().catch(e=>{console.error(e);process.exitCode=1})
