import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  Activity, AlertTriangle, Box, Factory, Flame, Gauge, Maximize2,
  RotateCcw, Rotate3D, Waves, Zap, Crosshair, ChevronLeft, ChevronRight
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

const palette = {
  steel: 0x8ba3a5, darkSteel: 0x31484c, floor: 0x17292d,
  teal: 0x24a58a, cyan: 0x49c7dc, amber: 0xe8ae53, red: 0xe66b5d,
  white: 0xd9e7e4
};

function standard(color: number, metalness = 0.55, roughness = 0.42) {
  return new THREE.MeshStandardMaterial({ color, metalness, roughness });
}

function addBox(parent: THREE.Object3D, size: [number, number, number], position: [number, number, number], material: THREE.Material, bevel = false) {
  const geometry = new THREE.BoxGeometry(...size);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(...position);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  if (bevel) {
    mesh.geometry.computeVertexNormals();
  }
  parent.add(mesh);
  return mesh;
}

function addCylinder(parent: THREE.Object3D, radiusTop: number, radiusBottom: number, height: number, position: [number, number, number], material: THREE.Material, segments = 24, rotation: [number, number, number] = [0, 0, 0]) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radiusTop, radiusBottom, height, segments), material);
  mesh.position.set(...position);
  mesh.rotation.set(...rotation);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function makeLabel(text: string, color = "#dffcf3") {
  const canvas = document.createElement("canvas");
  canvas.width = 768;
  canvas.height = 176;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.shadowColor = "rgba(0,0,0,.95)";
    ctx.shadowBlur = 12;
    ctx.fillStyle = "rgba(3, 12, 15, .97)";
    ctx.roundRect(5, 5, 758, 166, 22);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "rgba(125, 235, 205, .95)";
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.font = "800 48px Inter, Arial, sans-serif";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#061114";
    ctx.lineWidth = 7;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const labelText = text.toUpperCase().slice(0, 22);
    ctx.strokeText(labelText, 384, 88);
    ctx.fillStyle = color === "#ffd18a" ? "#ffe0a8" : "#f0fff9";
    ctx.fillText(labelText, 384, 88);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
  // Compact equipment tags keep the plant readable without turning the floor into a wall of labels.
  sprite.scale.set(2.35, 0.48, 1);
  return sprite;
}

function buildMachine(machine: Machine, index: number, position: THREE.Vector3, hasAlert: boolean) {
  const group = new THREE.Group();
  group.position.copy(position);
  group.userData.machineIndex = index;
  const steel = standard(0x61777b);
  const lightSteel = standard(0xa5b9b8, 0.65, 0.3);
  const dark = standard(0x24383c, 0.45, 0.55);
  const accent = standard(hasAlert ? palette.amber : palette.teal, 0.45, 0.28);
  const glass = new THREE.MeshStandardMaterial({ color: 0x7dd8c4, metalness: 0.25, roughness: 0.15, transparent: true, opacity: 0.68 });
  const name = machine.machine.toLowerCase();

  addBox(group, [2.6, 0.28, 2.05], [0, 0.22, 0], dark);
  for (const x of [-0.92, 0.92]) {
    for (const z of [-0.68, 0.68]) {
      addBox(group, [0.13, 0.45, 0.13], [x, 0.52, z], steel);
      addCylinder(group, 0.075, 0.075, 0.035, [x, 0.39, z], standard(0xc3d0cb, 0.82, 0.22), 12);
    }
  }
  // Shared industrial details: service panel, fasteners and a guarded cable run.
  addBox(group, [0.72, 0.42, 0.055], [-0.78, 0.78, 0.94], standard(0x17282b, 0.42, 0.48));
  addBox(group, [0.52, 0.035, 0.025], [-0.78, 0.9, 0.975], standard(0x4bc6a2, 0.5, 0.32));
  for (const x of [-1.06, -0.5]) {
    for (const y of [0.65, 0.9]) addCylinder(group, 0.025, 0.025, 0.025, [x, y, 0.985], standard(0xb5c4c0, 0.85, 0.2), 10, [Math.PI / 2, 0, 0]);
  }
  for (let y = 0.9; y <= 1.55; y += 0.16) {
    addBox(group, [0.52, 0.035, 0.035], [0.96, y, 0.76], dark);
  }

  if (name.includes("furnace") || name.includes("oven") || name.includes("kiln")) {
    addBox(group, [1.9, 1.75, 1.55], [0, 1.45, 0], standard(0x59686a, 0.7, 0.35));
    addBox(group, [1.25, 1.08, 0.08], [0, 1.35, 0.81], standard(0x17282b, 0.5, 0.3));
    addBox(group, [0.92, 0.72, 0.06], [0, 1.36, 0.87], glass);
    addBox(group, [0.18, 1.35, 0.12], [-0.78, 1.45, 0.84], accent);
    addCylinder(group, 0.23, 0.28, 1.1, [0.58, 2.85, -0.42], steel);
    addCylinder(group, 0.31, 0.31, 0.12, [0.58, 3.42, -0.42], dark);
    addBox(group, [0.48, 0.38, 0.5], [0.72, 0.58, -0.4], accent);
    // Exhaust stack collar and protective heat-shield ribs.
    addCylinder(group, 0.29, 0.29, 0.09, [0.58, 2.55, -0.42], dark);
    for (const x of [-0.58, 0.58]) addBox(group, [0.07, 1.28, 0.08], [x, 1.45, 0.79], steel);
    addBox(group, [1.45, 0.08, 0.08], [0, 2.28, 0.79], steel);
  } else if (name.includes("boiler") || name.includes("tank") || name.includes("vessel")) {
    addCylinder(group, 0.76, 0.76, 1.9, [0, 1.5, 0], lightSteel, 32, [Math.PI / 2, 0, 0]);
    addCylinder(group, 0.18, 0.18, 0.2, [0, 1.5, 0.98], accent, 20, [Math.PI / 2, 0, 0]);
    addCylinder(group, 0.12, 0.12, 0.62, [-0.48, 2.65, 0], steel);
    for (const x of [-0.55, 0.55]) addBox(group, [0.13, 0.8, 0.16], [x, 0.72, 0], dark);
    addBox(group, [0.55, 0.34, 0.5], [0.95, 0.55, -0.35], accent);
    // Vessel head rings, pressure gauge and safety valve.
    addCylinder(group, 0.79, 0.79, 0.08, [0, 1.5, 0.91], steel, 32, [Math.PI / 2, 0, 0]);
    addCylinder(group, 0.14, 0.14, 0.12, [0.48, 2.55, 0.15], dark, 20);
    addCylinder(group, 0.105, 0.105, 0.035, [0.48, 2.55, 0.23], standard(0xe7f2ec, 0.3, 0.3), 20);
    addCylinder(group, 0.075, 0.075, 0.42, [-0.55, 2.55, 0], accent);
    for (const y of [0.95, 1.15, 1.35, 1.55, 1.75, 1.95]) addBox(group, [0.12, 0.045, 0.16], [-0.72, y, 0], dark);
  } else if (name.includes("pump") || name.includes("motor") || name.includes("compressor")) {
    addCylinder(group, 0.56, 0.56, 1.15, [-0.38, 1.12, 0], lightSteel, 24, [0, 0, Math.PI / 2]);
    addCylinder(group, 0.38, 0.38, 0.28, [0.38, 1.12, 0], accent, 24, [0, 0, Math.PI / 2]);
    addCylinder(group, 0.13, 0.13, 0.38, [-0.38, 1.12, 0], dark, 16, [0, 0, Math.PI / 2]);
    addBox(group, [0.72, 0.9, 0.72], [0.83, 0.9, 0], steel);
    addBox(group, [0.4, 0.3, 0.06], [0.83, 1.05, 0.38], glass);
    addCylinder(group, 0.08, 0.08, 0.7, [0.85, 1.65, 0], accent);
    // Motor cooling fins, coupling guard and foot bolts.
    for (let x = -0.82; x <= 0.12; x += 0.14) addBox(group, [0.045, 0.62, 0.72], [x, 1.12, 0], steel);
    addBox(group, [0.28, 0.68, 0.82], [0.22, 1.12, 0], dark);
    for (const x of [-0.82, 0.02]) for (const z of [-0.28, 0.28]) addCylinder(group, 0.055, 0.055, 0.035, [x, 0.55, z], standard(0xc3d0cb, 0.82, 0.22), 12);
  } else if (name.includes("wash") || name.includes("line") || name.includes("conveyor")) {
    addBox(group, [2.05, 0.32, 1.25], [0, 1.05, 0], dark);
    for (const x of [-0.78, -0.26, 0.26, 0.78]) {
      addCylinder(group, 0.13, 0.13, 1.2, [x, 1.05, 0], steel, 16, [Math.PI / 2, 0, 0]);
    }
    addBox(group, [1.75, 0.58, 0.9], [0, 1.55, 0], glass);
    for (const x of [-0.7, 0.7]) addBox(group, [0.1, 0.7, 0.1], [x, 0.72, 0], accent);
    for (const x of [-0.85, -0.42, 0, 0.42, 0.85]) addCylinder(group, 0.09, 0.09, 1.15, [x, 1.05, 0.62], steel, 16, [Math.PI / 2, 0, 0]);
    addBox(group, [1.9, 0.09, 0.08], [0, 1.9, 0.53], accent);
  } else {
    addBox(group, [1.65, 1.55, 1.45], [0, 1.25, 0], lightSteel);
    addBox(group, [0.95, 0.78, 0.07], [0, 1.32, 0.75], dark);
    addBox(group, [0.76, 0.54, 0.04], [0, 1.35, 0.8], glass);
    addBox(group, [0.2, 1.15, 0.18], [0.62, 1.45, 0.82], accent);
    addCylinder(group, 0.17, 0.22, 0.72, [-0.58, 2.4, -0.35], steel);
  }

  const beacon = new THREE.Mesh(
    new THREE.SphereGeometry(0.13, 16, 12),
    new THREE.MeshStandardMaterial({
      color: hasAlert ? palette.amber : 0x45d7a8,
      emissive: hasAlert ? 0x9c4c08 : 0x0b6d4a,
      emissiveIntensity: 1.2
    })
  );
  beacon.position.set(0.92, 2.45, 0.68);
  beacon.userData.isStatusBeacon = true;
  group.add(beacon);

  const label = makeLabel(machine.machine, hasAlert ? "#ffd18a" : "#dffcf3");
  label.position.set(0, 3.05, 0);
  group.add(label);
  return group;
}

function addPipe(scene: THREE.Scene, points: THREE.Vector3[], color: number, radius = 0.055) {
  const curve = new THREE.CatmullRomCurve3(points);
  const mesh = new THREE.Mesh(
    new THREE.TubeGeometry(curve, 48, radius, 8, false),
    new THREE.MeshStandardMaterial({ color, metalness: 0.55, roughness: 0.25, emissive: color, emissiveIntensity: 0.22 })
  );
  mesh.castShadow = true;
  scene.add(mesh);
}

export default function FactoryDigitalTwin({ machines, alerts }: { machines: Machine[]; alerts: Alert[] }) {
  const mountRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const machineGroupsRef = useRef<THREE.Group[]>([]);
  const [selected, setSelected] = useState(0);
  const [viewLabel, setViewLabel] = useState("ISOMETRIC");

  const alertMachines = useMemo(() => new Set(alerts.map(item => item.machine)), [alerts]);
  const active = machines[Math.min(selected, Math.max(0, machines.length - 1))];
  const totalElectricity = machines.reduce((sum, item) => sum + Number(item.electricity_kwh || 0), 0);
  const totalWater = machines.reduce((sum, item) => sum + Number(item.water_liters || 0), 0);
  const totalFuel = machines.reduce((sum, item) => sum + Number(item.fuel_kg || 0), 0);

  useEffect(() => {
    const host = mountRef.current;
    if (!host) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0a1820);
    scene.fog = new THREE.Fog(0x0a1820, 42, 90);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(42, host.clientWidth / Math.max(host.clientHeight, 1), 0.1, 150);
    camera.position.set(14, 13, 17);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(host.clientWidth, host.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    host.appendChild(renderer.domElement);
    renderer.domElement.style.display = "block";
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.cursor = "grab";

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.65, 0);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.minDistance = 6;
    controls.maxDistance = 38;
    controls.maxPolarAngle = Math.PI / 2.02;
    controlsRef.current = controls;

    scene.add(new THREE.HemisphereLight(0xb8e9e2, 0x182b31, 2.0));
    const keyLight = new THREE.DirectionalLight(0xffe4bd, 3.0);
    keyLight.position.set(8, 20, 12);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.left = -24;
    keyLight.shadow.camera.right = 24;
    keyLight.shadow.camera.top = 24;
    keyLight.shadow.camera.bottom = -24;
    scene.add(keyLight);
    const rimLight = new THREE.PointLight(0x36c9ad, 65, 38);
    rimLight.position.set(-12, 8, -8);
    scene.add(rimLight);
    const fillLight = new THREE.PointLight(0x4c8fe8, 18, 34);
    fillLight.position.set(12, 6, 10);
    scene.add(fillLight);

    // Warm overhead work-light: a soft industrial key light that adds shape to the equipment.
    const overheadSpot = new THREE.SpotLight(0xffd9aa, 30, 58, Math.PI / 4.8, 0.62, 1.35);
    overheadSpot.position.set(-9, 17, 11);
    overheadSpot.target.position.set(0, 0, 0);
    scene.add(overheadSpot, overheadSpot.target);

    // Emerald sweep light: travels slowly across the production bays as a restrained visual accent.
    const emeraldSweep = new THREE.PointLight(0x35d6ad, 24, 27, 2);
    emeraldSweep.position.set(-10, 4.2, -2);
    scene.add(emeraldSweep);

    const cols = Math.min(4, Math.max(1, machines.length));
    const rows = Math.max(1, Math.ceil(machines.length / 4));
    const width = Math.max(12, cols * 4.35 + 3.2);
    const depth = Math.max(9.5, rows * 3.95 + 3.0);

    // Raised, open-air concrete plant pad inspired by a physical factory scale model.
    const foundation = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.7, 0.62, depth + 0.7),
      standard(0x26353a, 0.22, 0.86)
    );
    foundation.position.y = -0.34;
    foundation.receiveShadow = true;
    foundation.castShadow = true;
    scene.add(foundation);
    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(width, 0.16, depth),
      standard(0x68777a, 0.18, 0.9)
    );
    floor.position.y = 0.02;
    floor.receiveShadow = true;
    floor.castShadow = true;
    scene.add(floor);

    // Concrete slab edge and painted safety boundary.
    const curb = standard(0x9aa7a5, 0.38, 0.62);
    addBox(scene, [width + 0.35, 0.12, 0.16], [0, 0.16, -depth / 2 - 0.16], curb);
    addBox(scene, [width + 0.35, 0.12, 0.16], [0, 0.16, depth / 2 + 0.16], curb);
    addBox(scene, [0.16, 0.12, depth], [-width / 2 - 0.16, 0.16, 0], curb);
    addBox(scene, [0.16, 0.12, depth], [width / 2 + 0.16, 0.16, 0], curb);

    // Architectural steel frame: open-sided factory hall with portal columns and roof trusses.
    // The roof is intentionally open so the equipment remains visible from the isometric camera.
    const frameSteel = standard(0x425d5b, 0.72, 0.3);
    const frameHighlight = standard(0x9db7a9, 0.62, 0.34);
    const frameXs = [-halfW + 0.45, halfW - 0.45];
    const frameZs: number[] = [];
    for (let z = -halfD + 0.35; z <= halfD - 0.1; z += 4.4) frameZs.push(z);
    if (frameZs[frameZs.length - 1] < halfD - 0.3) frameZs.push(halfD - 0.35);
    frameXs.forEach(x => {
      frameZs.forEach(z => {
        addBox(scene, [0.2, 6.15, 0.2], [x, 3.15, z], frameSteel);
        addBox(scene, [0.34, 0.12, 0.34], [x, 0.24, z], frameHighlight);
        addBox(scene, [0.36, 0.12, 0.36], [x, 6.22, z], frameHighlight);
      });
      addBox(scene, [0.2, 0.2, depth + 0.25], [x, 6.2, 0], frameSteel);
    });
    frameZs.forEach(z => {
      addBox(scene, [width + 0.2, 0.2, 0.2], [0, 6.2, z], frameSteel);
      // Angled portal braces make the structure read as a real steel-framed shed.
      for (const side of [-1, 1]) {
        const brace = addBox(scene, [0.13, 2.25, 0.13], [side * (halfW - 1.15), 5.05, z], frameHighlight);
        brace.rotation.z = side * -0.48;
      }
    });

    // Roof purlins and translucent skylight strips add scale without hiding the machinery.
    for (let x = -halfW + 1.1; x < halfW - 0.5; x += 2.7) {
      addBox(scene, [0.09, 0.09, depth + 0.1], [x, 6.42, 0], frameSteel);
    }
    const skylightMaterial = new THREE.MeshStandardMaterial({
      color: 0x9bd8c5, metalness: 0.12, roughness: 0.22, transparent: true, opacity: 0.13,
      emissive: 0x1c5947, emissiveIntensity: 0.12, side: THREE.DoubleSide
    });
    for (const x of [-halfW * 0.42, 0, halfW * 0.42]) {
      const skylight = new THREE.Mesh(new THREE.PlaneGeometry(1.15, depth - 0.35), skylightMaterial);
      skylight.rotation.x = -Math.PI / 2;
      skylight.position.set(x, 6.47, 0);
      scene.add(skylight);
    }

    // Raised utility gantry with color-coded pipe supports along the rear service aisle.
    const gantryZ = -halfD + 0.55;
    addBox(scene, [width - 1.2, 0.16, 0.16], [0, 4.45, gantryZ], frameSteel);
    for (let x = -halfW + 1.1; x <= halfW - 1.1; x += 4.2) {
      addBox(scene, [0.13, 4.1, 0.13], [x, 2.4, gantryZ], frameSteel);
      addBox(scene, [0.42, 0.1, 0.42], [x, 0.25, gantryZ], frameHighlight);
    }

    // Yellow-painted production bays, like the reference tabletop factory.
    const markingMaterial = new THREE.LineBasicMaterial({ color: 0xf0c65c, transparent: true, opacity: 0.95 });
    const addFloorOutline = (x: number, z: number, w: number, d: number) => {
      const points = [
        new THREE.Vector3(x-w/2, 0.115, z-d/2), new THREE.Vector3(x+w/2, 0.115, z-d/2),
        new THREE.Vector3(x+w/2, 0.115, z+d/2), new THREE.Vector3(x-w/2, 0.115, z+d/2)
      ];
      const line = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(points), markingMaterial);
      scene.add(line);
    };
    const halfW = width / 2;
    const halfD = depth / 2;

    // Fine airborne dust catches the factory lights without obscuring equipment or labels.
    const dustCount = 84;
    const dustPositions = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i += 1) {
      const seed = i + 1;
      dustPositions[i * 3] = ((seed * 37) % 101) / 101 * width - halfW;
      dustPositions[i * 3 + 1] = 0.7 + ((seed * 19) % 37) / 10;
      dustPositions[i * 3 + 2] = ((seed * 53) % 103) / 103 * depth - halfD;
    }
    const dustGeometry = new THREE.BufferGeometry();
    dustGeometry.setAttribute("position", new THREE.BufferAttribute(dustPositions, 3));
    const dustMaterial = new THREE.PointsMaterial({
      color: 0xb7f4df,
      size: 0.055,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      sizeAttenuation: true
    });
    const dust = new THREE.Points(dustGeometry, dustMaterial);
    dust.name = "subtle-industrial-atmosphere";
    scene.add(dust);

    // Narrow access lane and dashed center markings keep the equipment layout legible.
    const laneMaterial = new THREE.MeshBasicMaterial({ color: 0x34484b, transparent: true, opacity: 0.72 });
    const lane = new THREE.Mesh(new THREE.PlaneGeometry(0.72, depth - 1.1), laneMaterial);
    lane.rotation.x = -Math.PI / 2;
    lane.position.set(0, 0.108, 0);
    scene.add(lane);
    const dashMaterial = new THREE.MeshBasicMaterial({ color: 0xe9c15a });
    for (let z = -halfD + 1; z < halfD - 0.4; z += 1.25) {
      const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.055, 0.55), dashMaterial);
      dash.rotation.x = -Math.PI / 2;
      dash.position.set(0, 0.12, z);
      scene.add(dash);
    }

    const machineGroups: THREE.Group[] = [];
    machines.forEach((machine, index) => {
      const col = index % 4;
      const row = Math.floor(index / 4);
      const x = (col - (Math.min(4, machines.length) - 1) / 2) * 4.35;
      const z = (row - (rows - 1) / 2) * 3.95;
      addFloorOutline(x, z, 3.25, 3.05);
      // Subtle safety hatching at each equipment bay.
      const bayTag = makeLabel(`BAY ${String(index + 1).padStart(2, "0")}`, "#9ad9c6");
      bayTag.scale.set(1.35, 0.34, 1);
      bayTag.position.set(x - 1.05, 0.13, z - 1.28);
      scene.add(bayTag);

      const group = buildMachine(machine, index, new THREE.Vector3(x, 0, z), alertMachines.has(machine.machine));
      scene.add(group);
      machineGroups.push(group);
    });
    machineGroupsRef.current = machineGroups;

    // A marked loading / service apron gives the plant a more believable operational edge.
    const apron = new THREE.Mesh(
      new THREE.PlaneGeometry(Math.min(5.8, width * 0.34), 2.1),
      new THREE.MeshStandardMaterial({ color: 0x33484a, roughness: 0.92, metalness: 0.08 })
    );
    apron.rotation.x = -Math.PI / 2;
    apron.position.set(0, 0.115, halfD - 1.0);
    scene.add(apron);
    const apronStripe = standard(0xd8b45f, 0.18, 0.72);
    for (let x = -2.3; x <= 2.3; x += 0.58) {
      addBox(scene, [0.28, 0.025, 0.07], [x, 0.14, halfD - 1.0], apronStripe);
    }

    // Visible utility infrastructure: storage tanks and an electrical transformer sit around the perimeter.
    const tankSteel = standard(0x9db6b8, 0.58, 0.28);
    const tankDark = standard(0x425b60, 0.62, 0.34);
    const waterTankX = -halfW + 1.15;
    const waterTankZ = -halfD + 1.15;
    addCylinder(scene, 0.62, 0.62, 1.42, [waterTankX, 0.92, waterTankZ], tankSteel, 32);
    addCylinder(scene, 0.62, 0.62, 0.10, [waterTankX, 1.66, waterTankZ], standard(0x55a9d4, 0.35, 0.22), 32);
    addCylinder(scene, 0.68, 0.68, 0.08, [waterTankX, 0.22, waterTankZ], tankDark, 32);
    addCylinder(scene, 0.18, 0.18, 0.16, [waterTankX, 1.78, waterTankZ], tankDark, 20);

    const fuelX = halfW - 1.15;
    const fuelZ = halfD - 1.05;
    addBox(scene, [1.25, 0.16, 0.92], [fuelX, 0.22, fuelZ], tankDark);
    addCylinder(scene, 0.48, 0.48, 1.55, [fuelX, 0.86, fuelZ], standard(0xc18b2e, 0.58, 0.3), 28, [0, 0, Math.PI / 2]);
    addCylinder(scene, 0.48, 0.48, 0.08, [fuelX + 0.79, 0.86, fuelZ], standard(0xe4b64d, 0.55, 0.24), 28, [0, 0, Math.PI / 2]);
    for (const x of [fuelX - 0.42, fuelX + 0.42]) addBox(scene, [0.16, 0.42, 0.78], [x, 0.38, fuelZ], tankDark);

    const transformerX = halfW - 1.1;
    const transformerZ = -halfD + 1.1;
    addBox(scene, [1.05, 1.12, 0.92], [transformerX, 0.72, transformerZ], standard(0x71878b, 0.72, 0.36));
    for (let y = 0.35; y <= 1.1; y += 0.16) {
      addBox(scene, [0.72, 0.045, 0.98], [transformerX, y, transformerZ], standard(0x344b50, 0.62, 0.4));
    }
    addBox(scene, [0.38, 0.28, 0.08], [transformerX, 0.88, transformerZ + 0.5], standard(0x24383d, 0.45, 0.35));

    // Exposed color-coded service pipes run along the slab and branch toward the plant bays.
    const pipeY = 0.31;
    addPipe(scene, [
      new THREE.Vector3(-halfW + 1.5, pipeY, -halfD + 0.7),
      new THREE.Vector3(-halfW + 1.5, pipeY, halfD - 0.7),
      new THREE.Vector3(0, pipeY, halfD - 0.7),
      new THREE.Vector3(halfW - 1.5, pipeY, halfD - 0.7)
    ], palette.amber, 0.065);
    addPipe(scene, [
      new THREE.Vector3(-halfW + 1.5, pipeY + 0.08, -halfD + 0.7),
      new THREE.Vector3(0, pipeY + 0.08, -halfD + 0.7),
      new THREE.Vector3(halfW - 1.5, pipeY + 0.08, -halfD + 0.7)
    ], palette.cyan, 0.055);
    addPipe(scene, [
      new THREE.Vector3(-halfW + 1.5, pipeY + 0.04, 0),
      new THREE.Vector3(halfW - 1.5, pipeY + 0.04, 0)
    ], palette.teal, 0.045);

    // Frame the complete slab for wide and multi-row datasets.
    const framingDistance = Math.max(width, depth) * 0.92;
    camera.position.set(framingDistance, framingDistance * 0.78, framingDistance * 1.02);
    controls.target.set(0, 0.62, 0);
    controls.update();

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let pointerDown: { x: number; y: number } | null = null;
    const onPointerDown = (event: PointerEvent) => { pointerDown = { x: event.clientX, y: event.clientY }; };
    const onPointerUp = (event: PointerEvent) => {
      if (!pointerDown || Math.hypot(event.clientX - pointerDown.x, event.clientY - pointerDown.y) > 5) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(machineGroups, true);
      if (hits.length) {
        let object: THREE.Object3D | null = hits[0].object;
        while (object && object.userData.machineIndex === undefined) object = object.parent;
        if (object) setSelected(Number(object.userData.machineIndex));
      }
      pointerDown = null;
    };
    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointerup", onPointerUp);

    let frame = 0;
    const clock = new THREE.Clock();
    const animate = () => {
      frame = window.requestAnimationFrame(animate);
      const elapsed = clock.getElapsedTime();
      // Move the emerald accent light along the floor, creating a slow, calm scan.
      emeraldSweep.position.x = Math.sin(elapsed * 0.16) * halfW * 0.72;
      emeraldSweep.position.z = Math.cos(elapsed * 0.12) * halfD * 0.42;
      dust.rotation.y = elapsed * 0.004;
      const dustAttribute = dust.geometry.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 0; i < dustCount; i += 1) {
        const baseY = 0.7 + (((i + 1) * 19) % 37) / 10;
        dustAttribute.array[i * 3 + 1] = baseY + Math.sin(elapsed * 0.55 + i * 0.7) * 0.16;
      }
      dustAttribute.needsUpdate = true;

      machineGroups.forEach((group, index) => {
        group.traverse(object => {
          if (object.userData.isStatusBeacon && object instanceof THREE.Mesh) {
            const pulse = 0.82 + Math.sin(elapsed * 2.8 + index * 0.7) * 0.18;
            object.scale.setScalar(pulse);
            const material = object.material as THREE.MeshStandardMaterial;
            material.emissiveIntensity = 0.85 + pulse * 0.65;
          }
        });
      });
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const resize = new ResizeObserver(() => {
      if (!host.clientWidth || !host.clientHeight) return;
      camera.aspect = host.clientWidth / host.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(host.clientWidth, host.clientHeight);
    });
    resize.observe(host);

    return () => {
      window.cancelAnimationFrame(frame);
      resize.disconnect();
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      controls.dispose();
      scene.traverse(object => {
        if (!(object instanceof THREE.Mesh) && !(object instanceof THREE.Sprite) && !(object instanceof THREE.Line) && !(object instanceof THREE.Points)) return;
        if (object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.Points) object.geometry.dispose();
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach(material => {
          const map = (material as THREE.Material & { map?: THREE.Texture }).map;
          map?.dispose();
          material.dispose();
        });
      });
      renderer.dispose();
      if (renderer.domElement.parentElement === host) host.removeChild(renderer.domElement);
      machineGroupsRef.current = [];
      sceneRef.current = null;
      cameraRef.current = null;
      controlsRef.current = null;
    };
  }, [machines, alerts, alertMachines]);

  useEffect(() => {
    machineGroupsRef.current.forEach((group, index) => {
      const isSelected = index === selected;
      group.scale.setScalar(isSelected ? 1.07 : 1);
      group.traverse(object => {
        if (!(object instanceof THREE.Mesh)) return;
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach(material => {
          if (material instanceof THREE.MeshStandardMaterial) {
            material.emissive.set(isSelected ? 0x0c5949 : 0x000000);
            material.emissiveIntensity = isSelected ? 0.35 : 0;
          }
        });
      });
    });
  }, [selected]);

  const setCameraView = (view: "iso" | "top" | "front") => {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!camera || !controls) return;
    const target = controls.target.clone();
    const positions = {
      iso: new THREE.Vector3(14, 13, 17),
      top: new THREE.Vector3(0, 25, 0.01),
      front: new THREE.Vector3(0, 7, 23)
    };
    camera.position.copy(target.clone().add(positions[view]));
    controls.update();
    setViewLabel(view === "iso" ? "ISOMETRIC" : view.toUpperCase());
  };

  const resetCamera = () => {
    setCameraView("iso");
    controlsRef.current?.target.set(0, 0.62, 0);
  };

  const focusAsset = (index = selected) => {
    const group = machineGroupsRef.current[index];
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!group || !camera || !controls) return;
    const target = group.position.clone().add(new THREE.Vector3(0, 1.1, 0));
    const direction = camera.position.clone().sub(controls.target).normalize();
    controls.target.copy(target);
    camera.position.copy(target.clone().add(direction.multiplyScalar(10)));
    controls.update();
    setSelected(index);
  };

  const selectRelative = (offset: number) => {
    if (!machines.length) return;
    const next = (selected + offset + machines.length) % machines.length;
    setSelected(next);
    focusAsset(next);
  };

  return (
    <section className="nx-twin-panel nx-twin-real3d">
      <style>{`
        .nx-twin-real3d .nx-twin-heading{display:flex;justify-content:space-between;gap:18px;align-items:flex-start}
        .nx-twin-real3d .nx-twin-heading h2{margin:8px 0 5px}
        .nx-twin-real3d .nx-twin-heading p{margin:0;max-width:650px;color:#52675d;font-size:13px}
        .nx-twin-real3d .nx-twin-eyebrow{display:flex;align-items:center;gap:8px;color:#64d7b1;font-size:10px;font-weight:800;letter-spacing:1.4px}
        .nx-twin-real3d .nx-twin-eyebrow span{width:7px;height:7px;border-radius:50%;background:#53d5a8;box-shadow:0 0 12px #53d5a8}
        .nx-twin-real3d .nx-twin-status{display:flex;align-items:center;gap:7px;padding:8px 11px;border:1px solid #2a75624d;border-radius:9px;background:#0d302a;color:#75dfbd;font-size:10px;font-weight:800;white-space:nowrap}
        .nx-twin-real3d .nx-twin-metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:18px 0}
        .nx-twin-real3d .nx-twin-metrics>div{display:grid;grid-template-columns:22px 1fr;gap:2px 8px;padding:13px;border:1px solid #d4e1da;border-radius:12px;background:linear-gradient(145deg,#fbfdfb,#f0f6f2);box-shadow:0 8px 22px rgba(22,54,39,.055),inset 0 1px 0 #fff}
        .nx-twin-real3d .nx-twin-metrics svg{grid-row:span 2;color:#5ed0ae}
        .nx-twin-real3d .nx-twin-metrics span{font-size:10px;color:#52675d;font-weight:750}
        .nx-twin-real3d .nx-twin-metrics b{font-size:clamp(16px,1.25vw,19px);color:#102b23;font-weight:850;letter-spacing:.1px;font-variant-numeric:tabular-nums lining-nums;font-feature-settings:"tnum" 1;text-shadow:none;overflow-wrap:anywhere}
        .nx-twin-real3d .nx-twin-resource-list b,.nx-twin-real3d .nx-twin-resource-list strong{color:#102b23!important;font-weight:850;text-shadow:none}
        .nx-twin-real3d .nx-twin-workspace{display:grid;grid-template-columns:minmax(0,1fr) 280px;gap:13px}
        .nx-twin-real3d .nx-twin-canvas{min-width:0;overflow:hidden;border:1px solid rgba(94,190,165,.22);border-radius:16px;background:#09191d}
        .nx-twin-real3d .nx-twin-canvas-top{display:flex;justify-content:space-between;gap:12px;padding:12px 15px;border-bottom:1px solid #ffffff12;color:#9ac7bb;font-size:9px;font-weight:800;letter-spacing:1px}
        .nx-twin-real3d .nx-twin-canvas-top span:first-child{display:flex;align-items:center;gap:7px}
        .nx-twin-real3d .nx-twin-canvas-top span:last-child{color:#6e9290}
        .nx-twin-real3d .nx-twin-scene{height:570px;position:relative;overflow:hidden;background:radial-gradient(ellipse at 50% 42%,#294b45 0%,#142b2b 52%,#08191c 100%)}
        .nx-twin-real3d .nx-twin-canvas{box-shadow:0 22px 60px rgba(0,0,0,.18),inset 0 1px 0 #ffffff0b}
        .nx-twin-real3d .nx-twin-scene:after{content:"";position:absolute;inset:0;pointer-events:none;background:linear-gradient(180deg,rgba(3,14,17,.04),transparent 58%,rgba(3,14,17,.22))}
        .nx-twin-real3d .nx-twin-scene-tools{box-shadow:0 12px 35px #0005}
        .nx-twin-real3d .nx-twin-hint{box-shadow:0 8px 25px #0004}
        .nx-twin-real3d .nx-twin-scene-tools{position:absolute;z-index:2;top:13px;right:13px;display:flex;gap:5px;padding:5px;border:1px solid #7ac7ae30;border-radius:11px;background:#071b1dcc;backdrop-filter:blur(12px)}
        .nx-twin-real3d .nx-twin-scene-tools button{display:flex;align-items:center;gap:5px;padding:7px 9px;border:1px solid transparent;border-radius:7px;background:transparent;color:#c6e6dc;font-size:10px;cursor:pointer}
        .nx-twin-real3d .nx-twin-scene-tools button:hover,.nx-twin-real3d .nx-twin-scene-tools button.active{border-color:#5bd3ae55;background:#1a5146;color:#fff}
        .nx-twin-real3d .nx-twin-hint{position:absolute;z-index:2;bottom:13px;left:14px;padding:7px 10px;border:1px solid #ffffff18;border-radius:8px;background:#071b1dcc;color:#8fb7ae;font-size:10px;pointer-events:none}
        .nx-twin-real3d .nx-twin-inspector{padding:16px;border:1px solid #d4e1da;border-radius:14px;background:linear-gradient(155deg,#fbfdfb,#f1f6f2);box-shadow:0 12px 30px rgba(22,54,39,.055);color:#102b23;color-scheme:light}
        .nx-twin-real3d .nx-twin-inspector-top{display:flex;justify-content:space-between;align-items:center;gap:8px;color:#52675d;font-size:9px;font-weight:850;letter-spacing:1px}
        .nx-twin-real3d .nx-twin-inspector-top span:last-child{padding:5px 7px;border-radius:6px;background:#174c3d;color:#83e2bd;font-size:8px}
        .nx-twin-real3d .nx-twin-inspector-top span:last-child.has-alert{background:#50371b;color:#ffd18a}
        .nx-twin-real3d .nx-twin-asset-title{display:flex;gap:11px;align-items:center;margin:22px 0}
        .nx-twin-real3d .nx-twin-asset-title>span{display:grid;place-items:center;width:42px;height:42px;border:1px solid #4bb99844;border-radius:11px;background:#143b34;color:#75dfbd}
        .nx-twin-real3d .nx-twin-asset-title h3{margin:0 0 4px;color:#102b23;font-size:15px;font-weight:800}
        .nx-twin-real3d .nx-twin-asset-title p{margin:0;color:#52675d;font-size:11px}
        .nx-twin-real3d .nx-twin-asset-actions{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:-8px 0 12px}
        .nx-twin-real3d .nx-twin-asset-actions button{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:30px;padding:6px 9px;border:1px solid var(--border-color,rgba(130,160,160,.2));border-radius:8px;background:var(--surface-primary,rgba(255,255,255,.035));color:var(--text-primary,#dcebe6);font-size:10px;cursor:pointer;transition:background .18s,border-color .18s,transform .18s}
        .nx-twin-real3d .nx-twin-asset-actions button:hover{border-color:#55c6a4;background:#16483d;transform:translateY(-1px)}
        .nx-twin-real3d .nx-twin-asset-actions>div{display:flex;gap:5px}
        .nx-twin-real3d .nx-twin-asset-actions>div button{width:30px;padding:5px}
        .nx-twin-real3d .nx-twin-resource-list{display:grid;gap:0}
        .nx-twin-real3d .nx-twin-resource-list>div{display:flex;justify-content:space-between;gap:8px;padding:13px 0;border-bottom:1px solid var(--border-color,rgba(130,160,160,.13))}
        .nx-twin-real3d .nx-twin-resource-list span{display:flex;align-items:center;gap:7px;color:#52675d;font-size:11px;font-weight:650}
        .nx-twin-real3d .nx-twin-resource-list span svg{color:#5ed0ae}
        .nx-twin-real3d .nx-twin-resource-list b{color:#102b23;font-size:12px;font-weight:850;font-variant-numeric:tabular-nums lining-nums;text-align:right;overflow-wrap:anywhere}
        .nx-twin-real3d .nx-twin-share{margin-top:20px}
        .nx-twin-real3d .nx-twin-share>span{color:#52675d;font-size:10px;font-weight:650}
        .nx-twin-real3d .nx-twin-share>b{float:right;color:#72dcb9;font-size:11px}
        .nx-twin-real3d .nx-twin-share>div{height:6px;margin-top:9px;overflow:hidden;border-radius:9px;background:#27403e}
        .nx-twin-real3d .nx-twin-share i{display:block;height:100%;border-radius:9px;background:linear-gradient(90deg,#269d7c,#8ce2bd)}
        .nx-twin-real3d .nx-twin-note{margin-top:20px;padding:10px;border:1px solid #e4d5ae;border-radius:9px;background:#fff9e9;color:#5c4a27;font-size:10px;line-height:1.6}
        .nx-twin-real3d .nx-twin-empty{display:grid;place-items:center;min-height:220px;color:var(--text-secondary,#93a6a6);font-size:12px}
        @media(max-width:900px){.nx-twin-real3d .nx-twin-workspace{grid-template-columns:1fr}.nx-twin-real3d .nx-twin-inspector{display:grid;grid-template-columns:1fr 1fr;gap:0 20px}.nx-twin-real3d .nx-twin-inspector-top,.nx-twin-real3d .nx-twin-asset-title{grid-column:1/-1}.nx-twin-real3d .nx-twin-note{grid-column:1/-1}}
        @media(max-width:620px){.nx-twin-real3d .nx-twin-heading{flex-direction:column}.nx-twin-real3d .nx-twin-metrics{grid-template-columns:1fr}.nx-twin-real3d .nx-twin-scene{height:390px}.nx-twin-real3d .nx-twin-scene-tools{left:8px;right:8px;top:8px;justify-content:center}.nx-twin-real3d .nx-twin-scene-tools button{padding:6px;font-size:9px}.nx-twin-real3d .nx-twin-canvas-top span:last-child{display:none}.nx-twin-real3d .nx-twin-inspector{display:block}}
        @media(prefers-reduced-motion:reduce){.nx-twin-real3d *{scroll-behavior:auto!important}}
      `}</style>

      <div className="nx-twin-heading">
        <div>
          <span className="nx-twin-eyebrow"><span/> LIVE INDUSTRIAL DIGITAL TWIN</span>
          <h2>Industrial digital twin</h2>
          <p>Explore a layered 3D production environment with marked equipment bays, utility routes and live resource context. Orbit, zoom and select any asset to inspect its operational footprint.</p>
        </div>
        <div className="nx-twin-status"><Activity size={14}/> LIVE DATA · INTERACTIVE 3D</div>
      </div>

      <div className="nx-twin-metrics">
        <div><Zap size={16}/><span>Mapped electricity</span><b>{compact(totalElectricity, "kWh")}</b></div>
        <div><Waves size={16}/><span>Mapped water</span><b>{compact(totalWater, "L")}</b></div>
        <div><Flame size={16}/><span>Mapped fuel</span><b>{compact(totalFuel, "kg")}</b></div>
      </div>

      <div className="nx-twin-workspace">
        <div className="nx-twin-canvas">
          <div className="nx-twin-canvas-top">
            <span><Rotate3D size={14}/> INTERACTIVE 3D PLANT FLOOR</span>
            <span>{viewLabel} VIEW · ILLUSTRATIVE LAYOUT</span>
          </div>
          <div className="nx-twin-scene" ref={mountRef} role="img" aria-label="Interactive three-dimensional factory model. Drag to orbit, scroll to zoom, and click a machine to inspect it.">
            <div className="nx-twin-scene-tools">
              <button type="button" className={viewLabel === "ISOMETRIC" ? "active" : ""} onClick={() => setCameraView("iso")}><Box size={12}/> ISO</button>
              <button type="button" className={viewLabel === "TOP" ? "active" : ""} onClick={() => setCameraView("top")}>TOP</button>
              <button type="button" className={viewLabel === "FRONT" ? "active" : ""} onClick={() => setCameraView("front")}>FRONT</button>
              <button type="button" onClick={resetCamera} aria-label="Reset camera"><RotateCcw size={13}/></button>
            </div>
            <div className="nx-twin-hint"><Maximize2 size={11} style={{display:"inline",verticalAlign:"-2px",marginRight:5}}/> Drag to orbit · Scroll to zoom · Select an asset · Gold = active signal</div>
          </div>
        </div>

        <aside className="nx-twin-inspector">
          {active ? <>
            <div className="nx-twin-inspector-top">
              <span>SELECTED ASSET / #{String(selected + 1).padStart(2, "0")}</span>
              <span className={alertMachines.has(active.machine) ? "has-alert" : ""}>{alertMachines.has(active.machine) ? "ACTIVE SIGNAL" : "NO ACTIVE SIGNAL"}</span>
            </div>
            <div className="nx-twin-asset-title">
              <span><Factory size={18}/></span>
              <div><h3>{active.machine}</h3><p>{active.department || "Production"}</p></div>
            </div>
            <div className="nx-twin-asset-actions">
              <button type="button" onClick={() => focusAsset()}><Crosshair size={13}/> Focus asset</button>
              <div>
                <button type="button" aria-label="Previous asset" onClick={() => selectRelative(-1)}><ChevronLeft size={15}/></button>
                <button type="button" aria-label="Next asset" onClick={() => selectRelative(1)}><ChevronRight size={15}/></button>
              </div>
            </div>
            <div className="nx-twin-resource-list">
              <div><span><Zap size={14}/> Electricity</span><b>{compact(active.electricity_kwh, "kWh")}</b></div>
              <div><span><Waves size={14}/> Water</span><b>{compact(active.water_liters, "L")}</b></div>
              <div><span><Flame size={14}/> Fuel</span><b>{compact(active.fuel_kg, "kg")}</b></div>
              <div><span><Gauge size={14}/> Production</span><b>{compact(active.production_output, "units")}</b></div>
            </div>
            <div className="nx-twin-share">
              <span>Electricity share of plant</span>
              <b>{totalElectricity > 0 ? (active.electricity_kwh / totalElectricity * 100).toFixed(1) : "0.0"}%</b>
              <div><i style={{width:`${totalElectricity > 0 ? active.electricity_kwh / totalElectricity * 100 : 0}%`}}/></div>
            </div>
            <div className="nx-twin-note">
              <AlertTriangle size={12} style={{display:"inline",verticalAlign:"-2px",marginRight:5}}/>
              Geometry and placement are a prototype, not surveyed CAD data. Metrics are linked to the active dataset; machine positions are illustrative.
            </div>
          </> : <div className="nx-twin-empty"><div><Factory size={28}/><p>Load factory data to populate the 3D plant.</p></div></div>}
        </aside>
      </div>
    </section>
  );
}
