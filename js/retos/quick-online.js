// Retos rápidos por internet: salas y duelos guardados en Firestore, con cada jugada firmada por su autor.
import {auth, db} from '../nube/firebase-client.js';
import {collection, doc, getDoc, getDocs, query, where, limit, runTransaction, onSnapshot, serverTimestamp, disableNetwork, enableNetwork} from '../../vendor/firebase/firebase-firestore.js';
import {queueFresh} from '../online/public-matchmaking.js';
const CT=window.CONTINUUM, R=CT.QuickRoom;
export const PUBLIC_VERSION=1;
// La cola de la partida rápida está repartida en QUEUE_SHARDS documentos por capacidad: con una sola, cada entrada
// invalidaba las transacciones de quien buscaba a la vez y, por encima de 2–3 búsquedas por segundo, la búsqueda
// fallaba. Quien busca mira todas las de su capacidad a la vez y entra en la primera con una mesa esperando; si no
// hay ninguna, abre una mesa en una al azar.
const QUEUE_SHARDS=4;
function publicKey(capacity,shard){return 'quick:'+capacity+':v'+PUBLIC_VERSION+':'+CT.QuickNetwork.fingerprint()+':'+shard;}
const shardOrder=()=>CT.shuffle(Array.from({length:QUEUE_SHARDS},(_,i)=>i));
// Solo quien abre una mesa pública puede empezarla, así que la mesa vive mientras esa
// persona siga esperando: su móvil renueva la cola cada 45 s. Una cola sin renovar en dos
// minutos es una mesa abandonada (`queueFresh`, public-matchmaking.js): la búsqueda no entra y
// abre otra en su lugar.
const PUBLIC_WAIT_MS=30000;
// Quien no responde (cerró la app o se quedó sin red) no deja la sala parada: pasado su plazo de jugada y un margen
// —o 90 s si la sala no tiene plazo—, otra persona de la sala juega por él lo que haría el tiempo agotado (`force` en
// QuickRoom; las reglas comprueban el plazo con la hora del servidor). Lo intenta primero quien va antes en la mesa y
// el resto unos segundos después, por si esa persona tampoco está. En los duelos por turnos no se fuerza nada.
const forceDelay=room=>{const s=Number(room?.config?.seconds)||0;return (s>0?s+20:90)*1000;};
export function overdue(room,uid,now=Date.now()){
  if(!room?.config||room.config.kind==='duel'||!['turn','result','round-end'].includes(room.phase)||room.actor===uid||!room.members?.includes(uid))return false;
  const last=room.updatedAt?.toMillis?.();
  if(!Number.isFinite(last))return false;
  const turn=room.members.filter(m=>m!==room.actor).indexOf(uid);
  return now-last>forceDelay(room)+5000+Math.max(0,turn)*4000;
}
// En una mesa pública, si quien no responde ya se quedó sin jugar su turno anterior (forzado por otro), quien lleva la
// mesa le saca de la partida (`drop`): así deja de costar un plazo entero en cada vuelta.
function forcedBefore(room){const own=(room.commands||[]).filter(c=>c&&c.by===room.actor);return !!own.at(-1)?.forcedBy;}
// Una jugada se calcula sobre la foto de la mesa que se ve. Si la del servidor ya es otra (alguien jugó, o el móvil
// estuvo en segundo plano y la escucha se quedó atrás), no se aplica: se pone al día la pantalla con la mesa real
// (`fresh`) y se pide repetirla, en vez de dejar la partida atascada en una foto vieja.
const STALE=Symbol('stale');
async function actOn(ref,uid,action,revision,fresh,missing){
  let current=null;
  try{
    await runTransaction(db,async tx=>{
      const snap=await tx.get(ref);if(!snap.exists())throw Error(missing);
      const data=snap.data();
      if(data.revision!==revision){current=data;throw STALE;}
      tx.update(ref,{...R.reduce(data,uid,action,revision),updatedAt:serverTimestamp()});
    });
  }catch(error){
    if(error!==STALE)throw error;
    try{fresh(R.validate(current));}catch{/* la escucha la traerá */}
    throw Error('La mesa acababa de cambiar. Ya la tienes al día: vuelve a hacer tu jugada.');
  }
}
// Al volver al juego (otra app, pantalla bloqueada, sin cobertura un momento), la escucha de Firestore puede haberse
// quedado colgada y la mesa se vería parada: se corta y se reabre la conexión, como en las salas de online.js.
export function watchReturn(){
  if(typeof document==='undefined'||typeof window==='undefined'||!window.addEventListener)return ()=>{};
  const resync=event=>{
    if(document.visibilityState==='hidden'||(event.type==='pageshow'&&!event.persisted))return;
    void disableNetwork(db).then(()=>enableNetwork(db)).catch(()=>{});
  };
  document.addEventListener('visibilitychange',resync);window.addEventListener('online',resync);window.addEventListener('pageshow',resync);
  return ()=>{document.removeEventListener('visibilitychange',resync);window.removeEventListener('online',resync);window.removeEventListener('pageshow',resync);};
}
// Una foto más vieja que la que ya se tiene (la caché tras reconectar) no hace retroceder la mesa.
const older=(data,latest)=>!!latest&&Number.isInteger(data?.revision)&&data.revision<latest.revision;
function forceWatch(current,uid,act){
  let trying=false;
  return setInterval(()=>{
    const room=current();
    if(trying||!overdue(room,uid))return;
    trying=true;
    const drop=room.matchmaking==='public'&&room.host===uid&&room.phase!=='round-end'&&forcedBefore(room);
    act(drop?{type:'drop',player:room.members.indexOf(room.actor)}:{type:'force'}).catch(()=>{}).finally(()=>{setTimeout(()=>{trying=false;},4000);});
  },5000);
}
// El tablón de mesas abiertas (`public-tables.js`): quien lleva la mesa mantiene su ficha.
// Se carga aparte y sin bloquear: si no está, la mesa funciona igual por la cola.
let tablesModule=null;
const tables=()=>(tablesModule??=import('../online/public-tables.js'));
// Código de sala de diez caracteres. 256 es múltiplo de 32, así que cada letra sale con la misma probabilidad.
const freshCode=()=>Array.from(crypto.getRandomValues(new Uint8Array(10)),n=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[n%32]).join('');
// «Crear mesa» abre una mesa nueva con su configuración, sin pasar por la cola de la
// partida rápida; «Unirme» desde el tablón entra en esa mesa concreta.
async function claimTable({uid,name,create,code,capacity}){
  if(create){
    const fresh=freshCode();
    await CT.creationSlot?.();
    await runTransaction(db,async tx=>{
      tx.set(doc(db,'quickRooms',fresh),{...R.create(uid,name,capacity),catalog:CT.QuickNetwork.fingerprint(),matchmaking:'public',updatedAt:serverTimestamp()});
      tx.set(doc(db,'creationQuota',uid),{lastCreatedAt:serverTimestamp(),kind:'quickRoom',target:fresh});
    });
    return fresh;
  }
  const ref=doc(db,'quickRooms',code);
  await runTransaction(db,async tx=>{
    const snap=await tx.get(ref);
    if(!snap.exists())throw Error('Esa mesa ya no existe. Elige otra en la lista.');
    const room=snap.data();
    if(room.members.includes(uid))return;
    if(room.matchmaking!=='public'||room.phase!=='lobby'||room.members.length>=room.capacity)throw Error('Esa mesa ya está completa o ha empezado. Elige otra en la lista.');
    if(room.catalog!==CT.QuickNetwork.fingerprint())throw Error('Esa mesa usa otra versión de los retos. Actualiza Continuum o elige otra.');
    const next=R.reduce(room,uid,{type:'join',name});
    // Si con esta plaza se llena y alguna cola de la partida rápida apuntaba a ella, se marca llena.
    const full=next.members.length===room.capacity;
    const qrefs=full?Array.from({length:QUEUE_SHARDS},(_,i)=>doc(db,'quickPublicQueues',publicKey(room.capacity,i))):[];
    const queues=await Promise.all(qrefs.map(q=>tx.get(q)));
    tx.update(ref,{...next,updatedAt:serverTimestamp()});
    queues.forEach((queue,i)=>{if(queue.exists()&&queue.data().code===code&&queue.data().status==='waiting')tx.update(qrefs[i],{status:'full',updatedAt:serverTimestamp()});});
  });
  return code;
}
const SEARCH_RETRIES=4;
async function publicConnect(options) {
  const {name,capacity=4,allowStale=false}=options;
  await auth.authStateReady(); const uid=auth.currentUser?.uid;
  if(!uid)throw Error('Espera a que se prepare tu perfil e inténtalo de nuevo.');
  if(options.create||options.code){
    const code=await claimTable({uid,name,create:!!options.create,code:String(options.code||'').toUpperCase(),capacity:[2,3,4].includes(Number(capacity))?Number(capacity):4});
    return watchPublic({...options,uid,code,seconds:options.create?options.seconds:undefined,length:options.create?options.length:undefined,keep:options.create?options.keep:undefined});
  }
  const capacities=[2,3,4].includes(Number(capacity))?[Number(capacity)]:[4,3,2];
  // Todas las colas (capacidades × repartos) se leen a la vez; gana la primera capacidad con una mesa esperando.
  const candidates=capacities.flatMap(cap=>shardOrder().map(shard=>({cap,key:publicKey(cap,shard)})));
  const open=await Promise.all(candidates.map(({key})=>getDoc(doc(db,'quickPublicQueues',key))
    .then(qs=>qs.exists()&&qs.data().status==='waiting'&&(allowStale||queueFresh(qs.data())),()=>false)));
  let chosen=candidates.find((_,i)=>open[i])||null;
  if(!chosen){const cap=capacities[0];chosen={cap,key:publicKey(cap,shardOrder()[0])};}
  const qref=doc(db,'quickPublicQueues',chosen.key);
  // Una mesa que ya ha empezado no la puede leer quien no está en ella, y leerla dentro de
  // la transacción haría fallar la búsqueda: se comprueba antes y, si es así, se abre otra.
  const pre=await getDoc(qref);
  const preCode=pre.exists()?pre.data().code:null;
  let preHidden=false;
  if(preCode){try{await getDoc(doc(db,'quickRooms',preCode));}catch(error){if(error?.code==='permission-denied')preHidden=true;else throw error;}}
  const code=await runTransaction(db,async tx=>{
    const queue=await tx.get(qref);
    const current=queue.exists()&&queue.data().status==='waiting'&&(allowStale||queueFresh(queue.data()))&&!(preHidden&&queue.data().code===preCode)
      ? doc(db,'quickRooms',queue.data().code) : null;
    const snap=current?await tx.get(current):null;
    const room=snap?.exists()?snap.data():null;
    if(room && room.catalog===CT.QuickNetwork.fingerprint() && room.matchmaking==='public'
        && room.capacity===chosen.cap && room.phase==='lobby' && room.members.length<chosen.cap
        && !room.members.some(other=>CT.Bloqueos?.has(other))){
      if(!room.members.includes(uid)){
        const next=R.reduce(room,uid,{type:'join',name});
        tx.update(current,{...next,updatedAt:serverTimestamp()});
        if(next.members.length===chosen.cap)tx.update(qref,{status:'full',updatedAt:serverTimestamp()});
      }
      return queue.data().code;
    }
    const fresh=freshCode();
    const ref=doc(db,'quickRooms',fresh);
    await CT.creationSlot?.();
    tx.set(ref,{...R.create(uid,name,chosen.cap),catalog:CT.QuickNetwork.fingerprint(),matchmaking:'public',updatedAt:serverTimestamp()});
    tx.set(doc(db,'creationQuota',uid),{lastCreatedAt:serverTimestamp(),kind:'quickRoom',target:fresh});
    tx.set(qref,{code:fresh,status:'waiting',capacity:chosen.cap,updatedAt:serverTimestamp()});
    return fresh;
  }).catch(error=>{
    // Con las reglas anteriores no se puede sustituir una mesa abandonada: se entra como antes.
    if(!allowStale&&error?.code==='permission-denied')return null;
    // Muchas búsquedas a la vez: quien pierde la carrera por la última plaza recibe un «sin permiso» (la mesa ya
    // estaba llena) o un conflicto. Se vuelve a buscar tras una espera al azar, hasta SEARCH_RETRIES veces.
    if(['permission-denied','aborted','failed-precondition'].includes(error?.code)&&(options.retry||0)<SEARCH_RETRIES)return undefined;
    throw error;
  });
  if(code===null)return publicConnect({...options,allowStale:true});
  if(code===undefined){await new Promise(r=>setTimeout(r,250+Math.random()*1000*((options.retry||0)+1)));return publicConnect({...options,retry:(options.retry||0)+1});}
  // La partida rápida va con 30 s por carta, como la de Grandes colecciones: con desconocidos,
  // sin plazo una mesa puede quedarse esperando a quien ya no está.
  return watchPublic({...options,uid,code,seconds:30,length:3,keep:false,queueRef:qref});
}
async function watchPublic({uid,code,seconds,length,keep,queueRef:qref=null,onChange,onError}) {
  const ref=doc(db,'quickRooms',code);
  // El tiempo por carta es de la mesa: quien la crea lo elige y quien entra (o hereda la
  // mesa si se va quien la llevaba) lo lee de su ficha del tablón.
  let tableSeconds=[0,15,20,30].includes(Number(seconds))?Number(seconds):null;
  // La duración y qué pasa al fallar también son de la mesa: quien la crea los elige y el resto los lee de la ficha.
  let tableLength=[1,3,5].includes(Number(length))?Number(length):null, tableKeep=typeof keep==='boolean'?keep:null;
  if(tableSeconds===null||tableLength===null||tableKeep===null){
    const entry=await tables().then(t=>t.readTable(code)).catch(()=>null);
    if(tableSeconds===null)tableSeconds=[0,15,20,30].includes(entry?.seconds)?entry.seconds:0;
    if(tableLength===null)tableLength=[1,3,5].includes(entry?.length)?entry.length:3;
    if(tableKeep===null)tableKeep=typeof entry?.keep==='boolean'?entry.keep:false;
  }
  let tableState='';
  const syncTable=()=>{
    if(!latest||latest.host!==uid)return;
    if(latest.phase==='lobby'&&latest.members.length<latest.capacity){
      tableState='open';
      const entry={kind:'quick',code,mode:'quick',capacity:latest.capacity,seconds:tableSeconds,length:tableLength,keep:tableKeep,players:latest.members.length,
        names:latest.names.slice(0,4).map(n=>String(n).slice(0,24)),hostUid:uid,hostAvatar:CT.Avatares?.ownId?.()||null,
        clientVersion:PUBLIC_VERSION,fingerprint:CT.QuickNetwork.fingerprint()};
      void tables().then(t=>t.publishTable(entry)).catch(()=>{});
    } else if(tableState!=='closed'){tableState='closed';void tables().then(t=>t.removeTable(code)).catch(()=>{});}
  };
  let latest=null,started=false;
  // La mesa empieza al completarse o, con al menos dos personas, cuando lleva
  // PUBLIC_WAIT_MS sin que entre nadie (la hora es la de la última entrada, del
  // servidor). La arranca quien la lleva; si las reglas aún no lo permiten, se reintenta.
  const secondsLeft=()=>{const last=latest?.updatedAt?.toMillis?.();return Number.isFinite(last)?Math.max(0,Math.ceil((last+PUBLIC_WAIT_MS-Date.now())/1000)):PUBLIC_WAIT_MS/1000;};
  let drawingStarter=false,starterShownCard=null,starterShownAt=0;
  const STARTER_RESULT_MS=8000,STARTER_ANSWER_MS=20000;
  const tryStart=()=>{
    if(!latest||latest.config||latest.phase!=='lobby'||latest.host!==uid||latest.members.length<2||started)return;
    // Con dos personas se sortea la carta de «quién empieza», como en las colecciones.
    if(!latest.starter){
      if(!drawingStarter){drawingStarter=true;api.act({type:'starter-draw',...R.starterPick()}).catch(()=>{}).finally(()=>{setTimeout(()=>{drawingStarter=false;},2000);});}
      return;
    }
    // Empieza al completarse la mesa con todas las respuestas o, con al menos dos personas, al agotarse la espera.
    // Con todas las respuestas, o agotada la espera tras dejar la carta un mínimo a la vista, se espera un momento
    // para ver quién empieza antes de arrancar.
    const complete=R.starterComplete(latest);
    if(starterShownCard!==latest.starter.cardId){starterShownCard=latest.starter.cardId;starterShownAt=Date.now();}
    const ready=(latest.members.length>=latest.capacity&&complete)||(secondsLeft()===0&&(complete||Date.now()-starterShownAt>=STARTER_ANSWER_MS));
    if(!ready||started)return;
    started=true;
    setTimeout(()=>{
      if(!latest||latest.phase!=='lobby'){started=false;return;}
      const catalog=CT.shuffle(CT.QuickCatalog.challenges).slice(0,tableLength);
      const first=R.starterOrder(latest)?.[0];
      api.act({type:'start',rounds:catalog.map(x=>({id:x.id,order:CT.shuffle(x.cards.map(c=>c.id)).slice(0,CT.QuickEngine.MULTI_CARDS)})),kind:'public',historyId:'public-'+code,keep:tableKeep,...(tableSeconds?{seconds:tableSeconds}:{}),...(Number.isInteger(first)?{first}:{})}).catch(e=>{setTimeout(()=>{started=false;},2000);});
    },STARTER_RESULT_MS);
  };
  const stop=onSnapshot(ref,snap=>{try{if(!snap.exists())throw Error('La mesa ya no existe.');if(older(snap.data(),latest))return;latest=R.validate(snap.data());onChange(latest,uid,code);syncTable();tryStart();
  }catch(e){onError(e);}},onError);
  const startTimer=setInterval(tryStart,1000);
  let warned=false;
  const keepAlive=async()=>{
    if(!latest||latest.phase!=='lobby'||latest.members.length>=latest.capacity)return;
    if(latest.host===uid){
      syncTable();
      if(!qref)return;
      try{await runTransaction(db,async tx=>{const q=await tx.get(qref);if(!q.exists()||q.data().code!==code||q.data().status!=='waiting')return;tx.update(qref,{updatedAt:serverTimestamp()});});}
      catch(error){
        // Si la partida arranca entre la lectura y la escritura, las reglas ya no dejan tocar la cola (se
        // cierra al empezar): no es un fallo, la mesa ya no necesita que se renueve. Se confirma mirando
        // la cola, porque `latest` puede ir un instante por detrás del servidor.
        if(error?.code==='permission-denied'){
          const closed=await getDoc(qref).then(q=>!q.exists()||q.data().code!==code||q.data().status!=='waiting',()=>false);
          if(closed)return;
        }
        console.warn('QUICK_QUEUE_KEEPALIVE',error?.code||error);
      }
      return;
    }
    // Nadie más puede empezar la mesa: si quien la abrió ya no la mantiene (ni su cola ni
    // su ficha del tablón se renuevan), se avisa.
    try{
      const table=await tables().then(t=>t.readTable(code).then(entry=>entry&&t.tableFresh(entry))).catch(()=>false);
      if(table)return;
      const q=qref?await getDoc(qref):null;
      if(!(q?.exists()&&q.data().code===code&&queueFresh(q.data()))&&!warned){warned=true;onError(Error('Quien abrió la mesa se ha ido y nadie más puede empezarla. Vuelve a buscar para encontrar otra.'));}
    }
    catch{}
  };
  const keepTimer=setInterval(keepAlive,45000);
  const forceTimer=forceWatch(()=>latest,uid,action=>api.act(action));
  const unwatch=watchReturn();
  const close=()=>{clearInterval(keepTimer);clearInterval(startTimer);clearInterval(forceTimer);unwatch();stop();};
  // Dejar de buscar: se libera la plaza (o se cierra la mesa si no quedaba nadie más).
  async function leave(){
    close();
    try{await runTransaction(db,async tx=>{
      const snap=await tx.get(ref);if(!snap.exists())return;
      const data=snap.data();if(data.phase!=='lobby'||!data.members.includes(uid))return;
      if(data.members.length<=1){if(data.host===uid){tableState='closed';tx.delete(ref);void tables().then(t=>t.removeTable(code)).catch(()=>{});}return;}
      tx.update(ref,{...R.reduce(data,uid,{type:'leave'}),updatedAt:serverTimestamp()});
    });}catch(error){console.warn('QUICK_PUBLIC_LEAVE',error?.code||error);}
  }
  const api={kind:'internet',public:true,code,secondsLeft,leave,get seconds(){return tableSeconds;},get length(){return tableLength;},get keep(){return tableKeep;},get host(){return latest?.host===uid;},close,async act(action){if(!latest)throw Error('Espera a que se cargue la mesa.');await actOn(ref,uid,action,latest.revision,fresh=>{if(older(fresh,latest))return;latest=fresh;onChange(latest,uid,code);},'La mesa ya no existe.');}};
  return api;
}

export async function connectPublic(options){return publicConnect(options);}
// Las salas en las que estás (por tu cuenta, desde cualquier móvil): la lista de duelos las usa para saber a quién le toca.
export async function mine(){
  await auth.authStateReady();
  const uid=auth.currentUser?.uid;
  if(!uid)throw Error('Sin perfil todavía.');
  // Las tuyas y los retos que te han mandado (todavía sin aceptar), como en los duelos de las colecciones.
  const [mineSnap,invitedSnap]=await Promise.all([
    getDocs(query(collection(db,'quickRooms'),where('members','array-contains',uid))),
    getDocs(query(collection(db,'quickRooms'),where('invitedUid','==',uid),limit(50)))
  ]);
  const docs=[...new Map([...mineSnap.docs,...invitedSnap.docs].map(d=>[d.id,d])).values()];
  const found=[];
  for(const d of docs){try{found.push({code:d.id,room:{...R.validate(d.data()),updatedAt:d.data().updatedAt?.seconds||0},uid});}catch{/* sala dañada: no se enseña */}}
  return found;
}
// Cancela una invitación que aún nadie ha aceptado: se borra la sala.
export async function cancelRoom(code){
  await auth.authStateReady();
  const ref=doc(db,'quickRooms',String(code||'').toUpperCase());
  await runTransaction(db,async tx=>{
    const snap=await tx.get(ref);if(!snap.exists())return;
    const room=snap.data();
    if(room.host!==auth.currentUser?.uid)throw Error('Solo quien creó el duelo puede cancelar la invitación.');
    if(room.config?.kind!=='duel'||room.members.length!==1||room.phase==='finished')
      throw Error('La invitación ya no está pendiente. Actualiza la lista; si tu amigo entró, puedes rendirte.');
    tx.delete(ref);
  });
}
// Una jugada suelta sobre una sala en la que estás (rendirse desde la lista de duelos, sin abrirla).
export async function actOnce(code,action,expected){
  await auth.authStateReady();
  const uid=auth.currentUser?.uid;
  if(!uid)throw Error('Sin perfil todavía.');
  const ref=doc(db,'quickRooms',String(code||'').toUpperCase());
  await runTransaction(db,async tx=>{
    const snap=await tx.get(ref);if(!snap.exists())throw Error('La sala ya no existe.');
    const room=snap.data();
    if(expected){
      if(expected.uid!==uid)throw Error('Esta jugada pertenece a otra cuenta.');
      const commands=room.commands,base=expected.commands;
      if(JSON.stringify(commands.slice(0,base.length))!==JSON.stringify(base))throw Error('La partida cambió: revisa tu jugada pendiente.');
      const tail=commands.slice(base.length);
      // Un reintento tras perder la confirmación no puede aplicar dos veces el mismo comando.
      if(tail.length && R.sameCommand(tail[0],action,uid))return;
      if(tail.length)throw Error('La partida avanzó antes de enviar tu jugada. Vuelve a abrirla.');
    }
    tx.update(ref,{...R.reduce(room,uid,action),updatedAt:serverTimestamp()});
  });
}
// Dos amigos pueden llamarse igual: en un duelo ya empezado no hay dónde cambiarse el nombre, así que el segundo entra
// como «Ana 2» en vez de quedarse fuera.
function ownName(name,taken){
  const used=new Set(taken.map(n=>n.toLocaleLowerCase('es')));let own=name;
  for(let n=2;used.has(own.toLocaleLowerCase('es'));n++)own=`${name.slice(0,21)} ${n}`;
  return own;
}
// `invite`: reto dirigido a quien ya jugó contigo en la sala `invite.source` (las reglas lo comprueban). Sin esa sala
// (por ejemplo, una revancha de una partida por Wi-Fi) el duelo se crea sin rival fijo y se comparte por enlace.
export async function connect({code, name, create=false, capacity=4, invite=null, catalog=null, onChange, onError}) {
  await auth.authStateReady();
  const uid=auth.currentUser?.uid;
  if(!uid) throw Error('Espera a que se prepare tu perfil e inténtalo de nuevo.');
  if(create) code=freshCode();
  code=String(code||'').trim().toUpperCase();
  if(!/^[A-Z2-9]{10}$/.test(code))throw Error('Escribe el código de diez caracteres de la sala.');
  const ref=doc(db,'quickRooms',code);
  if(create)await CT.creationSlot?.();
  await runTransaction(db,async tx=>{
    const snap=await tx.get(ref);
    if(create) {
      if(snap.exists())throw Error('Ese código ya existe. Vuelve a crear la sala.');
      tx.set(ref,{...R.create(uid,name,capacity),...(invite?.uid&&/^[A-Z2-9]{10}$/.test(String(invite.source||''))?{invitedUid:String(invite.uid).slice(0,128),invitedName:String(invite.name||'').slice(0,24),sourceRoom:String(invite.source)}:{}),catalog:catalog??CT.QuickNetwork.fingerprint(),updatedAt:serverTimestamp()});
      tx.set(doc(db,'creationQuota',uid),{lastCreatedAt:serverTimestamp(),kind:'quickRoom',target:code});
    } else {
      if(!snap.exists())throw Error('No se encuentra esta sala.');
      const room=snap.data();
      if(!CT.QuickNetwork.compatible(room.catalog))throw Error('Actualizad Continuum para usar las mismas cartas.');
      if(!room.members.includes(uid))tx.update(ref,{...R.reduce(room,uid,{type:'join',name:room.config?.kind==='duel'?ownName(name,room.names):name}),updatedAt:serverTimestamp()});
    }
  });
  let latest=null;
  const stop=onSnapshot(ref,snap=>{
    try{if(!snap.exists())throw Error('La sala ya no existe.');if(older(snap.data(),latest))return;latest=R.validate(snap.data());onChange(latest,uid,code);}catch(error){onError(error);}
  },onError);
  const unwatch=watchReturn();
  const room={kind:'internet',code, get host(){return latest?.host===uid;},close(){clearInterval(watch);unwatch();stop();},
    async act(action) {
      if(!latest)throw Error('Espera a que se cargue la sala.');
      await actOn(ref,uid,action,latest.revision,fresh=>{if(older(fresh,latest))return;latest=fresh;onChange(latest,uid,code);},'La sala ya no existe.');
    }
  };
  const watch=forceWatch(()=>latest,uid,action=>room.act(action));
  return room;
}
