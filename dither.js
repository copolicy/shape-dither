// Shape dither: squares / large triangles / small triangles on a grid.
(()=>{
const $=id=>document.getElementById(id);
const cvs=$('out'),ctx=cvs.getContext('2d');
let img=null, grid=null;
// Shapes: 0 empty, 1 small tri (25%), 2 large tri (50%), 3 square (100%)
const LEVELS=[0,0.25,0.5,1];
// edge bitmask: T=1,R=2,B=4,L=8 (edges that are fully black along the cell border)
// large tri orientations: the right angle corner; covers the two edges meeting at it
const LT=[1|8, 1|2, 2|4, 4|8]; // TL, TR, BR, BL
// small tri: base on one edge, apex at centre
const ST=[1,2,4,8]; // base T, R, B, L
function edges(s,o){return s===3?15:s===2?LT[o]:s===1?ST[o]:0}
function rng(seed){let a=seed>>>0;return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}

function loadURL(u){
  $('msg').textContent='';
  const im=new Image(); im.crossOrigin='anonymous';
  im.onload=()=>{img=im;try{run()}catch(e){$('msg').textContent='This host blocks reading the image (CORS). Download it and drop the file here instead.';}};
  im.onerror=()=>{$('msg').textContent='Could not load that URL (blocked or not an image). Try uploading the file.'};
  im.src=u;
}
function loadFile(f){const r=new FileReader();r.onload=()=>loadURL(r.result);r.readAsDataURL(f);}

function sample(){
  const W=+$('w').value, ar=img.naturalHeight/img.naturalWidth, H=Math.max(1,Math.round(W*ar));
  const ss=4, c=document.createElement('canvas'); c.width=W*ss; c.height=H*ss;
  const x=c.getContext('2d'); x.imageSmoothingQuality='high'; x.fillStyle='#fff'; x.fillRect(0,0,c.width,c.height); x.drawImage(img,0,0,c.width,c.height);
  const d=x.getImageData(0,0,c.width,c.height).data;
  const con=+$('c').value/100, bri=+$('b').value/100;
  const k=con>=0?1+con*3:1+con; // contrast factor
  const v=new Float32Array(W*H);
  for(let gy=0;gy<H;gy++)for(let gx=0;gx<W;gx++){
    let s=0;for(let yy=0;yy<ss;yy++)for(let xx=0;xx<ss;xx++){const i=((gy*ss+yy)*c.width+gx*ss+xx)*4;s+=(0.2126*d[i]+0.7152*d[i+1]+0.0722*d[i+2])/255;}
    let L=s/(ss*ss); L=(L-0.5)*k+0.5+bri*0.5; L=Math.min(1,Math.max(0,L));
    v[gy*W+gx]=1-L; // darkness
  }
  return {W,H,v};
}
function dither({W,H,v}){
  // Binary error diffusion: each cell is either EMPTY or ONE shape. The shape is picked
  // from the local tone (dark=square, mid=large tri, light=small tri) and the on/off choice
  // carries the error forward, so blank cells appear in every tone, even dark ones.
  const e=Float32Array.from(v), s=new Uint8Array(W*H);
  const multi=$('mode').value==='multi';
  for(let y=0;y<H;y++){const ltr=y%2===0;
    for(let i=0;i<W;i++){const x=ltr?i:W-1-i, p=y*W+x, val=e[p], d=v[p];
      let best=0;
      if(multi){let bd=1e9;for(let q=0;q<4;q++){const dd=Math.abs(val-LEVELS[q]);if(dd<bd){bd=dd;best=q}}}
      else{const sh=d>=0.5?3:d>=0.2?2:1; best=val>LEVELS[sh]/2?sh:0;}
      s[p]=best; const err=val-LEVELS[best], dx=ltr?1:-1;
      const add=(xx,yy,w)=>{if(xx>=0&&xx<W&&yy<H)e[yy*W+xx]+=err*w};
      add(x+dx,y,7/16);add(x-dx,y+1,3/16);add(x,y+1,5/16);add(x+dx,y+1,1/16);
    }}
  return s;
}
function orient(W,H,s,seed){
  const r=rng(seed), o=new Uint8Array(W*H);
  for(let p=0;p<W*H;p++)o[p]=Math.floor(r()*4);
  const contact=(x,y,sh,oo)=>{ // shared full edges with neighbours
    const m=edges(sh,oo); let c=0;
    const nb=(xx,yy)=>xx>=0&&yy>=0&&xx<W&&yy<H?edges(s[yy*W+xx],o[yy*W+xx]):0;
    if(m&1&&nb(x,y-1)&4)c++; if(m&4&&nb(x,y+1)&1)c++; if(m&8&&nb(x-1,y)&2)c++; if(m&2&&nb(x+1,y)&8)c++;
    // light penalty for "half" contacts: a filled edge meeting any non-empty neighbour reads as a seam
    if(m&1&&s[(y-1)*W+x]&&y>0)c+=0.1; if(m&4&&y<H-1&&s[(y+1)*W+x])c+=0.1;
    if(m&8&&x>0&&s[y*W+x-1])c+=0.1; if(m&2&&x<W-1&&s[y*W+x+1])c+=0.1;
    return c;
  };
  if(!$('min').checked)return o;
  for(let it=0;it<4;it++){
    for(let y=0;y<H;y++)for(let x=0;x<W;x++){const p=y*W+x,sh=s[p]; if(sh===0||sh===3)continue;
      let best=o[p],bc=contact(x,y,sh,o[p])+r()*0.01;
      for(let q=0;q<4;q++){const c=contact(x,y,sh,q)+r()*0.01;if(c<bc){bc=c;best=q}}
      o[p]=best;}
  }
  return o;
}
function polys(sh,oo){ // unit-cell polygons
  if(sh===3)return[[0,0],[1,0],[1,1],[0,1]];
  if(sh===2){const c=[[0,0],[1,0],[1,1],[0,1]][oo];const a=[[1,0],[1,1],[0,1],[0,0]][oo];const b=[[0,1],[0,0],[1,0],[1,1]][oo];return[c,a,b];}
  if(sh===1){return[[[0,0],[1,0]],[[1,0],[1,1]],[[1,1],[0,1]],[[0,1],[0,0]]][oo].concat([[.5,.5]]);}
  return null;
}
function run(){
  if(!img)return;
  [['wv','w'],['cv','c'],['bv','b']].forEach(([n,r])=>{if(document.activeElement!==$(n))$(n).value=$(r).value});
  const smp=sample(), s=dither(smp), o=orient(smp.W,smp.H,s,7);
  grid={W:smp.W,H:smp.H,s,o};
  const maxW=Math.min(1400,window.innerWidth-360), maxH=window.innerHeight-48;
  const cell=Math.max(1,Math.min(maxW/smp.W,maxH/smp.H));
  draw(ctx,cvs,cell);
}
function draw(c,canvas,cell){
  const {W,H,s,o}=grid; canvas.width=Math.round(W*cell); canvas.height=Math.round(H*cell);
  c.fillStyle='#fff';c.fillRect(0,0,canvas.width,canvas.height);c.fillStyle='#000';
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){const p=y*W+x,pl=polys(s[p],o[p]);if(!pl)continue;
    c.beginPath();pl.forEach(([u,v],i)=>{const X=(x+u)*cell,Y=(y+v)*cell;i?c.lineTo(X,Y):c.moveTo(X,Y)});c.closePath();c.fill();}
}
function exportPNG(){if(!grid)return;const px=+$('ex').value||2400,cell=px/grid.W;
  const c=document.createElement('canvas');const x=c.getContext('2d');
  const {W,H}=grid;c.width=Math.round(W*cell);c.height=Math.round(H*cell);
  x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.fillStyle='#000';
  for(let y=0;y<H;y++)for(let xx=0;xx<W;xx++){const p=y*W+xx,pl=polys(grid.s[p],grid.o[p]);if(!pl)continue;
    x.beginPath();pl.forEach(([u,v],i)=>{const X=(xx+u)*cell,Y=(y+v)*cell;i?x.lineTo(X,Y):x.moveTo(X,Y)});x.closePath();x.fill();}
  c.toBlob(b=>dl(b,'shape-dither.png'));}
function exportSVG(){if(!grid)return;const px=+$('ex').value||2400,cell=px/grid.W,{W,H}=grid;let out=[];
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){const p=y*W+x,pl=polys(grid.s[p],grid.o[p]);if(!pl)continue;
    out.push('<path d="M'+pl.map(([u,v])=>((x+u)*cell).toFixed(2)+' '+((y+v)*cell).toFixed(2)).join('L')+'Z"/>');}
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${(W*cell).toFixed(0)}" height="${(H*cell).toFixed(0)}" viewBox="0 0 ${(W*cell).toFixed(2)} ${(H*cell).toFixed(2)}"><rect width="100%" height="100%" fill="#fff"/><g fill="#000">${out.join('')}</g></svg>`;
  dl(new Blob([svg],{type:'image/svg+xml'}),'shape-dither.svg');}
function dl(b,n){const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=n;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);}

[['wv','w'],['cv','c'],['bv','b']].forEach(([n,r])=>{
  const apply=()=>{let x=parseFloat($(n).value);if(isNaN(x))return;const mn=+$(r).min,mx=+$(r).max;x=Math.round(Math.min(mx,Math.max(mn,x)));$(r).value=x;run();};
  $(n).addEventListener('change',()=>{apply();$(n).value=$(r).value});
  $(n).addEventListener('keydown',e=>{if(e.key==='Enter'){apply();$(n).value=$(r).value;$(n).blur()}});
});
['w','c','b','min','mode'].forEach(id=>$(id).addEventListener('input',run));
$('load').onclick=()=>loadURL($('url').value.trim());
$('url').addEventListener('keydown',e=>{if(e.key==='Enter')loadURL($('url').value.trim())});
$('png').onclick=exportPNG;$('svg').onclick=exportSVG;
const dr=$('drop');dr.onclick=()=>$('file').click();$('file').onchange=e=>e.target.files[0]&&loadFile(e.target.files[0]);
dr.ondragover=e=>{e.preventDefault();dr.classList.add('on')};dr.ondragleave=()=>dr.classList.remove('on');
dr.ondrop=e=>{e.preventDefault();dr.classList.remove('on');e.dataTransfer.files[0]&&loadFile(e.dataTransfer.files[0])};
window.addEventListener('resize',()=>grid&&run());
// demo image so the page isn't empty
loadURL('demo.jpg');
window.__run=run;
})();
