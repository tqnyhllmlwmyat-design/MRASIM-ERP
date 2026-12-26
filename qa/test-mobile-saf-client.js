'use strict';
// Engineering client contract: emulate only the browser message transport;
// no Android device, picker, native save or business acceptance claim.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{webcrypto}=require('node:crypto');
const src=fs.readFileSync('src/public/js/native-files.js','utf8');
const listeners=new Map(),docListeners=new Map(),sends=[];
const box={location:new URL('https://app.mrasim.invalid/#/catalog'),URL,Uint8Array,crypto:webcrypto,Promise,Map,Array,Object,String,JSON,
 MrasimNative:{},btoa:s=>Buffer.from(s,'binary').toString('base64'),setTimeout:(fn,ms)=>setTimeout(fn,ms).unref(),alert:()=>{},
 addEventListener:(name,fn)=>listeners.set(name,fn),removeEventListener:(name)=>listeners.delete(name),
 document:{addEventListener:(name,fn)=>docListeners.set(name,fn)}};
box.window=box;box.top=box;vm.createContext(box);vm.runInContext(src,box);
assert.equal(typeof box.MrasimFiles.arm,'function','Native per-document challenge arming absent');
const nonce='a'.repeat(32);assert.equal(box.MrasimFiles.arm(nonce),true);
assert.equal(box.MrasimFiles.arm('b'.repeat(32)),false,'Challenge must not be replaced');
const foreign={start(){throw Error('foreign port accepted')}};
function event(data,source,origin,isTrusted,port){return {data,source,origin,isTrusted,ports:[port]};}
const attach=listeners.get('message');
attach(event('MRASIM_FILES_V1:'+nonce,{},'https://evil.example',true,foreign));
attach(event('MRASIM_FILES_V1:'+nonce,null,'https://evil.example',true,foreign));
attach(event('MRASIM_FILES_V1:'+nonce,null,'',false,foreign));
attach(event('MRASIM_FILES_V1:'+'b'.repeat(32),null,'',true,foreign));
let ok=true;
const port={start(){},postMessage(raw){const j=JSON.parse(raw);sends.push(j);queueMicrotask(()=>this.onmessage({data:JSON.stringify({id:j.id,ok})}));}};
attach(event('MRASIM_FILES_V1:'+nonce,null,'',true,port));
assert.equal(listeners.has('message'),false);
(async()=>{
 const name='mrasim-external-0123456789abcdef0123456789abcdef-1.mrasimaccess';
 const bytes=new Uint8Array([123,125]);
 assert.equal(await box.MrasimFiles.saveBytes(bytes,name,'application/octet-stream'),true);
 assert.equal(sends[0].name,name);assert.equal(sends[0].data,'e30=');
 ok=false;assert.equal(await box.MrasimFiles.saveBytes(bytes,name,'application/octet-stream'),false);
 await assert.rejects(box.MrasimFiles.saveBytes(bytes,'secret.p12','application/octet-stream'));
 await assert.rejects(box.MrasimFiles.saveBytes(new Uint8Array(16385),name,'application/octet-stream'));
 const click=docListeners.get('click');
 function clickCase(href,trusted){let intercepted=false;click({isTrusted:trusted,defaultPrevented:false,button:0,target:{closest:()=>({getAttribute:()=>href})},preventDefault(){intercepted=true;},stopImmediatePropagation(){}});return intercepted;}
 assert.equal(clickCase('api.php?r=backup&id='+'a'.repeat(32),true),false);
 assert.equal(clickCase('https://evil.example/api.php?r=file&id='+'a'.repeat(32),true),false);
 assert.equal(clickCase('api.php?r=file&r=backup&id='+'a'.repeat(32),true),false);
 assert.equal(clickCase('api.php?r=file&id='+'a'.repeat(32),false),false);
 ok=true;assert.equal(clickCase('api.php?r=file&id='+'a'.repeat(32),true),true);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(sends.at(-1).kind,'attachment');assert.equal(sends.at(-1).attachmentId,'a'.repeat(32));
 console.log('PASS native channel challenge, foreign/window/synthetic refusal, signed save/cancel/type caps, exact trusted attachment click (engineering mock only)');
})().catch(e=>{console.error(e);process.exitCode=1;});
