// Duo only. The MP3 bytes come from the verified game pack. Let the browser
// stream compressed audio while the game thread renders or loads the next room.
(() => {
  const Context = window.AudioContext || window.webkitAudioContext;
  if (!Context || !new Audio().canPlayType('audio/mpeg')) return;
  let ctx, master, current, pitch=1;
  const tracks = new Set();
  const music = {state:'idle', play, stop, mix};
  document.getElementById('start').addEventListener('click', () => {
    try {
      ctx=new Context({latencyHint:'playback'});
      master=ctx.createGain();
      master.gain.value=0;
      master.connect(ctx.destination);
      ctx.resume().catch(()=>{ music.state='failed'; });
      window.clawfireMusic=music;
    } catch (_) { /* The regular Godot player remains available. */ }
  },{once:true,capture:true});

  function discard(t) {
    if(!tracks.delete(t)) return;
    clearTimeout(t.timer);
    t.audio.onended=t.audio.onerror=null;
    t.audio.pause();
    t.audio.removeAttribute('src');
    t.audio.load();
    t.source.disconnect();
    t.gain.disconnect();
    URL.revokeObjectURL(t.url);
  }
  function silence(t,seconds) {
    if (!seconds || t.audio.paused) return discard(t);
    const volume=t.gain.gain;
    const initial=volume.value;
    volume.cancelScheduledValues(ctx.currentTime);
    volume.setValueAtTime(initial,ctx.currentTime);
    volume.linearRampToValueAtTime(0,ctx.currentTime+seconds);
    t.timer=setTimeout(()=>discard(t),seconds*1000+60);
  }
  function failed(t) {
    if(current===t && !document.hidden){
      current=null;
      for (const old of tracks) discard(old);
      music.state='failed';
    }
  }
  function start(t) {
    if(document.hidden || current!==t) return;
    ctx.resume().catch(()=>failed(t));
    t.audio.play().then(()=>{
      if(current!==t || document.hidden || t.started) return;
      t.started=true;
      const now=ctx.currentTime;
      t.gain.gain.setValueAtTime(0,now);
      t.gain.gain.linearRampToValueAtTime(1,now+t.fade);
      for(const old of tracks) if(old!==t) silence(old,t.fade);
    }).catch(()=>failed(t));
  }
  function play(name,base64,loop,fade) {
    try {
      if (ctx.state==='closed') throw new Error('Audio context closed');
      // Rapid retries and stage changes never leave a third decoder running.
      for(const t of tracks) if(t!==current || !t.started) discard(t);
      const bytes=typeof Uint8Array.fromBase64==='function' ? Uint8Array.fromBase64(base64) :
        decode(base64);
      const audio=new Audio();
      audio.loop=loop;
      audio.preservesPitch=false;
      audio.playbackRate=pitch;
      const source=ctx.createMediaElementSource(audio);
      const gain=ctx.createGain();
      gain.gain.value=0;
      source.connect(gain).connect(master);
      const url=URL.createObjectURL(new Blob([bytes],{type:'audio/mpeg'}));
      const t={name,audio,source,gain,url,fade,started:false};
      tracks.add(t);
      current=t;
      music.state='playing';
      audio.onended=()=>{
        if(current!==t) return;
        current=null;
        music.state='ended';
        discard(t);
      };
      audio.onerror=()=>failed(t);
      audio.src=url;
      start(t);
    } catch (_) {
      stop(0);
      music.state='failed';
    }
  }
  function decode(data) {
    const binary=atob(data);
    const out=new Uint8Array(binary.length);
    for(let i=0;i<out.length;i++) out[i]=binary.charCodeAt(i);
    return out;
  }
  function mix(gain,speed) {
    pitch=speed;
    master.gain.setTargetAtTime(gain,ctx.currentTime,.012);
    for(const t of tracks) t.audio.playbackRate=pitch;
  }
  function stop(seconds) {
    current=null;
    music.state='idle';
    for(const t of tracks) {
      clearTimeout(t.timer);
      silence(t,seconds);
    }
  }
  function background(){
    for(const t of tracks) {
      if(t===current) t.audio.pause();
      else discard(t);
    }
  }
  function resume(){
    if(current && !document.hidden && (current.audio.paused || ctx.state!=='running')) start(current);
  }
  document.addEventListener('visibilitychange',()=>document.hidden?background():resume());
  window.addEventListener('pagehide',background);
  window.addEventListener('pageshow',resume);
  window.addEventListener('pointerdown',resume,{passive:true});
})();
