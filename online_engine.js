(function(){
  const DB="https://poker-kloo-online-default-rtdb.europe-west1."+"firebasedatabase.app/room.json";
  const UID=localStorage.getItem("pk_uid")||("u_"+Math.random().toString(36).slice(2,10));
  localStorage.setItem("pk_uid",UID);
  let slot=-1,st=null,edCell=null,rolling=false,timers=[],hash="",lock=false;
  const defSt=()=>({grid:Array.from({length:16},()=>Array(12).fill("")),players:["ИГРОК-1","ИГРОК-2","ИГРОК-3","ИГРОК-4"],seats:[null,null,null,null],turn:0,dig:false,dice:[1,2,3,4,5],frz:[false,false,false,false,false],rc:0,rEnd:0,spd:[1,1,1,1,1]});
  async function getR(){
    try{const r=await fetch(DB+"?t="+Date.now(),{cache:"no-store"}),d=await r.json();if(!d||!d.grid){const s=defSt();await putR(s);return s;}const s=Object.assign(defSt(),d);s.grid=Array.from({length:16},(_,r)=>Array.from({length:12},(_,c)=>d.grid?.[r]?.[c]!=null?String(d.grid[r][c]):""));s.players=Array.from({length:4},(_,i)=>d.players?.[i]?String(d.players[i]):"ИГРОК-"+(i+1));s.seats=Array.from({length:4},(_,i)=>d.seats?.[i]||null);s.dice=Array.from({length:5},(_,i)=>Number(d.dice?.[i]||(i+1)));s.frz=Array.from({length:5},(_,i)=>Boolean(d.frz?.[i]));s.spd=Array.from({length:5},(_,i)=>Number(d.spd?.[i]||1));return s;}catch(e){return null;}
  }
  async function putR(s){lock=true;st=s;try{await fetch(DB,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify(s)});}finally{setTimeout(()=>lock=false,150);}}

  const filled=(g,p)=>{let c=0;for(let r=0;r<16;r++)for(let k=0;k<3;k++)if((g[r][p*3+k]||"").trim()!=="")c++;return c;};
  const nextT=(s,cur)=>{for(let i=1;i<=4;i++){const c=(cur+i)%4,st=s.seats[c];if(((st&&!st.left)||filled(s.grid,c)>0)&&filled(s.grid,c)<48)return c;}return cur;};
  function okDice(row,dice,rn){
    if(rn<=0)return Array();
    const m=rn===1?2:1,sum=dice.reduce((a,b)=>a+b,0),cnt=Array(7).fill(0);dice.forEach(d=>cnt[d]++);
    const vals=cnt.slice(1).filter(x=>x>0).sort((a,b)=>b-a),uniq=Array.from(new Set(dice)).sort((a,b)=>a-b).join(","),res=new Set([0]);
    if(row<=5)res.add((cnt[row+1]-3)*(row+1));
    else if(row===6){for(let f=1;f<=6;f++)if(cnt[f]>=2)res.add(f*2*m);}
    else if(row===7){const ps=Array();for(let f=1;f<=6;f++){if(cnt[f]>=4)ps.push(f,f);else if(cnt[f]>=2)ps.push(f);}if(ps.length>=2){ps.sort((a,b)=>b-a);res.add((ps[0]*2+ps[1]*2)*m);}}
    else if(row===8){for(let f=1;f<=6;f++)if(cnt[f]>=3)res.add(f*3*m);}
    else if(row===9){for(let f=1;f<=6;f++)if(cnt[f]>=4)res.add(f*4*m);}
    else if(row===10&&((vals[0]===3&&vals[1]===2)||vals[0]===5))res.add(sum*m);
    else if(row===11&&uniq==="1,2,3,4,5")res.add(15*m);
    else if(row===12&&uniq==="2,3,4,5,6")res.add(20*m);
    else if(row===13&&vals[0]===5)res.add((50+sum)*m);
    else if(row===14&&((typeof getCfg==="function"&&getCfg().sumAnyHand===true)||rn===1))res.add(sum*m);
    else if(row===15)res.add(sum*m);
    return Array.from(res);
  }
  const dSVG=(v,fr)=>{const p={1:[[50,50]],2:[[28,28],[72,72]],3:[[28,28],[50,50],[72,72]],4:[[28,28],[72,28],[28,72],[72,72]],5:[[28,28],[72,28],[50,50],[28,72],[72,72]],6:[[28,24],[72,24],[28,50],[72,50],[28,76],[72,76]]}[v]||[[50,50]],c=fr?"#FFD54F":"#FFF";return `<svg viewBox="0 0 100 100" style="width:100%;height:100%;display:block;"><rect x="4" y="4" width="92" height="92" rx="18" fill="${fr?"#2b2205":"#111"}" stroke="${c}" stroke-width="${fr?7:5}"/>${p.map(([x,y])=>`<circle cx="${x}" cy="${y}" r="9.5" fill="${c}"/>`).join("")}</svg>`;};
  const hSVG=(rc,dis)=>{const c=dis?"#666":"#FFD54F";return `<svg viewBox="0 0 100 100" style="width:76%;height:76%;margin:auto;display:block;"><path d="M25 58 C25 45,38 40,48 42 L68 46 C76 48,80 55,76 63 L66 78 C62 84,54 86,45 84 L30 78 C25 75,25 66,25 58 Z" fill="none" stroke="${c}" stroke-width="5"/><text x="50" y="34" text-anchor="middle" fill="${c}" font-family="BookmanLocal,serif" font-size="30" font-weight="900">${rc>=3?"✕":rc+1}</text></svg>`;};
  const tSVG=dis=>{const c=dis?"#666":"#4CAF50";return `<svg viewBox="0 0 100 100" style="width:74%;height:74%;margin:auto;display:block;"><path d="M22 48 H36 V84 H22 Z M42 48 L56 20 C59 15,66 17,65 24 L62 42 H80 C86 42,89 48,87 54 L80 78 C78 82,74 84,69 84 H42 Z" fill="none" stroke="${c}" stroke-width="5.5" stroke-linejoin="round"/></svg>`;};

  function dieSVG(v,fr){
    const p={1:[[50,50]],2:[[28,28],[72,72]],3:[[28,28],[50,50],[72,72]],
             4:[[28,28],[72,28],[28,72],[72,72]],5:[[28,28],[72,28],[50,50],[28,72],[72,72]],
             6:[[28,24],[72,24],[28,50],[72,50],[28,76],[72,76]]}[v]||[[50,50]];
    const c=fr?"#FFD54F":"#FFF";
    const dots=p.map(([x,y])=>`<circle cx="${x}" cy="${y}" r="9.5" fill="${c}"/>`).join("");
    return `<svg viewBox="0 0 100 100" style="width:100%;height:100%;display:block;"><rect x="4" y="4" width="92" height="92" rx="18" fill="${fr?"#2b2205":"#111"}" stroke="${c}" stroke-width="${fr?7:5}"/>${dots}</svg>`;
  }
  const handSVG=(rc,dis)=>`<svg viewBox="0 0 100 100" style="width:76%;height:76%;margin:auto;display:block;"><path d="M25 58 C25 45,38 40,48 42 L68 46 C76 48,80 55,76 63 L66 78 C62 84,54 86,45 84 L30 78 C25 75,25 66,25 58 Z" fill="none" stroke="${dis?"#666":"#FFD54F"}" stroke-width="5"/><text x="50" y="34" text-anchor="middle" fill="${dis?"#666":"#FFD54F"}" font-family="BookmanLocal,serif" font-size="30" font-weight="900">${rc>=3?"✕":rc+1}</text></svg>`;
  const thumbSVG=dis=>`<svg viewBox="0 0 100 100" style="width:74%;height:74%;margin:auto;display:block;"><path d="M22 48 H36 V84 H22 Z M42 48 L56 20 C59 15,66 17,65 24 L62 42 H80 C86 42,89 48,87 54 L80 78 C78 82,74 84,69 84 H42 Z" fill="none" stroke="${dis?"#666":"#4CAF50"}" stroke-width="5.5" stroke-linejoin="round"/></svg>`;

  setTimeout(()=>{mountSw();if(typeof selectCell==="function"){const _s=selectCell;selectCell=function(r,c){if(st&&(slot===99||Math.floor(c/3)!==slot||slot!==st.turn||(edCell&&(edCell.r!==r||edCell.c!==c))))return;return _s.apply(this,arguments);};}if(typeof sanitizeCell==="function"){const _z=sanitizeCell;sanitizeCell=function(r,c){_z.apply(this,arguments);if(!st||slot<0||slot>3)return;const v=(grid[r][c]||"").trim();if(!v){if(edCell&&edCell.r===r&&edCell.c===c)edCell=null;}else{if(st.dig&&!okDice(r,st.dice,st.rc).includes(+v)){grid[r][c]="";return;}edCell={r,c};setTimeout(()=>{if(typeof portKbdVis!=="undefined")portKbdVis=false;const pk=document.getElementById("port-kbd-overlay");if(pk)pk.style.display="none";if(typeof selR!=="undefined"){selR=-1;selC=-1;}dock();},160);}st.grid=grid.map(w=>w.slice());st.players=players.slice();putR(st);};}},450);
  setInterval(async()=>{mountSw();if(lock||rolling||slot===-1)return;const s=await getR();if(!s)return;const pr=(st&&st.rEnd)||0;st=s;if(s.rEnd>Date.now()&&s.rEnd!==pr&&slot!==s.turn){rolling=true;anim(s.dice,s.spd,()=>{rolling=false;syncUI(st,true);});}else syncUI(s,false);},900);
})();