// ===== Vozes bonitas (Piper + Kokoro) — Devocional IBM =====
// Baixar uma vez, ouvir sempre: cada voz baixa só quando a pessoa
// toca em Baixar, fica guardada no aparelho e funciona sem internet.
// Se algo falhar, quem chama cai para a voz do aparelho.
(function(){
'use strict';
const VOZES=[
 {id:'kokoro-dora',motor:'kokoro',voiceId:'pf_dora',nome:'Dora',genero:'feminina',mb:92,amostra:'kokoro-dora'},
 {id:'kokoro-alex',motor:'kokoro',voiceId:'pm_alex',nome:'Alex',genero:'masculina',mb:92,amostra:'kokoro-alex'},
 {id:'kokoro-santa',motor:'kokoro',voiceId:'pm_santa',nome:'Santa',genero:'masculina',mb:92,amostra:'kokoro-santa'},
 {id:'piper-faber',motor:'piper',voiceId:'pt_BR-faber-medium',nome:'Faber',genero:'masculina',mb:63,amostra:'piper-faber'},
 {id:'piper-cadu',motor:'piper',voiceId:'pt_BR-cadu-medium',nome:'Cadu',genero:'masculina',mb:63,amostra:'piper-cadu'},
 {id:'piper-jeff',motor:'piper',voiceId:'pt_BR-jeff-medium',nome:'Jeff',genero:'masculina',mb:63,amostra:'piper-jeff'},
 {id:'piper-edresson',motor:'piper',voiceId:'pt_BR-edresson-low',nome:'Edresson',genero:'masculina, mais lenta',mb:63,amostra:'piper-edresson'}
];
const CHAVE='ibm_voz_bonita',CHAVE_KOKORO='ibm_kokoro_baixado';
let piperLib=null,piperCarregando=null,kokoroLib=null,kokoroCarregando=null;
let baixadasPiper=null; // Set de voiceId guardados (OPFS)
let sessao=0,audioAtual=null,amostraAudio=null,baixando=null;

function escolhidaId(){try{return localStorage.getItem(CHAVE)||''}catch(e){return''}}
function vozPorId(id){return VOZES.find(v=>v.id===id)||null}
function kokoroBaixado(){try{return localStorage.getItem(CHAVE_KOKORO)==='1'}catch(e){return false}}
function estaBaixada(v){
 if(v.motor==='kokoro')return kokoroBaixado();
 return !!(baixadasPiper&&baixadasPiper.has(v.voiceId));
}
// Voz bonita pronta para usar neste idioma? (pt: qualquer uma; en: só Kokoro)
function pronta(idioma){
 const v=vozPorId(escolhidaId());
 if(!v||!estaBaixada(v))return null;
 if(idioma==='en'&&v.motor!=='kokoro')return null;
 return v;
}
async function carregarPiper(){
 if(piperLib)return piperLib;
 if(!piperCarregando)piperCarregando=import('https://cdn.jsdelivr.net/npm/@diffusionstudio/vits-web@1.0.3/+esm')
  .then(m=>{piperLib=m;return m}).catch(e=>{piperCarregando=null;throw e});
 return piperCarregando;
}
async function carregarKokoro(progresso){
 if(kokoroLib)return kokoroLib;
 if(!kokoroCarregando)kokoroCarregando=(async()=>{
  const m=await import('https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/+esm');
  const tts=await m.KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX',{
   dtype:'q8',device:'wasm',
   progress_callback:p=>{if(progresso&&p&&p.status==='progress'&&p.total)progresso(p.loaded/p.total)}
  });
  kokoroLib=tts;return tts;
 })().catch(e=>{kokoroCarregando=null;throw e});
 return kokoroCarregando;
}
async function atualizarBaixadas(){
 try{
  const lib=await carregarPiper();
  baixadasPiper=new Set(await lib.stored());
 }catch(e){baixadasPiper=new Set()}
 return baixadasPiper;
}
function pararAmostra(){if(amostraAudio){try{amostraAudio.pause()}catch(e){}amostraAudio=null}}
let amostrasCarregando=null;
function carregarAmostras(){
 if(window.VB_AMOSTRAS)return Promise.resolve();
 if(!amostrasCarregando)amostrasCarregando=new Promise((resolve,reject)=>{
  const sc=document.createElement('script');sc.src='vozes-amostras.js';
  sc.onload=resolve;sc.onerror=reject;document.head.append(sc);
 });
 return amostrasCarregando;
}
async function ouvirAmostra(v,btn){
 pararAmostra();parar();
 if(btn)btn.textContent='⏳ Carregando…';
 try{await carregarAmostras()}catch(e){if(btn)btn.textContent='▶ Ouvir teste';return}
 const a=new Audio(window.VB_AMOSTRAS[v.amostra]);amostraAudio=a;
 if(btn)btn.textContent='⏸ Tocando…';
 const fim=()=>{if(amostraAudio===a)amostraAudio=null;if(btn)btn.textContent='▶ Ouvir teste'};
 a.onended=fim;a.onerror=fim;
 a.play().catch(fim);
}
async function baixar(v,progresso){
 if(baixando)throw new Error('já baixando');
 baixando=v.id;
 try{
  if(v.motor==='piper'){
   const lib=await carregarPiper();
   await lib.download(v.voiceId,p=>{if(progresso&&p&&p.total)progresso(Math.min(1,p.loaded/p.total))});
   for(let t=0;t<10;t++){await atualizarBaixadas();if(estaBaixada(v))break;await new Promise(r=>setTimeout(r,500))}
  }else{
   await carregarKokoro(progresso);
   try{localStorage.setItem(CHAVE_KOKORO,'1')}catch(e){}
  }
 }finally{baixando=null}
}
async function apagar(v){
 if(v.motor==='piper'){
  const lib=await carregarPiper();
  await lib.remove(v.voiceId);
  await atualizarBaixadas();
 }else{
  // Kokoro: apaga o cache do modelo guardado pelo navegador
  try{
   if(window.caches){const nomes=await caches.keys();
    for(const n of nomes){const c=await caches.open(n);const reqs=await c.keys();
     for(const r of reqs){if(/kokoro/i.test(r.url))await c.delete(r)}}}
  }catch(e){}
  try{localStorage.removeItem(CHAVE_KOKORO)}catch(e){}
  kokoroLib=null;kokoroCarregando=null;
 }
 if(escolhidaId()===v.id){try{localStorage.removeItem(CHAVE)}catch(e){}}
}
function usar(v){
 try{if(v)localStorage.setItem(CHAVE,v.id);else localStorage.removeItem(CHAVE)}catch(e){}
}
async function gerar(v,texto,velocidade,idioma){
 if(v.motor==='piper'){
  const lib=await carregarPiper();
  return await lib.predict({text:texto,voiceId:v.voiceId});
 }
 const tts=await carregarKokoro();
 const voice=idioma==='en'?'af_heart':v.voiceId;
 const audio=await tts.generate(texto,{voice:voice,speed:velocidade||1});
 return audio.toBlob();
}
function parar(){
 sessao++;pararAmostra();
 if(audioAtual){try{audioAtual.pause()}catch(e){}audioAtual=null}
}
// Lê trechos frase a frase, gerando a próxima enquanto toca a atual.
// velocidade: Piper não tem ajuste de geração; aplica playbackRate.
// Retorna Promise que resolve no fim; rejeita se a 1ª frase falhar
// (quem chama cai para a voz do aparelho).
async function falar(trechos,idioma,velocidade){
 const v=pronta(idioma);
 if(!v)throw new Error('sem voz bonita');
 pararAmostra();
 const minha=++sessao;
 let proxima=null;
 const gerarTrecho=i=>i<trechos.length?gerar(v,trechos[i],velocidade,idioma).catch(e=>({erro:e})):null;
 proxima=gerarTrecho(0);
 for(let i=0;i<trechos.length;i++){
  if(minha!==sessao)return;
  const blob=await proxima;
  if(minha!==sessao)return;
  if(!blob||blob.erro)throw (blob&&blob.erro)||new Error('geração falhou');
  proxima=gerarTrecho(i+1);
  await new Promise((resolve,reject)=>{
   const url=URL.createObjectURL(blob);
   const a=new Audio(url);audioAtual=a;
   if(v.motor==='piper')a.playbackRate=velocidade||1;
   a.onended=()=>{URL.revokeObjectURL(url);resolve()};
   a.onerror=()=>{URL.revokeObjectURL(url);reject(new Error('áudio falhou'))};
   a.play().catch(reject);
   const vigia=setInterval(()=>{
    if(minha!==sessao){clearInterval(vigia);try{a.pause()}catch(e){}URL.revokeObjectURL(url);resolve()}
    if(a.ended)clearInterval(vigia);
   },200);
  });
 }
 if(audioAtual)audioAtual=null;
}
window.VB={VOZES,escolhidaId,vozPorId,estaBaixada,pronta,atualizarBaixadas,
 ouvirAmostra,baixar,apagar,usar,falar,parar,
 get baixando(){return baixando}};
})();
