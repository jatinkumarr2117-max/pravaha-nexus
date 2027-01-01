import { useMemo, useState } from "react";
import { Activity, Factory, Flame, Gauge, Waves, Zap } from "lucide-react";
import { motion } from "framer-motion";

type Machine = { machine: string; department: string; electricity_kwh: number; water_liters: number; fuel_kg: number; production_output: number; sec_kwh_per_unit?: number | null };
type Alert = { machine: string; severity: string; category: string };

const slots = [
  { match: "furnace a", x: 92, y: 112, zone: "THERMAL" },
  { match: "furnace b", x: 270, y: 112, zone: "THERMAL" },
  { match: "boiler", x: 450, y: 112, zone: "THERMAL" },
  { match: "compressor", x: 630, y: 112, zone: "UTILITIES" },
  { match: "cooling", x: 92, y: 275, zone: "UTILITIES" },
  { match: "wash line 01", x: 270, y: 275, zone: "PROCESS" },
  { match: "wash line 02", x: 450, y: 275, zone: "PROCESS" },
  { match: "oven", x: 630, y: 275, zone: "HEAT TREATMENT" }
];

const compact = (value: number, unit: string) => `${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(value || 0)} ${unit}`;

export default function FactoryDigitalTwin({ machines, alerts }: { machines: Machine[]; alerts: Alert[] }) {
  const [selected, setSelected] = useState(0);
  const placed = useMemo(() => machines.map((machine, index) => {
    const key = machine.machine.toLowerCase();
    const slot = slots.find(item => key.includes(item.match)) || slots[index % slots.length];
    return { ...machine, ...slot, index };
  }), [machines]);
  const active = placed[Math.min(selected, Math.max(0, placed.length - 1))];
  const alertMachines = new Set(alerts.map(item => item.machine));
  const totalElectricity = machines.reduce((sum, item) => sum + Number(item.electricity_kwh || 0), 0);
  const totalWater = machines.reduce((sum, item) => sum + Number(item.water_liters || 0), 0);
  const totalFuel = machines.reduce((sum, item) => sum + Number(item.fuel_kg || 0), 0);

  return <section className="nx-twin-panel">
    <div className="nx-twin-heading">
      <div><span className="nx-twin-eyebrow"><span/> DIGITAL TWIN / LIVE DATA MAPPING</span><h2>Inside your factory</h2><p>Select a machine to see which resources it consumes and how its usage compares across the plant.</p></div>
      <div className="nx-twin-status"><Activity size={15}/> DATA-LINKED BLUEPRINT</div>
    </div>
    <div className="nx-twin-metrics">
      <div><Zap size={16}/><span>Electricity across mapped assets</span><b>{compact(totalElectricity, "kWh")}</b></div>
      <div><Waves size={16}/><span>Water across mapped assets</span><b>{compact(totalWater, "L")}</b></div>
      <div><Flame size={16}/><span>Fuel across mapped assets</span><b>{compact(totalFuel, "kg")}</b></div>
    </div>
    <div className="nx-twin-workspace">
      <div className="nx-twin-canvas">
        <div className="nx-twin-canvas-top"><span><Factory size={14}/> PLANT FLOOR / SCHEMATIC</span><span>NOT TO SCALE</span></div>
        <svg className="nx-twin-svg" viewBox="0 0 780 420" role="img" aria-label="Interactive factory blueprint showing resource consumption by machine">
          <defs>
            <pattern id="nxBlueprintGrid" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M 20 0 L 0 0 0 20" fill="none" stroke="#b7e7dc" strokeOpacity=".12" strokeWidth="1"/></pattern>
            <linearGradient id="nxFactoryFloor" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stopColor="#173c3b"/><stop offset="100%" stopColor="#0d292c"/></linearGradient>
            <filter id="nxTwinGlow"><feGaussianBlur stdDeviation="4" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
          </defs>
          <rect x="10" y="10" width="760" height="400" rx="18" fill="url(#nxFactoryFloor)" stroke="#5b9f91" strokeOpacity=".65"/>
          <rect x="10" y="10" width="760" height="400" rx="18" fill="url(#nxBlueprintGrid)"/>
          <path d="M28 80 H752 M28 240 H752 M390 24 V396" stroke="#8dc9ba" strokeDasharray="5 8" strokeOpacity=".23"/>
          <path d="M28 390 L58 390 L58 370 M722 390 L752 390 L752 370" stroke="#77c9b7" strokeWidth="2" fill="none"/>
          <text x="30" y="48" fill="#b5e9dc" fontSize="11" letterSpacing="2">RESOURCE DISTRIBUTION NETWORK</text>
          <text x="30" y="68" fill="#7eb6aa" fontSize="9">MACHINE-LEVEL AGGREGATED CONSUMPTION</text>
          <g fill="none" strokeWidth="2" strokeLinecap="round">
            <path d="M65 85 V355" stroke="#f2c46e" strokeDasharray="4 5" strokeOpacity=".75"/>
            <path d="M390 85 V355" stroke="#65b9ee" strokeDasharray="4 5" strokeOpacity=".75"/>
            <path d="M715 85 V355" stroke="#e7a06a" strokeDasharray="4 5" strokeOpacity=".75"/>
          </g>
          <g fontSize="9" fontWeight="700" letterSpacing="1.2"><text x="78" y="92" fill="#f2c46e">POWER BUS</text><text x="403" y="92" fill="#65b9ee">WATER LOOP</text><text x="728" y="92" fill="#e7a06a" textAnchor="end">FUEL LINE</text></g>
          {placed.map((machine, index) => {
            const isSelected = index === selected;
            const hasAlert = alertMachines.has(machine.machine);
            const height = 72;
            const x = machine.x - 62;
            const y = machine.y - 32;
            return <g key={machine.machine} className={`nx-twin-machine ${isSelected ? "selected" : ""}`} onClick={() => setSelected(index)} role="button" tabIndex={0} onKeyDown={event => { if (event.key === "Enter" || event.key === " ") setSelected(index); }} aria-label={`Select ${machine.machine}`}>
              <path d={`M${machine.x-72} ${machine.y+42} l12 -8 h120 l12 8 l-12 8 h-120 z`} fill="#061b20" opacity=".65"/>
              <rect x={x} y={y} width="124" height={height} rx="9" fill={isSelected ? "#1c6255" : "#123c3b"} stroke={hasAlert ? "#f3b75f" : isSelected ? "#a4f3d8" : "#4b9283"} strokeWidth={isSelected ? 2 : 1.2}/>
              <path d={`M${x+9} ${y+19} H${x+115}`} stroke="#83cabb" strokeOpacity=".35"/>
              <g transform={`translate(${machine.x-12} ${machine.y-4})`} fill="none" stroke={isSelected ? "#d5ffef" : "#8dd4c3"} strokeWidth="1.6"><rect x="-14" y="-15" width="28" height="23" rx="4"/><path d="M-8 -21 V-15 M8 -21 V-15 M-8 8 V13 M8 8 V13 M-20 -3 H-14 M14 -3 H20"/></g>
              <text x={machine.x} y={y+48} fill="#effff9" fontSize="10" textAnchor="middle" fontWeight="700">{machine.machine.length > 17 ? machine.machine.slice(0,16)+"…" : machine.machine}</text>
              <text x={machine.x} y={y+62} fill="#9dcfc2" fontSize="7.2" textAnchor="middle">E {compact(machine.electricity_kwh, "kWh")} · W {compact(machine.water_liters, "L")} · F {compact(machine.fuel_kg, "kg")}</text>
              {hasAlert && <circle cx={x+112} cy={y+10} r="5" fill="#f3b75f" filter="url(#nxTwinGlow)"/>}
              {isSelected && <rect x={x-4} y={y-4} width="132" height="80" rx="12" fill="none" stroke="#a4f3d8" strokeDasharray="4 4"/>}
            </g>;
          })}
          <g fill="#9dcfc2" fontSize="9" letterSpacing="1"><text x="30" y="398">INCOMING UTILITIES</text><text x="750" y="398" textAnchor="end">PROCESS OUTPUT →</text></g>
        </svg>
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
          <div className="nx-twin-note">Aggregated from the active dataset. The schematic is illustrative and does not represent a surveyed plant layout.</div>
        </> : <div className="nx-twin-empty">Load factory data to map assets.</div>}
      </aside>
    </div>
  </section>;
}
