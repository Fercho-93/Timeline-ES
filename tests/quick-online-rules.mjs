import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {collection,deleteDoc,getDocs,query,where,limit,doc,getDoc,setDoc,updateDoc,serverTimestamp,runTransaction,onSnapshot,writeBatch} from 'firebase/firestore';
import {queueFresh} from '../js/online/public-matchmaking.js';
const env=await initializeTestEnvironment({projectId:'demo-hilo',firestore:{rules:fs.readFileSync('firestore.rules','utf8'),host:'127.0.0.1',port:8080}});
const w={};for(const p of ['mazos/cards.js','mazos/movies.js','mazos/music.js','mazos/videogames.js','mazos/animals.js','mazos/lifespan.js','mazos/speed.js','mazos/inventos.js','mazos/mundo.js','mazos/astronomy.js','mazos/medicine.js','mazos/countries.js','mazos/population.js','mazos/idiomas.js','mazos/distances.js','js/juego/modes.js','js/juego/engine.js','mazos/quick-challenges-data.js','js/retos/quick-challenges-engine.js','js/jugador/cartera.js','js/juego/tournament.js','js/juego/final.js','js/retos/quick-room.js'])vm.runInNewContext(fs.readFileSync(p,'utf8'),{window:w});
const R=w.CONTINUUM.QuickRoom, E=w.CONTINUUM.QuickEngine;
const rounds=[{id:'poker',order:E.challenge('poker').cards.map(c=>c.id)}];
const host=env.authenticatedContext('host').firestore(),guest=env.authenticatedContext('guest').firestore(),out=env.authenticatedContext('outsider').firestore();
const ref=db=>doc(db,'quickRooms','ABCDEFGH23');
// Una sala nueva (revisión 0) se crea junto con su registro de cuota, como en js/retos/quick-online.js.
// Antes se borra la cuota anterior: las pruebas crean salas seguidas sin esperar los 10 s.
const uidOf=new Map([[host,'host'],[guest,'guest'],[out,'outsider']]);
const libre=uid=>env.withSecurityRulesDisabled(c=>deleteDoc(doc(c.firestore(),'creationQuota',uid)));
const save=async(db,target,data)=>{
  if(data.revision!==0)return setDoc(target,data);
  const uid=uidOf.get(db);await libre(uid);
  const b=writeBatch(db);b.set(target,data);b.set(doc(db,'creationQuota',uid),{lastCreatedAt:serverTimestamp(),kind:'quickRoom',target:target.id});return b.commit();
};
const FUENTE='FUENTEXX23';
const fuente=()=>env.withSecurityRulesDisabled(c=>setDoc(doc(c.firestore(),'quickRooms',FUENTE),{members:['host','guest'],phase:'finished'}));
const write=(db,r)=>save(db,ref(db),{...JSON.parse(JSON.stringify(r)),catalog:1,updatedAt:serverTimestamp()});
try {
  // Los retos actuales pueden tener más de diez cartas: hay que poder completar
  // un duelo también colocando en el último hueco de una línea larga.
  {
    const challenge=w.CONTINUUM.QuickCatalog.challenges.find(c=>c.cards.length>12);
    assert.ok(challenge, 'hay un reto de más de doce cartas para reproducir el fallo');
    const order=challenge.cards.slice().sort((a,b)=>(a.value-b.value)*challenge.direction).map(c=>c.id);
    const longRef=db=>doc(db,'quickRooms','LONGDUEL23');
    const keep=async(uid,room)=>{const db=uid==='host'?host:guest;return assertSucceeds(save(db,longRef(db),{...JSON.parse(JSON.stringify(room)),catalog:1,updatedAt:serverTimestamp()}));};
    let room=R.create('host','Ana',2);await keep('host',room);
    room=R.reduce(room,'guest',{type:'join',name:'Bea'});await keep('guest',room);
    // El plazo por jugada viaja en la configuración; un valor fuera de la lista no se acepta.
    const malPlazo=R.reduce(room,'host',{type:'start',rounds:[{id:challenge.id,order}],kind:'duel',keep:true});malPlazo.config.seconds=45;
    await assertFails(setDoc(longRef(host),{...JSON.parse(JSON.stringify(malPlazo)),catalog:1,updatedAt:serverTimestamp()}));
    room=R.reduce(room,'host',{type:'start',rounds:[{id:challenge.id,order}],kind:'duel',keep:true,seconds:20});await keep('host',room);
    assert.equal(room.config.seconds,20);
    await assertFails(setDoc(longRef(out),{...JSON.parse(JSON.stringify(room)),revision:room.revision+1,updatedAt:serverTimestamp()}));
    let reachedLongSlot=false;
    while(room.phase!=='finished') {
      const state=R.state(room),actor=room.actor;
      const action=room.phase==='result'?{type:'ack'}:{type:'place',cardId:state.remaining[0],index:state.timeline.length};
      if(action.index>10)reachedLongSlot=true;
      room=R.reduce(room,actor,action);await keep(actor,room);
    }
    assert.ok(reachedLongSlot, 'el duelo ha confirmado huecos superiores a diez');
    assert.equal(R.state(room).remaining.length,0, 'ambos jugadores pueden terminar el reto largo');
  }
  let r=R.create('host','Ana');
  await assertSucceeds(write(host,r));
  await assertFails(write(out,r));
  await assertSucceeds(getDoc(ref(guest)));
  r=R.reduce(r,'guest',{type:'join',name:'Bea'});await assertSucceeds(write(guest,r));
  let started=R.reduce(r,'host',{type:'start',rounds});
  await assertFails(write(guest,started));await assertSucceeds(write(host,started));r=started;
  await assertFails(getDoc(ref(out)));
  await assertFails(write(out,R.reduce(r,'host',{type:'bank'})));
  await assertFails(write(guest,R.reduce(r,'host',{type:'bank'})));
  // Cada comando lleva quién lo jugó: sin firma, o firmado por otro, no entra.
  {
    const signed=R.reduce(r,'host',{type:'place',cardId:'poker-2',index:1});
    const unsigned={...signed,commands:signed.commands.map(({by,...c})=>c)};
    await assertFails(write(host,unsigned));
    await assertFails(write(host,{...signed,commands:[...r.commands,{...signed.commands.at(-1),by:'guest'}]}));
  }
  let next=R.reduce(r,'host',{type:'place',cardId:'poker-2',index:1});await assertSucceeds(write(host,next));r=next;
  next=R.reduce(r,'host',{type:'ack'});await assertSucceeds(write(host,next));r=next;
  assert.equal(r.actor,'guest');
  await assertFails(write(host,R.reduce(r,'guest',{type:'bank'})));
  next=R.reduce(r,'guest',{type:'bank'});await assertSucceeds(write(guest,next));r=next;
  await assertFails(write(host,{...r,revision:r.revision+1,commands:[]}));
  await assertFails(write(host,{...r,revision:r.revision+1,names:['Impostor','Bea']}));
  next=R.reduce(r,'host',{type:'bank'});await assertSucceeds(write(host,next));
  assert.equal(next.phase,'finished');
  await assertFails(write(host,{...next,revision:next.revision+1,commands:[...next.commands,{type:'next'}],phase:'turn'}));
  // The production adapter uses the real SDK against the emulator, including listeners,
  // concurrent join transactions, late reconnect and stale-turn rejection.
  const source=fs.readFileSync('js/retos/quick-online.js','utf8').replace(/^import .*;\r?\n/gm,'').replace(/^export /gm,'');
  w.CONTINUUM.QuickNetwork={fingerprint:()=>1,compatible:value=>value===1};
  // Antes de cada alta el cliente espera a que pase la cuota; aquí se simula vaciándola.
  w.CONTINUUM.creationSlot=async()=>{for(const uid of ['host','guest','outsider'])await libre(uid);};
  w.CONTINUUM.QuickRoom={...R,create:(...args)=>JSON.parse(JSON.stringify(R.create(...args))),reduce:(...args)=>JSON.parse(JSON.stringify(R.reduce(...args)))};
  const adapter=(uid,db,api=false)=>new Function('auth','db','collection','getDocs','query','where','limit','getDoc','doc','runTransaction','onSnapshot','serverTimestamp','window',source+'\nreturn '+(api?'{connect,actOnce,cancelRoom}':'connect')+';')({currentUser:{uid},authStateReady:async()=>{}},db,collection,getDocs,query,where,limit,getDoc,doc,runTransaction,onSnapshot,serverTimestamp,w);
  const rooms={};let failures=[];
  const h=await adapter('host',host)({name:'Ana',create:true,onChange:r=>rooms.h=r,onError:e=>failures.push(e)});
  const g=await adapter('guest',guest)({name:'Bea',code:h.code,onChange:r=>rooms.g=r,onError:e=>failures.push(e)});
  const wait=async (predicate,ms=3000)=>{for(let n=0;n<ms/30&&!predicate();n++)await new Promise(r=>setTimeout(r,30));assert.ok(predicate());};
  await wait(()=>rooms.h?.members.length===2&&rooms.g?.members.length===2);
  await h.act({type:'start',rounds});await wait(()=>rooms.g?.phase==='turn');
  await assert.rejects(g.act({type:'bank'}));
  await h.act({type:'bank'});await wait(()=>rooms.g?.actor==='guest');
  g.close();
  const rejoined=await adapter('guest',guest)({name:'Bea',code:h.code,onChange:r=>rooms.rejoined=r,onError:e=>failures.push(e)});
  await wait(()=>rooms.rejoined?.actor==='guest');await rejoined.act({type:'bank'});await wait(()=>rooms.h?.phase==='finished');
  assert.deepEqual(failures,[]);h.close();rejoined.close();
  // Duelo por turnos «sigue hasta el final»: la configuración lleva `keep` y plantarse deja de ser una acción válida.
  const hk=await adapter('host',host)({name:'Ana',create:true,onChange:r=>rooms.hk=r,onError:e=>failures.push(e)});
  const gk=await adapter('guest',guest)({name:'Bea',code:hk.code,onChange:r=>rooms.gk=r,onError:e=>failures.push(e)});
  await wait(()=>rooms.hk?.members.length===2&&rooms.gk?.members.length===2);
  await hk.act({type:'start',rounds,keep:true});await wait(()=>rooms.gk?.phase==='turn');
  assert.equal(rooms.gk.config.keep,true);
  await assert.rejects(hk.act({type:'bank'}));
  assert.deepEqual(failures,[]);hk.close();gk.close();
  // La primera persona crea sala y cola en una transacción; la segunda ocupa la
  // última plaza y cierra la cola antes de que una tercera pueda unirse.
  const publicAdapter=(uid,db)=>new Function('auth','db','doc','getDoc','runTransaction','onSnapshot','serverTimestamp','queueFresh','window',source+'\nreturn connectPublic;')(
    {currentUser:{uid},authStateReady:async()=>{}},db,doc,getDoc,runTransaction,onSnapshot,serverTimestamp,queueFresh,w);
  const publicRooms={};
  const first=await publicAdapter('host',host)({name:'Ana',capacity:2,onChange:r=>publicRooms.host=r,onError:e=>failures.push(e)});
  const second=await publicAdapter('guest',guest)({name:'Bea',capacity:2,onChange:r=>publicRooms.guest=r,onError:e=>failures.push(e)});
  assert.equal(first.code,second.code);
  await wait(()=>publicRooms.host?.members.length===2 && publicRooms.guest?.members.length===2);
  // La cola está repartida en cuatro documentos (`quick:2:v1:1:0` … `:3`): el de esta mesa queda lleno.
  const shards=await Promise.all([0,1,2,3].map(i=>getDoc(doc(host,'quickPublicQueues','quick:2:v1:1:'+i))));
  const queue=shards.find(q=>q.exists()&&q.data().code===first.code);
  assert.equal(queue.data().status,'full');
  // Con dos personas la mesa sortea sola la carta de «quién empieza» y no arranca hasta que las dos responden.
  await wait(()=>publicRooms.host?.starter && publicRooms.guest?.starter);
  assert.equal(publicRooms.host.phase,'lobby','la mesa espera las respuestas');
  await first.act({type:'starter-guess',value:1900});
  await assert.rejects(first.act({type:'starter-guess',value:1800}),'no se puede cambiar la respuesta');
  await second.act({type:'starter-guess',value:5});
  // Con todas las respuestas, la mesa deja ver 8 s quién empieza antes de arrancar (STARTER_RESULT_MS en quick-online.js).
  await wait(()=>publicRooms.guest?.phase==='turn',12000);
  assert.equal(publicRooms.guest.config.first,R.starterOrder(publicRooms.guest)[0],'empieza quien más se acercó');
  assert.equal(publicRooms.guest.config.seconds,30,'la partida rápida va con 30 s por carta, como la de Grandes colecciones');
  assert.deepEqual(failures,[]);
  first.close();second.close();
  // Mesa abandonada: quien la abrió se fue y su cola lleva más de dos minutos sin
  // renovarse. La búsqueda no entra en ella: abre otra mesa y la cola apunta a la nueva.
  await env.clearFirestore();
  const viejo=new Date(Date.now()-5*60000);
  await env.withSecurityRulesDisabled(async c=>{
    const d=c.firestore();
    await setDoc(doc(d,'quickRooms','ZZZZZZZZZ2'),{...JSON.parse(JSON.stringify(R.create('fantasma','Nadie',2))),catalog:1,matchmaking:'public',updatedAt:viejo});
    for(const i of [0,1,2,3])await setDoc(doc(d,'quickPublicQueues','quick:2:v1:1:'+i),{code:'ZZZZZZZZZ2',status:'waiting',capacity:2,updatedAt:viejo});
  });
  const nueva=await publicAdapter('guest',guest)({name:'Bea',capacity:2,onChange:()=>{},onError:e=>failures.push(e)});
  assert.notEqual(nueva.code,'ZZZZZZZZZ2','no entra en la mesa abandonada');
  const nuevaKey=(await Promise.all([0,1,2,3].map(async i=>({i,q:await getDoc(doc(guest,'quickPublicQueues','quick:2:v1:1:'+i))})))).find(x=>x.q.data().code===nueva.code);
  assert.ok(nuevaKey,'una de las colas apunta a la mesa nueva');
  const nuevaRef=db=>doc(db,'quickPublicQueues','quick:2:v1:1:'+nuevaKey.i);
  // Solo quien abrió la mesa la mantiene viva en la búsqueda.
  await assertSucceeds(updateDoc(nuevaRef(guest),{updatedAt:serverTimestamp()}));
  await assertFails(updateDoc(nuevaRef(out),{updatedAt:serverTimestamp()}));
  // Una mesa viva no se puede sustituir.
  await assertFails(env.withSecurityRulesDisabled(async()=>{}).then(()=>setDoc(nuevaRef(out),{code:'YYYYYYYYY2',status:'waiting',capacity:2,updatedAt:serverTimestamp()})));
  // La clave de la cola dice su capacidad: no se puede abrir una cola de 4 que apunte a una mesa de 2.
  await assertFails(setDoc(doc(guest,'quickPublicQueues','quick:4:v1:1:0'),{code:nueva.code,status:'waiting',capacity:2,updatedAt:serverTimestamp()}));
  assert.deepEqual(failures,[]);
  nueva.close();
  // Quién empieza en una sala en directo: sortea quien la lleva, cada uno responde una vez y solo la suya.
  await env.clearFirestore();
  {
    const pick=R.starterPick();
    let sala=R.create('host','Ana',4);await assertSucceeds(write(host,sala));
    sala=R.reduce(sala,'guest',{type:'join',name:'Bea'});await assertSucceeds(write(guest,sala));
    await assertFails(write(guest,R.reduce(sala,'host',{type:'starter-draw',...pick})));
    const sorteada=R.reduce(sala,'host',{type:'starter-draw',...pick});await assertSucceeds(write(host,sorteada));
    const respuestaDeBea=R.reduce(sorteada,'guest',{type:'starter-guess',value:1900});
    await assertFails(write(host,respuestaDeBea));
    await assertFails(write(out,respuestaDeBea));
    await assertSucceeds(write(guest,respuestaDeBea));
    await assertFails(write(guest,{...respuestaDeBea,revision:respuestaDeBea.revision+1,starter:{...respuestaDeBea.starter,guesses:{guest:1}}}));
    const respuestaDeAna=R.reduce(respuestaDeBea,'host',{type:'starter-guess',value:2000});await assertSucceeds(write(host,respuestaDeAna));
    const conPrimero=R.reduce(respuestaDeAna,'host',{type:'start',rounds,first:1});
    assert.equal(conPrimero.config.first,1);
    const mal={...conPrimero,config:{...conPrimero.config,first:5}};
    await assertFails(write(host,mal));
    await assertSucceeds(write(host,conPrimero));
  }
  // Dejar una mesa pública antes de empezar: se libera la plaza y, si se va quien la
  // llevaba, la lleva quien queda primero.
  await env.clearFirestore();
  let mesa=R.create('host','Ana',4);mesa.matchmaking='public';
  mesa=R.reduce(mesa,'guest',{type:'join',name:'Bea'});
  await env.withSecurityRulesDisabled(async c=>setDoc(doc(c.firestore(),'quickRooms','ABCDEFGH23'),{...JSON.parse(JSON.stringify(mesa)),catalog:1,updatedAt:new Date()}));
  const sinAna=R.reduce(mesa,'host',{type:'leave'});
  assert.equal(sinAna.host,'guest');
  await assertFails(write(guest,{...sinAna,host:'host'}));
  await assertSucceeds(write(host,sinAna));
  // TRAMPA: al irse, solo se lleva su plaza y su nombre. Ni elige quién lleva la mesa, ni cambia el orden de
  // los demás, ni reescribe sus nombres (por ejemplo, para hacerse pasar por «Soporte»).
  await env.clearFirestore();
  {
    let tres=R.create('host','Ana',4);tres.matchmaking='public';
    tres=R.reduce(tres,'guest',{type:'join',name:'Bea'});
    tres=R.reduce(tres,'outsider',{type:'join',name:'Cid'});
    const guardar=()=>env.withSecurityRulesDisabled(async c=>setDoc(doc(c.firestore(),'quickRooms','ABCDEFGH23'),{...JSON.parse(JSON.stringify(tres)),catalog:1,updatedAt:new Date()}));
    await guardar();
    // Se va Bea (en medio): el orden de los que quedan no se toca.
    const sinBea=R.reduce(tres,'guest',{type:'leave'});
    assert.equal(JSON.stringify(sinBea.members),'["host","outsider"]');
    await assertFails(write(guest,{...sinBea,names:['Ana','Soporte']}));
    await assertFails(write(guest,{...sinBea,names:['Cid','Ana'],members:['outsider','host'],host:'outsider',actor:'outsider'}));
    await assertFails(write(guest,{...sinBea,members:['host','guest'],names:['Ana','Bea']}));
    await assertSucceeds(write(guest,sinBea));
    // Se va quien lleva la mesa: la lleva quien queda primero, no quien él quiera.
    await guardar();
    const sinAna3=R.reduce(tres,'host',{type:'leave'});
    assert.equal(sinAna3.host,'guest');
    await assertFails(write(host,{...sinAna3,members:['outsider','guest'],names:['Cid','Bea'],host:'outsider',actor:'outsider'}));
    await assertFails(write(host,{...sinAna3,names:['Bea','Soporte']}));
    await assertFails(write(host,{...sinAna3,names:['Cid','Bea']}));
    await assertSucceeds(write(host,sinAna3));
  }
  // Expulsar de la sala de espera: solo quien la lleva, en una sala privada y antes de empezar.
  await env.clearFirestore();
  {
    let sala=R.create('host','Ana',4);
    await assertSucceeds(write(host,sala));
    sala=R.reduce(sala,'guest',{type:'join',name:'Bea'});await assertSucceeds(write(guest,sala));
    sala=R.reduce(sala,'outsider',{type:'join',name:'Cid'});await assertSucceeds(write(out,sala));
    sala=R.reduce(sala,'host',{type:'starter-draw',modeKey:'history',cardId:1});await assertSucceeds(write(host,sala));
    sala=R.reduce(sala,'guest',{type:'starter-guess',value:1900});await assertSucceeds(write(guest,sala));
    const sinBea=R.reduce(sala,'host',{type:'kick',target:'guest'});
    assert.equal(JSON.stringify(sinBea.starter.guesses),'{}','su respuesta del minijuego se va con ella');
    // Solo quien la lleva: ni quien se va, ni otra persona de la mesa, ni alguien de fuera.
    await assertFails(write(guest,sinBea));
    await assertFails(write(out,sinBea));
    await assertFails(write(out,R.reduce(sala,'host',{type:'kick',target:'outsider'})));
    // Se va una persona que no es quien la lleva: ni ella misma (que se queda la primera), ni dos, ni ninguna.
    await assertFails(write(host,{...sala,members:['guest','outsider'],names:['Bea','Cid'],host:'guest',actor:'guest',starter:sinBea.starter,revision:sala.revision+1}));
    await assertFails(write(host,{...sinBea,members:['host'],names:['Ana'],starter:{...sinBea.starter,guesses:{}}}));
    // Nadie entra por la puerta de atrás mientras se echa a otro, y no cambia nada más de la sala.
    await assertFails(write(host,{...sinBea,members:['host','intruso'],names:['Ana','Intruso']}));
    // Se echa a Bea, pero los nombres de los demás no se reescriben ni se descolocan.
    await assertFails(write(host,{...sinBea,names:['Ana','Soporte']}));
    await assertFails(write(host,{...sinBea,members:['host','guest'],names:['Ana','Cid']}));
    await assertFails(write(host,{...sinBea,capacity:3}));
    await assertFails(write(host,{...sinBea,matchmaking:'public'}));
    await assertSucceeds(write(host,sinBea));
    assert.equal(JSON.stringify((await getDoc(ref(host))).data().members),'["host","outsider"]');
    // Quien ha sido expulsado ya no está: no puede responder como si estuviera, pero con el código puede volver a entrar.
    await assertFails(write(guest,{...sinBea,starter:{...sinBea.starter,guesses:{...sinBea.starter.guesses,guest:5}},revision:sinBea.revision+1}));
    const volvio=R.reduce(sinBea,'guest',{type:'join',name:'Bea'});
    await assertSucceeds(write(guest,volvio));
    // Empezada la partida ya no se echa a nadie.
    const empezada=R.reduce(volvio,'host',{type:'start',rounds});await assertSucceeds(write(host,empezada));
    await assertFails(write(host,{...empezada,members:['host','outsider'],names:['Ana','Cid'],revision:empezada.revision+1}));
  }
  // En una mesa pública se sienta quien llega: quien la lleva tampoco puede echar a nadie.
  await env.clearFirestore();
  {
    let mesa2=R.create('host','Ana',4);mesa2.matchmaking='public';
    mesa2=R.reduce(mesa2,'guest',{type:'join',name:'Bea'});
    await env.withSecurityRulesDisabled(async c=>setDoc(doc(c.firestore(),'quickRooms','ABCDEFGH23'),{...JSON.parse(JSON.stringify(mesa2)),catalog:1,updatedAt:new Date()}));
    await assertFails(write(host,{...mesa2,members:['host'],names:['Ana'],revision:mesa2.revision+1}));
  }
  // Duelo por turnos: quien lo crea empieza sin esperar y el amigo entra a mitad de partida.
  await env.clearFirestore();
  const duelRounds=Array.from({length:3},()=>({id:'poker',order:E.challenge('poker').cards.map(c=>c.id)}));
  let du=R.create('host','Ana',2);
  await assertSucceeds(write(host,du));
  du=R.reduce(du,'host',{type:'start',rounds:duelRounds,kind:'duel',keep:true,first:0});
  await assertFails(write(guest,du));
  await assertSucceeds(write(host,du));
  du=R.reduce(du,'host',{type:'place',cardId:'poker-2',index:1});await assertSucceeds(write(host,du));
  du=R.reduce(du,'host',{type:'ack'});await assertSucceeds(write(host,du));
  assert.equal(du.actor,'host');
  await assertSucceeds(getDoc(ref(guest)));
  const entra=R.reduce(du,'guest',{type:'join',name:'Bea'});
  await assertFails(write(guest,{...entra,names:['Impostor','Bea']}));
  await assertFails(write(guest,{...entra,commands:[]}));
  await assertSucceeds(write(guest,entra));du=entra;
  assert.equal(du.actor,'guest');
  await assertFails(write(out,R.reduce(R.reduce(du,'guest',{type:'place',cardId:'poker-3',index:0}),'guest',{type:'ack'})));
  du=R.reduce(du,'guest',{type:'place',cardId:'poker-3',index:0});await assertSucceeds(write(guest,du));
  // Una sala de dos que ya es de dos no admite a un tercero ni deja leer a quien no está.
  await assertFails(getDoc(ref(out)));
  // La lista de duelos de tu cuenta: solo se consultan las salas en las que estás.
  await assertSucceeds(getDocs(query(collection(guest,'quickRooms'),where('members','array-contains','guest'))));
  await assertFails(getDocs(query(collection(out,'quickRooms'),where('members','array-contains','guest'))));
  await assertFails(getDocs(collection(guest,'quickRooms')));
  const minePeek=new Function('auth','db','collection','getDocs','query','where','limit','getDoc','doc','runTransaction','onSnapshot','serverTimestamp','window',source+'\nreturn mine;')({currentUser:{uid:'guest'},authStateReady:async()=>{}},guest,collection,getDocs,query,where,limit,getDoc,doc,runTransaction,onSnapshot,serverTimestamp,w);
  const mias=await minePeek();assert.equal(mias.length,1);assert.equal(mias[0].code,'ABCDEFGH23');assert.equal(mias[0].room.members.includes('guest'),true);
  // Archivar un duelo terminado de Retos rápidos va con la cuenta, como en las colecciones.
  {
    let fin=R.reduce(R.reduce(R.create('host','Ana',2),'host',{type:'start',rounds:duelRounds,kind:'duel',keep:true}),'guest',{type:'join',name:'Bea'});
    const ongoing=fin;
    for(let g=0;g<600&&fin.phase!=='finished';g++){if(fin.phase==='round-end'){fin=R.reduce(fin,fin.host,{type:'next'});continue;}const st=R.state(fin),id=fin.members[st.current];fin=R.reduce(fin,id,st.phase==='result'?{type:'ack'}:{type:'place',cardId:st.remaining[0],index:st.timeline.length});}
    assert.equal(fin.phase,'finished');
    await env.withSecurityRulesDisabled(async c=>{const d=c.firestore();
      await setDoc(doc(d,'quickRooms','FINISHEDX2'),{...JSON.parse(JSON.stringify(fin)),catalog:1,updatedAt:new Date()});
      await setDoc(doc(d,'quickRooms','ONGOINGXX2'),{...JSON.parse(JSON.stringify(ongoing)),catalog:1,updatedAt:new Date()});});
    const arch=(db,uid,code)=>setDoc(doc(db,'duelPreferences',uid,'archived',code),{updatedAt:serverTimestamp()});
    await assertSucceeds(arch(guest,'guest','FINISHEDX2'));
    await assertFails(arch(guest,'guest','ONGOINGXX2'));
    await assertFails(arch(out,'outsider','FINISHEDX2'));
    await assertFails(arch(out,'guest','FINISHEDX2'));
    await assertSucceeds(getDocs(collection(guest,'duelPreferences','guest','archived')));
  }
  // Reto dirigido, rendirse y cancelar.
  {
    await env.clearFirestore();
    const rounds3=Array.from({length:3},()=>({id:'poker',order:E.challenge('poker').cards.map(c=>c.id)}));
    // Desde el 20 de noviembre de 2026 solo se reta por su nombre a quien jugó contigo: el reto nombra la sala
    // de la que viene (`sourceRoom`), en la que estaban los dos (`invitedFrom` en firestore.rules).
    await fuente();
    let inv=R.create('host','Ana',2);inv.invitedUid='guest';inv.invitedName='Bea';inv.sourceRoom=FUENTE;
    await assertSucceeds(write(host,inv));
    inv=R.reduce(inv,'host',{type:'start',rounds:rounds3,kind:'duel',keep:true});
    await assertSucceeds(write(host,inv));
    // El invitado ve el reto en su lista; un tercero no.
    await assertSucceeds(getDocs(query(collection(guest,'quickRooms'),where('invitedUid','==','guest'))));
    await assertFails(getDocs(query(collection(out,'quickRooms'),where('invitedUid','==','guest'))));
    {const sin={...inv};delete sin.invitedUid;await assertFails(write(out,{...R.reduce(sin,'outsider',{type:'join',name:'Zoe'}),invitedUid:'guest'}));}
    // Rechazar = archivarlo sin haberlo aceptado
    const arch=(db,uid)=>setDoc(doc(db,'duelPreferences',uid,'archived','ABCDEFGH23'),{updatedAt:serverTimestamp()});
    await assertSucceeds(arch(guest,'guest'));
    await assertFails(arch(out,'outsider'));
    // Rechazar el reto sin aceptarlo cierra el duelo; solo lo puede hacer quien lo recibió
    {const rech=R.reduce(inv,'guest',{type:'decline'});
      await assertFails(write(out,rech));
      await assertFails(write(host,{...rech,declined:'host'}));
      await assertSucceeds(write(guest,rech));
      await assertSucceeds(arch(host,'host'));
      }
    await env.clearFirestore();
    await fuente();await assertSucceeds(write(host,Object.assign(R.create('host','Ana',2),{invitedUid:'guest',invitedName:'Bea',sourceRoom:FUENTE})));
    await assertSucceeds(write(host,inv));
    // Aceptar y rendirse
    const dentro=R.reduce(inv,'guest',{type:'join',name:'Bea'});
    await assertSucceeds(write(guest,dentro));
    await assertFails(deleteDoc(ref(host))); // A stale cancel button cannot delete an accepted duel.
    const rendida=R.reduce(dentro,'guest',{type:'resign'});
    await assertFails(write(out,rendida));
    await assertFails(write(guest,{...rendida,resigned:'host'}));
    await assertSucceeds(write(guest,rendida));
    await assertFails(deleteDoc(ref(host))); // Keep the completed result for both players.
    await assertSucceeds(arch(host,'host'));
    // Cancelar una invitación sin aceptar: borra quien la creó
    await env.clearFirestore();
    {await fuente();const lob=Object.assign(R.create('host','Ana',2),{invitedUid:'guest',invitedName:'Bea',sourceRoom:FUENTE});await assertSucceeds(write(host,lob));await assertSucceeds(write(host,R.reduce(lob,'host',{type:'start',rounds:rounds3,kind:'duel'})));}
    await assertFails(deleteDoc(ref(guest)));
    await assertSucceeds(deleteDoc(ref(host)));
  }
  // Expulsar por internet con el adaptador de producción: quien se queda sin plaza lo ve en su sala, y nadie más puede echar.
  {
    await env.clearFirestore();
    const lead=adapter('host',host,true),other=adapter('guest',guest,true);
    const seen={host:null,guest:null};
    const a=await lead.connect({name:'Ana',capacity:4,create:true,onChange:r=>{seen.host=r;},onError:e=>{throw e;}});
    await new Promise(resolve=>setTimeout(resolve,100));
    const b=await other.connect({name:'Bea',code:a.code,onChange:r=>{seen.guest=r;},onError:e=>{throw e;}});
    await wait(()=>seen.host?.members.length===2&&seen.guest?.members.length===2);
    await assert.rejects(b.act({type:'kick',target:'host'}),/expulsar/,'quien no lleva la sala no echa a nadie');
    await a.act({type:'kick',target:'guest'});
    await wait(()=>seen.guest?.members.length===1&&seen.host?.members.length===1);
    assert.equal(JSON.stringify(seen.guest.members),'["host"]','quien ha sido expulsado ve la sala ya sin él');
    // Con el código puede volver a entrar.
    const again=await other.connect({name:'Bea',code:a.code,onChange:r=>{seen.guest=r;},onError:e=>{throw e;}});
    await wait(()=>seen.host?.members.length===2);
    again.close();a.close();b.close();
  }
  // Duelo por turnos de tres: quien lo crea juega solo y cada amigo entra por el enlace y ocupa la siguiente plaza.
  {
    await env.clearFirestore();
    const rondas=[{id:'poker',order:E.challenge('poker').cards.map(c=>c.id)}];
    let t=R.create('host','Ana',3);await assertSucceeds(write(host,t));
    t=R.reduce(t,'host',{type:'start',rounds:rondas,kind:'duel',keep:true,first:0});await assertSucceeds(write(host,t));
    t=R.reduce(t,'host',{type:'place',cardId:'poker-2',index:1});await assertSucceeds(write(host,t));
    t=R.reduce(t,'host',{type:'ack'});await assertSucceeds(write(host,t));
    await assertSucceeds(getDoc(ref(guest)));
    const bea=R.reduce(t,'guest',{type:'join',name:'Bea'});
    await assertFails(write(guest,{...bea,config:{...bea.config,names:['Ana','Bea','Impostor']}}));
    await assertFails(write(guest,{...bea,config:{...bea.config,names:['Impostor','Bea','Jugador 3']}}));
    await assertSucceeds(write(guest,bea));t=bea;
    t=R.reduce(t,'guest',{type:'place',cardId:'poker-3',index:0});await assertSucceeds(write(guest,t));
    t=R.reduce(t,'guest',{type:'ack'});await assertSucceeds(write(guest,t));
    const cid=R.reduce(t,'outsider',{type:'join',name:'Cid'});await assertSucceeds(write(out,cid));t=cid;
    assert.equal(t.actor,'outsider');
    t=R.reduce(t,'outsider',{type:'place',cardId:'poker-4',index:0});await assertSucceeds(write(out,t));
  }
  // Duelo por turnos de colección con su propio motor: mano propia (hand), jugadas con carta de la mano y final con cifras.
  {
    await env.clearFirestore();
    const colRef=doc(host,'quickRooms','ABCDEFGH23'),ids=E.colDeck('history');
    let t=R.create('host','Ana',2);await assertSucceeds(write(host,t));
    t=R.reduce(t,'host',{type:'start',rounds:[{id:'col:history',order:ids}],kind:'duel',hand:1,first:0});await assertSucceeds(write(host,t));
    await assertFails(write(host,{...t,revision:t.revision,config:{...t.config,hand:9}}));
    const bien=(st,id)=>{for(let i=0;i<=st.timeline.length;i++)if(E.step(st,{type:'place',cardId:id,index:i}).result.correct)return i;};
    const mano=s=>s.players[s.current].hand[0];
    let st=R.state(t);t=R.reduce(t,'host',{type:'place',cardId:mano(st),index:bien(st,mano(st))});await assertSucceeds(write(host,t));
    t=R.reduce(t,'host',{type:'ack'});await assertSucceeds(write(host,t));
    t=R.reduce(t,'guest',{type:'join',name:'Bea'});await assertSucceeds(write(guest,t));
    st=R.state(t);t=R.reduce(t,'guest',{type:'place',cardId:mano(st),index:bien(st,mano(st))});await assertSucceeds(write(guest,t));
    t=R.reduce(t,'guest',{type:'ack'});await assertSucceeds(write(guest,t));
    assert.equal(R.state(t).phase,'turn');assert.ok(R.state(t).final,'los dos se quedan sin cartas: final');
    // La final: cada finalista escribe su cifra (un entero), solo en su turno.
    const target=R.state(t).final.target;
    await assertFails(write(guest,{...t,commands:[...t.commands,{type:'guess',value:target,by:'guest'}],revision:t.revision+1,actor:'guest'}));
    t=R.reduce(t,'host',{type:'guess',value:target+100});await assertSucceeds(write(host,t));
    await assertFails(write(guest,{...t,commands:[...t.commands.slice(0,-1)],revision:t.revision}));
    t=R.reduce(t,'guest',{type:'guess',value:target});await assertSucceeds(write(guest,t));
    assert.equal(t.phase,'finished');assert.equal(JSON.stringify(R.state(t).winners),'[1]');
  }
  // Duelo por turnos de diez (Grandes colecciones): las diez plazas se reservan al empezar y se ocupan en orden.
  {
    await env.clearFirestore();
    const rondas=[{id:'poker',order:E.challenge('poker').cards.map(c=>c.id)}];
    let t=R.create('host','Ana',10);await assertSucceeds(write(host,t));
    t=R.reduce(t,'host',{type:'start',rounds:rondas,kind:'duel',keep:true,first:0});await assertSucceeds(write(host,t));
    assert.equal(t.config.names.length,10);
    t=R.reduce(t,'host',{type:'place',cardId:'poker-2',index:1});await assertSucceeds(write(host,t));
    t=R.reduce(t,'host',{type:'ack'});await assertSucceeds(write(host,t));
    const bea=R.reduce(t,'guest',{type:'join',name:'Bea'});await assertSucceeds(write(guest,bea));
    await assertFails(write(guest,{...bea,config:{...bea.config,names:[...bea.config.names.slice(0,9),'x|y?']}}));
  }
  // Una sala de amigos admite hasta diez personas.
  {
    await env.clearFirestore();
    const a=await adapter('host',host,true).connect({name:'Ana',capacity:10,create:true,onChange:()=>{},onError:e=>{throw e;}});
    assert.equal((await getDoc(doc(host,'quickRooms',a.code))).data().capacity,10,'se crea una sala de diez');
    a.close();
  }
  console.log('Retos online: reglas de acceso, turnos, historial, sala real, sincronización y reconexión: OK');
  // The production transaction retries a saved command after a lost response, exactly once.
  {
    await env.clearFirestore();
    const api=adapter('host',host,true),remote=adapter('guest',guest,true);
    const a=await api.connect({name:'Ana',capacity:2,create:true,onChange:r=>{},onError:e=>{throw e;}});
    const docRef=doc(host,'quickRooms',a.code);
    await new Promise(resolve=>setTimeout(resolve,100));
    await a.act({type:'start',rounds,kind:'duel',keep:true});
    const base=(await getDoc(docRef)).data();
    const b=await remote.connect({name:'Bea',code:a.code,onChange:r=>{},onError:e=>{throw e;}});
    const action={type:'place',cardId:R.state(base).remaining[0],index:1};
    await api.actOnce(a.code,action,{commands:[],uid:'host'}); // The join increased revision only.
    await api.actOnce(a.code,action,{commands:[],uid:'host'}); // Lost acknowledgement retry.
    assert.equal((await getDoc(docRef)).data().commands.length,1);
    await assert.rejects(api.actOnce(a.code,{type:'ack'},{commands:[action],uid:'another-account'}));
    await assert.rejects(api.cancelRoom(a.code),/ya no está pendiente/);
    a.close();b.close();
  }
} finally {await env.cleanup();}
