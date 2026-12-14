
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {VRMLoaderPlugin,VRMUtils} from '@pixiv/three-vrm';
const $=id=>document.getElementById(id), status=t=>$('status').textContent=t;

/* ---- 3D ---- */
const stage=$('stage'), scene=new THREE.Scene(), camera=new THREE.PerspectiveCamera(25,1,.1,20);
const renderer=new THREE.WebGLRenderer({antialias:true,alpha:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,2)); stage.prepend(renderer.domElement);
scene.add(new THREE.AmbientLight(0xffffff,1.5), new THREE.DirectionalLight(0xffffff,1.5));
new ResizeObserver(()=>{const w=stage.clientWidth,h=stage.clientHeight;renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix()}).observe(stage);
const look=new THREE.Object3D(); camera.add(look); scene.add(camera);
let vrm=null, sign=1;

async function loadVRM(url){
  status('モデルを読み込み中…');
  const loader=new GLTFLoader(); loader.register(p=>new VRMLoaderPlugin(p));
  const next=(await loader.loadAsync(url)).userData.vrm;
  if(vrm){scene.remove(vrm.scene);VRMUtils.deepDispose(vrm.scene)}
  vrm=next; VRMUtils.rotateVRM0(vrm); scene.add(vrm.scene);
  sign=vrm.meta.metaVersion==='0'?1:-1;
  const bone=n=>vrm.humanoid.getNormalizedBoneNode(n);
  bone('leftUpperArm').rotation.z=sign*1.25; bone('rightUpperArm').rotation.z=-sign*1.25;
  vrm.scene.updateMatrixWorld(true);
  const head=vrm.humanoid.getRawBoneNode('head').getWorldPosition(new THREE.Vector3());
  camera.position.set(0,head.y-.08,1.7); camera.lookAt(0,head.y-.12,0);
  if(vrm.lookAt) vrm.lookAt.target=look;
  status('');
}
$('file').onchange=async e=>{const f=e.target.files[0];if(!f)return;
  try{await loadVRM(URL.createObjectURL(f));await(await caches.open('vrm')).put('saved.vrm',new Response(f))}catch(x){status('VRMを読めませんでした: '+x.message)}};
// 前回のVRM、なければ同じフォルダの model.vrm を自動で読み込む
(async()=>{try{const r=await(await caches.open('vrm')).match('saved.vrm')||await fetch('model.vrm');
  if(r.ok)await loadVRM(URL.createObjectURL(await r.blob()));
  else status('「別のVRMを使う」からVRMファイルを選んでください（会話はこのまま使えます）');
}catch(e){status('VRMを読み込めませんでした。「別のVRMを使う」から選び直してください（'+e.message+'）')}})();

/* ---- 表情 ---- */
const FACES={neutral:'普通',happy:'喜び',relaxed:'楽しい',sad:'悲しい',angry:'怒り',Surprised:'驚き'};
let face='neutral', faceUntil=0;
const setFace=(f,sec=6)=>{face=f;faceUntil=performance.now()+sec*1000};
for(const [k,v] of Object.entries(FACES)){const b=document.createElement('button');b.textContent=v;b.onclick=()=>setFace(k);$('faces').append(b)}
const RULES=[['Surprised',/えっ|ええっ|びっくり|驚|まさか|すごい！/],['angry',/怒|ひどい|許せ|むかつ|ムカつ|ぷんぷん/],['sad',/悲し|寂し|さびし|残念|つらい|辛い|泣|ごめん|大変/],['happy',/嬉し|うれし|ありがと|大好き|おめでと|やった|最高/],['relaxed',/楽し|たのし|面白|おもしろ|ふふ|わくわく|こんにちは|！/]];
const emotion=t=>(RULES.find(r=>r[1].test(t))||['neutral'])[0];

/* ---- 音声合成とリップシンク ---- */
const VOWELS={aa:'あかさたなはまやらわがざだばぱぁゃ',ih:'いきしちにひみりぎじぢびぴぃ',ou:'うくすつぬふむゆるぐずづぶぷぅゅゔ',ee:'えけせてねへめれげぜでべぺぇ',oh:'おこそとのほもよろをごぞどぼぽぉょ'};
const vowelOf=c=>Object.keys(VOWELS).find(k=>VOWELS[k].includes(c));
function morae(text){
  const out=[]; let last=null;
  [...text].forEach((ch,i)=>{
    const c=ch.replace(/[ァ-ヶ]/,m=>String.fromCharCode(m.charCodeAt(0)-96));
    let v=vowelOf(c);
    if('ゃゅょぁぃぅぇぉ'.includes(c)&&out.length){out[out.length-1].v=v;return}
    if(c==='ー')v=last;
    if(v){out.push({v,i});last=v}
    else if(/[んっ、。！？\s,.!?]/.test(c))out.push({v:null,i});
    else if(/[\p{L}\p{N}]/u.test(c)){ // 漢字・英数字は読みが分からないので近似
      const k=Object.keys(VOWELS),n=c.codePointAt(0);out.push({v:k[n%5],i},{v:k[(n>>3)%5],i})}
  });
  return out;
}
let talk=null, voices=[];
function listVoices(){voices=speechSynthesis.getVoices().filter(v=>v.lang.startsWith('ja'));$('voice').replaceChildren(...voices.map((v,i)=>new Option(v.name,i)))}
listVoices(); speechSynthesis.onvoiceschanged=listVoices;
function speak(text){
  speechSynthesis.cancel(); talk=null;
  const u=new SpeechSynthesisUtterance(text); u.lang='ja-JP'; let voice=voices[$('voice').value];
  if(!navigator.onLine&&!voice?.localService)voice=voices.find(v=>v.localService);
  u.voice=voice||null;
  u.rate=+$('rate').value; u.pitch=+$('pitch').value;
  const me={list:morae(text),t0:0,u}; const step=.135/u.rate;
  u.onstart=()=>{me.t0=performance.now();talk=me};
  u.onboundary=e=>{const n=me.list.findIndex(m=>m.i>=e.charIndex);if(n>=0)me.t0=performance.now()-n*step*1000};
  u.onend=u.onerror=()=>{if(talk===me)talk=null;faceUntil=performance.now()+2000};
  setFace(emotion(text),60); speechSynthesis.speak(u);
}
$('test').onclick=()=>speak('こんにちは！あいうえお。今日も会えて嬉しいな。');

/* ---- 描画ループ ---- */
const clock=new THREE.Clock(), w={}; let blinkAt=2;
renderer.setAnimationLoop(()=>{
  const dt=Math.min(clock.getDelta(),.1), t=clock.elapsedTime;
  if(vrm){
    const em=vrm.expressionManager, now=performance.now();
    const ease=(name,target,speed)=>{w[name]=(w[name]||0)+(target-(w[name]||0))*Math.min(1,dt*speed);em.setValue(name,w[name])};
    if(now>faceUntil)face='neutral';
    for(const k in FACES) if(k!=='neutral') ease(k,face===k?+$('power').value:0,6);
    const m=talk&&talk.list[Math.floor((now-talk.t0)/1000/(.135/talk.u.rate))];
    // 表情が口を動かすモデルでは、重なりを抑えるため口を少し小さくする
    for(const k in VOWELS) ease(k,m&&m.v===k?+$('mouth').value*(face==='neutral'?1:.7):0,22);
    if(t>blinkAt+.15)blinkAt=t+2+Math.random()*3;
    em.setValue('blink',(face==='happy'||face==='relaxed')?0:t>blinkAt?1:0);
    const b=n=>vrm.humanoid.getNormalizedBoneNode(n);
    b('spine').rotation.x=Math.sin(t*1.6)*.012;
    b('head').rotation.z=Math.sin(t*.7)*.035;
    b('head').rotation.y=Math.sin(t*.43)*.05;
    vrm.update(dt);
  }
  renderer.render(scene,camera);
});

/* ---- AI: オンラインはWeb、オフラインは端末内 ---- */
const SYSTEM='あなたは「蒼光空音（そら）」という明るく優しい女の子のアシスタントです。必ず自然な日本語で、2文以内で短く答えてください。';
const store={get:k=>{try{return localStorage.getItem(k)}catch{return null}},set:(k,v)=>{try{localStorage.setItem(k,v)}catch{}}};
for(const id of ['engine','key','gmodel','model']){const v=store.get(id);if(v)$(id).value=v}
$('offline').checked=store.get('offline')==='1';
let worker, local=null, sttReady=false, busy=false, bubble, history=[], abort, pending, forceLocal=false;
const clean=s=>s.replace(/<think>[\s\S]*?(<\/think>|$)/g,'').trim();
function add(text,cls=''){const p=document.createElement('p');p.textContent=text;p.className=cls;$('log').append(p);$('log').scrollTop=1e9;return p}
const engine=()=>navigator.onLine?$('engine').value:'local';
const NAMES={web:'無料のWeb AI',gemini:'Gemini',local:'端末内AI'};
function showNet(){$('net').textContent=(navigator.onLine?'オンライン':'オフライン')+'／'+NAMES[engine()]+(sttReady?'／オフライン音声入力OK':'')}

function loadLocal(){
  if(local)return local;
  const model=$('model').value;
  worker=new Worker('ai-worker.js',{type:'module'});
  local=new Promise((ok,ng)=>{
    const fail=m=>{const e=new Error(m);ng(e);pending?.ng(e);pending=null;local=null;sttReady=false;worker.terminate();if(busy&&!abort){busy=false}status('端末内AIのエラー: '+m)};
    worker.onerror=()=>fail('開始できませんでした');
    worker.onmessage=({data:d})=>{
      if(d.type==='progress')status('ダウンロード中 '+d.text);
      if(d.type==='ready'){status('');ok();worker.postMessage({type:'load-stt'})}
      if(d.type==='stt-ready'){sttReady=true;status('');showNet()}
      if(d.type==='heard'){busy=false;status('');$('text').value=d.text;send()}
      if(d.type==='token'){bubble.textContent=clean(d.text)||'…';$('log').scrollTop=1e9}
      if(d.type==='done'){pending?.ok(d.text);pending=null}
      if(d.type==='error')fail(navigator.onLine?d.text:'オフライン用のデータがありません。オンラインで「オフラインに備えてダウンロード」をオンにしてください');
    };
  });
  worker.postMessage({type:'load',model});
  return local;
}
async function ask(messages){
  const mode=engine();
  if(mode==='local'){
    await loadLocal();
    return new Promise((ok,ng)=>{pending={ok,ng};worker.postMessage({type:'chat',messages})});
  }
  abort=new AbortController();
  const signal=AbortSignal.any([abort.signal,AbortSignal.timeout(45000)]);
  const post=async(url,body,headers={})=>{
    const r=await fetch(url,{method:'POST',signal,headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)});
    if(!r.ok)throw new Error(r.status===429?'利用回数の上限です。少し待ってください':'サーバーの応答 '+r.status);
    return r.json();
  };
  if(mode==='gemini'){
    if(!$('key').value)throw new Error('設定でGemini APIキーを入れてください');
    const d=await post(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent($('gmodel').value)}:generateContent`,
      {systemInstruction:{parts:[{text:SYSTEM}]},contents:messages.slice(1).map(m=>({role:m.role==='user'?'user':'model',parts:[{text:m.content}]}))},
      {'x-goog-api-key':$('key').value});
    return d.candidates?.[0]?.content?.parts?.map(p=>p.text||'').join('')||'';
  }
  const d=await post('https://text.pollinations.ai/openai',{model:'openai-fast',messages,private:true});
  return d.choices?.[0]?.message?.content||'';
}
async function send(){
  const q=$('text').value.trim(); if(!q||busy)return;
  $('text').value=''; busy=true; speechSynthesis.cancel(); talk=null;
  add(q,'me'); bubble=add('…'); setFace(emotion(q),30);
  history.push({role:'user',content:q}); history=history.slice(-7);
  try{
    const a=clean(await ask([{role:'system',content:SYSTEM},...history]))||'ごめんね、もう一度言ってくれる？';
    bubble.textContent=a; history.push({role:'assistant',content:a}); speak(a);
  }catch(e){
    history.pop(); setFace('sad',3);
    bubble.textContent=e.name==='AbortError'?'停止しました':'返事を作れませんでした（'+e.message+'）。「AIの設定」で別のAIも選べます';
  }
  busy=false; abort=null;
}
$('send').onclick=send;
$('text').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)send()};
$('stop').onclick=()=>{abort?.abort();speechSynthesis.cancel();talk=null;faceUntil=0};

function apply(){
  for(const id of ['engine','key','gmodel','model'])store.set(id,$(id).value);
  store.set('offline',$('offline').checked?'1':'0'); showNet();
  if($('offline').checked||$('engine').value==='local'){if(navigator.onLine){navigator.storage?.persist?.();loadLocal().catch(()=>{})}}
}
for(const id of ['engine','key','gmodel','offline'])$(id).onchange=apply;
$('model').onchange=()=>{worker?.terminate();pending?.ng(new Error('モデルを変更しました'));pending=local=null;sttReady=false;apply()};
addEventListener('online',()=>{forceLocal=false;apply()});
addEventListener('offline',()=>{showNet();loadLocal().catch(()=>{})});

/* ---- 音声認識: オンラインは Web Speech API、オフラインは Whisper ---- */
const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
let rec, recorder;
if(SR){
  rec=new SR(); rec.lang='ja-JP'; rec.interimResults=true;
  rec.onstart=()=>$('mic').textContent='聞いてます';
  rec.onend=()=>$('mic').textContent='マイク';
  rec.onerror=e=>{if(e.error==='network'){forceLocal=true;status('端末内の認識に切り替えました。もう一度マイクを押してください')}else status('音声認識エラー: '+e.error)};
  rec.onresult=e=>{$('text').value=[...e.results].map(r=>r[0].transcript).join('');if(e.results[e.results.length-1].isFinal)send()};
}
async function localMic(){
  if(recorder?.state==='recording'){recorder.stop();return}
  if(!sttReady||busy){status('端末内の音声認識はまだ使えません');return}
  try{
    const stream=await navigator.mediaDevices.getUserMedia({audio:true}), chunks=[];
    recorder=new MediaRecorder(stream);
    recorder.ondataavailable=e=>chunks.push(e.data);
    recorder.onstop=async()=>{
      stream.getTracks().forEach(t=>t.stop()); $('mic').textContent='マイク';
      const ctx=new AudioContext({sampleRate:16000});
      const audio=(await ctx.decodeAudioData(await new Blob(chunks).arrayBuffer())).getChannelData(0).slice(); ctx.close();
      busy=true; status('聞き取り中…'); worker.postMessage({type:'stt',audio},[audio.buffer]);
    };
    recorder.start(); $('mic').textContent='話し終えた';
  }catch(e){status('マイクを使えません: '+e.message)}
}
$('mic').onclick=()=>{speechSynthesis.cancel();talk=null;
  if(rec&&navigator.onLine&&!forceLocal){try{rec.start()}catch{rec.stop()}}else localMic()};

/* ---- 起動 ---- */
(async()=>{
  showNet();
  if('serviceWorker' in navigator){
    try{await navigator.serviceWorker.register('sw.js')
      if(!navigator.serviceWorker.controller){navigator.serviceWorker.addEventListener('controllerchange',()=>location.reload());setTimeout(start,5000);return}
    }catch{}
  }
  start();
})();
function start(){apply();if(!navigator.onLine)loadLocal().catch(()=>{})}
