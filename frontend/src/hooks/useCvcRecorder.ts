import { useEffect, useRef } from "react";
import { CVC_MIN_VOICED_FRAMES, cvcHasVoice } from "../app/components/cvcContent";

export function useCvcRecorder(telemetry?: { begin: () => void; finish: (outcome: "voice_detected" | "silence" | "error" | "interrupted") => void }) {
  const cancel = useRef<(() => void) | null>(null);
  const finishCapture = useRef<(() => void) | null>(null);
  const generation = useRef(0);
  function stop() { generation.current++; cancel.current?.(); cancel.current = null; }
  useEffect(() => stop, []);
  /** `short-word` uses the same minimum voiced frames for early stop and clip validation. */
  async function capture(onTick:(remaining:number)=>void, beforeStart:()=>Promise<void>, options:{endOnSilence?:boolean|'short-word'; maxMs?:number; acceptQuiet?:boolean; onLevel?:(volume:number)=>void}={}):Promise<Blob> {
    stop();
    const run = generation.current;
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw new Error("This browser cannot record. You can practice without the microphone.");
    const stream = await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true, noiseSuppression:true}});
    if (generation.current !== run || document.hidden) { stream.getTracks().forEach(track=>track.stop()); throw new DOMException("Stopped", "AbortError"); }
    return new Promise((resolve,reject)=> {
      let context:AudioContext | undefined;
      let recorder:MediaRecorder | undefined;
      let sampling:ReturnType<typeof setInterval> | undefined;
      let ending:ReturnType<typeof setTimeout> | undefined;
      let flushing:ReturnType<typeof setTimeout> | undefined;
      let settled = false;
      const chunks:BlobPart[] = [];
      const finish = (error?:Error, blob?:Blob, quiet = false) => {
        if (settled) return;
        settled = true;
        telemetry?.finish(quiet ? "silence" : error ? error.name === "AbortError" ? "interrupted" : "error" : "voice_detected");
        clearInterval(sampling); clearTimeout(ending); clearTimeout(flushing);
        if (recorder) { recorder.onstop=null; recorder.ondataavailable=null; recorder.onerror=null; if(recorder.state!=="inactive") recorder.stop(); }
        stream.getTracks().forEach(track=>track.stop());
        void context?.close().catch(()=>{});
        finishCapture.current=null; cancel.current=null;
        error ? reject(error) : resolve(blob!);
      };
      cancel.current = ()=>finish(new DOMException("Stopped", "AbortError"));
      try {
        context = new AudioContext();
        const analyser = context.createAnalyser(); analyser.fftSize=1024;
        context.createMediaStreamSource(stream).connect(analyser);
        const data = new Float32Array(analyser.fftSize);
        recorder = new MediaRecorder(stream);
        let peak=0, frames=0;
        recorder.ondataavailable=event=>{ if(event.data.size) chunks.push(event.data); };
        recorder.onerror=()=>finish(new Error("The microphone stopped. Let's try again."));
        recorder.onstop=()=> {
          const blob = new Blob(chunks,{type:recorder!.mimeType});
          if (!blob.size || !options.acceptQuiet && !cvcHasVoice(peak,frames,blob.size)) { finish(Object.assign(new Error("I could not hear your voice. Let's try again!"),{name:"NoVoiceError"}), undefined, true); }
          else finish(undefined,blob);
        };
        void context.resume().then(async()=> {
          if(settled) return;
          // Permission and audio setup finish before the child's ready cue.
          await beforeStart();
          if(settled) return;
          recorder!.start();
          telemetry?.begin();
          const maxMs=options.maxMs??4000;
          const earlyStopFrames=options.endOnSilence==='short-word'?CVC_MIN_VOICED_FRAMES:6;
          const start = Date.now(); onTick(Math.ceil(maxMs/1000));
          let lastVoice = 0;
          const end = () => {
            clearTimeout(ending);
            flushing=setTimeout(()=>finish(new Error("The recording did not finish. Tap to try again.")),5000);
            if(recorder?.state==="recording") recorder.stop();
          };
          finishCapture.current=end;
          sampling=setInterval(()=> {
            analyser.getFloatTimeDomainData(data);
            const rms=Math.sqrt(data.reduce((sum,sample)=>sum+sample*sample,0)/data.length);
            options.onLevel?.(Math.min(1,rms*8));
            peak=Math.max(peak,rms); if(rms>=.018) { frames++; lastVoice=Date.now(); }
            onTick(Math.max(1,Math.ceil((maxMs-Date.now()+start)/1000)));
            // Enough voiced frames to pass the voice check, followed by 700 ms of quiet.
            if(options.endOnSilence && frames>=earlyStopFrames && lastVoice && Date.now()-lastVoice>700 && recorder?.state==="recording") { clearInterval(sampling); end(); }
          },50);
          ending=setTimeout(end,maxMs);
        }).catch(error=>finish(error instanceof Error ? error : new Error("Please allow the microphone and try again.")));
      } catch { finish(new Error("Please allow the microphone and try again.")); }
    });
  }
  return {capture,stop,finish:()=>finishCapture.current?.()};
}
