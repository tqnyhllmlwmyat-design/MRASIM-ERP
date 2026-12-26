/* Bundled Android-only SAF client. Native transfers a capability to the
 * exact trusted main frame; desktop browser keeps its ordinary downloads. */
(() => {
  'use strict';
  if (window.top!==window || location.origin!=='https://app.mrasim.invalid' || !globalThis.MrasimNative) return;
  let port=null,nonce=null;
  function arm(value){
    if(port||nonce||typeof value!=='string'||!/^[a-f0-9]{32}$/.test(value))return false;
    nonce=value;return true;
  }
  const waiting=new Map();
  const ready=new Promise(resolve=>{
    window.addEventListener('message',function attach(event){
      if(!nonce||event.data!=='MRASIM_FILES_V1:'+nonce||!event.isTrusted||event.source!==null||
         !['','null',location.origin].includes(event.origin)||!event.ports||event.ports.length!==1||port)return;
      nonce=null;port=event.ports[0];window.removeEventListener('message',attach);
      port.onmessage=event=>{
        try{const answer=JSON.parse(event.data);const reply=waiting.get(answer.id);
          if(reply){waiting.delete(answer.id);reply(answer.ok===true);}
        }catch{}
      };
      port.start();resolve(port);
    });
  });
  const fail=()=>new Error('تعذّر حفظ الملف أو أُلغي الاختيار.');
  async function send(fields){
    await Promise.race([ready,new Promise((_,reject)=>setTimeout(()=>reject(fail()),8000))]);
    if(!port)throw fail();
    const id=Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
    return new Promise((resolve,reject)=>{
      waiting.set(id,resolve);
      try{port.postMessage(JSON.stringify({id,...fields}));}catch{waiting.delete(id);reject(fail());}
    });
  }
  async function saveBytes(bytes,name,mime='application/octet-stream'){
    if(!(bytes instanceof Uint8Array)||bytes.length<1||typeof name!=='string')throw fail();
    const invite=/^mrasim-external-[a-f0-9]{32}-[1-9][0-9]{0,3}\.mrasimaccess$/.test(name);
    const proof=/^mrasim-external-recovery-[a-f0-9]{32}\.mrasimrecovery$/.test(name);
    const request=/^mrasim-[a-f0-9]{8}\.mrasimrecoveryrequest$/.test(name);
    if ((!invite&&!proof&&!request)||bytes.length>(request?4096:16384)||!['application/octet-stream','application/json'].includes(mime))throw fail();
    let binary='';for(let i=0;i<bytes.length;i+=4096)binary+=String.fromCharCode(...bytes.subarray(i,i+4096));
    return send({kind:'save',name,mime,data:btoa(binary)});
  }
  Object.defineProperty(globalThis,'MrasimFiles',{value:Object.freeze({saveBytes,arm}),writable:false,configurable:false});
  document.addEventListener('click',event=>{
    if(!event.isTrusted||event.defaultPrevented||event.button!==0)return;
    const a=event.target?.closest?.('a[href]');if(!a)return;
    let u;try{u=new URL(a.getAttribute('href'),location.href);}catch{return;}
    if(u.origin!==location.origin||u.pathname!=='/api.php'||u.hash||u.searchParams.getAll('r').length!==1||
       u.searchParams.get('r')!=='file'||u.searchParams.getAll('id').length!==1||
       Array.from(u.searchParams.keys()).some(key=>key!=='r'&&key!=='id'))return;
    const id=u.searchParams.get('id');if(!/^[a-f0-9]{32}$/.test(id))return;
    event.preventDefault();event.stopImmediatePropagation();
    void send({kind:'attachment',attachmentId:id}).then(ok=>{if(!ok)alert('تعذّر حفظ المرفق أو أُلغي الاختيار.');},()=>alert('تعذّر حفظ المرفق.'));
  },true);
})();
