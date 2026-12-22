// ===== Áudios prontos — voz Helio (Devocional IBM) =====
// MP3 pronto por devocional/capítulo, baixado só quando a pessoa toca
// em Ouvir (começa em streaming, sem esperar baixar tudo), guardado no
// aparelho (Cache API, teto ~50 MB apagando os mais antigos sem uso) e
// com o próximo capítulo pré-baixado enquanto toca (na Bíblia; no
// devocional, pré-baixa a frase de aviso do fim, sem avançar de semana).
// Sem arquivo/sem internet e sem cópia guardada: quem chama cai para a
// voz do aparelho. Substitui as vozes geradas no aparelho (Kokoro/Piper),
// que falharam por memória no celular.
(function(){
'use strict';
// Hospedagem dos MP3: bucket R2 devocional-ibm-audios servido pelo
// Worker audios-devocional (confirmado 200 audio/mpeg em 2026-12-22).
const BASE='https://audios-devocional.dufretv48.workers.dev/';
const CACHE='ibm-audios-helio-v1';
const CHAVE_LIGADA='ibm_voz_helio';       // '0' = desligada; padrão ligada
const CHAVE_META='ibm_audios_helio_meta'; // {urlAbsoluta:{bytes,uso}}
const LIMITE=50*1024*1024;                // ~50 MB guardados no aparelho

// Sigla do leitor (blDados.ordem) -> pasta do livro nos áudios.
const SLUGS={GEN:'genesis',EXO:'exodo',LEV:'levitico',NUM:'numeros',DEU:'deuteronomio',
 JOS:'josue',JDG:'juizes',RUT:'rute','1SA':'1-samuel','2SA':'2-samuel','1KI':'1-reis',
 '2KI':'2-reis','1CH':'1-cronicas','2CH':'2-cronicas',EZR:'esdras',NEH:'neemias',
 EST:'ester',JOB:'jo',PSA:'salmos',PRO:'proverbios',ECC:'eclesiastes',SNG:'cantares',
 ISA:'isaias',JER:'jeremias',LAM:'lamentacoes',EZK:'ezequiel',DAN:'daniel',HOS:'oseias',
 JOL:'joel',AMO:'amos',OBA:'obadias',JON:'jonas',MIC:'miqueias',NAM:'naum',
 HAB:'habacuque',ZEP:'sofonias',HAG:'ageu',ZEC:'zacarias',MAL:'malaquias',MAT:'mateus',
 MRK:'marcos',LUK:'lucas',JHN:'joao',ACT:'atos',ROM:'romanos','1CO':'1-corintios',
 '2CO':'2-corintios',GAL:'galatas',EPH:'efesios',PHP:'filipenses',COL:'colossenses',
 '1TH':'1-tessalonicenses','2TH':'2-tessalonicenses','1TI':'1-timoteo','2TI':'2-timoteo',
 TIT:'tito',PHM:'filemom',HEB:'hebreus',JAS:'tiago','1PE':'1-pedro','2PE':'2-pedro',
 '1JN':'1-joao','2JN':'2-joao','3JN':'3-joao',JUD:'judas',REV:'apocalipse'};

function urlDevocional(semana){
 const n=Math.min(52,Math.max(1,parseInt(semana,10)||1));
 return BASE+'devocionais/semana-'+String(n).padStart(2,'0')+'.mp3';
}
function urlFimDevocional(){
 return BASE+'devocionais/fim-devocional.mp3';
}
function urlBiblia(sigla,capitulo){
 const slug=SLUGS[sigla];if(!slug)return null;
 return BASE+'biblia/'+slug+'/'+(parseInt(capitulo,10)||1)+'.mp3';
}
function ligada(){try{return localStorage.getItem(CHAVE_LIGADA)!=='0'}catch(e){return true}}
function definirLigada(v){try{localStorage.setItem(CHAVE_LIGADA,v?'1':'0')}catch(e){}if(!v)parar()}

// ---------- cache no aparelho (LRU, teto ~50 MB) ----------
const temCache=()=>typeof window!=='undefined'&&'caches' in window;
const absoluta=u=>new URL(u,location.href).href;
function lerMeta(){try{return JSON.parse(localStorage.getItem(CHAVE_META)||'{}')}catch(e){return{}}}
function gravarMeta(m){try{localStorage.setItem(CHAVE_META,JSON.stringify(m))}catch(e){}}
function tocarMeta(url,bytes){
 const m=lerMeta(),k=absoluta(url);
 m[k]={bytes:bytes||(m[k]&&m[k].bytes)||0,uso:Date.now()};
 gravarMeta(m);
}
// O Pages responde a página do app (200, text/html) para MP3 que ainda
// não existe — sem conferir o tipo, esse HTML era guardado como "áudio"
// e envenenava o cache: o capítulo nunca tocava a Helio, nem depois de
// o arquivo real entrar. Só vale resposta de áudio de verdade.
function ehAudio(resp){
 if(!resp||!resp.ok)return false;
 const ct=(resp.headers.get('content-type')||'').toLowerCase();
 return ct.startsWith('audio/')||ct.includes('octet-stream');
}
async function cacheMatch(url){
 if(!temCache())return null;
 try{
  const c=await caches.open(CACHE);
  const guardado=await c.match(absoluta(url));
  if(guardado&&!ehAudio(guardado)){await c.delete(absoluta(url));return null}
  return guardado;
 }catch(e){return null}
}
// Apaga os mais antigos sem uso até caber no teto (nunca o que está
// tocando nem o próximo pré-baixado).
async function podar(proteger){
 if(!temCache())return;
 try{
  const c=await caches.open(CACHE),reqs=await c.keys(),m=lerMeta();
  const vivos=new Set(reqs.map(r=>r.url));
  Object.keys(m).forEach(k=>{if(!vivos.has(k))delete m[k]});
  let total=Object.values(m).reduce((s,x)=>s+(x.bytes||0),0);
  if(total>LIMITE){
   const antigos=Object.entries(m)
    .filter(([k])=>!(proteger&&proteger.has(k)))
    .sort((a,b)=>(a[1].uso||0)-(b[1].uso||0));
   for(const [k,x] of antigos){
    if(total<=LIMITE)break;
    if(await c.delete(k)){total-=x.bytes||0;delete m[k]}
   }
  }
  gravarMeta(m);
 }catch(e){}
}
async function guardar(url,proteger){
 if(!temCache()||!navigator.onLine)return false;
 try{
  if(await cacheMatch(url)){tocarMeta(url);return true}
  const resp=await fetch(url);
  if(!ehAudio(resp))return false;
  const copia=resp.clone();
  const blob=await resp.blob();
  if(!blob.size||blob.size>LIMITE)return false;
  const c=await caches.open(CACHE);
  await c.put(absoluta(url),copia);
  tocarMeta(url,blob.size);
  const prot=new Set(proteger||[]);prot.add(absoluta(url));
  await podar(prot);
  return true;
 }catch(e){return false}
}
const prebaixando=new Set();
function prebaixar(url){
 if(!url||prebaixando.has(url))return;
 prebaixando.add(url);
 guardar(url,protegidos()).catch(()=>{}).finally(()=>prebaixando.delete(url));
}
async function espacoBytes(){
 if(!temCache())return 0;
 try{
  const c=await caches.open(CACHE),reqs=await c.keys(),m=lerMeta();
  let total=0,mudou=false;
  for(const r of reqs){
   if(m[r.url]&&m[r.url].bytes){total+=m[r.url].bytes;continue}
   const resp=await c.match(r);
   const blob=resp?await resp.blob():null;
   const bytes=blob?blob.size:0;
   m[r.url]={bytes:bytes,uso:(m[r.url]&&m[r.url].uso)||Date.now()};
   total+=bytes;mudou=true;
  }
  if(mudou)gravarMeta(m);
  return total;
 }catch(e){return 0}
}
async function apagarTudo(){
 parar();
 try{if(temCache())await caches.delete(CACHE)}catch(e){}
 try{localStorage.removeItem(CHAVE_META)}catch(e){}
}

// ---------- player (playlist + Media Session + temporizador) ----------
// Playlist: ao terminar um item, continua sozinho para o próximo
// (opts.proximo(item) devolve o item seguinte ou null no fim — capítulo
// seguinte virando o livro, semana seguinte do devocional), pré-baixando
// o próximo enquanto toca. Se o próximo arquivo ainda não existir, a
// leitura para no fim do atual, sem trocar de voz no meio (para não
// assustar quem ouve para dormir), e avisa discreto via
// opts.aoSemProximo(item) — quem chama mostra o toast.
// Media Session: tela bloqueada/fone com play/pausa, próximo/anterior,
// título do capítulo/semana e a capa do peixinho.
// Temporizador para dormir: pausa suave (volume abaixando) ao vencer.
let audio=null,sessao=0,estadoAtual=null,velocidadeAtual=1;
let urlTocando=null,urlProxima=null;
let fila=null; // {restantes,proximo,aoMudar,aoAvancar,aoProgresso,historico,atual,pendente,jaTocou,resolver,rejeitar}
function protegidos(){
 const s=new Set();
 if(urlTocando)s.add(absoluta(urlTocando));
 if(urlProxima)s.add(absoluta(urlProxima));
 return s;
}
function mudar(est){
 estadoAtual=est;
 try{
  if('mediaSession' in navigator)
   navigator.mediaSession.playbackState=est==='tocando'?'playing':est==='pausado'?'paused':'none';
 }catch(e){}
 if(fila&&fila.aoMudar){try{fila.aoMudar(est)}catch(e){}}
}
function estado(){return estadoAtual} // 'tocando' | 'pausado' | null
function parar(){
 sessao++;cancelarFade();
 if(audio){try{audio.pause()}catch(e){}try{audio.removeAttribute('src');audio.load()}catch(e){}audio=null}
 urlTocando=null;urlProxima=null;
 const f=fila;fila=null;
 if(estadoAtual)mudarCom(f,null);else estadoAtual=null;
 if(f&&f.resolver)f.resolver();
}
function mudarCom(f,est){
 estadoAtual=est;
 try{
  if('mediaSession' in navigator)
   navigator.mediaSession.playbackState=est==='tocando'?'playing':est==='pausado'?'paused':'none';
 }catch(e){}
 if(f&&f.aoMudar){try{f.aoMudar(est)}catch(e){}}
}
function alternar(){ // play/pausa do que está tocando
 if(!audio||!estadoAtual)return null;
 cancelarFade();
 if(estadoAtual==='tocando'){try{audio.pause()}catch(e){}mudar('pausado')}
 else{try{audio.volume=1}catch(e){}audio.play().catch(()=>{});mudar('tocando')}
 return estadoAtual;
}
function definirVelocidade(v){
 velocidadeAtual=[0.85,1,1.15].includes(v)?v:1;
 if(audio)try{audio.playbackRate=velocidadeAtual}catch(e){}
}
function velocidade(){return velocidadeAtual}
function irPara(segundos){if(audio&&isFinite(segundos))try{audio.currentTime=Math.max(0,segundos)}catch(e){}}

// ---------- Media Session (tela bloqueada / fone) ----------
const msHandlers={};
function msDefinir(acao,fn){
 msHandlers[acao]=fn;
 try{if('mediaSession' in navigator)navigator.mediaSession.setActionHandler(acao,fn)}catch(e){}
}
function msRegistrar(){
 if(msHandlers.play)return;
 msDefinir('play',()=>{if(estadoAtual==='pausado')alternar()});
 msDefinir('pause',()=>{if(estadoAtual==='tocando')alternar()});
 msDefinir('stop',()=>parar());
 msDefinir('nexttrack',()=>pular(1));
 msDefinir('previoustrack',()=>pular(-1));
}
function msMetadata(item){
 try{
  if(!('mediaSession' in navigator)||typeof MediaMetadata==='undefined')return;
  navigator.mediaSession.metadata=new MediaMetadata({
   title:(item&&item.titulo)||'Devocional IBM',
   artist:'Igreja Batista no Moneró',
   album:(item&&item.subtitulo)||'Devocional IBM',
   artwork:[
    {src:new URL('icons/icon-512.png',location.href).href,sizes:'512x512',type:'image/png'},
    {src:new URL('icons/icon-192.png',location.href).href,sizes:'192x192',type:'image/png'}
   ]
  });
 }catch(e){}
}
function mediaSessionInfo(){
 let titulo=null,artista=null,album=null,artwork=[],playbackState=null;
 try{
  if('mediaSession' in navigator){
   const m=navigator.mediaSession.metadata;
   if(m){titulo=m.title;artista=m.artist;album=m.album;
    artwork=(m.artwork||[]).map(a=>a.src)}
   playbackState=navigator.mediaSession.playbackState;
  }
 }catch(e){}
 return {titulo:titulo,artista:artista,album:album,artwork:artwork,
  playbackState:playbackState,handlers:Object.keys(msHandlers)};
}
// Mesmo caminho dos botões da tela bloqueada/fone (usado também em teste).
function acionarMediaSession(acao){if(msHandlers[acao])msHandlers[acao]()}

// ---------- temporizador para dormir ----------
let timerId=null,timerFim=0,timerMin=0,fadeId=null,aoTimerVencerFn=null;
function aoTimerVencer(fn){aoTimerVencerFn=fn}
function cancelarFade(){
 if(fadeId){clearInterval(fadeId);fadeId=null}
 if(audio)try{audio.volume=1}catch(e){}
}
function definirTimerMinutos(min){
 min=parseFloat(min)||0;
 if(timerId){clearTimeout(timerId);timerId=null}
 timerMin=min;timerFim=min>0?Date.now()+min*60000:0;
 if(min>0){
  timerId=setTimeout(()=>{
   timerId=null;timerMin=0;timerFim=0;
   if(estadoAtual==='tocando'&&audio){
    // pausa suave: abaixa o volume em ~2s e pausa; só então avisa
    const a=audio;
    fadeId=setInterval(()=>{
     try{a.volume=Math.max(0,a.volume-0.05)}catch(e){}
     if(a.volume<=0.01){
      clearInterval(fadeId);fadeId=null;
      try{a.pause();a.volume=1}catch(e){}
      if(audio===a&&estadoAtual==='tocando')mudar('pausado');
      if(aoTimerVencerFn){try{aoTimerVencerFn()}catch(e){}}
     }
    },100);
   }else if(aoTimerVencerFn){try{aoTimerVencerFn()}catch(e){}}
  },min*60000);
 }
 return timerMin;
}
function timerMinutos(){return timerMin}
function timerRestanteSeg(){return timerFim?Math.max(0,Math.round((timerFim-Date.now())/1000)):0}

// Confere se o arquivo existe antes de assumir a leitura (senão o
// chamador cai para a voz do aparelho sem tocar nada pela metade).
async function existe(url){
 if(await cacheMatch(url))return true;
 if(!navigator.onLine)return false;
 try{
  const ctl=('AbortController' in window)?new AbortController():null;
  const t=ctl?setTimeout(()=>ctl.abort(),6000):null;
  const resp=await fetch(url,{method:'HEAD',signal:ctl?ctl.signal:undefined});
  if(t)clearTimeout(t);
  return ehAudio(resp);
 }catch(e){return true} // rede/CORS incerto: tenta tocar; erro do <audio> decide
}
function tocarUm(item,minha){
 return new Promise(async(resolve,reject)=>{
  let comecou=false,blobUrl=null;
  const a=new Audio();audio=a;urlTocando=item.url;
  a.preload='auto';a.playbackRate=velocidadeAtual;
  const limpar=()=>{if(blobUrl){URL.revokeObjectURL(blobUrl);blobUrl=null}};
  a.onplaying=()=>{
   if(minha!==sessao)return;
   if(!comecou){
    comecou=true;if(fila)fila.jaTocou=true;mudar('tocando');
    // Guarda p/ ouvir sem internet depois + pré-baixa o próximo.
    guardar(item.url,protegidos()).catch(()=>{});
    if(urlProxima)prebaixar(urlProxima);
   }else if(estadoAtual==='pausado')mudar('tocando');
  };
  a.onpause=()=>{if(minha===sessao&&comecou&&!a.ended&&estadoAtual==='tocando')mudar('pausado')};
  // Progresso p/ acompanhar a leitura (destacar o versículo atual).
  const progresso=()=>{if(minha===sessao&&fila&&fila.aoProgresso){
   try{fila.aoProgresso(item,a.currentTime||0,a.duration||0)}catch(e){}}};
  a.ontimeupdate=progresso;a.onseeked=progresso;a.onloadedmetadata=progresso;
  a.onended=()=>{limpar();resolve(true)};
  a.onerror=()=>{
   limpar();
   if(comecou)resolve(false); // cortou no meio: encerra sem trocar de voz
   else{const e=new Error('sem áudio pronto');e.semAudio=true;reject(e)}
  };
  try{
   const guardado=await cacheMatch(item.url);
   if(minha!==sessao){resolve(false);return}
   if(guardado){
    const blob=await guardado.blob();
    if(minha!==sessao){resolve(false);return}
    blobUrl=URL.createObjectURL(blob);a.src=blobUrl;tocarMeta(item.url,blob.size);
   }else a.src=item.url; // streaming: começa em 1–2s, sem baixar tudo antes
   await a.play();
  }catch(e){
   limpar();
   if(minha!==sessao){resolve(false);return}
   const erro=new Error('sem áudio pronto');erro.semAudio=true;reject(erro);
  }
 });
}
// Descobre (uma vez) e pré-baixa o item seguinte da playlist.
function prepararProximo(item){
 if(!fila)return null;
 if(fila.pendente===undefined){
  fila.pendente=null;
  if(fila.restantes.length)fila.pendente=fila.restantes[0];
  else if(fila.proximo){try{fila.pendente=fila.proximo(item)||null}catch(e){fila.pendente=null}}
  else if(fila.proximaUrl)fila.pendente={url:fila.proximaUrl,soPrefetch:true};
 }
 urlProxima=fila.pendente?fila.pendente.url:null;
 return fila.pendente;
}
async function tocarSequencia(primeiro,minha){
 let item=primeiro;
 while(item){
  if(minha!==sessao||!fila)return;
  fila.atual=item;fila.pendente=undefined;
  if(!(await existe(item.url))){
   if(minha!==sessao||!fila)return;
   if(!fila.jaTocou){const e=new Error('sem áudio pronto');e.semAudio=true;throw e}
   // próximo ainda não existe: para aqui (sem trocar de voz) e avisa
   if(fila.aoSemProximo){try{fila.aoSemProximo(item)}catch(e){}}
   break;
  }
  if(minha!==sessao||!fila)return;
  msMetadata(item);
  if(fila.aoAvancar){try{fila.aoAvancar(item)}catch(e){}}
  prepararProximo(item);
  const ok=await tocarUm(item,minha);
  if(minha!==sessao||!fila)return;
  if(!ok)break;
  const prox=prepararProximo(item);
  if(!prox||prox.soPrefetch)break;
  fila.historico.push(item);
  if(fila.restantes.length&&fila.restantes[0]===prox)fila.restantes.shift();
  item=prox;
 }
 if(minha===sessao&&fila){
  const f=fila;fila=null;audio=null;urlTocando=null;urlProxima=null;
  mudarCom(f,null);
  if(f.resolver)f.resolver();
 }
}
// Próximo/anterior da tela bloqueada/fone (e de qualquer botão futuro).
function pular(delta){
 if(!fila||!fila.atual)return;
 if(delta<0&&audio&&audio.currentTime>3){try{audio.currentTime=0}catch(e){}return}
 let alvo=null;
 if(delta>0){
  alvo=prepararProximo(fila.atual);
  if(!alvo||alvo.soPrefetch)return;
  fila.historico.push(fila.atual);
  if(fila.restantes.length&&fila.restantes[0]===alvo)fila.restantes.shift();
 }else{
  alvo=fila.historico.pop();
  if(!alvo)return;
  fila.restantes.unshift(fila.atual);
 }
 sessao++;cancelarFade();
 if(audio){try{audio.pause()}catch(e){}audio=null}
 fila.pendente=undefined;
 tocarSequencia(alvo,sessao).catch(()=>{});
}
// itens: [{url,chave,titulo,subtitulo,...}] em sequência.
// opts: {velocidade, proximo(item)->item|null (playlist contínua),
//        proximaUrl (só pré-baixar, legado), aoAvancar(item),
//        aoSemProximo(item) (próximo sem MP3: parou, avisar discreto),
//        aoMudar('tocando'|'pausado'|null),
//        aoProgresso(item,currentTime,duration)}
// Rejeita com e.semAudio se o 1º arquivo não existir/não tocar —
// é o sinal para o chamador usar a voz do aparelho.
function tocarLista(itens,opts){
 opts=opts||{};
 const lista=(itens||[]).filter(x=>x&&x.url);
 if(!lista.length){const e=new Error('sem áudio pronto');e.semAudio=true;return Promise.reject(e)}
 parar();msRegistrar();
 definirVelocidade(opts.velocidade||1);
 return new Promise((resolve,reject)=>{
  fila={restantes:lista.slice(1),proximo:opts.proximo||null,
   proximaUrl:opts.proximaUrl||null,aoMudar:opts.aoMudar||null,
   aoAvancar:opts.aoAvancar||null,aoSemProximo:opts.aoSemProximo||null,
   aoProgresso:opts.aoProgresso||null,
   historico:[],atual:null,
   pendente:undefined,jaTocou:false,resolver:resolve,rejeitar:reject};
  tocarSequencia(lista[0],++sessao).catch(e=>{
   if(fila&&!fila.jaTocou){const f=fila;fila=null;urlTocando=null;urlProxima=null;mudarCom(f,null);reject(e)}
   else if(fila){const f=fila;fila=null;
    if(f.aoSemProximo&&f.atual){try{f.aoSemProximo(f.atual)}catch(e2){}}
    mudarCom(f,null);resolve()}
  });
 });
}
function itemAtual(){return fila?fila.atual:null}
// Tempos EXATOS por versículo (whisper, palavra a palavra): JSON pequeno
// por capítulo no mesmo R2. Sem manifesto, retorna null e o destaque
// usa o modelo calibrado.
const temposCache={};
function tempos(sigla,capitulo){
 const slug=SLUGS[sigla];if(!slug)return Promise.resolve(null);
 const chave=slug+'/'+(parseInt(capitulo,10)||1);
 if(!temposCache[chave])temposCache[chave]=
  fetch(BASE+'tempos/'+chave+'.json')
   .then(r=>r.ok?r.json():null)
   .then(j=>(j&&Array.isArray(j.v)&&j.v.length)?j.v:null)
   .catch(()=>null);
 return temposCache[chave];
}

window.AH={BASE,SLUGS,LIMITE,urlDevocional,urlFimDevocional,urlBiblia,ligada,definirLigada,
 tocarLista,parar,alternar,estado,definirVelocidade,velocidade,prebaixar,
 espacoBytes,apagarTudo,itemAtual,pular,irPara,tempos,
 definirTimerMinutos,timerMinutos,timerRestanteSeg,aoTimerVencer,
 mediaSessionInfo,acionarMediaSession,
 _audio:()=>audio};
})();
