/* Static Web release. No requests to a licensing server or player tracking.
 * Check both the asset host and, when visible, the embedding sites. An itch
 * upload runs on the shared game CDN, not on the author's profile hostname. */
window.clawfireAllowedSource = function() {
  function trusted(value, asset) {
    let url;
    try { url = new URL(value); } catch (_) { return false; }
    const host = url.hostname;
    if (['localhost','127.0.0.1','[::1]'].includes(host))
      return ['http:','https:'].includes(url.protocol);
    if (url.protocol !== 'https:' || url.port || url.username || url.password) return false;
    if (host === 'godothub.com' || host.endsWith('.godothub.com')) return true;
    if (host === 'madpineapple67.itch.io') return true;
    if (host === 'madpineapple67.github.io' && (!asset || url.pathname.startsWith('/clawfire-squad/'))) return true;
    if (host === 'clawfire-squad.edgeone.dev') return true;
    if (asset) return ['html-classic.itch.zone','html.itch.zone'].includes(host);
    return host === 'itch.io' || host === 'www.itch.io';
  }
  if (!trusted(location.href, true)) return false;
  if (window.top === window.self) return true;
  // Some browsers only expose the immediate referrer. Privacy settings can
  // suppress both, so in that case rely on the verified asset host.
  const parents = Array.from(location.ancestorOrigins || []);
  if (!parents.length && document.referrer) parents.push(document.referrer);
  return parents.every(origin => trusted(origin, false));
};

/* A protected build pins the exact manifest in the HTML. Each part is
 * authenticated before it can enter the engine. Leave debug exports plain. */
window.clawfireStartGame = async function(engine, config, onProgress, phase=()=>{}, release=null) {
  window.clawfireReleaseVerified = false;
  if (release) {
    phase('SOURCE');
    if (!window.clawfireAllowedSource()) throw new Error('Unsupported game host');
    phase('WEBCRYPTO');
    if (!window.crypto?.subtle) throw new Error('Secure browser required');
  }
  phase('MANIFEST');
  const response = await fetch('pack-manifest.json', {cache:'no-cache'});
  if (!response.ok) throw new Error('Cannot load resource manifest: HTTP '+response.status);
  let manifest, key;
  if (release) {
    phase('INTEGRITY');
    const data = await response.arrayBuffer();
    const sha = new Uint8Array(await window.crypto.subtle.digest('SHA-256', data));
    if (Array.from(sha, b=>b.toString(16).padStart(2,'0')).join('') !== release.manifest)
      throw new Error('Mismatched release manifest');
    manifest = JSON.parse(new TextDecoder().decode(data));
    if (manifest.format !== 'clawfire-v1' || manifest.size !== config.fileSizes['index.pck'])
      throw new Error('Mismatched game pack');
    key = await window.crypto.subtle.importKey('raw',
      Uint8Array.from(atob(release.key), x=>x.charCodeAt(0)), 'AES-GCM', false, ['decrypt']);
  } else {
    manifest = await response.json();
    if (manifest.format) throw new Error('Missing release configuration');
  }
  if (!Number.isSafeInteger(manifest.size) || manifest.size <= 0 ||
      !Array.isArray(manifest.parts) || !manifest.parts.length ||
      manifest.parts.some(p => !/^index\.pck\.part-\d+\.bin$/.test(p.file) || !Number.isSafeInteger(p.size) || p.size <= 0) ||
      manifest.parts.reduce((n,p)=>n+p.size,0) !== manifest.size) throw new Error('Invalid resource manifest');
  phase('ENGINE');
  await engine.init(config.executable);
  phase('MEMORY');
  let bytes = new Uint8Array(manifest.size);
  let offset = 0;
  onProgress(0,manifest.size);
  async function loadPart(part,index,retry) {
    const result = await fetch(part.file,retry ? {cache:'reload'} : {});
    if (!result.ok) throw new Error('Cannot load '+part.file+': HTTP '+result.status);
    const end = offset + part.size;
    if (release) {
      const wire = await result.arrayBuffer();
      if (wire.byteLength !== part.size+16) throw new Error('Incomplete resource part: '+part.file);
      const iv = new Uint8Array(12);
      new DataView(iv.buffer).setUint32(8,index,false);
      const additionalData = new TextEncoder().encode([manifest.format,part.file,manifest.size,part.size].join('|'));
      let plain;
      try {
        plain = await window.crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData},key,wire);
      } catch (error) {
        if (retry) phase('INTEGRITY');
        throw error;
      }
      bytes.set(new Uint8Array(plain),offset);
      offset=end;
      onProgress(offset,manifest.size);
    } else if (result.body) {
      const reader = result.body.getReader();
      try {
        while (true) {
          const {done,value} = await reader.read();
          if (done) break;
          if (offset+value.length>end) throw new Error('Oversized resource part: '+part.file);
          bytes.set(value,offset); offset+=value.length;
          onProgress(offset,manifest.size);
        }
      } catch(error) { await reader.cancel().catch(()=>{}); throw error; }
      finally { reader.releaseLock(); }
    } else {
      const chunk = new Uint8Array(await result.arrayBuffer());
      if (chunk.length!==part.size) throw new Error('Incomplete resource part: '+part.file);
      bytes.set(chunk,offset);offset+=chunk.length;
      onProgress(offset,manifest.size);
    }
    if (offset!==end) throw new Error('Incomplete resource part: '+part.file);
  }
  for (const [index,part] of manifest.parts.entries()) {
    phase('PART-'+(index+1)+'/'+manifest.parts.length);
    const begin = offset;
    try {
      await loadPart(part,index,false);
    } catch (error) {
      // Overwrite only the interrupted part. Never restart the engine or allocate a second pack.
      offset = begin;
      onProgress(offset,manifest.size,true);
      await new Promise(resolve=>setTimeout(resolve,650));
      await loadPart(part,index,true);
    }
  }
  phase('START');
  await engine.preloadFile(bytes.buffer, 'index.pck');
  bytes = null;
  window.clawfireReleaseVerified = !!release;
  await engine.start({args:['--main-pack','index.pck',...(config.args || [])]});
};
