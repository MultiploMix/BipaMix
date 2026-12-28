/* Bipador Universal V58 - leitura adaptativa mantendo ZXing WASM e fallback V33.
   Usa o ponyfill BarcodeDetector (Sec-ant) carregado pela pagina.
   Interface compativel com os metodos usados pela V33.
   O modulo e descartado automaticamente se falhar; leitor V33 permanece como reserva.
*/
(function(global){
 'use strict';
 class LeitorWasmBipador {
  constructor(targetId,options={}) {
   this.isWasm=true;
   this.targetId=targetId;
   this.mode=options.mode||'product';
   this.stopped=false;
   this.paused=false;
   this.timer=null;
   this.stream=null;
   this.video=null;
   this.detector=null;
   this.canvas=document.createElement('canvas');
   this.ctx=this.canvas.getContext('2d',{willReadFrequently:true});
   // Segundo canvas mantém o detalhe para QR denso sem realocar a cada tentativa.
   this.detailCanvas=document.createElement('canvas');
   this.detailCtx=this.detailCanvas.getContext('2d',{willReadFrequently:true});
   this.misses=0;
   this.failures=0;
   this.firstResult=false;
   this.onRuntimeError=null;
   this.stats={motor:'ZXing WebAssembly',tentativas:0,tempoCameraMs:0,tempoLeituraMs:0};
  }
  setPhase(mode){
   if(this.mode===mode)return;
   this.mode=mode;this.misses=0;
   this.detector=new global.BarcodeDetectionAPI.BarcodeDetector({formats:this._formats()});
  }
  _formats(){
   return this.mode==='order'||this.mode==='list' ? ['qr_code']:
    this.mode==='ean-catalog'?['ean_13','ean_8','upc_a','code_128']:
    ['qr_code','ean_13','ean_8','upc_a','code_128'];
  }
  async start(camera,constraints,onSuccess,onError){
   if(!navigator.mediaDevices?.getUserMedia)throw Error('Camera nao disponivel no navegador');
   if(!global.BarcodeDetectionAPI?.BarcodeDetector)throw Error('Motor WebAssembly nao foi carregado');
   if(!this.ctx)throw Error('Canvas indisponivel');
   this.stopped=false;
   this.paused=false;
   this.onSuccess=onSuccess;
   this.onError=onError;
   this.detector=new global.BarcodeDetectionAPI.BarcodeDetector({formats:this._formats()});
   const begin=performance.now();
   try{
    this.stream=await navigator.mediaDevices.getUserMedia({audio:false,video:constraints.videoConstraints||{facingMode:{ideal:'environment'}}});
    if(this.stopped){this.stream.getTracks().forEach(t=>t.stop());throw Error('Leitura interrompida');}
    const target=document.getElementById(this.targetId);
    if(!target)throw Error('Area de camera nao encontrada');
    const v=document.createElement('video');
    v.id='bipadorWasmVideo';
    v.autoplay=true;v.muted=true;v.playsInline=true;
    v.setAttribute('playsinline','');v.setAttribute('webkit-playsinline','');
    v.setAttribute('aria-label','Camera para leitura de codigos');
    v.style.cssText='display:block;width:100%;height:100%;object-fit:cover;background:#050608';
    v.srcObject=this.stream;
    v.onclick=()=>{
     this.misses=Math.max(this.misses,4);
     const track=this.stream?.getVideoTracks?.()[0];
     const caps=track?.getCapabilities?.();
     if(caps?.focusMode?.includes('single-shot')&&track?.applyConstraints){
      track.applyConstraints({advanced:[{focusMode:'single-shot'}]}).then(()=>{
       if(caps.focusMode.includes('continuous'))setTimeout(()=>track.applyConstraints({advanced:[{focusMode:'continuous'}]}).catch(()=>{}),650);
      }).catch(()=>{});
     }
    };
    target.replaceChildren(v);
    this.video=v;
    await v.play();
    if(this.stopped)throw Error('Leitura interrompida');
    this.stats.tempoCameraMs=Math.round(performance.now()-begin);
    this.captureStartedAt=performance.now();
    global.__bipadorV34Leitor={...this.stats};
    this._next(40);
   }catch(e){
    await this.stop();
    throw e;
   }
  }
  _next(delay=95){
   clearTimeout(this.timer);
   if(this.stopped||this.paused)return;
   this.timer=setTimeout(()=>void this._tick(),delay);
  }
  _drawFrame(){
   const v=this.video;
   if(!v||v.readyState<2||!v.videoWidth||!v.videoHeight)return null;
   const vw=v.videoWidth,vh=v.videoHeight;
   const previewW=v.clientWidth||vw,previewH=v.clientHeight||vh;
   const isContain=global.getComputedStyle?.(v).objectFit==='contain';
   const fill=isContain?Math.min(previewW/vw,previewH/vh):Math.max(previewW/vw,previewH/vh);
   const shownW=Math.min(vw,previewW/fill),shownH=Math.min(vh,previewH/fill);
   let x=0,y=0,w=shownW,h=shownH;
   const tightCrop=(this.mode==='order'||this.mode==='product')&&this.misses>=5&&this.misses%2===1;
   if(tightCrop){
    w=shownW*.58;h=shownH*.58;x=(vw-w)/2;y=(vh-h)/2;
   }else if(this.mode==='order'){
    // Inclua a margem do QR sem perder a resolução nativa.
    w=shownW*.94;h=shownH*.94;x=(vw-w)/2;y=(vh-h)/2;
   }else if(this.mode==='list'){
    // QR Master conserva a qualidade anterior; nunca reduzir detalhes.
    const side=Math.min(shownW*.98,shownH*.98);
    x=(vw-side)/2;y=(vh-side)/2;w=h=side;
   }else{
    w=shownW*.84;h=shownH*.66;x=(vw-w)/2;y=(vh-h)/2;
   }
   // Depois de dois quadros sem leitura, preserve o detalhe do sensor na mira.
   const detail=this.mode==='list'||this.mode==='order'||this.misses>=2;
   const longest=detail?1920:960;
   const canvas=detail?this.detailCanvas:this.canvas;
   const ctx=detail?this.detailCtx:this.ctx;
   const scale=Math.min(1,longest/Math.max(w,h));
   const cw=Math.max(160,Math.round(w*scale));
   const ch=Math.max(160,Math.round(h*scale));
   if(canvas.width!==cw)canvas.width=cw;
   if(canvas.height!==ch)canvas.height=ch;
   ctx.drawImage(v,x,y,w,h,0,0,cw,ch);
   this.stats.resolucao=(detail?'detalhe':'rapida')+' '+cw+'x'+ch;
   return canvas;
  }
  _increaseContrast(){
   const canvas=this.detailCanvas,ctx=this.detailCtx;
   const frame=ctx.getImageData(0,0,canvas.width,canvas.height),pixels=frame.data;
   const bins=new Uint32Array(256);
   let samples=0;
   for(let i=0;i<pixels.length;i+=16){
    const gray=(pixels[i]*77+pixels[i+1]*150+pixels[i+2]*29)>>8;
    bins[gray]++;samples++;
   }
   const tail=Math.max(1,Math.floor(samples*.02));
   let low=0,high=255,below=0,above=0;
   while(low<255&&(below+=bins[low])<tail)low++;
   while(high>0&&(above+=bins[high])<tail)high--;
   const range=high-low;
   if(range<12||range>=210)return false;
   const contrast=Math.min(5,255/range);
   for(let i=0;i<pixels.length;i+=4){
    const gray=(pixels[i]*77+pixels[i+1]*150+pixels[i+2]*29)>>8;
    pixels[i]=pixels[i+1]=pixels[i+2]=128+(gray-(low+high)/2)*contrast;
   }
   ctx.putImageData(frame,0,0);
   return true;
  }
  async _tick(){
   if(this.stopped||this.paused)return;
   // iOS pode manter a aba sem primeiro plano: evita gastar bateria.
   if(document.hidden){this._next(180);return;}
   const started=performance.now();
   try{
    const frame=this._drawFrame();
    if(!frame){this._next(70);return;}
    const detector=this.detector;
    let found=await detector.detect(frame);
    if(detector!==this.detector){this._next(10);return;}
    if(this.stopped||this.paused)return;
    // Reprocesse um recorte por vez, sem aplicar contraste a todo quadro.
    if(!found.some(i=>i.rawValue&&(!this.acceptsValue||this.acceptsValue(i.rawValue)))&&frame===this.detailCanvas&&this.misses>=4&&this.misses%3===1&&this._increaseContrast()){
     found=await detector.detect(frame);
     if(detector!==this.detector){this._next(10);return;}
     if(this.stopped||this.paused)return;
    }
    this.failures=0;
    this.stats.tentativas++;
    this.stats.tempoLeituraMs=Math.round(performance.now()-started);
    global.__bipadorV34Leitor={...this.stats};
    let code=null, nearest=Infinity;
    for(const item of found||[]){
     if(typeof item.rawValue!=='string'||!item.rawValue.trim())continue;
     if(this.acceptsValue&&!this.acceptsValue(item.rawValue))continue;
     const box=item.boundingBox;
     const dx=box?(box.x+box.width/2)/frame.width-.5:0;
     const dy=box?(box.y+box.height/2)/frame.height-.5:0;
     const distance=dx*dx+dy*dy;
     if(distance<nearest){nearest=distance;code=item;}
    }
    if(!code){this.misses++;this.onError?.();}
    if(code){
     this.misses=0;
     this.paused=true; // Impede leitura duplicada antes de fechar ou pausar a camera.
     this.firstResult=true;
     this.stats.tempoAteLeituraMs=Math.round(performance.now()-this.captureStartedAt);
     global.__bipadorV34Leitor={...this.stats};
     Promise.resolve().then(()=>this.onSuccess(code.rawValue));
     return;
    }
   }catch(e){
    if(this.stopped||this.paused)return;
    this.failures++;
    if(this.failures>=2){
     this.paused=true;
     if(typeof this.onRuntimeError==='function')this.onRuntimeError(e);
     return;
    }
   }
   const elapsed=performance.now()-started;
   // Não aguarda 110ms extras após decodificação; mantém um único decode ativo.
   this._next(Math.max(15,95-elapsed));
  }
  pause(){
   if(this.stopped)throw Error('Camera encerrada');
   this.paused=true;
   clearTimeout(this.timer);
   this.video?.pause();
  }
  resume(){
   if(this.stopped)throw Error('Camera encerrada');
   this.paused=false;
   if(this.video){
    this.video.play().then(()=>this._next(35)).catch(e=>{
     if(typeof this.onRuntimeError==='function')this.onRuntimeError(e);
    });
   }
  }
  getRunningTrackCapabilities(){return this.stream?.getVideoTracks()[0]?.getCapabilities?.()||{}}
  getRunningTrackSettings(){return this.stream?.getVideoTracks()[0]?.getSettings?.()||{}}
  async applyVideoConstraints(c){const t=this.stream?.getVideoTracks()[0];if(!t)throw Error('Camera indisponivel');return t.applyConstraints(c)}
  async stop(){
   this.stopped=true;
   this.paused=true;
   clearTimeout(this.timer);
   if(this.video){this.video.pause();this.video.srcObject=null;}
   if(this.stream){this.stream.getTracks().forEach(t=>{try{t.stop()}catch(e){}});this.stream=null;}
  }
  clear(){
   const host=document.getElementById(this.targetId);
   if(host)host.replaceChildren();
   this.video=null;
  }
 }
 global.LeitorWasmBipador=LeitorWasmBipador;
})(window);
