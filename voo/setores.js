import route from '../web/voo/setores/rota.json'

// Coordinates in the flight chart are local metres, never coordinates for
// a vote. Each point is fixed to the chip used to compile that chart.
export const sectors=route.map(({id,x,z,dem})=>({id,point:[x,z],dem}))
export function matchesMap(order){
 return order?.length===sectors.length&&sectors.every((sector,i)=>sector.id===order[i])
}

// Match the relative height of each 30 m GLO-30 sample to the surrounding
// landscape. Only the outer, contextual 320 m blends into the connector.
export function terrain(base,buffer){
 const n=667,step=20000/n
 if(base.length!==n*n||buffer.byteLength!==sectors.length*64*64*2)throw Error('Relevo incompleto')
 const heights=Float32Array.from(base,v=>v/.51-60)
 const data=new DataView(buffer)
 for(const {point:[x,z],dem} of sectors){
  const pixel=(u,v)=>data.getUint16((4096*dem+v*64+u)*2,true)
  const c=(x+10000)/step-.5,r=(z+10000)/step-.5
  const origin=heights[Math.round(r)*n+Math.round(c)]
  const offset=origin-(pixel(31,31)+pixel(32,31)+pixel(31,32)+pixel(32,32))/4
  for(let j=Math.ceil(r-960/step);j<=r+960/step;j++)for(let i=Math.ceil(c-960/step);i<=c+960/step;i++){
   const dx=(i-c)*step,dz=(j-r)*step
   const u=Math.max(0,Math.min(62.999,dx/30+31.5)),v=Math.max(0,Math.min(62.999,dz/30+31.5))
   const a=Math.floor(u),b=Math.floor(v),fx=u-a,fz=v-b
   const y=(pixel(a,b)*(1-fx)+pixel(a+1,b)*fx)*(1-fz)+(pixel(a,b+1)*(1-fx)+pixel(a+1,b+1)*fx)*fz
   // At low river banks restore the backdrop elevation before the water
   // becomes visible, so its surface stays level across the transition.
   const width=150+170*Math.min(1,Math.max(0,(heights[j*n+i]-3)/18))
   const t=Math.min(1,(640+width-Math.max(Math.abs(dx),Math.abs(dz)))/width)
   if(t<=0)continue
   heights[j*n+i]+=(y+offset-heights[j*n+i])*t*t*(3-2*t)
  }
 }
 return heights
}
