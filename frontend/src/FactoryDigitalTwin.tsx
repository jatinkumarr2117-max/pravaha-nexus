import { useMemo, useState } from "react";
import { Activity, Factory, Flame, Gauge, Rotate3D, RotateCcw, Waves, Zap } from "lucide-react";
import { motion } from "framer-motion";

type Machine = { machine: string; department: string; electricity_kwh: number; water_liters: number; fuel_kg: number; production_output: number; sec_kwh_per_unit?: number | null };
type Alert = { machine: string; severity: string; category: string };

const zones = [
  { match: "furnace a", zone: "THERMAL" }, { match: "furnace b", zone: "THERMAL" },
  { match: "boiler", zone: "THERMAL" }, { match: "compressor", zone: "UTILITIES" },
  { match: "cooling", zone: "UTILITIES" }, { match: "wash line 01", zone: "PROCESS" },
  { match: "wash line 02", zone: "PROCESS" }, { match: "oven", zone: "HEAT TREATMENT" }
];
const compact = (value: number, unit: string) => `${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(value || 0)} ${unit}`;

export default function FactoryDigitalTwin({ machines, alerts }: { machines: Machine[]; alerts: Alert[] }) {
  const [selected, setSelected] = useState(0);
  const [rotation, setRotation] = useState(0);
  const placed = useMemo(() => machines.map((machine, index) => ({
    ...machine,
    zone: zones.find(item => machine.machine.toLowerCase().includes(item.match))?.zone || machine.department?.toUpperCase() || "PRODUCTION",
    index
  })), [machines]);
  const active = placed[Math.min(selected, Math.max(0, placed.length - 1))];
  const alertMachines = new Set(alerts.map(item => item.machine));
  const totalElectricity = machines.reduce((sum, item) => sum + Number(item.electricity_kwh || 0), 0);
  const totalWater = machines.reduce((sum, item) => sum + Number(item.water_liters || 0), 0);
  const totalFuel = machines.reduce((sum, item) => sum + Number(item.fuel_kg || 0), 0);

  return <section className="nx-twin-panel nx-twin-3d">
    <style>{`
      .nx-twin-3d .nx-twin-stage{position:relative;min-height:510px;overflow:hidden;border-radius:18px;background:radial-gradient(ellipse at 50% 35%,#1c4b4a 0%,#102d32 55%,#091d25 100%);perspective:1150px;isolation:isolate}
      .nx-twin-3d .nx-twin-stage:before{content:"";position:absolute;inset:0;background-image:linear-gradient(#9ed9c51a 1px,transparent 1px),linear-gradient(90deg,#9ed9c51a 1px,transparent 1px);background-size:32px 32px;mask-image:linear-gradient(transparent,#000 18%,#000 88%,transparent);pointer-events:none}
      .nx-twin-3d .nx-twin-stage-head{position:absolute;z-index:3;top:16px;left:18px;right:18px;display:flex;justify-content:space-between;align-items:center;color:#bce9dc;font-size:10px;font-weight:800;letter-spacing:1.4px}
      .nx-twin-3d .nx-twin-view-tools{display:flex;gap:6px}
      .nx-twin-3d .nx-twin-view-tools button{border:1px solid #8fc9b64a;background:#123b3c;color:#d8f8eb;border-radius:8px;padding:7px 9px;font-size:10px;cursor:pointer}
      .nx-twin-3d .nx-twin-view-tools button:hover{background:#23665a}
      .nx-twin-3d .nx-twin-floor{position:absolute;left:50%;top:52%;width:min(82%,700px);height:370px;transform-style:preserve-3d;transform:translate(-50%,-50%) rotateX(57deg) rotateZ(var(--plant-rotation));transition:transform .65s cubic-bezier(.2,.8,.2,1);border:2px solid #72b9a06b;border-radius:14px;background:linear-gradient(135deg,#194846eF,#0e302f);box-shadow:0 35px 55px #020c13a8,0 0 0 12px #7ac9b20a;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));grid-template-rows:repeat(2,minmax(0,1fr));gap:14px;padding:22px}
      .nx-twin-3d .nx-twin-floor:before{content:"";position:absolute;inset:0;border-radius:12px;background-image:linear-gradient(#9cdbbd20 1px,transparent 1px),linear-gradient(90deg,#9cdbbd20 1px,transparent 1px);background-size:24px 24px;pointer-events:none}
      .nx-twin-3d .nx-twin-cell{position:relative;min-width:0;display:flex;align-items:center;justify-content:center;transform-style:preserve-3d}
      .nx-twin-3d .nx-twin-machine3d{position:relative;width:100%;height:100%;min-height:90px;max-height:130px;cursor:pointer;transform-style:preserve-3d;transition:transform .25s,filter .25s;filter:drop-shadow(9px 13px 5px #0311168c);border:0;background:transparent;color:inherit;padding:0}
      .nx-twin-3d .nx-twin-machine3d:hover,.nx-twin-3d .nx-twin-machine3d.selected{transform:translateZ(22px);filter:drop-shadow(12px 18px 8px #031116aa)}
      .nx-twin-3d .cube-top,.nx-twin-3d .cube-front,.nx-twin-3d .cube-side{position:absolute;display:flex;align-items:center;justify-content:center;box-sizing:border-box;border:1px solid #9ad9c26b}
      .nx-twin-3d .cube-front{inset:20% 10% 8%;background:linear-gradient(145deg,#286c60,#15443f);border-radius:3px 3px 5px 5px;transform:translateZ(18px);color:#effff8;font-size:clamp(8px,1vw,11px);font-weight:800;text-align:center;padding:4px;box-shadow:inset 0 0 18px #a4f3d51c}
      .nx-twin-3d .cube-side{right:0;top:20%;width:20%;height:72%;background:linear-gradient(180deg,#17483f,#0a2b2d);transform-origin:right center;transform:rotateY(90deg) translateZ(0);border-color:#8dc9ae55}
      .nx-twin-3d .cube-top{left:10%;right:10%;top:0;height:22%;background:linear-gradient(120deg,#76b99b,#367b69);transform-origin:center top;transform:rotateX(55deg) translateY(5px);border-color:#c0f1d399}
      .nx-twin-3d .cube-detail{position:absolute;left:22%;right:22%;top:31%;height:18%;border:1px solid #b5ebd488;border-radius:3px;background:repeating-linear-gradient(90deg,#8bd5b955 0 3px,transparent 3px 7px)}
      .nx-twin-3d .nx-twin-machine3d.selected .cube-front{background:linear-gradient(145deg,#328f76,#176052);border:2px solid #b6ffe1}
      .nx-twin-3d .nx-twin-machine3d.has-alert .cube-front{border-color:#f4bd67}
      .nx-twin-3d .nx-twin-machine3d.has-alert:after{content:"!";position:absolute;right:3%;top:10%;z-index:2;width:18px;height:18px;border-radius:50%;display:grid;place-items:center;background:#f1b85e;color:#34230c;font-size:12px;font-weight:900;box-shadow:0 0 15px #f1b85e88}
      .nx-twin-3d .nx-twin-floor-label{position:absolute;bottom:4px;left:0;right:0;text-align:center;color:#a8d7c9;font-size:8px;letter-spacing:1.1px;font-weight:800;transform:translateZ(1px)}
      .nx-twin-3d .nx-twin-pipe{position:absolute;z-index:0;height:4px;border-radius:9px;opacity:.9;box-shadow:0 0 12px currentColor;transform:translateZ(4px)}
      .nx-twin-3d .pipe-power{left:4%;right:4%;top:48%;background:#efc46b;color:#efc46b}
      .nx-twin-3d .pipe-water{left:25%;right:25%;top:8%;height:4px;background:#69c6ed;color:#69c6ed}
      .nx-twin-3d .nx-twin-stage-foot{position:absolute;z-index:3;left:18px;right:18px;bottom:14px;display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;color:#b4d9ce;font-size:9px;letter-spacing:.7px}
      .nx-twin-3d .nx-twin-stage-foot span{display:flex;align-items:center;gap:6px}
      .nx-twin-3d .nx-twin-stage-foot i{width:7px;height:7px;border-radius:50%;display:inline-block}
      .nx-twin-3d .nx-twin-empty-3d{display:grid;place-items:center;min-height:360px;color:#c1e5d9;text-align:center;padding:24px}
      @media(max-width:760px){.nx-twin-3d .nx-twin-stage{min-height:410px}.nx-twin-3d .nx-twin-floor{width:94%;height:270px;gap:7px;padding:12px;top:53%}.nx-twin-3d .nx-twin-machine3d{min-height:65px}.nx-twin-3d .cube-front{font-size:7px}.nx-twin-3d .nx-twin-stage-head{align-items:flex-start;flex-direction:column;gap:8px}.nx-twin-3d .nx-twin-stage-foot{font-size:8px}}
      @media(prefers-reduced-motion:reduce){.nx-twin-3d .nx-twin-floor,.nx-twin-3d .nx-twin-machine3d{transition:none}}
    `}</style>
    <div className="nx-twin-heading">
      <div><span className="nx-twin-eyebrow"><span/> DIGITAL TWIN / LIVE DATA MAPPING</span><h2>Inside your factory</h2><p>Explore a perspective 3D plant model. Select any machine to inspect its resource consumption and signals.</p></div>
      <div className="nx-twin-status"><Activity size={15}/> DATA-LINKED 3D MODEL</div>
    </div>
    <div className="nx-twin-metrics">
      <div><Zap size={16}/><span>Electricity across mapped assets</span><b>{compact(totalElectricity, "kWh")}</b></div>
      <div><Waves size={16}/><span>Water across mapped assets</span><b>{compact(totalWater, "L")}</b></div>
      <div><Flame size={16}/><span>Fuel across mapped assets</span><b>{compact(totalFuel, "kg")}</b></div>
    </div>
    <div className="nx-twin-workspace">
      <div className="nx-twin-canvas">
        <div className="nx-twin-canvas-top"><span><Rotate3D size={14}/> INTERACTIVE 3D PLANT FLOOR</span><span>ILLUSTRATIVE / NOT TO SCALE</span></div>
        <div className="nx-twin-stage" role="group" aria-label="Interactive three-dimensional factory model">
          <div className="nx-twin-stage-head"><span>PRAVAHA / INDUSTRIAL FACILITY</span><div className="nx-twin-view-tools"><button type="button" onClick={() => setRotation(value => value - 90)} aria-label="Rotate model left">↶ Rotate</button><button type="button" onClick={() => setRotation(0)}><RotateCcw size={11}/> Reset view</button><button type="button" onClick={() => setRotation(value => value + 90)} aria-label="Rotate model right">Rotate ↷</button></div></div>
          {placed.length ? <div className="nx-twin-floor" style={{ "--plant-rotation": `${rotation}deg` } as React.CSSProperties}>
            <div className="nx-twin-pipe pipe-power"/><div className="nx-twin-pipe pipe-water"/>
            {placed.map((machine,index) => <div className="nx-twin-cell" key={machine.machine}>
              <button type="button" className={`nx-twin-machine3d ${index === selected ? "selected" : ""} ${alertMachines.has(machine.machine) ? "has-alert" : ""}`} onClick={() => setSelected(index)} aria-pressed={index === selected} aria-label={`Inspect ${machine.machine}`}>
                <span className="cube-top"><span className="cube-detail"/></span><span className="cube-front">{machine.machine.length > 18 ? machine.machine.slice(0,17)+"…" : machine.machine}</span><span className="cube-side"/>
              </button>
              <span className="nx-twin-floor-label">{machine.zone}</span>
            </div>)}
          </div> : <div className="nx-twin-empty-3d"><div><Factory size={34}/><p>Load factory data to populate the 3D plant.</p></div></div>}
          <div className="nx-twin-stage-foot"><span><i style={{background:"#efc46b"}}/> POWER NETWORK</span><span><i style={{background:"#69c6ed"}}/> WATER LOOP</span><span><i style={{background:"#e7a06a"}}/> FUEL NETWORK</span><span><i style={{background:"#f1b85e"}}/> ACTIVE SIGNAL</span></div>
        </div>
        <div className="nx-twin-legend"><span><i className="power"/> Electricity</span><span><i className="water"/> Water</span><span><i className="fuel"/> Fuel</span><span><i className="alert"/> Active signal</span></div>
      </div>
      <aside className="nx-twin-inspector">
        {active ? <>
          <div className="nx-twin-inspector-top"><span>SELECTED ASSET</span><span className={alertMachines.has(active.machine) ? "has-alert" : "normal"}>{alertMachines.has(active.machine) ? "SIGNAL" : "IN RANGE"}</span></div>
          <div className="nx-twin-asset-title"><span><Factory size={18}/></span><div><h3>{active.machine}</h3><p>{active.department}</p></div></div>
          <div className="nx-twin-resource-list">
            <div><span><Zap size={15}/> Electricity</span><b>{compact(active.electricity_kwh, "kWh")}</b></div>
            <div><span><Waves size={15}/> Water</span><b>{compact(active.water_liters, "L")}</b></div>
            <div><span><Flame size={15}/> Fuel</span><b>{compact(active.fuel_kg, "kg")}</b></div>
            <div><span><Gauge size={15}/> Production</span><b>{compact(active.production_output, "units")}</b></div>
          </div>
          <div className="nx-twin-share"><span>Electricity share of plant</span><b>{totalElectricity > 0 ? (active.electricity_kwh/totalElectricity*100).toFixed(1) : "0.0"}%</b><div><i style={{width:`${totalElectricity > 0 ? active.electricity_kwh/totalElectricity*100 : 0}%`}}/></div></div>
          <div className="nx-twin-note">Resource values are sourced from the active dataset. The 3D arrangement is illustrative and is not a surveyed CAD or engineering plant layout.</div>
        </> : <div className="nx-twin-empty">Load factory data to map assets.</div>}
      </aside>
    </div>
  </section>;
}
