(function() {
  const DB_URL = "https://poker-kloo-online-default-rtdb.europe-west1." + "firebasedatabase.app/room.json";
  const MY_UID = localStorage.getItem("pk_onl_uid") || ("u_" + Math.random().toString(36).slice(2, 10));
  localStorage.setItem("pk_onl_uid", MY_UID);
  let mySlot = -1, roomState = null, turnEditedCell = null, isRollingLocal = false, rollTimers = [], lastSyncHash = "", pushLock = false;

  function defaultRoomState() {
    return {
      grid: Array.from({length: 16}, () => Array(12).fill("")),
      players: ["ИГРОК-1", "ИГРОК-2", "ИГРОК-3", "ИГРОК-4"],
      seats: [null, null, null, null], activeTurn: 0, digitalDice: false,
      dice:, frozen: [false, false, false, false, false],
      rollCount: 0, rollingUntil: 0, rollSpeeds:, updatedAt: Date.now()
    };
  }

  async function fetchRoom() {
    try {
      const res = await fetch(DB_URL + "?t=" + Date.now(), { cache: "no-store" });
      const data = await res.json();
      if (!data || !data.grid) { const init = defaultRoomState(); await saveRoom(init); return init; }
      const st = Object.assign(defaultRoomState(), data);
      st.grid = Array.from({length: 16}, (_, r) => Array.from({length: 12}, (_, c) => (data.grid?.[r]?.[c] != null) ? String(data.grid[r][c]) : ""));
      st.players = Array.from({length: 4}, (_, i) => data.players?.[i] ? String(data.players[i]) : ("ИГРОК-" + (i + 1)));
      st.seats = Array.from({length: 4}, (_, i) => data.seats?.[i] || null);
      st.dice = Array.from({length: 5}, (_, i) => Number(data.dice?.[i] || (i + 1)));
      st.frozen = Array.from({length: 5}, (_, i) => Boolean(data.frozen?.[i]));
      st.rollSpeeds = Array.from({length: 5}, (_, i) => Number(data.rollSpeeds?.[i] || 1));
      return st;
    } catch (e) { return null; }
  }

  async function saveRoom(st) {
    pushLock = true;
    try {
      st.updatedAt = Date.now(); roomState = st;
      await fetch(DB_URL, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(st) });
    } finally { setTimeout(() => { pushLock = false; }, 140); }
  }

  function countFilled(g, p) { let c = 0; for (let r = 0; r < 16; r++) for (let k = 0; k < 3; k++) if ((g[r][p*3+k]||"").trim() !== "") c++; return c; }
  function getNextTurn(st, cur) {
    for (let s = 1; s <= 4; s++) {
      const c = (cur + s) % 4, seat = st.seats[c];
      if (((seat && !seat.left) || countFilled(st.grid, c) > 0) && countFilled(st.grid, c) < 48) return c;
    }
    return cur;
  }

  function getAllowedByDice(row, dice, rollNum) {
    if (rollNum <= 0) return [];
    const m = (rollNum === 1) ? 2 : 1, sum = dice.reduce((a, b) => a + b, 0), cnt =;
    dice.forEach(d => cnt[d]++);
    const vals = cnt.slice(1).filter(x => x > 0).sort((a, b) => b - a), uniq = [...new Set(dice)].sort((a, b) => a - b).join(","), res = new Set([0]);
    if (row <= 5) res.add((cnt[row + 1] - 3) * (row + 1));
    else if (row === 6) { for (let f = 1; f <= 6; f++) if (cnt[f] >= 2) res.add(f * 2 * m); }
    else if (row === 7) { const ps = []; for (let f = 1; f <= 6; f++) { if (cnt[f] >= 4) ps.push(f, f); else if (cnt[f] >= 2) ps.push(f); } if (ps.length >= 2) { ps.sort((a,b)=>b-a); res.add((ps[0]*2+ps[1]*2)*m); } }
    else if (row === 8) { for (let f = 1; f <= 6; f++) if (cnt[f] >= 3) res.add(f * 3 * m); }
    else if (row === 9) { for (let f = 1; f <= 6; f++) if (cnt[f] >= 4) res.add(f * 4 * m); }
    else if (row === 10 && ((vals[0] === 3 && vals[1] === 2) || vals[0] === 5)) res.add(sum * m);
    else if (row === 11 && uniq === "1,2,3,4,5") res.add(15 * m);
    else if (row === 12 && uniq === "2,3,4,5,6") res.add(20 * m);
    else if (row === 13 && vals[0] === 5) res.add((50 + sum) * m);
    else if (row === 14) res.add(sum * m);
    else if (row === 15 && (!(typeof getCfg === "function" && getCfg().autoStep) || rollNum === 1)) res.add(sum * m);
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
    const list = document.getElementById("onl-seats"); list.innerHTML = "Подключение...";
    const st = await fetchRoom(); if (!st) { list.innerHTML = "Ошибка связи с Firebase"; return; }
    roomState = st; const inProg = [0,1,2,3].some(p => countFilled(st.grid, p) >= 3); list.innerHTML = "";
    for (let i = 0; i < 4; i++) {
      const seat = st.seats[i], mine = seat?.uid === MY_UID, occ = seat && !seat.left && !mine, lock = !seat && inProg;
      const b = document.createElement("button");
      b.style.cssText = `width:100%;padding:11px;border-radius:10px;font-family:inherit;font-weight:900;font-size:14px;display:flex;justify-content:space-between;background:${mine?"#146c38":occ?"#2a1a1a":"#1e241b"};border:2px solid ${mine?"#FFD54F":occ?"#633":lock?"#444":"#4CAF50"};color:${lock?"#666":"#FFF"};`;
      b.innerHTML = `<span>${st.players[i]}</span><span style="font-size:11px;">${mine?"ВЕРНУТЬСЯ":occ?"ЗАНЯТО":lock?"ИДЁТ ИГРА":"СЕСТЬ"}</span>`;
      b.onclick = async () => {
        if (lock || (occ && !confirm("Место занято. Занять его?"))) return;
        mySlot = i; st.seats[i] = { uid: MY_UID, name: st.players[i], left: false };
        await saveRoom(st); m.style.display = "none"; enterGame();
      };
      list.appendChild(b);
    }
  }
  function enterGame() {
    const sp = document.getElementById("splash"); if (sp) sp.style.display = "none";
    if (typeof splashVisible !== "undefined") splashVisible = false;
    if (typeof buildUI === "function") buildUI(); if (typeof fitStage === "function") fitStage();
    applyRemote(roomState, true);
  }
  document.addEventListener("click", (e) => {
    const sp = document.getElementById("splash");
    if (sp && sp.style.display !== "none" && !e.target.closest("#sp-snd, #sp-set, #sp-fs, #sp-fs-btn")) { e.stopImmediatePropagation(); e.preventDefault(); openLobby(); }
  }, true);

    const box = document.querySelector("#modal-settings .modal-box");
    if (box && !document.getElementById("onl-row-dice-mode")) {
      const row = document.createElement("div"); row.id = "onl-row-dice-mode"; row.className = "t-row";
      row.style.cssText = "display:flex;align-items:center;justify-content:center;gap:10px;margin:8px 0;";
      row.innerHTML = `<span style="font-family:'BookmanLocal',serif;font-size:12px;font-weight:900;color:#FFD54F;">РЕАЛЬНЫЕ<br>КУБИКИ</span><input type="checkbox" id="sw-digital-dice" style="width:44px;height:24px;accent-color:#4CAF50;"><span style="font-family:'BookmanLocal',serif;font-size:12px;font-weight:900;color:#8ce99a;">ЦИФРОВЫЕ<br>КУБИКИ</span>`;
      box.insertBefore(row, box.firstChild);
      const sw = document.getElementById("sw-digital-dice");
      sw.onchange = async () => { if (!roomState) return; roomState.digitalDice = sw.checked; roomState.rollCount = 0; roomState.frozen = [false,false,false,false,false]; await saveRoom(roomState); renderDock(); };
    }
  }
  setInterval(async () => {
    if (pushLock || isRollingLocal || mySlot === -1) return;
    const st = await fetchRoom(); if (!st) return;
    const pr = roomState ? roomState.rollingUntil : 0; roomState = st;
    if (st.rollingUntil > Date.now() && st.rollingUntil !== pr && mySlot !== st.activeTurn) { isRollingLocal = true; runRollAnim(st.dice, st.rollSpeeds, () => { isRollingLocal = false; applyRemoteState(roomState, true); }); }
    else applyRemoteState(st, false);
  }, 900);
  window.addEventListener("load", initHooks); setTimeout(initHooks, 400);
})();