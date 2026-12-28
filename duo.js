// The upper surface owns the Godot canvas. The lower one reuses the P1 touch bridge.
window.clawfireDuo = (() => {
  const by = id => document.getElementById(id);
  const body = document.body;
  const canvas = by('canvas');
  const vertical = matchMedia('(vertical-viewport-segments: 2)');
  const folded = matchMedia('(device-posture: folded)');
  // Pages and /duo/ share an origin. Preview preferences must not opt a player into Dual.
  const main = !!document.currentScript?.hasAttribute('data-main');
  const pref = main ? 'clawfire.layout.1' : 'clawfire.duo.layout.1';
  const labels = {
    fishbone:['鱼骨','Fishbone'], cat_litter:['霰弹','Litter'], bouncing_yarn:['毛线球','Yarn'],
    sparrow:['麻雀','Sparrow'], needle:['缝衣针','Needle'], sardine:['沙丁鱼','Sardine'], static:['毛刷','Static']
  };
  const arrows = {KeyA:['ArrowLeft',37],KeyD:['ArrowRight',39],KeyW:['ArrowUp',38],KeyS:['ArrowDown',40]};
  let en=true, mode=main?'classic':'split', fraction=.5, bridge, loadout, lastLayout='', seam=false;
  try {
    const saved=JSON.parse(localStorage.getItem(pref));
    if (['auto','split','classic'].includes(saved?.mode)) mode=saved.mode;
    if (saved?.fraction>=.32 && saved.fraction<=.68) fraction=Number(saved.fraction);
  } catch (_) {}
  function remember() {
    try {localStorage.setItem(pref,JSON.stringify({mode,fraction}));} catch (_) {}
  }
  const api={split:false,translate,mount,navigation,fullscreen,resolution};
  function resolution(quality) {
    const height=[720,540,360][quality] || 540;
    if(canvas.height===height) return;
    canvas.width=height*16/9;
    canvas.height=height;
  }
  const tr=(zh,english)=>en?english:zh;
  const panel=document.createElement('section');
  panel.id='deck';
  panel.innerHTML=`
    <div class="deck-rail"><span class="plate">CF <b>03</b></span><span id="profile"></span><i></i></div>
    <div id="telemetry"><div id="slots"></div><div id="standby">
      <svg viewBox="0 0 80 58" width="72" fill="currentColor" aria-hidden="true">
        <path d="M10 4l18 9h24L70 4v33L53 53H27L10 37zm7 11v19l13 12h20l13-12V15l-10 5H27z" fill-rule="evenodd"/>
        <path d="M22 25l12 3v6h-6zm36 0l-12 3v6h6zm-22 9h8l-4 5z"/>
      </svg><strong id="tip"></strong><span id="subtip"></span>
    </div></div>
    <div class="deck-foot"><i></i><b>CLAWFIRE</b> &nbsp; / &nbsp; DUO &nbsp; 0.9.3<i></i></div>`;
  const settings=document.createElement('div');
  settings.id='layout-tools';
  settings.innerHTML=`<button id="layout-open" aria-expanded="false"></button>
    <div id="layout-box" hidden>
      <div id="choices"><button data-mode="split"></button><button data-mode="auto"></button><button data-mode="classic"></button></div>
      <label id="split-caption" for="divider"></label>
      <div id="tuning"><input id="divider" type="range" min="32" max="68" step="0.5"><button id="center-fold"></button></div>
      <small id="explain"></small>
      <section id="screen-help" hidden aria-live="polite">
        <strong></strong><p></p><p></p>
      </section>
      <div id="layout-buttons"><button id="screen-open"></button><button id="close-layout"></button></div>
    </div>`;
  const probe=document.createElement('div');
  probe.id='duo-geometry';
  body.append(panel,settings,probe);
  const slots=[0,1,2].map(i=>{
    const b=document.createElement('button');
    b.innerHTML='<i></i><span></span><strong></strong>';
    b.onpointerdown=e=>{
      if (b.disabled || e.button!==0) return;
      e.preventDefault(); b.setPointerCapture(e.pointerId);
      bridge.slot(e.pointerId,'Digit'+(i+1));
    };
    for (const name of ['pointerup','pointercancel','lostpointercapture'])
      b.addEventListener(name,e=>bridge.slot(e.pointerId,null));
    by('slots').append(b);
    return b;
  });
  window.clawfireDeckLoadout=json=>{
    loadout=json?JSON.parse(json):null;
    renderSlots();
  };
  function renderSlots() {
    const active=loadout && body.dataset.controls==='play' && !body.classList.contains('game-paused');
    panel.classList.toggle('armed',!!active);
    if (!active) return;
    slots.forEach((b,i)=>{
      const [id,count,open]=loadout[1][i]||['',0,false];
      const row=Object.keys(labels).indexOf(id);
      const name=labels[id]?.[Number(en)]||'—';
      b.disabled=!open || (i>0 && count<=0);
      b.setAttribute('aria-pressed',String(i===loadout[0]));
      b.firstElementChild.style.backgroundPosition='0 '+(100*row/6)+'%';
      b.firstElementChild.style.visibility=row<0?'hidden':'visible';
      b.children[1].textContent=name;
      b.lastElementChild.textContent=open?String(Math.max(0,count)).padStart(2,'0'):'–';
      b.ariaLabel=name+' '+b.lastElementChild.textContent;
    });
  }
  // Layout coordinates are CSS pixels. Browser toolbars need not take up equal space on each side.
  function segments() {
    const rects=Array.from(window.viewport?.segments || window.getWindowSegments?.() || []);
    if (rects.length===2) {
      rects.sort((a,b)=>a.top-b.top);
      if (rects[0].bottom<=rects[1].top && rects[0].width>innerWidth*.7) return [rects[0].bottom,rects[1].top];
    }
    if (vertical.matches) {
      const style=getComputedStyle(probe),top=parseFloat(style.top);
      if (top>0) return [top,top+parseFloat(style.height)];
    }
    return null;
  }
  function position() {
    const w=innerWidth,h=innerHeight,raw=segments();
    seam=!!raw && raw[0]>100 && raw[1]<h-130;
    const split=mode==='split'||(mode==='auto'&&(seam||vertical.matches||(h>=w*.88 &&
      (folded.matches||navigator.devicePosture?.type==='folded'||!('devicePosture' in navigator)))));
    const cut=Math.round(h*fraction);
    const [top,bottom]=split?(seam?raw:[cut,cut]):[h,h];
    const css=getComputedStyle(probe);
    const left=parseFloat(css.paddingLeft),right=parseFloat(css.paddingRight);
    const y=parseFloat(css.paddingTop),foot=parseFloat(css.paddingBottom);
    const dw=Math.max(1,w-left-right),dh=Math.max(1,h-bottom-foot);
    const viewW=Math.min(dw,(top-y-(split?4:foot))*16/9);
    const viewH=viewW*9/16;
    const unit=Math.min(dw/710,dh/315,1.6);
    const vars={x:left,topH:top,deckY:bottom,dw,dh,viewY:y+(top-y-viewH-(split?4:foot))/2,
      viewX:left+(dw-viewW)/2,vw1:viewW/100,viewW,viewH,u:unit};
    for(const [name,val] of Object.entries(vars)) body.style.setProperty('--'+name,val+'px');
    const prev=api.split;
    api.split=split;
    body.classList.toggle('duo',split);
    body.classList.toggle('short-deck',dh<245);
    body.classList.toggle('narrow-deck',dw<510);
    const metrics=[w,h,split,top,bottom].join(':');
    if (metrics!==lastLayout) {
      lastLayout=metrics;
      window.clawfireTouchRelease?.();
      if (bridge && prev!==split) bridge.changed();
    }
    updateSettings();
  }
  function navigation(code) {
    if (!api.split || body.dataset.deckMode==='battle' || code==='Escape') return null;
    const film=body.dataset.controls==='film';
    if (code==='KeyJ') return film?['Escape',27]:['Enter',13];
    if (code==='Space') return film?['Enter',13]:['Escape',27];
    return arrows[code];
  }
  function updateSettings() {
    by('layout-open').hidden=main && !api.split && !matchMedia('(any-pointer: coarse)').matches;
    by('layout-open').textContent=tr('布局','Layout');
    by('layout-open').ariaLabel=tr('掌机布局','Screen layout');
    const names={split:tr('双屏','Dual'),auto:tr('自动','Auto'),classic:tr('横屏','Classic')};
    for(const btn of settings.querySelectorAll('[data-mode]')){
      btn.textContent=names[btn.dataset.mode];
      btn.setAttribute('aria-pressed',String(btn.dataset.mode===mode));
    }
    by('divider').value=fraction*100;
    by('tuning').hidden=seam||!api.split;
    by('split-caption').textContent=api.split?(seam?tr('已识别折痕','Hinge detected'):tr('分屏位置','Split position')+'  '+(fraction*100).toFixed(1)+'%'):'';
    by('center-fold').textContent=tr('居中','Center');
    by('explain').textContent=api.split?tr('将分界线对齐折痕。上屏可以直接点按。','Align the divider with the fold. You can tap the top screen.'):tr('横屏游玩。切换到双屏可手动调整折痕。','Play in landscape or select Dual to position the fold.');
    by('close-layout').textContent=tr('完成','Done');
    updateScreen();
  }
  function translate(english) {
    en=english;updateSettings();
    if(bridge) refresh();
  }
  function refresh(){
    const ui=by('touch-ui');
    const type=ui.dataset.profile||'ground';
    const playing=body.dataset.controls==='play'&&!body.classList.contains('game-paused');
    const story=['story','film'].includes(body.dataset.controls);
    const state=playing?'battle':story?'story':'menu';
    if(body.dataset.deckMode!==state){
      window.clawfireTouchRelease();
      body.dataset.deckMode=state;
    }
    const names={ground:tr('地面战','GROUND'),chase:tr('追逐','CHASE'),duel:tr('决斗','DUEL'),flight:tr('空战','FLIGHT')};
    const pre=!!by('loading');
    by('profile').textContent=pre?tr('掌机模式','DUAL SCREEN'):playing?names[type]:story?tr('剧情','STORY'):body.classList.contains('in-prep')?tr('整备','ARMORY'):tr('菜单','MENU');
    by('tip').textContent=pre?tr('点上屏开始','Tap Play above'):playing?names[type]:story?tr('剧情控制','Story controls'):tr('点按上屏','Tap the top screen');
    by('subtip').textContent=pre?tr('布局可调折痕','Layout adjusts split'):story?tr('也可点按上屏','Or tap above'):playing?'P1':tr('或使用下方按键','Or use the controls');
    for(const b of ui.querySelectorAll('#touch-actions button')){
      const code=b.dataset.code;
      if(code==='Space') b.hidden=(playing||!api.split)&&['duel','chase'].includes(type);
      const confirm=body.dataset.controls==='film'?tr('暂停','Pause'):story?tr('继续','Next'):tr('确定','OK');
      const nav=code==='KeyJ'?confirm:code==='Space'?(story?tr('长按跳过','Hold skip'):tr('返回','Back')):'';
      b.dataset.legend=playing?b.title:nav;
      if(api.split) b.ariaLabel=b.dataset.legend||b.title;
      else b.ariaLabel=b.title;
    }
    renderSlots();
  }
  const appMode=matchMedia('(display-mode: standalone)');
  const installed=()=>navigator.standalone===true || appMode.matches;
  const fullElement=()=>document.fullscreenElement || document.webkitFullscreenElement;
  const root=document.documentElement;
  function updateScreen(){
    const active=!!fullElement();
    const label=active?tr('退出全屏','Exit full screen'):tr('全屏','Full screen');
    const button=by('touch-fullscreen');
    button.title=button.ariaLabel=label;
    button.setAttribute('aria-pressed',String(active));
    by('screen-open').textContent=label;
    const redundant=installed()&&!active;
    button.hidden=by('screen-open').hidden=redundant;
  }
  function explainScreen(exiting){
    const apple=/iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (navigator.maxTouchPoints>1 && /Mac/.test(navigator.platform));
    const [heading,primary,secondary]=by('screen-help').children;
    heading.textContent=exiting?tr('无法退出全屏','Could not exit full screen'):
      tr('浏览器未进入全屏','The browser did not enter full screen');
    primary.textContent=exiting?tr('请使用浏览器的退出全屏按钮。','Use the browser’s exit full screen control.'):
      apple?tr('在 Safari 的页面菜单中点「共享」→「添加到主屏幕」，开启「作为网页 App 打开」。',
        'In Safari, tap Share → Add to Home Screen. Turn on Open as Web App.'):
      tr('请用系统浏览器打开游戏，再从浏览器菜单选择全屏或安装应用。',
        'Open the game in your browser and use its full screen or install option.');
    secondary.textContent=exiting?'':apple?
      tr('点「添加」，再从主屏幕启动游戏。临时游玩也可在页面菜单中找「隐藏工具栏」。',
        'Tap Add, then launch from the Home Screen. For this session, look for Hide Toolbar in the page menu.'):
      tr('如果已添加到主屏幕，请从主屏幕图标启动。','If installed, launch from the Home Screen icon.');
    show(true,true);
  }
  let screenTimer;
  function screenChanged(){
    clearTimeout(screenTimer);
    if (!by('screen-help').hidden) show(false);
    position();
  }
  async function fullscreen(){
    window.clawfireTouchRelease?.();
    clearTimeout(screenTimer);
    const exiting=!!fullElement();
    const fn=exiting?(document.exitFullscreen||document.webkitExitFullscreen):
      (root.requestFullscreen||root.webkitRequestFullscreen);
    if(!fn || (!exiting && (document.fullscreenEnabled??document.webkitFullscreenEnabled)===false)){
      explainScreen(exiting);
      return;
    }
    if(!by('layout-box').hidden) show(false);
    const failed=()=>{if(!!fullElement()===exiting) explainScreen(exiting);};
    // Some WebKit variants return void and do not send an error on denial.
    screenTimer=setTimeout(failed,1600);
    try {
      await fn.call(exiting?document:root);
    } catch (_) {
      clearTimeout(screenTimer);
      failed();
      return;
    }
    if (!api.split && !exiting && fullElement()) {
      try {await screen.orientation?.lock?.('landscape');} catch (_) {}
    }
    canvas.focus();
  }
  function show(open,help=false){
    window.clawfireTouchRelease?.();
    if(open && by('layout-box').hidden && body.dataset.deckMode==='battle') {
      const pause=by('touch-tools').querySelector('[data-code="Escape"]');
      if(pause && !pause.hidden) bridge.pause();
    }
    by('screen-help').hidden=!help;
    by('layout-box').classList.toggle('help',help);
    by('layout-box').hidden=!open;
    if(open) by('layout-box').scrollTop=0;
    by('layout-open').setAttribute('aria-expanded',String(open));
    if (!open) canvas.focus();
  }
  function mount(callbacks) {
    bridge=callbacks;
    resolution(main && !matchMedia('(pointer: coarse)').matches ? 0 : 1);
    by('layout-open').onclick=()=>show(by('layout-box').hidden);
    by('close-layout').onclick=()=>show(false);
    by('screen-open').onclick=fullscreen;
    for (const name of ['fullscreenchange','webkitfullscreenchange'])
      document.addEventListener(name,screenChanged);
    appMode.addEventListener?.('change',updateScreen);
    by('divider').oninput=e=>{fraction=Number(e.target.value)/100;position();remember();};
    by('center-fold').onclick=()=>{fraction=.5;position();remember();};
    for(const b of settings.querySelectorAll('[data-mode]')) b.onclick=()=>{
      mode=b.dataset.mode;position();refresh();remember();
    };
    const observer=new MutationObserver(refresh);
    observer.observe(body,{attributes:true,attributeFilter:['class','data-controls'],childList:true});
    observer.observe(by('touch-ui'),{attributes:true,attributeFilter:['data-profile']});
    for (const m of [vertical,folded]) m.addEventListener?.('change',position);
    navigator.devicePosture?.addEventListener?.('change',position);
    window.addEventListener('resize',position);
    window.visualViewport?.addEventListener('resize',position);
    window.addEventListener('pageshow',position);
    position();refresh();
  }
  return api;
})();
