import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdir, mkdtemp, readFile, writeFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const root=fileURLToPath(new URL('../',import.meta.url));
const evidence=path.join(root,'.local','transfer-browser');
await mkdir(evidence,{recursive:true});
const profile=await mkdtemp(path.join(evidence,'profile-'));
const assets=new Map();
assets.set('/kiosk',{type:'text/html',body:await readFile(path.join(root,'dist-kiosk/kiosk.html'))});
const types={'.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml','.png':'image/png','.ttf':'font/ttf','.jpg':'image/jpeg'};
for(const folder of ['kiosk-static','kiosk-assets']) for(const filename of await readdir(path.join(root,'dist-kiosk',folder))){
  const type=types[path.extname(filename)];if(type)assets.set('/'+folder+'/'+filename,{type,body:await readFile(path.join(root,'dist-kiosk',folder,filename))});
}
const requests=[];
let available=true,verified=false;
const server=createServer((req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1');
  const json=(status,body)=>res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'}).end(JSON.stringify(body));
  if(url.pathname.startsWith('/kiosk-api/')){
    requests.push({path:url.pathname,method:req.method});
    if(url.pathname.endsWith('/config'))return json(200,{available,identityOnly:true,executionEnabled:false});
    if(url.pathname.endsWith('/session'))return json(200,{state:verified?'VERIFIED':'START',kycApproved:false});
    if(url.pathname.endsWith('/verify'))return json(503,{code:'SYNTHETIC_PROVIDER_UNAVAILABLE'});
    if(url.pathname.endsWith('/end'))return json(200,{});
    return json(403,{code:'EXECUTION_DISABLED'});
  }
  const asset=assets.get(url.pathname);
  if(asset){res.writeHead(200,{'content-type':asset.type,'cache-control':'no-store',
    'content-security-policy':"default-src 'none'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'"}).end(asset.body);return;}
  res.writeHead(404).end();
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
async function until(work,description,ms=15000){const deadline=Date.now()+ms;while(Date.now()<deadline){try{const value=await work();if(value)return value;}catch{}await delay(80);}throw new Error(description);}
let browser,ws;
try{
  browser=spawn(process.env.NUKHBA_TEST_BROWSER??'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',[
    '--headless=new','--disable-gpu','--remote-debugging-port=0','--remote-debugging-address=127.0.0.1',
    '--disable-background-networking','--disable-sync','--disable-extensions','--no-first-run','--no-default-browser-check',
    '--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--window-size=1440,1150','--user-data-dir='+profile,'about:blank',
  ],{windowsHide:true,stdio:['ignore','ignore','pipe'],env:Object.fromEntries(Object.entries(process.env).filter(([name])=>
    ['PATH','SYSTEMROOT','WINDIR','TEMP','TMP','LOCALAPPDATA','APPDATA','USERPROFILE','HOMEDRIVE','HOMEPATH','PROGRAMFILES','PROGRAMFILES(X86)'].includes(name.toUpperCase())))});
  let diagnostics='';browser.stderr.on('data',chunk=>diagnostics=(diagnostics+chunk).slice(-16000));
  browser.on('error',error=>diagnostics+=error.message);
  const target=await until(async()=>{
    const port=(await readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0];
    const pages=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
    return pages.find(page=>page.type==='page')?.webSocketDebuggerUrl;
  },'Browser debugger unavailable: '+diagnostics,35000);
  ws=new WebSocket(target);await once(ws,'open');
  let sequence=0;const pending=new Map(),errors=[];
  ws.addEventListener('message',event=>{
    const item=JSON.parse(event.data);
    if(item.method==='Runtime.exceptionThrown')errors.push(item.params.exceptionDetails.text);
    const request=pending.get(item.id);if(!request)return;pending.delete(item.id);clearTimeout(request.timer);
    if(item.error)request.reject(new Error(item.error.message));else request.resolve(item.result);
  });
  const send=(method,params={})=>new Promise((resolve,reject)=>{
    const id=++sequence,timer=setTimeout(()=>{pending.delete(id);reject(new Error(method+' timed out'));},15000);
    pending.set(id,{resolve,reject,timer});ws.send(JSON.stringify({id,method,params}));
  });
  const run=async(expression)=>{
    const result=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
    if(result.exceptionDetails)throw new Error(result.exceptionDetails.text);return result.result.value;
  };
  await send('Runtime.enable');await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1130,deviceScaleFactor:1,mobile:false});
  const page=async route=>{await send('Page.navigate',{url:origin+route});await until(()=>run('document.readyState==="complete"'),'Page did not load');};
  const screen=key=>until(()=>run(`document.querySelector('.transfer-stage > svg')?.getAttribute('aria-label')===${JSON.stringify(key)}`),'Screen missing: '+key);
  const click=async label=>{
    const selector='.transfer-stage [role="button"][aria-label='+JSON.stringify(label)+']';
    await run(`[...document.querySelectorAll(${JSON.stringify(selector)})].at(-1).dispatchEvent(new MouseEvent('click',{bubbles:true}))`);
  };
  const choose=async key=>{
    await run(`(()=>{const e=document.querySelector('[aria-label="Preview screen"]');e.value=${JSON.stringify(key)};e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await until(()=>run(`document.querySelector('[aria-label="Preview screen"]')?.value===${JSON.stringify(key)}`),'Preview selection failed');await delay(40);
  };
  const shot=async filename=>{
    await run('document.fonts.ready');
    const result=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true});
    await writeFile(path.join(evidence,filename),Buffer.from(result.data,'base64'));
  };
  await page('/kiosk?preview=1&screen=mt_start');await screen('Send money, step by step');
  await shot('01-transfer-start.png');
  await click('I’m a new customer');await screen('Before we register you');
  await click('Read the privacy notice');await screen('How we use your information');
  await click('Back to registration');await screen('Before we register you');
  await click('I agree and continue');await screen('Let’s verify your Emirates ID');
  await click('Use my digital Emirates ID');await screen('Register with UAE PASS');
  await shot('02-uae-pass.png');
  const authButton=await run(`document.querySelector('.transfer-stage [data-go="mt_pass_wait"]').getAttribute('aria-label')`);
  await click(authButton);await screen('Approve the request on your phone');
  await run(`[...document.querySelectorAll('.transfer-outcomes button')].find(b=>b.textContent==='Identity confirmed').click()`);
  await screen('Share your digital Emirates ID');
  await choose('mt_profile');await click('UAE residential address');
  await until(()=>run('Boolean(document.querySelector("dialog[open]"))'),'Editor did not open');
  await run(`(()=>{const e=document.getElementById('transfer-entry');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'SYNTHETIC ADDRESS ONLY');e.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  await run(`document.querySelector('dialog form').requestSubmit()`);
  await until(()=>run(`document.querySelector('.transfer-stage').textContent.includes('SYNTHETIC ADDRESS ONLY')`),'Edited field not rendered');
  await shot('03-profile.png');
  await click('End session');await screen('End this kiosk session safely?');
  await click('End session');await screen('Your session has ended');
  await click('Start a new session');await screen('Send money, step by step');
  await choose('mt_profile');assert.equal(await run(`document.querySelector('.transfer-stage').textContent.includes('SYNTHETIC ADDRESS ONLY')`),false);
  await choose('mt_amount');await click('AED 1,000');
  assert.ok(await run(`document.querySelector('.transfer-stage').textContent.includes('AED 1,000.00')`));
  await choose('mt_quote');await shot('04-quote.png');
  const inventory=JSON.parse(await readFile(path.join(root,'src/kiosk/transferDesign.json'),'utf8')).inventory;
  for(const item of inventory){await choose(item.key);assert.ok(await run(`Boolean(document.querySelector('.transfer-stage svg'))`));}
  assert.equal(requests.length,0,'Sample preview must not contact identity or payment APIs');
  console.info('PASS: 63 supplied screens render; registration navigation, editable fields, amounts and sample outcomes work without backend requests');
  available=false;await page('/kiosk');
  await until(()=>run(`Boolean(document.querySelector('[data-go="more"]'))`),'More services entry unavailable');
  await run(`document.querySelector('[data-go="more"]').dispatchEvent(new MouseEvent('click',{bubbles:true}))`);
  await until(()=>run(`Boolean(document.querySelector('[data-go="transfer"]'))`),'Money Transfer entry unavailable');
  await run(`document.querySelector('[data-go="transfer"]').dispatchEvent(new MouseEvent('click',{bubbles:true}))`);
  await screen('Send money, step by step');await shot('05-live-entry.png');
  await click('I’ve used NukhbaPay before');await screen('Welcome back');
  const signIn=await run(`document.querySelector('.transfer-stage [data-go="mt_return_wait"]').getAttribute('aria-label')`);
  await click(signIn);await until(()=>run(`document.body.textContent.includes('UAE PASS is unavailable at this address')`),'Unavailable status not explained');
  assert.equal(requests.filter(item=>item.method==='POST').length,0);
  available=true;verified=true;await page('/kiosk?transfer=1');
  await screen('UAE PASS identity verified; KYC pending');await shot('06-verified-pending.png');
  assert.equal(await run(`Boolean(document.querySelector('[aria-label="Preview screen"]'))`),false);
  await click('Check registration');await screen('UAE PASS identity verified; KYC pending');
  assert.equal(requests.some(item=>/\/(pay|quote|track)$/.test(item.path)),false);
  assert.deepEqual(errors,[]);
  await writeFile(path.join(evidence,'results.json'),JSON.stringify({mode:'LOCAL_SYNTHETIC_BROWSER',screens:63,
    assertions:'PASSED',previewNetworkRequests:0,realExecutionRequests:0,uncaughtExceptions:errors.length},null,2));
  console.info('PASS: Money Transfer opens the supplied entry even without a backend; verified identity stays KYC-pending and never calls execution APIs');
  console.info('Screenshots: '+evidence);
}finally{
  ws?.close();browser?.kill();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
}
