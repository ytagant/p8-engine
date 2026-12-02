// Engine: toon world + ink + grade + lens blur, canvas-drawn character cards. Exposes window.renderFrame(f).
import * as THREE from "three";
import * as T from "./toon.js";
import * as P from "./paint.js";
import { groundAt, islandR } from "./geo.js";
import { frameState, TOTAL } from "./story.js";

const W = 1920, H = 1080, PX = W / 1080; // LANDSCAPE 1920x1080 (project-7 is a long YouTube video, not a Short) — PX scales ink width + DOF to the wider raster
const NOINK = 1;
const canvas = document.createElement("canvas");
canvas.width = W; canvas.height = H;
document.body.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true, powerPreference: "high-performance" });
renderer.setPixelRatio(1);
renderer.setSize(W, H, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(40, W / H, 0.1, 3000);
camera.layers.enableAll();
scene.fog = new THREE.Fog(0xb8d0ec, 80, 900);

// ---------- toon materials ----------
const grad = (() => { const d = new Uint8Array([0, 0, 255, 255]); const t = new THREE.DataTexture(d, 4, 1, THREE.RedFormat); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t; })();
const ctex = (c, rep = true) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; };
const toon = (opts) => new THREE.MeshToonMaterial({ gradientMap: grad, ...opts });
/** triplanar toon: world-space projected texture (scale = metres per tile) */
const triToon = (tex, scale, color = 0xffffff, extra = {}) => {
  const m = toon({ color, ...extra });
  m.customProgramCacheKey = () => "tri";
  m.onBeforeCompile = (sh) => {
    sh.uniforms.tTri = { value: tex };
    sh.uniforms.triS = { value: 1 / scale };
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vTP; varying vec3 vTN;")
      .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\n vTP = (modelMatrix * vec4(transformed, 1.0)).xyz; vTN = normalize(mat3(modelMatrix) * objectNormal);");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform sampler2D tTri; uniform float triS; varying vec3 vTP; varying vec3 vTN;")
      .replace("#include <map_fragment>", `{
        vec3 bw = pow(abs(vTN), vec3(4.0)); bw /= (bw.x + bw.y + bw.z);
        vec3 tc = texture2D(tTri, vTP.zy * triS).rgb * bw.x + texture2D(tTri, vTP.xz * triS).rgb * bw.y + texture2D(tTri, vTP.xy * triS).rgb * bw.z;
        vec3 ta = textureLod(tTri, vec2(0.5), 12.0).rgb;
        tc = mix(tc, ta, smoothstep(70.0, 320.0, distance(vTP, cameraPosition)) * 0.85);
        diffuseColor.rgb *= tc; }`);
  };
  return m;
};

const TEX = {
  rock: ctex(P.rockTex(11)), rock2: ctex(P.rockTex(23)), grass: ctex(P.grassTex(3)), dirt: ctex(P.dirtTex(2)),
  mud: ctex(P.mudTex(4)), mud2: ctex(P.mudTex(14, 512, "#d8a874")), mudW: ctex(P.mudTex(24, 512, "#e9dcc4")), tile: ctex(P.tileTex(5)), thatch: ctex(P.thatchTex(6)),
  wood: ctex(P.woodTex(7)), leaf: ctex(P.leafTex(8)), leaf2: ctex(P.leafTex(18, 512, "#4f7a34")), palm: ctex(P.leafTex(28, 512, "#5e8c3c")),
};
const MAT = {
  rock: triToon(TEX.rock, 9), boulder: triToon(TEX.rock2, 4),
  grass: triToon(TEX.grass, 14), dirt: triToon(TEX.dirt, 8), lane: triToon(TEX.dirt, 6, 0xf2e6d6),
  mud: triToon(TEX.mud, 4), mud2: triToon(TEX.mud2, 4), mudW: triToon(TEX.mudW, 4),
  tile: toon({ map: TEX.tile }), thatch: toon({ map: TEX.thatch }), wood: triToon(TEX.wood, 2),
  leaf: triToon(TEX.leaf, 3), leaf2: triToon(TEX.leaf2, 3), palm: toon({ color: 0x5f9a3e }), trunk: triToon(TEX.wood, 1.5, 0x9a8070),
  door: toon({ color: 0x3a2618 }), dark: toon({ color: 0x2a1f1a }), hay: triToon(TEX.thatch, 2.5),
  white: triToon(TEX.mudW, 3, 0xffffff), hill: toon({ color: 0x8c8fa8 }), hill2: toon({ color: 0x9a9db4 }),
  mustard: triToon(ctex(P.grassTex(41, 512, "#d9b93c")), 10), paddy: triToon(ctex(P.grassTex(42, 512, "#7fa84a")), 10),
};
const world = []; // meshes that get inked
const addW = (mesh, cast = true, recv = true) => { mesh.castShadow = cast; mesh.receiveShadow = recv; mesh.layers.set(0); scene.add(mesh); world.push(mesh); return mesh; };

// ---------- world ----------
// Wheatbelt geography lives in geo.js (shared with story.js).
const rnd = P.rng(77);
const box = (w, h, d, mat, x, y, z, cast = true, recv = true) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); return addW(m, cast, recv); };
const plane = (w, d, mat, x, y, z) => { const g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2); const m = new THREE.Mesh(g, mat); m.position.set(x, y, z); return addW(m, false, true); };

// Halifax 1917: a green-brown plain, the shore road along the water, Richmond
// Street running south from Pier 6, and the railway bed to the west.
{
  const top = new THREE.Mesh(new THREE.CircleGeometry(420, 56), MAT.grass);
  top.rotation.x = -Math.PI / 2; top.position.y = 0.02; addW(top, false, true);
  for (const [cx, cz, r] of [[0, -8, 11], [-22, 18, 9], [26, 55, 13]]) {
    const d = new THREE.Mesh(new THREE.CircleGeometry(r, 30), MAT.dirt);
    d.rotation.x = -Math.PI / 2; d.position.set(cx, 0.045, cz); addW(d, false, true);
  }
  plane(4.2, 48, MAT.lane, 0, 0.04, 16);          // Richmond Street
  box(150, 0.05, 3.4, MAT.lane, 0, 0.04, -6.5);    // the shore road
}
// scattered dry rocks
{
  const geo = new THREE.DodecahedronGeometry(1, 0);
  for (let i = 0; i < 22; i++) {
    const a = rnd() * Math.PI * 2, rr = 0.25 + rnd() * 0.7;
    const x = Math.cos(a) * 104 * rr, z = Math.sin(a) * 88 * rr, s = 0.4 + rnd() * rnd() * 1.1;
    const m = new THREE.Mesh(geo, MAT.boulder);
    m.scale.set(s * (0.8 + rnd() * 0.6), s * (0.55 + rnd() * 0.4), s * (0.8 + rnd() * 0.6));
    m.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3);
    m.position.set(x, groundAt(x, z) + s * 0.15, z);
    addW(m);
  }
}
// ---------- the farm: potato patch (rows at centre -6, -14) + farmhouse ----------
// triangular prism geometry (tent / roof): cross-section triangle in XY, extruded along z
const prismGeo = (w, h, l) => {
  const x = w / 2, z = l / 2;
  const A = [-x, 0, -z], B = [x, 0, -z], C = [0, h, -z], D = [-x, 0, z], E = [x, 0, z], F = [0, h, z];
  const tris = [A, C, B, D, E, F, A, D, F, A, F, C, B, C, F, B, F, E, A, B, E, A, E, D];
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(tris.flat(), 3));
  g.computeVertexNormals();
  return g;
};
const prism = (w, h, l, mat, x, y, z, rotY = 0) => { const m = new THREE.Mesh(prismGeo(w, h, l), mat); m.position.set(x, y, z); m.rotation.y = rotY; return addW(m); };
// ---------- Halifax 1917: brick warehouses, the harbour, Richmond Street, the railway ----------
const ironMat = toon({ color: 0xb7babd });
const stoneMat = triToon(TEX.rock, 5, 0xb8ab98);
const brickMat = triToon(TEX.rock2, 4, 0xa85a38);
const slateMat = toon({ color: 0x4a4a58 });

// a brick warehouse: brick box, flat roof, a grid of dark windows; rotY turns the front
const warehouse = (x, z, w, d, h, rotY = 0) => {
  const g = new THREE.Group();
  const walls = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), brickMat); walls.position.y = h / 2; g.add(walls);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(w * 1.04, 0.4, d * 1.04), slateMat); roof.position.y = h + 0.2; g.add(roof);
  const winM = toon({ color: 0x2a2f3a });
  const cols = Math.max(2, Math.round(w / 2.2)), rows = Math.max(2, Math.round(h / 2.4));
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.3, 0.1), winM);
    win.position.set(-w / 2 + (i + 0.5) * (w / cols), 1.2 + j * (h - 1.6) / Math.max(1, rows - 1), d / 2 + 0.03); g.add(win);
  }
  const door = new THREE.Mesh(new THREE.BoxGeometry(w * 0.18, h * 0.32, 0.12), MAT.door); door.position.set(0, h * 0.16, d / 2 + 0.03); g.add(door);
  g.position.set(x, 0, z); g.rotation.y = rotY;
  g.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; world.push(o); } });
  scene.add(g);
};
// ---------- Halifax 1917: the harbour, Pier 6, Richmond, the railway yard ----------
// The harbour water lies north (z < -12). Pier 6 juts into it at x ~ 0.
// Richmond Street runs south from the pier (z 0..34) with wooden houses.
// The railway yard + dispatch office are west (-22, 18); the stopped train waits
// far down the same rails (-22, 46..67). The ruins set is south-east (26, 55);
// Tufts Cove's little village is on the east shore (30, -4); the anchor shaft
// lies in a field east (38, 30); the Boston Common tree set is west (-40, 55).

// the harbour: a broad sheet of cold grey-blue water to the north
{
  const water = new THREE.Mesh(new THREE.PlaneGeometry(560, 190), toon({ color: 0x39586b }));
  water.rotation.x = -Math.PI / 2; water.position.set(0, 0.04, -107); addW(water, false, true);
  const shore = new THREE.Mesh(new THREE.PlaneGeometry(560, 5), MAT.dirt);
  shore.rotation.x = -Math.PI / 2; shore.position.set(0, 0.03, -10.5); addW(shore, false, true);
}
// Dartmouth shore: a low silhouette town across the water (z ~ -70)
for (let i = 0; i < 9; i++) {
  const w = 6 + (i % 3) * 2, h = 3.5 + (i % 4);
  box(w, h, 5, i % 2 ? stoneMat : brickMat, -48 + i * 12, h / 2, -70);
  prism(w, 1.6, 5, slateMat, -48 + i * 12, h, -70);
}
// Pier 6: a timber platform on posts at the foot of Richmond Street
{
  box(10, 0.5, 9, MAT.wood, 0, 0.45, -11);
  for (const [px, pz] of [[-4.5, -14.5], [4.5, -14.5], [-4.5, -8], [4.5, -8], [0, -14.5], [0, -8]]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 1.6, 7), MAT.trunk);
    post.position.set(px, -0.3, pz); addW(post);
  }
  for (let i = 0; i < 5; i++) box(0.7, 0.7, 0.7, MAT.wood, -3.5 + i * 1.1, 1.05, -13.5); // crates
  for (let i = 0; i < 3; i++) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.9, 9), ironMat); b.position.set(3.6, 1.15, -9.5 - i * 0.8); addW(b); } // barrels
}
// waterfront warehouses flanking the pier
warehouse(-20, 2, 8, 7, 7, Math.PI / 2);
warehouse(-20, 13, 8, 7, 6.5, Math.PI / 2);

// a Richmond wooden house: painted box, prism roof, chimney, dark windows; rotY turns the front
const houseCols = [0xc8b89a, 0x9fb4c4, 0xc4a29a, 0xa8b89a, 0xd0c4a8, 0xb0a0b8];
const house = (x, z, rotY = 0, ci = 0) => {
  const g = new THREE.Group();
  const walls = new THREE.Mesh(new THREE.BoxGeometry(5, 3.6, 4.4), toon({ color: houseCols[ci % houseCols.length] }));
  walls.position.y = 1.8; g.add(walls);
  const roof = new THREE.Mesh(prismGeo(5.4, 1.8, 4.8), slateMat); roof.position.y = 3.6; g.add(roof);
  const chim = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.1, 0.5), brickMat); chim.position.set(1.2, 4.9, 0); g.add(chim);
  const winM = toon({ color: 0x2a2f3a });
  for (const wx of [-1.4, 1.4]) { const win = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.1, 0.1), winM); win.position.set(wx, 2.2, 2.23); g.add(win); }
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.9, 0.1), MAT.door); door.position.set(0, 0.95, 2.23); g.add(door);
  g.position.set(x, 0, z); g.rotation.y = rotY;
  g.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; world.push(o); } });
  scene.add(g);
};
// Richmond Street: houses facing the street, running south from the pier
house(-7.5, 4, Math.PI / 2, 0); house(7.5, 4, -Math.PI / 2, 1);
house(-7.5, 12, Math.PI / 2, 2); house(7.5, 12, -Math.PI / 2, 3);
house(-7.5, 20, Math.PI / 2, 4); house(7.5, 20, -Math.PI / 2, 5);
house(-7.5, 28, Math.PI / 2, 1); house(7.5, 28, -Math.PI / 2, 0);
// Tufts Cove: three small dwellings on the east shore
house(30, -4, -Math.PI / 2, 3); house(33, 3, -Math.PI / 2, 4); house(28, 10, -Math.PI / 2, 5);

// ---------- the railway: rails running north-south at x = -22, the dispatch
// office at (-22, 18), the stopped passenger train far south (-22, 46..67) ----------
{
  const steel = toon({ color: 0x6a6e73 });
  for (const dx of [-0.75, 0.75]) box(0.12, 0.1, 130, steel, -27.5 + dx, 0.08, 15);
  for (let i = 0; i < 44; i++) box(2.2, 0.06, 0.5, MAT.trunk, -27.5, 0.03, -42 + i * 3);
  for (const pz of [-20, 0, 20, 40]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 5.2, 7), MAT.trunk);
    pole.position.set(-29.8, 2.6, pz); addW(pole);
    box(1.4, 0.09, 0.09, MAT.trunk, -29.8, 4.9, pz);
  }
}
// the dispatch office: three walls, a desk with the telegraph key, open to the south
{
  box(9, 0.12, 8, MAT.dirt, -22, 0.06, 18);
  box(9, 3.2, 0.4, brickMat, -22, 1.6, 14.2);
  box(0.4, 3.2, 8, brickMat, -26.3, 1.6, 18);
  box(0.4, 3.2, 8, brickMat, -17.7, 1.6, 18);
  box(9.4, 0.35, 8.4, slateMat, -22, 3.35, 18);
  box(2.6, 0.12, 1.1, MAT.wood, -22, 0.8, 17.2);                    // the desk
  for (const [tx, tz] of [[-23.1, 16.9], [-20.9, 16.9], [-23.1, 17.5], [-20.9, 17.5]]) box(0.12, 0.8, 0.12, MAT.wood, tx, 0.4, tz);
  box(0.5, 0.18, 0.35, ironMat, -22, 0.95, 17.2);                   // the telegraph key
  box(0.6, 0.5, 0.6, MAT.wood, -20.8, 0.25, 18.6);                  // stool
  const win = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.2, 0.1), toon({ color: 0x3a4250 }));
  win.position.set(-22, 2.1, 14.0); addW(win, false, false);
}
// the stopped train at Rockingham: locomotive + three coaches, waiting on the rails
{
  const loco = new THREE.Group();
  const boiler = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 3.6, 12), toon({ color: 0x23272c }));
  boiler.rotation.x = Math.PI / 2; boiler.position.set(0, 1.35, -0.6); loco.add(boiler);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.9, 1.6), toon({ color: 0x2c3138 })); cab.position.set(0, 1.55, 1.7); loco.add(cab);
  const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 0.9, 8), ironMat); stack.position.set(0, 2.5, -2.0); loco.add(stack);
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.5, 5.4), toon({ color: 0x1d2126 })); base.position.set(0, 0.45, 0); loco.add(base);
  loco.position.set(-27.5, 0, 46); loco.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; world.push(o); } }); scene.add(loco);
  for (let i = 0; i < 3; i++) {
    const c = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.0, 6), toon({ color: i % 2 ? 0x5d3b2a : 0x64452e })); body.position.y = 1.45; c.add(body);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.25, 6.3), slateMat); roof.position.y = 2.55; c.add(roof);
    const winM = toon({ color: 0x8a97a8 });
    for (let k = 0; k < 4; k++) { const win = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.7, 0.9), winM); win.position.set(1.11, 1.7, -2.2 + k * 1.45); c.add(win); }
    c.position.set(-27.5, 0, 53.5 + i * 7);
    c.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; world.push(o); } }); scene.add(c);
  }
}
// ---------- the ruins set (26, 55): Richmond after — rubble, broken houses, snapped poles ----------
{
  for (let i = 0; i < 26; i++) {
    const a = rnd() * Math.PI * 2, rr = 3 + rnd() * 9;
    const x = 26 + Math.cos(a) * rr, z = 55 + Math.sin(a) * rr * 0.7, s = 0.4 + rnd() * 1.1;
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 0), MAT.boulder);
    m.scale.set(s * 1.3, s * 0.5, s); m.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3); m.position.set(x, s * 0.2, z); addW(m);
  }
  const broken = (x, z, rot, tilt) => {
    const g = new THREE.Group();
    const walls = new THREE.Mesh(new THREE.BoxGeometry(5, 2.6, 4.4), toon({ color: 0x8a7a68 })); walls.position.y = 1.3; g.add(walls);
    const roof = new THREE.Mesh(prismGeo(5.4, 1.6, 4.8), toon({ color: 0x3c3c44 })); roof.position.set(0.7, 2.4, 0); roof.rotation.z = 0.28; g.add(roof);
    g.position.set(x, 0, z); g.rotation.y = rot; g.rotation.z = tilt;
    g.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; world.push(o); } }); scene.add(g);
  };
  broken(20, 50, 0.4, 0.05); broken(32, 58, -0.3, -0.06); broken(26, 63, 0.9, 0.04);
  for (const [px, pz, rz] of [[22, 60, 0.9], [30, 49, 1.2]]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 4.4, 7), MAT.trunk);
    pole.position.set(px, 1.1, pz); pole.rotation.z = rz; addW(pole);
  }
  for (let i = 0; i < 7; i++) box(2.6, 0.22, 0.3, MAT.trunk, 24 + rnd() * 6, 0.25 + rnd() * 0.3, 52 + rnd() * 7); // fallen beams
}
// the tug Stella Maris, moored by the pier
{
  const g = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.0, 5), toon({ color: 0x2e3438 })); hull.position.y = 0.3; g.add(hull);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.1, 1.6), toon({ color: 0xd8d2c4 })); cab.position.set(0, 1.3, -0.4); g.add(cab);
  const fun = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 1.2, 8), ironMat); fun.position.set(0, 1.7, 0.7); g.add(fun);
  g.position.set(13.5, -0.2, -25); g.rotation.y = 0.4;
  g.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; world.push(o); } }); scene.add(g);
}
// a small rowboat for the Mont-Blanc's crew, near the east shore
{
  const g = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.85, 4.2), toon({ color: 0x6e5136 })); hull.position.y = 0.25; g.add(hull);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.1, 0.5), MAT.wood); seat.position.set(0, 0.35, 0); g.add(seat);
  g.position.set(10, 0.1, -16); g.rotation.y = -0.5;
  g.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; world.push(o); } }); scene.add(g);
}
// the anchor shaft, half-buried in a field east of the harbour (38, 30)
{
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 4.6, 8), toon({ color: 0x4a4238 }));
  shaft.position.set(38, 0.9, 30); shaft.rotation.z = 0.7; addW(shaft);
  box(1.6, 0.18, 0.18, toon({ color: 0x4a4238 }), 37.2, 1.9, 30);
}
// Boston Common, far west (-40, 55): lawns, lamps, and the great Christmas tree
{
  const lawn = new THREE.Mesh(new THREE.CircleGeometry(13, 26), MAT.grass);
  lawn.rotation.x = -Math.PI / 2; lawn.position.set(-40, 0.05, 55); addW(lawn, false, true);
  const pine = (x, z, s) => {
    const g = new THREE.Group();
    const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.16 * s, 0.24 * s, 1.4 * s, 7), MAT.trunk); tr.position.y = 0.7 * s; g.add(tr);
    for (let i = 0; i < 3; i++) { const c = new THREE.Mesh(new THREE.ConeGeometry((2.2 - i * 0.55) * s, 2.0 * s, 9), toon({ color: 0x2e5230 })); c.position.y = (1.6 + i * 1.25) * s; g.add(c); }
    g.position.set(x, 0, z); g.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; world.push(o); } }); scene.add(g);
  };
  pine(-40, 55, 2.6);                       // the great tree
  pine(-48, 48, 1.2); pine(-33, 62, 1.1); pine(-47, 63, 0.9);
  for (const [lx, lz] of [[-45, 50], [-35, 50], [-45, 60], [-35, 60]]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 3.2, 7), ironMat);
    pole.position.set(lx, 1.6, lz); addW(pole);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 8), toon({ color: 0xffe9a8 }));
    lamp.position.set(lx, 3.35, lz); addW(lamp, false, false);
  }
}
// Coleman's memorial stone on the hill above the yard (-16, 6)
{
  box(1.1, 1.3, 0.35, stoneMat, -16, 0.65, 6);
  box(1.3, 0.18, 0.6, stoneMat, -16, 0.09, 6);
}
// ---------- street lamps on Commercial Street ----------
for (const [lx, lz] of [[-5, -2], [5, -2], [-5, 16], [5, 16]]) {
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 3.2, 7), ironMat);
  pole.position.set(lx, 1.6, lz); addW(pole);
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 8), toon({ color: 0xffe9a8 }));
  lamp.position.set(lx, 3.35, lz); addW(lamp, false, false);
}
const flags = []; // London 1814: no flags on the brewery street
// trees on the rims and banks
const tree = (x, z, s) => {
  const g = new THREE.Group(), y0 = groundAt(x, z, 0);
  const t = new THREE.Mesh(new THREE.CylinderGeometry(0.14 * s, 0.22 * s, 2.2 * s, 7), MAT.trunk); t.position.y = 1.1 * s; g.add(t);
  for (let i = 0; i < 3; i++) {
    const b = new THREE.Mesh(new THREE.IcosahedronGeometry(s * (0.8 + rnd() * 0.4), 1), rnd() < 0.5 ? MAT.leaf : MAT.leaf2);
    b.position.set((rnd() - 0.5) * s * 1.1, (2.4 + rnd() * 0.9) * s, (rnd() - 0.5) * s * 1.1); b.scale.y = 0.78; g.add(b);
  }
  g.position.set(x, y0, z);
  g.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; world.push(o); } });
  scene.add(g);
};
for (let i = 0; i < 64; i++) {
  const a = rnd() * Math.PI * 2, rr = 0.25 + rnd() * 0.55;
  const x = Math.cos(a) * 104 * rr, z = Math.sin(a) * 88 * rr;
  if (z < -8 && x > -70 && x < 70) continue;               // the harbour water + shore
  if (x > -12 && x < 12 && z > -16 && z < 36) continue;     // Pier 6 + Richmond Street
  if (x > -37 && x < -13 && z > -48 && z < 72) continue;    // the railway + office + train
  if (x > 12 && x < 40 && z > 42 && z < 68) continue;       // the ruins set
  if (x > 22 && x < 40 && z > -10 && z < 14) continue;      // Tufts Cove
  if (x > 8 && x < 22 && z > 6 && z < 20) continue;         // the wave-shot camera clearing
  if (x > 33 && x < 43 && z > 25 && z < 35) continue;       // the anchor field
  if (x > -54 && x < -26 && z > 41 && z < 69) continue;     // Boston Common
  tree(x, z, 1.1 + rnd() * 1.4);
}
// distant hills
for (let i = 0; i < 16; i++) {
  const a = (i / 16) * Math.PI * 2 + rnd() * 0.3, r = 700 + rnd() * 350;
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), i % 2 ? MAT.hill : MAT.hill2);
  m.scale.set(120 + rnd() * 160, 40 + rnd() * 70, 80 + rnd() * 80); m.position.set(Math.cos(a) * r, -10, Math.sin(a) * r - 150);
  addW(m, false, false);
}
// set pieces: the Mont-Blanc (world.ships[0]), the Imo (world.ships[1]) and the
// harbour wave (world.ships[2]) — each positioned per frame by the story.
// Group origins are the prop's base centre; ships ride at y ~ -0.55 by default.
const shipMeshes = [];
{
  const buildShip = (hullCol, len, barrels) => {
    const g = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.3, len), toon({ color: hullCol }));
    hull.position.y = 0.8; g.add(hull);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.18, len * 0.98), toon({ color: 0x6e5136 }));
    deck.position.y = 2.0; g.add(deck);
    const castle = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.5, 3), toon({ color: 0xd8d2c4 }));
    castle.position.set(0, 2.85, len * 0.08); g.add(castle);
    const funnel = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 2.2, 10), toon({ color: 0x8c2f22 }));
    funnel.position.set(0, 4.1, len * 0.08); g.add(funnel);
    for (const mz of [-len * 0.32, len * 0.34]) {
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 6.4, 7), MAT.trunk);
      mast.position.set(0, 5.1, mz); g.add(mast);
      const yard = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.09, 0.09), MAT.trunk);
      yard.position.set(0, 7.1, mz); g.add(yard);
    }
    if (barrels) for (let i = 0; i < 6; i++) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.95, 9), toon({ color: 0x7a4a26 }));
      b.position.set(i % 2 ? 0.9 : -0.9, 2.55, -len * 0.3 + Math.floor(i / 2) * 1.1); g.add(b);
    }
    g.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; world.push(o); } });
    g.visible = false;
    scene.add(g);
    return g;
  };
  shipMeshes.push(buildShip(0x3a3f45, 15, true));    // the Mont-Blanc, barrels of benzol on deck
  shipMeshes.push(buildShip(0x707880, 17, false));   // the Imo, longer and lighter, in ballast
  // the harbour wave: a cold sea wall with a foaming crest, 14 m wide
  const buildWave = () => {
    const g = new THREE.Group();
    const sea = toon({ color: 0x33525f });
    const wall = new THREE.Mesh(new THREE.BoxGeometry(14, 4.2, 2.6), sea);
    wall.position.y = 2.1; g.add(wall);
    const crest = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 14, 12), sea);
    crest.rotation.z = Math.PI / 2; crest.position.y = 4.4; g.add(crest);
    const foam = toon({ color: 0xcfe0e6 });
    for (const [dx, dy, s] of [[-5, 5.1, 0.8], [-1.5, 5.5, 1.0], [2.5, 5.2, 0.8], [5.5, 5.4, 0.9]]) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(s, 8, 6), foam);
      b.position.set(dx, dy, 0); g.add(b);
    }
    g.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; world.push(o); } });
    g.visible = false;
    scene.add(g);
    return g;
  };
  shipMeshes.push(buildWave());
}
// route/short-road dummies: this story has no map view, but renderFrame touches these handles every frame
const shortRoad = { visible: false };
const routeDummy = () => ({ mesh: { visible: false }, mat: { uniforms: { reveal: { value: 0 }, alpha: { value: 1 } } }, L: 1 });
const routeLong = routeDummy(), routeShort = routeDummy();

// ---------- progress: the render tick (flags wave, the plain is never still) ----------
let tick = 0;
const setProgress = (p) => {
  void p;
  tick++;
};
setProgress(0);


// ---------- sky + clouds ----------
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { top: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3() }, sunCol: { value: new THREE.Color() }, sunSize: { value: 0 } },
  vertexShader: "varying vec3 vD; void main(){ vD = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }",
  fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 hor; uniform vec3 sunDir; uniform vec3 sunCol; uniform float sunSize; varying vec3 vD;
  void main(){ float h = clamp(vD.y, 0.0, 1.0); vec3 c = mix(mix(hor, mid, smoothstep(0.0, 0.22, h)), top, smoothstep(0.18, 0.85, h));
    float s = max(dot(normalize(vD), sunDir), 0.0); c += sunCol * (pow(s, 12.0) * 0.35 + smoothstep(1.0 - sunSize, 1.0 - sunSize * 0.7, s) * 2.0);
    gl_FragColor = vec4(c, 1.0); }`,
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(2000, 32, 16), skyMat);
sky.layers.set(NOINK); sky.renderOrder = -1; sky.frustumCulled = false; scene.add(sky);
const clouds = [];
for (let i = 0; i < 10; i++) {
  const t = ctex(P.cloudCanvas(i + 3), false);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.5), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, fog: false }));
  const a = (i / 10) * Math.PI * 2 + 0.3, r = 850 + (i % 3) * 120;
  m.userData.base = [Math.cos(a) * r, 160 + (i % 4) * 45, Math.sin(a) * r - 100]; m.scale.setScalar(260 + (i % 3) * 90);
  m.layers.set(NOINK); scene.add(m); clouds.push(m);
}

// ---------- lights ----------
const hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, 1);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.04;
scene.add(sun); scene.add(sun.target);

// ---------- cards ----------
const SC = 0.00225; // metres per design unit
const cards = new Map();
const drawFn = {
  front: (p, a) => T.bodyFrontX(p, a.outfit, a.opts),
  side: (p, a) => T.bodySideX(p, a.outfit, a.opts),
  pig: (p, a) => T.drawPig(p, a.outfit, a.opts),
  emu: (p, a) => T.drawEmu(p, a.outfit, a.opts),
};
const blobTex = (() => { const c = document.createElement("canvas"); c.width = c.height = 128; T.fxBlob(new T.Pen(c.getContext("2d")), "#7d7f96"); return ctex(c, false); })();
const multiply = (map) => new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, fog: false, polygonOffset: true, polygonOffsetFactor: -2 });
const ndCardMat = (map, pullU) => new THREE.ShaderMaterial({
  uniforms: { map: { value: map }, uPull: pullU }, side: THREE.DoubleSide,
  vertexShader: "uniform float uPull; varying vec2 vUv; varying float vZ; void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position,1.0); float d = length(mv.xyz); mv.xyz *= max(0.15, (d - uPull) / d); vZ = -mv.z; gl_Position = projectionMatrix * mv; }",
  fragmentShader: "uniform sampler2D map; varying vec2 vUv; varying float vZ; void main(){ if (texture2D(map, vUv).a < 0.5) discard; gl_FragColor = vec4(0.0, 0.0, 0.0, vZ); }",
});
const getCard = (id, DW, DH) => {
  let c = cards.get(id);
  if (c && c.DW === DW && c.DH === DH) return c;
  if (c) { scene.remove(c.mesh); scene.remove(c.blob); }
  const sc = DW > 600 ? 1.6 : 2;
  const cv = document.createElement("canvas"); cv.width = Math.round(DW * sc); cv.height = Math.round(DH * sc);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const geo = new THREE.PlaneGeometry(DW * SC, DH * SC); geo.translate(0, (DH * SC) / 2 - 25 * SC, 0);
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.5, side: THREE.DoubleSide });
  const pullU = { value: 0.3 };
  mat.customProgramCacheKey = () => "cardpull";
  mat.onBeforeCompile = (sh) => { sh.uniforms.uPull = pullU; sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform float uPull;").replace("#include <project_vertex>", "#include <project_vertex>\n{ float d = length(mvPosition.xyz); mvPosition.xyz *= max(0.15, (d - uPull) / d); gl_Position = projectionMatrix * mvPosition; }"); };
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.order = "YXZ"; mesh.castShadow = true; mesh.layers.set(NOINK);
  mesh.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: tex, alphaTest: 0.5, side: THREE.DoubleSide });
  mesh.userData.nd = ndCardMat(tex, pullU);
  const bg = new THREE.PlaneGeometry(1.1, 0.55); bg.rotateX(-Math.PI / 2);
  const blob = new THREE.Mesh(bg, multiply(blobTex)); blob.layers.set(NOINK);
  scene.add(mesh); scene.add(blob);
  c = { id, DW, DH, sc, cv, g: cv.getContext("2d"), tex, mesh, blob, key: "", pullU };
  cards.set(id, c);
  return c;
};
const fxCards = new Map();
const fxDraw = {
  burst: (p, s) => T.fxBurst(p, s.t, s.col || "#fff3b0"), puff: (p, s) => T.fxPuff(p, s.t), chips: (p, s) => T.fxChips(p, s.t, s.seed || 1),
  shards: (p, s) => T.fxShards(p, s.seed || 1), pot: (p) => T.fxPot(p), bird: (p, s) => T.fxBird(p, s.t), smoke: (p, s) => T.fxSmoke(p, s.t),
  glow: (p) => T.fxGlow(p), hammer: (p) => T.fxHammerProp(p),
};
const FXSIZE = { burst: [500, 500], puff: [300, 300], chips: [400, 400], shards: [400, 200], pot: [300, 300], bird: [200, 100], smoke: [300, 600], glow: [256, 256], hammer: [420, 200] };
const getFx = (id, kind) => {
  let c = fxCards.get(id);
  if (c && c.kind === kind) return c;
  const [w, h] = FXSIZE[kind];
  const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, h / w), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: kind !== "glow", blending: kind === "glow" ? THREE.AdditiveBlending : THREE.NormalBlending }));
  mesh.layers.set(NOINK); scene.add(mesh);
  c = { id, kind, cv, g: cv.getContext("2d"), tex, mesh, key: "" };
  fxCards.set(id, c);
  return c;
};

// ---------- post ----------
const rtColor = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 });
const rtND = new THREE.WebGLRenderTarget(W, H, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
const rtPost = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType });
const ndWorld = new THREE.ShaderMaterial({
  side: THREE.DoubleSide,
  vertexShader: "varying vec3 vN; varying float vZ; void main(){ vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position,1.0); vZ = -mv.z; gl_Position = projectionMatrix * mv; }",
  fragmentShader: "varying vec3 vN; varying float vZ; void main(){ vec3 n = normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0); gl_FragColor = vec4(n, vZ); }",
});
const FSV = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";
const fsScene = new THREE.Scene(), fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const fsQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); fsQuad.frustumCulled = false; fsScene.add(fsQuad);
const inkMat = new THREE.ShaderMaterial({
  uniforms: {
    tColor: { value: rtColor.texture }, tND: { value: rtND.texture }, texel: { value: new THREE.Vector2(1 / W, 1 / H) }, px: { value: PX },
    inkCol: { value: new THREE.Color(0x0b0a0c) }, fogCol: { value: new THREE.Color() }, sat: { value: 1.08 }, expo: { value: 1 },
    lift: { value: new THREE.Vector3(0.02, 0.025, 0.05) }, gain: { value: new THREE.Vector3(1, 1, 1) }, vign: { value: 0.18 }, flash: { value: 0 }, inkK: { value: 1 }, dbg: { value: 0 },
  },
  vertexShader: FSV,
  fragmentShader: `uniform sampler2D tColor; uniform sampler2D tND; uniform vec2 texel; uniform float px; uniform vec3 inkCol; uniform vec3 fogCol;
  uniform float sat; uniform float expo; uniform vec3 lift; uniform vec3 gain; uniform float vign; uniform float flash; uniform float inkK; uniform float dbg; varying vec2 vUv;
  vec3 shoulder(vec3 x){ return mix(x, 0.78 + 0.3 * (1.0 - exp(-(x - 0.78) / 0.3)), step(0.78, x)); }
  void main(){
    vec3 c = texture2D(tColor, vUv).rgb * expo;
    vec4 nd = texture2D(tND, vUv); float zc = nd.a > 0.0 ? nd.a : 1e5; vec3 nc = nd.xyz;
    float ink = 0.0;
    if (dot(nc, nc) > 0.25 && zc < 4000.0) {
      float w = mix(5.0, 3.2, smoothstep(1.8, 4.5, log(zc))) * px;
      float bD = 99.0, bC = 99.0;
      for (int d = 0; d < 4; d++) {
        vec2 st = d == 0 ? vec2(1.0, 0.0) : d == 1 ? vec2(0.0, 1.0) : d == 2 ? vec2(0.7071, 0.7071) : vec2(0.7071, -0.7071);
        for (int s = 1; s <= 6; s++) {
          float fs = float(s);
          float fl = fs * (d > 1 ? 1.4142 : 1.0);
          if (fl > w + 1.0) break;
          vec2 o = st * texel * fs;
          vec4 a = texture2D(tND, vUv + o), b = texture2D(tND, vUv - o);
          if (a.a <= 0.0) a.a = 1e5; if (b.a <= 0.0) b.a = 1e5;
          float k = 2.0 - zc / a.a - zc / b.a;
          if (k > 0.02) bD = min(bD, fl);
          if (dot(a.xyz, a.xyz) > 0.25 && abs(a.a - zc) < zc * 0.03 && dot(a.xyz, nc) < 0.7) bC = min(bC, fl);
          if (dot(b.xyz, b.xyz) > 0.25 && abs(b.a - zc) < zc * 0.03 && dot(b.xyz, nc) < 0.7) bC = min(bC, fl);
        }
      }
      float iD = 1.0 - smoothstep(w - 0.6, w + 0.4, bD);
      float iC = (1.0 - smoothstep(w * 0.7 - 0.6, w * 0.7 + 0.4, bC)) * 0.85;
      ink = max(iD, iC) * (1.0 - smoothstep(170.0, 560.0, zc)) * inkK;
    }
    vec3 ic = mix(inkCol, fogCol * 0.55, 0.3 * smoothstep(60.0, 400.0, zc));
    c = mix(c, ic, ink);
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = mix(vec3(l), c, sat);
    c = c * gain + lift * (1.0 - clamp(c, 0.0, 1.0));
    c = shoulder(c);
    vec2 q = (vUv - 0.5) * vec2(1.0, 0.75); // landscape: axes swapped vs the portrait kit so corner falloff is unchanged
    c *= 1.0 - vign * smoothstep(0.25, 0.75, length(q));
    c = mix(c, vec3(1.0), flash);
    if (dbg > 0.5) c = vec3(ink, zc / 60.0, dot(nc, nc));
    gl_FragColor = vec4(c, 1.0);
  }`,
});
const dofMat = new THREE.ShaderMaterial({
  uniforms: { tColor: { value: rtPost.texture }, tND: { value: rtND.texture }, texel: { value: new THREE.Vector2(1 / W, 1 / H) }, focus: { value: 10 }, cInf: { value: 0 }, cMax: { value: 18 } },
  vertexShader: FSV,
  fragmentShader: `uniform sampler2D tColor; uniform sampler2D tND; uniform vec2 texel; uniform float focus; uniform float cInf; uniform float cMax; varying vec2 vUv;
  float coc(float z){ z = z > 0.0 ? z : 1e5; return min(cMax, cInf * abs(1.0 - focus / max(z, 0.05))); }
  vec3 enc(vec3 c){ c = clamp(c, 0.0, 1.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
  void main(){
    vec3 c0 = texture2D(tColor, vUv).rgb;
    float cc = coc(texture2D(tND, vUv).a);
    if (cInf < 0.3 || cc < 0.6) { gl_FragColor = vec4(enc(c0), 1.0); return; }
    vec3 acc = c0; float ws = 1.0;
    for (int i = 0; i < 48; i++) {
      float fi = float(i) + 0.5, r = sqrt(fi / 48.0) * cc, a = fi * 2.39996;
      vec2 uv = vUv + vec2(cos(a), sin(a)) * r * texel;
      float cq = coc(texture2D(tND, uv).a);
      float w = clamp(cq - r + 1.0, 0.0, 1.0);
      acc += texture2D(tColor, uv).rgb * w; ws += w;
    }
    gl_FragColor = vec4(enc(acc / ws), 1.0);
  }`,
});

// ---------- per-frame ----------
const v3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const col = (c) => new THREE.Color(c);
const applyLight = (L, S) => {
  const d = new THREE.Vector3(Math.cos(L.el * Math.PI / 180) * Math.cos(L.az * Math.PI / 180), Math.sin(L.el * Math.PI / 180), Math.cos(L.el * Math.PI / 180) * Math.sin(L.az * Math.PI / 180)).normalize();
  sun.color.setRGB(L.sun[0], L.sun[1], L.sun[2]); sun.intensity = Math.PI;
  hemi.color.setRGB(L.amb[0], L.amb[1], L.amb[2]); hemi.groundColor.setRGB(L.gnd[0], L.gnd[1], L.gnd[2]); hemi.intensity = Math.PI;
  const c = v3(S.shadow.c), r = S.shadow.r;
  sun.position.copy(c).addScaledVector(d, 200); sun.target.position.copy(c);
  const sc = sun.shadow.camera; sc.left = -r; sc.right = r; sc.top = r; sc.bottom = -r; sc.near = 1; sc.far = 420; sc.updateProjectionMatrix();
  skyMat.uniforms.top.value.copy(col(L.top)).convertSRGBToLinear(); skyMat.uniforms.hor.value.copy(col(L.hor)).convertSRGBToLinear(); skyMat.uniforms.mid.value.copy(col(L.mid)).convertSRGBToLinear();
  skyMat.uniforms.sunDir.value.copy(d); skyMat.uniforms.sunCol.value.setRGB(L.sun[0] * 0.6, L.sun[1] * 0.5, L.sun[2] * 0.4); skyMat.uniforms.sunSize.value = L.disc || 0;
  scene.fog.color.copy(col(L.hor)).convertSRGBToLinear(); scene.fog.near = L.fog[0]; scene.fog.far = L.fog[1];
  inkMat.uniforms.fogCol.value.copy(scene.fog.color);
  inkMat.uniforms.sat.value = L.sat; inkMat.uniforms.expo.value = L.expo ?? 1;
  inkMat.uniforms.lift.value.set(L.lift[0], L.lift[1], L.lift[2]); inkMat.uniforms.gain.value.set(L.gain[0], L.gain[1], L.gain[2]);
  return d;
};

const camRightOf = () => { const r = new THREE.Vector3(); camera.matrixWorld.extractBasis(r, new THREE.Vector3(), new THREE.Vector3()); return r; };

window.renderFrame = (f) => {
  const S = frameState(f);
  setProgress(S.world.progress);
  shortRoad.visible = !!S.world.short;
  for (const [r, v] of [[routeLong, S.world.routeLong], [routeShort, S.world.routeShort]]) {
    r.mesh.visible = !!v && v.reveal > 0;
    if (v) { r.mat.uniforms.reveal.value = v.reveal * r.L; r.mat.uniforms.alpha.value = v.alpha ?? 1; }
  }
  // camera
  camera.position.set(...S.cam.pos); camera.up.set(0, 1, 0); camera.lookAt(...S.cam.look);
  camera.fov = S.cam.fov; camera.updateProjectionMatrix();
  if (S.cam.roll) camera.rotateZ((S.cam.roll * Math.PI) / 180);
  camera.updateMatrixWorld();
  const camR = camRightOf();
  applyLight(S.light, S);
  // set pieces: the coffin, the beer wave, the beer slab (story-driven)
  const shipList = S.world.ships || [];
  for (const [i, m] of shipMeshes.entries()) {
    const s = shipList[i];
    m.visible = !!s;
    if (s) { m.position.set(s.x, s.y ?? -0.55, s.z); m.rotation.y = s.rot || 0; m.rotation.z = Math.sin(tick * 0.05 + i * 1.7) * 0.008; if (s.tilt !== undefined) m.rotation.z = s.tilt; }
  }
  for (const fl of flags) fl.rotation.y = fl.userData.base + Math.sin(tick * 0.09 + fl.userData.ph) * 0.22;
  // cards
  const seen = new Set();
  for (const a of S.actors) {
    const DW = a.wide ? 1000 : 600, DH = a.wide ? 1150 : 1000;
    const c = getCard(a.id, DW, DH); seen.add(a.id);
    const key = a.kind + JSON.stringify(a.opts) + (a.outfitKey || "");
    if (key !== c.key) {
      c.key = key;
      c.g.setTransform(1, 0, 0, 1, 0, 0); c.g.clearRect(0, 0, c.cv.width, c.cv.height);
      c.g.setTransform(c.sc, 0, 0, c.sc, 0, 0); c.g.translate((DW - 600) / 2, DH - 1000);
      drawFn[a.kind](new T.Pen(c.g), a);
      c.tex.needsUpdate = true;
    }
    const y = a.y ?? groundAt(a.pos[0], a.pos[1], S.world.progress);
    c.mesh.position.set(a.pos[0], y + (a.lift || 0), a.pos[1]);
    const s = a.scale || 1;
    let mirror = 1;
    if ((a.kind === "side" || a.kind === "pig" || a.kind === "emu") && a.dir) mirror = a.dir[0] * camR.x + a.dir[1] * camR.z < 0 ? -1 : 1;
    c.mesh.scale.set(s * mirror, s, s);
    c.mesh.rotation.set(0, Math.atan2(camera.position.x - a.pos[0], camera.position.z - a.pos[1]), ((a.roll || 0) * Math.PI) / 180);
    c.mesh.material.color.setRGB(...S.light.card);
    c.pullU.value = a.pull ?? 0.3;
    c.mesh.visible = a.visible !== false;
    c.blob.visible = a.visible !== false && a.blob !== false && !a.lift;
    c.blob.position.set(a.pos[0], groundAt(a.pos[0], a.pos[1], S.world.progress) + 0.03, a.pos[1]);
    c.blob.scale.setScalar(s);
    c.blob.rotation.y = c.mesh.rotation.y;
  }
  for (const [id, c] of cards) if (!seen.has(id)) { c.mesh.visible = false; c.blob.visible = false; }
  // fx
  const seenFx = new Set();
  for (const e of (window.NOFX ? [] : S.fx)) {
    const c = getFx(e.id, e.kind); seenFx.add(e.id);
    const key = JSON.stringify([e.t, e.seed, e.col]);
    if (key !== c.key) {
      c.key = key; c.g.setTransform(1, 0, 0, 1, 0, 0); c.g.clearRect(0, 0, c.cv.width, c.cv.height);
      fxDraw[e.kind](new T.Pen(c.g), e); c.tex.needsUpdate = true;
    }
    c.mesh.position.set(...e.pos);
    if (e.flat) { c.mesh.rotation.set(-Math.PI / 2, 0, e.rot || 0); }
    else { c.mesh.quaternion.copy(camera.quaternion); if (e.rot) c.mesh.rotateZ(e.rot); }
    c.mesh.scale.set(e.size * (e.mirror ? -1 : 1), e.size, e.size);
    c.mesh.material.opacity = e.alpha ?? 1;
    c.mesh.material.color.setRGB(...(e.kind === "glow" ? [1, 1, 1] : S.light.card));
    c.mesh.visible = true;
  }
  for (const [id, c] of fxCards) if (!seenFx.has(id)) c.mesh.visible = false;
  // clouds drift
  for (const [i, m] of clouds.entries()) { const b = m.userData.base; m.position.set(b[0] + f * 0.25 * (1 + (i % 3) * 0.3), b[1], b[2]); m.quaternion.copy(camera.quaternion); m.material.color.setRGB(...S.light.cloud); }
  sky.position.copy(camera.position);

  // pass 1: colour
  renderer.shadowMap.enabled = true; renderer.shadowMap.needsUpdate = true;
  renderer.setRenderTarget(rtColor); renderer.setClearColor(0x000000, 1); renderer.clear();
  renderer.render(scene, camera);
  // pass 2: normal + depth (world inked, cards = depth only, everything else hidden)
  const hidden = [], swapped = [];
  scene.traverse((o) => {
    if (!o.isMesh || !o.visible) return;
    if (o.userData.nd) { swapped.push([o, o.material]); o.material = o.userData.nd; }
    else if (world.includes(o)) { swapped.push([o, o.material]); o.material = ndWorld; }
    else { hidden.push(o); o.visible = false; }
  });
  const fog = scene.fog; scene.fog = null; renderer.shadowMap.enabled = false;
  renderer.setRenderTarget(rtND); renderer.setClearColor(0x000000, 0); renderer.clear();
  renderer.render(scene, camera);
  scene.fog = fog;
  for (const [o, m] of swapped) o.material = m;
  for (const o of hidden) o.visible = true;
  // pass 3: ink + grade
  inkMat.uniforms.dbg.value = window.INKDBG ? 1 : 0;
  inkMat.uniforms.flash.value = S.flash || 0; inkMat.uniforms.vign.value = S.vign ?? 0.18;
  fsQuad.material = inkMat; renderer.setRenderTarget(rtPost); renderer.render(fsScene, fsCam);
  // pass 4: lens blur -> screen
  dofMat.uniforms.focus.value = S.dof.focus; dofMat.uniforms.cInf.value = window.NODOF ? 0 : S.dof.cInf * PX;
  fsQuad.material = dofMat; renderer.setRenderTarget(null); renderer.render(fsScene, fsCam);
  return canvas.toDataURL("image/jpeg", 0.95);
};
window.TOTAL = TOTAL;
window.dbgND = () => { const out = []; const buf = new Float32Array(4); for (const [x, y] of [[540, 1700], [540, 1200], [540, 900], [540, 700], [300, 300], [800, 1500]]) { renderer.readRenderTargetPixels(rtND, x, y, 1, 1, buf); out.push([x, y, ...Array.from(buf).map((v) => +v.toFixed(3))]); } return JSON.stringify(out); };
window.ready = true;
