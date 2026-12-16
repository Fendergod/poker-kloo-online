(function(){
  const DB="".concat("https://","poker-kloo-online-default-rtdb.europe-west1.","firebasedatabase",".app/room.json");
  let UID="",MY_NAME="";
  try{UID=localStorage.getItem("pk_uid")||"";MY_NAME=(localStorage.getItem("pk_myname")||"").slice(0,7);}catch(e){}
  if(!UID){UID="u_"+Math.random().toString(36).slice(2,10);try{localStorage.setItem("pk_uid",UID);}catch(e){}}
  let slot=-1,st=null,edCell=null,rolling=false,timers=Array(),hash="",lock=false,savedNick=MY_NAME;
  try{savedNick=(localStorage.getItem("pk_nick")||MY_NAME||"").slice(0,7);}catch(e){savedNick=(MY_NAME||"").slice(0,7);}
  const defSt=()=>({grid:Array.from({length:16},()=>Array(12).fill("")),players:["ИГРОК-1","ИГРОК-2","ИГРОК-3","ИГРОК-4"],seats:[null,null,null,null],turn:0,dig:false,dice:[1,2,3,4,5],frz:[false,false,false,false,false],rc:0,rEnd:0,spd:[1,1,1,1,1],catchup:null,joinRequest:null,joinResult:null,ts:Date.now()});
  async function getR(){
    try{const r=await fetch(DB+"?t="+Date.now(),{cache:"no-store"});if(!r.ok)return null;const d=await r.json();if(!d||!Array.isArray(d.grid)){const s=defSt();await putR(s);return s;}const s=Object.assign(defSt(),d);s.grid=Array.from({length:16},(_,r)=>Array.from({length:12},(_,c)=>d.grid?.[r]?.[c]!=null?String(d.grid[r][c]):""));s.players=Array.from({length:4},(_,i)=>d.players?.[i]?String(d.players[i]).slice(0,7):"ИГРОК-"+(i+1));s.seats=Array.from({length:4},(_,i)=>d.seats?.[i]||null);s.players=Array.from({length:4},(_,i)=>s.seats[i]?String(d.players?.[i]||s.seats[i].name||("ИГРОК-"+(i+1))).slice(0,7):("ИГРОК-"+(i+1)));s.dice=Array.from({length:5},(_,i)=>Number(d.dice?.[i]||(i+1)));s.frz=Array.from({length:5},(_,i)=>Boolean(d.frz?.[i]));s.spd=Array.from({length:5},(_,i)=>Number(d.spd?.[i]||1));return s;}catch(e){return null;}
  }
  async function putR(s){lock=true;s.ts=Date.now();st=s;hash=JSON.stringify({g:s.grid,p:s.players,s:s.seats,t:s.turn,d:s.dice,f:s.frz,r:s.rc,dg:s.dig});try{await fetch(DB,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify(s)});}finally{setTimeout(()=>{lock=false;},240);}}
  const mobilePresence=/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)||((navigator.maxTouchPoints||0)>1&&Math.min(innerWidth,innerHeight)<900);
  // Allow background desktop tabs a wider heartbeat grace period.
  const isAway=seat=>Boolean(seat&&(seat.away||(seat.ping&&(Date.now()-seat.ping>(mobilePresence?6500:20000)))));
  const cntF=(g,p)=>{let c=0;for(let r=0;r<16;r++)for(let k=0;k<3;k++)if((g[r][p*3+k]||"").trim()!=="")c++;return c;};
  const nxtT=(s,cur)=>{for(let k=1;k<=4;k++){const c=(cur+k)%4,seat=s.seats[c];if((seat||cntF(s.grid,c)>0)&&cntF(s.grid,c)<48)return c;}return cur;};
  // Keep occupied seats compact: seat 1..N, with only the final seat(s) empty.
  function compactSeats(s, leaving){
    const oldSeats=s.seats.slice(), oldPlayers=s.players.slice(), oldGrid=s.grid.map(r=>r.slice());
    const currentUid=oldSeats[s.turn]?.uid||null;
    const entries=[];
    for(let i=0;i<4;i++) if(i!==leaving && oldSeats[i]) entries.push({old:i,seat:oldSeats[i],name:oldPlayers[i]||oldSeats[i].name||('ИГРОК-'+(i+1))});
    s.seats=[null,null,null,null]; s.players=['ИГРОК-1','ИГРОК-2','ИГРОК-3','ИГРОК-4'];
    s.grid=Array.from({length:16},()=>Array(12).fill(''));
    const remap={};
    entries.forEach((e,n)=>{const ni=n;remap[e.old]=ni;s.seats[ni]=e.seat;s.players[ni]=String(e.name).slice(0,7);for(let r=0;r<16;r++)for(let c=0;c<3;c++)s.grid[r][ni*3+c]=oldGrid[r][e.old*3+c]||'';});
    const newTurn=currentUid ? entries.findIndex(e=>e.seat&&e.seat.uid===currentUid) : -1;
    s.turn=newTurn>=0?newTurn:Math.min(leaving,Math.max(0,entries.length-1));
    if(s.catchup){if(s.catchup.slot===leaving)s.catchup=null;else if(remap[s.catchup.slot]!==undefined)s.catchup.slot=remap[s.catchup.slot];else s.catchup=null;}
    if(s.joinRequest){if(s.joinRequest.seat===leaving)s.joinRequest=null;else if(remap[s.joinRequest.seat]!==undefined)s.joinRequest.seat=remap[s.joinRequest.seat];}
    s.rc=0;s.frz=Array(5).fill(false);s.rEnd=0;
    return remap;
  }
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

  function dieSVG(v,fr){const p={1:[[50,50]],2:[[28,28],[72,72]],3:[[28,28],[50,50],[72,72]],4:[[28,28],[72,28],[28,72],[72,72]],5:[[28,28],[72,28],[50,50],[28,72],[72,72]],6:[[28,24],[72,24],[28,50],[72,50],[28,76],[72,76]]}[v]||[[50,50]],c=fr?"#FFD54F":"#FFF";return `<svg viewBox="0 0 100 100" style="width:100%;height:100%;display:block;"><rect x="4" y="4" width="92" height="92" rx="18" fill="${fr?"#2b2205":"#111"}" stroke="${c}" stroke-width="${fr?7:5}"/>${p.map(([x,y])=>`<circle cx="${x}" cy="${y}" r="9.5" fill="${c}"/>`).join("")}</svg>`;}
  const okSVG=dis=>`<span style="font-family:'ImpactLocal',sans-serif;font-size:inherit;color:${dis?"#666":"#FFF"};letter-spacing:1px;">ok</span>`;
  async function leaveSeat(){
    if(st&&slot>=0&&slot<=3){const s=await getR()||st;if(s.seats[slot]&&s.seats[slot].uid===UID){compactSeats(s,slot);if(!s.seats.some(Boolean))Object.assign(s,defSt());await putR(s);}}
    slot=-1;edCell=null;const d=document.getElementById("onl-dice-dock");if(d)d.style.display="none";
    if(typeof closeModal==="function")closeModal("modal-exit");if(typeof stopMusic==="function")stopMusic();if(typeof showSplash==="function")showSplash();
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
    if(!m){m=document.createElement("div");m.id="modal-onl-lobby";m.style.cssText="position:fixed;inset:0;background:rgba(0,0,0,0.88);z-index:999999;display:flex;align-items:center;justify-content:center;padding:14px;";m.innerHTML=`<div style="background:#141414;border:2.5px solid #FFD54F;border-radius:16px;padding:18px;width:100%;max-width:360px;color:#FFF;font-family:'BookmanLocal',serif;text-align:center;"><div style="color:#FFD54F;font-size:20px;font-weight:900;margin-bottom:10px;">ОНЛАЙН-СТОЛ</div><input id="onl-nick-inp" type="text" maxlength="7" autocomplete="off" autocapitalize="characters" spellcheck="false" inputmode="none" placeholder="ВАШЕ ИМЯ (ДО 7 БУКВ)" style="width:100%;box-sizing:border-box;margin-bottom:10px;padding:10px;border-radius:10px;border:2px solid #FFD54F;background:#000;color:#FFEA00;font-family:inherit;font-size:15px;font-weight:900;text-align:center;outline:none;"><div id="onl-seats" style="display:flex;flex-direction:column;gap:8px;margin-bottom:12px;"></div><div style="display:flex;gap:8px;"><button id="onl-watch" style="flex:1;padding:10px;border-radius:10px;border:1.5px solid #888;background:#222;color:#EEE;font-weight:bold;cursor:pointer;">НАБЛЮДАТЬ</button><button id="onl-back" style="padding:10px 14px;border-radius:10px;border:1.5px solid #666;background:#1a1a1a;color:#AAA;font-weight:bold;cursor:pointer;">НАЗАД</button></div></div>`;document.body.appendChild(m);document.getElementById("onl-watch").onclick=ev=>{ev.stopPropagation();slot=99;m.style.display="none";enterG();};document.getElementById("onl-back").onclick=ev=>{ev.stopPropagation();m.style.display="none";};}
    const ni=document.getElementById("onl-nick-inp");if(ni){ni.value=savedNick.slice(0,7);ni.oninput=()=>{ni.value=ni.value.slice(0,7);savedNick=ni.value;try{localStorage.setItem("pk_nick",savedNick);}catch(e){}};}
    m.style.display="flex";const list=document.getElementById("onl-seats");list.innerHTML="Подключение...";const s=await getR();if(!s){list.innerHTML="Ошибка Firebase";return;}st=s;const hasSeats=s.seats.some(Boolean),inp=hasSeats&&[0,1,2,3].some(p=>cntF(s.grid,p)>=3);list.innerHTML="";
    const progress=Math.max(0,...[0,1,2,3].map(p=>cntF(s.grid,p)));
    for(let i=0;i<4;i++){
      const seat=s.seats[i],mine=seat&&seat.uid===UID,occ=Boolean(seat&&!mine),aw=occ&&isAway(seat),b=document.createElement("button");
      b.disabled=occ;b.style.cssText=`width:100%;padding:11px;border-radius:10px;font-family:inherit;font-weight:900;font-size:14px;display:flex;justify-content:space-between;cursor:${occ?"not-allowed":"pointer"};opacity:${occ?"0.65":"1"};background:${mine?"#146c38":occ?"#2a1a1a":"#1e241b"};border:2px solid ${mine?"#FFD54F":occ?"#633":"#4CAF50"};color:${occ?"#999":"#FFF"};`;
      b.innerHTML=`<span>${seat?(s.players[i]||seat.name||("ИГРОК-"+(i+1))):"ИГРОК-"+(i+1)}</span><span style="font-size:11px;">${mine?"ВЕРНУТЬСЯ":occ?(aw?"ОТОШЁЛ":"ЗАНЯТО"):"СЕСТЬ ЗА СТОЛ"}</span>`;
      b.onclick=async ev=>{
        ev.stopPropagation();if(occ)return;
        const nm=(ni?.value||savedNick||"").trim().slice(0,7);if(!nm){alert("Введите имя (до 7 букв)");return;}
        savedNick=nm;try{localStorage.setItem("pk_nick",nm);localStorage.setItem("pk_myname",nm);}catch(e){}
        const active=s.seats.filter(x=>x&&!isAway(x));
        if(active.length&&progress>0){
          if(s.joinRequest){alert("Уже рассматривается заявка другого игрока.");return;}
          s.joinRequest={uid:UID,name:nm,seat:i,target:progress,votes:{},created:Date.now()};await putR(s);
          list.innerHTML="Заявка отправлена. Ожидайте голосования игроков за столом…";
          const poll=setInterval(async()=>{const fresh=await getR();if(!fresh)return;const seatNow=fresh.seats[i];if(seatNow&&seatNow.uid===UID){clearInterval(poll);slot=i;st=fresh;m.style.display="none";enterG();}else if(fresh.joinResult&&fresh.joinResult.uid===UID&&fresh.joinResult.at>(s.joinRequest?.created||0)){clearInterval(poll);alert("Вас не приняли. ДОЖДИТЕСЬ ОКОНЧАНИЯ ИГРЫ");openLobby();}},1000);
          return;
        }
        slot=i;s.players[i]=nm;s.seats[i]={uid:UID,name:nm,away:false,ping:Date.now()};await putR(s);m.style.display="none";enterG();
      };
      list.appendChild(b);
    }
  }
  window.openLobby=openLobby;

  function lockNames(){
    const rk=document.getElementById("turbo-ru-kbd");if(rk)rk.remove();
    document.querySelectorAll(".p-name").forEach(el=>{el.readOnly=true;el.disabled=true;el.tabIndex=-1;el.style.pointerEvents="none";el.style.cursor="default";});
  }
  let voteUi=null;
  async function castVote(choice){
    const s=await getR(); if(!s||!s.joinRequest||slot<0||slot>3||!s.seats[slot]||s.seats[slot].uid!==UID)return;
    const jr=s.joinRequest; jr.votes=jr.votes||{}; jr.votes[UID]=choice;
    const voters=s.seats.filter(Boolean);
    if(voters.some(x=>jr.votes[x.uid]===false)){s.joinResult={uid:jr.uid,status:"no",at:Date.now()};s.joinRequest=null;await putR(s);return;}
    if(voters.length&&voters.every(x=>jr.votes[x.uid]===true)){
      const q=jr.seat,target=Math.max(jr.target||0,...[0,1,2,3].map(i=>cntF(s.grid,i)));
      if(!s.seats[q]){s.players[q]=String(jr.name||("ИГРОК-"+(q+1))).slice(0,7);s.seats[q]={uid:jr.uid,name:s.players[q],away:false,ping:Date.now()};s.catchup={slot:q,target};s.turn=q;s.rc=0;s.frz=Array(5).fill(false);s.joinResult={uid:jr.uid,status:"yes",at:Date.now()};}
      s.joinRequest=null;await putR(s);return;
    }
    await putR(s);
  }
  function renderVote(s){
    const jr=s&&s.joinRequest, mine=jr&&slot>=0&&slot<4&&s.seats[slot]&&s.seats[slot].uid===UID;
    if(!mine){if(voteUi){voteUi.remove();voteUi=null;}return;}
    if(!voteUi){voteUi=document.createElement("div");voteUi.style.cssText="position:fixed;inset:0;z-index:1000001;background:rgba(0,0,0,.8);display:flex;align-items:center;justify-content:center;padding:16px;";document.body.appendChild(voteUi);}
    const v=jr.votes&&jr.votes[UID];
    voteUi.innerHTML="<div style='max-width:360px;width:100%;padding:20px;border:2px solid #FFD54F;border-radius:16px;background:#171717;color:white;text-align:center'><b style='color:#FFD54F'>ВПУСТИТЬ НОВОГО ИГРОКА?</b><p>"+String(jr.name||"Игрок").replace(/[<>]/g,"")+"</p>"+(v===true?"Вы проголосовали ДА":v===false?"Вы проголосовали НЕТ":"<button id='vote-yes'>ДА</button> <button id='vote-no'>НЕТ</button>")+"</div>";
    const y=voteUi.querySelector("#vote-yes"),n=voteUi.querySelector("#vote-no");if(y)y.onclick=()=>castVote(true);if(n)n.onclick=()=>castVote(false);
  }
  function protectClearButton(){
    if(typeof window.resetGame!=="function"||window.resetGame.__pkProtected)return;
    const original=window.resetGame;
    const guarded=function(){
      if(slot!==0){alert("Очистить партию может только главный игрок (место №1).");return;}
      getR().then(fresh=>{if(!fresh||!fresh.seats[0]||fresh.seats[0].uid!==UID){alert("Право очистки принадлежит только главному игроку.");return;}
        original.apply(this,arguments);if(st){st.grid=grid.map(row=>row.slice());st.rc=0;st.frz=Array(5).fill(false);st.catchup=null;st.turn=0;putR(st);}
      });
    };
    guarded.__pkProtected=true;window.resetGame=guarded;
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
  function dock(){
    let d=document.getElementById("onl-dice-dock");if(!d){const sg=document.getElementById("stage");if(!sg)return;d=document.createElement("div");d.id="onl-dice-dock";sg.appendChild(d);}if(!st)return;
    const isP=document.getElementById("stage")?.classList.contains("port"),myT=slot===st.turn,canOk=myT&&!rolling&&(!st.dig||(st.rc>0&&edCell!==null));
    document.querySelectorAll('.vkey[data-kind="sound"]').forEach(b=>{b.innerHTML=okSVG(!canOk);b.onclick=e=>{e.stopImmediatePropagation();passT();};});
    document.querySelectorAll('img[src*="btn_dice3"]').forEach(img=>{if(st.dig){const canR=myT&&!rolling&&st.rc<3;img.style.opacity=canR?"1":"0.4";img.onclick=e=>{e.stopImmediatePropagation();roll4s();};}else{img.style.opacity="1";img.onclick=typeof toggleRules==="function"?toggleRules:null;}});
    const pk=document.getElementById("port-kbd-overlay");if(!st.dig||(isP&&pk&&pk.style.display!=="none"&&pk.style.display!=="")||(!isP&&typeof selR!=="undefined"&&selR>=0)){d.style.display="none";return;}
    const act=isAway(st.seats[st.turn])?"ОТОШЁЛ":(st.players[st.turn]||"");
    if(isP){const bEl=document.getElementById("calc-BONUS-p0"),sR=document.getElementById("stage").getBoundingClientRect(),topPx=bEl?(bEl.getBoundingClientRect().top-sR.top)+"px":(pk?.style.top||"76%");d.style.cssText=`position:absolute;z-index:35;background:#000;border-top:2px solid #FFF;display:flex;flex-direction:column;left:0;right:0;bottom:0;top:${topPx};padding:4px 6px 6px;gap:4px;box-sizing:border-box;`;d.innerHTML=`<div style="display:flex;justify-content:space-between;font-family:'BookmanLocal',serif;font-size:13px;font-weight:900;color:${myT?"#8ce99a":"#FFD54F"};padding:0 2px;"><span>${myT?"ВАШ ХОД":"ХОДИТ: "+act}</span><span>БРОСОК: ${st.rc}/3</span></div><div style="flex:1;display:grid;grid-template-columns:repeat(5,1fr);gap:6px;align-items:center;">${st.dice.map((v,i)=>`<div class="onl-die" data-i="${i}" style="width:100%;aspect-ratio:1/1;cursor:pointer;">${dieSVG(v,st.frz[i])}</div>`).join("")}</div>`;}
    else{const rk=document.getElementById("land-right"),r=rk?.getBoundingClientRect(),sr=document.getElementById("stage").getBoundingClientRect(),canR=myT&&!rolling&&st.rc<3;d.style.cssText=`position:absolute;z-index:35;background:#141619;border:2px solid #FFD54F;display:flex;flex-direction:column;justify-content:space-between;padding:10px;left:${r?r.left-sr.left+"px":"76%"};top:${r?r.top-sr.top+"px":"0"};width:${r?r.width+"px":"24%"};height:${r?r.height+"px":"100%"};box-sizing:border-box;`;const bx=i=>`<div class="onl-die" data-i="${i}" style="width:62px;height:62px;cursor:pointer;">${dieSVG(st.dice[i],st.frz[i])}</div>`;d.innerHTML=`<div style="text-align:center;font-size:20px;font-weight:900;color:${myT?"#8ce99a":"#FFD54F"};background:#1b1f24;padding:6px;border-radius:10px;">${act}<div style="font-size:12px;color:#BBB;">БРОСОК ${st.rc}/3</div></div><div style="display:flex;flex-direction:column;align-items:center;gap:10px;"><div style="display:flex;gap:20px;">${bx(0)}${bx(1)}</div><div>${bx(2)}</div><div style="display:flex;gap:20px;">${bx(3)}${bx(4)}</div></div><div style="display:flex;gap:10px;height:58px;"><button id="onl-roll" style="flex:1;background:#1e2229;border:2px solid ${canR?"#FFD54F":"#444"};border-radius:12px;color:${canR?"#FFD54F":"#666"};font-family:'BookmanLocal',serif;font-weight:900;font-size:15px;cursor:pointer;">БРОСОК (${st.rc}/3)</button><button id="onl-done" style="width:74px;background:#18261c;border:2px solid ${canOk?"#4CAF50":"#444"};border-radius:12px;font-size:28px;cursor:pointer;">${okSVG(!canOk)}</button></div>`;}
    d.querySelectorAll(".onl-die").forEach(el=>el.onclick=async()=>{if(myT&&!rolling&&st.rc>0&&st.rc<3){const i=+el.dataset.i;st.frz[i]=!st.frz[i];dock();await putR(st);}});
    if(document.getElementById("onl-roll"))document.getElementById("onl-roll").onclick=roll4s;if(document.getElementById("onl-done"))document.getElementById("onl-done").onclick=passT;
  }

  async function roll4s(){if(!st||slot!==st.turn||rolling||st.rc>=3)return;rolling=true;const nr=st.rc+1,sp=[0,1,2,3,4].map(()=>0.55+Math.random()*1.15),fin=st.dice.map((c,i)=>(st.frz[i]&&nr>1)?c:((crypto.getRandomValues(new Uint32Array(1))[0]%6)+1));st.rEnd=Date.now()+4000;st.spd=sp;st.rc=nr;await putR(st);anim(fin,sp,async()=>{st.dice=fin;st.rEnd=0;rolling=false;await putR(st);dock();});}
  function anim(fin,sp,cb){timers.forEach(clearInterval);timers=Array();const t0=Date.now();for(let i=0;i<5;i++){if(st.frz[i]&&st.rc>1)continue;const stop=t0+Math.round(4000*(0.68+0.32*(sp[i]/1.7)));timers.push(setInterval(()=>{st.dice[i]=Date.now()>=stop?fin[i]:(Math.floor(Math.random()*6)+1);const el=document.querySelector(`.onl-die[data-i="${i}"]`);if(el)el.innerHTML=dieSVG(st.dice[i],false);},Math.max(55,Math.round(95/sp[i]))));}setTimeout(()=>{timers.forEach(clearInterval);timers=Array();if(cb)cb();},4050);}
  async function passT(){if(!st||slot!==st.turn||rolling)return;if(st.dig&&!edCell)return alert("Сначала запишите очки в свою колонку!");edCell=null;st.rc=0;st.frz=Array(5).fill(false);if(st.catchup&&st.catchup.slot===slot){if(cntF(st.grid,slot)>=st.catchup.target){st.catchup=null;st.turn=nxtT(st,slot);}else{st.turn=slot;}}else{st.turn=nxtT(st,st.turn);}if(typeof portKbdVis!=="undefined")portKbdVis=false;const pk=document.getElementById("port-kbd-overlay");if(pk)pk.style.display="none";if(typeof selR!=="undefined"){selR=-1;selC=-1;}await putR(st);syncUI(st,true);}
  function syncUI(s,f){
    if(!s)return;const aw=s.seats.map(x=>isAway(x)),h=JSON.stringify({g:s.grid,p:s.players,aw,t:s.turn,d:s.dice,f:s.frz,r:s.rc,dg:s.dig,jr:s.joinRequest,cu:s.catchup});if(!f&&h===hash)return;hash=h;
    for(let r=0;r<16;r++)for(let c=0;c<12;c++)grid[r][c]=s.grid[r][c]||"";
    for(let i=0;i<4;i++){players[i]=s.players[i]||("ИГРОК-"+(i+1));const inp=document.getElementById("pname-"+i);if(inp&&inp.value!==players[i]){inp.value=players[i];if(typeof adjustPlayerFont==="function")adjustPlayerFont(inp);}}
    if(typeof refreshAll==="function")refreshAll();lockNames();renderVote(s);
    document.querySelectorAll(".p-name").forEach((el,i)=>{const idx=i%4;if(aw[idx]){el.style.setProperty("background","#4e342e","important");el.style.setProperty("color","#FFB74D","important");}else if(idx===s.turn){el.style.setProperty("background","#146c38","important");el.style.setProperty("color","#FFF","important");}else if(!el.classList.contains("leader")){el.style.removeProperty("background");el.style.removeProperty("color");}});
    const sw=document.getElementById("sw-onl-dice"),lr=document.getElementById("lbl-dice-real"),ld=document.getElementById("lbl-dice-dig");if(sw)sw.classList.toggle("on",Boolean(s.dig));if(lr)lr.classList.toggle("act",!s.dig);if(ld)ld.classList.toggle("act",Boolean(s.dig));dock();
  }
  const pushNow=()=>{if(st&&slot>=0&&slot<=3){st.grid=grid.map(w=>w.slice());st.players=players.slice();if(st.seats[slot])st.seats[slot].ping=Date.now();putR(st);}};
  const sendAway=aw=>{if(!st||slot<0||slot>3||!st.seats[slot])return;st.seats[slot].away=aw;st.seats[slot].ping=Date.now();fetch(DB,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify(st),keepalive:true}).catch(()=>{});};
  document.addEventListener("visibilitychange",()=>{if(mobilePresence)sendAway(document.visibilityState!=="visible");});
  window.addEventListener("pagehide",()=>sendAway(true));
  setTimeout(()=>{protectClearButton();mountSw();if(typeof selectCell==="function"){const _s=selectCell;selectCell=function(r,c){if(st&&(slot===99||Math.floor(c/3)!==slot||slot!==st.turn||(edCell&&(edCell.r!==r||edCell.c!==c))))return;return _s.apply(this,arguments);};}if(typeof inputChar==="function"){const _ic=inputChar;inputChar=function(){const r=selR,c=selC,res=_ic.apply(this,arguments);if(st&&slot>=0&&slot<=3&&r>=0&&c>=0&&Math.floor(c/3)===slot&&slot===st.turn){const v=(grid[r][c]||"").trim();if(v&&v!=="-"){if(st.dig&&!okDice(r,st.dice,st.rc).includes(+v)){grid[r][c]="";if(typeof refreshAll==="function")refreshAll();return res;}edCell={r,c};}pushNow();}return res;};}if(typeof backspace==="function"){const _bk=backspace;backspace=function(){const r=selR,c=selC,res=_bk.apply(this,arguments);if(st&&slot>=0&&slot<=3&&r>=0&&c>=0){if(!(grid[r][c]||"").trim()&&edCell&&edCell.r===r&&edCell.c===c)edCell=null;pushNow();}return res;};}if(typeof sanitizeCell==="function"){const _z=sanitizeCell;sanitizeCell=function(r,c){_z.apply(this,arguments);if(!st||slot<0||slot>3)return;const v=(grid[r][c]||"").trim();if(!v){if(edCell&&edCell.r===r&&edCell.c===c)edCell=null;}else{if(st.dig&&!okDice(r,st.dice,st.rc).includes(+v)){grid[r][c]="";return;}edCell={r,c};setTimeout(()=>{if(typeof portKbdVis!=="undefined")portKbdVis=false;const pk=document.getElementById("port-kbd-overlay");if(pk)pk.style.display="none";if(typeof selR!=="undefined"){selR=-1;selC=-1;}dock();},160);}pushNow();};}},450);
  setInterval(async()=>{mountSw();if(lock||rolling||slot===-1)return;const s=await getR();if(!s)return;const pr=(st&&st.rEnd)||0;st=s;if(slot>=0&&slot<=3){const actual=s.seats.findIndex(x=>x&&x.uid===UID);if(actual>=0&&actual!==slot)slot=actual;else if(actual<0){slot=-1;}}if(slot>=0&&slot<=3&&s.seats[slot]&&s.seats[slot].uid===UID&&(!mobilePresence||document.visibilityState==="visible")&&Date.now()-(s.seats[slot].ping||0)>2500){s.seats[slot].away=false;s.seats[slot].ping=Date.now();putR(s);}if(s.rEnd>Date.now()&&s.rEnd!==pr&&slot!==s.turn){rolling=true;anim(s.dice,s.spd,()=>{rolling=false;syncUI(st,true);});}else syncUI(s,false);},900);
})();