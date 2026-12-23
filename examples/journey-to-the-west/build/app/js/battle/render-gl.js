// 舞台的 WebGL2 画法：底景（按地面分段取景、受影、起火、湿地）、投影、立绘（环境色、边缘光、受击、拖影）、
// 地面光圈、扇子与笔触贴图、风与雨。只读场景描述，不管时间轴。拿不到 WebGL2 时由 render-2d.js 顶上。

const CAM = `
uniform vec4 uRig;uniform vec4 uCam;uniform vec2 uView;
vec2 proj(vec3 p){return vec2(uRig.w+uRig.x*(p.x-uCam.w)/p.y,uRig.z+uRig.x*(uRig.y-p.z)/p.y);}
vec4 clip(vec2 l){vec2 p=(l-uCam.xy)*uCam.z/(uView*.5);return vec4(p.x,-p.y,0.,1.);}`;
const NOISE = `
float h21(vec2 p){p=fract(p*vec2(123.34,345.45));p+=dot(p,p+34.345);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+1.),f.x),f.y);}
float fbm(vec2 p){float a=.5,r=0.;for(int i=0;i<4;i++){r+=a*vn(p);p=p*2.03+7.1;a*=.5;}return r;}`;

const VS_FULL = `#version 300 es
precision highp float;out vec2 vL;${CAM}
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);vec2 n=p*2.-1.;gl_Position=vec4(n,0,1);vL=uCam.xy+vec2(n.x,-n.y)*uView*.5/uCam.z;}`;

const FS_BG = `#version 300 es
precision highp float;in vec2 vL;out vec4 o;${CAM}${NOISE}
uniform sampler2D uP,uM,uS;uniform vec4 uMap;uniform vec4 uMap2;uniform vec3 uShCol;uniform float uShA;uniform vec3 uGrade;uniform float uSat,uT,uBlaze,uFire,uWet,uDim,uPunch,uTall,uRain,uHazeA;uniform vec4 uSpot;uniform vec3 uHaze;
// uMap: floorY, s, ax, bottom；uMap2: 图里地面行, 图宽, 图高, 动态强度
vec2 img(vec2 l){float y=l.y<=uMap.x?uMap2.x+(l.y-uMap.x)/uMap.y:uMap2.x+(l.y-uMap.x)/(uMap.w-uMap.x)*(uMap2.z-uMap2.x);return vec2(uMap.z+(l.x-uRig.w)/uMap.y,y)/uMap2.yz;}
float depth(float y){float e=uRig.x*uRig.y/(uMap.x-uRig.z);return y>uMap.x?uRig.x*uRig.y/(y-uRig.z):e*(1.+(uMap.x-y)/150.);}
void main(){
  vec2 l=vL;l.x+=uRig.x*uCam.w/depth(l.y);
  vec2 u=img(l);float fl=smoothstep(uMap.x-2.,uMap.x+8.,vL.y);
  vec4 m=texture(uM,u);
  float mo=uMap2.w;
  if(m.r>.02||m.b>.02){ // 火舌抖动、水流下泻
    vec2 w=vec2(vn(vL*vec2(.03,.016)+vec2(0.,uT*2.1))-.5,vn(vL*vec2(.034,.026)+vec2(7.,uT*2.8))-.5);
    l+=w*vec2(11.,20.)*m.r*mo*(1.+uBlaze);
    l.y-=m.b*mo*(vn(vec2(vL.x*.25,vL.y*.045-uT*3.4))-.5)*13.;
    u=img(l);
  }
  vec3 c;
  if(uPunch>.002){c=vec3(0);vec2 dir=(vL-uSpot.xy)*uPunch;for(int i=0;i<7;i++)c+=texture(uP,img(l-dir*float(i)/7.)).rgb;c/=7.;}
  else c=texture(uP,u).rgb;
  if(uTall>.5){float X=(vL.x-uRig.w)*depth(vL.y)/uRig.x,D=depth(vL.y);float g=fbm(vec2(X*5.,D*4.))*.6+fbm(vec2(X*17.,D*11.))*.4;c*=1.+fl*(g-.47)*.34;}
  float pulse=.5+.3*sin(uT*6.3)*mo+.45*(vn(vec2(uT*4.3,1.))-.5)*mo;
  c*=1.+m.g*(pulse-.45)*.42*(1.+uBlaze*1.6);
  c+=m.r*vec3(.16,.08,.02)*(pulse-.4)*(1.+uBlaze*2.);
  float lu=dot(c,vec3(.3,.59,.11));c=mix(vec3(lu),c,uSat)*uGrade;
  // 场边妖火映在地上
  if(uFire>.002){float g=exp(-max(vL.y-uMap.x,0.)/95.)*(.6+.4*pulse)+.12;float up=exp(-max(uMap.x-vL.y,0.)/110.);c+=c*uFire*(1.-.35*uTall)*vec3(1.5,.55,.12)*(vL.y>uMap.x?g:up*.75);}
  // 湿地：地面压暗，倒映远景，水洼成片
  if(uWet>.002&&vL.y>uMap.x-4.){
    float D=depth(vL.y),X=(vL.x-uRig.w)*D/uRig.x;float pud=smoothstep(.38,.62,fbm(vec2(X*.42+3.,D*.95)));
    vec2 rp=vec2(0);if(uRain>.01)for(int i=0;i<2;i++){vec2 q=vec2(X*(1.6+float(i)),D*(1.5+float(i)*.8));vec2 id=floor(q),f=fract(q)-.5;float r=h21(id+float(i)*9.),ph=fract(uT*1.25+r);float d=length(f*vec2(1.,1.4)-(vec2(r,fract(r*7.))-.5)*.4);rp+=normalize(f+.001)*smoothstep(.035,.0,abs(d-ph*.34))*(1.-ph)*uRain;}
    vec2 q=vec2(vL.x+(vn(vec2(vL.x*.05,vL.y*.22+uT*.9))-.5)*9.+rp.x*16.,2.*uMap.x-vL.y*1.0-(vL.y-uMap.x)*.15+rp.y*20.);
    vec3 r=texture(uP,img(q),1.8).rgb;float k=uWet*(.24+.52*pud);
    c=c*mix(1.,.62,uWet*(.55+.45*pud));c=mix(c,r*uGrade*1.02,k*fl);c+=vec3(.75,.88,1.)*length(rp)*.22*uWet;
  }
  vec4 sh=texture(uS,(vL-uCam.xy)*uCam.z/uView*vec2(1.,-1.)+.5);
  float a=clamp(sh.r*uShA*(1.-uWet*.45),0.,1.);c*=mix(vec3(1),uShCol,a);
  c*=mix(vec3(1),uShCol*.75,clamp(sh.g*.9,0.,1.));
  c=mix(c,uHaze,uHazeA*(vL.y<uMap.x?.75+.25*vn(vL*.012+uT*.2):.75*exp(-(vL.y-uMap.x)/170.)));
  if(uDim>.002){vec2 q=(vL-uSpot.xy)/uSpot.zw;float s=exp(-dot(q,q)*1.1);c*=1.-uDim*(1.-s);}
  vec2 vg=(vL-uCam.xy)*uCam.z/uView;c*=1.-dot(vg,vg)*.42;
  o=vec4(c,1);}`;

const VS_UNIT = `#version 300 es
precision highp float;layout(location=0) in vec2 a;out vec2 vU;out float vH;${CAM}
uniform vec4 uAt;     // X, d, 横偏(米), 离地(米)
uniform vec4 uImg;    // 图宽, 图高, 着地点 x, y（像素）
uniform vec4 uFit;    // 每像素多少米, 朝向, 横向缩放, 纵向缩放
uniform vec4 uPose;   // 转角, 倾斜, 旋转轴高度(米), 身高(米)
uniform vec4 uIdle;   // 时间, 相位, 摆幅, 风
uniform vec4 uSh;     // 模式(0 身,1 影,3 倒影), 影 dx, 影 dd
uniform vec4 uFt;     // 左脚 x、右脚 x、两脚各比着地点高多少（米）：两脚一前一后时影子各从脚下出
void main(){
  vec2 q=mix(vec2(-.2),vec2(1.2),a);if(uSh.x>.5)q=a;
  vU=q;
  vec2 m=vec2((q.x*uImg.x-uImg.z)*uFit.x,(uImg.w-q.y*uImg.y)*uFit.x);
  float fg=mix(uFt.z,uFt.w,clamp((m.x-uFt.x)/max(uFt.y-uFt.x,.01),0.,1.));float dg=uAt.y*uRig.y/(uRig.y-fg*uFit.w);
  float hn=clamp(m.y/uPose.w,0.,1.3),t=uIdle.x,ph=uIdle.y,k=uIdle.z;
  float ed=smoothstep(.16,.5,abs(q.x-.5));
  m.y*=1.+k*.011*sin(t*1.75+ph)*smoothstep(0.,.7,hn);
  m.x+=k*(sin(t*.86+ph)*.022*hn*hn+ed*hn*.026*sin(t*1.9+m.y*2.1+ph));
  m.y+=k*ed*.02*sin(t*1.6+m.x*2.4+ph*1.7);
  // 风：衣带与上身顺风倒，迎风抖
  float w=uIdle.w;m.x+=w*uFit.y*(hn*hn*.09+ed*hn*.17*(.7+.5*sin(t*13.+m.y*5.+ph)));m.y+=abs(w)*ed*.05*sin(t*15.+m.x*6.);
  m*=uFit.zw;m.x+=uPose.y*m.y;
  float c=cos(uPose.x),s=sin(uPose.x);vec2 r=vec2(m.x,m.y-uPose.z);m=vec2(c*r.x+s*r.y,-s*r.x+c*r.y+uPose.z);
  m.x*=uFit.y;
  vec3 P;float H=max(m.y,0.);vH=hn;
  if(uSh.x<.5)P=vec3(uAt.x+uAt.z+m.x,uAt.y,uAt.w+m.y);
  else if(uSh.x<1.5){float z=max(H-fg,0.)+uAt.w;P=vec3((uAt.x+uAt.z+m.x)*dg/uAt.y+uSh.y*z,max(dg-uSh.z*z,3.),0.);}
  else P=vec3(uAt.x+uAt.z+m.x,uAt.y,-uAt.w-m.y+2.*fg);
  gl_Position=clip(proj(P));}`;

const FS_UNIT = `#version 300 es
precision highp float;in vec2 vU;in float vH;out vec4 o;${NOISE}
uniform sampler2D uTex;uniform vec4 uUV;uniform vec4 uSh;uniform vec3 uTop,uFoot;uniform vec4 uRim;uniform vec2 uRimDir;
uniform vec4 uFlash;uniform vec4 uFx; // 去色, 溶解, 透明, 发光(蓄力)
uniform vec4 uSmear;                  // 方向(uv), 强度, 亮度
uniform float uT;uniform vec3 uGlowCol;
uniform vec4 uB1,uB2,uBCol,uEye;uniform vec2 uEyeK; // 兵器两段（图内比例），光色与浓度（负值发乌）；两只眼与金光
float seg(vec2 p,vec4 s,float a){vec2 q=vec2(p.x*a,p.y),u=vec2(s.x*a,s.y),v=vec2(s.z*a,s.w)-u;float h=clamp(dot(q-u,v)/max(dot(v,v),1e-5),0.,1.);return length(q-u-v*h);}
vec4 tx(vec2 u,float b){vec2 e=step(vec2(0),u)*step(u,vec2(1));return texture(uTex,uUV.xy+clamp(u,0.,1.)*uUV.zw,b)*e.x*e.y;}
void main(){
  if(uSh.x>.5&&uSh.x<1.5){float r=.003+.017*vH,A=0.;for(int i=0;i<8;i++){float g=float(i)*.785;A+=tx(vU+vec2(cos(g),sin(g))*r,1.5).a;}A=A/8.;o=vec4(A*mix(1.,.42,clamp(vH,0.,1.))*uFx.z,0,0,0);return;}
  vec4 c;
  if(uSmear.z>.01){c=vec4(0);float W=0.;for(int i=0;i<11;i++){float k=float(i)/10.;float w=1.-k*.75;c+=tx(vU+uSmear.xy*k*uSmear.z,-.4)*w;W+=w;}c/=W;c*=1.12;}
  else c=tx(vU,-.55);
  float bl=0.;vec4 aura=vec4(0);
  if(abs(uBCol.a)>.01){float d=min(seg(vU,uB1,uEyeK.y),seg(vU,uB2,uEyeK.y));bl=smoothstep(.05,.018,d);float A=abs(uBCol.a);
    if(uBCol.a>0.){float run=.72+.28*sin(uT*5.2-(vU.x+vU.y)*13.);aura=vec4(uBCol.rgb*exp(-d*d*900.)*A*run*.75,0.);}
    else{float n=fbm(vec2(vU.x*9.,vU.y*7.+uT*.55));float dn=min(seg(vU+vec2(.02*sin(uT+vU.y*9.),.06),uB1,uEyeK.y),seg(vU+vec2(0.,.06),uB2,uEyeK.y));float s=smoothstep(.10,.0,dn)*smoothstep(.42,.72,n)*A*.8;aura=vec4(vec3(.34,.33,.35)*s,s);}}
  if(c.a<.004){if(aura.a+aura.r<.01)discard;o=aura*uFx.z;return;}
  vec3 k=c.rgb/max(c.a,.001);
  k*=mix(uFoot,uTop,smoothstep(.05,.75,vH));
  if(uRim.a>.01){float b=max(tx(vU+uRimDir*.011,.6).a,.0)*.5+tx(vU+uRimDir*.021,1.2).a*.5;float r=clamp(1.-b,0.,1.)*c.a;k+=uRim.rgb*r*uRim.a*(.35+k);}
  float lu=dot(k,vec3(.3,.59,.11));k=mix(k,vec3(lu)*vec3(.92,.94,1.),uFx.x);k*=uSmear.w;
  if(uBCol.a>.01)k=mix(k,k*.45+uBCol.rgb*(.35+.95*lu),bl*min(uBCol.a,1.)*.8);else if(uBCol.a<-.01)k=mix(k,vec3(lu)*.34,bl*-uBCol.a*.85);
  if(uEyeK.x>.01){vec2 e1=(vU-uEye.xy)*vec2(uEyeK.y,1.),e2=(vU-uEye.zw)*vec2(uEyeK.y,1.);float e=exp(-dot(e1,e1)*5200.)+exp(-dot(e2,e2)*5200.),f2=exp(-e1.y*e1.y*60000.-e1.x*e1.x*500.)+exp(-e2.y*e2.y*60000.-e2.x*e2.x*500.);k+=vec3(1.,.82,.3)*(e*1.5+f2*.9)*uEyeK.x;}
  k+=uGlowCol*uFx.w*(.25+.55*lu)*(.75+.25*sin(uT*9.));
  k=mix(k,uFlash.rgb*(.55+.75*lu),uFlash.a);
  float al=c.a*uFx.z;
  if(uFx.y>.001){float n=fbm(vU*vec2(7.,9.))*.75+vn(vU*46.)*.25;float e=uFx.y*1.25-.12+vH*.0;float q=smoothstep(e,e+.07,n);float edge=smoothstep(e+.16,e+.02,n);k=mix(k,vec3(.05,.035,.04),edge);al*=q;}
  if(uSh.x>2.5){al*=.5*(1.-clamp(vH,0.,1.)*.75);k*=.62;}
  o=vec4(k*al,al)+aura*uFx.z*(1.-uFx.y);}`;

const VS_DECAL = `#version 300 es
precision highp float;layout(location=0) in vec2 a;out vec2 vP;${CAM}uniform vec4 uD; // X,d,rx,rd
void main(){vP=a*2.-1.;gl_Position=clip(proj(vec3(uD.x+vP.x*uD.z,max(uD.y-vP.y*uD.w,3.),0.)));}`;
const FS_DECAL = `#version 300 es
precision highp float;in vec2 vP;out vec4 o;${NOISE}uniform float uT,uKind,uA;uniform vec3 uC1,uC2;uniform vec4 uD;uniform vec2 uLn;
float band(float r,float c,float w){return smoothstep(w,0.,abs(r-c));}
void main(){float r=length(vP),an=atan(vP.y,vP.x);if(r>1.)discard;float b=0.,g=0.;
  float br=.72+.5*vn(vec2(an*5.,r*20.))-.12;
  if(uKind<.5){ // 当前行动者：双圈加流动缺口
    b=band(r,.86,.045)*br*(.55+.45*smoothstep(-.4,.6,sin(an*3.-uT*1.6)));b+=band(r,.70,.018)*.6;
    b+=band(r,.78,.035)*smoothstep(.82,.98,cos(an*8.+uT*.9))*.9;g=smoothstep(1.,.1,r)*.24;
  }else if(uKind<1.5){ // 可选目标
    b=band(r,.80+.05*sin(uT*5.),.05)*br;b+=band(r,.62,.02)*.45;g=smoothstep(1.,.2,r)*.2;
  }else if(uKind<2.5){ // 防御：八卦阵
    float a8=an+uT*.35;float sec=floor(a8/.785398);float f=fract(a8/.785398)-.5;b=band(r,.92,.03)+band(r,.5,.02)*.8;
    for(int i=0;i<3;i++){float rr=.60+float(i)*.105;float brk=step(.5,h21(vec2(mod(sec,8.),float(i)+3.)));float seg=smoothstep(.30,.27,abs(f))*(1.-brk*smoothstep(.07,.05,abs(f)));b+=band(r,rr,.034)*seg*.95;}
    float yy=smoothstep(.02,.0,abs(r-.36));float cs=length(vP-vec2(0,.18)),c2=length(vP+vec2(0,.18));b+=yy*.6+(r<.36?.28*step(0.,(cs<.18?1.:(c2<.18?-1.:vP.x))):0.);g=smoothstep(1.,.0,r)*.3;
  }else if(uKind<3.5){ // 蓄力锁定：赤色裂圈
    float n=vn(vec2(an*9.,uT*2.));b=band(r,.86,.06)*(.6+.6*n)+band(r,.55+.3*fract(uT*.9),.05)*(1.-fract(uT*.9));g=smoothstep(.9,.0,r)*(.3+.12*sin(uT*8.));
  }else if(uKind>5.5){ // 光索：两个人脚下连着的一道，亮点沿着它走
    vec2 m=vP*vec2(uD.z,-uD.w);float L=max(length(uLn),.01);vec2 n=uLn/L;float t=dot(m,n),off=abs(dot(m,vec2(-n.y,n.x)));if(abs(t)>L)discard;
    float tw=.03+.012*sin(t*9.+uT*3.);b=smoothstep(tw,tw*.35,off)+smoothstep(.035,.0,abs(off-.075-.02*sin(t*7.-uT*2.4)))*.5;b+=smoothstep(.16,.0,off)*smoothstep(.82,1.,sin(t*3.2-uT*3.6))*.8;g=smoothstep(.26,.0,off)*.34;b*=smoothstep(L,L-.18,abs(t));
  }else if(uKind>4.5){ // 准星：被盯上的人
    float pl=.5+.5*sin(uT*5.);b=band(r,.74,.05);b+=band(r,.94,.022)*step(.35,abs(sin(an*2.)))*.8;float ax=min(abs(vP.x),abs(vP.y)*1.2);b+=smoothstep(.05,.02,ax)*smoothstep(.5,.54,r)*smoothstep(1.,.97,r);g=smoothstep(.8,.0,r)*(.2+.2*pl);
  }else{ // 施法：五行阵
    b=band(r,.9,.03)+band(r,.68,.02);float f=abs(fract(an/6.2832*5.+uT*.12)-.5);b+=band(r,.79,.07)*smoothstep(.12,.05,f);g=smoothstep(1.,.0,r)*.36;}
  b=min(b,1.);vec3 c=mix(uC2,uC1,b);float al=clamp(b+g,0.,1.)*uA;o=vec4(c*al,al*.55);}`;

const FS_CONTACT = `#version 300 es
precision highp float;in vec2 vP;out vec4 o;uniform float uA;void main(){float r=dot(vP,vP);o=vec4(0,exp(-r*2.6)*smoothstep(1.,.6,r)*uA,0,0);}`;

const VS_BAND = `#version 300 es
precision highp float;layout(location=0) in vec2 a;out vec2 vP;out float vX;${CAM}uniform vec4 uB;uniform float uLean; // X0,X1,d,h
void main(){float X=mix(uB.x,uB.y,a.x),z=(1.-a.y)*uB.w;vX=X;vP=vec2(a.x,1.-a.y);gl_Position=clip(proj(vec3(X+uLean*z*z*.6,uB.z,z)));}`;
const FS_FLAME = `#version 300 es
precision highp float;in vec2 vP;in float vX;out vec4 o;${NOISE}uniform sampler2D uTex;uniform float uT,uA,uSeed,uLean,uH,uFront;
vec4 lick(float X,float h,float seed,float sc,float alive){
  float n1=vn(vec2(X*1.7+seed,h*2.6-uT*2.3)),n2=vn(vec2(X*4.6+seed*3.,h*5.2-uT*4.1));
  vec2 p=vec2(X*sc/uH*.2734+seed*.37,h/max(uA*alive*(.86+.24*vn(vec2(X*.9+seed*5.,uT*.9))),.02));
  p.x+=((n1-.5)*.050+(n2-.5)*.018)*smoothstep(0.,.5,h);p.y+=(n1-.5)*.20*smoothstep(.05,.7,h)+(n2-.5)*.06*h;
  if(p.y>1.)return vec4(0);return texture(uTex,vec2(p.x,1.-p.y),-.3)*smoothstep(1.,.94,p.y);} // 贴图上缘淡出：不然边上取到粗一级的样，天上会浮出一串橙色虚线
void main(){ // 火舌取自火焰山彩绘，按上升的噪声牵扯；前后两层错开
  float side=smoothstep(0.,.05,vP.x)*smoothstep(1.,.95,vP.x);float alive=smoothstep(uFront+.3,uFront-1.6,vX);if(side<.01||alive<.03)discard;
  vec4 b=lick(vX,vP.y/.98,uSeed+2.7,1.25,alive),f=lick(vX+.7,vP.y/.8,uSeed,1.6,alive);
  b.rgb*=vec3(.86,.66,.62);vec4 c=f+b*(1.-f.a);
  float pulse=.94+.12*vn(vec2(uT*5.,vX*.6));c.rgb*=pulse;c*=side*smoothstep(0.,.12,uA*alive);o=c;}`;

const FS_GUST = `#version 300 es
precision highp float;in vec2 vL;out vec4 o;${CAM}${NOISE}uniform float uT,uFront,uAmt,uDir,uWidth;uniform vec3 uC;uniform vec2 uYs;
void main(){ // 风纹：流动场的等值线，断续成笔触；锋面推过之处最密
  vec2 v=(vL-uCam.xy)*uCam.z/uView;float x=v.x*uDir;float e=smoothstep(uWidth,.0,abs(x-uFront))+.0;
  float lead=smoothstep(.12,.0,abs(x-uFront-.06));if(e<.01&&lead<.01)discard;
  vec2 p=vec2(vL.x*uDir*.0021-uT*2.6,vL.y*.0088);p.y+=.34*fbm(vec2(p.x*1.4,p.y*1.5+uT*.2))+.1*sin(p.x*3.1+p.y*2.);
  float f=p.y*5.2+fbm(p*vec2(1.1,2.4))*1.35;float w=fwidth(f);float id=floor(f),ln=abs(fract(f)-.5);
  float r=h21(vec2(id,3.));float dash=smoothstep(.34,.60,fbm(vec2(p.x*1.9-uT*1.4+r*9.,id*3.7)));
  float thick=(.05+.24*r*r)*dash;float s=smoothstep(thick+w,thick-w,ln)*dash; // 粗细不一的一缕缕
  float bristle=.62+.38*smoothstep(.3,.6,vn(vec2(p.x*7.,fract(f)*26.+id*9.)));s*=bristle;
  float ink=smoothstep(thick+.045+w,thick+w,ln)*dash*(1.-smoothstep(thick+w,thick-w,ln));
  float mist=smoothstep(.25,.75,fbm(vec2(p.x*1.6-uT,p.y*3.)));
  float yk=smoothstep(uYs.x,uYs.x+.16,v.y)*smoothstep(uYs.y,uYs.y-.12,v.y);
  float a=(s*.95+ink*.5+mist*.42*e)*(e*.85+lead*.5)*uAmt*yk;
  vec3 c=mix(uC,uC*.28,clamp(ink-s,0.,1.));a=clamp(a,0.,.94);o=vec4(c*a,a);}`;

const FS_RAIN = `#version 300 es
precision highp float;in vec2 vL;out vec4 o;${CAM}${NOISE}uniform float uT,uAmt;
void main(){float a=0.;for(int i=0;i<4;i++){float k=float(i);vec2 p=vL;p.x+=p.y*(.13+.02*k);float w=9.+k*8.;float cx=p.x/w,id=floor(cx);float r=h21(vec2(id,k*17.));float L=130.+k*95.;float y=p.y/L-uT*(3.6+k*.6+r*.8)+r*37.;float iy=floor(y);float r2=h21(vec2(id*1.7+k,iy));float f=fract(y);
  float s=smoothstep(.07+.03*k,.0,abs(fract(cx)-.3-.4*r2)*w/9.)*smoothstep(.0,.35,f)*smoothstep(.55,.35,f)*step(.55-.0*k,r2);a+=s*(.30+.14*k);}
  a=min(a,.8)*uAmt;o=vec4(vec3(.82,.92,1.)*a,a);}`;

const FS_VEIL = `#version 300 es
precision highp float;in vec2 vL;out vec4 o;${CAM}uniform vec4 uC;void main(){o=vec4(uC.rgb*uC.a,uC.a);}`;

const SOFT = /swiftshader|llvmpipe|software|basic render/i; // 没有显卡加速，靠处理器硬算
export function createGL(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
  if (!gl) return null;
  const progs = {};
  function build(name, vs, fs) {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(`${name}: ${gl.getShaderInfoLog(s)}`);
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`${name}: ${gl.getProgramInfoLog(p)}`);
    const u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) ?? 0;
    for (let i = 0; i < n; i += 1) { const nm = gl.getActiveUniform(p, i).name; u[nm] = gl.getUniformLocation(p, nm); }
    progs[name] = { p, u };
  }
  try {
    build('bg', VS_FULL, FS_BG); build('unit', VS_UNIT, FS_UNIT); build('decal', VS_DECAL, FS_DECAL); build('contact', VS_DECAL, FS_CONTACT);
    build('flame', VS_BAND, FS_FLAME); build('gust', VS_FULL, FS_GUST); build('rain', VS_FULL, FS_RAIN); build('veil', VS_FULL, FS_VEIL);
  } catch (err) { console.warn('舞台着色器不可用，改用二维画法', err); return null; }

  // 网格：横 12 纵 18，衣带摆动与影子变形都靠它
  const NX = 12, NY = 18, verts = [], idx = [];
  for (let j = 0; j <= NY; j += 1) for (let i = 0; i <= NX; i += 1) verts.push(i / NX, j / NY);
  for (let j = 0; j < NY; j += 1) for (let i = 0; i < NX; i += 1) { const k = j * (NX + 1) + i; idx.push(k, k + 1, k + NX + 1, k + 1, k + NX + 2, k + NX + 1); }
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);

  const textures = new Map();
  const blank = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, blank); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  function texture(img) {
    if (!img) return blank;
    let t = textures.get(img);
    if (t) return t;
    t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    textures.set(img, t);
    return t;
  }
  const shTex = gl.createTexture(), fbo = gl.createFramebuffer();
  let sw = 0, sh = 0;
  function sizeShadow(w, h) {
    if (w === sw && h === sh) return;
    sw = w; sh = h;
    gl.bindTexture(gl.TEXTURE_2D, shTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, shTex, 0);
  }
  let cur = null, S = null;
  function use(name) {
    cur = progs[name]; gl.useProgram(cur.p);
    const { rig, LW, LH } = S.view, c = S.cam;
    gl.uniform4f(cur.u.uRig, rig.F, rig.CH, rig.HZ, rig.cx); gl.uniform4f(cur.u.uCam, c.x, c.y, c.z, c.dolly); gl.uniform2f(cur.u.uView, LW, LH);
    return cur.u;
  }
  const tex = (unit, t, loc) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(loc, unit); };
  const grid = () => gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_SHORT, 0);
  const full = () => gl.drawArrays(gl.TRIANGLES, 0, 3);

  function drawUnit(u, mode, U, over = {}) {
    const f = over.frame ?? u.frame; // { img, w, h, fx, fy, mpp }
    if (!f?.img) return;
    const L = S.light, e = S.env;
    const a = (over.alpha ?? 1) * u.alpha;
    if (a < 0.004) return;
    tex(0, texture(f.img), U.uTex);
    gl.uniform4f(U.uUV, ...(f.uv ?? [0, 0, 1, 1]));
    gl.uniform4f(U.uAt, over.X ?? u.X, over.d ?? u.d, u.ox, over.z ?? u.z);
    gl.uniform4f(U.uImg, f.w, f.h, f.fx, f.fy);
    gl.uniform4f(U.uFit, f.mpp * u.size, u.face, u.sx, u.sy);
    gl.uniform4f(U.uPose, over.rot ?? u.rot, u.lean, (u.pivot ?? 0) * u.size, u.stand * u.size);
    gl.uniform4f(U.uIdle, u.t, u.phase, S.motion && !u.still ? u.idle : 0, S.motion && !u.still ? (e.wind * e.windDir * u.face + (u.gust ?? 0)) : 0);
    gl.uniform4f(U.uSh, mode, L.shadow[0], L.shadow[1], 0);
    const ft = f.feet;
    gl.uniform4f(U.uFt, ft?.x0 ?? 0, ft?.x1 ?? 1, ft?.y0 ?? 0, ft?.y1 ?? 0);
    if (mode === 1) { gl.uniform4f(U.uFx, 0, 0, a * Math.max(0.25, 1 - u.z * 0.3) * (u.fly ? 0.35 : 1) * (1 - u.dissolve), 0); grid(); return; }
    const dim = 1 - e.dim * (u.lit ? 0 : 0.86);
    const rim = L.rimCol, w = e.wet, fire = e.fire;
    const tp = L.top.map((v, i) => v * e.unitGrade[i] * dim * (1 + fire * [0.1, 0.0, -0.05][i])), fo = L.foot.map((v, i) => v * e.unitGrade[i] * dim * (1 + fire * [0.34, 0.06, -0.06][i]));
    gl.uniform3f(U.uTop, tp[0], tp[1], tp[2]); gl.uniform3f(U.uFoot, fo[0], fo[1], fo[2]);
    const fk = Math.min(1, fire * 1.1);
    gl.uniform4f(U.uRim, rim[0] * (1 - fk) + fk, rim[1] * (1 - fk) + 0.5 * fk, rim[2] * (1 - fk) + 0.16 * fk, u.plain ? 0 : L.rimA * dim * (1 - w * 0.35) * (1 + fire * 0.25));
    gl.uniform2f(U.uRimDir, L.rim[0] * u.face * 1.5, -L.rim[1]);
    gl.uniform4f(U.uFlash, u.flash[0], u.flash[1], u.flash[2], u.flashA);
    gl.uniform4f(U.uFx, u.gray, u.dissolve, a, u.glow);
    gl.uniform4f(U.uSmear, u.smearX, u.smearY, over.smearA ?? u.smear, u.bright * (over.bright ?? 1));
    gl.uniform3f(U.uGlowCol, u.glowCol[0], u.glowCol[1], u.glowCol[2]); gl.uniform1f(U.uT, S.t);
    // 兵器与眼睛只在待机图上登记过位置，换了姿势就不画
    const bs = f.blades, es = f.eyes, B = bs?.[0], C = bs?.[1] ?? B, E = es?.[0], F = es?.[1] ?? E;
    gl.uniform4f(U.uBCol, ...(u.bladeCol ?? [0, 0, 0]), B && mode === 0 ? u.bladeA ?? 0 : 0); gl.uniform2f(U.uEyeK, E && mode === 0 ? u.eyeA ?? 0 : 0, f.w / f.h);
    if (B) { gl.uniform4f(U.uB1, B[0] / f.w, B[1] / f.h, B[2] / f.w, B[3] / f.h); gl.uniform4f(U.uB2, C[0] / f.w, C[1] / f.h, C[2] / f.w, C[3] / f.h); }
    if (E) gl.uniform4f(U.uEye, E[0] / f.w, E[1] / f.h, F[0] / f.w, F[1] / f.h);
    grid();
  }
  // 每只脚下一小团接触影，随脚的远近落在各自的地面上；离地就淡
  function drawContacts(u, U) {
    const f = u.frame, a = u.alpha * (1 - u.dissolve) * Math.max(0, 1 - u.z * 1.6) * (u.fly ? 0.4 : 1), CH = S.view.rig.CH;
    if (!f?.feet || a < 0.01 || Math.abs(u.rot) > 0.5) return;
    gl.uniform1f(U.uA, a);
    for (const c of f.feet.list) {
      const d = (u.d * CH) / (CH - c.y * u.size), k = d / u.d, r = (c.w * 0.62 + 0.05) * u.size;
      gl.uniform4f(U.uD, (u.X + u.ox + (c.x * u.face + u.lean * 0) * u.size) * k, d - 0.02, r, Math.max(0.1, Math.min(0.2, r * 0.6)));
      grid();
    }
  }
  const flameBand = (fl) => {
    const U = use('flame');
    tex(0, texture(S.blaze), U.uTex); gl.uniform1f(U.uH, fl.h); gl.uniform1f(U.uFront, fl.front ?? 99); gl.uniform4f(U.uB, fl.x0, fl.x1, fl.d, fl.h); gl.uniform1f(U.uT, S.t * (fl.speed ?? 1)); gl.uniform1f(U.uA, fl.a); gl.uniform1f(U.uSeed, fl.seed ?? 0); gl.uniform1f(U.uLean, fl.lean ?? 0);
    grid();
  };

  return {
    kind: 'webgl2', gl, software: SOFT.test(String(gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER))), warm(img) { texture(img); },
    drop(img) { const t = textures.get(img); if (t) { gl.deleteTexture(t); textures.delete(img); } },
    render(scene) {
      if (gl.isContextLost()) return;
      S = scene;
      const { view, light, env } = S, st = S.stage, W = canvas.width, H = canvas.height;
      gl.bindVertexArray(vao); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND);
      // 1 影：按 CSS 像素大小画，取最大值合并，两人影子相叠不会更黑
      sizeShadow(Math.max(2, Math.round(W / Math.max(1, S.dpr))), Math.max(2, Math.round(H / Math.max(1, S.dpr))));
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, sw, sh); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.blendEquation(gl.MAX); gl.blendFunc(gl.ONE, gl.ONE);
      let U = use('unit');
      for (const u of S.units) if (u.alpha > 0.01 && !u.noShadow) drawUnit(u, 1, U);
      U = use('contact');
      for (const u of S.units) if (u.alpha > 0.01 && !u.noShadow) drawContacts(u, U);
      gl.blendEquation(gl.FUNC_ADD);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H);
      // 2 底景
      gl.disable(gl.BLEND);
      U = use('bg');
      tex(0, texture(S.plate), U.uP); tex(1, texture(S.mask), U.uM); tex(2, shTex, U.uS);
      gl.uniform4f(U.uMap, st.y, st.s, st.ax, st.bottom); gl.uniform4f(U.uMap2, S.floorRow, 1536, 1024, S.motion ? 1 : 0);
      gl.uniform3f(U.uShCol, ...light.shadowCol); gl.uniform1f(U.uShA, light.shadowA);
      gl.uniform3f(U.uGrade, light.bg[0] * env.grade[0], light.bg[1] * env.grade[1], light.bg[2] * env.grade[2]);
      gl.uniform1f(U.uSat, light.sat * env.sat); gl.uniform1f(U.uT, S.t); gl.uniform1f(U.uBlaze, env.blaze); gl.uniform1f(U.uFire, env.fire); gl.uniform1f(U.uWet, env.wet); gl.uniform1f(U.uRain, env.rain);
      gl.uniform1f(U.uDim, env.dim); gl.uniform4f(U.uSpot, S.spot.x, S.spot.y, S.spot.rx, S.spot.ry); gl.uniform1f(U.uPunch, env.punch); gl.uniform1f(U.uTall, view.tall ? 1 : 0);
      gl.uniform3f(U.uHaze, ...env.haze); gl.uniform1f(U.uHazeA, env.hazeA);
      full();
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      // 3 湿地倒影
      if (env.wet > 0.02) { U = use('unit'); for (const u of S.units) if (u.alpha > 0.01) drawUnit(u, 3, U, { alpha: env.wet }); }
      // 4 地面光圈
      if (S.rings.length) {
        U = use('decal'); gl.uniform1f(U.uT, S.t);
        for (const r of S.rings) if (r.a > 0.01) { gl.uniform4f(U.uD, r.X, r.d, r.r, r.r * (r.sq ?? 0.8)); gl.uniform1f(U.uKind, r.kind); gl.uniform2f(U.uLn, r.line?.[0] ?? 0, r.line?.[1] ?? 0); gl.uniform1f(U.uA, r.a); gl.uniform3f(U.uC1, ...r.c1); gl.uniform3f(U.uC2, ...r.c2); grid(); }
      }
      // 5 场边火、立绘、扇子与贴图：按纵深由远到近
      const list = [...S.flames.filter((f) => f.a > 0.01).map((f) => ({ d: f.d, f })), ...S.units.map((u) => ({ d: u.d, u })), ...S.sprites.map((s) => ({ d: s.d, s }))].sort((a, b) => b.d - a.d);
      for (const it of list) {
        if (it.f) { flameBand(it.f); continue; }
        U = use('unit');
        const u = it.u ?? it.s;
        if (u.alpha < 0.01) continue;
        if (u.add) gl.blendFunc(gl.ONE, gl.ONE);
        for (const g of u.ghosts ?? []) drawUnit(u, 0, U, { X: g.X, d: g.d, z: g.z, rot: g.rot, alpha: g.a, smearA: Math.max(0.5, u.smear), bright: 1.15 });
        drawUnit(u, 0, U);
        if (u.echo > 0.01 && u.echoFrame && u.pose === 'idle') drawUnit(u, 0, U, { frame: u.echoFrame, alpha: u.echo * (0.86 + 0.14 * Math.sin(S.t * 3)), bright: 1.3 });
        if (u.add) gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      }
      // 6 风与雨
      for (const g of S.gusts) if (g.a > 0.01) { U = use('gust'); gl.uniform1f(U.uT, S.t); gl.uniform1f(U.uFront, g.x); gl.uniform1f(U.uAmt, g.a); gl.uniform1f(U.uDir, g.dir); gl.uniform1f(U.uWidth, g.w ?? 0.55); gl.uniform3f(U.uC, ...g.c); gl.uniform2f(U.uYs, g.y0 ?? -0.6, g.y1 ?? 0.6); full(); }
      if (env.rain > 0.01) { U = use('rain'); gl.uniform1f(U.uT, S.motion ? S.t : 0.3); gl.uniform1f(U.uAmt, env.rain); full(); }
      if (env.veil[3] > 0.004) { U = use('veil'); gl.uniform4f(U.uC, ...env.veil); full(); }
    },
    destroy() { textures.clear(); gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}
