'use strict';
if('serviceWorker' in navigator){
  window.addEventListener('load',()=>{
    navigator.serviceWorker.register('/sw.js',{scope:'/',updateViaCache:'none'}).catch(err=>console.warn('PWA: service worker indisponível.',err));
  },{once:true});
}

// On a brief mobile network interruption, restore the retained session
// without asking a player to enter credentials again.
window.addEventListener('online',async()=>{
  if(typeof AuthClient==='undefined'||!AuthClient.token||AuthClient.user||window.App?.state?.currentScreen!=='home')return;
  const user=await AuthClient.restore();
  if(user&&window.App?.state?.currentScreen==='home'&&typeof HomeScreen!=='undefined')HomeScreen.renderAccount();
});
