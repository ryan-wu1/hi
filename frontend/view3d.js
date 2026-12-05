/* 3D zone view (Three.js). Zone blocks are extruded from the same zone polygons,
   height and colour set by Green Index. A bus and a bike rack sit on your zone.
   If the team exports a CAD model to frontend/models/bike_rack.glb it is loaded instead. */
import * as THREE from "three";
import {OrbitControls} from "three/addons/controls/OrbitControls.js";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";

const GREENS = ["#edf8e9","#c7e9c0","#a1d99b","#74c476","#41ab5d","#238b45","#005a32"];
const giColor = gi => GREENS[Math.min(6, Math.floor(gi / 100 * 6.999))];
let current;

export function render(el, gj, myZone) {
  if (current) current.dispose();
  el.innerHTML = "";
  const W = el.clientWidth, H = el.clientHeight;
  const renderer = new THREE.WebGLRenderer({antialias: true});
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(W, H);
  renderer.shadowMap.enabled = true;
  el.appendChild(renderer.domElement);
  const scene = new THREE.Scene(); scene.background = new THREE.Color("#eaf3ec");
  const camera = new THREE.PerspectiveCamera(45, W / H, 0.1, 1000); camera.position.set(-10, 38, 42);
  const controls = new OrbitControls(camera, renderer.domElement); controls.enableDamping = true; controls.autoRotate = true; controls.autoRotateSpeed = 0.6;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x88aa88, 1.1));
  const sun = new THREE.DirectionalLight(0xffffff, 1.4); sun.position.set(30, 60, 20); sun.castShadow = true;
  Object.assign(sun.shadow.camera, {left: -60, right: 60, top: 60, bottom: -60}); sun.shadow.mapSize.set(2048, 2048);
  scene.add(sun);

  // project lon/lat to a local plane (1 unit ~ 250 m)
  const all = gj.features.flatMap(f => f.geometry.coordinates[0]);
  const cx = all.reduce((a, p) => a + p[0], 0) / all.length, cy = all.reduce((a, p) => a + p[1], 0) / all.length;
  const kx = 111320 * Math.cos(cy * Math.PI / 180) / 250, ky = 110540 / 250;
  const P = ([x, y]) => new THREE.Vector2((x - cx) * kx, (y - cy) * ky);

  const ground = new THREE.Mesh(new THREE.CircleGeometry(90, 64), new THREE.MeshStandardMaterial({color: "#dfe9e1"}));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.05; ground.receiveShadow = true; scene.add(ground);
  if (gj.shoreline && gj.shoreline.length) {  // Lake Ontario: from the shoreline out to the south-east
    const sh = gj.shoreline.map(P), a = sh[0], b = sh[sh.length - 1];
    const lakeShape = new THREE.Shape([...sh, new THREE.Vector2(b.x + 60, b.y - 60), new THREE.Vector2(a.x + 20, a.y - 90), new THREE.Vector2(a.x - 40, a.y - 30)]);
    const lake = new THREE.Mesh(new THREE.ShapeGeometry(lakeShape), new THREE.MeshStandardMaterial({color: "#8fc1e3", roughness: .3}));
    lake.rotation.x = -Math.PI / 2; lake.position.y = 0.01; lake.receiveShadow = true; scene.add(lake);
  }

  let myTop = null;
  for (const f of gj.features) {
    const p = f.properties, ring = f.geometry.coordinates[0].map(P);
    const shape = new THREE.Shape(ring);
    const h = 1 + p.green_index / 100 * 10;
    const geo = new THREE.ExtrudeGeometry(shape, {depth: h, bevelEnabled: false});
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({color: giColor(p.green_index), roughness: .8}));
    mesh.castShadow = mesh.receiveShadow = true; scene.add(mesh);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({color: p.id === myZone ? "#0b3d22" : "#ffffff", linewidth: 2}));
    scene.add(edges);
    const c = ring.reduce((a, v) => a.add(v), new THREE.Vector2()).divideScalar(ring.length);
    const label = makeLabel(`Zone ${p.id} · ${Math.round(p.green_index)}`, p.id === myZone);
    label.position.set(c.x, h + 3, -c.y); scene.add(label);
    if (p.id === myZone) myTop = new THREE.Vector3(c.x, h, -c.y);
  }
  if (myTop) {
    const bus = makeBus(); bus.position.copy(myTop).add(new THREE.Vector3(-3, 0, 1)); scene.add(bus);
    const rackSpot = myTop.clone().add(new THREE.Vector3(3, 0, 0));
    new GLTFLoader().load("models/bike_rack.glb", g => { g.scene.position.copy(rackSpot); g.scene.scale.setScalar(1.5); scene.add(g.scene); },
      undefined, () => { const r = makeBikeRack(); r.position.copy(rackSpot); scene.add(r); });
    controls.target.copy(myTop);
  }

  let raf;
  const loop = () => { raf = requestAnimationFrame(loop); controls.update(); renderer.render(scene, camera); };
  loop();
  const ro = new ResizeObserver(() => { const w = el.clientWidth, h = el.clientHeight; renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); });
  ro.observe(el);
  renderer.domElement.addEventListener("pointerdown", () => controls.autoRotate = false);
  current = {dispose() { cancelAnimationFrame(raf); ro.disconnect(); renderer.dispose(); }};
}

function makeLabel(text, strong) {
  const c = document.createElement("canvas"); c.width = 256; c.height = 64;
  const g = c.getContext("2d"); g.fillStyle = strong ? "#0b3d22" : "rgba(255,255,255,.92)";
  g.beginPath(); g.roundRect(4, 8, 248, 48, 14); g.fill();
  g.fillStyle = strong ? "#fff" : "#1b2620"; g.font = "bold 28px system-ui"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(text, 128, 33);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({map: new THREE.CanvasTexture(c), depthTest: false}));
  s.scale.set(strong ? 14 : 11, strong ? 3.5 : 2.75, 1); return s;
}

function makeBus() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.5, 1.5), new THREE.MeshStandardMaterial({color: "#1f6fb2"}));
  body.position.y = 1.05; body.castShadow = true; g.add(body);
  const win = new THREE.Mesh(new THREE.BoxGeometry(3.6, .5, 1.52), new THREE.MeshStandardMaterial({color: "#cfe8ff", emissive: "#335"}));
  win.position.y = 1.35; g.add(win);
  const wheelGeo = new THREE.CylinderGeometry(.35, .35, 1.6, 16); wheelGeo.rotateX(Math.PI / 2);
  for (const x of [-1.3, 1.3]) { const w = new THREE.Mesh(wheelGeo, new THREE.MeshStandardMaterial({color: "#222"})); w.position.set(x, .35, 0); g.add(w); }
  return g;
}

function makeBikeRack() {
  // a simple inverted-U "hoop" rack: 3 hoops on a base rail
  const g = new THREE.Group(), steel = new THREE.MeshStandardMaterial({color: "#9aa3a8", metalness: .8, roughness: .3});
  const base = new THREE.Mesh(new THREE.BoxGeometry(3.4, .12, .3), steel); base.position.y = .06; g.add(base);
  for (const x of [-1.1, 0, 1.1]) {
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(.5, .07, 10, 24, Math.PI), steel);
    hoop.rotation.y = Math.PI / 2; hoop.position.set(x, .9, 0); g.add(hoop);
    for (const z of [-.5, .5]) { const leg = new THREE.Mesh(new THREE.CylinderGeometry(.07, .07, .9, 10), steel); leg.position.set(x, .45, z); g.add(leg); }
  }
  g.traverse(o => o.castShadow = true);
  return g;
}
