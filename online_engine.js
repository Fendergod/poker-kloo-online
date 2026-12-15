(function() {
  const DB_URL = "https://" + "poker-kloo-online-default-rtdb.europe-west1." + "firebasedatabase.app/room.json";
  const MY_UID = localStorage.getItem("pk_onl_uid") || ("u_" + Math.random().toString(36).slice(2, 10));
  localStorage.setItem("pk_onl_uid", MY_UID);
  let mySlot = -1, roomState = null, turnEditedCell = null, isRollingLocal = false, rollTimers = [], lastSyncHash = "", pushLock = false;

  function defaultRoomState() {
    return {
      grid: Array.from({length: 16}, () => Array(12).fill("")),
      players: ["ИГРОК-1", "ИГРОК-2", "ИГРОК-3", "ИГРОК-4"],
      seats: [null, null, null, null], activeTurn: 0, digitalDice: false,
      dice: [1, 2, 3, 4, 5], frozen: [false, false, false, false, false],
      rollCount: 0, rollingUntil: 0, rollSpeeds: [1, 1, 1, 1, 1], updatedAt: Date.now()
    };
  }
  async function fetchRoom() {
    try {
      const r = await fetch(DB_URL + "?t=" + Date.now(), { cache: "no-store" });
      const d = await r.json();
      if (!d || !d.grid) { const init = defaultRoomState(); await saveRoom(init); return init; }
      const st = Object.assign(defaultRoomState(), d);
      st.grid = Array.from({length: 16}, (_, row) => Array.from({length: 12}, (_, col) => (d.grid?.[row]?.[col] != null) ? String(d.grid[row][col]) : ""));
      st.players = Array.from({length: 4}, (_, i) => d.players?.[i] ? String(d.players[i]) : ("ИГРОК-" + (i + 1)));
      st.seats = Array.from({length: 4}, (_, i) => d.seats?.[i] || null);
      st.dice = Array.from({length: 5}, (_, i) => Number(d.dice?.[i] || (i + 1)));
      st.frozen = Array.from({length: 5}, (_, i) => Boolean(d.frozen?.[i]));
      st.rollSpeeds = Array.from({length: 5}, (_, i) => Number(d.rollSpeeds?.[i] || 1));
      return st;
    } catch (e) { return null; }
  }
  async function saveRoom(st) {
    pushLock = true;
    try { st.updatedAt = Date.now(); roomState = st; await fetch(DB_URL, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(st) }); }
    finally { setTimeout(() => { pushLock = false; }, 140); }
  }

  function countFilled(g, p) { let c = 0; for (let r = 0; r < 16; r++) for (let k = 0; k < 3; k++) if ((g[r][p*3+k]||"").trim() !== "") c++; return c; }
  function getNextTurn(st, cur) {
    for (let s = 1; s <= 4; s++) { const c = (cur + s) % 4, seat = st.seats[c]; if (((seat && !seat.left) || countFilled(st.grid, c) > 0) && countFilled(st.grid, c) < 48) return c; }
    return cur;
  }

  function getAllowedByDice(row, dice, rollNum) {
    if (rollNum <= 0) return Array();
    const m = (rollNum === 1) ? 2 : 1, sum = dice.reduce((a, b) => a + b, 0), cnt = Array(7).fill(0);
    dice.forEach(d => cnt[d]++);
    const vals = cnt.slice(1).filter(x => x > 0).sort((a, b) => b - a), uniq = Array.from(new Set(dice)).sort((a, b) => a - b).join(","), res = new Set(Array(1).fill(0));
    if (row <= 5) res.add((cnt[row + 1] - 3) * (row + 1));
    else if (row === 6) { for (let f = 1; f <= 6; f++) if (cnt[f] >= 2) res.add(f * 2 * m); }
    else if (row === 7) { const ps = Array(); for (let f = 1; f <= 6; f++) { if (cnt[f] >= 4) ps.push(f, f); else if (cnt[f] >= 2) ps.push(f); } if (ps.length >= 2) { ps.sort((a,b)=>b-a); res.add((ps[0]*2+ps[1]*2)*m); } }
    else if (row === 8) { for (let f = 1; f <= 6; f++) if (cnt[f] >= 3) res.add(f * 3 * m); }
    else if (row === 9) { for (let f = 1; f <= 6; f++) if (cnt[f] >= 4) res.add(f * 4 * m); }
    else if (row === 10 && ((vals[0] === 3 && vals[1] === 2) || vals[0] === 5)) res.add(sum * m);
    else if (row === 11 && uniq === "1,2,3,4,5") res.add(15 * m);
    else if (row === 12 && uniq === "2,3,4,5,6") res.add(20 * m);
    else if (row === 13 && vals[0] === 5) res.add((50 + sum) * m);
    else if (row === 14 && ((typeof getCfg === "function" && getCfg().sumAnyHand === true) || rollNum === 1)) res.add(sum * m);
    else if (row === 15) res.add(sum * m);
    return Array.from(res);
  }

  function dieSVG(v, fr) {
    const p = {1:[[50,50]],2:[[28,28],[72,72]],3:[[28,28],[50,50],[72,72]],4:[[28,28],[72,28],[28,72],[72,72]],5:[[28,28],[72,28],[50,50],[28,72],[72,72]],6:[[28,24],[72,24],[28,50],[72,50],[28,76],[72,76]]}[v]||[[50,50]];
    const c = fr ? "#FFD54F" : "#FFF";
    return `<svg viewBox="0 0 100 100" style="width:100%;height:100%;display:block;"><rect x="4" y="4" width="92" height="92" rx="18" fill="${fr?"#2b2205":"#111"}" stroke="${c}" stroke-width="${fr?7:5}"/>${p.map(([x,y])=>`<circle cx="${x}" cy="${y}" r="9.5" fill="${c}"/>`).join("")}</svg>`;
  }
  function handSVG(rc, dis) { const c = dis ? "#666" : "#FFD54F"; return `<svg viewBox="0 0 100 100" style="width:76%;height:76%;margin:auto;display:block;"><path d="M25 58 C25 45,38 40,48 42 L68 46 C76 48,80 55,76 63 L66 78 C62 84,54 86,45 84 L30 78 C25 75,25 66,25 58 Z" fill="none" stroke="${c}" stroke-width="5"/><text x="50" y="34" text-anchor="middle" fill="${c}" font-family="BookmanLocal,serif" font-size="30" font-weight="900">${rc>=3?"✕":rc+1}</text></svg>`; }
  function thumbSVG(dis) { const c = dis ? "#666" : "#4CAF50"; return `<svg viewBox="0 0 100 100" style="width:74%;height:74%;margin:auto;display:block;"><path d="M22 48 H36 V84 H22 Z M42 48 L56 20 C59 15,66 17,65 24 L62 42 H80 C86 42,89 48,87 54 L80 78 C78 82,74 84,69 84 H42 Z" fill="none" stroke="${c}" stroke-width="5.5" stroke-linejoin="round"/></svg>`; }

  async function openLobby() {
    let m = document.getElementById("modal-onl-lobby");
    if (!m) {
      m = document.createElement("div"); m.id = "modal-onl-lobby";
      m.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,0.88);z-index:1200;display:flex;align-items:center;justify-content:center;padding:14px;";
      m.innerHTML = `<div style="background:#141414;border:2.5px solid #FFD54F;border-radius:16px;padding:18px;width:100%;max-width:360px;color:#FFF;font-family:'BookmanLocal',serif;text-align:center;"><div style="color:#FFD54F;font-size:20px;font-weight:900;margin-bottom:10px;">ОНЛАЙН-СТОЛ</div><div id="onl-seats" style="display:flex;flex-direction:column;gap:8px;margin-bottom:12px;"></div><div style="display:flex;gap:8px;"><button id="onl-watch" style="flex:1;padding:10px;border-radius:10px;border:1.5px solid #888;background:#222;color:#EEE;font-weight:bold;">НАБЛЮДАТЬ</button><button id="onl-back" style="padding:10px 14px;border-radius:10px;border:1.5px solid #666;background:#1a1a1a;color:#AAA;font-weight:bold;">НАЗАД</button></div></div>`;
      document.body.appendChild(m);
      document.getElementById("onl-watch").onclick = () => { mySlot = 99; m.style.display = "none"; enterGame(); };
      document.getElementById("onl-back").onclick = () => { m.style.display = "none"; };
    }
    m.style.display = "flex";
    const list = document.getElementById("onl-seats"); list.innerHTML = "Подключение к столу...";
    const st = await fetchRoom(); if (!st) { list.innerHTML = "Ошибка связи с Firebase"; return; }

  function enterGame() {
    const sp = document.getElementById("splash"); if (sp) sp.style.display = "none";
    const rt = document.getElementById("root"); if (rt) rt.style.display = "block";
    if (typeof splashVisible !== "undefined") splashVisible = false;
    if (typeof buildUI === "function") buildUI(); if (typeof fitStage === "function") fitStage();
    applyRemote(roomState, true);
  }
  document.addEventListener("click", (e) => {
    const sp = document.getElementById("splash");
    if (sp && sp.style.display !== "none" && !e.target.closest("#sp-snd, #sp-set, #sp-fs, #sp-fs-btn")) { e.stopImmediatePropagation(); e.preventDefault(); openLobby(); }
  }, true);
  function mountDiceSwitch() {
    const sh = document.getElementById("splash-hint");
    if (sh && sh.innerHTML.includes("ВХОДА В ИГРУ")) sh.innerHTML = sh.innerHTML.replace("ВХОДА В ИГРУ", "ВХОДА В ОНЛАЙН");
    const box = document.querySelector("#modal-settings .modal-box");
    const btn = box ? box.querySelector("button[onclick*='openLeaders']") : null;
    if (!box || !btn || document.getElementById("sw-onl-dice")) return;
    const row = document.createElement("div"); row.className = "t-row";
    row.innerHTML = `<div id="lbl-dice-real" class="t-lbl left act">РЕАЛЬНЫЕ<br>КУБИКИ</div><div id="sw-onl-dice" class="t-sw"><div class="t-knob"></div></div><div id="lbl-dice-dig" class="t-lbl right">ЦИФРОВЫЕ<br>КУБИКИ</div>`;
    box.insertBefore(row, btn);
    document.getElementById("sw-onl-dice").onclick = async () => {
      if (!roomState) roomState = await fetchRoom() || defaultRoomState();
      roomState.digitalDice = !roomState.digitalDice; roomState.rollCount = 0; roomState.frozen = Array(5).fill(false);
      await saveRoom(roomState); applyRemote(roomState, true);
    };
  }

  document.addEventListener("click", (e) => {
    const sp = document.getElementById("splash");
    if (sp && sp.style.display !== "none" && !e.target.closest("#sp-snd, #sp-set, #sp-fs, #sp-fs-btn")) { e.stopImmediatePropagation(); e.preventDefault(); openLobby(); }
  }, true);
  function mountDiceSwitch() {
    const sh = document.getElementById("splash-hint");
    if (sh && sh.innerHTML.includes("ВХОДА В ИГРУ")) sh.innerHTML = sh.innerHTML.replace("ВХОДА В ИГРУ", "ВХОДА В ОНЛАЙН");
    const box = document.querySelector("#modal-settings .modal-box");
    const btn = box ? box.querySelector("button[onclick*='openLeaders']") : null;
    if (!box || !btn || document.getElementById("sw-onl-dice")) return;
    const row = document.createElement("div"); row.className = "t-row";
    row.innerHTML = `<div id="lbl-dice-real" class="t-lbl left act">РЕАЛЬНЫЕ<br>КУБИКИ</div><div id="sw-onl-dice" class="t-sw"><div class="t-knob"></div></div><div id="lbl-dice-dig" class="t-lbl right">ЦИФРОВЫЕ<br>КУБИКИ</div>`;
    box.insertBefore(row, btn);
    document.getElementById("sw-onl-dice").onclick = async () => {
      if (!roomState) roomState = await fetchRoom() || defaultRoomState();
      roomState.digitalDice = !roomState.digitalDice; roomState.rollCount = 0; roomState.frozen = Array(5).fill(false);
      await saveRoom(roomState); applyRemote(roomState, true);
    };
  }

  function renderDock() {
    let d = document.getElementById("onl-dice-dock");
    if (!d) { const st = document.getElementById("stage"); if (!st) return; d = document.createElement("div"); d.id = "onl-dice-dock"; st.appendChild(d); }
    if (!roomState) return;
    const isPort = document.getElementById("stage") && document.getElementById("stage").classList.contains("port"), myTurn = (mySlot === roomState.activeTurn);
    if (!roomState.digitalDice) {
      d.style.display = "none";
      document.querySelectorAll("button, .k-btn, .pk-btn").forEach(b => { if ((b.innerHTML||"").includes("M11 5L6 9H2v6h4l5 4V5z") || b.dataset.th==="1") { b.dataset.th="1"; b.innerHTML = thumbSVG(!myTurn); b.onclick = e => { e.stopImmediatePropagation(); passTurn(); }; } });
      return;
    }
    const pk = document.getElementById("port-kbd-overlay");
    if ((isPort && pk && pk.style.display !== "none" && pk.style.display !== "") || (!isPort && typeof selR !== "undefined" && selR >= 0)) { d.style.display = "none"; return; }
    const canR = myTurn && !isRollingLocal && roomState.rollCount < 3, canD = myTurn && !isRollingLocal && roomState.rollCount > 0, act = roomState.players[roomState.activeTurn] || "";
    if (isPort) {
      d.style.cssText = `position:absolute;z-index:35;background:#141619;border-top:2px solid #FFD54F;display:flex;flex-direction:column;left:0;right:0;bottom:0;top:${(pk&&pk.style.top)||"76%"};height:${(pk&&pk.style.height)||"24%"};padding:4px 6px;gap:4px;box-sizing:border-box;`;
      d.innerHTML = `<div style="display:flex;justify-content:space-between;font-size:12px;font-weight:900;color:${myTurn?"#8ce99a":"#FFD54F"};"><span>${myTurn?"ВАШ ХОД":"ХОДИТ: "+act}</span><span>БРОСОК: ${roomState.rollCount}/3</span></div><div style="flex:1;display:flex;gap:6px;align-items:center;"><div style="display:flex;flex-direction:column;gap:4px;width:52px;height:100%;"><button id="onl-roll" style="flex:1;background:#1e2229;border:2px solid ${canR?"#FFD54F":"#444"};border-radius:10px;">${handSVG(roomState.rollCount,!canR)}</button><button id="onl-done" style="flex:1;background:#18261c;border:2px solid ${canD?"#4CAF50":"#444"};border-radius:10px;">${thumbSVG(!canD)}</button></div><div style="flex:1;display:grid;grid-template-columns:repeat(5,1fr);gap:5px;">${roomState.dice.map((v,i)=>`<div class="onl-die" data-i="${i}" style="aspect-ratio:1/1;">${dieSVG(v,roomState.frozen[i])}</div>`).join("")}</div></div>`;
    } else {
      const rk = document.getElementById("land-right") || document.querySelector(".kbd-wrap"), r = rk && rk.getBoundingClientRect(), sr = document.getElementById("stage").getBoundingClientRect();
      d.style.cssText = `position:absolute;z-index:35;background:#141619;border:2px solid #FFD54F;display:flex;flex-direction:column;justify-content:space-between;padding:10px;left:${r?(r.left-sr.left)+"px":"76%"};top:${r?(r.top-sr.top)+"px":"0"};width:${r?r.width+"px":"24%"};height:${r?r.height+"px":"100%"};box-sizing:border-box;`;
      const bx = i => `<div class="onl-die" data-i="${i}" style="width:62px;height:62px;">${dieSVG(roomState.dice[i],roomState.frozen[i])}</div>`;
      d.innerHTML = `<div style="text-align:center;font-size:20px;font-weight:900;color:${myTurn?"#8ce99a":"#FFD54F"};background:#1b1f24;padding:6px;border-radius:10px;">${act}<div style="font-size:12px;color:#BBB;">БРОСОК ${roomState.rollCount}/3</div></div><div style="display:flex;flex-direction:column;align-items:center;gap:10px;"><div style="display:flex;gap:20px;">${bx(0)}${bx(1)}</div><div>${bx(2)}</div><div style="display:flex;gap:20px;">${bx(3)}${bx(4)}</div></div><div style="display:flex;gap:10px;height:64px;"><button id="onl-roll" style="flex:1;background:#1e2229;border:2px solid ${canR?"#FFD54F":"#444"};border-radius:12px;">${handSVG(roomState.rollCount,!canR)}</button><button id="onl-done" style="flex:1;background:#18261c;border:2px solid ${canD?"#4CAF50":"#444"};border-radius:12px;">${thumbSVG(!canD)}</button></div>`;
    }
    d.querySelectorAll(".onl-die").forEach(el => el.onclick = async () => { if (myTurn && !isRollingLocal && roomState.rollCount > 0 && roomState.rollCount < 3) { const i = +el.dataset.i; roomState.frozen[i] = !roomState.frozen[i]; renderDock(); await saveRoom(roomState); } });
    if (document.getElementById("onl-roll")) document.getElementById("onl-roll").onclick = roll4s;
    if (document.getElementById("onl-done")) document.getElementById("onl-done").onclick = passTurn;
  }

    const canR = myTurn && !isRollingLocal && roomState.rollCount < 3, canD = myTurn && !isRollingLocal && roomState.rollCount > 0, act = roomState.players[roomState.activeTurn] || "";
    if (isPort) {
      d.style.cssText = `position:absolute;z-index:35;background:#141619;border-top:2px solid #FFD54F;display:flex;flex-direction:column;left:0;right:0;bottom:0;top:${pk?.style.top||"76%"};height:${pk?.style.height||"24%"};padding:4px 6px;gap:4px;box-sizing:border-box;`;
      d.innerHTML = `<div style="display:flex;justify-content:space-between;font-size:12px;font-weight:900;color:${myTurn?"#8ce99a":"#FFD54F"};"><span>${myTurn?"ВАШ ХОД":"ХОДИТ: "+act}</span><span>БРОСОК: ${roomState.rollCount}/3</span></div><div style="flex:1;display:flex;gap:6px;align-items:center;"><div style="display:flex;flex-direction:column;gap:4px;width:52px;height:100%;"><button id="onl-roll" style="flex:1;background:#1e2229;border:2px solid ${canR?"#FFD54F":"#444"};border-radius:10px;">${handSVG(roomState.rollCount,!canR)}</button><button id="onl-done" style="flex:1;background:#18261c;border:2px solid ${canD?"#4CAF50":"#444"};border-radius:10px;">${thumbSVG(!canD)}</button></div><div style="flex:1;display:grid;grid-template-columns:repeat(5,1fr);gap:5px;">${roomState.dice.map((v,i)=>`<div class="onl-die" data-i="${i}" style="aspect-ratio:1/1;">${dieSVG(v,roomState.frozen[i])}</div>`).join("")}</div></div>`;
    } else {
      const rk = document.getElementById("land-right") || document.querySelector(".kbd-wrap"), r = rk?.getBoundingClientRect(), sr = document.getElementById("stage").getBoundingClientRect();
      d.style.cssText = `position:absolute;z-index:35;background:#141619;border:2px solid #FFD54F;display:flex;flex-direction:column;justify-content:space-between;padding:10px;left:${r?r.left-sr.left+"px":"76%"};top:${r?r.top-sr.top+"px":"0"};width:${r?r.width+"px":"24%"};height:${r?r.height+"px":"100%"};box-sizing:border-box;`;
      const bx = i => `<div class="onl-die" data-i="${i}" style="width:62px;height:62px;">${dieSVG(roomState.dice[i],roomState.frozen[i])}</div>`;
      d.innerHTML = `<div style="text-align:center;font-size:20px;font-weight:900;color:${myTurn?"#8ce99a":"#FFD54F"};background:#1b1f24;padding:6px;border-radius:10px;">${act}<div style="font-size:12px;color:#BBB;">БРОСОК ${roomState.rollCount}/3</div></div><div style="display:flex;flex-direction:column;align-items:center;gap:10px;"><div style="display:flex;gap:20px;">${bx(0)}${bx(1)}</div><div>${bx(2)}</div><div style="display:flex;gap:20px;">${bx(3)}${bx(4)}</div></div><div style="display:flex;gap:10px;height:64px;"><button id="onl-roll" style="flex:1;background:#1e2229;border:2px solid ${canR?"#FFD54F":"#444"};border-radius:12px;">${handSVG(roomState.rollCount,!canR)}</button><button id="onl-done" style="flex:1;background:#18261c;border:2px solid ${canD?"#4CAF50":"#444"};border-radius:12px;">${thumbSVG(!canD)}</button></div>`;
    }
    d.querySelectorAll(".onl-die").forEach(el => el.onclick = async () => { if (myTurn && !isRollingLocal && roomState.rollCount > 0 && roomState.rollCount < 3) { const i = +el.dataset.i; roomState.frozen[i] = !roomState.frozen[i]; renderDock(); await saveRoom(roomState); } });
    if (document.getElementById("onl-roll")) document.getElementById("onl-roll").onclick = roll4s;
    if (document.getElementById("onl-done")) document.getElementById("onl-done").onclick = passTurn;
  }

  setTimeout(() => {
    mountDiceSwitch();
    if (typeof selectCell === "function") { const _s = selectCell; selectCell = function(r, c) { if (roomState && (mySlot === 99 || Math.floor(c/3) !== mySlot || mySlot !== roomState.activeTurn || (turnEditedCell && (turnEditedCell.r!==r || turnEditedCell.c!==c)))) return; return _s.apply(this, arguments); }; }
    if (typeof sanitizeCell === "function") { const _z = sanitizeCell; sanitizeCell = function(r, c) { _z.apply(this, arguments); if (!roomState || mySlot < 0 || mySlot > 3) return; const v = (grid[r][c]||"").trim(); if (!v) { if (turnEditedCell && turnEditedCell.r===r && turnEditedCell.c===c) turnEditedCell = null; } else { if (roomState.digitalDice && !getAllowedByDice(r, roomState.dice, roomState.rollCount).includes(+v)) { grid[r][c] = ""; return; } turnEditedCell = {r, c}; setTimeout(() => { if (typeof portKbdVis!=="undefined") portKbdVis=false; const pk=document.getElementById("port-kbd-overlay"); if (pk) pk.style.display="none"; if (typeof selR!=="undefined"){selR=-1;selC=-1;} renderDock(); }, 160); } roomState.grid = grid.map(rw=>rw.slice()); roomState.players = players.slice(); saveRoom(roomState); }; }
  }, 450);
  setInterval(async () => { mountDiceSwitch(); if (pushLock || isRollingLocal || mySlot === -1) return; const st = await fetchRoom(); if (!st) return; const pr = (roomState && roomState.rollingUntil) || 0; roomState = st; if (st.rollingUntil > Date.now() && st.rollingUntil !== pr && mySlot !== st.activeTurn) { isRollingLocal = true; runAnim(st.dice, st.rollSpeeds, () => { isRollingLocal = false; applyRemote(roomState, true); }); } else applyRemote(st, false); }, 900);
})();