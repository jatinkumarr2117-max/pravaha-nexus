import { useMemo, useState } from "react";
import {
  Activity, AlertTriangle, Factory, Flame, Gauge, MapPin,
  Waves, Zap, ChevronLeft, ChevronRight, Layers3, ScanLine
} from "lucide-react";

type Machine = {
  machine: string;
  department: string;
  electricity_kwh: number;
  water_liters: number;
  fuel_kg: number;
  production_output: number;
  sec_kwh_per_unit?: number | null;
};
type Alert = { machine: string; severity: string; category: string };

const compact = (value: number, unit: string) =>
  `${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(value || 0)} ${unit}`;

export default function FactoryDigitalTwin({ machines, alerts }: { machines: Machine[]; alerts: Alert[] }) {
  const [selected, setSelected] = useState(0);
  const alertMachines = useMemo(() => new Set(alerts.map(item => item.machine)), [alerts]);
  const active = machines[Math.min(selected, Math.max(0, machines.length - 1))];
  const totalElectricity = machines.reduce((sum, item) => sum + Number(item.electricity_kwh || 0), 0);
  const totalWater = machines.reduce((sum, item) => sum + Number(item.water_liters || 0), 0);
  const totalFuel = machines.reduce((sum, item) => sum + Number(item.fuel_kg || 0), 0);
  const columns = 3;
  const rows = Math.max(1, Math.ceil(machines.length / columns));
  const cellW = 278;
  const cellH = 142;
  const gapX = 28;
  const gapY = 24;
  const startX = 72;
  const startY = 86;
  const mapWidth = 2 * startX + columns * cellW + (columns - 1) * gapX;
  const mapHeight = 2 * startY + rows * cellH + (rows - 1) * gapY + 42;
  const selectRelative = (step: number) => {
    if (!machines.length) return;
    setSelected(current => (current + step + machines.length) % machines.length);
  };
  const signalCount = machines.filter(item => alertMachines.has(item.machine)).length;

  return (
    <section className="nx-twin-panel nx-floorplan">
      <style>{`
        .nx-floorplan{--fp-ink:#183329;--fp-muted:#71847a;--fp-line:#dce8e0;--fp-paper:#f7faf7;--fp-card:#fff;--fp-green:#148365;--fp-green-soft:#e6f5ed;--fp-red:#c77a38}
        .nx-floorplan .nx-twin-heading{display:flex;justify-content:space-between;align-items:flex-start;gap:18px}
        .nx-floorplan .nx-twin-heading h2{margin:8px 0 5px;color:var(--fp-ink);font-size:24px;letter-spacing:-.7px}
        .nx-floorplan .nx-twin-heading p{max-width:650px;margin:0;color:var(--fp-muted);font-size:12px;line-height:1.7}
        .nx-floorplan .nx-twin-eyebrow{display:flex;align-items:center;gap:8px;color:var(--fp-green);font-size:9px;font-weight:850;letter-spacing:1.5px}
        .nx-floorplan .nx-twin-eyebrow i{width:7px;height:7px;border-radius:50%;background:#25b98c;box-shadow:0 0 0 4px #25b98c20}
        .nx-floorplan .nx-twin-status{display:flex;align-items:center;gap:7px;padding:9px 12px;border:1px solid #cfe7d9;border-radius:9px;background:#f1faf4;color:#16805e;font-size:9px;font-weight:850;white-space:nowrap}
        .nx-floorplan .nx-twin-metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:18px 0}
        .nx-floorplan .nx-twin-metrics>div{display:grid;grid-template-columns:20px 1fr;gap:3px 9px;padding:13px;border:1px solid var(--fp-line);border-radius:13px;background:var(--fp-card)}
        .nx-floorplan .nx-twin-metrics svg{grid-row:span 2;color:var(--fp-green)}
        .nx-floorplan .nx-twin-metrics span{color:var(--fp-muted);font-size:10px;font-weight:700}
        .nx-floorplan .nx-twin-metrics b{color:var(--fp-ink);font-size:17px;font-variant-numeric:tabular-nums}
        .nx-floorplan .nx-twin-workspace{display:grid;grid-template-columns:minmax(0,1fr) 270px;gap:13px}
        .nx-floorplan .nx-twin-canvas{min-width:0;overflow:hidden;border:1px solid #d5e3da;border-radius:16px;background:var(--fp-paper)}
        .nx-floorplan .nx-twin-canvas-top{display:flex;justify-content:space-between;gap:12px;padding:13px 15px;border-bottom:1px solid var(--fp-line);color:#60766a;font-size:9px;font-weight:850;letter-spacing:1px}
        .nx-floorplan .nx-twin-canvas-top span{display:flex;align-items:center;gap:7px}
        .nx-floorplan .nx-twin-canvas-top svg{color:var(--fp-green)}
        .nx-floorplan .nx-twin-map-wrap{overflow:auto;padding:12px;background:linear-gradient(135deg,#f7faf7,#edf4ee)}
        .nx-floorplan .nx-twin-map{display:block;width:100%;min-width:560px;height:auto}
        .nx-floorplan .fp-machine{cursor:pointer;outline:none}
        .nx-floorplan .fp-machine .fp-card{fill:#fff;stroke:#d6e4da;stroke-width:1.5;transition:stroke .18s,filter .18s,transform .18s}
        .nx-floorplan .fp-machine:hover .fp-card,.nx-floorplan .fp-machine.selected .fp-card{stroke:#168365;stroke-width:3;filter:drop-shadow(0 5px 9px #1c69431b)}
        .nx-floorplan .fp-machine.selected .fp-card{fill:#f0faf4}
        .nx-floorplan .fp-machine text{font-family:Inter,ui-sans-serif,system-ui,sans-serif}
        .nx-floorplan .fp-inspector{padding:16px;border:1px solid var(--fp-line);border-radius:15px;background:var(--fp-card);color:var(--fp-ink);min-width:0}
        .nx-floorplan .fp-inspector-top{display:flex;justify-content:space-between;align-items:center;gap:8px;color:var(--fp-muted);font-size:8px;font-weight:850;letter-spacing:1px}
        .nx-floorplan .fp-inspector-top strong{padding:5px 7px;border-radius:6px;background:#e6f5ed;color:#16805e;font-size:8px}
        .nx-floorplan .fp-inspector-top strong.alert{background:#fff0dc;color:#a96819}
        .nx-floorplan .fp-asset{display:flex;align-items:center;gap:10px;margin:20px 0;padding-bottom:16px;border-bottom:1px solid #eaf0eb}
        .nx-floorplan .fp-asset-icon{display:grid;place-items:center;width:40px;height:40px;border-radius:12px;background:#e6f5ed;color:#148365}
        .nx-floorplan .fp-asset h3{margin:0;color:var(--fp-ink);font-size:14px;overflow-wrap:anywhere}
        .nx-floorplan .fp-asset p{margin:4px 0 0;color:var(--fp-muted);font-size:10px}
        .nx-floorplan .fp-actions{display:flex;justify-content:space-between;gap:8px;margin-bottom:12px}
        .nx-floorplan .fp-actions button{display:inline-flex;align-items:center;justify-content:center;gap:5px;min-height:30px;padding:6px 9px;border:1px solid var(--fp-line);border-radius:8px;background:var(--fp-paper);color:var(--fp-ink);font-size:10px;cursor:pointer}
        .nx-floorplan .fp-actions button:hover{border-color:#148365;color:#148365}
        .nx-floorplan .fp-actions>div{display:flex;gap:5px}
        .nx-floorplan .fp-resource{display:grid;gap:0}
        .nx-floorplan .fp-resource>div{display:flex;justify-content:space-between;gap:8px;padding:12px 0;border-bottom:1px solid #edf2ee}
        .nx-floorplan .fp-resource span{display:flex;align-items:center;gap:7px;color:var(--fp-muted);font-size:10px}
        .nx-floorplan .fp-resource span svg{color:var(--fp-green)}
        .nx-floorplan .fp-resource b{color:var(--fp-ink);font-size:11px;text-align:right;font-variant-numeric:tabular-nums}
        .nx-floorplan .fp-share{margin-top:18px}
        .nx-floorplan .fp-share>span{color:var(--fp-muted);font-size:9px}
        .nx-floorplan .fp-share>b{float:right;color:var(--fp-green);font-size:11px}
        .nx-floorplan .fp-share>div{height:6px;margin-top:9px;overflow:hidden;border-radius:8px;background:#e7eee9}
        .nx-floorplan .fp-share i{display:block;height:100%;border-radius:8px;background:linear-gradient(90deg,#168365,#6bc9a5)}
        .nx-floorplan .fp-footnote{margin-top:16px;padding:10px;border:1px solid #e8e3ce;border-radius:9px;background:#fffaf0;color:#75613a;font-size:9px;line-height:1.6}
        .nx-floorplan .fp-legend{display:flex;flex-wrap:wrap;gap:14px;padding:11px 15px;border-top:1px solid var(--fp-line);color:var(--fp-muted);font-size:9px}
        .nx-floorplan .fp-legend span{display:flex;align-items:center;gap:6px}
        .nx-floorplan .fp-legend i{width:7px;height:7px;border-radius:50%;background:#36ad7e}
        .nx-floorplan .fp-legend i.signal{background:#d79a42}
        .nx-floorplan .fp-legend i.selected{background:#168365}
        .nx-shell[data-theme="dark"] .nx-floorplan{--fp-ink:#eff7f1;--fp-muted:#a0b5aa;--fp-line:#294238;--fp-paper:#0d1914;--fp-card:#111d19;--fp-green:#48d6a7;--fp-green-soft:#15392d}
        .nx-shell[data-theme="dark"] .nx-floorplan .nx-twin-canvas{border-color:#294238;background:#0d1914}
        .nx-shell[data-theme="dark"] .nx-floorplan .nx-twin-map-wrap{background:linear-gradient(135deg,#101e18,#0b1511)}
        .nx-shell[data-theme="dark"] .nx-floorplan .nx-twin-canvas-top{border-color:#294238;color:#a0b5aa}
        .nx-shell[data-theme="dark"] .nx-floorplan .fp-machine .fp-card{fill:#14251d;stroke:#355345}
        .nx-shell[data-theme="dark"] .nx-floorplan .fp-machine.selected .fp-card{fill:#19372a;stroke:#48d6a7}
        .nx-shell[data-theme="dark"] .nx-floorplan .fp-machine text{fill:#e8f4eb}
        .nx-shell[data-theme="dark"] .nx-floorplan .fp-machine .fp-sub{fill:#a0b5aa}
        .nx-shell[data-theme="dark"] .nx-floorplan .fp-inspector{background:#111d19;border-color:#294238}
        .nx-shell[data-theme="dark"] .nx-floorplan .fp-asset h3,.nx-shell[data-theme="dark"] .nx-floorplan .fp-resource b{color:#eff7f1}
        .nx-shell[data-theme="dark"] .nx-floorplan .fp-asset{border-color:#294238}
        .nx-shell[data-theme="dark"] .nx-floorplan .fp-resource>div{border-color:#294238}
        .nx-shell[data-theme="dark"] .nx-floorplan .fp-actions button{background:#182721;border-color:#355345;color:#e8f4eb}
        .nx-shell[data-theme="dark"] .nx-floorplan .fp-inspector-top strong{background:#15392d;color:#7de2b9}
        .nx-shell[data-theme="dark"] .nx-floorplan .fp-inspector-top strong.alert{background:#49331a;color:#ffd18a}
        .nx-shell[data-theme="dark"] .nx-floorplan .fp-share>div{background:#294238}
        .nx-shell[data-theme="dark"] .nx-floorplan .fp-footnote{background:#292315;border-color:#594a2c;color:#e6d09d}
        .nx-shell[data-theme="dark"] .nx-floorplan .fp-legend{border-color:#294238;color:#a0b5aa}
        @media(max-width:900px){.nx-floorplan .nx-twin-workspace{grid-template-columns:1fr}.nx-floorplan .fp-inspector{display:grid;grid-template-columns:1fr 1fr;gap:0 18px}.nx-floorplan .fp-inspector-top,.nx-floorplan .fp-asset,.nx-floorplan .fp-footnote{grid-column:1/-1}}
        @media(max-width:620px){.nx-floorplan .nx-twin-heading{flex-direction:column}.nx-floorplan .nx-twin-metrics{grid-template-columns:1fr}.nx-floorplan .fp-inspector{display:block}.nx-floorplan .nx-twin-map{min-width:560px}}
        @media(prefers-reduced-motion:reduce){.nx-floorplan *{transition:none!important}}
      `}</style>

      <div className="nx-twin-heading">
        <div>
          <span className="nx-twin-eyebrow"><i/> FACTORY OPERATIONS MAP</span>
          <h2>Factory floorplan</h2>
          <p>A clean top-down operations map. Select any equipment bay to inspect its resource usage and current signal status.</p>
        </div>
        <div className="nx-twin-status"><Activity size={13}/> LIVE DATA · FLOORPLAN VIEW</div>
      </div>

      <div className="nx-twin-metrics">
        <div><Zap size={16}/><span>Mapped electricity</span><b>{compact(totalElectricity, "kWh")}</b></div>
        <div><Waves size={16}/><span>Mapped water</span><b>{compact(totalWater, "L")}</b></div>
        <div><Flame size={16}/><span>Mapped fuel</span><b>{compact(totalFuel, "kg")}</b></div>
      </div>

      <div className="nx-twin-workspace">
        <div className="nx-twin-canvas">
          <div className="nx-twin-canvas-top">
            <span><Layers3 size={14}/> 2D FACILITY MAP</span>
            <span>{machines.length} ASSETS · {signalCount} SIGNALS</span>
          </div>
          {machines.length ? <div className="nx-twin-map-wrap">
            <svg className="nx-twin-map" viewBox={`0 0 ${mapWidth} ${mapHeight}`} role="group" aria-label="Interactive top-down factory floorplan">
              <defs>
                <pattern id="fp-grid" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M 24 0 L 0 0 0 24" fill="none" stroke="#9bb6a6" strokeOpacity=".22" strokeWidth="1"/></pattern>
              </defs>
              <rect x="8" y="8" width={mapWidth-16} height={mapHeight-16} rx="18" fill="url(#fp-grid)" stroke="#9eb7a6" strokeOpacity=".5"/>
              <text x="28" y="35" fill="#789184" fontSize="10" fontWeight="800" letterSpacing="2">PRODUCTION HALL / TOP VIEW</text>
              <rect x="26" y="52" width={mapWidth-52} height={mapHeight-100} rx="13" fill="#8ba998" fillOpacity=".08" stroke="#9bb5a5" strokeDasharray="5 7"/>
              <path d={`M 36 ${mapHeight-35} H ${mapWidth-36}`} stroke="#91aa9b" strokeWidth="2" strokeDasharray="12 8"/>
              <text x="36" y={mapHeight-18} fill="#789184" fontSize="9" fontWeight="700">SERVICE ACCESS / LOGISTICS LANE</text>
              {machines.map((machine,index)=>{
                const col=index%columns,row=Math.floor(index/columns);
                const x=startX+col*(cellW+gapX),y=startY+row*(cellH+gapY);
                const hasAlert=alertMachines.has(machine.machine),isSelected=index===selected;
                const statusColor=hasAlert?"#d79a42":"#36ad7e";
                const share=totalElectricity>0?Number(machine.electricity_kwh||0)/totalElectricity*100:0;
                return <g key={machine.machine+index} className={`fp-machine ${isSelected?"selected":""}`} role="button" tabIndex={0} aria-label={`Select ${machine.machine}`} aria-pressed={isSelected} onClick={()=>setSelected(index)} onKeyDown={event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();setSelected(index);}}}>
                  <rect className="fp-card" x={x} y={y} width={cellW} height={cellH} rx="13"/>
                  <rect x={x+14} y={y+14} width="34" height="34" rx="9" fill={hasAlert?"#fff1dd":"#e4f5eb"}/>
                  <path d={`M ${x+22} ${y+38} v-10 h18 v10 M ${x+19} ${y+38} h24 M ${x+27} ${y+28} v-5 h8 v5`} fill="none" stroke={hasAlert?"#b47728":"#168365"} strokeWidth="2" strokeLinecap="round"/>
                  <circle cx={x+cellW-20} cy={y+23} r="5" fill={statusColor}/>
                  <text x={x+58} y={y+27} fill="#183329" fontSize="9" fontWeight="800" letterSpacing="1">BAY {String(index+1).padStart(2,"0")}</text>
                  <text x={x+58} y={y+44} fill="#183329" fontSize="12" fontWeight="800">{machine.machine.length>25?machine.machine.slice(0,23)+"…":machine.machine}</text>
                  <text className="fp-sub" x={x+16} y={y+72} fill="#71847a" fontSize="9">{machine.department||"Production"}</text>
                  <path d={`M ${x+16} ${y+86} H ${x+cellW-16}`} stroke="#dce8e0" strokeWidth="1"/>
                  <text x={x+16} y={y+108} fill="#71847a" fontSize="9">POWER SHARE</text>
                  <text x={x+cellW-16} y={y+108} fill="#168365" fontSize="10" fontWeight="800" textAnchor="end">{share.toFixed(1)}%</text>
                  <rect x={x+16} y={y+117} width={cellW-32} height="5" rx="3" fill="#e8efea"/>
                  <rect x={x+16} y={y+117} width={(cellW-32)*share/100} height="5" rx="3" fill={hasAlert?"#d79a42":"#36ad7e"}/>
                  {isSelected&&<rect x={x+cellW-50} y={y+cellH-21} width="34" height="13" rx="6" fill="#168365"/>}
                </g>;
              })}
            </svg>
          </div> : <div className="nx-twin-empty"><Factory size={28}/><p>Load factory data to populate the floorplan.</p></div>}
          <div className="fp-legend"><span><i/> Normal</span><span><i className="signal"/> Active signal</span><span><i className="selected"/> Selected asset</span><span><MapPin size={11}/> Select a bay to inspect</span></div>
        </div>

        <aside className="fp-inspector">
          {active ? <>
            <div className="fp-inspector-top"><span>SELECTED ASSET / #{String(selected+1).padStart(2,"0")}</span><strong className={alertMachines.has(active.machine)?"alert":""}>{alertMachines.has(active.machine)?"ACTIVE SIGNAL":"NORMAL"}</strong></div>
            <div className="fp-asset"><span className="fp-asset-icon"><Factory size={18}/></span><div><h3>{active.machine}</h3><p>{active.department||"Production"}</p></div></div>
            <div className="fp-actions"><button type="button" onClick={()=>setSelected(selected)}><ScanLine size={12}/> Selected bay</button><div><button type="button" aria-label="Previous asset" onClick={()=>selectRelative(-1)}><ChevronLeft size={15}/></button><button type="button" aria-label="Next asset" onClick={()=>selectRelative(1)}><ChevronRight size={15}/></button></div></div>
            <div className="fp-resource">
              <div><span><Zap size={13}/> Electricity</span><b>{compact(active.electricity_kwh,"kWh")}</b></div>
              <div><span><Waves size={13}/> Water</span><b>{compact(active.water_liters,"L")}</b></div>
              <div><span><Flame size={13}/> Fuel</span><b>{compact(active.fuel_kg,"kg")}</b></div>
              <div><span><Gauge size={13}/> Production</span><b>{compact(active.production_output,"units")}</b></div>
            </div>
            <div className="fp-share"><span>Electricity share of plant</span><b>{totalElectricity>0?(active.electricity_kwh/totalElectricity*100).toFixed(1):"0.0"}%</b><div><i style={{width:`${totalElectricity>0?active.electricity_kwh/totalElectricity*100:0}%`}}/></div></div>
            <div className="fp-footnote"><AlertTriangle size={12} style={{display:"inline",verticalAlign:"-2px",marginRight:5}}/>This is a schematic floorplan, not surveyed CAD geometry. Equipment locations are illustrative; metrics are linked to the active dataset.</div>
          </> : <div className="nx-twin-empty"><Factory size={28}/><p>Load factory data to populate the floorplan.</p></div>}
        </aside>
      </div>
    </section>
  );
}
