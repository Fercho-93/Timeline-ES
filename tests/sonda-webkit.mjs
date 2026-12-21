// TEMPORAL: aísla qué hace caer a WebKit al dejar la carta en el hueco.
import { servirJuego, motores } from './lib/navegador.mjs';
const server = await servirJuego();
const url=`http://127.0.0.1:${server.address().port}/`;
const P='#app.atlas-board .slot-confirm.placement-enter';
const V={
 base:{}, clic:{clic:true}, dsf1:{dsf:1},
 sinTodo:{css:'*,*::before,*::after{animation:none!important;transition:none!important}'},
 sinPolvo:{css:`${P}::after{content:none!important}`},
 polvoSinBlur:{css:`${P}::after{filter:none!important}`},
 sinCarta:{css:`#app .slot-confirm .preview-card{animation:none!important}`},
 sinFlota:{css:`${P} .preview-card{animation:vista-cae 560ms both!important}`},
 sinLampara:{css:'html::after,html::before,body::before,body::after{animation:none!important;content:none!important}'},
 soloPagina:{noDrop:true}
};
const quiere=(process.env.VARIANTES||Object.keys(V).join()).split(',');
for(const [engine,type] of motores()) for(const n of quiere){ const v=V[n]; const out=[];
 for(let i=0;i<3;i++){
  const b=await type.launch(); let crash=false, paso='carga';
  try{
   const page=await b.newPage({viewport:{width:414,height:714},isMobile:true,deviceScaleFactor:v.dsf||2,reducedMotion:'reduce'});
   page.setDefaultTimeout(15000); page.on('crash',()=>{crash=true;});
   await page.addInitScript(()=>{localStorage.setItem('continuum-splash-seen-v2','1');
    localStorage.setItem('hilo-solo-history-v1',JSON.stringify({kind:'free',difficulty:'normal',mode:'history',day:new Date().toLocaleDateString('sv-SE'),deck:[1,2,3,4,5,6,7,8,9,10,11,12],timeline:[74],current:67,lives:3,hits:0,played:0,total:null,finished:false}));});
   await page.goto(url); await page.evaluate(()=>window.CONTINUUM_SPLASH?.finish());
   await page.evaluate(()=>window.CONTINUUM.ModeHubs.open('hub-solo'));
   if(await page.locator('#mode-inline-drawer[hidden]').count())await page.locator('[data-inline-route="collections"]').click();
   await page.locator('[data-block="historia"]').click(); await page.locator('[data-mode="history"]').click();
   await page.locator('[data-action="resume-solo"]').click(); await page.locator('.timeline-card').first().waitFor();
   if(v.css)await page.addStyleTag({content:v.css});
   paso='anima'; await page.emulateMedia({reducedMotion:'no-preference'}); await page.waitForTimeout(500);
   if(!v.noDrop){ const slot=page.locator('[data-action="solo-place"][data-index="1"]');
    if(v.clic){paso='clic';await slot.click();}
    else{paso='arrastre';const h=page.locator('.hand-card.selected');await h.scrollIntoViewIfNeeded();const s=await h.boundingBox(),t=await slot.boundingBox();
     await page.mouse.move(s.x+s.width/2,s.y+s.height/2);await page.mouse.down();await page.mouse.move(t.x+t.width/2,t.y+t.height/2,{steps:8});await page.locator('.drag-ghost').waitFor();paso='soltar';await page.mouse.up();}
    await page.locator('[data-action="confirm-place"]').waitFor(); }
   const t0=Date.now(); for(let k=0;k<10&&!crash;k++){paso=`espera ${Date.now()-t0}ms`;await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>setTimeout(r,150))));}
   out.push('ok');
  }catch(e){out.push(`${crash?'CRASH':'error'} en ${paso}: ${e.message.split('\n')[0].slice(0,90)}`);}
  await b.close().catch(()=>{});
 }
 console.log(`SONDA ${engine} ${n}: ${out.join(' | ')}`);
}
server.close();
