import * as T from 'three'

// Nested grids of fixed world samples. The vertex shader stitches the outer
// strip to the coarser lattice, without translating whole bands of terrain.
function rings(){
 const positions=[],indices=[],N=64
 for(let step=4;step<=256;step*=2){
  for(let j=-N;j<=N;j++)for(let i=-N;i<=N;i++){
   const k=positions.length/3
   positions.push(i,step,j)
   if(i===N||j===N||step>4&&Math.max(Math.abs(i+.5),Math.abs(j+.5))<N/2)continue
   indices.push(k,k+129,k+1,k+1,k+129,k+130)
  }
 }
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setIndex(indices)
 return g
}
const common=`
uniform sampler2D field, crowns, atlas, waves, elevation, groundCover, soilMap, canopyAtlas;
uniform float clockTime;
uniform sampler2D shadowPatch;
uniform vec2 patchCenter;
varying vec3 location;
vec2 coords(vec2 p){return p*vec2(.00005,-.00005)+.5;}
vec2 leaves(vec2 p){
 // Continuous warp breaks the regular spacing of the mirrored crown tile.
 return p/370.+.066*sin(p.yx*.012)+.118*sin(p*.0053);
}
`
const vertexShader=common+`
varying vec3 groundNormal;
uniform vec2 center;
void main(){
 float stepSize=position.y;
 // Each grid vertex has a fixed world address until it leaves the ring.
 // At the outer edge two fine cells share one coarse vertex. The floor
 // operation also matches the inner hole on the negative side of the map.
 vec2 cell=floor(center/stepSize)+position.xz;
 vec2 p=cell*stepSize;
 vec2 delta=abs(p-center)/stepSize;
 float morph=smoothstep(42.,61.,max(delta.x,delta.y));
 p-=mod(cell,2.)*stepSize*morph;
 vec2 uv0=coords(p);
 float h=textureLod(elevation,uv0,0.).r*500.-60.;
 // Derive smooth lighting from the DEM, independent of mesh resolution.
 vec2 pixel=vec2(1./667.,0.);
 float dx=textureLod(elevation,uv0+pixel.xy,0.).r-textureLod(elevation,uv0-pixel.xy,0.).r;
 float dz=textureLod(elevation,uv0-pixel.yx,0.).r-textureLod(elevation,uv0+pixel.yx,0.).r;
 groundNormal=normalize(vec3(-dx,60./500.,-dz));
 float range=length(p-center);
 if(range<1000.){
  float tree=textureLod(field,uv0,0.).r;
  float light=textureLod(crowns,leaves(p),4.).g;
  h+=tree*(light-.34)*10.*(1.-smoothstep(180.,1000.,range));
 }
 location=vec3(p.x,h,p.y);
 gl_Position=projectionMatrix*viewMatrix*vec4(location,1.);
}
`
const fragmentShader=common+`
varying vec3 groundNormal;
// The slope and flow animation are only visual cues. The wet footprint
// stays tied to the spectral masks even where a channel is one pixel wide.
vec3 river(vec2 p, vec3 biome, vec3 view, vec3 material, vec3 lightSide, float dist){
 vec2 uv0=coords(p);
 vec2 ds=vec2(.00078,0.);
 vec3 east=texture2D(field,uv0+ds.xy).rgb, west=texture2D(field,uv0-ds.xy).rgb;
 vec3 north=texture2D(field,uv0+ds.yx).rgb, south=texture2D(field,uv0-ds.yx).rgb;
 vec2 grad=vec2(east.g-west.g,south.g-north.g)+2.1*vec2(east.b-west.b,south.b-north.b);
 float bank=1.-smoothstep(.004,.29,biome.b);
 float edge=1.-smoothstep(.0,.085,biome.b);
 float shade=max(max(east.r,west.r),max(north.r,south.r));
 // Wind on broad water, fine ripples along the local tangent of each bank.
 vec2 slope=grad/max(length(grad),.01);
 vec2 tangent=vec2(slope.y,-slope.x);
 vec2 flow=vec2(-.79,.58)*clockTime;
 vec2 a=texture2D(waves,(p+flow*2.2)/570.).rg-.5;
 vec2 b=texture2D(waves,(mat2(.82,-.57,.57,.82)*p-flow*1.8)/162.).rg-.5;
 vec2 c=texture2D(waves,(p.yx+flow.yx*1.3)/78.).rg-.5;
 float shelter=bank*smoothstep(.03,.55,shade+.32*lightSide.r);
 vec2 ripple=(a*.24+b*.17+c*.115)*(1.-.42*shelter);
 ripple-=tangent*dot(tangent,ripple)*bank*.56;
 vec3 n=normalize(vec3(ripple.x,1.,ripple.y));
 vec3 reflected=reflect(-view,n);
 float fresnel=pow(1.-clamp(dot(view,n),0.,1.),3.);
 float shallow=1.-smoothstep(0.,.73,biome.b+.07*a.x);
 float eddy=texture2D(waves,p/1130.+a*.035+flow*.00058).b;
 vec3 deep=mix(vec3(.018,.233,.259),vec3(.043,.45,.45),eddy);
 vec3 water=mix(deep,vec3(.10,.57,.48),shallow*.67);
 // Mineral rich pools and sand banks should not look like the deep main channel.
 float sediment=smoothstep(.29,.78,material.r);
 water=mix(water,mix(vec3(.25,.357,.259),vec3(.462,.375,.224),sediment),sediment*.81);
 water+=.041*a.x+.022*b.x;
 vec3 sky=mix(vec3(.98,.95,.84),vec3(.29,.70,.86),smoothstep(0.,.87,reflected.y));
 float cloud=texture2D(waves,reflected.xz*1.5+flow*.00032).b;
 sky=mix(sky,vec3(1.,.97,.84),smoothstep(.5,.76,cloud)*.67);
 vec3 sunlight=normalize(vec3(-.26,.41,-.80));
 float spec=max(dot(reflected,sunlight),0.);
 float glint=pow(spec,540.)*.76+pow(spec,42.)*.17;
 water=mix(water,sky,.092+(.59-.12*sediment)*fresnel);
 // Sample actual vegetation in the reflected direction, not a repeating blue rim.
 vec2 shoreLook=uv0+(reflected.xz*vec2(1.,-1.)+b*.27)*.00145;
 float reflectedTrees=texture2D(field,shoreLook).r;
 vec3 foliage=mix(vec3(.017,.148,.113),vec3(.11,.33,.168),.42+a.y+.33*b.y);
 water=mix(water,foliage,reflectedTrees*bank*(.53+.32*fresnel));
 water*=1.-.23*shelter-.18*lightSide.r*edge;
 float runnel=cos(biome.b*101.+a.x*1.15-clockTime*1.55);
 water+=vec3(.064,.112,.096)*max(0.,runnel)*edge*(.65+.55*c.y);
 water+=vec3(1.,.91,.60)*glint*(1.-.65*shelter);
 return water;
}
// Sample a mirrored tile inside a material atlas with explicit, unwrapped
// derivatives. This keeps the seams between quadrants out of the mip chain.
vec3 swatch(vec2 q,vec2 offset){
 vec2 mirror=1.-abs(fract(q*.5)*2.-1.);
 return textureGrad(groundCover,offset+.012+.476*mirror,dFdx(q)*.476,dFdy(q)*.476).rgb;
}
vec3 terrain(vec2 p,vec3 info,vec3 rgb,vec2 drift,float variation,float shade,float dist){
 float bank=info.b;
 float leafiness=info.g*.95-.15;
 float brightness=info.r;
 vec2 broad=texture2D(waves,p/660.).rb-.5;
 vec2 seed=p/166.+drift*.006+broad*.031;
 vec3 pasture=swatch(seed,vec2(0.,.5));
 vec3 hay=swatch(mat2(.8,.6,-.6,.8)*seed*.75,vec2(.5,.5));
 vec3 dirt=swatch(seed*.85,vec2(0.,0.));
 vec3 sand=swatch(seed.yx*.62,vec2(.5,0.));
 float breaks=broad.x*.12+drift.y*.068+(.42-hay.g)*.09;
 float green=smoothstep(.36,.715,leafiness+breaks);
 float bare=1.-smoothstep(.20,.49,leafiness+breaks*.48);
 float pale=smoothstep(.58,.92,brightness+breaks*.7);
 float light=clamp(.76+brightness*.55,.80,1.18);
 vec3 grass=(pasture-vec3(.33,.44,.045))*vec3(.60,.63,.33)+vec3(.284,.446,.147);
 vec3 straw=(hay-vec3(.53,.413,.202))*.61+vec3(.635,.527,.255);
 vec3 meadow=mix(straw,grass,green);
 meadow*=.93+.12*variation+.28*broad.y+.21*drift.x;
 vec3 soil=mix(vec3(.25,.165,.098),vec3(.78,.511,.286),smoothstep(.20,.73,brightness));
 soil+=(dirt-vec3(.699,.352,.155))*.88;
 vec3 beach=vec3(.846,.737,.49)+(sand-vec3(.84,.65,.42))*.79;
 soil=mix(soil,beach,pale*(.61+.39*bank));
 vec3 color=mix(meadow*light,soil,bare);
 // Keep spatial contrast from the source, including hard surfaces and runways.
 float mineral=1.-smoothstep(.21,.4,leafiness);
 vec3 toned=rgb/(.75+.65*rgb);
 color=mix(color,toned,.23+.18*mineral);
 color*=.86+.20*shade-.21*smoothstep(.62,1.,bank);
 color+=vec3(.028,.025,.013)*drift.x;
 return color;
}
void main(){
 vec2 p=location.xz;
 vec2 uv0=coords(p);
 vec3 view=normalize(cameraPosition-location);
 float dist=length(cameraPosition-location);
 vec3 normal=normalize(groundNormal);
 vec2 drift=texture2D(waves,p/210.).rg-.5;
 // Keep edge irregularity under a fraction of the 10 m input pixel.
 vec2 bankUv=uv0+drift*.00023;
 vec3 biome=texture2D(field,bankUv,-.5).rgb;
 vec3 info=texture2D(soilMap,bankUv).rgb;
 vec3 rgb=texture2D(atlas,uv0).rgb;
 vec3 lightSide=texture2D(field,bankUv+vec2(-.00046,.00068)).rgb;
 float shade=dot(normal,normalize(vec3(-.6,.75,-.45)));
 float variation=texture2D(waves,p/1700.).b;
 float wet=smoothstep(.24,.72,biome.g);
 float canopy=smoothstep(.20,.9,biome.r+drift.x*.16);
 vec3 land=vec3(0.);
 {
  land=terrain(p,info,rgb,drift,variation,shade,dist);
  {
   vec2 leaf=leaves(p);
   vec3 top=texture2D(crowns,leaf,.55).rgb;
   vec3 small=texture2D(crowns,leaf.yx*1.83+8.65,.65).rgb;
   vec3 green=mix(top,small,.12+.37*variation);
   float luma=green.g;
   vec3 forest=mix(vec3(.016,.113,.082),vec3(.247,.515,.201),smoothstep(.035,.56,luma));
   forest+=vec3(.56,.49,.08)*smoothstep(.47,.95,luma);
   forest+=vec3(.23,.085,.085)*(green.r-.19);
   forest*=clamp(.47+rgb.g*1.46,.73,1.32);
   forest*=mix(vec3(.69,.889,1.13),vec3(1.23,1.10,.84),variation);
   forest*=.76+.35*shade;
   land=mix(land,forest,canopy);
  }
  land*=1.-.26*lightSide.r*(1.-canopy);
 }
 land=mix(land,river(p,biome,view,info,lightSide,dist),wet);
 vec2 patchUV=(p-patchCenter)/2048.+.5;
 float occlusion=texture2D(shadowPatch,patchUV).r*(1.-smoothstep(.39,.495,max(abs(patchUV.x-.5),abs(patchUV.y-.5))));
 land*=mix(vec3(1.),vec3(.49,.57,.67),occlusion*(1.-wet*.52));
 float shadow=texture2D(waves,p/9300.).b;
 land*=.805+.30*smoothstep(.17,.59,shadow);
 float haze=1.-exp(-pow(dist*.000145,1.66));
 haze=max(haze,smoothstep(9200.,10300.,max(abs(p.x),abs(p.y))));
 vec3 mist=mix(vec3(.56,.77,.74),vec3(.79,.896,.84),smoothstep(.12,.9,haze));
 gl_FragColor=vec4(mix(land,mist,haze),1.);
}
`
export function createSurface(atlas,field,soilMap,[crowns,waves,groundCover,canopyAtlas],heights,base){
 const elevation=new T.DataTexture(Uint8Array.from(heights,v=>Math.round(Math.min(255,Math.max(0,((v-base)*1.65+60.)*.51)))),667,667,T.RedFormat)
 elevation.minFilter=elevation.magFilter=T.LinearFilter
 elevation.flipY=true;elevation.needsUpdate=true
 crowns.wrapS=crowns.wrapT=T.MirroredRepeatWrapping
 crowns.anisotropy=4;atlas.anisotropy=4;canopyAtlas.anisotropy=2
 waves.wrapS=waves.wrapT=T.RepeatWrapping
 groundCover.anisotropy=4
 const uniforms={patchCenter:{value:new T.Vector2(1e6,1e6)},shadowPatch:{value:null},groundCover:{value:groundCover},soilMap:{value:soilMap},canopyAtlas:{value:canopyAtlas},atlas:{value:atlas},field:{value:field},crowns:{value:crowns},waves:{value:waves},elevation:{value:elevation},clockTime:{value:0},center:{value:new T.Vector2()}}
 const mesh=new T.Mesh(rings(),new T.ShaderMaterial({uniforms,vertexShader,fragmentShader}))
 // Grid positions are offsets. The vertex shader centers them on the plane,
 // so bounds derived from the raw grid would hide the terrain during turns.
 mesh.frustumCulled=false
 const next=surveyArea(elevation,0xffce43),last=surveyArea(elevation,0x5effab)
 mesh.add(next,last)
 mesh.setZones=(target,radius,crossed,fade)=>{
  next.place(target,radius,1)
  last.place(crossed,radius,Math.min(1,fade*2))
 }
 mesh.advance=(renderer,x,z,dt)=>{
  uniforms.center.value.set(x,z)
  uniforms.clockTime.value+=dt
  overstory.updatePatch(renderer,x,z)
 }
 const overstory=emergents(uniforms);mesh.add(overstory)
 mesh.release=()=>{next.release();last.release();overstory.disposePatch();overstory.geometry.dispose();overstory.material.dispose();mesh.geometry.dispose();mesh.material.dispose();for(const t of [atlas,field,soilMap,elevation])t.dispose()}
 return mesh
}
// One translucent boundary above the canopy follows the same height map as
// the terrain. Drawing it after the trees avoids broken arcs between crowns.
function surveyArea(elevation,color){
 const uniforms={elevation:{value:elevation},zone:{value:new T.Vector3()},opacity:{value:1},
  ink:{value:new T.Color(color).convertLinearToSRGB()}}
 const material=new T.ShaderMaterial({
  uniforms,transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
  vertexShader:`
   uniform sampler2D elevation;
   uniform vec3 zone;
   varying vec2 delta;
   void main(){
    delta=position.xy*(zone.z+32.);
    vec2 p=zone.xy+delta;
    // Smooth out individual 30 m DEM samples without flattening ridges.
    vec2 uv0=p*vec2(.00005,-.00005)+.5;
    float sum=0.;
    for(int i=-2;i<=2;i++)for(int j=-2;j<=2;j++){
     float w=float((3-abs(i))*(3-abs(j)));
     sum+=w*textureLod(elevation,uv0+vec2(i,j)/667.,0.).r;
    }
    float h=sum*(500./81.)-60.;
    gl_Position=projectionMatrix*viewMatrix*vec4(p.x,h+23.,p.y,1.);
   }`,
  fragmentShader:`
   uniform vec3 zone,ink;
   uniform float opacity;
   varying vec2 delta;
   void main(){
    float edge=length(delta)-zone.z;
    float aa=clamp(fwidth(edge),.75,15.);
    float width=max(3.,aa*.95);
    float rim=1.-smoothstep(width-aa*.5,width+aa*.5,abs(edge));
    float glow=1.-smoothstep(0.,24.,abs(edge));
    float wash=1.-smoothstep(-26.,5.,edge);
    gl_FragColor=vec4(ink,opacity*(.065*wash+.19*glow+.68*rim));
   }`
 })
 const area=new T.Mesh(new T.PlaneGeometry(2,2,40,40),material)
 area.frustumCulled=false;area.renderOrder=1
 area.place=(point,radius,opacity)=>{
  area.visible=!!point&&opacity>0
  if(area.visible){
   uniforms.zone.value.set(point[0],point[1],radius)
   uniforms.opacity.value=opacity
  }
 }
 area.release=()=>{area.geometry.dispose();material.dispose()}
 return area
}
// An upper layer of irregular, lit tree crowns. Cells are anchored in map
// coordinates, with their density controlled by the Sentinel vegetation mask.
function emergents(uniforms){
 const geo=new T.InstancedBufferGeometry()
 // Four intersecting leaf clusters in fixed world planes. The last one
 // closes the top of the canopy when seen from above.
 const v=[],idx=[]
 for(let axis=0;axis<4;axis++){
  const i=axis*4
  v.push(-1,1,axis, 1,1,axis,-1,-1,axis, 1,-1,axis)
  idx.push(i,i+2,i+1,i+2,i+3,i+1)
 }
 geo.setAttribute('position',new T.Float32BufferAttribute(v,3))
 geo.setIndex(idx)
 const side=134;geo.instanceCount=side*side
 const vertexShader=common+`
 uniform vec2 center;
 varying vec2 local;
 flat out vec3 tint;
 varying float vigour;
 varying float mature;
 varying float fade;
 vec3 rand3(vec2 x){
  vec3 p=fract(x.xyx*vec3(.1031,.1030,.0973));
  p+=dot(p,p.yxz+33.33);
  return fract((p.xxy+p.yxx)*p.zyx);
 }
 void main(){
  vec2 cell=floor(center/17.)+vec2(gl_InstanceID%${side},gl_InstanceID/${side})-${side/2}.;
  vec3 r=rand3(cell);
  vec2 p=(cell+r.xy)*17.;
  vec2 m=coords(p);
  vec3 cellInfo=textureLod(field,m,0.).rgb;
  float density=cellInfo.r;
  // Keep small channels and unvegetated flight lines open. Shrubs grow in
  // intermediate NDVI cells, while the denser canopy gets full crowns.
  float leafIndex=textureLod(soilMap,m,0.).g*.95-.15;
  mature=smoothstep(.47,.92,density);
  float shrubs=smoothstep(.51,.695,leafIndex)*smoothstep(.21,.53,r.x+leafIndex*.32);
  float adjacentWater=textureLod(field,m,1.5).g;
  float d=distance(center,p);
  float cover=max(mature,shrubs*.53);
  cover*=1.-smoothstep(.08,.38,cellInfo.g);
  cover*=1.-.62*smoothstep(.12,.58,adjacentWater);
  if(cover<.065){gl_Position=vec4(0.,0.,-2.,1.);return;}
  float radius=(6.1+9.3*r.z)*cover;
  #ifdef DRAW_SHADOW
  // The projected shadow is cached in world coordinates. It follows
  // foliage on the terrain, including the slope of each embankment.
  local=position.xy;
  tint=r;
  vec2 point=p+radius*(vec2(.52,.66)+position.xy*vec2(1.1,1.04));
  gl_Position=vec4((point-patchCenter)/1024.,0.,1.);
  return;
  #endif
  // Texture coordinates and geometry stay locked to the same site and
  // orientation for the entire flight, including when the plane banks.
  float y=textureLod(elevation,m,0.).r*500.-60.;
  float light=textureLod(crowns,leaves(p),4.).g;
  y+=density*(light-.34)*10.*(1.-smoothstep(180.,1000.,d));
  float angle=6.2831853*r.x+position.z*1.04719755;
  vec2 axis=vec2(cos(angle),sin(angle));
  vec2 crossAxis=vec2(-axis.y,axis.x);
  vec2 offset=axis*position.x;
  float h=position.y*(.79+.23*r.y)+.24;
  if(position.z>2.5){
    offset+=crossAxis*position.y;
    h=.48+.13*r.y+.23*position.y;
  }else{
    offset+=crossAxis*(.27*position.y+.105);
  }
  location=vec3(p.x,y,p.y)+radius*vec3(offset.x,h,offset.y);
  local=position.xy;
  tint=r;
  // Fade faces viewed edge-on to avoid subpixel slivers in turns.
  vec3 toward=normalize(cameraPosition-vec3(p.x,y,p.y));
  float incidence=abs(dot(toward.xz,crossAxis)-.29*toward.y);
  float coverage=position.z>2.5?smoothstep(.38,.96,toward.y):smoothstep(.075,.41,incidence);
  fade=coverage*(1.-smoothstep(620.,1080.,d));
  vigour=clamp(.51+textureLod(atlas,m,0.).g*1.32,.76,1.16);
  gl_Position=projectionMatrix*viewMatrix*vec4(location,1.);
 }`
 const fragmentShader=common+`
 varying vec2 local;
 flat in vec3 tint;
 varying float vigour;
 varying float mature;
 varying float fade;
 void main(){

  // Pick from three crowns and a smaller palm group; UVs inset to avoid atlas bleed.
  float selector=fract(tint.x*4.81+tint.z*1.66);
  float kind=selector<.43?0.:(selector<.83?1.:(selector<.91?2.:3.));
  vec2 origin=vec2(mod(kind,2.),1.-floor(kind*.5))*.5;
  vec2 coord=vec2(local.x*sign(tint.y-.5),local.y);
  vec4 leavesMap=texture2D(canopyAtlas,origin+.25+.245*coord,.34);
  float alpha=smoothstep(.06,.94,leavesMap.a)*(1.-smoothstep(.82,1.,max(abs(local.x),abs(local.y))));
  alpha*=fade;
  vec3 rgb=leavesMap.rgb;
  // Vary temperature and light by species. Darken the understorey.
  rgb*=mix(vec3(.49,.79,.96),vec3(.94,1.,.74),tint.x);
  rgb+=vec3(.011,.045,.040);
  rgb*=mix(.87,1.1,tint.z)*vigour*(.53+.47*smoothstep(-.72,.56,local.y));
  rgb*=.84+.24*smoothstep(.17,.59,texture2D(waves,location.xz/9300.).b);
  float d=distance(cameraPosition,location);
  float haze=1.-exp(-pow(d*.000145,1.66));
  gl_FragColor=vec4(mix(rgb,vec3(.56,.77,.74),haze),alpha*(.79+.15*mature));
 }`
 const mesh=new T.Mesh(geo,new T.ShaderMaterial({uniforms,vertexShader,fragmentShader,transparent:true,side:T.DoubleSide,forceSinglePass:true,depthWrite:false}))
 mesh.frustumCulled=false
 // One small pass when the aircraft changes cells; never recalculate every tree per terrain pixel.
 const target=new T.WebGLRenderTarget(1024,1024,{depthBuffer:false,stencilBuffer:false,format:T.RedFormat})
 uniforms.shadowPatch.value=target.texture
 const capture=new T.Scene(),ortho=new T.OrthographicCamera(-1,1,1,-1,0,2)
 const quad=new T.PlaneGeometry(2,2)
 const shadowGeo=new T.InstancedBufferGeometry()
 shadowGeo.index=quad.index;shadowGeo.attributes.position=quad.attributes.position
 shadowGeo.instanceCount=geo.instanceCount
 const shade=new T.Mesh(shadowGeo,new T.ShaderMaterial({
   uniforms,vertexShader,defines:{DRAW_SHADOW:1},depthTest:false,depthWrite:false,
   transparent:true,blending:T.AdditiveBlending,
   fragmentShader:`
   varying vec2 local;
   flat in vec3 tint;
   void main(){
     float norm2=dot(local,local);
     float strength=(1.-smoothstep(.055,1.,norm2))*(.7+tint.z*.29);
     gl_FragColor=vec4(strength,0.,0.,1.);
   }`
 }))
 shade.frustumCulled=false;capture.add(shade)
 mesh.updatePatch=(renderer,x,z)=>{
  const c=uniforms.patchCenter.value
  if(Math.abs(c.x-x)<34&&Math.abs(c.y-z)<34)return
  c.set(Math.round(x*.5)*2,Math.round(z*.5)*2)
  const prev=renderer.getRenderTarget(),color=renderer.getClearColor(new T.Color()),alpha=renderer.getClearAlpha()
  renderer.setRenderTarget(target)
  renderer.setClearColor(0,1)
  renderer.render(capture,ortho)
  renderer.setRenderTarget(prev)
  renderer.setClearColor(color,alpha)
 }
 mesh.disposePatch=()=>{target.dispose();shade.material.dispose();shadowGeo.dispose()}
 return mesh
}
