import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { CSS2DRenderer, CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";
import { JOURNEY, LINES, LINE_ORDER, STATIONS, onLine, type LineId, type Station } from "./career";

// Imperative Three.js scene for the 3D city. React talks to it through CityApi.

export interface CityApi {
  setFocus(line: LineId | null): void;
  select(id: string | null): void;
  flyToLine(line: LineId): void;
  flyToStation(id: string): void;
  overview(): void;
  zoom(factor: number): void;
  /** scroll journey: -1 = overview, 0..JOURNEY.length-1 = at that project (fractions travel between) */
  setJourney(progress: number): void;
  /** true: the visitor cannot orbit or zoom (phones, where the journey is the only camera) */
  setLocked(locked: boolean): void;
  setRightInset(px: number): void;
  dispose(): void;
}

interface Options {
  onSelect(id: string): void;
  reducedMotion: boolean;
}

const S = 38;
const W = (x: number, y: number, h = 0) => new THREE.Vector3((x - 760) / S, h, (y - 880) / S);
const TRACK_H = 3.1; // the metro runs high on a viaduct, like a real city metro
const AI_H = 4.3; // the AI Express on a higher second tier
const TOWER_K = 1.55, TOWER_ADD = 2.3; // project towers are scaled up so they rise above the tracks
const OFF = 1.15;
const OFFSET: Record<Station["side"], [number, number]> = {
  up: [0, -OFF],
  down: [0, OFF],
  left: [-OFF, 0],
  right: [OFF, 0],
};

const OVERVIEW = {
  target: new THREE.Vector3(-2.2, 0, -3.2),
  dir: new THREE.Vector3(7, 37, 35.2).normalize(),
  dist: 55,
};
const FOCUS_DIR = new THREE.Vector3(0.22, 0.95, 0.85).normalize();
// the journey camera rides the track like a chase camera: behind and above the train's position, looking ahead
const RIDE_BACK = 10; // behind the current point on the track
const RIDE_H = 15; // camera height
const RIDE_AHEAD = 5; // the camera looks at the ground this far ahead, which puts the current stop mid-screen
const TICKET_W = 500; // the ticket card's width (plus its margin) on the left of the stage

export function createCity(host: HTMLElement, opts: Options): CityApi {
  const disposables: { dispose(): void }[] = [];
  const track = <T extends { dispose(): void }>(x: T) => (disposables.push(x), x);

  // ------------------------------------------------------------ renderer
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  const phone = window.innerWidth < 1000;
  // phones: a lower render resolution keeps the frame rate up and the battery cooler
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, phone ? 1.5 : 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.style.display = "block";
  host.appendChild(renderer.domElement);

  const labelRenderer = new CSS2DRenderer();
  Object.assign(labelRenderer.domElement.style, { position: "absolute", inset: "0", pointerEvents: "none" });
  host.appendChild(labelRenderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog("#EFEADF", 62, 150); // the endless land fades into the page colour

  const camera = new THREE.PerspectiveCamera(34, 1, 0.4, 420) /* near plane: close views without clipping, still enough depth precision */;
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.enableZoom = true; // touch pinch zooms; a mouse wheel only zooms with ctrl/cmd (see onWheel)
  controls.zoomToCursor = true;
  controls.zoomSpeed = 1.2;
  controls.maxPolarAngle = Math.PI * 0.485; // tilt almost to the horizon, for street-level views
  controls.minDistance = 3.5;
  controls.maxDistance = OVERVIEW.dist * 1.05; // no further out than just past the overview
  // Touch, decided by the browser per gesture (works whatever the device said at load time):
  // a vertical swipe scrolls the page, which rides the journey; a sideways drag orbits; pinch zooms.
  // OrbitControls sets touch-action: none inline; clear it so the stylesheet decides (pan-y, or none while the
  // page handles touch rides itself). Mice are unaffected.
  renderer.domElement.style.touchAction = "";
  controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };

  scene.add(new THREE.HemisphereLight("#FFFFFF", "#D9D2C2", 1.6));
  const sun = new THREE.DirectionalLight("#FFF6E8", 2.2);
  sun.position.set(-18, 34, 16);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 20, bottom: -20, near: 1, far: 90 });
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.02;
  scene.add(sun);

  const mat = (color: THREE.ColorRepresentation, extra: THREE.MeshStandardMaterialParameters = {}) =>
    track(new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...extra }));
  const geo = <G extends THREE.BufferGeometry>(g: G) => track(g);

  // ------------------------------------------------------------ backdrop: sky, sun glow, hills, clouds, birds
  const HAZE = new THREE.Color("#EFEADF"); // the fog colour: land, hills and sky all meet in it
  const SUN_DIR = new THREE.Vector3(-0.42, 0.13, -1).normalize(); // low over the far horizon
  const skyDome = new THREE.Mesh(
    geo(new THREE.SphereGeometry(360, 48, 24)),
    track(
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: { uHaze: { value: HAZE }, uTop: { value: new THREE.Color("#93BEE3") }, uSun: { value: SUN_DIR } },
        vertexShader: /* glsl */ `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uHaze; uniform vec3 uTop; uniform vec3 uSun;
          varying vec3 vDir;
          void main() {
            vec3 d = normalize(vDir);
            vec3 col = mix(uHaze, uTop, smoothstep(0.0, 0.22, d.y));
            float s = max(dot(d, uSun), 0.0);
            // warm glow around the sun, a bright disc, and soft rays fanning out near the horizon
            col = mix(col, vec3(1.0, 0.93, 0.78), pow(s, 6.0) * 0.55);
            col += vec3(1.0, 0.86, 0.6) * pow(s, 40.0) * 0.35;
            col = mix(col, vec3(1.0, 0.99, 0.95), smoothstep(0.9993, 0.9997, s));
            vec3 side = normalize(cross(uSun, vec3(0.0, 1.0, 0.0)));
            vec3 up = normalize(cross(side, uSun));
            float ang = atan(dot(d, up), dot(d, side));
            float rays = pow(0.5 + 0.5 * sin(ang * 22.0) * sin(ang * 9.0 + 1.3), 3.0);
            col += vec3(1.0, 0.92, 0.75) * rays * pow(s, 14.0) * 0.18;
            gl_FragColor = vec4(col, 1.0);
            #include <colorspace_fragment>
          }`,
      }),
    ),
  );
  skyDome.renderOrder = -1;
  scene.add(skyDome);

  // two rings of hills on the horizon: greener and nearer, bluer and further; their feet dissolve in the haze
  {
    const ridge = (r: number, h0: number, h1: number, top: string, seedR: number, segs = 240) => {
      const pos: number[] = [], col: number[] = [];
      const cTop = new THREE.Color(top);
      let ph = seedR;
      const height = (a: number) =>
        h0 + (h1 - h0) * (0.5 + 0.28 * Math.sin(a * 3 + ph) + 0.16 * Math.sin(a * 7.3 + ph * 2.1) + 0.08 * Math.sin(a * 17.1 + ph * 0.7));
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const x = Math.cos(a) * r, z = Math.sin(a) * r;
        pos.push(x, -2, z, x, height(a), z);
        col.push(HAZE.r, HAZE.g, HAZE.b, cTop.r, cTop.g, cTop.b);
      }
      ph += 1;
      const idx: number[] = [];
      for (let i = 0; i < segs; i++) {
        const a = i * 2;
        idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(idx);
      const m = new THREE.Mesh(geo(g), track(new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide })));
      m.renderOrder = -1;
      scene.add(m);
    };
    ridge(300, 16, 46, "#B9C9D6", 0.4); // far, blue
    ridge(230, 6, 24, "#A9C29F", 2.2); // near, green
  }

  // clouds: puffy low-poly clusters drifting slowly, away from the metro so they never hide it
  const clouds: { g: THREE.Group; v: number; shadow: THREE.Mesh; x0: number; low: boolean; size: number; mats: THREE.SpriteMaterial[] }[] = [];
  {
    // soft puff textures: many overlapping blurred blobs with a little grain, like a lump of dense mist
    const puffTex = (seedP: number) => {
      const c = document.createElement("canvas");
      c.width = c.height = 256;
      const g2 = c.getContext("2d")!;
      let ps = seedP;
      const pr = () => (ps = (ps * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < 46; i++) {
        const a = pr() * Math.PI * 2, d = Math.pow(pr(), 0.7) * 70;
        const x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d * 0.8;
        const r = 26 + pr() * 46 * (1 - d / 110);
        const grad = g2.createRadialGradient(x, y, 0, x, y, r);
        grad.addColorStop(0, "rgba(255,255,255,.34)");
        grad.addColorStop(0.55, "rgba(255,255,255,.16)");
        grad.addColorStop(1, "rgba(255,255,255,0)");
        g2.fillStyle = grad;
        g2.fillRect(0, 0, 256, 256);
      }
      // wispy grain so the edges read as vapour, not a smooth disc
      const img = g2.getImageData(0, 0, 256, 256);
      for (let i = 3; i < img.data.length; i += 4) img.data[i] *= 0.82 + pr() * 0.18;
      g2.putImageData(img, 0, 0);
      const t = track(new THREE.CanvasTexture(c));
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };
    const puffMats = [puffTex(5), puffTex(17), puffTex(29), puffTex(43)].flatMap((map) => [
      // sunlit tops, and slightly cooler, shaded undersides
      track(new THREE.SpriteMaterial({ map, color: "#FFFFFF", transparent: true, depthWrite: false, fog: false })),
      track(new THREE.SpriteMaterial({ map, color: "#BCC8D6", transparent: true, depthWrite: false, fog: false })),
    ]);
    const shadowTex = (() => {
      const c = document.createElement("canvas");
      c.width = c.height = 64;
      const g2 = c.getContext("2d")!;
      const grad = g2.createRadialGradient(32, 32, 0, 32, 32, 32);
      grad.addColorStop(0, "rgba(20,40,20,.55)");
      grad.addColorStop(1, "rgba(20,40,20,0)");
      g2.fillStyle = grad;
      g2.fillRect(0, 0, 64, 64);
      return track(new THREE.CanvasTexture(c));
    })();
    const shadowMat = track(new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.35, depthWrite: false }));
    const shadowGeo = geo(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2));
    let cs = 11;
    const cr = () => (cs = (cs * 16807) % 2147483647) / 2147483647;
    const spots: [number, number, number][] = [];
    for (let i = 0; i < 9; i++) spots.push([-150 + cr() * 300, -35 - cr() * 120, 22 + cr() * 16]); // beyond the far side of the network
    for (let i = 0; i < 4; i++) spots.push([(cr() < 0.5 ? -1 : 1) * (45 + cr() * 60), -10 + cr() * 50, 20 + cr() * 10]); // off to the sides
    // low banks of mist drifting past the edges of the overview, clear of the network
    spots.push([25, -20, 8], [-25, -17, 9], [26, 13, 6.5], [-27, 19, 6]);
    for (const [x, z, y] of spots) {
      const g = new THREE.Group();
      // own copies of the materials (same textures), so this cloud can fade on its own when the camera flies near
      const mats = puffMats.map((m) => track(m.clone()));
      // a cumulus: a flat, shaded base and a billowing sunlit top, built from soft camera-facing puffs
      const size = 3 + cr() * 3;
      const n = 22 + Math.floor(cr() * 14);
      for (let k = 0; k < n; k++) {
        const u = cr() * 2 - 1; // along the cloud
        const w = Math.sqrt(1 - u * u); // the cloud is fattest in the middle
        const high = cr();
        const lift = high * w * size * 1.1; // billows rise in the middle
        const sp = new THREE.Sprite(mats[Math.floor(cr() * 4) * 2 + (high < 0.3 ? 1 : 0)]);
        sp.position.set(u * size * 2.4, lift, (cr() - 0.5) * size * 1.4 * w);
        const r = size * (0.9 + w * 1.1) * (0.7 + cr() * 0.5);
        sp.scale.set(r * 1.25, r, 1);
        sp.renderOrder = 1;
        g.add(sp);
      }
      // a long, flat haze under the base
      for (let k = 0; k < 5; k++) {
        const sp = new THREE.Sprite(mats[1 + 2 * (k % 4)]);
        sp.position.set((k / 4 - 0.5) * size * 4, -size * 0.15, 0);
        sp.scale.set(size * 2.6, size * 0.9, 1);
        g.add(sp);
      }
      g.position.set(x, y, z);
      scene.add(g);
      const shadow = new THREE.Mesh(shadowGeo, shadowMat);
      shadow.scale.set(size * 6.5, 1, size * 3.5);
      shadow.position.set(x, 0.06, z);
      scene.add(shadow);
      clouds.push({ g, v: 0.5 + cr() * 0.5, shadow, x0: x, low: y < 12, size, mats });
    }
  }

  // birds: a few small flocks gliding in wide loops over the land, wings flapping
  const flocks: { g: THREE.Group; wings: THREE.Mesh[][]; r: number; h: number; w: number; ph: number; cx: number; cz: number }[] = [];
  {
    const wingGeo = geo(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0.06), new THREE.Vector3(0, 0, -0.06), new THREE.Vector3(0.05, 0, 0.42)]),
    );
    wingGeo.computeVertexNormals();
    const birdMat = track(new THREE.MeshBasicMaterial({ color: "#3A3F47", side: THREE.DoubleSide }));
    const FLOCKS = [
      { n: 6, r: 34, h: 13, w: 0.05, ph: 0, cx: -4, cz: -4 },
      { n: 4, r: 52, h: 17, w: -0.035, ph: 2.1, cx: 6, cz: -12 },
      { n: 5, r: 26, h: 11, w: 0.06, ph: 4, cx: -10, cz: 6 },
    ];
    for (const f of FLOCKS) {
      const g = new THREE.Group();
      const wings: THREE.Mesh[][] = [];
      for (let i = 0; i < f.n; i++) {
        const b = new THREE.Group();
        const row = Math.ceil(i / 2), side = i % 2 ? 1 : -1;
        b.position.set(-row * 0.7, (i % 3) * 0.12, i ? side * row * 0.6 : 0); // V formation
        const l = new THREE.Mesh(wingGeo, birdMat), r = new THREE.Mesh(wingGeo, birdMat);
        r.scale.z = -1;
        b.add(l, r);
        wings.push([l, r]);
        g.add(b);
      }
      scene.add(g);
      flocks.push({ g, wings, ...f });
    }
  }
  /** clouds thin out as the camera comes close, so a low (journey / phone) camera never flies into a white wall */
  const fadeClouds = () => {
    for (const c of clouds) {
      const d = camera.position.distanceTo(c.g.position);
      const o = THREE.MathUtils.smoothstep(d, c.size * 4, c.size * 8);
      c.g.visible = o > 0.01;
      if (c.mats[0].opacity !== o) for (const m of c.mats) m.opacity = o;
    }
  };
  const updateBackdrop = (t: number, dt: number) => {
    for (const c of clouds) {
      if (c.low) c.g.position.x = c.x0 + Math.sin(t * 0.05 * c.v + c.x0) * 3; // mist banks sway, never drift over the network
      else {
        c.g.position.x += c.v * dt;
        if (c.g.position.x > 170) c.g.position.x = -170;
      }
      c.shadow.position.x = c.g.position.x;
    }
    flocks.forEach((f, fi) => {
      const a = f.ph + t * f.w;
      const x = f.cx + Math.cos(a) * f.r, z = f.cz + Math.sin(a) * f.r;
      f.g.position.set(x, f.h + Math.sin(t * 0.4 + fi) * 0.8, z);
      f.g.rotation.y = -Math.atan2(Math.cos(a) * Math.sign(f.w), -Math.sin(a) * Math.sign(f.w));
      f.wings.forEach(([l, r], i) => {
        const flap = Math.sin(t * 9 + i * 0.9) * 0.55;
        l.rotation.x = flap;
        r.rotation.x = -flap;
      });
    });
  };
  if (opts.reducedMotion) updateBackdrop(0, 0);

  // ------------------------------------------------------------ land
  // open countryside that runs to the horizon (fading into the haze): grass, meadows, bushes, trees, a lake
  const BOARD_W = 38, BOARD_D = 26; // the metro area: vegetation is densest here
  const BOARD_X = -0.6, BOARD_Z = 0.4;
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  const grassTex = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 512;
    const g2 = c.getContext("2d")!;
    g2.fillStyle = "#8EC46E";
    g2.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 26; i++) {
      const x = rnd() * 512, y = rnd() * 512, r = 40 + rnd() * 90;
      const tint = rnd() < 0.5 ? "rgba(170,214,120,.22)" : "rgba(104,160,80,.18)"; // gentle: the macro layer does the big variation
      for (const ox of [-512, 0, 512]) for (const oy of [-512, 0, 512]) {
        const grad = g2.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
        grad.addColorStop(0, tint);
        grad.addColorStop(1, "rgba(0,0,0,0)");
        g2.fillStyle = grad;
        g2.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
      }
    }
    for (let i = 0; i < 9000; i++) {
      const x = rnd() * 512, y = rnd() * 512, l = 3 + rnd() * 5;
      const sh = rnd();
      g2.strokeStyle = sh < 0.4 ? "rgba(96,150,70,.3)" : sh < 0.8 ? "rgba(165,208,118,.3)" : "rgba(200,228,150,.25)";
      g2.lineWidth = 1;
      g2.beginPath();
      g2.moveTo(x, y);
      g2.lineTo(x + (rnd() - 0.5) * 2, y - l);
      g2.stroke();
    }
    const t = track(new THREE.CanvasTexture(c));
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    return t;
  })();
  const GROUND = 1200;
  grassTex.repeat.set(GROUND / 7.6, GROUND / 7.6);
  const ground = new THREE.Mesh(geo(new THREE.PlaneGeometry(GROUND, GROUND)), mat("#FFFFFF", { map: grassTex, roughness: 0.95 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // large, soft light/dark meadows over the grass, so the repeat never reads as a pattern
  {
    const c = document.createElement("canvas");
    c.width = c.height = 256;
    const g2 = c.getContext("2d")!;
    for (let i = 0; i < 40; i++) {
      const x = rnd() * 256, y = rnd() * 256, r = 18 + rnd() * 45;
      const tint = rnd() < 0.5 ? "rgba(70,120,50,.35)" : "rgba(200,230,150,.35)";
      for (const ox of [-256, 0, 256]) for (const oy of [-256, 0, 256]) {
        const grad = g2.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
        grad.addColorStop(0, tint);
        grad.addColorStop(1, "rgba(0,0,0,0)");
        g2.fillStyle = grad;
        g2.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
      }
    }
    const t = track(new THREE.CanvasTexture(c));
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(GROUND / 90, GROUND / 90);
    const macro = new THREE.Mesh(
      geo(new THREE.PlaneGeometry(GROUND, GROUND)),
      mat("#FFFFFF", { map: t, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    );
    macro.rotation.x = -Math.PI / 2;
    macro.position.y = 0.004;
    macro.receiveShadow = false; // a tint layer: receiving shadows here only adds acne stripes
    scene.add(macro);
  }

  const blob = (x: number, y: number, rx: number, rz: number, color: string, h = 0.02, extra: THREE.MeshStandardMaterialParameters = {}) => {
    const m = new THREE.Mesh(geo(new THREE.CircleGeometry(1, 64)), mat(color, { roughness: 0.4, ...extra }));
    m.rotation.x = -Math.PI / 2;
    m.scale.set(rx, rz, 1);
    m.position.copy(W(x, y, h));
    m.receiveShadow = true;
    scene.add(m);
  };
  const dummy = new THREE.Object3D();
  // the park: a darker grove
  blob(930, 940, 2.4, 1.4, "#6A9F52", 0.04, { roughness: 1 });

  // ---- lake: irregular shoreline, dry sand, wet sand, animated water, rocks, reeds, lily pads
  const lake = new THREE.Group();
  lake.position.copy(W(420, 940, 0.04)); // clear of the meadow tint layer
  scene.add(lake);
  const LAKE_RX = 2.55, LAKE_RZ = 1.2;
  const shore: [number, number][] = Array.from({ length: 120 }, (_, i) => {
    const a = (i / 120) * Math.PI * 2;
    const k = 1 + 0.09 * Math.sin(a * 3 + 1.3) + 0.05 * Math.sin(a * 5 + 0.4) + 0.025 * Math.sin(a * 9 + 2.1);
    return [Math.cos(a) * LAKE_RX * k, Math.sin(a) * LAKE_RZ * k];
  });
  /** a flat disc in the shoreline's shape; aEdge runs 0 at the centre to 1 at the rim */
  function shoreFan(scale: number, y: number) {
    const n = shore.length;
    const pos = [0, y, 0], edge = [0], nor = [0, 1, 0];
    for (const [x, z] of shore) {
      pos.push(x * scale, y, z * scale);
      edge.push(1);
      nor.push(0, 1, 0);
    }
    const idx: number[] = [];
    for (let i = 1; i <= n; i++) idx.push(0, (i % n) + 1, i);
    const g = geo(new THREE.BufferGeometry());
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute("aEdge", new THREE.Float32BufferAttribute(edge, 1));
    g.setIndex(idx);
    return g;
  }
  const sand = new THREE.Mesh(shoreFan(1.22, 0.01), mat("#DCCB9C", { roughness: 1, side: THREE.DoubleSide }));
  const wet = new THREE.Mesh(shoreFan(1.07, 0.016), mat("#A9976B", { roughness: 0.7, side: THREE.DoubleSide }));
  sand.receiveShadow = wet.receiveShadow = true;
  const waterTime = { value: 0 };
  const water = new THREE.Mesh(
    shoreFan(1, 0.03),
    track(
      new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        uniforms: { uTime: waterTime, uSun: { value: sun.position.clone().normalize() } },
        vertexShader: /* glsl */ `
          attribute float aEdge;
          varying float vEdge;
          varying vec3 vWorld;
          void main() {
            vEdge = aEdge;
            vec4 w = modelMatrix * vec4(position, 1.0);
            vWorld = w.xyz;
            gl_Position = projectionMatrix * viewMatrix * w;
          }`,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform vec3 uSun;
          varying float vEdge;
          varying vec3 vWorld;
          void main() {
            vec2 p = vWorld.xz;
            // slopes of four travelling waves give the ripple normal
            vec2 d1 = normalize(vec2(1.0, 0.3)), d2 = normalize(vec2(-0.4, 1.0));
            vec2 d3 = normalize(vec2(0.7, -0.8)), d4 = normalize(vec2(-1.0, -0.2));
            vec2 g = d1 * cos(dot(p, d1) * 6.0 + uTime * 1.1) * 0.07
                   + d2 * cos(dot(p, d2) * 9.0 + uTime * 1.5) * 0.07
                   + d3 * cos(dot(p, d3) * 15.0 + uTime * 2.2) * 0.06
                   + d4 * cos(dot(p, d4) * 23.0 + uTime * 2.9) * 0.05;
            vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
            vec3 V = normalize(cameraPosition - vWorld);
            vec3 col = mix(vec3(0.10, 0.33, 0.45), vec3(0.33, 0.68, 0.70), smoothstep(0.3, 1.0, vEdge));
            float fres = pow(1.0 - max(dot(n, V), 0.0), 4.0);
            col = mix(col, vec3(0.88, 0.93, 0.97), clamp(fres * 0.9 + 0.06, 0.0, 0.8));
            float spec = pow(max(dot(reflect(-uSun, n), V), 0.0), 140.0);
            col += vec3(1.0, 0.97, 0.9) * spec * 1.4;
            float foam = smoothstep(0.9, 1.0, vEdge) * (0.55 + 0.45 * sin(vEdge * 70.0 - uTime * 2.0 + p.x * 3.0));
            col = mix(col, vec3(0.97), foam * 0.6);
            gl_FragColor = vec4(col, 1.0);
          }`,
      }),
    ),
  );
  lake.add(sand, wet, water);
  {
    const rockGeo = geo(new THREE.IcosahedronGeometry(1, 0));
    const rockMat = mat("#9C978C", { flatShading: true, roughness: 0.9 });
    for (let i = 0; i < 18; i++) {
      const [x, z] = shore[Math.floor(rnd() * shore.length)];
      const k = 1.06 + rnd() * 0.1, r = 0.07 + rnd() * 0.1;
      const rock = new THREE.Mesh(rockGeo, rockMat);
      rock.position.set(x * k, r * 0.4, z * k);
      rock.scale.set(r, r * 0.7, r * (0.8 + rnd() * 0.4));
      rock.rotation.set(rnd(), rnd() * 3, rnd());
      rock.castShadow = rock.receiveShadow = true;
      lake.add(rock);
    }
    const reedGeo = geo(new THREE.ConeGeometry(0.016, 1, 4).translate(0, 0.5, 0));
    const tailGeo = geo(new THREE.CylinderGeometry(0.028, 0.028, 0.1, 6));
    const reeds: THREE.Matrix4[] = [], tails: THREE.Matrix4[] = [];
    for (let c = 0; c < 6; c++) {
      const at = Math.floor(rnd() * shore.length);
      for (let i = 0; i < 16; i++) {
        const [x, z] = shore[(at + Math.floor(rnd() * 8)) % shore.length];
        const k = 0.94 + rnd() * 0.1, h = 0.3 + rnd() * 0.3;
        dummy.position.set(x * k + (rnd() - 0.5) * 0.15, 0, z * k + (rnd() - 0.5) * 0.15);
        dummy.rotation.set((rnd() - 0.5) * 0.25, 0, (rnd() - 0.5) * 0.25);
        dummy.scale.set(1, h, 1);
        dummy.updateMatrix();
        reeds.push(dummy.matrix.clone());
        if (rnd() < 0.35) {
          dummy.position.y = h * 0.85;
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          tails.push(dummy.matrix.clone());
        }
      }
    }
    const reedMesh = new THREE.InstancedMesh(reedGeo, mat("#4E7A38"), reeds.length);
    reeds.forEach((m, i) => reedMesh.setMatrixAt(i, m));
    const tailMesh = new THREE.InstancedMesh(tailGeo, mat("#7A5534"), tails.length);
    tails.forEach((m, i) => tailMesh.setMatrixAt(i, m));
    reedMesh.castShadow = true;
    lake.add(reedMesh, tailMesh);
    const padGeo = geo(new THREE.CircleGeometry(0.13, 18, 0.35, Math.PI * 2 - 0.5).rotateX(-Math.PI / 2));
    const padMat = mat("#5B9849", { roughness: 0.6, side: THREE.DoubleSide });
    const bloomGeo = geo(new THREE.IcosahedronGeometry(0.045, 0));
    const bloomMat = mat("#F6B8D0");
    for (let i = 0; i < 9; i++) {
      const a = rnd() * Math.PI * 2, r = 0.35 + rnd() * 0.45;
      const pad = new THREE.Mesh(padGeo, padMat);
      pad.position.set(Math.cos(a) * LAKE_RX * r, 0.036, Math.sin(a) * LAKE_RZ * r);
      pad.rotation.y = rnd() * Math.PI * 2;
      pad.scale.setScalar(0.7 + rnd() * 0.6);
      lake.add(pad);
      if (i % 3 === 0) {
        const bloom = new THREE.Mesh(bloomGeo, bloomMat);
        bloom.position.copy(pad.position).setY(0.07);
        lake.add(bloom);
      }
    }
  }

  // where the open ground is (SVG map coordinates): away from track, stations, buildings and the lake
  const segs: [number, number, number, number][] = [];
  for (const id of LINE_ORDER) {
    const pts = LINES[id].pts;
    for (let i = 0; i < pts.length - 1; i++) segs.push([pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]]);
  }
  const lots: [number, number][] = [];
  for (const st of STATIONS) {
    lots.push([st.x, st.y]);
    if (st.h) {
      const [ox, oz] = OFFSET[st.side];
      lots.push([st.x + ox * S, st.y + oz * S]);
    }
  }
  const segDist = (x: number, y: number, [x1, y1, x2, y2]: [number, number, number, number]) => {
    const dx = x2 - x1, dy = y2 - y1;
    const t = THREE.MathUtils.clamp(((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy || 1), 0, 1);
    return Math.hypot(x1 + dx * t - x, y1 + dy * t - y);
  };
  const open = (x: number, y: number, clear: number) =>
    segs.every((sg) => segDist(x, y, sg) > clear) &&
    lots.every(([lx, ly]) => Math.hypot(lx - x, ly - y) > clear + 22) &&
    ((x - 420) / 118) ** 2 + ((y - 940) / 58) ** 2 > 1;
  const X0 = (BOARD_X - BOARD_W / 2 + 0.4) * S + 760, X1 = (BOARD_X + BOARD_W / 2 - 0.4) * S + 760;
  const Y0 = (BOARD_Z - BOARD_D / 2 + 0.4) * S + 880, Y1 = (BOARD_Z + BOARD_D / 2 - 0.4) * S + 880;
  /** the countryside around the city, in SVG units (the ground itself runs to the horizon) */
  const FAR = { x0: -1500, x1: 3000, y0: -800, y1: 2560 };
  const NEAR = { x0: X0, x1: X1, y0: Y0, y1: Y1 };
  const spot = (clear: number, tries = 30, r = NEAR): [number, number] | null => {
    for (let i = 0; i < tries; i++) {
      const x = r.x0 + rnd() * (r.x1 - r.x0), y = r.y0 + rnd() * (r.y1 - r.y0);
      if (open(x, y, clear)) return [x, y];
    }
    return null;
  };

  /** instanced scatter: one draw call per kind of plant */
  const plant = (g: THREE.BufferGeometry, m: THREE.Material, items: [number, number, number, string?, number?][], shadow = false) => {
    const im = new THREE.InstancedMesh(g, m, items.length);
    const col = new THREE.Color();
    items.forEach(([x, y, sc, c, h = 0], i) => {
      dummy.position.copy(W(x, y, h));
      dummy.rotation.set(0, rnd() * Math.PI * 2, 0);
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
      if (c) im.setColorAt(i, col.set(c));
    });
    im.castShadow = shadow;
    im.receiveShadow = true;
    scene.add(im);
    return im;
  };
  const many = (n: number, clear: number, r: typeof NEAR, make: (x: number, y: number) => [number, number, number, string?, number?] | null) => {
    const out: [number, number, number, string?, number?][] = [];
    for (let i = 0; i < n; i++) {
      const c = spot(clear, 4, r);
      const it = c && make(c[0], c[1]);
      if (it) out.push(it);
    }
    return out;
  };

  // wildflowers in little meadows
  const PETALS = ["#FFFFFF", "#FFFFFF", "#FFD84D", "#F7A1C4", "#C9A4F5", "#FF9A62", "#FFE88A"];
  const flowers: [number, number, number, string?, number?][] = [];
  for (const [patches, r] of [[70, NEAR], [260, FAR]] as const) {
    for (let p = 0; p < patches; p++) {
      const c = spot(34, 30, r);
      if (!c) continue;
      const tint = PETALS[Math.floor(rnd() * PETALS.length)];
      const n = 8 + Math.floor(rnd() * 14);
      for (let i = 0; i < n; i++) {
        const x = c[0] + (rnd() - 0.5) * 60, y = c[1] + (rnd() - 0.5) * 40;
        if (open(x, y, 22)) flowers.push([x, y, 0.8 + rnd() * 0.6, rnd() < 0.75 ? tint : PETALS[Math.floor(rnd() * PETALS.length)], 0.07]);
      }
    }
  }
  plant(geo(new THREE.IcosahedronGeometry(0.055, 0)), mat("#FFFFFF", { roughness: 0.6 }), flowers);
  // grass tufts
  const tuft = (x: number, y: number): [number, number, number, string, number] => [x, y, 0.7 + rnd() * 0.8, rnd() < 0.5 ? "#6FA552" : "#9CCB72", 0.09];
  plant(geo(new THREE.ConeGeometry(0.05, 0.2, 4)), mat("#FFFFFF", { roughness: 0.9 }), [...many(1500, 20, NEAR, tuft), ...many(5000, 20, FAR, tuft)]);
  // bushes
  const bush = (x: number, y: number): [number, number, number, string, number] => [x, y, 0.7 + rnd() * 0.7, rnd() < 0.5 ? "#5E9A4A" : "#77B25C", 0.12];
  plant(geo(new THREE.IcosahedronGeometry(0.24, 1)), mat("#FFFFFF", { roughness: 0.85, flatShading: true }), [...many(70, 34, NEAR, bush), ...many(500, 34, FAR, bush)], true);

  // trees: groves by the park and lake, a scatter through the city, woods all around it
  {
    const TREES: [number, number, number][] = [
      [880, 925, 1], [915, 960, 1], [960, 920, 1], [985, 955, 1], [940, 900, 0.8], [150, 950, 1], [185, 990, 0.8], [130, 1020, 0.9],
      [1380, 700, 1], [1400, 760, 0.8], [700, 950, 0.8], [740, 925, 0.7], [1180, 940, 0.8], [1210, 980, 0.7], [350, 640, 0.8], [420, 660, 0.7],
    ];
    for (let i = 0; i < 46; i++) {
      const c = spot(40);
      if (c) TREES.push([c[0], c[1], 0.65 + rnd() * 0.5]);
    }
    for (let i = 0; i < 900; i++) {
      // woods thicken with distance from the city
      const c = spot(40, 4, FAR);
      if (!c) continue;
      const d = Math.hypot((c[0] - 760) / 900, (c[1] - 880) / 650);
      if (rnd() < Math.min(1, d * 0.9)) TREES.push([c[0], c[1], 0.7 + rnd() * 0.6]);
    }
    const pines = TREES.filter(() => rnd() < 0.5);
    const rounds = TREES.filter((t) => !pines.includes(t));
    plant(geo(new THREE.CylinderGeometry(0.06, 0.07, 0.34).translate(0, 0.17, 0)), mat("#8C6B4F"), TREES.map(([x, y, sc]) => [x, y, sc]), true);
    plant(geo(new THREE.ConeGeometry(0.34, 0.9, 7).translate(0, 0.72, 0)), mat("#5F9C55"), pines.map(([x, y, sc]) => [x, y, sc]), true);
    plant(geo(new THREE.IcosahedronGeometry(0.36, 1).translate(0, 0.62, 0)), mat("#79B562", { flatShading: true }), rounds.map(([x, y, sc]) => [x, y, sc]), true);
  }

  // ------------------------------------------------------------ lines
  const lineGroups = {} as Record<LineId, THREE.Group>;
  const concreteMat = mat("#D9D6CF", { roughness: 0.9, transparent: true });
  const deckGeo = geo(new THREE.BoxGeometry(1, 0.16, 0.62));
  const edgeGeo = geo(new THREE.BoxGeometry(1, 0.03, 0.64));
  const pierGeo = geo(new THREE.BoxGeometry(0.2, 1, 0.2));
  const pierHeadGeo = geo(new THREE.BoxGeometry(0.16, 0.1, 0.66));
  const edgeMats = {} as Record<LineId, THREE.Material>;
  for (const id of LINE_ORDER) edgeMats[id] = mat(LINES[id].color, { transparent: true });
  const linePaths = {} as Record<LineId, THREE.CurvePath<THREE.Vector3>>;
  for (const id of LINE_ORDER) {
    const L = LINES[id];
    const path = new THREE.CurvePath<THREE.Vector3>();
    const v = L.pts.map(([x, y, e]) => W(x, y, e ? AI_H : TRACK_H));
    for (let i = 0; i < v.length - 1; i++) path.add(new THREE.LineCurve3(v[i], v[i + 1]));
    linePaths[id] = path;
    const material = mat(L.color, { roughness: 0.45, transparent: true });
    const group = new THREE.Group();
    const tube = new THREE.Mesh(geo(new THREE.TubeGeometry(path, 400, 0.14, 12, false)), material);
    tube.castShadow = true;
    group.add(tube);
    const capGeo = geo(new THREE.SphereGeometry(0.14, 12, 12));
    for (const p of [v[0], v[v.length - 1]]) {
      const cap = new THREE.Mesh(capGeo, material);
      cap.position.copy(p);
      group.add(cap);
    }
    // viaduct: a concrete deck under the track, edged with a thin line-coloured strip, on T-shaped piers
    for (const c of path.curves as THREE.LineCurve3[]) {
      const a = c.v1, b = c.v2;
      const len = a.distanceTo(b);
      const deck = new THREE.Mesh(deckGeo, concreteMat);
      deck.position.copy(a).lerp(b, 0.5).add(new THREE.Vector3(0, -0.24, 0));
      deck.scale.set(len + 0.5, 1, 1);
      deck.rotation.set(0, -Math.atan2(b.z - a.z, b.x - a.x), Math.atan2(b.y - a.y, Math.hypot(b.x - a.x, b.z - a.z)), "YZX");
      deck.castShadow = deck.receiveShadow = true;
      const edge = new THREE.Mesh(edgeGeo, edgeMats[id]);
      edge.position.copy(deck.position).add(new THREE.Vector3(0, -0.07, 0));
      edge.rotation.copy(deck.rotation);
      edge.scale.set(len + 0.5, 1, 1);
      group.add(deck, edge);
    }
    const plen = path.getLength();
    for (let d = 0.9; d < plen - 0.4; d += 1.7) {
      const p = path.getPointAt(d / plen);
      if (STATIONS.some((st) => W(st.x, st.y).setY(p.y).distanceTo(p) < 1.1)) continue; // stations stand on their own columns
      const ahead = path.getPointAt(Math.min(1, (d + 0.1) / plen));
      const h = p.y - 0.32;
      const pier = new THREE.Mesh(pierGeo, concreteMat);
      pier.scale.y = h;
      pier.position.set(p.x, h / 2, p.z);
      const head = new THREE.Mesh(pierHeadGeo, concreteMat);
      head.position.set(p.x, h - 0.04, p.z);
      head.rotation.y = -Math.atan2(ahead.z - p.z, ahead.x - p.x);
      pier.castShadow = head.castShadow = true;
      group.add(pier, head);
    }
    scene.add(group);
    lineGroups[id] = group;
  }

  // ------------------------------------------------------------ stations
  interface StationObj { s: Station; group: THREE.Group; el: HTMLDivElement; roof?: THREE.Mesh; bld?: THREE.Group; anchor: THREE.Vector3; glow: number }
  const objs: Record<string, StationObj> = {};
  const pickables: THREE.Object3D[] = [];

  const white = mat("#FFFFFF");
  const ink = mat("#1B1B1F");
  const walkMat = mat("#E9E3D6");
  const liftMat = mat("#A9C3D3", { roughness: 0.2, metalness: 0.2, transparent: true }); // light glass: lifts, stems, skybridges
  const lobbyMat = mat("#2B3038", { roughness: 0.25, metalness: 0.3, transparent: true });
  const slabMat = mat("#FFFFFF", { transparent: true });
  const plantMat = mat("#BDB6A6", { transparent: true });

  // facade textures: 4 bays x 8 floors of glass tinted by the line, a few windows lit warm
  const facadeTex = {} as Record<LineId, THREE.CanvasTexture>;
  LINE_ORDER.forEach((id, li) => {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 256;
    const g2 = c.getContext("2d")!;
    g2.fillStyle = "#FBF7EE";
    g2.fillRect(0, 0, 128, 256);
    const glass = new THREE.Color("#7F95A8").lerp(new THREE.Color(LINES[id].color), 0.28);
    const hi = "#" + glass.clone().lerp(new THREE.Color("#FFFFFF"), 0.45).getHexString();
    const lo = "#" + glass.getHexString();
    let r = 17 + li * 31;
    const rnd = () => (r = (r * 9301 + 49297) % 233280) / 233280;
    for (let f = 0; f < 8; f++) {
      g2.fillStyle = "rgba(60,50,30,.07)";
      g2.fillRect(0, f * 32 + 29, 128, 3); // floor slab
      for (let b = 0; b < 4; b++) {
        const gx = b * 32 + 5, gy = f * 32 + 6;
        const grad = g2.createLinearGradient(0, gy, 0, gy + 21);
        if (rnd() < 0.16) {
          grad.addColorStop(0, "#FFEFC8");
          grad.addColorStop(1, "#F5C871");
        } else {
          grad.addColorStop(0, hi);
          grad.addColorStop(1, lo);
        }
        g2.fillStyle = grad;
        g2.fillRect(gx, gy, 22, 21);
      }
    }
    const t = track(new THREE.CanvasTexture(c));
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    facadeTex[id] = t;
  });
  /** a box with window facades on its four sides */
  function tower(line: LineId, w: number, h: number) {
    const tex = track(facadeTex[line].clone());
    tex.repeat.set(1, Math.max(1, Math.round(h / 0.42)) / 8);
    tex.needsUpdate = true;
    const side = mat("#FFFFFF", { map: tex, roughness: 0.55, transparent: true });
    const top = mat("#EFE9DC", { transparent: true });
    const m = new THREE.Mesh(geo(new THREE.BoxGeometry(w, h, w)), [side, side, top, top, side, side]);
    m.castShadow = m.receiveShadow = true;
    return m;
  }

  /** direction of a line at a station, as a rotation around Y */
  function heading(s: Station) {
    const pts = LINES[s.line].pts;
    let best = Infinity, ang = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const [x1, y1] = pts[i], [x2, y2] = pts[i + 1];
      const dx = x2 - x1, dy = y2 - y1;
      const t = THREE.MathUtils.clamp(((s.x - x1) * dx + (s.y - y1) * dy) / (dx * dx + dy * dy || 1), 0, 1);
      const d = Math.hypot(x1 + dx * t - s.x, y1 + dy * t - s.y);
      if (d < best) {
        best = d;
        ang = Math.atan2(dy, dx);
      }
    }
    return -ang;
  }

  const hubGeo = geo(new THREE.CylinderGeometry(0.55, 0.6, 0.8, 40));
  const stemGeo = geo(new THREE.CylinderGeometry(0.42, 0.42, 1, 32));
  const footGeo = geo(new THREE.CylinderGeometry(0.62, 0.66, 0.12, 32));
  const hubBandGeo = geo(new THREE.CylinderGeometry(0.565, 0.58, 0.2, 40));
  const hubRingGeo = geo(new THREE.TorusGeometry(0.6, 0.05, 10, 44));
  const domeGeo = geo(new THREE.SphereGeometry(0.46, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2));
  const capRingGeo = geo(new THREE.TorusGeometry(0.5, 0.07, 12, 44));
  const slabGeo = geo(new THREE.BoxGeometry(1.3, 0.1, 0.9));
  const coreGeo = geo(new THREE.BoxGeometry(0.34, 1, 0.26));
  const canopyGeo = geo(new THREE.BoxGeometry(1.0, 0.05, 0.8));
  const postGeo = geo(new THREE.CylinderGeometry(0.025, 0.025, 1, 8));
  const acGeo = geo(new THREE.BoxGeometry(0.3, 0.16, 0.24));
  const mastGeo = geo(new THREE.CylinderGeometry(0.02, 0.035, 0.75, 8));
  const beaconGeo = geo(new THREE.SphereGeometry(0.06, 12, 8));

  for (const s of STATIONS) {
    const L = LINES[s.line];
    const g = new THREE.Group();
    const base = W(s.x, s.y);
    const trackY = s.elevated ? AI_H : TRACK_H;
    let labelPos: THREE.Vector3;
    let anchor = base.clone();
    let roof: THREE.Mesh | undefined;
    let bld: THREE.Group | undefined;

    if (s.inter) {
      // interchange: a round terminal, one coloured ring per line that meets here
      const lift = TRACK_H - 0.5;
      const stem = new THREE.Mesh(stemGeo, liftMat);
      stem.scale.y = lift;
      stem.position.set(base.x, lift / 2, base.z);
      const foot = new THREE.Mesh(footGeo, white);
      foot.position.set(base.x, 0.06, base.z);
      stem.castShadow = foot.castShadow = true;
      g.add(stem, foot);
      const hub = new THREE.Group();
      hub.position.copy(base).setY(lift);
      const body = new THREE.Mesh(hubGeo, white);
      body.position.y = 0.4;
      const band = new THREE.Mesh(hubBandGeo, lobbyMat);
      band.position.y = 0.5;
      const dome = new THREE.Mesh(domeGeo, white);
      dome.position.y = 0.8;
      const cap = new THREE.Mesh(capRingGeo, ink);
      cap.rotation.x = Math.PI / 2;
      cap.position.y = 0.82;
      body.castShadow = dome.castShadow = cap.castShadow = true;
      hub.add(body, band, dome, cap);
      [s.line, ...(s.also ?? [])].forEach((id, i) => {
        const ring = new THREE.Mesh(hubRingGeo, mat(LINES[id].color));
        ring.rotation.x = Math.PI / 2;
        ring.position.y = 0.1 + i * 0.12;
        hub.add(ring);
      });
      g.add(hub);
      labelPos = base.clone().setY(lift + 1.55);
    } else {
      // station shelter straddling the track: platform, posts, canopy in the line colour
      const shelter = new THREE.Group();
      shelter.position.copy(base);
      shelter.rotation.y = heading(s);
      const slabY = trackY - 0.24;
      const slab = new THREE.Mesh(slabGeo, slabMat);
      slab.position.y = slabY;
      const canopyY = trackY + 0.5;
      const canopyMat = mat(L.color, { transparent: true, roughness: 0.5 });
      const canopy = new THREE.Mesh(canopyGeo, canopyMat);
      canopy.position.y = canopyY;
      slab.castShadow = canopy.castShadow = true;
      slab.receiveShadow = true;
      shelter.add(slab, canopy);
      for (const px of [-0.4, 0.4]) {
        const col = new THREE.Mesh(pierGeo, concreteMat);
        col.scale.set(1.2, slabY, 1.2);
        col.position.set(px, slabY / 2, 0);
        col.castShadow = true;
        shelter.add(col);
      }
      const core = new THREE.Mesh(coreGeo, liftMat); // lift and stairs down to the street
      core.scale.y = slabY + 0.3;
      core.position.set(0, (slabY + 0.3) / 2, -0.58);
      core.castShadow = true;
      shelter.add(core);
      const postH = canopyY - slabY;
      for (const [px, pz] of [[-0.44, -0.34], [0.44, -0.34], [-0.44, 0.34], [0.44, 0.34]]) {
        const post = new THREE.Mesh(postGeo, ink);
        post.scale.y = postH;
        post.position.set(px, slabY + postH / 2, pz);
        shelter.add(post);
      }
      canopy.userData.station = slab.userData.station = s.id;
      pickables.push(canopy, slab);
      g.add(shelter);
      labelPos = base.clone().setY(canopyY + 0.55);

      if (s.h) {
        const H = s.h * TOWER_K + TOWER_ADD;
        const [ox, oz] = OFFSET[s.side];
        bld = new THREE.Group();
        bld.position.set(base.x + ox, 0, base.z + oz);
        const tall = H >= 4.2;
        const podiumH = 0.42;
        // street level: dark glass lobby under a thin white canopy
        const lobby = new THREE.Mesh(geo(new THREE.BoxGeometry(1.12, podiumH, 1.12)), lobbyMat);
        lobby.position.y = podiumH / 2;
        const lip = new THREE.Mesh(geo(new THREE.BoxGeometry(1.26, 0.05, 1.26)), slabMat);
        lip.position.y = podiumH + 0.02;
        lobby.castShadow = lip.castShadow = true;
        bld.add(lobby, lip);
        // shaft
        const shaftTop = tall ? H - 0.62 : H - 0.1;
        const shaft = tower(s.line, 1.04, shaftTop - podiumH);
        shaft.position.y = podiumH + (shaftTop - podiumH) / 2;
        bld.add(shaft);
        // accent fin in the line colour, on the face looking at the track
        const fin = new THREE.Mesh(
          geo(new THREE.BoxGeometry(ox ? 0.05 : 0.22, shaftTop - podiumH - 0.1, oz ? 0.05 : 0.22)),
          mat(L.color, { transparent: true }),
        );
        fin.position.set((-ox / OFF) * 0.535, podiumH + (shaftTop - podiumH) / 2, (-oz / OFF) * 0.535);
        bld.add(fin);
        let top = shaftTop;
        if (tall) {
          // stepped crown
          const crown = tower(s.line, 0.78, 0.52);
          crown.position.y = shaftTop + 0.26;
          bld.add(crown);
          top = shaftTop + 0.52;
        }
        const capW = tall ? 0.86 : 1.12;
        roof = new THREE.Mesh(
          geo(new THREE.BoxGeometry(capW, 0.12, capW)),
          mat(L.color, { transparent: true, emissive: L.color, emissiveIntensity: 0 }),
        );
        roof.position.y = top + 0.06;
        roof.castShadow = true;
        bld.add(roof);
        top += 0.12;
        if (H >= 5.5) {
          const mast = new THREE.Mesh(mastGeo, ink);
          mast.position.y = top + 0.37;
          const beacon = new THREE.Mesh(beaconGeo, mat(L.color, { emissive: L.color, emissiveIntensity: 0.8, transparent: true }));
          beacon.position.y = top + 0.76;
          bld.add(mast, beacon);
        } else {
          const ac = new THREE.Mesh(acGeo, plantMat);
          ac.position.set(0.2, top + 0.08, -0.18);
          ac.castShadow = true;
          bld.add(ac);
        }
        // skybridge from the platform into the tower
        const bridge = new THREE.Mesh(geo(new THREE.BoxGeometry(ox ? OFF : 0.34, 0.26, oz ? OFF : 0.34)), liftMat);
        bridge.position.set(-ox / 2, slabY + 0.1, -oz / 2);
        bridge.castShadow = true;
        const walk = new THREE.Mesh(geo(new THREE.BoxGeometry(ox ? 0.5 : 1.6, 0.05, oz ? 0.5 : 1.6)), walkMat); // forecourt
        walk.position.set(0, 0.025, 0);
        bld.add(bridge, walk);
        bld.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) {
            o.userData.station = s.id;
            pickables.push(o);
          }
        });
        g.add(bld);
        labelPos = new THREE.Vector3(base.x + ox, H + (H >= 5.5 ? 1.15 : 0.5), base.z + oz);
        anchor = new THREE.Vector3(base.x + ox, 0, base.z + oz);
      }
    }

    const el = document.createElement("div");
    el.className = "city-label" + (s.inter ? " inter" : "") + (s.here ? " here" : "");
    el.innerHTML = `<b></b><span></span>`;
    el.querySelector("b")!.textContent = s.name;
    el.querySelector("span")!.textContent = s.sub;
    if (!s.inter) {
      el.setAttribute("role", "button");
      el.tabIndex = 0;
      el.addEventListener("click", () => opts.onSelect(s.id));
      el.addEventListener("keydown", (e) => e.key === "Enter" && opts.onSelect(s.id));
    }
    const label = new CSS2DObject(el);
    label.position.copy(labelPos);
    label.center.set(0.5, 1);
    g.add(label);

    scene.add(g);
    objs[s.id] = { s, group: g, el, roof, bld, anchor, glow: 0 };
  }

  // ------------------------------------------------------------ markers
  const pulseMat = track(new THREE.MeshBasicMaterial({ color: "#1FA463", transparent: true, side: THREE.DoubleSide }));
  const pulse = new THREE.Mesh(geo(new THREE.RingGeometry(0.45, 0.6, 40)), pulseMat);
  pulse.rotation.x = -Math.PI / 2;
  const here = STATIONS.find((s) => s.here)!;
  pulse.position.copy(W(here.x, here.y, 0.03));
  scene.add(pulse);

  const selRing = new THREE.Mesh(
    geo(new THREE.RingGeometry(0.95, 1.1, 48)),
    track(new THREE.MeshBasicMaterial({ color: "#1B1B1F", transparent: true, opacity: 0.85, side: THREE.DoubleSide })),
  );
  selRing.rotation.x = -Math.PI / 2;
  selRing.visible = false;
  scene.add(selRing);

  // ------------------------------------------------------------ train
  const train = new THREE.Group();
  const carGeo = geo(new THREE.BoxGeometry(0.95, 0.42, 0.46));
  const stripeGeo = geo(new THREE.BoxGeometry(0.97, 0.08, 0.48));
  const winGeo = geo(new THREE.BoxGeometry(0.75, 0.12, 0.47));
  const winMat = mat("#2A2F36");
  const CARS = 6, CAR_GAP = 1.02; // bogies, and spacing between their centres
  for (let i = 0; i < CARS; i++) {
    const car = new THREE.Group();
    const body = new THREE.Mesh(carGeo, white);
    const stripe = new THREE.Mesh(stripeGeo, mat(LINES.campus.color)); // recoloured per line as it travels
    stripe.name = "stripe";
    stripe.position.y = -0.04;
    const win = new THREE.Mesh(winGeo, winMat);
    win.position.y = 0.1;
    body.castShadow = true;
    car.add(body, stripe, win);
    train.add(car);
  }
  scene.add(train);
  // the whole career in one ride: Campus (Mysore) -> SysCloud -> Instinct (Payload Partitioning).
  // The lines meet end to end at Career Start and Transfer, so their segments chain into one route.
  const ROUTE: LineId[] = ["campus", "syscloud", "instinct"];
  const trainPath = new THREE.CurvePath<THREE.Vector3>();
  const legEnds: { line: LineId; end: number }[] = [];
  for (const id of ROUTE) {
    for (const c of linePaths[id].curves) trainPath.add(c);
    legEnds.push({ line: id, end: trainPath.getLength() });
  }
  const trainLen = trainPath.getLength();
  /** arc length along the train route of each journey stop (the point on the track nearest the station) */
  const stopL = (() => {
    const N = 1600;
    const pts = Array.from({ length: N + 1 }, (_, j) => trainPath.getPointAt(j / N));
    return JOURNEY.map((id) => {
      const s = STATIONS.find((x) => x.id === id)!;
      const q = W(s.x, s.y);
      let best = 0, bestD = Infinity;
      pts.forEach((p, j) => {
        const d = (p.x - q.x) ** 2 + (p.z - q.z) ** 2;
        if (d < bestD) {
          bestD = d;
          best = j;
        }
      });
      return (best / N) * trainLen;
    });
  })();
  const lineAt = (u: number) => (legEnds.find((l) => u * trainLen <= l.end) ?? legEnds[legEnds.length - 1]).line;
  // the whole train sits on the line: rear bogie at the first station, nose at the last
  const HEAD_START = ((CARS - 1) * CAR_GAP + 0.5) / trainLen;
  const HEAD_END = 1 - 0.5 / trainLen;
  // speed profile: pull away, cruise, brake into the last station
  const V = 2.4, RAMP = 2.5; // units/s, seconds to reach full speed
  const RUN_DIST = (HEAD_END - HEAD_START) * trainLen;
  const RUN = RUN_DIST / V + RAMP; // seconds
  const runDist = (t: number) => {
    if (t < RAMP) return (0.5 * V * t * t) / RAMP;
    if (t < RUN - RAMP) return 0.5 * V * RAMP + V * (t - RAMP);
    const r = RUN - t;
    return RUN_DIST - (0.5 * V * r * r) / RAMP;
  };
  const WAIT_FIRST = 1.5, WAIT_LAST = 2, GONE = 0.8;
  const TRAIN_CYCLE = WAIT_FIRST + RUN + WAIT_LAST + GONE;
  let trainClock = 0;

  // ------------------------------------------------------------ state
  let focus: LineId | null = null;
  let selected: string | null = null;

  function applyFocus() {
    for (const id of LINE_ORDER) {
      const on = !focus || id === focus;
      lineGroups[id].traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.Material | undefined;
        if (m) m.opacity = on ? 1 : 0.18;
      });
    }
    for (const { s, group, el, roof } of Object.values(objs)) {
      const on = !focus || onLine(s, focus);
      el.classList.toggle("dim", !on);
      group.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.Material | undefined;
        if (m && m.transparent) m.opacity = on ? 1 : 0.28;
      });
      objs[s.id].glow = focus && on ? 0.35 : 0;
      if (roof) (roof.material as THREE.MeshStandardMaterial).emissiveIntensity = objs[s.id].glow;
    }
  }

  // ------------------------------------------------------------ camera
  /** null = the visitor (or a fly-to) has the camera; a number = the page scroll drives it */
  let journeyP: number | null = null;
  const jT = new THREE.Vector3(), jP = new THREE.Vector3(), jT2 = new THREE.Vector3(), jP2 = new THREE.Vector3();
  const rideP = new THREE.Vector3(), rideA = new THREE.Vector3(), rideB = new THREE.Vector3();
  /** chase-camera pose at arc length L along the train route */
  function ride(L: number, outT: THREE.Vector3, outP: THREE.Vector3) {
    const at = (d: number, out: THREE.Vector3) => trainPath.getPointAt(THREE.MathUtils.clamp(d / trainLen, 0, 1), out);
    at(L, rideP);
    // direction of travel, averaged over a few units so corners turn smoothly
    at(L + 4, rideA).sub(at(L - 4, rideB)).setY(0);
    if (rideA.lengthSq() < 1e-6) rideA.set(1, 0, 0);
    rideA.normalize();
    // a narrow portrait screen sees less to the sides, so the camera rides higher and further back
    const k = host.clientWidth < host.clientHeight ? 1.7 : 1;
    outT.copy(rideP).addScaledVector(rideA, RIDE_AHEAD * k).setY(0);
    outP.copy(rideP).addScaledVector(rideA, -RIDE_BACK * k).setY(RIDE_H * k);
  }
  /** journey pose for a scroll progress: -1 = overview, i = at JOURNEY[i], fractions travel along the track */
  function journeyPose(progress: number, outT: THREE.Vector3, outP: THREE.Vector3) {
    const last = JOURNEY.length - 1;
    const p = THREE.MathUtils.clamp(progress, -1, last);
    // dwell at each stop, glide in between; reduced motion cuts from stop to stop
    const i = opts.reducedMotion ? Math.round(p) : Math.floor(p);
    let k = opts.reducedMotion ? 0 : THREE.MathUtils.clamp((p - i - 0.15) / 0.7, 0, 1);
    k = k * k * (3 - 2 * k);
    if (i < 0) {
      outT.copy(OVERVIEW.target);
      outP.copy(OVERVIEW.target).addScaledVector(OVERVIEW.dir, OVERVIEW.dist);
      if (k > 0) {
        ride(stopL[0], jT2, jP2);
        outT.lerp(jT2, k);
        outP.lerp(jP2, k);
      }
      return;
    }
    ride(i < last ? THREE.MathUtils.lerp(stopL[i], stopL[i + 1], k) : stopL[last], outT, outP);
  }
  let fly: { t: number; dur: number; fromT: THREE.Vector3; fromP: THREE.Vector3; toT: THREE.Vector3; toP: THREE.Vector3 } | null = null;
  function flyTo(target: THREE.Vector3, dist: number, dir = FOCUS_DIR) {
    const pos = target.clone().add(dir.clone().multiplyScalar(dist));
    journeyP = null;
    if (opts.reducedMotion) {
      controls.target.copy(target);
      camera.position.copy(pos);
      fly = null;
      return;
    }
    fly = { t: 0, dur: 1.6, fromT: controls.target.clone(), fromP: camera.position.clone(), toT: target, toP: pos };
  }
  function lineCenter(line: LineId) {
    const box = new THREE.Box3();
    for (const s of STATIONS) if (onLine(s, line)) box.expandByPoint(W(s.x, s.y));
    return box.getCenter(new THREE.Vector3()).add(new THREE.Vector3(-1.5, 0, -2.5));
  }
  /*
   * Wheel: a plain scroll belongs to the page, where it drives the career journey.
   * Trackpad pinch (ctrlKey) or ctrl/cmd + wheel zooms the city instead.
   * Decided in the capture phase, before OrbitControls' own wheel handler runs.
   */
  const onWheel = (e: WheelEvent) => {
    const zoom = e.ctrlKey || e.metaKey;
    controls.enableZoom = zoom;
    if (!zoom) setTimeout(() => (controls.enableZoom = true)); // back on for touch pinch, after OrbitControls saw this wheel
    if (zoom) {
      fly = null; // the user takes over from any camera flight
      journeyP = null;
    }
  };
  host.addEventListener("wheel", onWheel, { capture: true, passive: true });

  /** the orbit target stays over the metro network */
  const BOUNDS = { minX: -17, maxX: 16, minZ: -14, maxZ: 10 }; // minZ leaves room for the journey camera at the northern Instinct Line

  const overviewPos = () => OVERVIEW.target.clone().add(OVERVIEW.dir.clone().multiplyScalar(OVERVIEW.dist));

  controls.target.copy(OVERVIEW.target);
  if (opts.reducedMotion) {
    camera.position.copy(overviewPos());
  } else {
    // intro: start top-down (reads like the 2D map), then tilt into the city
    camera.position.set(OVERVIEW.target.x, 54, OVERVIEW.target.z + 0.01);
    fly = { t: -0.3, dur: 2.6, fromT: OVERVIEW.target.clone(), fromP: camera.position.clone(), toT: OVERVIEW.target.clone(), toP: overviewPos() };
  }

  // ------------------------------------------------------------ sizing
  let rightInset = 0;
  let leftShift = 0; // eased towards TICKET_W while a ticket is open (desktop: the card is on the left)
  let upShift = 0; // phones: the card is a bottom sheet, so the city moves up into the space above it
  function resize() {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h);
    labelRenderer.setSize(w, h);
    camera.aspect = w / h;
    // centre the map beside the chat panel (right) and, during the journey, beside the ticket (left)
    camera.setViewOffset(w, h, (rightInset - leftShift) / 2, upShift / 2, w, h);
    camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();

  // ------------------------------------------------------------ picking
  const ray = new THREE.Raycaster();
  const mouse = new THREE.Vector2();
  let downAt: [number, number] | null = null;
  const onDown = (e: PointerEvent) => (downAt = [e.clientX, e.clientY]);
  const onUp = (e: PointerEvent) => {
    if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 5) return;
    const r = renderer.domElement.getBoundingClientRect();
    mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(mouse, camera);
    const hit = ray.intersectObjects(pickables)[0];
    if (hit) opts.onSelect(hit.object.userData.station as string);
  };
  renderer.domElement.addEventListener("pointerdown", onDown);
  const onControlStart = () => {
    journeyP = null; // orbiting pauses the journey until the next scroll
    fly = null;
  };
  controls.addEventListener("start", onControlStart);
  renderer.domElement.addEventListener("pointerup", onUp);

  // hover: buildings lift and glow under the cursor (picked once per frame, in tick)
  let hovered: string | null = null;
  let hoverAt: [number, number] | null = null;
  const onMove = (e: PointerEvent) => {
    hoverAt = e.buttons ? null : [e.clientX, e.clientY];
  };
  const onLeave = () => {
    hoverAt = null;
    setHover(null);
  };
  function setHover(id: string | null) {
    if (id === hovered) return;
    hovered = id;
    renderer.domElement.style.cursor = id ? "pointer" : "";
  }
  renderer.domElement.addEventListener("pointermove", onMove);
  renderer.domElement.addEventListener("pointerleave", onLeave);

  // ------------------------------------------------------------ loop
  const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const clock = new THREE.Clock();
  let raf = 0;
  let visible = true;
  const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
  io.observe(host);
  const tmp = new THREE.Vector3();

  function updateLabels() {
    const dist = camera.position.distanceTo(controls.target);
    const close = dist < 30;
    for (const { s, el } of Object.values(objs)) {
      const show =
        s.id === selected || s.here || s.inter || close ||
        (focus ? onLine(s, focus) : (s.h ?? 0) >= 3.4);
      el.classList.toggle("hidden", !show);
    }
  }

  function tick() {
    raf = requestAnimationFrame(tick);
    if (!visible) return;
    const dt = Math.min(clock.getDelta(), 0.05);
    const t = clock.elapsedTime;
    if (!opts.reducedMotion) {
      waterTime.value = t;
      updateBackdrop(t, dt);
    }

    if (journeyP !== null) {
      journeyPose(journeyP, jT, jP);
      const a = opts.reducedMotion ? 1 : 1 - Math.exp(-dt * 4.5);
      controls.target.lerp(jT, a);
      camera.position.lerp(jP, a);
    } else if (fly) {
      fly.t += dt / fly.dur;
      const k = ease(THREE.MathUtils.clamp(fly.t, 0, 1));
      controls.target.lerpVectors(fly.fromT, fly.toT, k);
      camera.position.lerpVectors(fly.fromP, fly.toP, k);
      if (fly.t >= 1) fly = null;
    }
    {
      // while a ticket is open (journey or click), the city centres in the space beside / above it
      const wide = window.innerWidth >= 1000;
      const wantL = selected && wide ? TICKET_W : 0;
      const wantU = selected && !wide ? host.clientHeight * 0.3 : 0;
      if (Math.abs(wantL - leftShift) > 0.5 || Math.abs(wantU - upShift) > 0.5) {
        const a = opts.reducedMotion ? 1 : 1 - Math.exp(-dt * 4.5);
        leftShift += (wantL - leftShift) * a;
        upShift += (wantU - upShift) * a;
        resize();
      }
    }

    // first station -> last station, wait, vanish, reappear at the first station
    if (!opts.reducedMotion) trainClock = (trainClock + dt) % TRAIN_CYCLE;
    const tc = trainClock;
    let head = HEAD_START;
    if (tc < WAIT_FIRST) head = HEAD_START;
    else if (tc < WAIT_FIRST + RUN) head = HEAD_START + runDist(tc - WAIT_FIRST) / trainLen;
    else head = HEAD_END;
    train.visible = tc < TRAIN_CYCLE - GONE;
    if (train.visible) train.children.forEach((car, i) => {
      const u = head - (i * CAR_GAP) / trainLen;
      ((car.getObjectByName("stripe") as THREE.Mesh).material as THREE.MeshStandardMaterial).color.set(LINES[lineAt(u)].color);
      const p = trainPath.getPointAt(u);
      const ahead = trainPath.getPointAt(Math.min(0.999, u + 0.002));
      car.position.set(p.x, p.y + 0.38, p.z);
      car.lookAt(tmp.set(ahead.x, p.y + 0.38, ahead.z));
      car.rotateY(-Math.PI / 2);
    });

    const k = (t * 0.8) % 1;
    pulse.scale.set(1 + k * 1.6, 1 + k * 1.6, 1);
    pulseMat.opacity = 0.6 * (1 - k);

    if (hoverAt) {
      const r = renderer.domElement.getBoundingClientRect();
      mouse.set(((hoverAt[0] - r.left) / r.width) * 2 - 1, -((hoverAt[1] - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(mouse, camera);
      setHover((ray.intersectObjects(pickables)[0]?.object.userData.station as string) ?? null);
      hoverAt = null;
    }
    for (const o of Object.values(objs)) {
      if (!o.bld) continue;
      const up = o.s.id === hovered || o.s.id === selected;
      const y = up ? 0.14 : 0;
      o.bld.position.y += (y - o.bld.position.y) * Math.min(1, dt * 10);
      if (o.roof) {
        const m = o.roof.material as THREE.MeshStandardMaterial;
        m.emissiveIntensity += ((up ? 0.5 : o.glow) - m.emissiveIntensity) * Math.min(1, dt * 10);
      }
    }

    controls.update();
    skyDome.position.copy(camera.position); // the sky travels with the camera
    fadeClouds();
    // panning or zooming at the cursor may not wander off the network
    {
      const t2 = controls.target;
      const dx = THREE.MathUtils.clamp(t2.x, BOUNDS.minX, BOUNDS.maxX) - t2.x;
      const dz = THREE.MathUtils.clamp(t2.z, BOUNDS.minZ, BOUNDS.maxZ) - t2.z;
      const dy = -t2.y;
      if (dx || dz || dy) {
        t2.x += dx; t2.y += dy; t2.z += dz;
        camera.position.x += dx; camera.position.y += dy; camera.position.z += dz;
      }
    }
    updateLabels();
    renderer.render(scene, camera);
    labelRenderer.render(scene, camera);
  }
  tick();

  // ------------------------------------------------------------ API
  return {
    setFocus(line) {
      focus = line;
      applyFocus();
    },
    select(id) {
      if (selected) objs[selected]?.el.classList.remove("sel");
      selected = id;
      if (!id || !objs[id]) {
        selRing.visible = false;
        return;
      }
      objs[id].el.classList.add("sel");
      selRing.position.copy(objs[id].anchor).setY(0.03);
      selRing.visible = true;
    },
    flyToLine(line) {
      flyTo(lineCenter(line), 36);
    },
    flyToStation(id) {
      const o = objs[id];
      if (o) flyTo(o.anchor.clone().setY(2.6).add(new THREE.Vector3(-1, 0, -1.5)), 28);
    },
    overview() {
      flyTo(OVERVIEW.target.clone(), OVERVIEW.dist, OVERVIEW.dir);
    },
    zoom(factor) {
      const dir = camera.position.clone().sub(controls.target);
      const d = THREE.MathUtils.clamp(dir.length() * factor, controls.minDistance, controls.maxDistance);
      flyTo(controls.target.clone(), d, dir.normalize());
    },
    setLocked(locked) {
      controls.enabled = !locked;
    },
    setJourney(progress) {
      journeyP = progress;
      fly = null;
    },
    setRightInset(px) {
      rightInset = px;
      resize();
    },
    dispose() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      renderer.domElement.removeEventListener("pointerdown", onDown);
      renderer.domElement.removeEventListener("pointerup", onUp);
      renderer.domElement.removeEventListener("pointermove", onMove);
      renderer.domElement.removeEventListener("pointerleave", onLeave);
      host.removeEventListener("wheel", onWheel, { capture: true });
      controls.removeEventListener("start", onControlStart);
      controls.dispose();
      disposables.forEach((d) => d.dispose());
      renderer.dispose();
      host.replaceChildren();
    },
  };
}
