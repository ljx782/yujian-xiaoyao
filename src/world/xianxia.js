// Xiaoyao architecture and landscape dressing.  Footprints are recovered from the
// shipped collision grids (tools/gen/xianxia_town_specs.py); a town-shader mask
// removes only the legacy buildings, leaving streets, trees, quays and props.
// Landing pads, collision grids, resource IDs and save data remain unchanged.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { U } from '../core/ctx.js?v=5cea5cd9';

const TAU = Math.PI * 2;
const v3 = (p) => new THREE.Vector3(...p);
const rad = (d) => d * Math.PI / 180;
const clamp = THREE.MathUtils.clamp;
const REPLACED_PROPS = new Set(['p_fountain','p_market_cross','p_stall_cloth','p_stall_fish','p_stall_fruit','p_stall_pots','p_lamp_iron','p_signpost','p_tree_cypress','p_topiary']);
const needsReplacement = (b) => b.kind !== 'prop' || REPLACED_PROPS.has(b.id);

function canvasLabel(text, { bg = '#172d2c', fg = '#e7d6a5', vertical = false, border = true } = {}) {
  const c = document.createElement('canvas');
  c.width = vertical ? 192 : 768; c.height = vertical ? 768 : 224;
  const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height);
  if (border) {
    g.strokeStyle = '#aa8d55'; g.lineWidth = 8; g.strokeRect(12, 12, c.width - 24, c.height - 24);
    g.lineWidth = 2; g.strokeRect(25, 25, c.width - 50, c.height - 50);
  }
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `${vertical ? 112 : 126}px "Noto Serif SC", "Songti SC", "STSong", serif`;
  if (vertical) [...text].forEach((ch, i, a) => g.fillText(ch, c.width / 2, (i + 0.5) * c.height / a.length));
  else g.fillText(text, c.width / 2, c.height / 2 + 4);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

function surfaceTexture(kind) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  if (kind === 'roof') {
    g.fillStyle = '#607a77'; g.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 32) {
      for (let x = 0; x < 256; x += 32) {
        const ox = x + ((y / 32) % 2) * 16;
        g.fillStyle = 'rgba(15,31,33,0.36)'; g.fillRect(ox, y, 2, 32);
        g.strokeStyle = 'rgba(151,167,153,0.26)'; g.lineWidth = 2;
        g.beginPath(); g.arc(ox + 16, y + 28, 14, 0, Math.PI); g.stroke();
        g.fillStyle = 'rgba(202,206,181,0.055)'; g.fillRect(ox + 3, y + 2, 25, 2);
      }
    }
  } else {
    g.fillStyle = '#ddd9c7'; g.fillRect(0, 0, 256, 256);
    let seed = 79;
    for (let i = 0; i < 9000; i++) {
      seed = (seed * 16807) % 2147483647;
      const x = seed % 256; seed = (seed * 16807) % 2147483647;
      const y = seed % 256; const a = 0.018 + (seed % 7) / 500;
      g.fillStyle = `rgba(48,62,53,${a})`; g.fillRect(x, y, 1, 1);
    }
    g.strokeStyle = 'rgba(85,91,74,0.055)';
    for (let i = 0; i < 40; i++) { g.beginPath(); g.moveTo(0, i * 7); g.bezierCurveTo(70, i * 7 + 2, 180, i * 7 - 3, 256, i * 7); g.stroke(); }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  return t;
}

function mistTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(128, 64, 4, 128, 64, 122);
  grad.addColorStop(0, 'rgba(242,242,226,0.72)');
  grad.addColorStop(0.45, 'rgba(231,236,222,0.40)');
  grad.addColorStop(1, 'rgba(225,232,220,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 256, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Geometry collector: one draw call per material for the entire dressing. */
class Kit {
  constructor() { this.parts = new Map(); }
  add(mat, geo, p = [0, 0, 0], ry = 0, scale = null) {
    if(!geo.index)geo.setIndex(Array.from({length:geo.attributes.position.count},(_,i)=>i));
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry);
    m.compose(v3(p), q, scale ? v3(scale) : new THREE.Vector3(1, 1, 1));
    geo.applyMatrix4(m);
    if (!this.parts.has(mat)) this.parts.set(mat, []);
    this.parts.get(mat).push(geo);
  }
  box(mat, size, p, ry = 0) { this.add(mat, new THREE.BoxGeometry(...size), p, ry); }
  cylinder(mat, rt, rb, h, p, seg = 16) { this.add(mat, new THREE.CylinderGeometry(rt, rb, h, seg, 1), p); }
  sphere(mat, r, p, scale = [1, 1, 1], seg = 16) { this.add(mat, new THREE.SphereGeometry(r, seg, Math.max(8, seg >> 1)), p, 0, scale); }
  tube(mat, points, radius = 0.04, segments = 24, radial = 6) {
    const curve = new THREE.CatmullRomCurve3(points.map(v3));
    if (!this.parts.has(mat)) this.parts.set(mat, []);
    this.parts.get(mat).push(new THREE.TubeGeometry(curve, segments, radius, radial, false));
  }
  flush(group, materials) {
    for (const [key, list] of this.parts) {
      if (!list.length) continue;
      const geo = mergeGeometries(list, false);
      if (!geo) throw new Error(`建筑几何合并失败：${key}`);
      const mesh = new THREE.Mesh(geo, materials[key]);
      mesh.userData.mat = key; mesh.renderOrder = 310; group.add(mesh);
      list.forEach((g) => g.dispose());
    }
    this.parts.clear();
  }
}

// Temporary assemblies need material references, but are never rendered themselves.
const proxyMaterials = new Proxy({}, { get: () => new THREE.MeshBasicMaterial() });
function transformAssembly(source, target, p = [0, 0, 0], yaw = 0, scale = 1) {
  const tmp = new THREE.Group(); source.flush(tmp, proxyMaterials);
  tmp.position.set(...p); tmp.rotation.y = yaw; tmp.scale.setScalar(scale); tmp.updateMatrixWorld(true);
  tmp.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry.clone(); g.applyMatrix4(o.matrixWorld); target.add(o.userData.mat, g);
    o.geometry.dispose();
  });
}

/** Curved hip roof: tile rolls, lifted corners, ridge, fascia and optional dougong. */
function roof(kit, { x = 0, y = 0, z = 0, w = 10, d = 5, h = 2.1, tiles = true, detail = true }) {
  const local = new Kit();
  const ridgeHalf = Math.max(0.28, (w - d) * 0.5);
  const outer = [[-w/2,0,-d/2],[w/2,0,-d/2],[w/2,0,d/2],[-w/2,0,d/2]];
  const inner = [[-ridgeHalf,h,0],[ridgeHalf,h,0],[ridgeHalf,h,0],[-ridgeHalf,h,0]];
  const point = (side, u, t) => {
    const i = side, j = (side + 1) % 4;
    const a = outer[i], b = outer[j], c = inner[i], e = inner[j];
    const ox = a[0] + (b[0]-a[0])*u, oz = a[2] + (b[2]-a[2])*u;
    const ix = c[0] + (e[0]-c[0])*u, iz = c[2] + (e[2]-c[2])*u;
    const corner = Math.pow(Math.abs(2*u-1), 5);
    return [ox+(ix-ox)*t, h*Math.pow(t,1.72) + (detail ? 0.40 : 0.24)*corner*Math.pow(1-t,2) + 0.09*Math.pow(1-t,5), oz+(iz-oz)*t];
  };
  const nu = detail ? 18 : 8, nv = detail ? 12 : 5, edgeN = detail ? 32 : 12, edgeR = detail ? 7 : 4;
  for (let side=0; side<4; side++) {
    const pos=[], idx=[], uv=[];
    for (let j=0;j<=nv;j++) for (let i=0;i<=nu;i++) { pos.push(...point(side,i/nu,j/nv)); uv.push(i/nu,j/nv); }
    for (let j=0;j<nv;j++) for (let i=0;i<nu;i++) {
      const a=j*(nu+1)+i,b=a+1,c=a+nu+1,d0=c+1; idx.push(a,c,b,b,c,d0);
    }
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.setIndex(idx);geo.computeVertexNormals();
    local.add('roof',geo);
    const edge=[]; for(let i=0;i<=edgeN;i++){const p=point(side,i/edgeN,0);p[1]-=0.07;edge.push(p);}
    local.tube('roofEdge',edge,detail?0.085:0.065,edgeN,edgeR);
    if (tiles && detail && side < 2) {
      const count=Math.max(7,Math.round(w/0.65));
      for(let k=0;k<=count;k++){
        const u=k/count, pts=[];
        for(let j=0;j<=14;j++){const p=point(side,u,j/14);p[1]+=0.035;pts.push(p);}
        local.tube(k%4===0?'roofEdge':'roofTile',pts,0.026,14,5);
      }
    }
  }
  const ridge=[]; for(let i=0;i<=(detail?32:14);i++){const n=detail?32:14,u=i/n;ridge.push([-ridgeHalf+2*ridgeHalf*u,h+0.10+0.28*Math.pow(Math.abs(2*u-1),5),0]);}
  local.tube('roofEdge',ridge,detail?0.11:0.075,detail?36:14,detail?8:5);
  if (detail) {
    for(const s of [-1,1]) local.tube('gold',[[s*ridgeHalf,h+0.28,0],[s*(ridgeHalf+0.20),h+0.48,0],[s*(ridgeHalf+0.26),h+0.74,0]],0.065,12,7);
    for(const sx of [-1,1]) for(const sz of [-1,1]){
      const px=sx*(w/2-0.7),pz=sz*(d/2-0.55);
      local.box('wood',[0.28,0.55,0.28],[px,-0.34,pz]);
      local.box('woodLight',[0.86,0.16,0.24],[px,-0.18,pz]);
      local.box('wood',[0.24,0.15,0.78],[px,-0.04,pz]);
      local.box('gold',[0.42,0.07,0.42],[px,-0.48,pz]);
    }
  }
  transformAssembly(local,kit,[x,y,z]);
}

function windowFront(k, x, y, z, w = 1.05, h = 1.18) {
  k.box('window',[w,h,0.065],[x,y,z]);
  for(const dx of [-0.25,0,0.25]) k.box('woodLight',[0.042,h,0.075],[x+dx*w,y,z-0.018]);
  for(const dy of [-0.22,0.22]) k.box('woodLight',[w,0.045,0.075],[x,y+dy*h,z-0.018]);
  k.box('wood',[w+0.18,0.10,0.15],[x,y+h/2+0.07,z]);
}
function windowSide(k, x, y, z, sign = 1, w = 1.0, h = 1.15) {
  k.box('window',[0.065,h,w],[x,y,z]);
  for(const dz of [-0.25,0,0.25]) k.box('woodLight',[0.075,h,0.042],[x+sign*0.018,y,z+dz*w]);
  for(const dy of [-0.22,0.22]) k.box('woodLight',[0.075,0.045,w],[x+sign*0.018,y+dy*h,z]);
}
function wallBlock(k, w, d, h, cx = 0, cz = 0, grand = false) {
  if (h < 0.7) return;
  const ww = Math.max(1.8,w-0.65), dd = Math.max(1.8,d-0.65);
  k.box('stone',[w,0.46,d],[cx,0.23,cz]);
  k.box('wall',[ww,h-0.38,dd],[cx,(h+0.38)/2,cz]);
  k.box('wood',[w,0.20,d],[cx,h-0.18,cz]);
  const floors = clamp(Math.round(h/3.25),1,grand?3:2);
  for(let f=1;f<floors;f++) k.box('woodLight',[w+0.06,0.14,d+0.06],[cx,h*f/floors,cz]);
  for(const sx of [-1,1]) for(const sz of [-1,1]) k.box('wood',[0.20,h,0.20],[cx+sx*(w/2-0.18),h/2,cz+sz*(d/2-0.18)]);
  const bays = clamp(Math.floor(w/2.7),1,5);
  for(let f=0;f<floors;f++) {
    const yy = (f+0.53)*h/floors;
    for(let i=0;i<bays;i++) {
      const xx = cx + (i-(bays-1)/2)*(w-1.5)/Math.max(1,bays);
      if (f===0 && i===Math.floor(bays/2)) continue;
      windowFront(k,xx,yy,cz-dd/2-0.045,grand?1.18:0.94,grand?1.34:1.08);
    }
    if (d>4.5) for(const s of [-1,1]) windowSide(k,cx+s*(ww/2+0.045),yy,cz,s,1.0,1.08);
  }
  const doorW = grand?1.65:1.18;
  k.box('door',[doorW,2.18,0.10],[cx,1.32,cz-dd/2-0.07]);
  for(const s of [-1,1]) k.box('woodLight',[0.13,2.42,0.18],[cx+s*(doorW/2+0.08),1.42,cz-dd/2-0.09]);
  k.box('gold',[0.08,0.08,0.06],[cx+doorW*0.28,1.30,cz-dd/2-0.14]);
}

function localFromWorld(b, p) {
  const a=rad(b.yaw), c=Math.cos(a), s=Math.sin(a), dx=p[0]-b.pos[0], dz=p[2]-b.pos[2];
  return [c*dx+s*dz, p[1]-b.pos[1], -s*dx+c*dz];
}
function worldFromLocal(b, p) {
  const a=rad(b.yaw), c=Math.cos(a), s=Math.sin(a);
  return [b.pos[0]+p[0]*c-p[2]*s, b.pos[1]+p[1], b.pos[2]+p[0]*s+p[2]*c];
}

function railing(k,w,d,y,cx,cz,clear=[]) {
  // Short segments let us leave a real opening around a landing pad and its approach.
  for(let side=0;side<4;side++) {
    const length=side<2?w:d, n=Math.max(1,Math.ceil(length/0.72)), step=length/n;
    for(let i=0;i<n;i++) {
      const q=-length/2+(i+0.5)*step;
      const x=side<2?cx+q:cx+(side===2?-w/2:w/2);
      const z=side<2?cz+(side===0?-d/2:d/2):cz+q;
      if(clear.some((p)=>Math.hypot(x-p[0],z-p[2])<2.65))continue;
      k.box('woodLight',side<2?[step,0.075,0.075]:[0.075,0.075,step],[x,y+0.46,z]);
      k.box('wood',[0.065,0.50,0.065],[x,y+0.23,z]);
    }
  }
}

function building(kit,b) {
  const k=new Kit(), w=b.w, d=b.d, cx=b.cx, cz=b.cz, total=Math.max(2.8,b.top-b.pos[1]);
  const pads=(b.pads||[]).map((p)=>localFromWorld(b,p)).sort((a,c)=>c[1]-a[1]);
  const isTower = /tower|lighthouse|lookout/.test(b.kind) || /tower|observatory|belltower|turret|signal/.test(b.id);
  const open = b.kind==='market' || b.kind==='pavilion' || b.kind==='crane';
  const grand = /townhall|chapel|library|manor|guildhall|inn|couriers|teahouse/.test(b.id);
  if (pads.length) {
    // A real terrace at the original landing height; no roof is placed over the pad.
    const py=Math.max(1.0,pads[0][1]-0.20);
    wallBlock(k,w,d,py,cx,cz,grand);
    k.box('roofEdge',[w+0.55,0.20,d+0.55],[cx,py+0.10,cz]);
    k.box('stoneLight',[w+0.28,0.08,d+0.28],[cx,py+0.24,cz]);
    railing(k,w+0.35,d+0.35,py+0.27,cx,cz,pads);
    // If there is room, a small canopy stands on the side opposite the landing point.
    const away=cz+(pads[0][2]<cz?d*0.24:-d*0.24);
    if (Math.abs(pads[0][2]-away)>3.0 || Math.abs(pads[0][0]-cx)>w*0.42) {
      const cw=Math.min(5.6,w*0.62), cd=Math.min(4.2,d*0.48);
      for(const sx of [-1,1])for(const sz of [-1,1])k.cylinder('wood',0.11,0.13,2.4,[cx+sx*(cw/2-0.35),py+1.45,away+sz*(cd/2-0.35)],12);
      roof(k,{x:cx,y:py+2.62,z:away,w:cw+0.8,d:cd+0.8,h:1.30,detail:true,tiles:false});
    }
  } else if (isTower) {
    const stories=clamp(Math.round(total/5.3),2,5), sh=total/stories;
    for(let i=0;i<stories;i++) {
      const wi=w*(1-i*0.085), di=d*(1-i*0.085), y0=i*sh;
      k.box('wall',[wi*0.76,sh-0.82,di*0.76],[cx,y0+(sh-0.82)/2,cz]);
      k.box('wood',[wi*0.82,0.17,di*0.82],[cx,y0+sh-0.85,cz]);
      for(const sx of [-1,1])for(const sz of [-1,1])k.box('wood',[0.17,sh-0.65,0.17],[cx+sx*wi*0.36,y0+sh/2,cz+sz*di*0.36]);
      windowFront(k,cx,y0+sh*0.42,cz-di*0.39,0.86,1.15);
      roof(k,{x:cx,y:y0+sh-0.75,z:cz,w:wi+1.35,d:di+1.35,h:1.25,detail:i===stories-1,tiles:false});
    }
    k.sphere('gold',0.19,[cx,total+0.85,cz],[1,1.6,1],16);
  } else if (open) {
    const h=Math.max(3.0,total-1.8);
    k.box('stone',[w,0.42,d],[cx,0.21,cz]);
    const bays=clamp(Math.round(w/2.8),3,6);
    for(let i=0;i<bays;i++)for(const sz of [-1,1])k.cylinder('wood',0.14,0.17,h,[cx-w/2+0.5+i*(w-1)/(bays-1),h/2+0.35,cz+sz*(d/2-0.45)],14);
    k.box('wood',[w,0.28,0.25],[cx,h+0.25,cz-d/2+0.45]);k.box('wood',[w,0.28,0.25],[cx,h+0.25,cz+d/2-0.45]);
    roof(k,{x:cx,y:h+0.42,z:cz,w:w+1.5,d:d+1.5,h:clamp(w*0.20,1.5,2.8),detail:true});
  } else {
    const rh=clamp(w*0.22,1.25,2.65), h=Math.max(2.8,total-rh*0.82);
    wallBlock(k,w,d,h,cx,cz,grand);
    roof(k,{x:cx,y:h+0.12,z:cz,w:w+1.55,d:d+1.55,h:rh,detail:grand||w>10,tiles:grand});
    if(grand) {
      k.box('woodLight',[w+0.2,0.16,0.30],[cx,h-0.45,cz-d/2-0.12]);
      for(const sx of [-1,1])k.cylinder('wood',0.13,0.15,h,[cx+sx*(w/2-0.45),h/2,cz-d/2-0.28],14);
    }
  }
  transformAssembly(k,kit,b.pos,-rad(b.yaw));
}

function legacyProp(kit,b) {
  const k=new Kit(), id=b.id;
  if(id==='p_fountain') {
    k.cylinder('stone',2.18,2.34,0.48,[0,0.24,0],8);
    k.cylinder('stoneLight',2.30,2.30,0.15,[0,0.52,0],8);
    k.cylinder('water',1.92,1.92,0.055,[0,0.61,0],48);
    const rock=new THREE.DodecahedronGeometry(0.72,1);rock.scale(0.85,1.65,0.72);rock.rotateZ(0.18);k.add('stone',rock,[0,1.30,0]);
    const rock2=new THREE.DodecahedronGeometry(0.48,1);rock2.scale(1.15,0.72,0.85);k.add('stoneLight',rock2,[0.24,2.02,0.05]);
  } else if(id.startsWith('p_stall_')) {
    for(const x of [-1.45,1.45])for(const z of [-0.85,0.85])k.cylinder('wood',0.065,0.085,2.25,[x,1.13,z],10);
    k.box('wood',[3.05,0.16,1.55],[0,0.91,0]);k.box('woodLight',[3.12,0.42,0.12],[0,0.67,-0.76]);
    roof(k,{y:2.30,w:3.65,d:2.45,h:0.65,detail:false,tiles:false});
    for(let i=0;i<7;i++) {
      const x=-1.12+i*0.37;
      if(id==='p_stall_pots')k.cylinder('gourd',0.13,0.17,0.29,[x,1.12,-0.12],12);
      else k.sphere(id==='p_stall_fish'?'silver':'fruit',0.15,[x,1.10,-0.10],[1,id==='p_stall_fish'?0.42:1,0.72],10);
    }
  } else if(id==='p_lamp_iron') {
    k.box('stone',[0.64,0.20,0.64],[0,0.10,0]);k.cylinder('stone',0.12,0.18,1.65,[0,1.02,0],10);
    k.box('stoneLight',[0.56,0.12,0.56],[0,1.86,0]);k.box('lamp',[0.34,0.40,0.34],[0,2.10,0]);
    roof(k,{y:2.34,w:0.95,d:0.95,h:0.38,detail:false,tiles:false});
  } else if(id==='p_tree_cypress'||id==='p_topiary') {
    const h=clamp(b.top-b.pos[1],3.0,7.0), pine=id==='p_tree_cypress';
    k.cylinder('bark',0.10,0.20,h*0.68,[0,h*0.34,0],10);
    for(let j=0;j<4;j++) {
      const yy=h*(0.42+j*0.14), rr=(pine?1.20:0.95)*(1-j*0.16);
      k.tube('bark',[[0,yy-0.18,0],[rr*0.55,yy,0.12],[rr*0.95,yy+0.06,0.18]],0.055,7,5);
      k.sphere('pine',rr,[j%2?0.28:-0.20,yy+0.22,0],[1.15,0.42,0.94],12);
    }
  } else {
    // Market cross and signpost become plain stone waymarkers.
    k.box('stone',[0.82,0.24,0.68],[0,0.12,0]);k.box('stoneLight',[0.54,1.48,0.24],[0,0.93,0]);
    k.box('wood',[0.72,0.12,0.40],[0,1.72,0]);
  }
  transformAssembly(k,kit,b.pos,-rad(b.yaw));
}

function paifang(kit, x, y, z, yaw, label, scale=1) {
  const k=new Kit();
  for(const px of [-4.5,-2.4,2.4,4.5]){
    k.box('stone',[0.80,0.35,0.80],[px,0.18,0]);
    k.box('stoneLight',[0.60,0.32,0.60],[px,0.48,0]);
    k.cylinder('wood',0.20,0.24,5.85,[px,3.48,0],20);
    k.cylinder('gold',0.25,0.25,0.10,[px,1.0,0],20);
    k.box('woodLight',[0.46,0.24,0.46],[px,6.18,0]);
  }
  k.box('wood',[10.4,0.38,0.48],[0,5.85,0]);
  k.box('woodLight',[5.4,0.30,0.40],[0,4.62,0]);
  k.box('gold',[10.7,0.09,0.54],[0,6.07,0]);
  roof(k,{y:6.22,w:11.8,d:3.7,h:1.75});
  roof(k,{x:-3.55,y:4.83,w:3.5,d:2.5,h:1.08,tiles:false});
  roof(k,{x:3.55,y:4.83,w:3.5,d:2.5,h:1.08,tiles:false});
  transformAssembly(k,kit,[x,y,z],yaw,scale);
  const plaques=new THREE.Group();
  const forward=new THREE.Vector3(-Math.sin(yaw),0,-Math.cos(yaw));
  const tex=canvasLabel(label);
  for(const side of [1,-1]){
    const plaque=new THREE.Mesh(new THREE.PlaneGeometry(3.5*scale,0.96*scale),new THREE.MeshBasicMaterial({map:tex,side:THREE.FrontSide,toneMapped:false}));
    plaque.position.set(x,y+5.20*scale,z).addScaledVector(forward,side*0.28*scale);
    plaque.rotation.y=yaw+(side===1?Math.PI:0);plaque.renderOrder=315;plaques.add(plaque);
  }
  return plaques;
}

function pavilion(kit,x,y,z,yaw=0,scale=1){
  const k=new Kit();
  k.cylinder('stone',3.25,3.50,0.45,[0,0.22,0],8);
  k.cylinder('stoneLight',3.05,3.25,0.20,[0,0.52,0],8);
  for(const px of [-1.9,1.9])for(const pz of [-1.9,1.9]){
    k.box('stone',[0.56,0.32,0.56],[px,0.75,pz]);
    k.cylinder('wood',0.16,0.19,3.65,[px,2.65,pz],18);
  }
  for(const pz of [-1.9,1.9])k.box('wood',[4.6,0.24,0.30],[0,4.25,pz]);
  for(const px of [-1.9,1.9])k.box('wood',[0.30,0.24,4.6],[px,4.25,0]);
  railing(k,3.8,3.8,0.65,0,0);
  roof(k,{y:4.35,w:6.6,d:6.6,h:2.15});
  roof(k,{y:6.05,w:3.6,d:3.6,h:1.25,tiles:false});
  k.sphere('gold',0.20,[0,7.46,0],[1,1.6,1],20);
  transformAssembly(k,kit,[x,y,z],yaw,scale);
}

function bamboo(kit,terrain,x,z,count=14){
  for(let i=0;i<count;i++){
    const a=i*2.399, r=0.6+Math.sqrt(i)*0.58, px=x+Math.cos(a)*r, pz=z+Math.sin(a)*r, y=terrain.heightAt(px,pz);
    const h=3.8+(i%5)*0.48;
    kit.cylinder('bamboo',0.045,0.065,h,[px,y+h/2,pz],8);
    for(let n=1;n<6;n++)kit.cylinder('bambooNode',0.070,0.070,0.055,[px,y+h*n/6,pz],8);
    for(let j=0;j<7;j++){
      const aa=a+j*2.2, yy=y+h*(0.48+j*0.070);
      const leaf=new THREE.SphereGeometry(0.44,8,6);
      leaf.scale(0.34,0.22,1.85);
      leaf.rotateX(0.24*Math.sin(aa));leaf.rotateZ(0.24*Math.cos(aa));
      kit.add('bambooLeaf',leaf,[px+Math.cos(aa)*0.42,yy,pz+Math.sin(aa)*0.42],aa);
    }
  }
}

function routeAt(route, distance) {
  const points=route.points;
  let walked=0;
  for(let i=0;i<points.length-1;i++){
    const a=points[i],b=points[i+1],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
    if(walked+len>=distance){
      const t=clamp((distance-walked)/Math.max(len,1e-5),0,1),tx=dx/Math.max(len,1e-5),tz=dz/Math.max(len,1e-5);
      return {x:a[0]+dx*t,z:a[1]+dz*t,tx,tz,yaw:Math.atan2(-tx,-tz)};
    }
    walked+=len;
  }
  return null;
}

function waymarker(kit,x,y,z,yaw,scale=1,ribbon=false){
  const k=new Kit();
  k.box('stone',[0.86,0.22,0.66],[0,0.11,0]);
  k.box('stoneLight',[0.58,1.42,0.32],[0,0.91,0]);
  k.box('stone',[0.68,0.15,0.42],[0,1.66,0]);
  // Two shallow incisions read as a weathered road stele without introducing illegible text.
  k.box('roofEdge',[0.34,0.025,0.018],[0,1.20,-0.17]);
  k.box('roofEdge',[0.25,0.022,0.018],[0,1.08,-0.17]);
  if(ribbon){
    k.box('red',[0.64,0.11,0.38],[0,1.48,0]);
    k.box('red',[0.10,0.48,0.035],[0.20,1.24,-0.20]);
  }
  transformAssembly(k,kit,[x,y-0.05,z],yaw,scale);
}

function roadLantern(kit,x,y,z,yaw){
  const k=new Kit();
  k.box('stone',[0.90,0.24,0.90],[0,0.12,0]);
  k.cylinder('stoneLight',0.19,0.25,1.22,[0,0.84,0],8);
  k.box('stone',[0.70,0.14,0.70],[0,1.51,0]);
  k.box('lamp',[0.43,0.47,0.43],[0,1.82,0]);
  for(const sx of [-1,1])for(const sz of [-1,1])k.box('roofEdge',[0.045,0.53,0.045],[sx*0.24,1.82,sz*0.24]);
  roof(k,{y:2.09,w:1.12,d:1.12,h:0.46,detail:false,tiles:false});
  transformAssembly(k,kit,[x,y,z],yaw);
}

function dressAncientRoads(kit,terrain){
  let marker=0;
  for(const route of terrain.paths){
    const total=route.points.reduce((sum,p,i,a)=>i?sum+Math.hypot(p[0]-a[i-1][0],p[1]-a[i-1][1]):0,0);
    const spacing=route.kind==='earth'?480:380;
    for(let s=180;s<total-100;s+=spacing){
      const p=routeAt(route,s);if(!p)continue;
      const side=marker%2?1:-1,off=route.width*0.5+2.1;
      const x=p.x-p.tz*side*off,z=p.z+p.tx*side*off,y=terrain.heightAt(x,z);
      if(y>3.2)waymarker(kit,x,y,z,p.yaw+(side<0?Math.PI:0),0.86+(marker%4)*0.055,marker%3===0);
      marker++;
    }
  }
  const yunqi=terrain.paths.find((r)=>r.id==='yunqi');
  if(yunqi)for(const [i,s] of [120,720,1380].entries()){
    const p=routeAt(yunqi,s);if(!p)continue;
    const side=i%2?1:-1,off=yunqi.width*0.5+2.4,x=p.x-p.tz*side*off,z=p.z+p.tx*side*off,y=terrain.heightAt(x,z);
    if(y>3.2)roadLantern(kit,x,y,z,p.yaw);
  }
  // Small, separated bamboo stands articulate the road without turning it into a corridor.
  const groves=[[-118,902,12],[-2,814,10],[112,627,12],[226,438,10],[367,286,9],[-330,914,12],[-730,650,10],[315,-850,9]];
  for(const [x,z,count] of groves)if(terrain.heightAt(x,z)>4)bamboo(kit,terrain,x,z,count);
}

export class XianxiaWorld {
  static async load(terrain,town,base='./assets'){
    let specs=null;
    try { const r=await fetch(`${base}/town/xianxia_buildings.json`); if(r.ok) specs=(await r.json()).buildings; } catch { /* fallback below */ }
    if(!specs) specs=town.buildings.map((b)=>({...b,w:7,d:7,cx:0,cz:3.5,pads:town.pads.filter((p)=>p.building===b.id).map((p)=>p.pos.toArray())}));
    return new XianxiaWorld(terrain,town,specs);
  }

  constructor(terrain,town,specs){
    this.terrain=terrain;this.town=town;this.specs=specs;this.group=new THREE.Group();this.group.name='逍遥山水';
    this.mists=[];this.shadowCasters=[];this.byId=new Map(specs.map((b)=>[b.id,b]));
    const roofMap=surfaceTexture('roof'), wallMap=surfaceTexture('wall');
    const M=this.materials={
      roof:new THREE.MeshStandardMaterial({color:0xffffff,map:roofMap,roughness:0.80,metalness:0.04,side:THREE.DoubleSide,emissive:0x314b49,emissiveIntensity:0.34}),
      roofTile:new THREE.MeshStandardMaterial({color:0x587371,roughness:0.76,side:THREE.DoubleSide,emissive:0x263c3b,emissiveIntensity:0.24}),
      roofEdge:new THREE.MeshStandardMaterial({color:0x3e5959,roughness:0.70,emissive:0x1c2e2e,emissiveIntensity:0.22}),
      wall:new THREE.MeshStandardMaterial({color:0xffffff,map:wallMap,roughness:0.94,emissive:0x69685b,emissiveIntensity:0.28}),
      wood:new THREE.MeshStandardMaterial({color:0x763a30,roughness:0.74}),
      woodLight:new THREE.MeshStandardMaterial({color:0xa05b43,roughness:0.72}),
      door:new THREE.MeshStandardMaterial({color:0x382b25,roughness:0.80}),
      window:new THREE.MeshStandardMaterial({color:0x182b2b,roughness:0.38,metalness:0.08}),
      stone:new THREE.MeshStandardMaterial({color:0x7d827a,roughness:0.94}),
      stoneLight:new THREE.MeshStandardMaterial({color:0xb8b8a8,roughness:0.92}),
      gold:new THREE.MeshStandardMaterial({color:0xb79a5d,roughness:0.37,metalness:0.62}),
      red:new THREE.MeshStandardMaterial({color:0xb94333,roughness:0.56,emissive:0x4a0c06,emissiveIntensity:0.30}),
      bamboo:new THREE.MeshStandardMaterial({color:0x4f7154,roughness:0.82}),
      bambooNode:new THREE.MeshStandardMaterial({color:0x84936a,roughness:0.82}),
      bambooLeaf:new THREE.MeshStandardMaterial({color:0x4b7052,roughness:0.90,side:THREE.DoubleSide,emissive:0x1e3526,emissiveIntensity:0.18}),
      water:new THREE.MeshStandardMaterial({color:0x3b706c,roughness:0.22,metalness:0.12}),
      lamp:new THREE.MeshStandardMaterial({color:0xe5c382,emissive:0xd08a3a,emissiveIntensity:0.85,roughness:0.55}),
      bark:new THREE.MeshStandardMaterial({color:0x4b3c2d,roughness:0.94}),
      pine:new THREE.MeshStandardMaterial({color:0x365a48,roughness:0.94}),
      fruit:new THREE.MeshStandardMaterial({color:0xa76843,roughness:0.86}),
      silver:new THREE.MeshStandardMaterial({color:0x829692,roughness:0.52,metalness:0.18}),
      gourd:new THREE.MeshStandardMaterial({color:0x8c6746,roughness:0.82}),
    };
    const hemi=new THREE.HemisphereLight(0xf0f1e5,0x5b6258,1.85);
    const sun=new THREE.DirectionalLight(0xffe9c9,2.35);sun.position.copy(U.uSunDir.value).multiplyScalar(600);
    this.sun=sun;this.group.add(hemi,sun,sun.target);
    this._maskLegacy();
    const kit=new Kit();
    for(const b of specs) if(b.kind!=='prop') building(kit,b); else if(REPLACED_PROPS.has(b.id)) legacyProp(kit,b);
    // Every landing pad has a visible stone/wood surface at its unchanged position.
    for(const p of town.pads){
      const r=p.radius+0.64;
      kit.cylinder('stoneLight',r,r+0.12,0.18,[p.pos.x,p.pos.y-0.10,p.pos.z],12);
      kit.cylinder('roofEdge',r+0.10,r+0.10,0.08,[p.pos.x,p.pos.y-0.20,p.pos.z],12);
    }
    const gy=terrain.heightAt(-63,1015);
    this.group.add(paifang(kit,-63,gy,1015,0,'云栖镇',1));
    const vy=terrain.heightAt(166,-1138);
    this.group.add(paifang(kit,166,vy,-1138,Math.PI,'断岳寨',0.72));
    const peak=terrain.meta.peak;
    if(peak){const px=peak[0]+16,pz=peak[2]+10;pavilion(kit,px,terrain.heightAt(px,pz),pz,Math.PI/8,0.88);}
    bamboo(kit,terrain,-77,1080,15);bamboo(kit,terrain,-48,1080,12);
    dressAncientRoads(kit,terrain);
    this._lanterns(kit);
    kit.flush(this.group,M);
    this.group.traverse((o)=>{if(o.isMesh&&o.userData.mat)this.shadowCasters.push(o);});
    this._signs();this._mist();
    // Windmill sails and other legacy rotating parts do not belong to the new skyline.
    for(const s of town.spinners)s.mesh.visible=false;
  }

  _maskLegacy(){
    const towns=this.town.towns.slice(0,3);
    for(let i=0;i<3;i++){
      const t=towns[i];
      if(!t)continue;
      const size=t.id==='fields'?2048:1024, pad=12;
      const x0=t.box.min.x-pad,z0=t.box.min.z-pad,w=t.box.max.x-t.box.min.x+pad*2,h=t.box.max.z-t.box.min.z+pad*2;
      const c=document.createElement('canvas');c.width=c.height=size;
      const g=c.getContext('2d');g.fillStyle='#000';g.fillRect(0,0,size,size);g.fillStyle='#fff';
      for(const b of this.specs){
        if(b.town!==t.id||!needsReplacement(b))continue;
        const a=rad(b.yaw),co=Math.cos(a),si=Math.sin(a),cx=b.pos[0]+b.cx*co-b.cz*si,cz=b.pos[2]+b.cx*si+b.cz*co;
        g.save();g.translate((cx-x0)/w*size,(cz-z0)/h*size);g.rotate(a);
        g.fillRect(-(b.w+1.5)/2/w*size,-(b.d+1.5)/2/h*size,(b.w+1.5)/w*size,(b.d+1.5)/h*size);g.restore();
      }
      const tex=new THREE.CanvasTexture(c);tex.flipY=false;tex.minFilter=THREE.LinearFilter;tex.magFilter=THREE.LinearFilter;tex.generateMipmaps=false;
      this.town.material.uniforms[`uArchMask${i}`]={value:tex};
      this.town.material.uniforms[`uArchRect${i}`]={value:new THREE.Vector4(x0,z0,1/w,1/h)};
    }
    this.town.material.needsUpdate=true;
  }

  _lanterns(kit){
    const candidates=this.specs.filter((b)=>b.kind!=='prop'&&/^(m_|h_inn$|v_inn$)/.test(b.id)).slice(0,28);
    for(const b of candidates){
      for(const side of [-1,1]){
        const p=v3(worldFromLocal(b,[b.cx+side*Math.min(2.1,b.w*0.28),3.25,b.cz-b.d/2-0.70]));
        kit.tube('gold',[[p.x,p.y+0.65,p.z],[p.x,p.y+0.24,p.z]],0.018,3,5);
        kit.sphere('red',0.30,[p.x,p.y,p.z],[1,1.28,1],18);
        for(const yy of [-0.39,0.39])kit.cylinder('gold',0.19,0.22,0.09,[p.x,p.y+yy,p.z],14);
        kit.cylinder('red',0.025,0.055,0.38,[p.x,p.y-0.64,p.z],8);
      }
    }
  }

  _signs(){
    const wanted=new Set(['m_couriers','m_teahouse','h_inn','v_inn','m_townhall','c_library','m_markethall','m_bakery','m_bookshop','k_smithy']);
    for(const b of this.specs){
      if(!wanted.has(b.id))continue;
      const p=worldFromLocal(b,[b.cx,2.85,b.cz-b.d/2-0.19]);
      const mesh=new THREE.Mesh(new THREE.PlaneGeometry(2.65,0.74),new THREE.MeshBasicMaterial({map:canvasLabel(b.name),side:THREE.DoubleSide,toneMapped:false}));
      mesh.position.set(...p);mesh.rotation.y=-rad(b.yaw)+Math.PI;mesh.renderOrder=315;this.group.add(mesh);
    }
  }

  _mist(){
    const tex=mistTexture(),points=[];
    for(const p of this.terrain.meta.fjord||[])points.push([p[0],Math.max(22,p[2]*0.25),p[1]]);
    for(const s of (this.terrain.meta.stacks||[]).slice(0,8))points.push([s[0],18,s[1]]);
    points.slice(0,20).forEach((p,i)=>{
      const mat=new THREE.SpriteMaterial({map:tex,color:0xe8ecdf,transparent:true,opacity:0.15,depthWrite:false});
      const s=new THREE.Sprite(mat);s.position.set(p[0]+(i%3-1)*55,p[1]+(i%4)*9,p[2]+(i%2)*70);s.scale.set(250+(i%4)*55,58+(i%3)*16,1);s.renderOrder=450;
      this.group.add(s);this.mists.push({s,x:s.position.x,z:s.position.z,phase:i*1.7});
    });
  }

  update(dt,time){
    this.materials.red.emissiveIntensity=0.28+0.06*Math.sin(time*1.4);
    for(const m of this.mists){m.s.position.x=m.x+Math.sin(time*0.035+m.phase)*34;m.s.position.z=m.z+Math.cos(time*0.028+m.phase)*18;}
  }
}
