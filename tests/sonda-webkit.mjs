// TEMPORAL: aísla qué hace caer a WebKit al dejar la carta en el hueco.
import { servirJuego, motores } from './lib/navegador.mjs';
const server = await servirJuego();
const url=`http://127.0.0.1:${server.address().port}/`;
const P='#app.atlas-board .slot-confirm.placement-enter';
const C='#app .slot-confirm.placement-enter .preview-card';
const G='*,*::before,*::after';
const solo=(sel)=>({css:`*:not(${sel}),*:not(${sel.replace(/::\w+/g,'')})::before,*:not(${sel.replace(/::\w+/g,'')})::after{filter:none!important}`});
const V={
 base:{}, sinFiltros:{css:G+'{filter:none!important}'},
 sinArte:{css:'.animal-card-art{filter:none!important}'},
 sinArteNiMano:{css:'.animal-card-art,.hand-card{filter:none!important}'},
 sinEmblemaNiMano:{css:'.reverso-emblema,.hand-card{filter:none!important}'},
 sinEmblemaNiArte:{css:'.reverso-emblema,.animal-card-art{filter:none!important}'},
 sinPseudo:{css:'*::before,*::after{filter:none!important}'},
 sinTres:{css:'.reverso-emblema,.animal-card-art,.hand-card{filter:none!important}'},
 soloArte:solo('.animal-card-art'), soloMano:solo('.hand-card'), soloEmblema:solo('.reverso-emblema'),
 soloPseudo:{css:'*{filter:none!important}'},
};
for(const v of Object.values(V))v.clic=true;
const quiere=(process.env.VARIANTES||Object.keys(V).join()).split(',');
for(const [engine,type] of motores()) for(const n of quiere){ const v=V[n]; const out=[];
 for(let i=0;i<6;i++){
  const b=await type.launch(); let crash=false, traza=()=>'', paso='carga';
  try{ await Promise.race([new Promise((_,no)=>setTimeout(()=>no(Error('TOPE')),9000)),(async()=>{
   const page=await b.newPage({viewport:{width:414,height:714},isMobile:true,deviceScaleFactor:v.dsf||2,reducedMotion:'reduce'});
   page.setDefaultTimeout(15000); page.on('crash',()=>{crash=true;});
   await page.addInitScript(()=>{localStorage.setItem('continuum-splash-seen-v2','1');
    localStorage.setItem('hilo-solo-history-v1',JSON.stringify({kind:'free',difficulty:'normal',mode:'history',day:new Date().toLocaleDateString('sv-SE'),deck:[1,2,3,4,5,6,7,8,9,10,11,12],timeline:[74],current:67,lives:3,hits:0,played:0,total:null,finished:false}));});
   if(v.bloquea)await page.route(v.bloquea,r=>r.abort()); if(v.init)await page.addInitScript(v.init); let ult='';page.on('console',m=>{const t=m.text();if(t.startsWith('@'))ult+=t;}); traza=()=>ult.slice(-260);
   await page.addInitScript(()=>{const o=requestAnimationFrame.bind(window);let n=0;window.requestAnimationFrame=f=>o(t=>{if(window.__t&&n<25){n++;const k=String(f).replace(/\s+/g,' ').slice(0,28);console.log('@<'+k);const r=f(t);console.log('@>');return r;}return f(t);});});
   await page.goto(url); await page.evaluate(()=>{window.CONTINUUM_SPLASH?.finish();document.getElementById('app-splash')?.remove();});
   await page.evaluate(()=>window.CONTINUUM.ModeHubs.open('hub-solo'));
   if(await page.locator('#mode-inline-drawer[hidden]').count())await page.locator('[data-inline-route="collections"]').click();
   await page.locator('[data-block="historia"]').click(); await page.locator('[data-mode="history"]').click();
   await page.locator('[data-action="resume-solo"]').click(); await page.locator('.timeline-card').first().waitFor();
   if(v.css)await page.addStyleTag({content:v.css});
   paso='anima'; if(!v.reduce)await page.emulateMedia({reducedMotion:'no-preference'}); if(v.antes)await page.evaluate(v.antes); await page.evaluate(()=>{window.__t=1;}); await page.evaluate(()=>document.querySelector('.timeline-zoom .zoom-menu [data-zoom-level="1"]').click()); await page.waitForTimeout(500);
   if(!v.noDrop){ const slot=page.locator('[data-action="solo-place"][data-index="1"]');
    if(v.clic){paso='clic';await slot.click({force:true});}
    else{paso='arrastre';const h=page.locator('.hand-card.selected');await h.scrollIntoViewIfNeeded();const s=await h.boundingBox(),t=await slot.boundingBox();
     await page.mouse.move(s.x+s.width/2,s.y+s.height/2);await page.mouse.down();await page.mouse.move(t.x+t.width/2,t.y+t.height/2,{steps:8});if(process.env.VER)console.log(s,t,await page.evaluate(([x,y])=>[scrollY,document.elementFromPoint(x,y)?.outerHTML.slice(0,150)],[s.x+s.width/2,s.y+s.height/2]));await page.locator('.drag-ghost').waitFor();paso='soltar';await page.mouse.up();}
    await page.locator('[data-action="confirm-place"]').waitFor(); }
   const t0=Date.now(); for(let k=0;k<10&&!crash;k++){paso=`espera ${Date.now()-t0}ms`;await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>setTimeout(r,150))));}
   })()]); out.push('ok');
  }catch(e){out.push(`${crash?'CRASH':'error'} en ${paso}: ${e.message.split('\n')[0].slice(0,40)}`);if(false)console.log(`SONDA-traza ${n}: ${traza()}`);}
  await Promise.race([b.close().catch(()=>{}),new Promise(r=>setTimeout(r,2000))]);
 }
 console.log(`SONDA ${engine} ${n}: ${out.join(' | ')}`);
}
server.close(); process.exit(0);
