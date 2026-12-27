'use strict';
const assert=require('node:assert/strict');
const fs=require('fs'),path=require('path');
const {chromium}=require('playwright');
const base=process.env.VISUAL_BASE_URL||process.env.BASE_URL;
if(!base)throw Error('VISUAL_BASE_URL obrigatório.');
const out=process.env.VISUAL_OUT||path.join(process.cwd(),'visual-artifacts');
fs.mkdirSync(out,{recursive:true});
(async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const page=await context.newPage();
  await page.route('https://js.pusher.com/**',route=>route.fulfill({body:'window.Pusher=class{constructor(){this.connection={bind(){}}}subscribe(){return {bind(){},unbind_all(){}}}unsubscribe(){}};',contentType:'application/javascript'}));
  await page.route('**/api/**',route=>route.fulfill({json:{success:true,pusherKey:'isolated-test',pusherCluster:'mt1',currentVersion:'v1.5.3',blackCards:[],whiteCards:[]}}));
  await page.goto(base,{waitUntil:'load'});
  await page.waitForSelector('#login-btn',{state:'visible'});
  await page.waitForFunction(()=>navigator.serviceWorker.controller!==null,{timeout:15000});
  const info=await page.evaluate(async()=>{
   const manifest=await(await fetch(document.querySelector('link[rel=manifest]').href)).json();
   return {display:manifest.display,icons:manifest.icons.length,controlled:!!navigator.serviceWorker.controller,keys:await caches.keys(),overflow:document.documentElement.scrollWidth-innerWidth};
  });
  assert.equal(info.display,'standalone');assert.equal(info.icons,3);assert.equal(info.controlled,true);assert.ok(info.overflow<=2);
  await page.screenshot({path:path.join(out,'pwa-mobile-online.png')});
  await context.setOffline(true);
  await page.reload({waitUntil:'domcontentloaded'});
  await page.getByRole('heading',{name:/Sem conexão/}).waitFor({state:'visible'});
  await page.screenshot({path:path.join(out,'pwa-mobile-offline.png')});
  await context.setOffline(false);
  await page.getByRole('button',{name:'Entrar'}).waitFor({state:'visible',timeout:20000});
  assert.equal(await page.evaluate(()=>navigator.onLine),true);
  await context.close();
  fs.writeFileSync(path.join(out,'pwa-report.json'),JSON.stringify({...info,recoveredOnline:true},null,2));
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exit(1);});
