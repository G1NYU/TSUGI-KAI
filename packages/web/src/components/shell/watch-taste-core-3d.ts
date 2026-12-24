import {
  BufferGeometry, Color, Float32BufferAttribute, MathUtils, PerspectiveCamera, Points,
  Scene, ShaderMaterial, Vector2, WebGLRenderer,
} from 'three';
import portrait from './watch-taste-portrait.json';
import { tasteSignalColor, type TasteSignal } from './watch-taste-signal';

const poses = {
  standby: { yaw: -.27, pitch: .045, spread: .075, intensity: .72 },
  ready: { yaw: -.17, pitch: .015, spread: .0, intensity: .94 },
  asking: { yaw: .22, pitch: -.045, spread: .16, intensity: 1.19 },
  answer: { yaw: -.04, pitch: -.035, spread: .015, intensity: 1.06 },
} satisfies Record<TasteSignal, { yaw: number; pitch: number; spread: number; intensity: number }>;

// eslint-disable-next-line lingui/no-unlocalized-strings -- GLSL source, not user-facing text.
const vertexShader = `
  attribute float grain;
  uniform float spread;
  uniform float time;
  uniform float pixelRatio;
  uniform vec2 cursor;
  uniform float pull;
  uniform vec2 pulseOrigin;
  uniform float pulse;
  varying float ink;
  varying float front;
  void main() {
    float seed = dot(position, vec3(13.71, 29.43, 73.11));
    vec3 scatter = vec3(sin(seed), cos(seed*1.63), sin(seed*.71));
    vec3 p = position + spread * scatter * (.55 + .45 * sin(time*2.7 + seed));
    vec4 view = modelViewMatrix * vec4(p,1.);
    vec2 toward = cursor - view.xy;
    float near = 1. - smoothstep(.08, .9, length(toward));
    view.xy += toward * near * pull * .30;
    vec2 away = view.xy - pulseOrigin;
    float distance = length(away);
    float ring = 1. - smoothstep(.02, .38, abs(distance - pulse * 2.45));
    view.xy += away / max(distance, .08) * ring * (1. - pulse) * .32;
    gl_Position = projectionMatrix * view;
    gl_PointSize = pixelRatio * mix(.94,1.95,grain) * clamp(7.5/-view.z,.76,1.22);
    ink = grain;
    front = smoothstep(-.49,.52,view.z + 7.7);
  }
`;
// eslint-disable-next-line lingui/no-unlocalized-strings -- GLSL source, not user-facing text.
const fragmentShader = `
  uniform vec3 tone;
  uniform vec3 silver;
  uniform float intensity;
  varying float ink;
  varying float front;
  void main() {
    float speck = 1. - smoothstep(.20,.49,length(gl_PointCoord-.5));
    float glow = clamp((.29 + .83*ink) * (.18 + .82*front) * intensity,0.,.94);
    gl_FragColor = vec4(mix(tone,silver, smoothstep(.32,.83,ink)),speck*glow);
    #include <colorspace_fragment>
  }
`;

function portraitGeometry() {
  const packed=Uint8Array.from(atob(portrait.points),ch=>ch.charCodeAt(0));
  const view=new DataView(packed.buffer);
  const position=new Float32Array(packed.length/7*3);
  const grain=new Float32Array(packed.length/7);
  for(let i=0;i<grain.length;i++) {
    for(let axis=0;axis<3;axis++) position[i*3+axis]=view.getInt16(i*7+axis*2,true)/10000;
    grain[i]=packed[i*7+6]/255;
  }
  return new BufferGeometry()
    .setAttribute('position',new Float32BufferAttribute(position,3))
    .setAttribute('grain',new Float32BufferAttribute(grain,1));
}

/** The caller owns visibility. State changes settle to one still frame. */
export function createTasteCore(canvas: HTMLCanvasElement, onLost: () => void, phosphor=false) {
  const renderer=new WebGLRenderer({canvas,alpha:true,antialias:false,powerPreference:'low-power'});
  const pixelRatio=Math.min(window.devicePixelRatio || 1,1.5);
  renderer.setPixelRatio(pixelRatio);
  const scene=new Scene();
  const camera=new PerspectiveCamera(phosphor?24:31,1,.1,30);
  camera.position.set(0,0,7.7);
  const geometry=portraitGeometry();
  const uniforms={
    tone:{value:new Color()},silver:{value:new Color()},spread:{value:0},time:{value:0},
    intensity:{value:1},pixelRatio:{value:pixelRatio},
    cursor:{value:new Vector2()},pull:{value:0},pulseOrigin:{value:new Vector2()},pulse:{value:1},
  };
  const material=new ShaderMaterial({uniforms,vertexShader,fragmentShader,transparent:true,depthWrite:false});
  const figure=new Points(geometry,material);
  scene.add(figure);

  let visible=false,live=true,frame=0,started=-Infinity,tick=0;
  let hover=0,pulseStarted=-Infinity;
  const pointer=new Vector2();
  const gaze=new Vector2();
  const nudge=()=>uniforms.pull.value;
  const duration=()=>state==='asking'?1800:750;
  let state:TasteSignal='standby',previous=poses.standby,target=previous;
  function color(){
    const light=document.documentElement.dataset.tsugiTone==='light';
    uniforms.tone.value.set(phosphor ? tasteSignalColor(state,true) : light ? '#325175' : tasteSignalColor(state));
    uniforms.silver.value.set(phosphor ? '#d9ffdb' : light ? '#162634' : '#f2f6ff');
  }
  function paint(now:number,mix:number,settled=false) {
    const t=settled ? 1 : Math.min(Math.max(0,now-started)/duration(),1);
    uniforms.time.value=t*2.7;
    uniforms.spread.value=MathUtils.lerp(previous.spread,target.spread,mix)+(state==='asking'?.14*Math.sin(Math.PI*t):0);
    uniforms.intensity.value=MathUtils.lerp(previous.intensity,target.intensity,mix);
    figure.rotation.set(MathUtils.lerp(previous.pitch,target.pitch,mix)-gaze.y*.065,
      MathUtils.lerp(previous.yaw,target.yaw,mix)+gaze.x*.16,0);
    uniforms.pulse.value=Math.min((now-pulseStarted)/580,1);
    renderer.render(scene,camera);
  }
  function stop(){if(frame) cancelAnimationFrame(frame);frame=0;}
  function schedule(){
    if(!frame&&live&&visible&&!document.hidden)frame=requestAnimationFrame(animate);
  }
  function animate(now:number){
    frame=0;
    if(!live||!visible||document.hidden)return;
    if(now-tick<28){schedule();return;}
    tick=now;
    gaze.lerp(pointer,.39);
    uniforms.pull.value=MathUtils.lerp(nudge(),hover,.39);
    if(gaze.distanceToSquared(pointer)<.00004)gaze.copy(pointer);
    if(Math.abs(nudge()-hover)<.008)uniforms.pull.value=hover;
    uniforms.cursor.value.copy(gaze);
    paint(now,1-(1-Math.min(Math.max(0,now-started)/600,1))**3,now-started>=duration());
    if(now-started<duration()||uniforms.pulse.value<1||!gaze.equals(pointer)||nudge()!==hover) schedule();
  }
  function locate(clientX:number,clientY:number){
    const bounds=canvas.getBoundingClientRect();
    const scale=(phosphor?3.27:4.2)/Math.max(1,bounds.height);
    return new Vector2((clientX-bounds.left-bounds.width/2)*scale,
      (bounds.top+bounds.height/2-clientY)*scale);
  }
  function measure(){
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!live||!visible||document.hidden||!w||!h)return;
    renderer.setSize(w,h,false);
    camera.aspect=w/h;
    camera.updateProjectionMatrix();
    color();
    if(!frame)paint(performance.now(),1,true);
  }
  const resize=new ResizeObserver(measure);
  resize.observe(canvas);
  const theme=new MutationObserver(measure);
  theme.observe(document.documentElement,{attributes:true,attributeFilter:['data-tsugi-tone']});
  const lose=(event:Event)=>{event.preventDefault();stop();onLost();};
  canvas.addEventListener('webglcontextlost',lose);
  return {
    setVisible(value:boolean){
      visible=value;
      if(!visible){
        stop();
        hover=0;
        pointer.set(0,0);
        gaze.set(0,0);
        uniforms.cursor.value.set(0,0);
        uniforms.pull.value=0;
        pulseStarted=-Infinity;
      }else measure();
    },
    trackPointer(clientX?:number,clientY?:number){
      if(!visible)return;
      if(clientX!==undefined&&clientY!==undefined){
        pointer.copy(locate(clientX,clientY));
        if(pointer.length()<1.95){
          hover=1;
          schedule();
          return;
        }
      }
      hover=0;
      pointer.set(0,0);
      if(nudge()!==0||gaze.lengthSq())schedule();
    },
    ripple(clientX:number,clientY:number){
      if(!visible)return;
      const origin=locate(clientX,clientY);
      if(origin.length()>=1.95)return;
      uniforms.pulseOrigin.value.copy(origin);
      pulseStarted=performance.now();
      schedule();
    },
    setState(next:TasteSignal){
      if(next===state)return;
      previous={yaw:figure.rotation.y-gaze.x*.16,pitch:figure.rotation.x+gaze.y*.065,spread:uniforms.spread.value,intensity:uniforms.intensity.value};
      state=next;
      target=poses[next];
      color();
      started=performance.now();tick=0;
      schedule();
    },
    dispose(){
      if(!live)return;
      live=false;
      stop();
      resize.disconnect();
      theme.disconnect();
      canvas.removeEventListener('webglcontextlost',lose);
      geometry.dispose();
      material.dispose();
      renderer.dispose();
    },
  };
}
