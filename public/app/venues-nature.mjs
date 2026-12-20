// Nature venues share the arena's ground coordinates. Reserve the back rim and
// both banks of the table for landmarks even when the side panels are open.
const TAU = Math.PI * 2;

function ground(g, color) {
  g.face([[-1600, -1000, 0], [3000, -1000, 0], [3000, 1900, 0], [-1600, 1900, 0]], color);
}

function oval(g, x, y, z, rx, ry, color, n = 12) {
  const points = [];
  for (let i = 0; i < n; i++) {
    const a = i * TAU / n;
    points.push([x + Math.cos(a) * rx, y + Math.sin(a) * ry, z]);
  }
  g.face(points, color);
}

// Sample one offset per joint, so the banks stay connected around bends.
function path(g, points, z, width, color) {
  let last;
  for (let i = 0; i < points.length; i++) {
    const [x, y] = points[i];
    const [x0, y0] = points[Math.max(0, i - 1)];
    const [x1, y1] = points[Math.min(points.length - 1, i + 1)];
    const scale = width / (2 * Math.hypot(x1 - x0, y1 - y0));
    const dx = (y1 - y0) * scale, dy = (x0 - x1) * scale;
    const edge = [[x - dx, y - dy, z], [x + dx, y + dy, z]];
    if (last) g.face([last[0], last[1], edge[1], edge[0]], color);
    last = edge;
  }
}

function fence(g, x, y, dx, dy, count, wood, cap) {
  for (let i = 0; i <= count; i++) {
    const u = x + i * dx, v = y + i * dy;
    g.box(u, v, 0, 7, 7, 32, wood);
    g.box(u, v, 31, 8, 8, 4, cap);
    if (i === count) break;
    for (const h of [10, 23]) g.beam([u, v, h], [u + dx, v + dy, h], 3, wood, 4);
  }
}

function cottage(g, x, y, size, wall, roof) {
  const s = size;
  const trim = '#fff1c9';
  const post = '#633936';
  g.box(x, y, 0, 96*s, 65*s, 56*s, wall);
  const front = y + 33*s;
  g.face([[x-48*s, front, 56*s], [x+48*s, front, 56*s], [x, front, 99*s]], wall);
  g.box(x, front, 1, 39*s, 4*s, 44*s, post);
  g.box(x, front + 2*s, 1, 32*s, 4*s, 40*s, roof);
  g.box(x, front + 5*s, 0, 2*s, 3*s, 41*s, trim);
  for (const side of [-1, 1]) {
    const end = x + 54*s*side;
    g.face([[x, y-39*s, 102*s], [end, y-39*s, 52*s], [end, y+39*s, 52*s], [x, y+39*s, 102*s]], roof);
    g.beam([x, y+39*s, 102*s], [end, y+39*s, 52*s], 3.5*s, trim);
    g.box(x + 45*side*s, front, 0, 4*s, 4*s, 54*s, trim);
    g.box(x + 32*side*s, front, 22*s, 14*s, 5*s, 19*s, post);
    g.box(x + 32*side*s, front + 3*s, 24*s, 10*s, 3*s, 15*s, '#ffd780');
  }
  g.beam([x, y-40*s, 102*s], [x, y+40*s, 102*s], 2.5*s, post);
  g.box(x, front + s, 58*s, 15*s, 5*s, 14*s, post);
  g.box(x, front + 4*s, 60*s, 11*s, 4*s, 10*s, '#ffd780');
}

function windmill(g, x, y) {
  oval(g, x+18, y+6, 1.6, 58, 25, '#779c43');
  g.tower(x, y, 0, 37, 21, 111, '#fff2c8', 10);
  g.tower(x, y, 105, 32, 5, 35, '#d74639', 10);
  g.tower(x, y, 101, 25, 25, 5, '#8f3031', 10);
  g.box(x, y+34, 0, 15, 6, 26, '#763b31');
  for (const side of [-1, 1]) g.box(x + side*16, y+24, 37, 7, 6, 11, '#496472');
  const point = (r, t, a) => [x + Math.cos(a)*r - Math.sin(a)*t, y + 39, 101 + Math.sin(a)*r + Math.cos(a)*t];
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI/2 + 0.57;
    g.face([point(15,0,a), point(64,0,a), point(64,18,a), point(15,6,a)], '#ffffea');
    g.beam(point(0,0,a), point(65,0,a), 2.5, '#653b33');
    for (const r of [28, 40, 52, 64]) g.beam(point(r,0,a), point(r,2+r/4,a), 1.3, '#9b5b35', 4);
    g.beam(point(15,6,a), point(64,18,a), 1.7, '#d54937', 4);
  }
  g.beam([x,y,101], [x,y+43,101], 7, '#874332', 8);
  g.orb(x, y+46, 101, 6, 5, 6, '#ef9437');
}

function plains(g) {
  ground(g, '#a9cf54');
  for (let i = 0; i < 15; i++) {
    const r = 75 + 70*g.rand();
    g.orb(i*110, 8+g.rand()*38, -15, r, 74, 45, ['#75b950','#89c758','#c1db65'][i%3]);
  }
  const road = [[-120,85],[260,92],[470,113],[750,78],[986,90],[1164,228],[1135,410],[1220,605],[1070,865],[820,885],[596,836],[332,850],[209,673],[321,338],[284,250],[-120,170]];
  path(g,road,0.4,53,'#bbac53');
  path(g,road,0.6,42,'#efd18a');
  windmill(g, 329, 137);
  oval(g, 1124, 145, 1.8, 67, 36, '#849f42');
  cottage(g, 1117, 133, 1.06, '#df6040', '#904035');
  fence(g, 214, 212, 42,-4,5,'#ffecc9','#ffffff');
  fence(g, 1032, 217, 45,5,5,'#ffecc9','#ffffff');
  for (let i = 0; i < 4; i++) {
    fence(g, 295-i*20, 302+i*126, -11,36,3,'#ffecc9','#ffffff');
    fence(g, 1102+i*24, 296+i*130, 10,36,3,'#ffecc9','#ffffff');
  }
  for (const [x,y] of [[397,141],[425,150],[1055,155],[1192,179],[282,440],[1144,311],[1156,338],[260,633]]) {
    g.box(x,y,0,27,21,20,'#f9b839');
    for (const dx of [-7,7]) g.box(x+dx,y,0,2,22,21,'#a47544');
  }
  for (let i = 0; i < 66; i++) {
    const y = g.rand()*830 + 72;
    const x = y > 840 ? g.rand()*1440 : i%2 ? 208+g.rand()*128 : 1097+g.rand()*136;
    const r = g.rand()*13+6;
    oval(g,x,y,1,r*1.8,r,'#91bd49');
    for (let k=0;k<4;k++) {
      const u = x + r*(g.rand()*2-1), v = y + g.rand()*r;
      g.tower(u,v,1,3,0,7+g.rand()*9,'#679b44',4);
      if (i%3) oval(g,u,v,10,3,3,k%2?'#fff8be':'#ff7752',6);
    }
  }
}

// Teal shoals, a striped beacon, and a palm with folded, drooping fronds.
function palm(g, x, y, s, lean = 1) {
  const trunk = [[0,0,0],[0,1,23],[4,2,45],[13,4,67],[22,4,83]]
    .map(([a,b,c]) => [x+s*lean*a,y+s*b,s*c]);
  g.pipe(trunk, t => s * (8 - 4*t), '#a86c40');
  const [u,v,h] = trunk.at(-1);
  for (let i=0;i<10;i++) {
    const a = i*2.4, span = 49 + g.rand()*32, lift = i%3===0 ? 11 : -24;
    // Notched fronds taper, bend down and fold along a central rib.
    g.surface(28,4,(t,q) => {
      const rib = Math.abs(2*q-1);
      const blade = Math.pow(Math.sin(t*Math.PI),.65);
      const cut = Math.round(t*28)%4===1 && t>.22 ? .56 : 1;
      const width = 13*blade*(2*q-1)*cut;
      const d = span*t + rib*blade*9;
      return [u+s*(d*Math.cos(a)-width*Math.sin(a)), v+.7*s*(d*Math.sin(a)+width*Math.cos(a)),
        h+s*(25*Math.sin(t*Math.PI)+lift*t*t-7*rib*blade)];
    },(t,q) => q===.5 ? '#acd95b' : (i%3===1 ? '#338249' : '#549f39'),false);
  }
  for (let j=0;j<3;j++) g.orb(u+s*(j-1)*8,v+4,h-5*s,6*s,5*s,8*s,'#7d492c');
}

function parasol(g,x,y,color) {
  oval(g,x+12,y+11,2.4,33,22,'#c8a565');
  g.tower(x,y,0,2,2,40,'#6d594d',6);
  for(let i=0;i<12;i++) {
    g.surface(7,6,(u,v)=>{
      const a=(i+u)*TAU/12, d=33*v;
      return [x+d*Math.cos(a),y+.72*d*Math.sin(a),53-18*v*v+3*Math.sin(u*Math.PI)*v];
    },i%2?color:'#fffceb',false);
  }
  g.orb(x,y,54,3,3,3,'#fabb36');
}

function shore(g) {
  ground(g,'#148eb8');
  const coast = x => 195+34*Math.sin(x*0.011)+18*Math.cos(x*0.024);
  for (const [offset,z,color] of [[-105,0.2,'#17b5cd'],[-49,0.4,'#50dbd7'],[-17,0.6,'#a0f0de'],[-6,0.8,'#f9ffff'],[0,1,'#e6bd82'],[16,1.2,'#ffdfa2']]) {
    for (let x=-300;x<1740;x+=6) {
      g.face([[x,coast(x)+offset,z],[x+6,coast(x+6)+offset,z],[x+6,1100,z],[x,1100,z]],color);
    }
  }
  for (let i=0;i<150;i++) {
    const x=1440*g.rand(), y=g.rand()*(coast(x)-18);
    oval(g,x,y,1.5,3+g.rand()*13,0.5+g.rand()*1.3,i%3?'#a6f8fa':'#f7ffff',6);
  }
  // The tiny island is surrounded by individual breakwater stones.
  g.ring(331,143,2,62,65,'#edffff',25);
  for(let i=0;i<16;i++){
    const a=i*TAU/16;
    g.orb(331+Math.cos(a)*44,143+Math.sin(a)*41,3,18,18,9+17*g.rand(),i%3?'#628291':'#467389');
  }
  g.tower(331,143,1,36,34,18,'#e2ddcb',12);
  for(let i=0;i<5;i++) g.tower(331,143,19+i*18,27-i*2,25-i*2,18,i%2?'#eb4740':'#fff8ee',12);
  g.box(331,169,19,12,5,18,'#22364b');
  g.tower(331,143,108,24,24,6,'#233f56',12);
  g.tower(331,143,114,14,14,20,'#ffdf71',8);
  for (const dx of [-12,0,12]) g.box(331+dx,154,114,2,2,20,'#33455a');
  g.tower(331,143,134,20,2,15,'#db3f3e',10);
  g.tower(331,143,148,2,1,11,'#42576a',6);
  for (const [x,y,s] of [[1095,118,1],[470,60,0.53],[95,131,0.8]]) {
    oval(g,x+8,y+3,1.8,52*s,10*s,'#239bab');
    g.beam([x,y,0],[x,y,100*s],2*s,'#653e28',5);
    g.face([[x-43*s,y,14*s],[x+44*s,y,14*s],[x+30*s,y,1],[x-34*s,y,1]],'#e65438');
    g.face([[x-3*s,y,95*s],[x-3*s,y,20*s],[x-33*s,y,20*s]],'#ffba33');
    g.face([[x+3*s,y,88*s],[x+3*s,y,20*s],[x+39*s,y,20*s]],'#fffef5');
    g.face([[x,y,99*s],[x,y,111*s],[x+25*s,y,105*s]],'#f05e41');
  }
  for(const [x,y,s,dir] of [[276,294,1.1,1],[1198,234,1.3,-1],[1117,363,0.95,1],[274,557,0.95,1],[1190,709,1.25,-1],[226,855,1.2,1],[516,955,1,-1],[971,978,1,1]]) {
    oval(g,x+7,y+4,1.7,48*s,12*s,'#e7bd7a');
    palm(g,x,y,s,dir);
  }
  for (const [x,y,color] of [[328,345,'#e84744'],[1153,442,'#e84744'],[275,685,'#1f9dc0'],[792,891,'#1f9dc0']]) {
    parasol(g,x,y,color);
    g.box(x-12,y+26,2,17,41,2,'#f7f8f0',0.18);
    for(let i=0;i<4;i++)g.box(x-15+i*2,y+42-i*10,4,17,3,1,color,0.18);
  }
  for(let i=0;i<83;i++) {
    const x=g.rand()*1440, y=240+g.rand()*667;
    oval(g,x,y,1.6,2+g.rand()*5,2,'#ebbc7f',6);
  }
}

function pine(g,x,y,s) {
  oval(g,x+9*s,y+3*s,1.6,29*s,13*s,'#507755');
  g.tower(x,y,0,6*s,4*s,32*s,'#7a4c38',6);
  for (let i=0;i<3;i++) {
    g.tower(x,y,(18+18*i)*s,(29-5*i)*s,1,(41-4*i)*s,['#185d4d','#257a5e','#46915e'][i],7,i*0.2);
  }
}

function summit(g,x,y,s) {
  const peak=[x-18*s,y,150*s];
  const foot=i=>[x+102*s*Math.cos(i*TAU/8),y+55*s*Math.sin(i*TAU/8),0];
  const snow=i=>foot(i).map((v,k)=>peak[k]+(v-peak[k])*(i%2?0.41:0.28));
  for(let i=0;i<8;i++) {
    g.face([foot(i),foot(i+1),snow(i+1),snow(i)],i%2?'#717988':'#818b9e');
    g.face([snow(i),snow(i+1),peak],i%2?'#d4e9f2':'#ffffff');
  }
}

function trail(g) {
  ground(g,'#83ac63');
  for(let i=0;i<13;i++) summit(g,i*123,44+28*g.rand(),0.75+g.rand()*0.4);
  summit(g,359,163,1.13);
  summit(g,966,99,0.97);
  const stream = [[-200,220],[102,244],[276,452],[475,592],[896,431],[1231,551],[1440,660],[1710,726]];
  path(g,stream,0.2,137,'#707266');
  path(g,stream,0.4,114,'#aebdaa');
  path(g,stream,0.6,96,'#3ba9b4');
  path(g,stream,0.8,74,'#7cdbd8');
  const route = [[-90,944],[221,870],[322,760],[243,628],[293,531],[306,357],[357,273],[255,182],[545,135],[915,138],[1096,181],[1172,259],[1097,388],[1157,452],[1137,637],[1186,735],[969,880],[747,844],[410,937]];
  path(g,route,1.1,62,'#b1a566');
  path(g,route,1.3,48,'#e5bd7d');
  cottage(g,1109,139,1.1,'#a75d39','#264f52');
  g.box(1134,119,81,12,12,32,'#6d5050');
  g.box(1134,119,113,15,15,4,'#584448');
  for (const x of [289,1146]) {
    const y = x===289?468:520;
    fence(g,x-29,y-90,0,36,5,'#855237','#f2d195');
    fence(g,x+29,y-90,0,36,5,'#855237','#f2d195');
    for(let j=-8;j<=8;j++)g.box(x,y+j*11,2,53,10,6,j%2?'#bc7e48':'#d09860');
  }
  for (const [x,y] of [[312,218],[1145,242],[241,672],[1195,802],[673,891]]) {
    g.box(x,y,0,7,8,67,'#75442a');
    for (const sign of [-1,1]) {
      const h=46+sign*11;
      g.box(x+sign*6,y+4,h,43,7,15,'#be5638');
      g.face([[x+sign*28,y+8,h],[x+sign*28,y+8,h+15],[x+sign*36,y+8,h+7]],'#be5638');
      g.box(x+sign*7,y+8,h+5,21,2,4,'#ffedab');
    }
  }
  for(let side of [0,1]) {
    for(let i=0;i<23;i++){
      const y=i*40+50;
      if((y>376 && y<650) || (side && y<198)) continue;
      const x=side?1155:280;
      pine(g,x-87+g.rand()*174,y,g.rand()*0.72+0.48);
    }
    for(let i=0;i<5;i++)pine(g,side?1225+i*52:18+i*52,63+g.rand()*60,0.7);
  }
  for(let i=0;i<22;i++) {
    const x=g.rand()*1440;
    pine(g,x,899+g.rand()*76,0.5+g.rand()*0.75);
  }
}

function blossom(g,x,y,s,shade) {
  const c = [
    ['#e26f8d','#fe97ad','#ffc2b8'],
    ['#bd63a0','#ed98cb','#f8c1db'],
    ['#4b9977','#88c364','#b2d973']
  ][shade];
  oval(g,x+11*s,y+5*s,1.4,47*s,21*s,'#306759');
  g.tower(x,y,0,17*s,6*s,85*s,'#744345',7);
  for (const side of [-1,1]) g.beam([x,y,29*s],[x+27*s*side,y,60*s],6*s,'#744345');
  for (let i=0;i<5;i++) {
    const a = i*TAU/5;
    g.orb(x+Math.cos(a)*26*s,y+Math.sin(a)*17*s,(62+g.rand()*13)*s,33*s,28*s,24*s,c[i%2]);
  }
  g.orb(x-8*s,y,84*s,34*s,24*s,21*s,c[1]);
  for (let i=0;i<20;i++) {
    const a = i*2.4, d = 45*Math.sqrt(i/20), r = s*(11 + 5*Math.cos(i*3.2));
    const u=x+s*(d*Math.cos(a)-4),v=y+s*.76*d*Math.sin(a),h=s*(110-.52*d);
    g.orb(u,v,h,r*1.3,r,r,c[i%5===0?0:2]);
    if(i%2) {
      for(let j=0;j<5;j++) {
        const b=j*TAU/5;
        g.orb(u+4*s*Math.cos(b),v+r*.76+4*s*Math.sin(b),h+r*.86,3*s,3*s,1.8*s,'#fff0dc');
      }
      g.orb(u,v+r*.76,h+r*.94,2.4*s,2*s,2*s,'#f9ab2d');
    }
  }
  for(let i=0;i<3;i++)oval(g,x+(g.rand()*65-32)*s,y+31*s,(46+g.rand()*17)*s,4*s,5*s,'#fff0a4',6);
}

function mushroom(g,x,y,s) {
  g.tower(x,y,1,11*s,7*s,37*s,'#ffeac5',8);
  g.tower(x,y,26*s,17*s,7*s,5*s,'#ffd3a4',8);
  g.orb(x,y,37*s,23*s,21*s,15*s,'#d83a52');
  for (const [dx,dy] of [[-10,7],[5,13],[8,1],[-5,-7]]) {
    oval(g,x+dx*s,y+dy*s,50*s,4*s,4*s,'#fff0c1',6);
  }
}

function forest(g) {
  ground(g,'#579b76');
  const lane=[[320,-50],[349,143],[270,284],[313,390],[237,612],[329,860],[902,874],[1163,743],[1146,534],[1176,300],[1105,136],[1099,-100]];
  path(g,lane,0.3,129,'#97bf72');
  path(g,lane,0.5,80,'#dbca84');
  path(g,lane,0.7,67,'#ffdf9f');
  for(let i=0;i<18;i++){
    const x=i*87;
    g.orb(x,26,31,79,63,57,['#ff9f9d','#cc6fad','#86c076'][i%3]);
    g.orb(x-35,54,26,53,45,38,['#ee8ca3','#f8d2b3','#df77ab'][i%3]);
  }
  for(let i=0;i<8;i++) {
    const y=170+i*93;
    for(const side of [-1,1]) {
      const x=720+side*(438+44*Math.sin(i*2.4));
      blossom(g,x,y,i===0?1.6:0.9+g.rand()*0.34,(i+side+1)%3);
      mushroom(g,x-side*37,y+23,i===0?1.5:0.79);
      mushroom(g,x-side*17,y+32,0.5);
    }
  }
  for(let i=0;i<15;i++) {
    g.orb(104*i,942,44,86,52,52,['#e487aa','#f4afc5','#aed35d'][i%3]);
    g.orb(104*i+29,931,32,50,42,38,'#facaad');
  }
  for(let i=0;i<64;i++) {
    const x=i%2?214+g.rand()*149:1081+g.rand()*147, y=g.rand()*900;
    const h=4+g.rand()*23;
    const color=['#fed55b','#fff0ca','#fff8dc','#ed8ac6'][i%4];
    for(let j=0;j<5;j++) {
      const a=TAU*j/5;
      oval(g,x+4*Math.cos(a),y+4*Math.sin(a),h,3,3,color,5);
    }
    oval(g,x,y,h+0.2,3,3,'#cc7052',6);
  }
}

function crystal(g,x,y,z,h,tilt,pink=false) {
  const violet=['#766ee2','#b586f2','#f8bcff','#645fc1','#ab70de','#d894f7'];
  const aqua=['#2f64ab','#5cb8ea','#a7fafe','#288bca','#4977c0','#7adbfa'];
  const colors = pink ? violet : aqua;
  const corner=(i,top) => {
    const angle = TAU*(i%6)/6;
    const r = h*(top?0.18:0.12);
    return [x + r*Math.cos(angle) + (top?tilt*0.68:0), y + r*Math.sin(angle), z + (top?h*0.68:0)];
  };
  for(let j=0;j<6;j++) {
    g.face([corner(j,false),corner(j+1,false),corner(j+1,true),corner(j,true)],colors[j]);
    g.face([corner(j,true),corner(j+1,true),[x+tilt,y,z+h]],j%2?'#e0faff':colors[2]);
  }
}

function cascade(g,x,y,height) {
  for(let i=-3;i<=3;i++) {
    const dx=i*14, top=height-4*Math.abs(i), v=y+Math.cos(i)*6;
    const flow = ['#abfbff','#5fdbe5','#299dd3','#d3fff8'][(i+3) % 4];
    g.box(x+dx,v-32,top-5,14,64,5,'#55e6ed');
    g.face([[x+dx-7,v,top],[x+dx+7,v,top],[x+dx+7,v+10,5],[x+dx-7,v+10,5]],flow);
    g.orb(x+dx,v+11,5,16,12,6+g.rand()*10,'#e0fafa');
    g.orb(x+dx+2,v+4,14+g.rand()*20,3,3,4,'#b8f6fc');
  }
  for (let i=0;i<3;i++)oval(g,x+g.rand()*30-15,y+26+i*6,1.8,24+g.rand()*32,1.4,'#9ce8ff');
}

function crater(g) {
  ground(g,'#254791');
  for(let i=0;i<12;i++) {
    const x=i*140;
    oval(g,x,137,0.3,183,68+g.rand()*92,'#216aaa');
    g.tower(x,22,0,99,86,74+g.rand()*42,'#473788',7,0.1);
  }
  for (let i=0;i<80;i++)oval(g,1440*g.rand(),900*g.rand(),0.8,4+g.rand()*17,1.5,'#448cbc',6);
  for(const side of [-1,1]) {
    const center=720+side*391;
    for(let i=-4;i<=4;i++) {
      const x=center+i*44;
      const h=95+g.rand()*50;
      g.tower(x,79,0,45,39,h,i%2?'#3b3375':'#514795',6);
      g.tower(x,79,h,38,39,4,'#8d7fca',6);
      if(Math.abs(i)>1)crystal(g,x,86,h,45+g.rand()*41,12*i,true);
    }
    cascade(g,center,143,134);
    for(let j=0;j<7;j++) {
      const y=146+105*j;
      const x=center+side*(57+Math.sin(j*2.6)*31);
      const height=29+g.rand()*34;
      g.tower(x,y,0,57,52,height,'#363567',6);
      g.tower(x,y,height,49,52,6,'#786aba',6);
      crystal(g,x,y,height+4,99+g.rand()*27,side*19,j%3!==0);
      crystal(g,x-16*side,y+18,height+5,61,-28*side,true);
      crystal(g,x+13*side,y+14,height+6,46,16*side);
      if (j===2 || j===4) cascade(g,x-26*side,y+48,height+8);
    }
    for (let i=0;i<9;i++) {
      const x=720+side*(349+g.rand()*117), y=197+i*77, z=53+g.rand()*94;
      g.tower(x,y,z,1,14,31,'#5646a6',5);
      g.tower(x,y,z+31,14,10,8,'#997ede',5);
      crystal(g,x,y,z+39,29,-4);
    }
  }
  for(let i=0;i<32;i++) {
    const x=i*49, y=924+g.rand()*45;
    g.tower(x,y,0,38,33,41,'#4b347f',6);
    crystal(g,x,y,41,48+g.rand()*76,36*g.rand()-18,i%3===0);
  }
  for(let i=0;i<83;i++) {
    const x=1440*g.rand(),y=900*g.rand(),z=70+g.rand()*60;
    g.face([[x,y,z-6],[x+2,y,z],[x,y,z+6],[x-2,y,z]],'#d4fafa');
  }
}


export function natureVenue(id,g) {
  switch (id) {
    case 3: return plains(g);
    case 7: return shore(g);
    case 8: return trail(g);
    case 9: return forest(g);
    case 13: return crater(g);
  }
}
