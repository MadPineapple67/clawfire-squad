/* Multi-pointer actions use the game's live bindings and retain their touch source. */
(() => {
  const canvas = document.getElementById('canvas');
  const ui = document.createElement('div');
  ui.id = 'touch-ui';
  ui.innerHTML = `<div id="touch-zone" aria-label="浮动摇杆 / Floating movement pad"></div><div id="touch-pad"><span class="up">↑</span><span class="down">↓</span><span class="left">←</span><span class="right">→</span><span id="touch-stick"></span></div>
    <div id="touch-actions"><button data-code="KeyJ">射击<br>FIRE</button><button data-code="Space">跳跃<br>JUMP</button><button data-code="ShiftLeft">翻滚<br>ROLL</button><button data-code="KeyQ">换枪<br>SWAP</button><button data-code="KeyE" hidden></button></div>
    <div id="touch-tools"><button data-code="Escape">暂停<br>PAUSE</button><button id="touch-fullscreen">全屏<br>FULL</button></div>`;
  document.body.append(ui);
  const toggle = document.createElement('button');
  toggle.id = 'touch-toggle'; toggle.textContent = '触控 / Touch';
  document.body.append(toggle);
  const hint = document.createElement('div'); hint.id = 'rotate-hint';
  hint.innerHTML = '请将手机横过来游玩<br>Rotate your phone to landscape';
  document.body.append(hint);
  const portrait = matchMedia('(orientation: portrait)');
  const deck = window.clawfireDuo;
  const blockedByRotation = () => portrait.matches && !deck?.split;
  const navKeys = new Map();
  const keys = {KeyA:['a',65],KeyD:['d',68],KeyW:['w',87],KeyS:['s',83],KeyJ:['j',74],Space:[' ',32],ShiftLeft:['Shift',16],KeyQ:['q',81],KeyE:['e',69],Escape:['Escape',27]};
  const pointers = new Map(), counts = new Map();
  const actions = {KeyA:'move_left',KeyD:'move_right',KeyW:'aim_up',KeyS:'move_down',KeyJ:'shoot',Space:'jump',ShiftLeft:'roll',KeyQ:'ammo_next',KeyE:'interact',Escape:'pause'};
  let handler = null;
  let padPointer = null, ready = false;
  let enabled = matchMedia('(pointer: coarse)').matches;
  let manual = false, profile = 'ground', locale = 'en', interaction = '';
  const overrides = {
    ground: [{}, {}],
    flight: [{Space:'瞄准',ShiftLeft:'突进',KeyQ:'蓄力'}, {Space:'AIM',ShiftLeft:'DASH',KeyQ:'BEAM'}],
    chase: [{KeyJ:'机枪',KeyQ:'导弹'}, {KeyJ:'GUN',KeyQ:'MISSILE'}],
    duel: [{KeyJ:'攻击',ShiftLeft:'闪避',KeyQ:'反击'}, {KeyJ:'HIT',ShiftLeft:'DODGE',KeyQ:'COUNTER'}]
  };
  function key(code, pressed) {
    // Track the original event through a page change, including releases.
    const nav = pressed ? deck?.navigation(code) : navKeys.get(code);
    if (nav) {
      if (pressed) navKeys.set(code,nav); else navKeys.delete(code);
      canvas.dispatchEvent(new KeyboardEvent(pressed?'keydown':'keyup',{
        code:nav[0],key:nav[0],keyCode:nav[1],which:nav[1],bubbles:true,cancelable:true
      }));
      // Let Godot consume the synthetic menu key before restoring touch hints.
      if (pressed) requestAnimationFrame(() => requestAnimationFrame(markTouch));
      else markTouch();
      return;
    }
    if (handler) {handler(actions[code], pressed); return;}
    // Compatibility for previously exported packs without the action bridge.
    const [value, number] = keys[code];
    canvas.dispatchEvent(new KeyboardEvent(pressed ? 'keydown' : 'keyup', {
      code, key:value, keyCode:number, which:number, bubbles:true, cancelable:true,
      shiftKey:code === 'ShiftLeft' && pressed
    }));
  }
  function setKeys(id, next) {
    const old = pointers.get(id) || [];
    for (const code of old.filter(c => !next.includes(c))) {
      const count = (counts.get(code) || 1) - 1;
      counts.set(code, count); if (!count) key(code, false);
    }
    for (const code of next.filter(c => !old.includes(c))) {
      const count = counts.get(code) || 0;
      counts.set(code, count + 1); if (!count) key(code, true);
    }
    if (next.length) pointers.set(id, next); else pointers.delete(id);
    ui.querySelectorAll('[data-code]').forEach(b => b.classList.toggle('held', !!counts.get(b.dataset.code)));
  }
  const zone = document.getElementById('touch-zone');
  const pad = document.getElementById('touch-pad'), stick = document.getElementById('touch-stick');
  let originX = 0, originY = 0;
  function hidePad() {
    padPointer = null; stick.style.transform = ''; pad.style.display = 'none';
  }
  function releaseAll() {
    for (const id of [...pointers.keys()]) setKeys(id, []);
    hidePad();
  }
  function update() {
    releaseAll();
    ui.classList.toggle('enabled', ready && enabled);
    document.body.classList.toggle('touch-enabled', ready && enabled);
    if (handler) handler('layout', ready && enabled);
    toggle.ariaPressed = String(enabled);
    toggle.style.display = ready && (enabled || manual || navigator.maxTouchPoints > 0) ? 'block' : 'none';
  }
  window.clawfireTouchRelease = releaseAll;
  // Orientation is independent of the virtual controls. Switching them off
  // must not allow inputs through the rotate screen.
  function orientationChanged() {
    releaseAll();
    const blocked = blockedByRotation();
    for (const el of [canvas, ui, toggle, document.getElementById('loading')]) {
      if (el) el.inert = blocked;
    }
    if (handler) handler('portrait', blocked);
    if (!blocked && ready) canvas.focus();
  }
  if (portrait.addEventListener) portrait.addEventListener('change', orientationChanged);
  else portrait.addListener(orientationChanged);
  orientationChanged();
  window.clawfireSetTouchHandler = callback => {
    releaseAll();
    handler = callback;
    if (handler && blockedByRotation()) handler('portrait', true);
  };
  function markTouch() {if (handler) handler('touch', true);}
  // Canvas taps also choose touch hints in menus; merely enabling controls does not.
  canvas.addEventListener('pointerdown', e => {
    if (blockedByRotation() || e.pointerType !== 'touch') return;
    if (!manual && !enabled) { enabled = true; update(); }
    markTouch();
  });
  // On a hybrid laptop an external keyboard may belong to P2. Never cancel
  // P1's live gesture or override a deliberate toggle.
  window.addEventListener('keydown', e => {
    if (blockedByRotation()) {
      e.preventDefault(); e.stopImmediatePropagation(); return;
    }
    if (window.clawfireTouchCoop || !enabled || manual || !e.isTrusted || e.repeat || padPointer !== null || pointers.size) return;
    enabled = false; update();
  }, true);
  window.clawfireTouchMode = (next, state) => {
    profile = Object.hasOwn(overrides,next) ? next : 'ground';
    ui.dataset.profile = profile;
    document.body.dataset.controls = state;
    releaseAll();
    window.clawfireTouchLocale(locale);
  };
  window.clawfireTouchInteraction = action => {
    const next = ['capture','exit'].includes(action) ? action : '';
    if (next === interaction) return;
    // Release only the expired action, even if another finger is still firing.
    for (const [id,codes] of pointers) {
      if (codes.includes('KeyE')) setKeys(id, codes.filter(code => code !== 'KeyE'));
    }
    interaction = next;
    window.clawfireTouchLocale(locale);
  };
  window.clawfireTouchLocale = value => {
    locale = value;
    const en = locale === 'en';
    if (document.documentElement) document.documentElement.lang = en ? 'en' : 'zh-CN';
    document.title = en ? 'Clawfire Squad' : '喵弹突击';
    document.getElementById('touch-zone').ariaLabel = en ? 'Movement stick' : '移动摇杆';
    const labels = en ? {KeyJ:'FIRE',Space:'JUMP',ShiftLeft:'ROLL',KeyQ:'SWAP',KeyE:'',Escape:'PAUSE'} : {KeyJ:'射击',Space:'跳跃',ShiftLeft:'翻滚',KeyQ:'换枪',KeyE:'',Escape:'暂停'};
    Object.assign(labels,overrides[profile][Number(en)]);
    if (interaction === 'capture') labels.KeyE = en ? 'HOLD\nCLAIM' : '长按\n接管';
    if (interaction === 'exit') labels.KeyE = en ? 'EXIT' : '下车';
    ui.querySelectorAll('[data-code]').forEach(b => {
      b.textContent = b.title = b.ariaLabel = labels[b.dataset.code];
      b.hidden = (b.dataset.code === 'KeyE' && (profile !== 'ground' || !interaction)) ||
        (['duel','chase'].includes(profile) && b.dataset.code === 'Space') ||
        (profile === 'chase' && b.dataset.code === 'ShiftLeft');
    });
    const full = document.getElementById('touch-fullscreen');
    full.textContent = full.title = en ? 'Full screen' : '全屏';
    toggle.textContent = toggle.title = en ? 'Touch' : '触控';
    deck?.translate(en);
    hint.textContent = deck && navigator.maxTouchPoints
      ? (en ? 'Rotate to landscape or choose Dual in Layout' : '横屏游玩，或点「布局」选择双屏')
      : (en ? 'Rotate your phone to landscape' : '请将手机横过来游玩');
  };
  toggle.onclick = () => {
    if (blockedByRotation()) return;
    manual = true; enabled = !enabled; update();
    if (enabled) markTouch();
    canvas.focus();
  };
  window.clawfireTouchReady = () => {ready = true; update();};
  ui.querySelectorAll('[data-code]').forEach(button => {
    button.onpointerdown = e => {
      if (blockedByRotation() || button.hidden) return;
      e.preventDefault(); canvas.focus(); button.setPointerCapture(e.pointerId);
      markTouch();
      setKeys(e.pointerId, [button.dataset.code]);
    };
    for (const name of ['pointerup','pointercancel','lostpointercapture']) button.addEventListener(name,e => {setKeys(e.pointerId, []);});
    button.oncontextmenu = e => e.preventDefault();
  });
  function movePad(e) {
    if (padPointer !== e.pointerId) return;
    const radius = pad.getBoundingClientRect().width / 2 || 69;
    const x = (e.clientX-originX)/radius, y = (e.clientY-originY)/radius;
    const next = [];
    if (x < -.28) next.push('KeyA'); if (x > .28) next.push('KeyD');
    if (y < -.28) next.push('KeyW'); if (y > .28) next.push('KeyS');
    setKeys(e.pointerId,next);
    const distance = Math.max(1, Math.hypot(x,y));
    stick.style.transform = `translate(${x/distance*radius*.55}px,${y/distance*radius*.55}px)`;
  }
  zone.onpointerdown = e => {
    e.preventDefault(); if (blockedByRotation() || padPointer !== null || (e.button !== undefined && e.button !== 0)) return;
    canvas.focus(); padPointer=e.pointerId; originX=e.clientX; originY=e.clientY;
    markTouch();
    if (deck?.split) {
      const box=zone.getBoundingClientRect();
      originX=box.left+box.width/2; originY=box.top+box.height/2;
    } else {
      pad.style.left=`${originX}px`; pad.style.top=`${originY}px`; pad.style.display='block';
    }
    zone.setPointerCapture(e.pointerId); movePad(e);
  };
  zone.onpointermove = movePad;
  for (const name of ['pointerup','pointercancel','lostpointercapture']) zone.addEventListener(name,e => {
    if (padPointer !== e.pointerId) return;
    setKeys(e.pointerId,[]); hidePad();
  });
  zone.oncontextmenu = e => e.preventDefault();
  document.getElementById('touch-fullscreen').onclick = async () => {
    releaseAll();
    if (deck) return deck.fullscreen();
    try {
      if (document.fullscreenElement) { await document.exitFullscreen(); return; }
      await document.documentElement.requestFullscreen();
      if (!deck?.split && screen.orientation?.lock) await screen.orientation.lock('landscape');
    } catch (_) { /* iOS / embedded browsers can require manual rotation. */ }
    canvas.focus();
  };
  if (deck) {
    Object.assign(actions,{Digit1:'ammo_1',Digit2:'ammo_2',Digit3:'ammo_3'});
    deck.mount({
      pause() {key('Escape',true); key('Escape',false);},
      changed() {
        if (deck.split) {enabled=true; manual=true;}
        update(); orientationChanged();
      },
      slot(id,code) {
        if (code) {canvas.focus();markTouch();}
        setKeys(id,code?[code]:[]);
      }
    });
  }
  window.addEventListener('blur',releaseAll);
  window.addEventListener('pagehide',releaseAll);
  window.addEventListener('resize',releaseAll);
  document.addEventListener('visibilitychange',releaseAll);
})();
