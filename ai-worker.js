import {pipeline,TextStreamer} from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.5';
let gen, stt;
const progress_callback=p=>p.status==='progress'&&postMessage({type:'progress',text:p.file+' '+Math.round(p.progress)+'%'});
onmessage=async({data})=>{try{
  if(data.type==='load'){
    const a=navigator.gpu&&await navigator.gpu.requestAdapter();
    gen=await pipeline('text-generation',data.model,{device:a?'webgpu':'wasm',dtype:a?.features.has('shader-f16')?'q4f16':'q4',progress_callback});
    postMessage({type:'ready',gpu:!!a});
  }else if(data.type==='load-stt'){
    stt=await pipeline('automatic-speech-recognition','onnx-community/whisper-base',{device:'wasm',dtype:'q8',progress_callback});
    postMessage({type:'stt-ready'});
  }else if(data.type==='stt'){
    const r=await stt(data.audio,{language:'japanese',task:'transcribe'});
    postMessage({type:'heard',text:r.text.trim()});
  }else{
    let text='';
    const streamer=new TextStreamer(gen.tokenizer,{skip_prompt:true,skip_special_tokens:true,callback_function:s=>{text+=s;postMessage({type:'token',text})}});
    await gen(data.messages,{max_new_tokens:140,do_sample:true,temperature:.7,top_p:.9,repetition_penalty:1.15,streamer,tokenizer_encode_kwargs:{enable_thinking:false}});
    postMessage({type:'done',text});
  }
}catch(e){postMessage({type:'error',text:e.message||String(e)})}};
