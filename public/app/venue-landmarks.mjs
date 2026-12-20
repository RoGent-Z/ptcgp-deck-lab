// The back of the table leaves a shallow opening on phones. Put the skyline
// there, with smaller cues on the two approaches and at the near corners.
const { sin, cos, PI, pow } = Math;
const TAU = PI * 2;
const sides = [-1,1];
const ivory = '#fff4d5', brass = '#efaf4e', graphite = '#232940';

// Curved, enamelled insignia in a plane tilted towards the player. Build the
// embossed centre, recessed seam and two shells as separate surfaces.
function crest(g,x,y,z,r,bowl,trim = graphite,base = ivory) {
  const at = (u,v,h) => [x+r*u,y+r*(h*.48-v*.36),z+r*(h*.6+v*.8)];
  const spin = (u,v,a,b,h) => {
    const d=a+(b-a)*v;
    return at(d*cos(TAU*u),d*sin(TAU*u),h);
  };
  g.surface(40,4,(u,v)=>spin(u,v,0,1.04,-.06),trim);
  for(const sign of sides) {
    g.surface(24,9,(u,v)=>{
      const a=PI*u, d=.96*v;
      return at(d*cos(a),sign*(.066+.91*d*sin(a)),.34*(1-d*d));
    },sign>0?bowl:base,false);
  }
  for(const [d,h,color] of [[.39,.36,trim],[.28,.4,ivory],[.19,.43,base]]) {
    g.surface(32,5,(u,v)=>spin(u,v,0,d,h-.035*v*v),color);
  }
  g.surface(12,3,(u,v)=>at(-.7+u*.47,.47+.28*sin(u*1.38)+.068*v,.19),'#fffdeb',false);
}

function hoop(g,x,y,z,r,thick,color,tilt=0) {
  g.surface(48,8,(u,v)=>{
    const d=r+cos(TAU*v)*thick;
    return [x+d*cos(TAU*u),y+.6*(thick*sin(TAU*v)-d*sin(TAU*u)*sin(tilt)),z+d*sin(TAU*u)*cos(tilt)];
  },color);
}

// The leaf blade curls down over its central vein and narrows at the tip.
function leaf(g,x,y,z,a,length,width,lift,bend,color) {
  g.surface(7,3,(u,v)=>{
    const w=(2*v-1)*width*pow(Math.max(0,sin(PI*u)),.7);
    const d=length*u;
    return [x+d*cos(a)-w*sin(a),y+.62*(d*sin(a)+w*cos(a)),
      z+lift*u+bend*sin(PI*u)-.55*Math.abs(w)];
  },color,false);
}
function spray(g,x,y,z,s,colors) {
  for(let i=0;i<10;i++) {
    const a=i*2.4;
    leaf(g,x,y,z,a,(23+g.rand()*32)*s,(7+g.rand()*6)*s,(5+g.rand()*38)*s,18*s,colors[i%colors.length]);
  }
}
function flower(g,x,y,z,r,color) {
  for(let i=0;i<5;i++) {
    const a=i*TAU/5;
    leaf(g,x,y,z,a,r,r*.46,.25*r,.31*r,color);
  }
  g.orb(x,y,z+r*.32,r*.27,r*.22,r*.27,'#ffbe37');
}
function crown(g,x,y,z,r,pink=false) {
  const palette=pink?['#bf4780','#e36094','#ff93a3','#ffcbbe']:['#126663','#278463','#66ac4c','#afd94c'];
  for(let i=0;i<16;i++){
    const a=i*2.4, d=r*Math.sqrt(i/16)*.96, m=r*(.29+.23*g.rand());
    const px=x+cos(a)*d,py=y+sin(a)*d*.6,h=z+r*.55-d*.41+g.rand()*m*.2;
    g.orb(px,py,h,m,m*.65,m*.84, palette[Math.floor((1-i/16)*2+g.rand()*1.8)]);
    if(i%2)flower(g,px,py+m*.45,h+m*.56,r*.16,pink?'#fff1e6':'#fff5bd');
  }
}
function banks(g,pink=false) {
  for(const side of sides) {
    for(let i=0;i<13;i++) {
      const x=720+side*(458+46*g.rand()),y=i*67+185;
      if(i%3===0)crown(g,x,y,24,36+g.rand()*29,pink);
      spray(g,x-side*30,y,3,.74,pink?['#458764','#89cf64','#2d8175']:['#247451','#66ab42','#acd343']);
      for(let j=0;j<3;j++)flower(g,x-side*(28+30*g.rand()),y+g.rand()*41,12,7+g.rand()*6,j%2?'#ff7467':ivory);
    }
  }
}
function pennants(g,a,b,drop,colors) {
  const at=t=>a.map((v,i)=>v+t*(b[i]-v)-(i===2?drop*4*t*(1-t):0));
  g.pipe([a,at(.25),at(.5),at(.75),b],1.3,graphite);
  for(let i=0;i<10;i++) {
    const [x,y,z]=at((i+.5)/10);
    g.face([at((i+.08)/10),at((i+.92)/10),[x+5,y+5,z-19]],colors[i%colors.length]);
    g.orb(x,y,z,2.5,1.8,2.5,ivory);
  }
}
function feathers(g,x,y,z,s,color,edge) {
  for(const sign of sides)for(let i=0;i<4;i++){
    const w=(1-i*.15)*s;
    g.surface(16,6,(u,v)=>{
      const bulge=sin(PI*u);
      return [x+sign*(24*s+u*w*109), y+1.3*s*bulge*(3+4*sin(PI*v)),
        z+s*((.5-i)*12+57*u*u-15*u+23*bulge*v)];
    },(u,v)=>v<.18||u>.95?edge:color,false);
  }
}
function plinth(g,x,y,z,r,stone,edge) {
  const profile=[[1,0],[1,.11],[.93,.16],[.72,.18],[.71,.29],[.81,.35],[.81,.41],[.75,.47],[0,.47]];
  g.lathe(x,y,z,profile.map(([a,b])=>[a*r,b*r]),(u,v)=>v>.33&&v<.64?edge:stone,36);
}
function spark(g,x,y,z,r,color) {
  for(const sign of sides) {
    g.face([[x-r*.65,y,z],[x,y,z+sign*r],[x+r*.65,y,z],[x,y,z+sign*r*.18]],color);
  }
  g.glow(x,y,z,2.5*r,color,.44);
}

function geode(g) {
  for(let i=0;i<24;i++){
    const x=725+(g.rand()-.5)*470,h=23+g.rand()*58;
    const tint=['#4579cd','#9266d7','#1fa8c9'][i%3];
    g.tower(x,85,5,17,9,h,tint,5,i);
    g.tower(x,85,h+5,9,0,14,'#92edff',5,i);
  }
  const colors=['#fd5f9c','#ffaa66','#fbea77','#73ffc5','#30eaf3','#6496fa','#cb8fff'];
  for(let i=0;i<7;i++) {
    const x=720+(i-3)*43,h=148-19*Math.abs(i-3),z=12;
    const gem=(u,v)=>{
      const a=u*TAU, f=v===0?.52:v===1?0:1;
      return [x+(i-3)*12*v+cos(a)*f*24,119+sin(a)*f*12,z+v*h];
    };
    for(let k=0;k<6;k++){
      const u=k/6,w=(k+1)/6;
      g.face([gem(u,0),gem(w,0),gem(w,.74),gem(u,.74)],k%2?colors[i]:'#8176cd');
      g.face([gem(u,.74),gem(w,.74),gem(u,1)],k%2?'#efffff':colors[i]);
      if(k===1)g.pipe([gem(u,0),gem(u,.74),gem(u,1)],1,'#f4ffff',4,4);
    }
    g.glow(x,124,z+h*.67,74,colors[i],.66);
    spark(g,x+(i-3)*9,139,h*.88,9,ivory);
  }
  for(const x of [320,1120,242,1196])for(const y of [168,392,639,814])
    g.glow(x,y,72,114,x<720?'#387bff':'#b759ff',.54);
  for(let i=0;i<6;i++)g.ring(720,121,2+i*.05,139+i*10,141+i*10,'#53bcda',90);
}

function gym(g) {
  for (const side of sides) {
    const x=720+side*152;
    g.pipe([[x,124,2],[x,116,87],[x-side*26,109,106],[720,109,119]],12,graphite);
    g.pipe([[x-side*15,132,2],[x-side*15,124,76],[x-side*33,120,94],[720,120,107]],4,'#ffcc40');
    g.box(x,127,4,48,34,21,'#f8ad39');
    pennants(g,[x,111,109],[720+side*342,98,89],23,['#ffe276','#f95131',ivory,'#34a5bf']);
    for(let i=0;i<3;i++){
      const xx=720+side*(63+24*i);
      g.box(xx,132,37,19,12,50,graphite);
      for(let k=0;k<5;k++)g.box(xx,139,43+k*8,14,2,4,k<5-i?'#fff6b7':'#354363');
    }
    for(const y of [162,355,600,808]) {
      const px=720+side*(445+y*.04);
      g.tower(px,y,0,8,5,98,graphite);
      for(let n=-2;n<=2;n++)g.orb(px+n*11,y,98,6,4,7,'#fff9c3');
      g.glow(px,y,98,55,'#fff5b0',.6);
    }
  }
  g.box(720,116,32,248,19,67,'#304659');
  hoop(g,720,139,88,46,4,brass,.62);
  crest(g,720,145,93,42,'#fc4732');
}

function village(g) {
  banks(g);
  for(let i=0;i<14;i++) crown(g,404+i*49,48,23,29+g.rand()*36);
  const x=720;
  // Curved infirmary with canopy, porthole windows and automatic glass doors.
  g.lathe(x,96,2,[[95,0],[98,5],[98,54],[104,60],[104,65],[0,65]],(u,v)=>v<.24?'#cf6443':ivory,40,.49);
  g.lathe(x,96,62,[[107,0],[111,8],[109,15],[99,25],[85,39],[62,51],[25,59],[0,61]],(u,v)=>v<.15?'#8c3238':'#ed4438',48,.55);
  for(const side of sides) {
    g.box(x+side*58,136,17,37,9,31,'#3d534e');
    g.box(x+side*58,142,20,32,6,25,'#74e4eb');
    g.box(x+side*58,146,20,3,4,25,ivory);
    g.box(x+side*13,146,3,24,6,41,'#386284');
    g.box(x+side*13,151,4,21,4,36,'#85def1');
    pennants(g,[x+side*84,108,86],[x+side*250,73,68],13,['#fb5043','#ffdd68','#46b2ca']);
  }
  g.box(x,148,43,90,22,8,'#fdc759');
  crest(g,720,150,87,25,'#e33434');
  for(const x of [523,907]) {
    spray(g,x,113,1,.8,['#41954f','#628f35','#a5c342']);
    for(let k=0;k<4;k++)flower(g,x+k*13-22,128+5*sin(k),15,10,k%2?ivory:'#ff7173');
  }
}

function twilight(g) {
  for(const side of sides) {
    for(let i=0;i<3;i++){
      const x=720+side*(122+i*61),y=102+9*i;
      g.lathe(x,y,0,[[22,0],[21,11],[5,19],[3,67],[10,77]],'#493661');
      g.orb(x,y,84,14,10,19,'#ffe69e');
      g.tower(x,y,99,17,2,13,'#324578',12);
      g.glow(x,y,84,68,'#ffad4c',.83);
    }
    g.pipe([[720,98,119],[720+side*168,93,69],[720+side*345,113,107]],2,'#391b44');
    for(let i=1;i<13;i++){
      const t=i/13,x=720+side*t*344,z=109-44*sin(t*PI);
      g.orb(x,108,z,4,3,6,i%2?'#fff2ac':'#ff8a9d');
      g.glow(x,108,z,22,'#ffba51',.65);
    }
  }
  plinth(g,720,102,0,77,'#786ebc',brass);
  for(let i=0;i<10;i++) {
    const a=i*TAU/10;
    g.pipe([[720,103,60],[720+42*cos(a),103+24*sin(a),90],[720+63*cos(a),103+38*sin(a),26]],2.6,'#90fbff');
  }
  g.glow(720,110,60,109,'#67bafa',.6);
  crest(g,720,126,105,32,'#ff86ab',brass);
  for(let i=0;i<11;i++)g.glow(720+340*cos(i*.62),363+332*sin(i*.62),41,94,'#ffbe70',.38);
}
function league(g) {
  // Fluted cup, gilded handles, side flame cauldrons and laurel.
  const gold='#f2b13a';
  g.lathe(720,181,64,[[44,0],[44,7],[20,13],[11,24],[11,47],[37,57],[48,75],[51,109],[56,114],[56,119],[52,119],[44,88],[0,65]],
    (u,v)=>v<.08||v>.8?'#994a25':(Math.round(u*56)%2?gold:'#ffde75'),56);
  for(const side of sides){
    const p=(a,b)=>[720+side*a,180,b+64];
    g.pipe([p(48,103),p(73,113),p(82,94),p(65,69),p(32,55)],5,gold);
    for(let i=0;i<9;i++){
      const dx=63+i*10,z=87+i*5;
      leaf(g,720+side*dx,183,z,side>0?0:PI,22,10,i%2?28:7,4,gold);
    }
    for(const [x,y] of [[720+side*216,179],[720+side*428,423],[720+side*445,690]]) {
      plinth(g,x,y,54,40,'#733431',gold);
      for(let i=0;i<11;i++) {
        const dx=16*sin(i*5);
        g.pipe([[x+dx,y,75],[x+dx*1.1,y-4,95],[x+dx*.4+7,y,111],[x+dx-7,y+4,130+sin(i)*24]],
          v=>9*(1-v),i%3?'#ff7031':'#ffe377',8,6);
      }
      g.glow(x,y,104,80,'#ff903d',.89);
    }
  }
  crest(g,720,226,162,24,gold,'#935026');
  g.glow(706,211,172,74,'#ffdf87',.45);
}
function seal(g) {
  for(let i=0;i<3;i++){
    const w=132+i*68;
    g.pipe([[720-w,137,36],[720-w*.63,96,86],[720,63,53],[720+w*.63,96,86],[720+w,137,36]],2-i*.5,i%2?'#b4beff':'#ffd984',36);
  }
  const lavender='#d1aaff';
  for(let i=0;i<16;i++) {
    const a=i*TAU/16;
    const r=i%2?54:72;
    const x=720+r*cos(a),y=144-r*.36*sin(a),z=99+r*.8*sin(a);
    g.orb(x,y,z,4,3,4,i%2?ivory:brass);
    if(i%2)g.glow(x,y,z,28,lavender,.72);
  }
  for(const r of [42,60,68])hoop(g,720,144,99,r,r===60?3:1.3,r===60?brass:lavender,.64);
  for(const x of [335,1105])g.glow(x,176,99,135,'#a65bff',.87);
  g.glow(720,144,98,138,'#7340fe',.93);
  g.orb(720,144,99,33,20,33,'#8138c7',1);
  for(const side of sides){
    g.pipe([[720+side*30,163,113],[720+side*15,166,133],[720,166,131],[720-side*18,168,107],[720-side*10,169,85],[720,170,98]],3.8,'#ffdc84');
  }
  spark(g,720,177,119,11,ivory);
}
function bay(g) {
  // A sea rescue catamaran. Sail cloth bellies toward the camera.
  const x=740;
  for(let i=0;i<8;i++) {
    g.pipe([[x-285,82+i*7,1],[x-125,98+i*4,2],[x+24,109,1]],1.3,'#c6feff');
  }
  for(const y of [92,115]){
    g.surface(28,6,(u,v)=>[x-89+u*178,y+(v-.5)*23*sin(PI*u),4+18*(v-.5)**2+30*pow(u,7)],ivory,false);
    g.pipe([[x-90,y+4,9],[x-58,y+13,7],[x+53,y+9,12],[x+90,y,32]],6,'#da3940');
  }
  g.box(x,107,14,120,27,8,'#f1a25a');
  g.pipe([[x,108,19],[x,108,127]],2.3,graphite);
  for(const side of sides) {
    g.surface(20,15,(u,v)=>[x+side*(5+u*(1-v)*(side<0?76:62)),107+18*sin(u*PI)*(1-v),27+v*(side<0?88:72)+5*u],
      (u,v)=>side>0?'#ffe065':v<.19?'#e6493b':ivory,false);
  }
  crest(g,x-23,131,75,14,'#f53a36');
  for(let i=0;i<3;i++) {
    const xx=484+i*51,yy=86+i%2*17;
    g.ring(xx,yy,1.8,18,20,ivory);
    g.orb(xx,yy,4,10,6,9,i%2?'#fbe882':'#f4544f');
    g.orb(xx,yy,9,9,6,3,ivory);
  }
  for(const side of sides)for(const y of [156,324,554,801,935]) {
    const x=720+side*(443+22*sin(y));
    for(let j=0;j<13;j++)
      leaf(g,x,y,31,j*TAU/13,53+20*sin(j*2),12,16*sin(j),25,j%2?'#148a6f':'#7fc655');
    for(let i=0;i<6;i++)flower(g,x+sin(i*4)*32,y+39,15,8,i%2?'#ff674f':ivory);
  }
  g.glow(331,143,124,85,'#ffdc6c',.77);
}
function pass(g) {
  // Timber trestle on a mountain route, with a small red gondola.
  banks(g);
  for(let j=0;j<3;j++){
    const x=520+j*198,y=86;
    g.orb(x,y,-20,142,58,101,j%2?'#476e7d':'#638d82');
    for(let i=0;i<10;i++){
      const u=x-95+g.rand()*190,size=19+g.rand()*25;
      g.lathe(u,y+18+g.rand()*39,6,[[size*.46,0],[size*.22,size*.6],[size*.39,size*.54],[size*.15,size*1.2],[size*.26,size],[1,2*size]],i%2?'#166754':'#318467',9);
    }
  }
  for(const side of sides) {
    const x=720+side*277;
    for(const i of sides)g.pipe([[x+i*29,133,3],[x+i*8,133,151]],6,'#783d25');
    g.box(x,133,137,77,16,11,'#713924');
    g.pipe([[x,133,148],[720+side*130,133,116],[720,133,113]],2,graphite);
  }
  for(const [x,h] of [[665,115],[821,125]]) {
    g.box(x,133,h-23,6,7,24,graphite);
    g.box(x,133,h-79,73,31,54,'#c23935');
    g.box(x,133,h-59,75,32,30,graphite);
    g.box(x,133,h-29,83,39,7,ivory);
    for(const dx of [-23,0,23])g.box(x+dx,150,h-56,19,2,23,'#91dbe1');
    crest(g,x,153,h-68,10,'#e33c36');
  }
}
function grove(g) {
  banks(g,true);
  for(const side of sides){
    const p=(x,y,z)=>[720+side*x,y,z];
    const bark='#693754';
    for(let k=0;k<4;k++) {
      g.pipe([p(227+19*k,127,0),p(202+k*9,112,69),p(158,111,137),p(66,116,159),p(-14,102,173)],
        v=>(21-18*v)*(k ? .6 : 1),k%2?bark:'#8d5357',23);
    }
    for(let i=0;i<7;i++){
      const x=720+side*(45+i*37),y=108+g.rand()*44;
      crown(g,x,y,151-4*i,39+g.rand()*29,true);
      const tip=78-20*g.rand()+5*i;
      g.pipe([[x,y,153],[x+side*8,y,118],[x,y,tip]],1.7,'#439a56');
      for(let k=0;k<3;k++)flower(g,x+5*sin(k*3),y,tip+k*13,14,k===1?'#ef62a6':ivory);
    }
    g.glow(720+side*260,101,88,127,'#ff986a',.29);
    for(let k=0;k<3;k++) {
      const x=720+side*(163+27*k);
      g.pipe([[x,169,126],[x-12*side,160,72],[x+6*side,150,42],[x+28*side,149,4]],2.5,'#417155');
      for(let j=0;j<5;j++)leaf(g,x,159,92-j*10,j*2.4,23,9,3,7,j%2?'#9ad252':'#409762');
      flower(g,x+10,171,60,14,ivory);
    }
  }
  for(let i=0;i<7;i++)spray(g,590+i*45,105,2,.73,['#4a977c','#9cb943','#f6bc4b']);
  // A honey-coloured bell hanging from the flowering arch.
  g.pipe([[720,155,142],[720,155,103]],2,brass);
  g.lathe(720,155,66,[[28,0],[27,4],[19,7],[18,25],[12,33],[1,35]],
    (u,v)=>v===.2?'#a94b31':'#ffb62c',32);
  g.orb(720,156,62,7,5,7,'#b25b2b');
  crest(g,720,170,85,11,'#fe5362');
  g.glow(720,103,68,93,'#ffbc73',.53);
}

function campus(g) {
  // Glazed mosaic and clockwork sun over the upper courtyard.
  const blue='#256093',bronze='#b87630';
  for(const side of sides){
    for(let i=0;i<5;i++) {
      const x=720+side*(99+i*43);
      g.tower(x,111,32,6,5,54,ivory,16);
      g.box(x,111,82,15,16,8,bronze);
      if(i>0)g.pipe([[x,111,80],[x-side*8,111,101],[x-side*20,111,105],[x-side*36,111,101],[x-side*43,111,80]],5,ivory);
    }
    for(let i=0;i<6;i++){
      const y=147+i*141;
      crown(g,720+side*(317+21*i),y,41,36);
    }
  }
  for(let j=0;j<18;j++) {
    const angle=j*TAU/18;
    const p=(a,r)=>[720+cos(a)*r,119-.36*sin(a)*r,77+.8*sin(a)*r];
    g.face([p(angle-.14,43),p(angle,67),p(angle+.14,43)],j%2?brass:bronze);
  }
  for(const r of [40,46])hoop(g,720,122,78,r,4,brass,.63);
  crest(g,720,125,80,36,'#f48626',blue);
}
function depot(g) {
  // Oxidised truss, platform clock, ropes and warm lamps.
  const steel='#393238',rust='#b76139';
  for (const side of sides) {
    const edge=720+side*269;
    for(const offset of [0,12]) {
      g.pipe([[720,148,123+offset],[720+side*139,149,109+offset],[edge,150,55+offset]],4,steel);
    }
    for(let j=1;j<=11;j++){
      const x=720+side*j*23,h=123-57*(j/11)**2;
      g.beam([x,150,h-7],[x+side*12,150,h+10],2,rust);
      if(j%3===0){
        g.pipe([[x,150,h],[x,150,h-34]],1,steel);
        g.tower(x,150,h-55,9,8,22,'#ffcd7c',12);
        g.tower(x,150,h-33,15,3,9,steel,12);
        g.glow(x,150,h-47,59,'#ffa034',.9);
      }
    }
    for(let j=0;j<8;j++){
      const x=720+side*(379+j*11),y=219+j*95;
      spray(g,x,y,13,.55,['#be642b','#e6ad50','#855327']);
    }
  }
  hoop(g,719,146,81,31,5,brass);
  for(let i=0;i<12;i++) {
    const t=i*TAU/12;
    g.orb(719+23*cos(t),148,83+23*sin(t),1.7,1,2,steel);
  }
  g.glow(719,146,82,69,'#ffcf79',.36);
}
function neon(g) {
  const cyan='#3bf5ff',rose='#ff448c';
  feathers(g,720,141,100,1.5,cyan,'#5d4eea');
  for (const side of sides) {
    const c=side>0?cyan:rose;
    for(let i=0;i<3;i++){
      const x=720+side*(207+i*56);
      g.pipe([[x,124,23],[x+side*22,124,77],[x,124,127]],5,c);
      g.glow(x,124,65,90,c,.45);
    }
    for (let j=0;j<5;j++)g.glow(720+side*(390+j*14),124+j*176,62,86,c,.48);
  }
  hoop(g,720,144,98,60,4,cyan,.64);
  hoop(g,720,144,98,54,4,rose,.64);
  crest(g,720,155,104,47,rose,'#381966',cyan);
  g.glow(720,155,103,115,'#ff3eaf',.52);
}
function rift(g) {
  // Floating double-ended prism with tilted, intersecting orbits.
  for (let i=0;i<38;i++) {
    const x=495+g.rand()*450,h=20+g.rand()*89;
    g.tower(x,72,1,16,9,h,i%3?'#45329b':'#247eb8',5,i);
    g.tower(x,72,h,9,0,g.rand()*33,'#79f2ff',5,i);
  }
  for(const side of sides){
    const x=720+side*113;
    g.pipe([[x+side*59,94,0],[x,117,8],[x-side*33,130,48],[x,113,101],[x+side*51,97,152]],t=>3+12*sin(t*PI),'#98fafa',25,7);
    g.glow(x,120,80,80,'#3aaafa',.63);
    g.glow(720+side*389,128,55,145,'#4af8ff',.47);
  }
  const n=9;
  for(let i=0;i<n;i++){
    const p=(j,d,z)=>[720+d*cos(TAU*j/n),144+.59*d*sin(TAU*j/n),z];
    g.face([p(0,0,17),p(i,52,98),p(i+1,52,98)],i%2?'#3784ea':'#a8fcff');
    g.face([p(0,0,180),p(i+1,52,98),p(i,52,98)],i%2?'#dbb8ff':'#37e9ff');
    g.beam(p(i,52,98),p(0,0,180),1.5,'#f7fdff');
  }
  for(const s of sides) {
    const track=t=>[720+99*cos(t),144+56*sin(t),91+25*s*cos(t)];
    for(let i=0;i<40;i++)g.beam(track(i*TAU/40),track((i+1)*TAU/40),1.8,'#ccfcff');
  }
  g.glow(720,150,83,134,'#67faff',.59);
  spark(g,741,178,134,13,ivory);
}
function playroom(g) {
  // A basket of speckled eggs, with woven reeds, toys and a little pinwheel.
  const shell='#fff9dd';
  for(const [x,h,r] of [[894,55,33],[980,46,26],[940,76,42]]){
    g.surface(28,19,(u,v)=>{
      const d=r*pow(Math.max(0,sin(PI*v)),.54)*(1.16-v*.33);
      return [x+d*cos(TAU*u),117+d*.58*sin(TAU*u),h+(v-.5)*r*2.64];
    },(u,v)=>sin(19*u+4*sin(v*11))*cos(v*13)> .54?'#71bd8b':shell);
  }
  g.lathe(939,117,3,[[74,0],[88,28],[89,39],[91,41],[91,46],[84,49],[81,41]],(u,v)=>
    v>.6?'#ef644a':(Math.round(64*u)%2?'#e89652':'#ffcc7a'),64,.51);
  for(const x of [520,1080]) {
    const y=87,h=61;
    g.beam([x,y,2],[x,y,h],3,graphite);
    for(let i=0;i<4;i++){
      const a=i*PI/2;
      g.surface(8,4,(u,v)=>[x+48*u*cos(a+v*.98),y+19*sin(PI*u)*v,h+48*u*sin(a+v*.98)],
        ['#ff6886','#51cbb6','#ffbb2c','#459ad6'][i],false);
    }
    crest(g,x,102,h,11,'#ff6061');
  }
  for(const side of sides)for(const y of [222,480,707,877]) {
    const x=720+side*(400+g.rand()*50);
    g.orb(x,y,24,26,16,26,'#e0b1ed');
    crest(g,x,y+9,36,22,y%2?'#fb5343':'#3585ca');
  }
}
function ocean(g) {
  // Ribbed scallop doors with a pearl set above the flooded steps.
  const dark='#155176',gold='#ffc265',foam='#95ffef';
  for(const side of sides) {
    for(let i=0;i<3;i++){
      const x=720+side*(124+i*43);
      g.lathe(x,109,46,[[22,0],[22,10],[14,14],[12,88],[18,92],[20,101],[0,101]],
        (u,v)=>v>.71||v<.24?gold:i%2?dark:'#338694');
    }
    for(let i=0;i<13;i++){
      const x=720+side*(363+g.rand()*110),y=168+i*63;
      spray(g,x,y,11,1.18,['#39baa0','#41e1cd','#1977a1']);
      for(let n=0;n<3;n++){
        const u=x+29*sin(y+n);
        g.pipe([[x,y,10],[u,y+15,34],[u+11,y,48],[u-8,y,69+g.rand()*30]],t=>6-4*t,n%2?'#ff9371':'#ff647d',10,6);
      }
    }
  }
  for(let i=-7;i<=7;i++){
    const a=i*.176;
    g.surface(7,12,(u,v)=>{
      const d=(121-Math.abs(i)*4)*v;
      const theta=a+(u-.5)*.19;
      return [720+d*sin(theta),120+9*sin(PI*u)*v+14*sin(v*PI),30+d*cos(theta)+sin(PI*u)*v*6];
    },(u,v)=>v>.9?gold:u<.21?dark:i%2?'#37bac1':'#51d1c7',false);
  }
  plinth(g,720,139,12,64,dark,gold);
  g.orb(720,143,81,32,21,32,'#caffe7',1);
  g.glow(720,144,88,122,foam,.89);
  for(let i=0;i<42;i++){
    const x=475+g.rand()*490,y=129+g.rand()*41,z=29+g.rand()*136,r=g.rand()*3+1;
    g.orb(x,y,z,r,r*.6,r,'#ccffff');
  }
}

const details = [null,geode,gym,village,twilight,league,seal,bay,pass,grove,campus,depot,neon,rift,playroom,ocean];
export function sculptLandmarks(id,g) {
  details[id](g);
}
