import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { Factory, Zap, Waves, Flame, Gauge, RotateCcw, Maximize2 } from "lucide-react";

type Machine = { machine: string; department: string; electricity_kwh: number; water_liters: number; fuel_kg: number; production_output: number; sec_kwh_per_unit?: number | null };
type Alert = { machine: string; severity: string; category: string };
const fmt = (n: number, unit: string) => (Number(n) || 0).toLocaleString("en-IN", { maximumFractionDigits: 1 }) + " " + unit;

function TwinScene({ machines, alerts, selected, onSelect, reset }: { machines: Machine[]; alerts: Alert[]; selected: number; onSelect: (n: number) => void; reset: number }) {
  const host = useRef<HTMLDivElement>(null);
  const selectedRef = useRef(selected);
  const selectRef = useRef(onSelect);
  useEffect(() => { selectedRef.current = selected; selectRef.current = onSelect; }, [selected, onSelect]);
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); }
    catch { el.textContent = "3D graphics unavailable. Select an asset using the list below."; return; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-10, 10, 7, -7, 0.1, 200);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.075;
    controls.rotateSpeed = 0.55;
    controls.zoomSpeed = 0.65;
    controls.panSpeed = 0.65;
    controls.enablePan = true;
    controls.minZoom = 0.65; controls.maxZoom = 2.8;
    controls.maxPolarAngle = Math.PI / 2.25;
    const cols = Math.min(3, Math.max(1, machines.length));
    const rows = Math.max(1, Math.ceil(machines.length / cols));
    const width = cols * 3.5 + 1.5, depth = rows * 3.2 + 1.5;
    const span = Math.max(width, depth, 9);
    camera.position.set(span * 0.95, span * 0.95, span * 1.15);
    controls.target.set(0, 0, 0); controls.update(); controls.saveState();
    scene.add(new THREE.HemisphereLight(0xe1fff2, 0x263b35, 2.1));
    const sun = new THREE.DirectionalLight(0xfff2d6, 3);
    sun.position.set(5, 12, 8); sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -span; sun.shadow.camera.right = span;
    sun.shadow.camera.top = span; sun.shadow.camera.bottom = -span;
    sun.shadow.camera.far = 80; sun.shadow.bias = -0.0004;
    scene.add(sun);
    const materials: THREE.Material[] = [], geometries: THREE.BufferGeometry[] = [];
    const mat = (color: number, metalness = 0.15, roughness = 0.65) => {
      const m = new THREE.MeshStandardMaterial({ color, metalness, roughness }); materials.push(m); return m;
    };
    const floor = mat(0x263b34), edge = mat(0x15241f), body = mat(0x52776b, .45), metal = mat(0xa0b5ab, .65), dark = mat(0x172d28), gold = mat(0xc5ab72), green = mat(0x39d5a0), amber = mat(0xe9a347);
    const box = (parent: THREE.Object3D, w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => {
      const g = new THREE.BoxGeometry(w,h,d); geometries.push(g);
      const o = new THREE.Mesh(g,m); o.position.set(x,y,z); o.castShadow = true; o.receiveShadow = true; parent.add(o); return o;
    };
    const cylinder = (parent: THREE.Object3D, radius: number, h: number, x: number, y: number, z: number, m: THREE.Material) => {
      const g = new THREE.CylinderGeometry(radius,radius,h,24); geometries.push(g);
      const o = new THREE.Mesh(g,m); o.position.set(x,y,z); o.castShadow = true; o.receiveShadow = true; parent.add(o); return o;
    };
    box(scene,width,.35,depth,0,-.23,0,edge);
    box(scene,width-.12,.12,depth-.12,0,0,0,floor);
    // Floor markings and perimeter rails.
    for (let i=0;i<=cols;i++) {
      const x=(i-cols/2)*3.5;
      box(scene,.035,.012,depth-.45,x,.07,0,gold);
    }
    for (let i=0;i<=rows;i++) {
      const z=(i-rows/2)*3.2;
      box(scene,width-.45,.012,.035,0,.07,z,gold);
    }
    box(scene,width,.16,.12,0,.12,-depth/2,metal);
    box(scene,.12,.16,depth,-width/2,.12,0,metal);
    // Camera-facing equipment labels remain readable while orbiting.
    const labelTextures: THREE.Texture[] = [];
    const labelMaterials: THREE.SpriteMaterial[] = [];
    const makeLabel = (name: string, signal: boolean) => {
      const canvas = document.createElement("canvas");
      canvas.width = 512; canvas.height = 112;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#10251f";
      ctx.beginPath(); ctx.roundRect(4, 4, 504, 104, 22); ctx.fill();
      ctx.strokeStyle = signal ? "#e9a347" : "#52d9aa"; ctx.lineWidth = 5; ctx.stroke();
      ctx.fillStyle = signal ? "#e9a347" : "#52d9aa";
      ctx.beginPath(); ctx.arc(36, 56, 10, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#f1fff7"; ctx.font = "bold 32px Arial";
      ctx.textBaseline = "middle"; ctx.fillText(name, 62, 56, 425);
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace; labelTextures.push(texture);
      const material = new THREE.SpriteMaterial({ map: texture, depthTest: false, transparent: true });
      labelMaterials.push(material);
      const label = new THREE.Sprite(material); label.scale.set(2.65, .58, 1);
      label.renderOrder = 10; return label;
    };
    // Utility pipes follow the rear edge of the plant, with visible joints.
    const pipe = (a: THREE.Vector3, b: THREE.Vector3, radius: number, material: THREE.Material) => {
      const delta = b.clone().sub(a);
      const g = new THREE.CylinderGeometry(radius, radius, delta.length(), 16);
      geometries.push(g);
      const mesh = new THREE.Mesh(g, material);
      mesh.position.copy(a).add(b).multiplyScalar(.5);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0), delta.normalize());
      mesh.castShadow = true; scene.add(mesh);
    };
    const rearZ = -depth/2 + .32;
    pipe(new THREE.Vector3(-width/2+.3,.38,rearZ),new THREE.Vector3(width/2-.3,.38,rearZ),.11,metal);
    pipe(new THREE.Vector3(-width/2+.3,.38,rearZ+.3),new THREE.Vector3(width/2-.3,.38,rearZ+.3),.075,gold);
    for(let i=0;i<cols;i++){
      const x=(i-(cols-1)/2)*3.5;
      pipe(new THREE.Vector3(x,.38,rearZ),new THREE.Vector3(x,.38,rearZ+.48),.085,metal);
    }
    const pipeLabel = makeLabel("Utility pipe network", false);
    pipeLabel.position.set(0, 1.15, rearZ);
    pipeLabel.scale.set(2.1, .46, 1); scene.add(pipeLabel);
    const pickables: THREE.Object3D[] = [];
    const bases: THREE.Mesh[] = [];
    machines.forEach((machine,i) => {
      const group = new THREE.Group();
      group.position.set((i%cols-(cols-1)/2)*3.5,0,(Math.floor(i/cols)-(rows-1)/2)*3.2);
      scene.add(group);
      const signal = alerts.some(a => a.machine === machine.machine);
      const baseMat = mat(signal ? 0x82602f : 0x35594c);
      const base = box(group,2.8,.14,2.45,0,.13,0,baseMat); bases.push(base);
      box(group,2.25,.22,1.65,0,.3,0,dark);
      // Industrial equipment: alternating enclosed machines, tanks and conveyor units.
      if (i%3===0) {
        box(group,1.7,1.05,1.15,0,.91,0,body);
        box(group,1.8,.12,1.25,0,1.48,0,metal);
        box(group,.85,.55,.04,0,.95,.59,dark);
        for(let k=0;k<4;k++) box(group,.12,.38,.045,-.57+k*.38,.93,.62,metal);
      } else if(i%3===1) {
        cylinder(group,.67,1.25,0,.99,0,body);
        cylinder(group,.7,.12,0,1.65,0,metal);
        cylinder(group,.16,.28,0,1.83,0,gold);
        box(group,.38,.65,.45,.85,.65,0,dark);
      } else {
        box(group,2,.3,1.1,0,.65,0,body);
        for(let k=0;k<8;k++) box(group,.12,.07,1.02,-.84+k*.24,.84,0,metal);
        box(group,.55,.8,.65,-.55,1.1,0,body);
      }
      cylinder(group,.09,.35,.9,.58,.65,metal);
      cylinder(group,.13,.12,.9,.81,.65,signal?amber:green);
      // Add service connections, feet and a raised indicator to each asset.
      for (const x of [-.88,.88]) for (const z of [-.6,.6]) {
        box(group,.2,.18,.2,x,.32,z,metal);
      }
      cylinder(group,.1,.35,-.85,1.65,-.35,metal);
      cylinder(group,.16,.12,-.85,1.86,-.35,signal?amber:green);
      const label = makeLabel(machine.machine, signal);
      label.position.set(0, 2.35, 0); group.add(label);
      group.traverse(o=>{ if(o instanceof THREE.Mesh){o.userData.asset=i;pickables.push(o);} });
    });
    const ray = new THREE.Raycaster(), pointer = new THREE.Vector2();
    let downX=0, downY=0;
    const down=(e:PointerEvent)=>{downX=e.clientX;downY=e.clientY;};
    const up=(e:PointerEvent)=>{
      if(Math.hypot(e.clientX-downX,e.clientY-downY)>5) return;
      const r=renderer.domElement.getBoundingClientRect();
      pointer.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);
      ray.setFromCamera(pointer,camera);
      const hit=ray.intersectObjects(pickables,false)[0];
      if(hit) selectRef.current(hit.object.userData.asset);
    };
    renderer.domElement.addEventListener("pointerdown",down);
    renderer.domElement.addEventListener("pointerup",up);
    const resize=()=>{
      const w=el.clientWidth,h=el.clientHeight; if(!w||!h)return;
      const aspect=w/h, size=span*.82;
      camera.left=-size*aspect/2;camera.right=size*aspect/2;camera.top=size/2;camera.bottom=-size/2;
      camera.updateProjectionMatrix();renderer.setSize(w,h);
    };
    const observer=new ResizeObserver(resize);observer.observe(el);resize();
    let frame=0, previous=-1;
    const animate=()=>{
      frame=requestAnimationFrame(animate);
      const current=selectedRef.current;
      if(current!==previous){bases.forEach((b,i)=>{const m=b.material as THREE.MeshStandardMaterial; m.emissive.setHex(i===current?0x0b4935:0x000000);});previous=current;}
      controls.update();renderer.render(scene,camera);
    };animate();
    return ()=>{cancelAnimationFrame(frame);observer.disconnect();controls.dispose();renderer.domElement.removeEventListener("pointerdown",down);renderer.domElement.removeEventListener("pointerup",up);geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());labelTextures.forEach(t=>t.dispose());labelMaterials.forEach(m=>m.dispose());renderer.dispose();renderer.domElement.remove();el.textContent="";};
  },[machines,alerts,reset]);
  return <div ref={host} className="nt-scene" aria-label="Interactive 3D factory model. Drag to orbit, scroll to zoom, select equipment to inspect." />;
}

export default function FactoryDigitalTwin({ machines, alerts }: { machines: Machine[]; alerts: Alert[] }) {
  const [selected,setSelected]=useState(0);
  const [reset,setReset]=useState(0);
  const active=machines[Math.min(selected,Math.max(0,machines.length-1))];
  const hasSignal=(m:Machine)=>alerts.some(a=>a.machine===m.machine);
  return <section className="nx-twin-panel nt-twin">
    <style>{`
      .nt-twin{--nt-line:#355346;--nt-text:#e9f5ed;--nt-muted:#a7beb0;--nt-bg:#101e18;--nt-accent:#49d6a4;color:var(--nt-text)}
      .nt-twin:where(html[data-pravaha-theme="light"] *){--nt-line:#d0ded3;--nt-text:#20382b;--nt-muted:#536b5d;--nt-bg:#f1f6f0;--nt-accent:#087f5b}
      .nt-head{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}
      .nt-head h2{margin:5px 0;color:var(--nt-text)} .nt-head p,.nt-note{color:var(--nt-muted);font-size:12px}
      .nt-kicker{font-size:10px;letter-spacing:2px;font-weight:800;color:var(--nt-accent)}
      .nt-layout{display:grid;grid-template-columns:minmax(0,1fr) 250px;gap:14px;margin-top:18px}
      .nt-stage,.nt-info{border:1px solid var(--nt-line);border-radius:16px;overflow:hidden;background:var(--nt-bg)}
      .nt-stage{background:radial-gradient(ellipse at 50% 40%,#365347,#101c17 75%);position:relative}
      .nt-scene{height:clamp(420px,48vw,620px);width:100%;touch-action:none;display:block}
      .nt-scene canvas{display:block;width:100%;height:100%;cursor:grab}
      .nt-tools{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:12px;color:#d3e8d9;font-size:10px;letter-spacing:.5px}
      .nt-tools button,.nt-assets button{border:1px solid var(--nt-line);border-radius:8px;background:var(--nt-bg);color:var(--nt-text);padding:8px 12px;cursor:pointer}
      .nt-tools button{background:#20382d;color:#e5f4e9;display:flex;gap:6px;align-items:center}
      .nt-info{padding:16px}.nt-info h3{color:var(--nt-text);overflow-wrap:anywhere}.nt-info p{color:var(--nt-muted);font-size:12px}
      .nt-stat{display:flex;justify-content:space-between;gap:6px;padding:12px 0;border-bottom:1px solid var(--nt-line);font-size:12px;color:var(--nt-text)}
      .nt-stat span{display:flex;align-items:center;gap:6px;color:var(--nt-muted)}
      .nt-assets{display:flex;flex-wrap:wrap;gap:7px;margin-top:14px}
      .nt-assets button[aria-pressed="true"]{border-color:var(--nt-accent);color:var(--nt-accent)}
      .nt-badge{display:inline-block;border:1px solid var(--nt-line);border-radius:20px;padding:5px 10px;font-size:10px;color:var(--nt-accent)}
      @media(max-width:900px){.nt-layout{grid-template-columns:1fr}.nt-scene{height:360px}}
      @media(max-width:520px){.nt-scene{height:300px}}
    `}</style>
    <div className="nt-head"><div><span className="nt-kicker">INDUSTRIAL DIGITAL TWIN</span><h2>Factory 3D model</h2><p>Explore the production hall and inspect equipment resource usage.</p></div><span className="nt-badge">3D · Interactive</span></div>
    <div className="nt-layout">
      <div className="nt-stage">
        <div className="nt-tools"><span><Maximize2 size={12}/> FACILITY VIEW</span><button onClick={()=>setReset(v=>v+1)}><RotateCcw size={13}/> Reset view</button></div>
        {machines.length ? <TwinScene machines={machines} alerts={alerts} selected={selected} onSelect={setSelected} reset={reset}/> : <p style={{padding:24,color:"#d3e8d9"}}>Load factory data to populate the model.</p>}
        <div className="nt-tools">Drag to rotate · Scroll to zoom · Select equipment by name</div>
      </div>
      <aside className="nt-info">{active ? <>
        <span className="nt-badge">{hasSignal(active)?"Active signal":"Normal"}</span>
        <h3>{active.machine}</h3><p>{active.department}</p>
        <div className="nt-stat"><span><Zap size={14}/> Electricity</span><b>{fmt(active.electricity_kwh,"kWh")}</b></div>
        <div className="nt-stat"><span><Waves size={14}/> Water</span><b>{fmt(active.water_liters,"L")}</b></div>
        <div className="nt-stat"><span><Flame size={14}/> Fuel</span><b>{fmt(active.fuel_kg,"kg")}</b></div>
        <div className="nt-stat"><span><Gauge size={14}/> Output</span><b>{fmt(active.production_output,"units")}</b></div>
        <p>Equipment placement and shapes are illustrative; resource values come from the active dataset.</p>
      </>:<p>No assets loaded.</p>}</aside>
    </div>
    <div className="nt-assets" aria-label="Select equipment">{machines.map((m,i)=><button key={m.machine+i} aria-pressed={selected===i} onClick={()=>setSelected(i)}><Factory size={12} style={{verticalAlign:"middle",marginRight:5}}/>{m.machine}</button>)}</div>
  </section>;
}
