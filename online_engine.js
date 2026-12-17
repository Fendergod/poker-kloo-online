(function(){
  const DB="".concat("https://","poker-kloo-online-default-rtdb.europe-west1.","firebasedatabase",".app/room.json");
  let UID="",MY_NAME="";
  try{UID=localStorage.getItem("pk_uid")||"";MY_NAME=(localStorage.getItem("pk_myname")||"").slice(0,7);}catch(e){}
  if(!UID){UID="u_"+Math.random().toString(36).slice(2,10);try{localStorage.setItem("pk_uid",UID);}catch(e){}}
  let slot=-1,st=null,edCell=null,rolling=false,timers=Array(),hash="",lock=false,savedNick=MY_NAME,selectedSeat=-1,localFieldHidden=false,lastLocalTurn=null,portTapTimer=null,cellTapTimer=null;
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
  function expiredSeatIndex(s,now=Date.now()){
    for(let i=0;i<4;i++){const q=s.seats[i];if(!q)continue;const since=q.awayAt||(q.ping&&now-q.ping>=60000?q.ping:0);if(since&&now-since>=60000)return i;}
    return -1;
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
  const okSVG=dis=>`<span style="font-family:'ImpactLocal',sans-serif;font-size:inherit;color:${dis?"#666":"#FFF"};letter-spacing:1px;">OK</span>`;
  const likeSVG=dis=>`<svg viewBox="0 0 64 64" width="42" height="42" aria-label="Подтвердить ход"><path d="M22 28 31 8c2-5 9-3 9 2v13h13c6 0 9 5 7 10l-6 21c-1 4-4 6-8 6H22z" fill="${dis?"#666":"#FFF"}" stroke="#111" stroke-width="3" stroke-linejoin="round"/><rect x="5" y="27" width="15" height="31" rx="3" fill="${dis?"#666":"#FFF"}" stroke="#111" stroke-width="3"/></svg>`;
  async function leaveSeat(){
    if(st&&slot>=0&&slot<=3){const s=await getR()||st;if(s.seats[slot]&&s.seats[slot].uid===UID){compactSeats(s,slot);if(!s.seats.some(Boolean))Object.assign(s,defSt());await putR(s);}}
    slot=-1;edCell=null;try{localStorage.removeItem("pk_active_seat");}catch(e){}const d=document.getElementById("onl-dice-dock");if(d)d.style.display="none";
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
    if(!m){
      m=document.createElement("div");m.id="modal-onl-lobby";
      m.style.cssText="position:fixed;inset:0;background:rgba(0,0,0,0.88);z-index:999999;display:flex;align-items:center;justify-content:center;padding:14px;";
      m.innerHTML=`<div style="background:#141414;border:2.5px solid #FFD54F;border-radius:16px;padding:18px;width:100%;max-width:360px;color:#FFF;font-family:'BookmanLocal',serif;text-align:center;"><div style="color:#FFD54F;font-size:20px;font-weight:900;margin-bottom:10px;">ОНЛАЙН-СТОЛ</div><input id="onl-nick-inp" type="text" maxlength="7" autocomplete="off" autocapitalize="characters" spellcheck="false" inputmode="none" placeholder="ВАШЕ ИМЯ (ДО 7 БУКВ)" style="width:100%;box-sizing:border-box;margin-bottom:10px;padding:10px;border-radius:10px;border:2px solid #FFD54F;background:#000;color:#FFEA00;font-family:inherit;font-size:15px;font-weight:900;text-align:center;outline:none;"><div id="onl-seats" style="display:flex;flex-direction:column;gap:8px;margin-bottom:10px;"></div><button id="onl-seat-confirm" disabled style="width:100%;padding:11px;border-radius:10px;border:2px solid #666;background:#333;color:#888;font-weight:900;margin-bottom:10px;">ВЫБЕРИТЕ МЕСТО</button><div style="display:flex;gap:8px;"><button id="onl-watch" style="flex:1;padding:10px;border-radius:10px;border:1.5px solid #888;background:#222;color:#EEE;font-weight:bold;cursor:pointer;">НАБЛЮДАТЬ</button><button id="onl-back" style="padding:10px 14px;border-radius:10px;border:1.5px solid #666;background:#1a1a1a;color:#AAA;font-weight:bold;cursor:pointer;">НАЗАД</button></div></div>`;
      document.body.appendChild(m);
      document.getElementById("onl-watch").onclick=ev=>{ev.stopPropagation();slot=99;m.style.display="none";enterG();};
      document.getElementById("onl-back").onclick=ev=>{ev.stopPropagation();m.style.display="none";};
      document.getElementById("onl-seat-confirm").onclick=confirmSeat;
    }
    selectedSeat=-1;
    const ni=document.getElementById("onl-nick-inp");
    if(ni){ni.value=savedNick.slice(0,7);ni.oninput=()=>{ni.value=ni.value.slice(0,7);savedNick=ni.value;try{localStorage.setItem("pk_nick",savedNick);}catch(e){}};}
    const confirm=document.getElementById("onl-seat-confirm");
    confirm.disabled=true;confirm.textContent="ВЫБЕРИТЕ МЕСТО";confirm.style.background="#333";confirm.style.color="#888";
    m.style.display="flex";
    const list=document.getElementById("onl-seats");list.innerHTML="Подключение...";
    const s=await getR();if(!s){list.innerHTML="Ошибка Firebase";return;}st=s;
    const expired=expiredSeatIndex(s);if(expired>=0){const wasMine=Boolean(s.seats[expired]&&s.seats[expired].uid===UID);compactSeats(s,expired);await putR(s);if(wasMine){slot=-1;try{localStorage.removeItem("pk_active_seat");}catch(e){}}}
    // Удаляем только устаревшую локальную метку, если в Firebase этого UID уже нет.
    try{if(!s.seats.some(x=>x&&x.uid===UID))localStorage.removeItem("pk_active_seat");}catch(e){}
    const progress=Math.max(0,...[0,1,2,3].map(p=>cntF(s.grid,p)));list.innerHTML="";
    for(let i=0;i<4;i++){
      const seat=s.seats[i],mine=Boolean(seat&&seat.uid===UID),occ=Boolean(seat&&!mine),aw=occ&&isAway(seat),b=document.createElement("button");
      b.dataset.seat=String(i);b.disabled=occ;
      b.style.cssText=`width:100%;padding:11px;border-radius:10px;font-family:inherit;font-weight:900;font-size:14px;display:flex;justify-content:space-between;cursor:${occ?"not-allowed":"pointer"};opacity:${occ?"0.65":"1"};background:${mine?"#146c38":occ?"#2a1a1a":"#1e241b"};border:2px solid ${mine?"#FFD54F":occ?"#633":"#4CAF50"};color:${occ?"#999":"#FFF"};`;
      b.innerHTML=`<span>${seat?(s.players[i]||seat.name||("ИГРОК-"+(i+1))):"ИГРОК-"+(i+1)}</span><span style="font-size:11px;">${mine?"ВЕРНУТЬСЯ":occ?(aw?"ОТОШЁЛ":"ЗАНЯТО"):"СВОБОДНО"}</span>`;
      b.onclick=ev=>{ev.stopPropagation();if(occ)return;selectedSeat=i;list.querySelectorAll("button").forEach(x=>{const ix=+x.dataset.seat;if(ix===selectedSeat)x.style.borderColor="#FFD54F";else if(!x.disabled)x.style.borderColor="#4CAF50";});confirm.disabled=false;confirm.textContent=mine?"ВЕРНУТЬСЯ ЗА СТОЛ":"ПОДТВЕРДИТЬ ПОСАДКУ: ИГРОК-"+(i+1);confirm.style.background="#146c38";confirm.style.color="#FFF";};
      list.appendChild(b);
    }
    async function confirmSeat(ev){
      ev?.stopPropagation();if(selectedSeat<0)return;
      const fresh=await getR();if(!fresh){alert("Нет связи с игровым столом.");return;}
      const i=selectedSeat,seat=fresh.seats[i],mine=Boolean(seat&&seat.uid===UID),nm=(ni?.value||savedNick||"").trim().slice(0,7);
      if(!mine&&!nm){alert("Введите имя (до 7 букв)");ni?.focus();return;}
      // Защита от второго места в том же браузере (общий localStorage между вкладками).
      const already=fresh.seats.findIndex(x=>x&&x.uid===UID);
      if(already>=0&&already!==i){alert("Это устройство уже занимает место за этим столом.");return;}
      try{const localSeat=localStorage.getItem("pk_active_seat");if(localSeat!==null&&Number(localSeat)!==i&&fresh.seats[Number(localSeat)]?.uid===UID){alert("Это устройство уже занимает другое место.");return;}}catch(e){}
      if(mine){slot=i;st=fresh;try{localStorage.setItem("pk_active_seat",String(i));}catch(e){}m.style.display="none";enterG();return;}
      const active=fresh.seats.filter(x=>x&&!isAway(x));
      const currentProgress=Math.max(0,...[0,1,2,3].map(p=>cntF(fresh.grid,p)));
      if(active.length&&currentProgress>0){
        if(fresh.joinRequest){alert("Уже рассматривается заявка другого игрока.");return;}
        fresh.joinRequest={uid:UID,name:nm,seat:i,target:currentProgress,votes:{},created:Date.now()};await putR(fresh);
        list.innerHTML="Заявка отправлена. Ожидайте голосования игроков за столом…";confirm.disabled=true;
        const created=fresh.joinRequest.created;
        const poll=setInterval(async()=>{const q=await getR();if(!q)return;const now=q.seats.findIndex(x=>x&&x.uid===UID);if(now>=0){clearInterval(poll);slot=now;st=q;try{localStorage.setItem("pk_active_seat",String(now));localStorage.setItem("pk_myname",nm);}catch(e){}m.style.display="none";enterG();}else if(q.joinResult&&q.joinResult.uid===UID&&q.joinResult.at>created){clearInterval(poll);alert("Вас не приняли. ДОЖДИТЕСЬ ОКОНЧАНИЯ ИГРЫ");openLobby();}},1000);
        return;
      }
      if(fresh.seats[i]){alert("Это место уже занято. Обновите список мест.");openLobby();return;}
      savedNick=nm;try{localStorage.setItem("pk_nick",nm);localStorage.setItem("pk_myname",nm);}catch(e){}
      slot=i;fresh.players[i]=nm;fresh.seats[i]={uid:UID,name:nm,away:false,awayAt:0,ping:Date.now()};
      await putR(fresh);try{localStorage.setItem("pk_active_seat",String(i));}catch(e){}
      st=fresh;m.style.display="none";enterG();
    }
    confirm.onclick=confirmSeat;
  }
  window.openLobby=openLobby;

  function lockNames(){
    // Не удаляем #turbo-ru-kbd: она нужна для ввода имени в онлайн-лобби.
    // После посадки скрываем её, но оставляем DOM и обработчики живыми.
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
  function isLeader(){return slot===0&&Boolean(st&&st.seats[0]&&st.seats[0].uid===UID);}
  function updateClearButtonState(){
    const enabled=isLeader();
    const selectors=['#land-top-icons img[src*="btn_dice1"]','#port-top-right img[src*="port_reset"]'];
    document.querySelectorAll(selectors.join(',')).forEach(el=>{
      el.style.opacity=enabled?"1":"0.32";
      el.style.filter=enabled?"none":"grayscale(1)";
      el.style.pointerEvents=enabled?"auto":"none";
      el.setAttribute('aria-disabled',enabled?'false':'true');
      el.title=enabled?'Очистить партию':'Очистка доступна главному игроку';
    });
  }
  function protectClearButton(){
    if(typeof window.resetGame!=="function"||window.resetGame.__pkProtected)return;
    const original=window.resetGame;
    const guarded=function(){
      if(!isLeader())return;
      getR().then(fresh=>{if(!fresh||!fresh.seats[0]||fresh.seats[0].uid!==UID)return;
        original.apply(this,arguments);if(st){st.grid=grid.map(row=>row.slice());st.rc=0;st.frz=Array(5).fill(false);st.catchup=null;st.turn=0;putR(st);}
      });
    };
    guarded.__pkProtected=true;window.resetGame=guarded;
  }
  function showFieldAfterJoin(){
    localFieldHidden=false;portKbdVis=false;
    const root=document.getElementById('root'),stage=document.getElementById('stage');
    if(root){root.style.display='flex';root.style.visibility='visible';}
    if(stage){stage.style.display='flex';stage.style.visibility='visible';stage.style.opacity='1';}
    const pk=document.getElementById('port-kbd-overlay');if(pk)pk.style.display='none';
    applyLocalFieldVisibility();
  }
  function enterG(){const rk=document.getElementById("turbo-ru-kbd");if(rk)rk.style.display="none";if(typeof closeSplash==="function"){try{closeSplash();}catch(e){}}const sp=document.getElementById("splash");if(sp)sp.style.display="none";const rt=document.getElementById("root");if(rt)rt.style.display="flex";if(typeof splashVisible!=="undefined")splashVisible=false;try{const stage=document.getElementById('stage');if(typeof buildUI==="function"&&(!stage||!stage.querySelector('.cell')))buildUI();}catch(e){}try{if(typeof fitStage==="function")fitStage();}catch(e){}showFieldAfterJoin();lockNames();syncUI(st,true);showFieldAfterJoin();updateClearButtonState();}
  function mountExitLeave(){
    const ex=document.querySelector("#modal-exit .modal-box"),gr=ex?.querySelector("div[style*='grid-template-columns']");if(!ex||!gr||document.getElementById("btn-leave-table"))return;
    const btns=Array.from(gr.querySelectorAll("button"));if(btns.length<4)return;
    gr.classList.add("exit-actions-layout");gr.innerHTML="";gr.style.display="flex";gr.style.flexDirection="column";gr.style.gap="10px";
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
    if(!document.getElementById("btn-open-game-rules")){const rb=document.createElement("button");rb.id="btn-open-game-rules";rb.className="m-btn";rb.textContent="ОТКРЫТЬ ПРАВИЛА ИГРЫ";rb.style.background="#1565C0";rb.onclick=()=>{if(typeof toggleRules==="function")toggleRules();};btn.insertAdjacentElement("afterend",rb);}
  }
  function applyLocalFieldVisibility(){
    const pg=document.getElementById("port-grid");
    if(pg){Array.from(pg.children).forEach(el=>{if(el.id==="port-top-left"||el.id==="port-top-right")return;el.style.visibility=localFieldHidden?"hidden":"visible";});}
    const dice=document.getElementById("onl-dice-dock");if(dice)dice.style.visibility=localFieldHidden?"hidden":"visible";
  }
  function bindLocalFieldControls(){
    const btn=document.getElementById("port-kbd-btn");if(!btn||btn.dataset.pkBound==="1")return;
    btn.dataset.pkBound="1";
    // Remove legacy inline handlers, including the obsolete keyboard-lock/double-tap outline.
    btn.removeAttribute("onclick");btn.removeAttribute("ondblclick");btn.onclick=null;btn.ondblclick=null;
    btn.classList.remove("locked");
    btn.addEventListener("click",ev=>{
      ev.preventDefault();ev.stopPropagation();ev.stopImmediatePropagation();
      if(portTapTimer){
        clearTimeout(portTapTimer);portTapTimer=null;
        localFieldHidden=!localFieldHidden;
        portKbdVis=false;
        const k=document.getElementById("port-kbd-overlay");if(k)k.style.display="none";
        btn.classList.remove("locked");
        applyLocalFieldVisibility();
        return;
      }
      // A single tap only hides the keyboard during the local player's turn.
      // It never opens the keyboard and never changes field visibility.
      portTapTimer=setTimeout(()=>{
        portTapTimer=null;
        if(!st||slot!==st.turn)return;
        portKbdVis=false;
        const k=document.getElementById("port-kbd-overlay");if(k)k.style.display="none";
      },280);
    },true);
  }
  function dock(){
    bindLocalFieldControls();applyLocalFieldVisibility();
    let d=document.getElementById("onl-dice-dock");if(!d){const sg=document.getElementById("stage");if(!sg)return;d=document.createElement("div");d.id="onl-dice-dock";sg.appendChild(d);}if(!st)return;
    const isP=document.getElementById("stage")?.classList.contains("port"),myT=slot===st.turn,canOk=myT&&!rolling&&(!st.dig||(st.rc>0&&edCell!==null));
    document.querySelectorAll('.vkey[data-kind="sound"]').forEach(b=>{b.innerHTML=okSVG(!canOk);b.setAttribute("aria-label","ОК / завершить ход");b.onclick=e=>{e.stopImmediatePropagation();passT();};});
    document.querySelectorAll('img[src*="btn_dice3"]').forEach(img=>{const canR=myT&&!rolling&&st.rc<3;img.style.opacity=canR?"1":"0.4";img.onclick=e=>{e.stopImmediatePropagation();roll4s();};});
    const pk=document.getElementById("port-kbd-overlay");if(!isP&&typeof selR!=="undefined"&&selR>=0){d.style.display="none";return;}
    const act=isAway(st.seats[st.turn])?"ОТОШЁЛ":(st.players[st.turn]||"");
    if(isP){const bEl=document.getElementById("calc-BONUS-p0"),sR=document.getElementById("stage").getBoundingClientRect(),topPx=bEl?(bEl.getBoundingClientRect().top-sR.top)+"px":(pk?.style.top||"76%");d.style.cssText=`position:absolute;z-index:35;background:#000;border-top:2px solid #FFF;display:flex;flex-direction:column;left:0;right:0;bottom:0;top:${topPx};padding:4px 6px 6px;gap:4px;box-sizing:border-box;`;d.innerHTML=`<div style="display:flex;justify-content:space-between;font-family:'BookmanLocal',serif;font-size:13px;font-weight:900;color:${myT?"#8ce99a":"#FFD54F"};padding:0 2px;"><span>${myT?"ВАШ ХОД":"ХОДИТ: "+act}</span><span>БРОСОК: ${st.rc}/3</span></div><div style="flex:1;display:grid;grid-template-columns:repeat(5,1fr);gap:6px;align-items:center;">${st.dice.map((v,i)=>`<div class="onl-die" data-i="${i}" style="width:100%;aspect-ratio:1/1;cursor:pointer;">${dieSVG(v,st.frz[i])}</div>`).join("")}</div>`;}
    else{const rk=document.getElementById("land-right"),r=rk?.getBoundingClientRect(),sr=document.getElementById("stage").getBoundingClientRect(),canR=myT&&!rolling&&st.rc<3;d.style.cssText=`position:absolute;z-index:35;background:#141619;border:2px solid #FFD54F;display:flex;flex-direction:column;justify-content:space-between;padding:10px;left:${r?r.left-sr.left+"px":"76%"};top:${r?r.top-sr.top+"px":"0"};width:${r?r.width+"px":"24%"};height:${r?r.height+"px":"100%"};box-sizing:border-box;`;const bx=i=>`<div class="onl-die" data-i="${i}" style="width:62px;height:62px;cursor:pointer;">${dieSVG(st.dice[i],st.frz[i])}</div>`;d.innerHTML=`<div style="text-align:center;font-size:20px;font-weight:900;color:${myT?"#8ce99a":"#FFD54F"};background:#1b1f24;padding:6px;border-radius:10px;">${act}<div style="font-size:12px;color:#BBB;">БРОСОК ${st.rc}/3</div></div><div style="display:flex;flex-direction:column;align-items:center;gap:10px;"><div style="display:flex;gap:20px;">${bx(0)}${bx(1)}</div><div>${bx(2)}</div><div style="display:flex;gap:20px;">${bx(3)}${bx(4)}</div></div><div style="display:flex;gap:10px;height:58px;"><button id="onl-roll" style="flex:1;background:#1e2229;border:2px solid ${canR?"#FFD54F":"#444"};border-radius:12px;color:${canR?"#FFD54F":"#666"};font-family:'BookmanLocal',serif;font-weight:900;font-size:15px;cursor:pointer;">БРОСОК (${st.rc}/3)</button><button id="onl-done" style="width:74px;background:#18261c;border:2px solid ${canOk?"#4CAF50":"#444"};border-radius:12px;font-size:28px;cursor:pointer;">${likeSVG(!canOk)}</button></div>`;}
    d.querySelectorAll(".onl-die").forEach(el=>el.onclick=async()=>{if(myT&&!rolling&&st.rc>0&&st.rc<3){const i=+el.dataset.i;st.frz[i]=!st.frz[i];dock();await putR(st);}});
    if(document.getElementById("onl-roll"))document.getElementById("onl-roll").onclick=roll4s;if(document.getElementById("onl-done"))document.getElementById("onl-done").onclick=passT;
  }

  async function roll4s(){if(!st||slot!==st.turn||rolling||st.rc>=3)return;rolling=true;const nr=st.rc+1,sp=[0,1,2,3,4].map(()=>0.55+Math.random()*1.15),fin=st.dice.map((c,i)=>(st.frz[i]&&nr>1)?c:((crypto.getRandomValues(new Uint32Array(1))[0]%6)+1));st.rEnd=Date.now()+4000;st.spd=sp;st.rc=nr;await putR(st);anim(fin,sp,async()=>{st.dice=fin;st.rEnd=0;rolling=false;await putR(st);dock();});}
  function anim(fin,sp,cb){timers.forEach(clearInterval);timers=Array();const t0=Date.now();for(let i=0;i<5;i++){if(st.frz[i]&&st.rc>1)continue;const stop=t0+Math.round(4000*(0.68+0.32*(sp[i]/1.7)));timers.push(setInterval(()=>{st.dice[i]=Date.now()>=stop?fin[i]:(Math.floor(Math.random()*6)+1);const el=document.querySelector(`.onl-die[data-i="${i}"]`);if(el)el.innerHTML=dieSVG(st.dice[i],false);},Math.max(55,Math.round(95/sp[i]))));}setTimeout(()=>{timers.forEach(clearInterval);timers=Array();if(cb)cb();},4050);}
  async function passT(){
    if(!st||slot<0||slot>3||slot!==st.turn||rolling||!st.seats[slot]||st.seats[slot].uid!==UID)return;
    if(st.dig&&!edCell)return alert("Сначала запишите очки в свою колонку!");
    const fresh=await getR();if(!fresh||fresh.turn!==slot||!fresh.seats[slot]||fresh.seats[slot].uid!==UID)return;
    // Merge only the current player's three columns into the latest shared state.
    for(let r=0;r<16;r++)for(let k=0;k<3;k++)fresh.grid[r][slot*3+k]=grid[r][slot*3+k]||"";
    fresh.players[slot]=players[slot]||fresh.players[slot];
    st=fresh;edCell=null;st.rc=0;st.frz=Array(5).fill(false);
    if(st.catchup&&st.catchup.slot===slot){if(cntF(st.grid,slot)>=st.catchup.target){st.catchup=null;st.turn=nxtT(st,slot);}else{st.turn=slot;}}
    else{st.turn=nxtT(st,st.turn);}
    if(typeof portKbdVis!=="undefined")portKbdVis=false;const pk=document.getElementById("port-kbd-overlay");if(pk)pk.style.display="none";
    if(typeof selR!=="undefined"){selR=-1;selC=-1;}await putR(st);syncUI(st,true);
  }
  function syncUI(s,f){
    if(!s)return;if(lastLocalTurn!==s.turn){lastLocalTurn=s.turn;localFieldHidden=false;portKbdVis=false;const k=document.getElementById("port-kbd-overlay");if(k)k.style.display="none";}const aw=s.seats.map(x=>isAway(x)),h=JSON.stringify({g:s.grid,p:s.players,aw,t:s.turn,d:s.dice,f:s.frz,r:s.rc,dg:s.dig,jr:s.joinRequest,cu:s.catchup});if(!f&&h===hash)return;hash=h;
    for(let r=0;r<16;r++)for(let c=0;c<12;c++)grid[r][c]=s.grid[r][c]||"";
    for(let i=0;i<4;i++){players[i]=s.players[i]||("ИГРОК-"+(i+1));const inp=document.getElementById("pname-"+i);if(inp&&inp.value!==players[i]){inp.value=players[i];if(typeof adjustPlayerFont==="function")adjustPlayerFont(inp);}}
    if(typeof refreshAll==="function")refreshAll();lockNames();renderVote(s);
    document.querySelectorAll(".p-name").forEach((el,i)=>{const idx=i%4;if(aw[idx]){el.style.setProperty("background","#4e342e","important");el.style.setProperty("color","#FFB74D","important");}else if(idx===s.turn){el.style.setProperty("background","#146c38","important");el.style.setProperty("color","#FFF","important");}else if(!el.classList.contains("leader")){el.style.removeProperty("background");el.style.removeProperty("color");}});
    const sw=document.getElementById("sw-onl-dice"),lr=document.getElementById("lbl-dice-real"),ld=document.getElementById("lbl-dice-dig");if(sw)sw.classList.toggle("on",Boolean(s.dig));if(lr)lr.classList.toggle("act",!s.dig);if(ld)ld.classList.toggle("act",Boolean(s.dig));dock();updateClearButtonState();
  }
  const pushNow=()=>{if(st&&slot>=0&&slot<=3&&canEditCell(selR,selC)){const patch={};for(let r=0;r<16;r++)for(let k=0;k<3;k++)patch[`grid/${r}/${slot*3+k}`]=grid[r][slot*3+k]||"";patch[`players/${slot}`]=players[slot]||st.players[slot];patch[`seats/${slot}/ping`]=Date.now();st.grid=st.grid.map((row,r)=>row.map((v,c)=>Math.floor(c/3)===slot?(grid[r][c]||""):v));fetch(DB,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify(patch)}).catch(()=>{});}};
  const sendAway=aw=>{if(!st||slot<0||slot>3||!st.seats[slot])return;const now=Date.now();if(!aw&&st.seats[slot].awayAt&&now-st.seats[slot].awayAt>=60000)return;const awayAt=aw?(st.seats[slot].awayAt||now):0;st.seats[slot].away=aw;st.seats[slot].awayAt=awayAt;st.seats[slot].ping=now;const patch={};patch[`seats/${slot}/away`]=aw;patch[`seats/${slot}/awayAt`]=awayAt;patch[`seats/${slot}/ping`]=now;fetch(DB,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify(patch),keepalive:true}).catch(()=>{});};
  document.addEventListener("visibilitychange",()=>{if(mobilePresence)sendAway(document.visibilityState!=="visible");});
  window.addEventListener("pagehide",()=>sendAway(true));
  function canEditCell(r,c){return Boolean(st&&slot>=0&&slot<=3&&st.seats[slot]&&st.seats[slot].uid===UID&&slot===st.turn&&Number.isInteger(r)&&r>=0&&r<16&&Number.isInteger(c)&&c>=0&&c<12&&Math.floor(c/3)===slot);}
  setTimeout(()=>{
    protectClearButton();mountSw();
    if(typeof selectCell==="function"&&!selectCell.__pkGuarded){const _s=selectCell;const guarded=function(r,c){if(st&&(!canEditCell(r,c)||(edCell&&(edCell.r!==r||edCell.c!==c))))return;localFieldHidden=false;applyLocalFieldVisibility();return _s.apply(this,arguments);};guarded.__pkGuarded=true;selectCell=guarded;}
    // Distinguish a single cell tap from a double tap. Delay opening the keyboard
    // so the first tap of a double tap cannot flash it on screen.
    if(typeof onPortCellClick==="function"&&!onPortCellClick.__pkGuarded){const guarded=function(r,p){if(viewOnly|| (st&&!canEditCell(r,p*3+(typeof portRound!=="undefined"?portRound:0))))return;selectCell(r,p*3+(typeof portRound!=="undefined"?portRound:0));if(cellTapTimer)clearTimeout(cellTapTimer);cellTapTimer=setTimeout(()=>{cellTapTimer=null;if(st&&slot===st.turn&&!localFieldHidden){portKbdVis=true;const k=document.getElementById("port-kbd-overlay");if(k){k.style.display="grid";if(typeof fitStage==="function")fitStage();}}},280);};guarded.__pkGuarded=true;onPortCellClick=guarded;}
    if(typeof inputChar==="function"&&!inputChar.__pkGuarded){const _ic=inputChar;const guarded=function(){if(st&&!canEditCell(selR,selC))return;const r=selR,c=selC,res=_ic.apply(this,arguments);if(st&&canEditCell(r,c)){const v=(grid[r][c]||"").trim();if(v&&v!=="-"){if(st.dig&&!okDice(r,st.dice,st.rc).includes(+v)){grid[r][c]="";if(typeof refreshAll==="function")refreshAll();return res;}edCell={r,c};}pushNow();}return res;};guarded.__pkGuarded=true;inputChar=guarded;}
    if(typeof backspace==="function"&&!backspace.__pkGuarded){const _bk=backspace;const guarded=function(){if(st&&!canEditCell(selR,selC))return;const r=selR,c=selC,res=_bk.apply(this,arguments);if(st&&canEditCell(r,c)){if(!(grid[r][c]||"").trim()&&edCell&&edCell.r===r&&edCell.c===c)edCell=null;pushNow();}return res;};guarded.__pkGuarded=true;backspace=guarded;}
    if(typeof onCellDblClick==="function"&&!onCellDblClick.__pkGuarded){const _db=onCellDblClick;const guarded=function(r,c){if(st&&!canEditCell(r,c))return;if(cellTapTimer){clearTimeout(cellTapTimer);cellTapTimer=null;}if(typeof portTapTimer!=="undefined"&&portTapTimer){clearTimeout(portTapTimer);portTapTimer=null;}portKbdVis=false;const pk=document.getElementById("port-kbd-overlay");if(pk)pk.style.display="none";const out=_db.apply(this,arguments);if(st&&canEditCell(r,c)){edCell={r,c};pushNow();}return out;};guarded.__pkGuarded=true;onCellDblClick=guarded;}
    if(typeof cycleStreet==="function"&&!cycleStreet.__pkGuarded){const _cs=cycleStreet;const guarded=function(r,c){if(st&&!canEditCell(r,c))return;return _cs.apply(this,arguments);};guarded.__pkGuarded=true;cycleStreet=guarded;}
    if(typeof moveSel==="function"&&!moveSel.__pkGuarded){const _mv=moveSel;const guarded=function(dr,dc){if(st){const base=(selR<0||selC<0)?{r:0,c:slot*3}:{r:selR,c:selC};const nc=(base.c+dc+12)%12;if(!canEditCell(base.r,nc))return;}return _mv.apply(this,arguments);};guarded.__pkGuarded=true;moveSel=guarded;}
    if(typeof sanitizeCell==="function"&&!sanitizeCell.__pkGuarded){const _z=sanitizeCell;const guarded=function(r,c){if(st&&!canEditCell(r,c))return;_z.apply(this,arguments);if(!st||!canEditCell(r,c))return;const v=(grid[r][c]||"").trim();if(!v){if(edCell&&edCell.r===r&&edCell.c===c)edCell=null;}else{if(st.dig&&!okDice(r,st.dice,st.rc).includes(+v)){grid[r][c]="";return;}edCell={r,c};setTimeout(()=>{if(typeof portKbdVis!=="undefined")portKbdVis=false;const pk=document.getElementById("port-kbd-overlay");if(pk)pk.style.display="none";if(typeof selR!=="undefined"){selR=-1;selC=-1;}dock();},160);}pushNow();};guarded.__pkGuarded=true;sanitizeCell=guarded;}
    protectClearButton();updateClearButtonState();
  },450);
  setInterval(async()=>{mountSw();if(lock||rolling||slot===-1)return;const s=await getR();if(!s)return;const pr=(st&&st.rEnd)||0;st=s;
    // Один активный клиент освобождает места после минуты отсутствия; compactSeats переносит вместе с местом все три колонки результатов.
    const expired=expiredSeatIndex(s);if(expired>=0){const wasMine=Boolean(s.seats[expired]&&s.seats[expired].uid===UID);compactSeats(s,expired);await putR(s);if(wasMine){slot=-1;try{localStorage.removeItem("pk_active_seat");}catch(e){}if(typeof showSplash==="function")showSplash();}syncUI(s,true);return;}
    if(slot>=0&&slot<=3){const actual=s.seats.findIndex(x=>x&&x.uid===UID);if(actual>=0&&actual!==slot)slot=actual;else if(actual<0){slot=-1;try{localStorage.removeItem("pk_active_seat");}catch(e){}}}
    if(slot>=0&&slot<=3&&s.seats[slot]&&s.seats[slot].uid===UID&&(!mobilePresence||document.visibilityState==="visible")&&Date.now()-(s.seats[slot].ping||0)>2500){s.seats[slot].away=false;s.seats[slot].awayAt=0;s.seats[slot].ping=Date.now();putR(s);}
    if(s.rEnd>Date.now()&&s.rEnd!==pr&&slot!==s.turn){rolling=true;anim(s.dice,s.spd,()=>{rolling=false;syncUI(st,true);});}else syncUI(s,false);
  },900);
})();