import {collection,doc,limit,orderBy,query,onSnapshot,runTransaction,serverTimestamp} from './firebase-sdk.js';

export function connectReports(db,auth,onAuthStateChanged){
 const el=id=>document.getElementById(id);
 const status=el('colorStatus'), panel=el('colorHistory'), upload=el('colorUpload');
 let uid='',stop,epoch=0,busy=false,failure='',online=false,retry;
 const read=()=>JSON.parse(localStorage.getItem(STORE)||'[]');
 const save=h=>localStorage.setItem(STORE,JSON.stringify(h));
 const lines=h=>randomColorRows(h.report?.pedidos).map(([pedido,sku,cor,n])=>({pedido,sku,cor,qtd:Number(n)}));
 const unbound=h=>!h.owner&&!h.synced&&lines(h).length;
 const pending=h=>h.owner===uid&&!h.synced&&h.colorId;
 const payload=h=>({lista:h.lista||'',conta:h.conta||'',fim:h.date||'',linhas:lines(h)});
 function show(){
  const all=read(),waiting=all.filter(pending).length;
  upload.hidden=!uid||!all.some(unbound);
  el('colorRetry').hidden=!uid;
  status.textContent=!uid?'Entre em Gerenciar EANs para sincronizar as cores.':(failure||(!navigator.onLine?'Sem internet':busy?'Enviando…':online?'Conectado ao Firebase':'Aguardando o Firebase'))+' · '+waiting+' lista(s) aguardando envio nesta conta.';
  el('colorShort').textContent=status.textContent;
 }
 function draw(snap){
  panel.replaceChildren();
  for(const d of snap.docs){
   const r=d.data(),box=document.createElement('details'),label=document.createElement('summary');
   label.textContent=[r.lista,r.conta,r.fim].join(' · ');
   box.append(label);
   for(const l of r.linhas||[]){
    const line=document.createElement('div');
    line.textContent=[l.pedido,l.sku,l.qtd+' × '+l.cor].join(' · ');
    box.append(line);
   }
   panel.append(box);
  }
  if(snap.empty&&!snap.metadata.fromCache)panel.textContent='Nenhuma lista sincronizada com cores.';
 }
 async function send(){
  if(!uid||busy||!navigator.onLine){show();return}
  const owner=uid,token=epoch;
  busy=true;failure='';show();
  try{
   while(token===epoch&&auth.currentUser?.uid===owner){
    const h=read().find(pending);
    if(!h)break;
    const ref=doc(db,'bipamix_cores',owner,'listas',h.colorId),data=payload(h);
    await runTransaction(db,async tx=>{
     const prev=await tx.get(ref);
     if(prev.exists()){
      const v=prev.data();
      if(v.lista!==data.lista||v.conta!==data.conta||v.fim!==data.fim||
         JSON.stringify(v.linhas.map(({pedido,sku,cor,qtd})=>({pedido,sku,cor,qtd})))!==JSON.stringify(data.linhas))throw Error('Conflito');
     }else tx.set(ref,{...data,criado:serverTimestamp()});
    });
    if(token!==epoch)return;
    const all=read(),row=all.find(x=>x.colorId===h.colorId&&x.owner===owner);
    if(row){row.synced=true;save(all)}
   }
  }catch(e){
   if(token!==epoch)return;
   failure=e.code==='permission-denied'?'Envio sem permissão. Confira as regras do Firestore.':'Não foi possível enviar. Relatório mantido no aparelho.';
   clearTimeout(retry);
   retry=setTimeout(send,60000);
  }finally{if(token===epoch){busy=false;show()}}
 }
 function start(account){
  stop?.();clearTimeout(retry);epoch++;uid=account?.uid||'';busy=false;failure='';online=false;
  panel.replaceChildren();show();
  if(!uid)return;
  const token=epoch;
  const q=query(collection(db,'bipamix_cores',uid,'listas'),orderBy('criado','desc'),limit(50));
  stop=onSnapshot(q,{includeMetadataChanges:true},snap=>{
   if(token!==epoch)return;
   online=!snap.metadata.fromCache;draw(snap);show();
  },()=>{if(token===epoch){online=false;failure='Não foi possível consultar as cores. Verifique as regras do Firebase.';show()}});
  send();
 }
 upload.onclick=()=>{
  if(!uid||!confirm('Enviar as listas locais sem conta vinculada para '+auth.currentUser.email+'?'))return;
  const all=read();
  for(const h of all)if(unbound(h)){h.colorId??=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');h.owner=uid}
  save(all);send();
 };
 el('colorRetry').onclick=()=>start(auth.currentUser);
 window.addEventListener('online',()=>start(auth.currentUser));
 window.addEventListener('offline',show);
 window.addEventListener('storage',e=>{if(e.key===STORE)show()});
 window.addEventListener('bipa-saved',send);
 onAuthStateChanged(auth,start);
}
