// The far edge of the table is only 130 design units high on desktop.
// Put the skyline and focal point there, then wrap the terrain around the
// near corners. All lighting overlays use the same projected coordinates.
const {cos, sin, PI, abs, pow, sqrt, max, min} = Math;
const TAU = 2*PI;
const signs = [-1,1];
const clamp = x => max(0,min(1,x));
const randAt = n => (sin(n*36.74)*73.81 % 1 + 1) % 1;
const tint = (ramp,t) => ramp[min(ramp.length-1,Math.floor(clamp(t)*ramp.length))];
const edges = (g, count, place) => {
  for (const side of signs) for (let i=0;i<count;i++) {
    const y=145+784*(i+g.rand()*.42)/count;
    place(720+side*(431+g.rand()*48),y,side,i);
  }
};
function ground(g, y, color) {
  g.face([[-80,y,0],[1520,y,0],[1520,1050,0],[-80,1050,0]],color);
}
function sky(g,ramp) {
  g.surface(1,ramp.length-1,(u,v)=>[-40+u*1520,-330,(-300-v*215)/.8],
    (_,v)=>tint(ramp,v),false);
}
function mound(g,x,y,z,w,d,h,color,seed=0) {
  g.surface(16,7,(u,v)=>{
    const a=TAU*u, b=v*PI*.68-.56;
    const r=cos(b)*(1+.1*sin(3*a+seed)+.07*cos(5*a-2*v+seed));
    return [x+w*r*cos(a)+w*.08*sin(v*4), y+d*r*sin(a), z+h*(sin(b)+.06*sin(3*a)*r)];
  },color);
}
function dust(ctx,g,n,y1,y2,color) {
  ctx.save();
  ctx.fillStyle=color;
  for(let i=0;i<n;i++) {
    const x=g.rand()*1440,y=y1+g.rand()*(y2-y1),r=.4+g.rand()**3*1.8;
    ctx.globalAlpha=.32+g.rand()*.66;
    ctx.beginPath();ctx.arc(x,y,r,0,TAU);ctx.fill();
  }
  ctx.restore();
}
function haze(ctx,x,y,rx,ry,color,alpha=1,mode='screen') {
  ctx.save();
  ctx.translate(x,y);ctx.scale(rx,ry);
  const gradient=ctx.createRadialGradient(0,0,0,0,0,1);
  gradient.addColorStop(0,color);
  gradient.addColorStop(.48,color+'85');
  gradient.addColorStop(1,color+'00');
  ctx.fillStyle=gradient;ctx.globalAlpha=alpha;ctx.globalCompositeOperation=mode;
  ctx.fillRect(-1,-1,2,2);ctx.restore();
}
function shaft(ctx,x,y,dx,h,w,color,alpha) {
  ctx.save();
  ctx.transform(1,0,dx/h,1,x,y);
  ctx.globalCompositeOperation='screen';
  const grad=ctx.createLinearGradient(0,0,0,h);
  grad.addColorStop(0,color);
  grad.addColorStop(1,color+'00');
  ctx.fillStyle=grad;
  ctx.globalAlpha=alpha/4;
  for(let i=0;i<8;i++) {
    const r=(.13+i/7)*w;
    ctx.beginPath();ctx.moveTo(-r*.54,0);ctx.lineTo(r*.54,0);
    ctx.lineTo(r*1.56,h);ctx.lineTo(-r*1.56,h);ctx.fill();
  }
  ctx.restore();
}
function lightLine(ctx,path,color,width,opacity=1) {
  ctx.save();ctx.globalCompositeOperation='screen';ctx.lineCap='round';ctx.lineJoin='round';
  for(const [s,a] of [[9,.065],[5,.12],[2,.37],[1,1],[.48,1]]) {
    ctx.globalAlpha=a*opacity;ctx.lineWidth=s*width;
    ctx.strokeStyle=s<1?'#fffdd7':color;ctx.stroke(path);
  }
  ctx.restore();
}
function reflection(ctx,g,x,y,w,h,n,color) {
  ctx.save();ctx.fillStyle=color;ctx.globalCompositeOperation='screen';
  for(let i=0;i<n;i++){
    const t=g.rand(),d=(g.rand()-.5)*w;
    ctx.globalAlpha=.12+g.rand()*.66;
    ctx.beginPath();ctx.ellipse(x+d+6*sin(24*t),y+h*t,.6+g.rand()*10,.2+g.rand()*.7,0,0,TAU);
    ctx.fill();
  }
  ctx.restore();
}

// Rainbow cave. Rounded deposits and dripstone share the same mineral bands.
// The stream winds between shelves below a break in the ceiling.
function cave(g) {
  const stone=['#292035','#613355','#a25137','#b09b3d','#60843a','#226657','#273b5b','#744282','#ad6251'];
  sky(g,['#17111a','#130e19']);
  ground(g,36,'#173932');
  // A warped series of mineral seams surrounding an underground passage.
  g.surface(155,28,(u,v)=>{
    const a=PI*u, r=1+v*2.83+.06*sin(a*11+v*7)+.045*cos(a*27);
    return [696+159*r*cos(a),72+8*sin(v*28+a*9)+6*cos(a*21),-29+89*r*sin(a)];
  },(u,v)=>tint(stone,(v*2.28+.12*sin(u*17)+.098*sin(71*u)+.26)%1),false);
  // Close the far left and right corners so the cave pool never meets bare sky.
  for(const s of signs) {
    mound(g,720+s*640,42,-8,260,55,95,s===1?'#2a2033':'#201b2e',s+7);
    mound(g,720+s*515,54,-6,175,42,72,s===1?'#3b2a46':'#2c2f48',s+11);
  }
  // The dark recess between the rear columns.
  mound(g,717,61,-12,147,30,71,'#100f18',3);
  for(const s of signs) {
    const bank=s===1?915:457;
    for(let i=0;i<44;i++){
      const x=bank+s*(g.rand()*370-87),y=65+g.rand()*73;
      mound(g,x,y,1,35+g.rand()*70,14+g.rand()*30,4+g.rand()*19,
        tint(stone,.35+.29*sin(x*.036)+g.rand()*.22),i);
    }
    for(let i=0;i<8;i++) {
      const x=720+s*(257+i*69+g.rand()*50),y=74+g.rand()*64,r=8+g.rand()**2*36;
      if(i===2||i===3)continue;
      const shade=tint(stone,.032+g.rand()*.54);
      g.surface(18,14,(u,v)=>{
        const a=u*TAU, t=pow(abs(v-.45)*1.78,3);
        const d=r*(.21+t*2.42)*(.85+.24*cos(5*a+.8*v));
        return [x+d*cos(a)+v*17*s+4*sin(7*v),y+.68*d*sin(a),v*176-6];
      },(u,v)=>v>.85?'#30212b':v<.16?'#807331':shade);
    }
  }
  for(let i=0;i<55;i++){
    const x=i*29-30,h=9+g.rand()**2*45;
    if(abs(x-854)<60)continue;
    const y=131+g.rand()*15;
    const c=tint(stone,g.rand()*.73);
    g.lathe(x,y,1.25*(y-1-h),[[.7,0],[3,h*.4],[8,h*.7],[22,h+5],[33,h+40]],c,12);
  }
  edges(g,20,(x,y,s,i)=>{
    const r=10+g.rand()*28, jx=(g.rand()-.5)*46;
    mound(g,x+s*(62+jx*.5),y,0,76+g.rand()*28,64+g.rand()*24,r+12,stone[(i+Math.floor(g.rand()*3))%8],i);
    if(i%2===0)mound(g,x+s*(16+g.rand()*20),y+18*(g.rand()-.3),0,30+g.rand()*18,24+g.rand()*14,r*.42,stone[(i+4)%8],i+5);
    if(i%5===2)g.lathe(x+s*(52+g.rand()*22),y,2,[[18+g.rand()*10,0],[11,22],[5,44+g.rand()*14],[1.2,64+g.rand()*16]],stone[(i+3)%8],12);
  });
  for(const [x,y,z,w] of [[381,108,6,68],[544,129,5,56],[855,119,12,73],[922,111,13,98],[1030,131,4,89]]) {
    for(let i=0;i<16;i++) {
      const a=i*2.4,d=sin(4*i)*w;
      mound(g,x+d,y+sin(a)*21,z,24+i,13,7+i*.6,stone[(i+2)%8],i+12);
    }
  }
  for(let j=0;j<19;j++)mound(g,j*81,929+sin(j*2)*40,-3,92,47,24,stone[j%8],j);
  return ctx=>{
    haze(ctx,706,72,173,64,'#060d19',.92,'source-over');
    for(const [x,y,c] of [[365,50,'#1ec282'],[481,54,'#bb5dff'],[549,36,'#fe9d3e'],[612,63,'#54ad4f'],[942,38,'#65df88'],[1030,66,'#ff8e53'],[1118,50,'#ac6aff']])
      haze(ctx,x,y,105,60,c,.38);
    shaft(ctx,862,-8,-77,155,78,'#ffefa2',.52);
    shaft(ctx,851,0,-84,147,27,'#ffffed',.46);
    shaft(ctx,883,0,-78,111,6,'#ffffde',.58);
    haze(ctx,866,3,80,44,'#fff8d6',.94);
    haze(ctx,803,114,97,22,'#ffc375',.86);
    haze(ctx,801,99,127,24,'#ffe276',.89);
    haze(ctx,821,102,112,17,'#ffffa8',.91);
    haze(ctx,706,101,464,81,'#402b28',.24);
    haze(ctx,270,46,263,95,'#130823',.42,'source-over');
    haze(ctx,1176,42,244,92,'#231323',.42,'source-over');
    haze(ctx,592,101,110,26,'#ff9447',.49);
    reflection(ctx,g,712,94,210,82,135,'#ffeab8');
    reflection(ctx,g,745,215,430,115,48,'#9ff4e3');
    for(const s of signs)for(let j=0;j<4;j++){
      const x=720+s*(392+18*sin(j*1.7)),y=196+j*175;
      haze(ctx,x,y,92,76,stone[(2+j)%stone.length],.44);
      reflection(ctx,g,x-s*38,y+12,72,95,24,'#c9fff2');
    }
    dust(ctx,g,99,8,138,'#fff5cd');
  };
}

// A small market at dusk. Suspended furniture rotates in 3D about its own
// centre so that the seat, legs and barrel hoops all share the same tilt.
function floating(g,x,y,z,size,angle,type) {
  const timber='#a75436', dark='#562044';
  const at=(a,b,c)=>[x+size*(a*cos(angle)-c*sin(angle)),y+size*.63*b,z+size*(a*sin(angle)+c*cos(angle))];
  const rod=(a,b,r,c=dark)=>g.beam(at(...a),at(...b),r*size,c,8);
  if(type===0) {
    g.surface(24,12,(u,v)=>{
      const r=14-3.2*(v*2-1)**2;
      return at(cos(u*TAU)*r,sin(u*TAU)*r,v*36-18);
    },(u,v)=>[1,2,9,10].includes(Math.round(v*12))?dark:
      Math.round(u*24)%3?'#c1794d':'#914735');
    for(const k of signs)g.face(Array.from({length:24},(_,i)=>at(11*cos(TAU*i/24),11*sin(TAU*i/24),18*k)),timber);
  }else if(type===1) {
    for(const s of signs){
      for(const t of signs)rod([s*10,t*9,-20],[s*8,t*8,0],1.7);
      rod([s*8,-9,0],[s*10,-11,23],1.9);
    }
    rod([-10,-11,22],[10,-11,22],2.9,timber);
    rod([-9,-10,13],[9,-10,13],2.3,timber);
    g.face([at(-11,-10,1),at(11,-10,1),at(11,11,1),at(-11,11,1)],'#dda064');
    rod([-11,11,0],[11,11,0],2.4);
  }else{
    rod([0,0,-18],[0,0,7],3,timber);
    rod([-12,0,-18],[12,0,-18],2.4);
    g.surface(28,2,(u,v)=>at(24*v*cos(TAU*u),24*v*sin(TAU*u),7),timber);
    g.surface(28,1,(u,v)=>at(24*cos(TAU*u),24*sin(TAU*u),4+3*v),dark);
  }
}

function plaza(g) {
  sky(g,['#481b63','#b74a80','#ffac6b']);
  ground(g,38,'#3e2356');
  const lights=[];
  for(let i=0;i<16;i++){
    const x=-60+i*104,y=51+13*cos(i*1.62),h=80+g.rand()*50;
    g.box(x,y,1,102,35,h,i%3?'#a95352':'#964661');
    g.box(x,y,h,111,42,6,'#4d2048');
    for(const z of [4,48,91]) {
      if(z>h)continue;
      g.box(x,y+18,z,104,4,3,'#5e2a39');
      for(const dx of [-33,0,32]){
        const px=x+dx;
        g.box(px,y+19,z+6,21,3,27,'#51244a');
        g.box(px,y+22,z+8,16,2,23,i%3===1&&dx===0?'#e77a38':'#ffdc80');
        g.box(px,y+23,z+9,1.5,2,22,'#b5694e');
        g.box(px,y+23,z+20,17,2,1.5,'#995646');
        lights.push([px,y+22-.8*(z+19)]);
      }
    }
    if(i%3===1||i===8)continue;
    for(let k=0;k<11;k++) {
      const a=x-52+k*9.5;
      g.face([[a,y+20,48],[a+9.5,y+20,48],[a+9.5,y+35,35],[a,y+35,35]],k%2?'#c83766':'#ffb977');
      g.box(a+4.7,y+35,31,9.5,2,5,k%2?'#942958':'#f69a53');
    }
  }
  for(let i=0;i<25;i++) {
    const y=79+i*36;
    for(let j=0;j<28;j++){
      const x=j*55+27*(i%2);
      g.box(x,y,.2,53,34,1.2,['#592d65','#703c71','#633264','#462552'][Math.floor(g.rand()*4)]);
    }
  }
  for(let i=0;i<5;i++) {
    const start=14+i*290;
    const pt=t=>[start+290*t,92,107-122*t*(1-t)+14*cos(i)];
    g.pipe([0,.25,.5,.75,1].map(pt),1.2,'#441734');
    for(let j=0;j<14;j++){
      const t=(j+.5)/14, [x,y,z]=pt(t);
      if(j%2){
        g.face([pt(t-.03),pt(t+.03),[x+3,y,z-14]],['#ed639b','#ffa94a','#59acc0'][j%3]);
      }else{
        g.box(x,y,z-5,3,2,5,'#62303a');
        g.orb(x,y,z-9,4,3,6,'#ffe498');
        lights.push([x,y-.8*(z-9)]);
      }
    }
  }
  const objects=[[270,116,55,1.55,-.47,1],[478,100,46,1.26,1.09,0],[578,93,45,.75,-.63,1],
    [839,94,47,.78,.73,0],[954,116,72,1.14,-.41,2],[1022,115,52,.85,-.7,1],[1165,134,62,1.52,.94,0]];
  edges(g,6,(x,y,s,i)=>objects.push([720+s*(445+g.rand()*75),y+60,94,1.25+g.rand()*.55,s*(.49+g.rand()),i%3]));
  for(const obj of objects)floating(g,...obj);
  return ctx=>{
    haze(ctx,716,45,650,79,'#fe9246',.33);
    for(const [x,y] of lights)haze(ctx,x,y,26,22,'#ffbf5a',.38);
    for(const [x,y,z,s] of objects) {
      haze(ctx,x,y-.8*z,42*s,42*s,'#db35f9',.41);
      haze(ctx,x,y-.8*z,29*s,26*s,'#ff68ed',.08);
    }
    const glyph=(cx,cy,rx,ry,stroke,opacity=1)=>{
      const path=new Path2D();
      path.ellipse(cx,cy,rx,ry,0,0,TAU);
      path.moveTo(cx+rx*.27,cy);
      path.ellipse(cx,cy,rx*.27,ry*.32,0,0,TAU);
      path.moveTo(cx-rx,cy);path.lineTo(cx-rx*.27,cy);
      path.moveTo(cx+rx*.27,cy);path.lineTo(cx+rx,cy);
      lightLine(ctx,path,'#df29ff',stroke,opacity);
      haze(ctx,cx,cy,rx*1.2,ry*1.4,'#cc12fa',.38*opacity);
    };
    for(const s of signs)for(let j=0;j<4;j++)haze(ctx,720+s*515,210+j*185,130,90,'#ff9b50',.16);
    glyph(712,96,198,25,6,.96);
    glyph(720,515,412,300,5.5,.46);
    dust(ctx,g,165,33,900,'#ffaff9');
  };
}

function mesas(g,back,colors,high) {
  for(let i=0;i<17;i++){
    const x=i*94+g.rand()*45-38;
    const y=back+g.rand()*18,r=65+g.rand()*64;
    const h=(.24+g.rand()*.76)*high;
    const cliff=x<484||x>958?1:.39;
    g.surface(17,12,(u,v)=>{
      const a=u*TAU;
      const f=(1-.56*v**.51+.06*cos(v*13)+.13*sin(a*5+i))*(v===1?0:1);
      return [x+r*f*cos(a),y+f*17*sin(a),h*v*cliff+sin(a*4+i)*3-29*(1-v)];
    },(u,v)=>tint(colors,(v*3+i*.9)%1));
  }
}

// The reddish shell has a bright ground contact and lightning following
// meridians of the dome. Distant mesas remain visible through the field.
function boundary(g) {
  sky(g,['#394253','#777274','#bc8771','#f7ad78']);
  ground(g,62,'#bd825c');
  ground(g,90,'#d49970');
  g.dome(720,101,2,196,25,118,'#f11b35');
  mesas(g,44,['#816167','#99695e','#b67661'],23);
  mesas(g,64,['#874337','#9c4f39','#b36242','#da8051'],43);
  for(const s of signs) {
    const x=720+297*s;
    for(let j=0;j<4;j++){
      const r=48+sin(j*4)*24, h=65+sin(j*5+s)*29;
      const base=x+s*j*35;
      g.surface(19,12,(u,v)=>{
        const a=u*TAU,b=1-.55*sqrt(v)+.07*sin(19*v)+.16*cos(7*a+j);
        const w=r*b*(v===1?0:1);
        return [base+w*cos(a)+9*v,100+17*b*sin(a)+j*4,v*h];
      },(u,v)=>tint(['#9e4c36','#813f31','#c57147','#ab5634'],(v*2+.12*cos(TAU*u))%1));
    }
  }
  for(let i=0;i<240;i++) {
    const x=g.rand()*1440,y=94+g.rand()*830,r=2+g.rand()**3*13;
    mound(g,x,y,.8,r,r*.52,r*.45,i%2?'#8b5042':'#c77750',i);
  }
  edges(g,10,(x,y,s,i)=>mound(g,x+s*(36+g.rand()*68),y+(g.rand()-.5)*28,0,46+g.rand()*52,36+g.rand()*22,18+g.rand()*34,
    i%3?'#91493c':'#bd6246',i));
  return ctx=>{
    for(let i=0;i<77;i++)haze(ctx,g.rand()*1440,g.rand()*43-7,39+g.rand()*103,7+g.rand()*27,
      i%3?'#564f58':'#a6a1a0',.39,'source-over');
    const X=720,Y=100,R=196,H=90;
    const glow=ctx.createRadialGradient(X,Y-4,0,X,Y,R);
    glow.addColorStop(0,'#e721483f');glow.addColorStop(.76,'#ff203c76');glow.addColorStop(1,'#ff563caa');
    ctx.save();
    ctx.beginPath();ctx.ellipse(X,Y,R,H,0,PI,TAU);
    ctx.ellipse(X,Y,R,15,0,0,PI);ctx.fillStyle=glow;ctx.fill();
    ctx.restore();
    haze(ctx,X,Y-44,268,104,'#ff1023',.49);
    const rim=new Path2D();rim.ellipse(X,Y,R,H,0,PI,TAU);
    lightLine(ctx,rim,'#ff6050',2.2);
    const ring=new Path2D();ring.ellipse(X,Y,R,15,0,0,TAU);
    lightLine(ctx,ring,'#ff603e',6.5);
    const bolt=(x,y,dx,dy,n,scale,w,op=1)=>{
      const path=new Path2D();path.moveTo(x,y);
      for(let k=1;k<=n;k++){
        const u=k/n,offset=(g.rand()-.5)*scale*sin(PI*u);
        path.lineTo(x+dx*u+offset,y+dy*u+scale*(g.rand()-.5)*.46*sin(PI*u));
      }
      lightLine(ctx,path,'#ff7841',w,op);
    };
    for(let i=0;i<10;i++) {
      const a=(i+.06)*PI/9.22;
      const q=cos(a);
      let prev=[X+q*51,12];
      for(let j=1;j<7;j++){
        const t=j*PI/12;
        const x=X+q*R*(.24+.76*sin(t))+(g.rand()-.5)*31;
        const y=Y-(H-8)*cos(t)+sin(a)*13*sin(t);
        bolt(...prev,x-prev[0],y-prev[1],5,9,2.25+g.rand()*.8);
        if(j===2||j===4)bolt(x,y,(25+g.rand()*35)*(i%2?1:-1),14,6,10,1.65);
        prev=[x,y];
      }
    }
    haze(ctx,X,Y+7,238,28,'#ff6320',.88);
    haze(ctx,X,Y+6,192,12,'#ffb672',.72);
    haze(ctx,X,Y-63,177,64,'#fe1830',.29);
    // Warm energy wash and sparse short ground arcs along the canyon rims.
    for(const s of signs)for(let j=0;j<5;j++){
      const x=720+s*(448+26*sin(j*2.1)),y=175+150*j;
      haze(ctx,x,y+12,115,120,'#ff4a2e',.32);
      bolt(x-s*18,y-22,s*(32+g.rand()*22),42+g.rand()*24,6,28,1.5,.55);
    }
    dust(ctx,g,150,67,154,'#ffe781');
  };
}

// Foliage is built from uneven crowns above branching trunks. Each leaf
// cluster catches the sun at a different height.
function canopy(g,x,y,z,r,shade,seed) {
  const colors = shade ? ['#115a4d','#14745a','#338449','#64a43b'] :
    ['#248034','#51a139','#80c639','#b5d946'];
  const clusters = r > 22 ? 7 : 5;
  for(let i=0;i<clusters;i++){
    const a=i*2.4+seed,d=r*sqrt(i/clusters)*.84;
    const size=r*(.34+.22*g.rand());
    const px=x+cos(a)*d,py=y+.63*sin(a)*d,h=z+.7*r-.54*d;
    const leaves = r > 22 ? 5 : 3;
    for(let j=0;j<leaves;j++){
      const b=j*2.41+seed;
      const l=.75*size,xx=px+l*cos(b),yy=py+l*sin(b)*.57,zz=h+size*(.4+.36*sin(j));
      const c=colors[j%4];
      g.face([[xx-l*.55,yy,zz],[xx,yy-l*.46,zz+4],[xx+l*.55,yy,zz+4],[xx,yy+l*.51,zz-4]],c);
    }
    g.orb(px,py,h,
      size*.99,size*.67,size*.8,colors[min(3,Math.floor((1-i/clusters)*3+g.rand()*1.35))]);
  }
}
function tree(g,x,y,s,shadow,seed) {
  const d=sin(seed)*s*27;
  const trunk=shadow?'#314229':'#58442c';
  const at=(u,v,h)=>[x+s*u,y+s*v,s*h];
  g.pipe([[x,y,-6],at(4,4,28),[x+d*.5,y,75*s],[x+d,y,140*s]],
    t=>s*(10+13*(1-t)**5-6*t),trunk,10,8);
  for(let j=0;j<5;j++) {
    const a=j*TAU/5;
    const ax=cos(a),ay=sin(a);
    g.pipe([at(2,0,29),at(9*ax,6*ay,6),at(30*ax,18*ay,0)],
      t=>s*(7-6*t),trunk,5,5);
    const pos=[x+d+39*ax*s,y+27*ay*s,s*(129+15*sin(j*4))];
    g.pipe([[x+d*.4,y,s*(57+j*5)],[x+d+ax*23*s,y+ay*17*s,100*s],pos],
      t=>s*(7-5*t),trunk,5,5);
    canopy(g,...pos,38*s,shadow,j);
  }
}
function tuft(g,x,y,z,s,palette) {
  for(let j=0;j<9;j++) {
    const a=j*2.4,h=(4+g.rand()*14)*s,d=s*(5+g.rand()*13);
    const p=(u,w)=>[x+u*u*d*cos(a)+w*sin(a),y+.65*(u*u*d*sin(a)-w*cos(a)),z+h*u+sin(u*PI)*s*4];
    g.face([p(0,0),p(.47,-s*2.4),p(1,0),p(.47,s*2.4)],palette[j%palette.length]);
  }
}
function bloom(g,x,y,z,r,color) {
  for(let j=0;j<5;j++){
    const a=j*TAU/5;
    g.orb(x+cos(a)*r*.62,y+sin(a)*r*.46,z,r*.52,r*.45,r*.23,color);
  }
  g.orb(x,y,z+1,r*.36,r*.25,r*.26,'#ffb521');
}
const grass=['#287c41','#86be2b','#c9db4e'];

function forest(g) {
  sky(g,['#85dcf9','#bafcff','#1d8785']);
  ground(g,54,'#5fa239');
  // Another row of undergrowth beyond the clearing.
  g.surface(50,4,(u,v)=>[u*1520-30,37,76-132*v+13*sin(49*u)],
    (u,v)=>v<.36?'#4f9e62':v<.65?'#1b736a':'#226045',false);
  for(let i=0;i<26;i++){
    const x=i*58,y=38+15*sin(i*4);
    const h=40+g.rand()*50;
    g.beam([x,y,-30],[x+sin(i)*12,y,h],3+g.rand()*5,'#166052');
    canopy(g,x,y,h-14,38+g.rand()*36,true,x);
  }
  for(let i=0;i<20;i++){
    const x=i*75;
    if(abs(x-720)>83)canopy(g,x,69,3,21+g.rand()*16,true,i);
  }
  for(const s of signs) {
    for(const [d,y,h] of [[489,124,1.3],[352,105,.92],[197,83,.76],[278,137,1.38]]){
      tree(g,720+d*s,y,h,d>230,d*s*.005);
    }
  }
  for(let i=0;i<140;i++){
    const x=196+1049*g.rand(),y=79+76*g.rand();
    tuft(g,x,y,0,.23+g.rand()*.57,grass);
    if(i%3===0)bloom(g,x,y+6,7,1.5+3*g.rand(),['#ffeda3','#ffffff','#ff9cc6'][i%5%3]);
  }
  edges(g,10,(x,y,side,i)=>{
    if(i%3===1)tree(g,x+side*68,y+101,.88+g.rand()*.5,true,i*.35);
    else canopy(g,x+side*(44+g.rand()*24),y,1,58+g.rand()*22,i%2===0,i);
    for(let j=0;j<5;j++) {
      const px=x+g.rand()*75-38,py=y+g.rand()*62;
      tuft(g,px,py,0,1.24,grass);
      if(j%2)bloom(g,px,py+10,15,5+g.rand()*4,j%3?'#fff6b0':'#ff9bba');
    }
  });
  for(let i=0;i<16;i++)canopy(g,i*95,951+g.rand()*40,42,72,true,i);
  return ctx=>{
    haze(ctx,720,11,336,92,'#08bcd4',.66);
    haze(ctx,710,98,267,48,'#c1ff33',.71);
    shaft(ctx,698,-9,-152,178,88,'#fff782',.39);
    shaft(ctx,743,0,-102,139,14,'#ffffb9',.33);
    for(const s of signs) {
      haze(ctx,720+s*429,173,101,251,'#053f43',.32,'source-over');
      for(let j=0;j<3;j++) {
        const y=210+j*235;
        haze(ctx,720+s*(445+18*sin(j)),y,84,64,'#eaff70',.16);
        const p=new Path2D();
        p.moveTo(720+s*492,y-48);
        p.bezierCurveTo(720+s*418,y-8,720+s*484,y+44,720+s*428,y+92);
        lightLine(ctx,p,'#eafa5e',1.8,.48);
      }
    }
    haze(ctx,393,22,201,101,'#002922',.36,'source-over');
    haze(ctx,1088,33,173,101,'#002c19',.39,'source-over');
    for(const [shape,r] of [
      ['M100 93 C293 18 482 83 615 112 S939 164 1130 69 Q1230 22 1360 39',4],
      ['M123 58 Q244 42 318 90 T613 70 C766 12 900 116 1084 58 S1230 32 1350 82',2],
      ['M518 170 C567 106 826 115 785 78 S639 76 658 52 Q686 23 855 38',2.4]
    ]) lightLine(ctx,new Path2D(shape),'#eaff4b',r,.95);
    for(let i=0;i<68;i++){
      const x=g.rand()*1130+155,y=51+g.rand()*99;
      haze(ctx,x,y,6,6,'#ffff35',.87);
    }
    dust(ctx,g,157,37,149,'#fffcb4');
  };
}

// A wind-worn wayside shop with a corrugated awning and a single pump.
function station(g) {
  sky(g,['#0873d9','#168de1','#60c5f7','#c6e8f5','#fff9dd']);
  ground(g,49,'#bc8a69');
  g.box(720,508,.2,1540,879,.1,'#eeb773');
  mesas(g,47,['#996d61','#a57f6c','#c9977c'],16);
  const faded='#d7a55e',iron='#564839',glass='#203e4c',rust='#c45022',cream='#f6d391';
  const billboard=(x,y,z,w,h)=>{
    g.box(x,y,z,w+4,6,h+4,iron);
    g.box(x,y+4,z+2,w,3,h,cream);
    // Painted sun-and-road emblem, worn off towards the edges.
    const at=(u,v)=>[x+w*u,y+6,z+2+h*v];
    g.face([at(-.44,.25),at(-.24,.8),at(-.1,.38),at(.01,.76),at(.18,.6),
      at(.06,.2),at(-.09,.4),at(-.25,.18),at(-.31,.39)],'#d16c2c');
    g.face([at(-.37,.24),at(-.08,.91),at(-.13,.15),at(.19,.67),at(-.01,.24)],'#dd7532');
    g.pipe([at(.23,.32),at(.22,.73),at(.39,.69),at(.39,.31),at(.23,.32)],h*.086,'#69952f',12,6);
  };
  // The glazing recesses into the wall behind the front columns.
  g.tower(485,102,1,3.5,2.8,93,'#827861');
  billboard(485,102,85,78,22);
  g.group(730,88,9,-.092,()=>{
    g.box(730,78,.5,254,40,65,faded);
    g.box(730,78,65,268,44,16,rust);
    g.box(730,78,80,270,45,3,'#cc5d26');
    for(let i=0;i<120;i++) {
      const x=596+randAt(i+7)*266,y=59+randAt(i+42)*39;
      g.box(x,y,83.1,1+5*randAt(i),.6+2*randAt(i+3),.15,i%2?'#803c29':'#ee9746');
    }
    for(const dx of [-120,-10,86]){
      g.box(730+dx,101,6,4,4,57,'#a46a42');
      g.box(730+dx,103,6,1,2,57,'#edc075');
    }
    g.box(730,109,0,277,28,4,'#d1ac81');
    for(const [x,w,h] of [[647,62,32],[692,18,47],[721,29,47],[770,48,30],[830,34,31]]) {
      const z=h>35?4:17;
      g.box(x,99,z,w+5,4,h+6,iron);
      g.box(x,102,z+3,w,2,h,glass);
      g.face([[x-w*.48,104,z+4],[x+w*.47,104,z+9],[x+w*.47,104,z+h*.67],[x-w*.48,104,z+h*.28]],'#425762');
      if(w>32)g.box(x,105,z+2,2,2,h,cream);
      if(x===721) {
        g.box(x,105,z+9,14,2,14,'#d39958');
        g.box(x+9,106,z+12,2,3,13,'#dca466');
      }
    }
    for(const x of [604,783]){
      g.box(x,120,4,8,7,69,iron);
      g.box(x,121,4,6,6,69,cream);
    }
    for(let i=0;i<47;i++)g.box(587+i*4.6,108,68,4.7,31,i%2?3:5,i%2?'#665847':'#403731');
    g.box(694,125,66,224,4,4,'#45352c');
    billboard(695,111,72,118,22);
    for(let n=0;n<3;n++){
      const x=629+22*n;
      g.box(x,114,4,18,11,17,'#675842');
      g.box(x,114,20,19,13,3,'#3c3932');
      g.box(x,122,15,12,1,4,'#402e25');
    }
    for(let j=0;j<2;j++)g.box(816+j*10,115,4+12*j,26,14,12,'#ab6737');
    for(let j=0;j<73;j++){
      const x=602+g.rand()*251;
      g.box(x,102,66+g.rand()*11,1+g.rand()*4,1,g.rand()*5,'#803d22');
    }
    for(let i=0;i<37;i++) {
      const px=603+g.rand()*247,h=3+g.rand()*12;
      g.box(px,102,3,1+g.rand()*7,1,h,'#98693b');
    }
    for(const [x,z] of [[618,66],[746,67],[827,74],[789,12]]) {
      g.pipe([[x,105,z],[x+4,105,z-5],[x+2,105,z-9],[x+6,105,z-14]],.84,'#724531',7,5);
    }
  });
  // Rusted fuel pump, hose and concrete pad.
  const x=907;
  g.box(x,126,.4,56,18,3,'#e6cc99');
  g.box(x,126,4,31,16,55,'#a33720');
  g.box(x,126,57,32,17,5,'#dd5722');
  g.box(x,135,32,22,2,16,'#ffb268');
  g.box(x,137,34,18,2,12,'#693422');
  g.box(x,139,39,10,2,4,'#ffdc9d');
  g.pipe([[x+15,128,48],[x+25,129,45],[x+28,130,10],[x+19,130,13],[x+15,130,28]],2,'#432d24');
  for(let i=0;i<350;i++) {
    const x=g.rand()*1440,y=86+g.rand()*813;
    g.orb(x,y,1,g.rand()*6+1,1+g.rand()*2,1,i%2?'#c48c4c':'#ffdb90');
    if((i%7===1||y<160)&&abs(x-702)>170)
      tuft(g,x,y,0,.4+g.rand()*.93,['#7e7035','#b19b34','#697736']);
  }
  edges(g,13,(x,y,side,i)=>{
    const ox=side*(46+g.rand()*68), oy=(g.rand()-.5)*26;
    mound(g,x+ox,y+oy,0,34+g.rand()*34,20+g.rand()*16,7+g.rand()*26,i%2?'#bb7753':'#d09857',i);
    tuft(g,x+side*(g.rand()*22),y+oy*.5,0,1.25+g.rand()*.6, ['#8b8831','#ccb83d','#5f732a']);
    if(i%4===0) {
      const h=46+g.rand()*20, px=x+side*(16+g.rand()*18);
      g.box(px,y,0,6,6,h,'#815536');
      g.box(px,y,h-13,4,6,6,'#e3ab69');
    }
  });
  return ctx=>{
    for(const [x,y,s] of [[253,32,.53],[548,19,.38],[940,7,.36],[1040,32,.78],[1165,10,.58]]){
      for(let j=0;j<24;j++) {
        const d=g.rand()-.5;
        haze(ctx,x+143*d*s,y-12*s*cos(d*PI)+g.rand()*9,33*s,16*s,'#fffafa',.77);
      }
    }
    haze(ctx,1030,75,394,44,'#ffe3b2',.31);
    haze(ctx,706,120,269,48,'#92532a',.22,'multiply');
    haze(ctx,411,69,270,31,'#ffd291',.31);
    dust(ctx,g,63,84,146,'#ffdc93');
  };
}

// Area Zero. Wind-cut grass shelves over a deep wet canyon, with a rock
// bridge in the foreground. The falls start at different elevations.
function crater(g) {
  const slopes=['#273049','#47506a','#505070','#353755','#686889'];
  const green=['#86c348','#93d345','#6fb93b','#a8d941'];
  sky(g,['#80abdb','#aac8de','#afefe4']);
  ground(g,58,'#42a893');
  function shelf(x,y,h,r,d,seed,muted=false) {
    const profile=(a,t)=>r*(.87+.078*sin(3*a+seed)+.03*cos(9*a)+.042*sin(13*a+.3*t)+.086*sin(t*6+seed));
    const edge=(a,t,b,z)=>{
      const w=profile(a,t)*b;
      return [x+w*cos(a)+11*t,y+d*w/r*sin(a),z+4*cos(4*a+seed)*b];
    };
    g.surface(22,7,(u,t)=>edge(u*TAU,t,1,-14+(h+14)*t),
      (u,t)=>slopes[Math.floor(5*randAt(Math.floor(29*u)+seed))]);
    g.surface(22,3,(u,v)=>edge(u*TAU,1,v,h+3),
      (u,v)=>v===1?'#509352':muted?'#5fa471':green[seed%4]);
  }
  for(let i=0;i<21;i++){
    const x=i*78,y=44+g.rand()*7;
    shelf(x,y,45+g.rand()*96,66+40*g.rand(),17,i,true);
  }
  for(let i=0;i<12;i++){
    shelf(57+i*119,68,23+g.rand()*50,39+g.rand()*35,12,i);
  }
  for(const [x,y,h,r] of [[342,102,64,115],[467,87,45,77],[872,69,61,69],[995,89,79,89],[1114,96,103,91]]){
    shelf(x,y,h,r,21,Math.floor(r));
    for(let i=0;i<6;i++)canopy(g,x-r*.5+g.rand()*r,y,h,6+g.rand()*13,false,i);
  }
  const falls=[[526,98,123,15],[633,93,122,9],[1040,106,150,23],[448,92,82,8],[758,81,67,12]];
  for(const [x,y,h,w] of falls){
    g.surface(10,15,(u,t)=>[x+(u-.5)*w*(1+t*t*.62)+sin(12*t+4*u)*1.3,y+t*16+sin(t*23+u*7),h*(1-t)],
      (u,t)=>u<.22?'#94c3ed':u>.86?'#aedbe4':t>.78?'#c6fffe':'#f4fcff',false);
    for(let i=0;i<24;i++){
      const r=g.rand()*7+1;
      g.orb(x+(g.rand()-.5)*w*2.5,y+17+g.rand()*15,2+g.rand()*6,r, r*.65,r*.74,i%3?'#d9faff':'#a1eee7');
    }
  }
  // The natural arch projects in front of the falls and the sheer walls.
  const arch=[[821,135,0],[809,131,33],[849,128,65],[872,125,90],[848,121,116],[790,111,126]];
  g.pipe(arch,t=>13+6*cos(8*t)**2,'#383946',24,10);
  for(let j=0;j<6;j++){
    const [x,y,z]=arch[j];
    mound(g,x,y,z,16,11,14,slopes[j%4],j);
  }
  g.pipe([[849,125,66],[859,123,92],[899,120,103],[937,112,97],[990,114,38]],10,'#433e56');
  for(let i=0;i<9;i++) {
    const t=i/8;
    const x=755+t*244,y=126+8*t,z=112+20*sin(PI*(t+.18))-37*t;
    mound(g,x,y,z-5,37,15,11,i%2?'#42444c':'#5e5461',i);
    mound(g,x,y,z+5,35,14,7,green[i%4],i);
    if(i===2||i===6)canopy(g,x+4,y,z+7,9,false,i);
  }
  edges(g,11,(x,y,s,i)=>{
    shelf(x+s*(44+g.rand()*34),y+23+(g.rand()-.5)*22,30+43*g.rand(),78+g.rand()*28,50+g.rand()*18,i);
    canopy(g,x+s*(10+g.rand()*18),y-20,36,26+g.rand()*8,false,i);
    if(i%3===1)tuft(g,x,y,22,1.22,grass);
  });
  for(let i=0;i<15;i++)shelf(111*i,930,40,88,52,i);
  // Wider landings join the arch to the wall and put the buildings on land.
  shelf(347,142,22,106,38,3);
  shelf(899,150,24,97,43,5);
  shelf(983,135,31,79,34,9);
  for(const [x,y,z,r] of [[305,126,22,24],[407,147,23,20],[861,150,25,24],
    [923,136,27,18],[975,146,32,22],[1005,155,33,25],[798,120,124,11],[886,136,111,9]]) {
    canopy(g,x,y,z,r,false,x);
    for(let j=0;j<4;j++)tuft(g,x+sin(j)*r,y+cos(j)*r*.72,z,.65,grass);
  }
  for(const s of signs)for(let i=0;i<8;i++) {
    const x=720+s*(442+sin(i*3.7)*30),y=185+88*i;
    canopy(g,x+s*14,y,29,20+g.rand()*13,i%3!==0,i);
    if(i%4===1){
      g.surface(9,6,(u,t)=>[x+s*7*cos(t*2)+(u-.5)*21,y+64*t+sin(u*PI),44*(1-t)],
        (u,t)=>u<.22?'#a6d5ef':t>.8?'#c3fffc':'#ecf9fa',false);
      for(let j=0;j<8;j++)g.orb(x+s*9+g.rand()*24,y+64+g.rand()*14,6,6,4,6,'#cffdfd');
    }
  }
  // Research modules on the upper-left grass shelf, clear of the battle mat.
  for(const [x,y] of [[325,134],[361,126],[393,142]]) {
    g.tower(x,y,23,24,23,26,'#e0edeb',6);
    g.tower(x,y,48,26,25,5,'#6a819a',6);
    g.tower(x,y,53,18,17,2,'#eec648',6);
    g.box(x,y+21,32,18,3,9,'#385468');
  }
  return ctx=>{
    haze(ctx,708,33,399,82,'#9eafff',.38);
    haze(ctx,666,110,183,39,'#c6ffff',.81);
    for(const [x,y,h,w] of falls){
      shaft(ctx,x,y-.8*h,1,.8*h+29,w,'#b2eeff',.66);
      haze(ctx,x,y+11,45,18,'#c5ffff',.92);
      reflection(ctx,g,x,y+18,w*6,41,40,'#caffff');
    }
    for(const x of [370,648,700,1024,1108])shaft(ctx,x,-4,-69,159,29+g.rand()*42,'#f4fdff',.44);
    for(const s of signs)for(let i=0;i<4;i++){
      const x=720+s*(429+g.rand()*41),y=220+188*i;
      haze(ctx,x,y,168,74,'#85dfff',.36);
      shaft(ctx,x+42,y-46,-78,186,41,'#c1edff',.38);
    }
    dust(ctx,g,130,5,187,'#eeffff');
  };
}

export const landscapePainters = [
  [1,(_,g)=>cave(g)],
  [4,(_,g)=>plaza(g)],
  [6,(_,g)=>boundary(g)],
  [9,(_,g)=>forest(g)],
  [11,(_,g)=>station(g)],
  [13,(_,g)=>crater(g)]
];
