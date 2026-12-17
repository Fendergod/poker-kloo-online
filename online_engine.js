(function(){
  const DB="".concat("https://","poker-kloo-online-default-rtdb.europe-west1.","firebasedatabase",".app/room.json");
  let UID="",MY_NAME="",savedNick="";
  try{UID=localStorage.getItem("pk_uid")||"";MY_NAME=(localStorage.getItem("pk_myname")||"").slice(0,7);savedNick=(localStorage.getItem("pk_nick")||MY_NAME||"").slice(0,7);}catch(e){}
  if(!UID){UID="u_"+Math.random().toString(36).slice(2,10);try{localStorage.setItem("pk_uid",UID);}catch(e){}}
  let slot=-1,st=null,edCell=null,rolling=false,timers=Array(),hash="",lock=false,fieldVisible=true,pendingWrite=Promise.resolve();
  const defSt=()=>({grid:Array.from({length:16},()=>Array(12).fill("")),players:["ИГРОК-1","ИГРОК-2","ИГРОК-3","ИГРОК-4"],seats:[null,null,null,null],turn:0,dig:false,dice:[1,2,3,4,5],frz:[false,false,false,false,false],rc:0,rEnd:0,spd:[1,1,1,1,1],diceOwner:null,ts:Date.now()});
  async function getR(){
    try{const r=await fetch(DB+"?t="+Date.now(),{cache:"no-store"});if(!r.ok)return null;const d=await r.json();if(!d||!Array.isArray(d.grid)){const s=defSt();await putR(s);return s;}const s=Object.assign(defSt(),d);s.grid=Array.from({length:16},(_,r)=>Array.from({length:12},(_,c)=>d.grid?.[r]?.[c]!=null?String(d.grid[r][c]):""));s.players=Array.from({length:4},(_,i)=>d.players?.[i]?String(d.players[i]).slice(0,7):"ИГРОК-"+(i+1));s.seats=Array.from({length:4},(_,i)=>d.seats?.[i]||null);s.dice=Array.from({length:5},(_,i)=>Number(d.dice?.[i]||(i+1)));s.frz=Array.from({length:5},(_,i)=>Boolean(d.frz?.[i]));s.spd=Array.from({length:5},(_,i)=>Number(d.spd?.[i]||1));s.diceOwner=Number.isInteger(d.diceOwner)?d.diceOwner:null;return s;}catch(e){return null;}
  }
  async function putR(s){if(s){if(Date.now()-lastFrzTs<3000&&st&&Array.isArray(st.frz))s.frz=[...st.frz];if(!Array.isArray(s.players))s.players=["ИГРОК-1","ИГРОК-2","ИГРОК-3","ИГРОК-4"];for(let i=0;i<4;i++){if(!s.seats||!s.seats[i])s.players[i]="ИГРОК-"+(i+1);}}lock=true;s.ts=Date.now();st=s;hash=JSON.stringify({g:s.grid,p:s.players,s:s.seats,t:s.turn,d:s.dice,f:s.frz,r:s.rc,dg:s.dig});try{await fetch(DB,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify(s)});}finally{setTimeout(()=>{lock=false;},240);}}
  const isAway=seat=>Boolean(seat&&(seat.away||(seat.ping&&(Date.now()-seat.ping>6500))));
  const cntF=(g,p)=>{let c=0;for(let r=0;r<16;r++)for(let k=0;k<3;k++)if((g[r][p*3+k]||"").trim()!=="")c++;return c;};
  const nxtT=(s,cur)=>{for(let k=1;k<=4;k++){const c=(cur+k)%4,seat=s.seats[c];if((seat||cntF(s.grid,c)>0)&&cntF(s.grid,c)<48)return c;}return cur;};
  function okDice(row,dice,rn){
    if(rn<=0)return Array();const m=rn===1?2:1,sum=dice.reduce((a,b)=>a+b,0),cnt=Array(7).fill(0);dice.forEach(d=>cnt[d]++);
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
    else if(row===14&&((typeof getCfg==="function"&&getCfg().sumAnyHand===true)||rn===1))res.add(sum);
    else if(row===15)res.add(sum);
    return Array.from(res);
  }

  function dieSVG(v,fr,foreign=false){const p={1:[[50,50]],2:[[28,28],[72,72]],3:[[28,28],[50,50],[72,72]],4:[[28,28],[72,28],[28,72],[72,72]],5:[[28,28],[72,28],[50,50],[28,72],[72,72]],6:[[28,24],[72,24],[28,50],[72,50],[28,76],[72,76]]}[v]||[[50,50]],c=fr?"#FFD54F":(foreign?"#FF5252":"#FFF"),bg=fr?"#2b2205":(foreign?"#5B0000":"#111");return `<svg viewBox="0 0 100 100" style="width:100%;height:100%;display:block;"><rect x="4" y="4" width="92" height="92" rx="18" fill="${bg}" stroke="${c}" stroke-width="${fr?7:5}"/>${p.map(([x,y])=>`<circle cx="${x}" cy="${y}" r="9.5" fill="${c}"/>`).join("")}</svg>`;}
  const okSVG=dis=>`<span style="font-family:'ImpactLocal',sans-serif;font-size:inherit;color:${dis?"#666":"#FFF"};letter-spacing:1px;">ok</span>`;
  async function leaveSeat(){
    if(st&&slot>=0&&slot<=3){
      const s=await getR()||st,leaving=slot,oldTurn=s.turn;
      if(s.seats[leaving]&&s.seats[leaving].uid===UID){
        s.seats.splice(leaving,1);s.seats.push(null);
        s.players.splice(leaving,1);s.players.push("ИГРОК-"+(s.players.length+1));
        for(let r=0;r<16;r++){
          const cols=s.grid[r].slice();
          for(let c=leaving*3;c<9;c++)s.grid[r][c]=cols[c+3]||"";
          for(let c=9;c<12;c++)s.grid[r][c]="";
        }
        if(!s.seats.some(Boolean)){Object.assign(s,defSt());}
        else if(oldTurn===leaving){s.turn=nxtT(s,(leaving+3)%4);s.rc=0;s.frz=Array(5).fill(false);s.rEnd=0;}
        else{s.turn=oldTurn>leaving?oldTurn-1:oldTurn;}
        await putR(s);
      }
    }
    slot=-1;edCell=null;const d=document.getElementById("onl-dice-dock");if(d)d.style.display="none";
    if(typeof closeModal==="function")closeModal("modal-exit");if(typeof stopMusic==="function")stopMusic();if(typeof showSplash==="function")showSplash();
  }
  async function claimSeat(index,name){
    for(let attempt=0;attempt<5;attempt++){
      const rr=await fetch(DB+"?t="+Date.now(),{cache:"no-store",headers:{"X-Firebase-ETag":"true"}});
      if(!rr.ok)throw new Error("Firebase read failed");
      const etag=rr.headers.get("ETag"),raw=await rr.json();
      raw.seats=Array.isArray(raw.seats)?raw.seats:[null,null,null,null];
      raw.players=Array.isArray(raw.players)?raw.players:["ИГРОК-1","ИГРОК-2","ИГРОК-3","ИГРОК-4"];
      const existing=raw.seats.findIndex(x=>x&&x.uid===UID);
      const target=existing>=0?existing:index;
      if(raw.seats[target]&&raw.seats[target].uid!==UID)return {ok:false,occupied:true};
      raw.players[target]=name||raw.players[target]||("ИГРОК-"+(target+1));
      raw.seats[target]={uid:UID,name:raw.players[target],away:false,ping:Date.now()};
      const wr=await fetch(DB,{method:"PUT",headers:{"Content-Type":"application/json","If-Match":etag||"null_etag"},body:JSON.stringify(raw)});
      if(wr.status===412)continue;
      if(!wr.ok)throw new Error("Firebase write failed");
      return {ok:true,state:raw,slot:target};
    }
    return {ok:false,occupied:true};
  }
  function mountLeaveBtn(){
    const box=document.querySelector("#modal-exit .modal-box"),gr=box?.querySelector("div[style*='grid-template-columns']");if(!box||!gr||document.getElementById("btn-leave-table"))return;
    const btns=Array.from(gr.querySelectorAll("button"));if(btns.length<4)return;
    const b=document.createElement("button");b.id="btn-leave-table";b.className="m-btn";b.textContent="ПОКИНУТЬ СТОЛ";
    b.style.cssText="grid-column:1/-1;background:linear-gradient(180deg,#FFD54F 0%,#FFA000 55%,#FF8F00 100%);color:#1A1000;border:2px solid #FFF8E1;font-weight:900;letter-spacing:0.6px;box-shadow:0 3px 10px rgba(255,160,0,0.45);";
    b.onclick=leaveSeat;gr.insertBefore(b,btns[2]);
  }
  async function openLobby(){
    let m=document.getElementById("modal-onl-lobby");
    if(!m){m=document.createElement("div");m.id="modal-onl-lobby";m.style.cssText="position:fixed;inset:0;background:rgba(0,0,0,0.88);z-index:999999;display:flex;align-items:center;justify-content:center;padding:14px;";m.innerHTML=`<div style="background:#141414;border:2.5px solid #FFD54F;border-radius:16px;padding:18px;width:100%;max-width:360px;color:#FFF;font-family:'BookmanLocal',serif;text-align:center;"><div style="color:#FFD54F;font-size:20px;font-weight:900;margin-bottom:10px;">ОНЛАЙН-СТОЛ</div><input id="onl-nick-inp" type="text" maxlength="7" placeholder="ВАШЕ ИМЯ (ДО 7 БУКВ)" style="width:100%;box-sizing:border-box;margin-bottom:10px;padding:10px;border-radius:10px;border:2px solid #FFD54F;background:#000;color:#FFEA00;font-family:inherit;font-size:15px;font-weight:900;text-align:center;outline:none;"><div id="onl-seats" style="display:flex;flex-direction:column;gap:8px;margin-bottom:12px;"></div><div style="display:flex;gap:8px;"><button id="onl-watch" style="flex:1;padding:10px;border-radius:10px;border:1.5px solid #888;background:#222;color:#EEE;font-weight:bold;cursor:pointer;">НАБЛЮДАТЬ</button><button id="onl-back" style="padding:10px 14px;border-radius:10px;border:1.5px solid #666;background:#1a1a1a;color:#AAA;font-weight:bold;cursor:pointer;">НАЗАД</button></div></div>`;document.body.appendChild(m);document.getElementById("onl-watch").onclick=ev=>{ev.stopPropagation();slot=99;m.style.display="none";enterG();};document.getElementById("onl-back").onclick=ev=>{ev.stopPropagation();m.style.display="none";};}
    const ni=document.getElementById("onl-nick-inp");if(ni){ni.value=savedNick;ni.oninput=()=>{ni.value=ni.value.slice(0,7);savedNick=ni.value;try{localStorage.setItem("pk_nick",savedNick);}catch(e){}};}
    m.style.display="flex";const list=document.getElementById("onl-seats");list.innerHTML="Подключение...";const s=await getR();if(!s){list.innerHTML="Ошибка Firebase";return;}st=s;const hasSeats=s.seats.some(Boolean);list.innerHTML="";
    for(let i=0;i<4;i++){const seat=s.seats[i],mine=seat&&seat.uid===UID,occ=Boolean(seat&&!mine),lock=false,aw=occ&&isAway(seat),b=document.createElement("button");b.disabled=occ;b.style.cssText=`width:100%;padding:11px;border-radius:10px;font-family:inherit;font-weight:900;font-size:14px;display:flex;justify-content:space-between;cursor:${occ||lock?"not-allowed":"pointer"};opacity:${occ||lock?"0.65":"1"};background:${mine?"#146c38":occ?"#2a1a1a":"#1e241b"};border:2px solid ${mine?"#FFD54F":occ?"#633":lock?"#444":"#4CAF50"};color:${lock||occ?"#999":"#FFF"};`;b.innerHTML=`<span>${aw?"ОТОШЁЛ":s.players[i]}</span><span style="font-size:11px;">${mine?"ВЕРНУТЬСЯ":aw?"ОТОШЁЛ":occ?"ЗАНЯТО":lock?"ИДЁТ ИГРА":"СЕСТЬ"}</span>`;b.onclick=async ev=>{ev.stopPropagation();if(occ||lock)return;const nm=(ni?.value||savedNick||"").trim().slice(0,7);if(nm){savedNick=nm;try{localStorage.setItem("pk_nick",nm);}catch(e){}}b.disabled=true;b.textContent="ПОДКЛЮЧЕНИЕ...";try{const claim=await claimSeat(i,nm);if(!claim.ok){b.disabled=false;await openLobby();return;}slot=claim.slot;st=claim.state;try{localStorage.setItem("pk_myname",st.players[slot]);localStorage.setItem("pk_nick",st.players[slot]);}catch(e){}m.style.display="none";enterG();}catch(err){b.disabled=false;b.textContent="ОШИБКА СВЯЗИ";}};list.appendChild(b);}
  }
  window.openLobby=openLobby;

  function lockNames(){
    document.querySelectorAll(".p-name").forEach(el=>{el.readOnly=true;el.disabled=true;el.tabIndex=-1;el.style.pointerEvents="none";el.style.cursor="default";});
  }
  function enterG(){if(typeof closeSplash==="function"){try{closeSplash();}catch(e){}}const sp=document.getElementById("splash");if(sp)sp.style.display="none";const rt=document.getElementById("root");if(rt)rt.style.display="block";if(typeof splashVisible!=="undefined")splashVisible=false;try{if(typeof buildUI==="function"&&!document.querySelector(".p-name"))buildUI();}catch(e){}try{if(typeof fitStage==="function")fitStage();}catch(e){}lockNames();syncUI(st,true);}
  function mountExitLeave(){
    const ex=document.querySelector("#modal-exit .modal-box"),gr=ex?.querySelector("div[style*='grid-template-columns']");if(!ex||!gr||document.getElementById("btn-leave-table"))return;
    const btns=Array.from(gr.querySelectorAll("button"));if(btns.length<4)return;
    gr.innerHTML="";gr.style.display="flex";gr.style.flexDirection="column";gr.style.gap="10px";
    const r1=document.createElement("div");r1.style.cssText="display:grid;grid-template-columns:1fr 1fr;gap:12px;";r1.append(btns[0],btns[1]);
    const mid=document.createElement("button");mid.id="btn-leave-table";mid.className="m-btn";mid.textContent="ПОКИНУТЬ СТОЛ";
    mid.style.cssText="width:100%;background:linear-gradient(180deg,#FFD54F 0%,#FF8F00 100%);color:#1a1000;border:2px solid #FFF8E1;font-weight:900;letter-spacing:1px;box-shadow:0 0 14px rgba(255,179,0,0.55);";
    mid.onclick=leaveSeat;
    const r2=document.createElement("div");r2.style.cssText="display:grid;grid-template-columns:1fr 1fr;gap:12px;";r2.append(btns[2],btns[3]);
    gr.append(r1,mid,r2);
  }
  function mountSw(){
    mountExitLeave();lockNames();const sh=document.getElementById("splash-hint");if(sh&&sh.innerHTML.includes("ВХОДА В ИГРУ"))sh.innerHTML=sh.innerHTML.replace("ВХОДА В ИГРУ","ВХОДА В ОНЛАЙН");
    const box=document.querySelector("#modal-settings .modal-box"),btn=box?.querySelector("button[onclick*='openLeaders']");if(!box||!btn||document.getElementById("sw-onl-dice"))return;
    const rw=document.createElement("div");rw.className="t-row";rw.innerHTML=`<div id="lbl-dice-real" class="t-lbl left act" style="font-family:'BookmanLocal',serif;font-size:13px;font-weight:900;line-height:1.2;">РЕАЛЬНЫЕ<br>КУБИКИ</div><div id="sw-onl-dice" class="t-sw"><div class="t-knob"></div></div><div id="lbl-dice-dig" class="t-lbl right" style="font-family:'BookmanLocal',serif;font-size:13px;font-weight:900;line-height:1.2;">ЦИФРОВЫЕ<br>КУБИКИ</div>`;
    box.insertBefore(rw,btn);document.getElementById("sw-onl-dice").onclick=async()=>{if(!st)st=await getR()||defSt();st.dig=!st.dig;st.rc=0;st.frz=Array(5).fill(false);await putR(st);syncUI(st,true);};
  }
  let lastFrzTs=0;
  if(typeof window.svgIcon==="function"&&!window.svgIcon._onlPatched){const _si=window.svgIcon;window.svgIcon=function(k){if(k==="sound"){const myT=st&&slot===st.turn,canOk=myT&&!rolling&&(!st.dig||st.rc>0);if(st&&st.dig)return `<img src="icons/port_kbd.png" style="max-width:86%;max-height:86%;object-fit:contain;pointer-events:none;">`;return okSVG(!canOk);}return _si.apply(this,arguments);};window.svgIcon._onlPatched=true;}
  function dock(){
    let d=document.getElementById("onl-dice-dock");if(!d){const sg=document.getElementById("stage");if(!sg)return;d=document.createElement("div");d.id="onl-dice-dock";sg.appendChild(d);}if(!st)return;
    const isP=document.getElementById("stage")?.classList.contains("port"),lp=document.getElementById("land-pad"),pk=document.getElementById("port-kbd-overlay");
    const myT=slot===st.turn,foreign=(!myT)||(st.dig&&st.rc===0&&!rolling),canOk=myT&&!rolling&&(!st.dig||st.rc>0);
    document.querySelectorAll('.vkey[data-kind="sound"]').forEach(b=>{
      if(st.dig){b.dataset.kbdControl="1";b.innerHTML=`<img src="icons/port_kbd.png" style="max-width:86%;max-height:86%;object-fit:contain;pointer-events:none;">`;b.onclick=null;}
      else{delete b.dataset.kbdControl;b.innerHTML=okSVG(!canOk);b.onclick=e=>{e.stopImmediatePropagation();passT();};}
    });
    document.querySelectorAll('img[src*="btn_dice3"]').forEach(img=>{img.removeAttribute("onclick");if(st.dig){const canR=myT&&!rolling&&st.rc<3;img.style.opacity=canR?"1":"0.4";img.onclick=e=>{e.preventDefault();e.stopImmediatePropagation();roll4s();};}else{img.style.opacity="1";img.onclick=typeof toggleRules==="function"?toggleRules:null;}});
    if(!fieldVisible){d.style.display="none";if(!isP&&lp)lp.style.display="none";if(isP&&pk)pk.style.display="none";return;}
    if(!st.dig||(isP&&pk&&pk.style.display!=="none"&&pk.style.display!=="")||(!isP&&window.landKbdOpen)){if(!isP&&lp)lp.style.display="grid";d.style.display="none";return;}
    if(!isP&&lp)lp.style.display="none";
    const act=st.players[st.turn]||("ИГРОК-"+(st.turn+1));
    if(isP){const bEl=document.getElementById("calc-BONUS-p0"),sR=document.getElementById("stage").getBoundingClientRect(),topPx=bEl?(bEl.getBoundingClientRect().top-sR.top)+"px":(pk?.style.top||"76%");d.style.cssText=`position:absolute;z-index:35;background:#000;border-top:2px solid #FFF;display:flex;flex-direction:column;left:0;right:0;bottom:0;top:${topPx};padding:4px 6px 6px;gap:4px;box-sizing:border-box;`;d.innerHTML=`<div style="display:flex;justify-content:space-between;font-family:'BookmanLocal',serif;font-size:13px;font-weight:900;color:${myT?"#8ce99a":"#FFD54F"};padding:0 2px;"><span>${myT?"ВАШ ХОД":"ХОДИТ: "+act}</span><span>БРОСОК: ${st.rc}/3</span></div><div style="flex:1;display:grid;grid-template-columns:repeat(5,1fr);gap:6px;align-items:center;">${st.dice.map((v,i)=>`<div class="onl-die" data-i="${i}" style="width:100%;aspect-ratio:1/1;cursor:pointer;">${dieSVG(v,st.frz[i],foreign)}</div>`).join("")}</div>`;}
    else{const rk=document.getElementById("land-right"),r=rk?.getBoundingClientRect(),sr=document.getElementById("stage").getBoundingClientRect(),pw=r?r.width:window.innerWidth*0.24,ph=r?r.height:window.innerHeight,midH=ph*(170/232),gap=6,sz=Math.max(54,Math.floor(Math.min((pw-gap*3)/2,(midH-gap*4)/3))),rkImg=st.rc>=3?"icons/ruka3.png":(st.rc===2?"icons/ruka2.png":(st.rc===1?"icons/ruka1.png":"icons/ruka0.png"));d.style.cssText=`position:absolute;z-index:35;background:#3E4147;border:1px solid #000;display:grid;grid-template-rows:22fr 170fr 40fr;left:${r?r.left-sr.left+"px":"76%"};top:${r?r.top-sr.top+"px":"0"};width:${pw+"px"};height:${ph+"px"};box-sizing:border-box;overflow:hidden;`;const bx=i=>`<div class="onl-die" data-i="${i}" style="width:${sz}px;height:${sz}px;cursor:pointer;flex-shrink:0;">${dieSVG(st.dice[i],st.frz[i],foreign)}</div>`;d.innerHTML=`<div style="display:flex;align-items:center;justify-content:center;border-bottom:2px solid #000;font-family:'BookmanLocal',serif;font-size:clamp(24px,4.8vh,48px);font-weight:900;color:#FFF;padding:0 6px;line-height:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${act}</div><div style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${gap}px;"><div style="display:flex;gap:${gap}px;">${bx(0)}${bx(1)}</div><div>${bx(2)}</div><div style="display:flex;gap:${gap}px;">${bx(3)}${bx(4)}</div></div><div style="display:grid;grid-template-columns:repeat(3,1fr);gap:2px;background:#000;border-top:2px solid #000;min-height:0;"><div id="onl-roll-ind" style="background:#3E4147;display:flex;align-items:center;justify-content:center;padding:3px;pointer-events:none;"><img src="${rkImg}" style="max-width:92%;max-height:92%;object-fit:contain;"></div><button id="onl-kbd" data-kbd-control="1" style="background:#3E4147;border:none;padding:3px;display:flex;align-items:center;justify-content:center;cursor:pointer;"><img src="icons/port_kbd.png" style="max-width:92%;max-height:92%;object-fit:contain;"></button><button id="onl-done" style="background:#3E4147;border:none;padding:3px;display:flex;align-items:center;justify-content:center;cursor:${canOk?"pointer":"default"};opacity:${canOk?"1":"0.45"};"><img src="icons/ruka-like.png" style="max-width:92%;max-height:92%;object-fit:contain;"></button></div>`;}
    d.querySelectorAll(".onl-die").forEach(el=>el.onpointerdown=async e=>{e.preventDefault();e.stopPropagation();if(myT&&!rolling&&st.rc>0&&st.rc<3){const i=+el.dataset.i;st.frz[i]=!st.frz[i];lastFrzTs=Date.now();lock=true;dock();try{await fetch(BASE+"/frz.json",{method:"PUT",body:JSON.stringify(st.frz)});}catch(err){}pendingWrite=putR(st).catch(()=>{});setTimeout(()=>{lock=false;},1500);}});
    if(document.getElementById("onl-roll"))document.getElementById("onl-roll").onclick=roll4s;if(document.getElementById("onl-done"))document.getElementById("onl-done").onclick=passT;
  }

  async function roll4s(){if(!st||slot!==st.turn||rolling||st.rc>=3)return;rolling=true;const nr=st.rc+1,sp=[0,1,2,3,4].map(()=>0.55+Math.random()*1.15),fin=st.dice.map((c,i)=>(st.frz[i]&&nr>1)?c:((crypto.getRandomValues(new Uint32Array(1))[0]%6)+1));st.rEnd=Date.now()+4000;st.spd=sp;st.rc=nr;await putR(st);anim(fin,sp,async()=>{st.dice=fin;st.diceOwner=slot;st.rEnd=0;rolling=false;await putR(st);dock();});}
  function anim(fin,sp,cb){timers.forEach(clearInterval);timers=Array();const t0=Date.now();for(let i=0;i<5;i++){if(st.frz[i]&&st.rc>1)continue;const stop=t0+Math.round(4000*(0.68+0.32*(sp[i]/1.7)));timers.push(setInterval(()=>{st.dice[i]=Date.now()>=stop?fin[i]:(Math.floor(Math.random()*6)+1);const el=document.querySelector(`.onl-die[data-i="${i}"]`);if(el)el.innerHTML=dieSVG(st.dice[i],false);},Math.max(55,Math.round(95/sp[i]))));}setTimeout(()=>{timers.forEach(clearInterval);timers=Array();if(cb)cb();},4050);}
  async function passT(){
    if(!st||slot<0||slot>3||rolling)return;
    if(st.dig&&!edCell)return alert("Сначала запишите очки в свою колонку!");
    try{await pendingWrite;}catch(e){}
    let committed=false,latest=null;
    for(let attempt=0;attempt<5&&!committed;attempt++){
      const rr=await fetch(DB+"?t="+Date.now(),{cache:"no-store",headers:{"X-Firebase-ETag":"true"}});
      if(!rr.ok)throw new Error("Firebase read failed");
      const etag=rr.headers.get("ETag"),raw=await rr.json();
      if(!raw||raw.turn!==slot||!raw.seats||raw.seats[slot]?.uid!==UID){latest=raw;break;}
      if(st.dig&&edCell){const saved=String(raw.grid?.[edCell.r]?.[edCell.c]??"").trim();if(!saved){latest=raw;break;}}
      const next=Object.assign(defSt(),raw);next.grid=Array.from({length:16},(_,r)=>Array.from({length:12},(_,c)=>raw.grid?.[r]?.[c]!=null?String(raw.grid[r][c]):""));
      next.turn=nxtT(next,slot);next.rc=0;next.frz=Array(5).fill(false);next.rEnd=0;
      const wr=await fetch(DB,{method:"PUT",headers:{"Content-Type":"application/json","If-Match":etag||"null_etag"},body:JSON.stringify(next)});
      if(wr.status===412)continue;
      if(!wr.ok)throw new Error("Firebase write failed");
      latest=next;committed=true;
    }
    if(!committed){if(latest){st=Object.assign(defSt(),latest);syncUI(st,true);}return;}
    edCell=null;st=latest;
    window.landKbdOpen=false;if(typeof portKbdVis!=="undefined")portKbdVis=false;const pk=document.getElementById("port-kbd-overlay");if(pk)pk.style.display="none";
    if(typeof selR!=="undefined"){selR=-1;selC=-1;}dock();syncUI(st,true);
  }
  function syncUI(s,f){
    if(!s)return;const aw=s.seats.map(x=>isAway(x)),h=JSON.stringify({g:s.grid,p:s.players,aw,t:s.turn,d:s.dice,f:s.frz,r:s.rc,dg:s.dig});if(!f&&h===hash)return;hash=h;
    for(let r=0;r<16;r++)for(let c=0;c<12;c++)grid[r][c]=s.grid[r][c]||"";
    for(let i=0;i<4;i++){players[i]=s.players[i]||("ИГРОК-"+(i+1));const disp=aw[i]?"ОТОШЁЛ":players[i],inp=document.getElementById("pname-"+i);if(inp&&inp.value!==disp){inp.value=disp;if(typeof adjustPlayerFont==="function")adjustPlayerFont(inp);}}
    if(typeof refreshAll==="function")refreshAll();lockNames();
    document.querySelectorAll(".p-name").forEach((el,i)=>{const idx=i%4;if(aw[idx]){el.style.setProperty("background","#4e342e","important");el.style.setProperty("color","#FFB74D","important");}else if(idx===s.turn){el.style.setProperty("background","#146c38","important");el.style.setProperty("color","#FFF","important");}else if(!el.classList.contains("leader")){el.style.removeProperty("background");el.style.removeProperty("color");}});
    const sw=document.getElementById("sw-onl-dice"),lr=document.getElementById("lbl-dice-real"),ld=document.getElementById("lbl-dice-dig");if(sw)sw.classList.toggle("on",Boolean(s.dig));if(lr)lr.classList.toggle("act",!s.dig);if(ld)ld.classList.toggle("act",Boolean(s.dig));dock();
  }
  const pushNow=()=>{if(st&&slot>=0&&slot<=3){st.grid=grid.map(w=>w.slice());st.players=players.slice();if(st.seats[slot])st.seats[slot].ping=Date.now();pendingWrite=putR(st).catch(()=>{});}};
  const sendAway=aw=>{if(!st||slot<0||slot>3||!st.seats[slot])return;st.seats[slot].away=aw;st.seats[slot].ping=Date.now();fetch(DB,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify(st),keepalive:true}).catch(()=>{});};
  document.addEventListener("visibilitychange",()=>sendAway(document.visibilityState!=="visible"));
  window.addEventListener("pagehide",()=>sendAway(true));
  setTimeout(()=>{mountSw();if(typeof selectCell==="function"){const _s=selectCell;selectCell=function(r,c){if(st&&(slot===99||Math.floor(c/3)!==slot||slot!==st.turn))return;if(st&&(!edCell||edCell.r!==r||edCell.c!==c)&&grid[r][c].trim()!=="")return;return _s.apply(this,arguments);};}if(typeof inputChar==="function"){const _ic=inputChar;inputChar=function(){const r=selR,c=selC,res=_ic.apply(this,arguments);if(st&&slot>=0&&slot<=3&&r>=0&&c>=0&&Math.floor(c/3)===slot&&slot===st.turn){const v=(grid[r][c]||"").trim();if(v&&v!=="-"){if(st.dig&&!okDice(r,st.dice,st.rc).includes(+v)){grid[r][c]="";if(typeof refreshAll==="function")refreshAll();return res;}edCell={r,c};}pushNow();}return res;};}if(typeof backspace==="function"){const _bk=backspace;backspace=function(){const r=selR,c=selC,res=_bk.apply(this,arguments);if(st&&slot>=0&&slot<=3&&r>=0&&c>=0){if(!(grid[r][c]||"").trim()&&edCell&&edCell.r===r&&edCell.c===c)edCell=null;pushNow();}return res;};}if(typeof sanitizeCell==="function"){const _z=sanitizeCell;sanitizeCell=function(r,c){_z.apply(this,arguments);if(!st||slot<0||slot>3)return;const v=(grid[r][c]||"").trim();if(!v){if(edCell&&edCell.r===r&&edCell.c===c)edCell=null;}else{if(st.dig&&!okDice(r,st.dice,st.rc).includes(+v)){grid[r][c]="";return;}edCell={r,c};setTimeout(()=>{window.landKbdOpen=false;if(typeof portKbdVis!=="undefined")portKbdVis=false;const pk=document.getElementById("port-kbd-overlay");if(pk)pk.style.display="none";if(typeof selR!=="undefined"){selR=-1;selC=-1;}dock();},160);}pushNow();};}},450);
  function renderLocalVisibility(){
    const isP=document.getElementById("stage")?.classList.contains("port");
    if(isP){const k=document.getElementById("port-kbd-overlay");if(k)k.style.display=(fieldVisible&&typeof portKbdVis!=="undefined"&&portKbdVis)?"grid":"none";const b=document.getElementById("port-kbd-btn");if(b)b.classList.remove("locked");}
    dock();
  }
  function localSingleTap(){
    const isP=document.getElementById("stage")?.classList.contains("port");
    if(!isP){window.landKbdOpen=!window.landKbdOpen;renderLocalVisibility();return;}
    if(!fieldVisible||typeof portKbdVis==="undefined")return;
    portKbdVis=!portKbdVis;if(typeof portKbdLock!=="undefined")portKbdLock=false;
    renderLocalVisibility();if(portKbdVis&&typeof fitStage==="function")fitStage();
  }
  function localDoubleTap(){
    const isP=document.getElementById("stage")?.classList.contains("port");
    if(!isP)return;
    window.landKbdOpen=false;if(typeof portKbdVis!=="undefined")portKbdVis=false;if(typeof portKbdLock!=="undefined")portKbdLock=false;
    fieldVisible=!fieldVisible;renderLocalVisibility();
  }
  function installLocalButton(){
    let tapTimer=null,lastFire=0;
    const stripBtn=()=>{const b=document.getElementById("port-kbd-btn");if(b){b.removeAttribute("onclick");b.removeAttribute("ondblclick");b.classList.remove("locked");}};
    stripBtn();setInterval(stripBtn,500);
    document.addEventListener("pointerup",ev=>{
      const el=ev.target?.closest?.("#port-kbd-btn,#onl-kbd,[data-kbd-control='1']");if(!el)return;
      ev.preventDefault();ev.stopPropagation();ev.stopImmediatePropagation();
      const isP=document.getElementById("stage")?.classList.contains("port");
      if(!isP){localSingleTap();return;}
      const now=Date.now();
      if(now-lastFire<360){if(tapTimer)clearTimeout(tapTimer);tapTimer=null;lastFire=0;localDoubleTap();return;}
      lastFire=now;tapTimer=setTimeout(()=>{tapTimer=null;localSingleTap();},370);
    },true);
    document.addEventListener("click",ev=>{
      const el=ev.target?.closest?.("#port-kbd-btn,#onl-kbd,[data-kbd-control='1']");if(!el)return;
      ev.preventDefault();ev.stopPropagation();ev.stopImmediatePropagation();
    },true);
    document.addEventListener("click",ev=>{
      const d3=ev.target?.closest?.('img[src*="btn_dice3"]');if(!d3||!st||!st.dig)return;
      ev.preventDefault();ev.stopPropagation();ev.stopImmediatePropagation();roll4s();
    },true);
  }
  installLocalButton();
  setInterval(async()=>{mountSw();if(lock||rolling||slot===-1)return;const s=await getR();if(!s)return;const pr=(st&&st.rEnd)||0;st=s;if(slot>=0&&slot<=3&&s.seats[slot]&&s.seats[slot].uid===UID&&document.visibilityState==="visible"&&Date.now()-(s.seats[slot].ping||0)>2500){s.seats[slot].away=false;s.seats[slot].ping=Date.now();putR(s);}if(s.rEnd>Date.now()&&s.rEnd!==pr&&slot!==s.turn){rolling=true;anim(s.dice,s.spd,()=>{rolling=false;syncUI(st,true);});}else syncUI(s,false);},900);
})();