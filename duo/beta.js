/* Local diagnostics only. No account, tracking ID, form endpoint or page URL. */
(() => {
  const layer=document.getElementById('copy-sheet');
  const box=document.getElementById('report-text');
  const note=document.getElementById('report-note');
  const copy=document.getElementById('report-copy');
  const done=document.getElementById('report-back');
  let previous;
  const zh=()=>document.documentElement.lang==='zh-CN';
  let warningTimer;
  window.clawfireSaveWarning=()=>{
    const notice=document.getElementById('save-warning');
    notice.textContent=zh()?'浏览器无法保存本次进度。关闭页面后将丢失未保存的进度。':'Save failed. Unsaved progress will be lost if you close this page.';
    notice.hidden=false;
    clearTimeout(warningTimer);
    warningTimer=setTimeout(()=>{notice.hidden=true;},6000);
  };
  window.clawfireEnvironment=()=>{
    const ua=navigator.userAgent;
    const os=/iPhone|iPad|iPod/.test(ua)||(/Macintosh/.test(ua)&&navigator.maxTouchPoints>1)?'iOS':
      /Android/.test(ua)?'Android':/Windows/.test(ua)?'Windows':/Macintosh/.test(ua)?'macOS':/Linux/.test(ua)?'Linux':'Web';
    const browser=/Edg\w*\//.test(ua)?'Edge':/Firefox|FxiOS/.test(ua)?'Firefox':/Chrome|CriOS/.test(ua)?'Chrome':/Safari/.test(ua)?'Safari':'Web';
    return os+' / '+browser+' '+innerWidth+'×'+innerHeight;
  };
  async function copyText(){
    const value=box.value;
    let copied=false;
    try{
      if(navigator.clipboard?.writeText){
        await navigator.clipboard.writeText(value);
        copied=true;
      }
    } catch (_) {}
    if(layer.hidden || box.value!==value)return;
    if(!copied){
      box.focus();box.select();box.setSelectionRange(0,box.value.length);
    }
    note.textContent=copied?(zh()?'已复制。请回发布页粘贴，补充问题描述。':'Copied. Paste on the game page and describe the issue.'):
      (zh()?'请长按下方文字复制，或截图保存。':'Select and copy the text below, or take a screenshot.');
  }
  function close(){
    layer.hidden=true;
    if(previous?.isConnected)previous.focus();else document.getElementById('canvas')?.focus();
  }
  window.clawfireCopyReport=text=>{
    previous=document.activeElement;
    document.getElementById('report-heading').textContent=zh()?'公测反馈':'Beta feedback';
    note.textContent=zh()?'可手动复制下方信息。':'You can copy the details below.';
    copy.textContent=zh()?'复制':'Copy';
    done.textContent=zh()?'返回':'Back';
    box.value=text;
    layer.hidden=false;
    done.focus();
    copyText();
    return true;
  };
  copy.onclick=copyText;
  done.onclick=close;
  window.addEventListener('keydown',event=>{
    if(layer.hidden)return;
    event.stopImmediatePropagation();
    if(event.key==='Escape'){event.preventDefault();close();}
    if(event.key==='Tab'){
      event.preventDefault();
      const items=[box,copy,done];
      items[(items.indexOf(document.activeElement)+(event.shiftKey?2:1))%3].focus();
    }
  },true);
})();
