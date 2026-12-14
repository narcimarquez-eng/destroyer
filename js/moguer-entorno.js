import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { DestructibleBuilding } from './destruccion.js';

const MOGUER_BASE = 'https://narcimarquez-eng.github.io/Moguer-3d/demo/';
const CX0 = 691697.0;
const CY0 = 4127550.0;
const BLANCOS = [0xf4f1ea, 0xf7f4ee, 0xefe9dc, 0xf2eee4];

const IGLESIA_REAL = {
  wx: 112.91,
  wz: 0.70,
  suelo: 49.44,
  giro: -0.90863,
  escalaVec: [29.5, 29.5, 27.8775],
  centroModelo: [-0.1, 0.027, -0.192],
  ocultar: ['ig_plaza', 'ig_palmera', 'ig_farola'],
};

const SANTA_CLARA_REAL = {
  wx: -132.82,
  wz: -135.00,
  suelo: 47.25,
  rotY: 0.813,
  ancho: 88.0,
  cosR: Math.cos(0.813),
  sinR: Math.sin(0.813),
};

const CLIP_PLANOS = [
  { inside: (v, lim) => v[0] >= -lim - 1e-6, hit: (a, b, lim) => (-lim - a[0]) / ((b[0] - a[0]) || 1e-12) },
  { inside: (v, lim) => v[0] <= lim + 1e-6, hit: (a, b, lim) => (lim - a[0]) / ((b[0] - a[0]) || 1e-12) },
  { inside: (v, lim) => v[2] >= -lim - 1e-6, hit: (a, b, lim) => (-lim - a[2]) / ((b[2] - a[2]) || 1e-12) },
  { inside: (v, lim) => v[2] <= lim + 1e-6, hit: (a, b, lim) => (lim - a[2]) / ((b[2] - a[2]) || 1e-12) },
];

const loaderGlbMoguer = (() => {
  const gltf = new GLTFLoader();
  const draco = new DRACOLoader();
  draco.setDecoderPath('./vendor/three/libs/draco/');
  gltf.setDRACOLoader(draco);
  return gltf;
})();

function b64url(b64, tipo) {
  const s = atob(b64);
  const u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return URL.createObjectURL(new Blob([u], { type: tipo }));
}

function interp(x, xs, ys) {
  if (x <= xs[0]) return ys[0];
  for (let i = 1; i < xs.length; i++) {
    if (x <= xs[i]) return ys[i - 1] + (ys[i] - ys[i - 1]) * (x - xs[i - 1]) / (xs[i] - xs[i - 1] || 1);
  }
  return ys[ys.length - 1];
}

function hacerCotaLocal(esc) {
  const { nx, ny, paso, z } = esc.mdt;
  const [cx0, cz0] = esc.caja;
  return (x, zz) => {
    const fx = (x - cx0) / paso - 0.5;
    const fy = (zz - cz0) / paso - 0.5;
    const i = Math.min(Math.max(Math.floor(fx), 0), nx - 2);
    const j = Math.min(Math.max(Math.floor(fy), 0), ny - 2);
    const tx = Math.min(Math.max(fx - i, 0), 1);
    const ty = Math.min(Math.max(fy - j, 0), 1);
    const a = z[j * nx + i] * (1 - tx) + z[j * nx + i + 1] * tx;
    const b = z[(j + 1) * nx + i] * (1 - tx) + z[(j + 1) * nx + i + 1] * tx;
    return a * (1 - ty) + b * ty;
  };
}

function factorNivelSantaClara(wx, wz) {
  const dx = wx - SANTA_CLARA_REAL.wx;
  const dz = wz - SANTA_CLARA_REAL.wz;
  const lx = dx * SANTA_CLARA_REAL.cosR - dz * SANTA_CLARA_REAL.sinR;
  const lz = dx * SANTA_CLARA_REAL.sinR + dz * SANTA_CLARA_REAL.cosR;
  const ax = Math.abs(lx);
  const az = Math.abs(lz);
  if (ax <= 45 && az <= 31) return 1.0;
  if (ax >= 51 || az >= 37) return 0.0;
  const ex = Math.max(0, ax - 45) / 6.0;
  const ez = Math.max(0, az - 31) / 6.0;
  const d = Math.min(1, Math.hypot(ex, ez));
  const t = 1 - d;
  return t * t * (3 - 2 * t);
}

function esEnSolarSantaClara(wx, wz) {
  const dx = wx - SANTA_CLARA_REAL.wx;
  const dz = wz - SANTA_CLARA_REAL.wz;
  const lx = dx * SANTA_CLARA_REAL.cosR - dz * SANTA_CLARA_REAL.sinR;
  const lz = dx * SANTA_CLARA_REAL.sinR + dz * SANTA_CLARA_REAL.cosR;
  return Math.abs(lx) <= 46 && Math.abs(lz) <= 32;
}

function esEnSolarIglesia(wx, wz) {
  return Math.hypot(wx - IGLESIA_REAL.wx, wz - IGLESIA_REAL.wz) < 26;
}

function recortarTriangulosSuelo(pos, uv, idx, yOff, lim, dst) {
  const mapaV = new Map();
  const pushV = (vi) => {
    let ni = mapaV.get(vi);
    if (ni === undefined) {
      ni = dst.pos.length / 3;
      mapaV.set(vi, ni);
      const p3 = vi * 3;
      const u2 = vi * 2;
      dst.pos.push(pos[p3], pos[p3 + 1] + yOff, pos[p3 + 2]);
      dst.uv.push(uv[u2], uv[u2 + 1]);
    }
    return ni;
  };
  const lerp5 = (a, b, t) => [
    a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t,
    a[3] + (b[3] - a[3]) * t, a[4] + (b[4] - a[4]) * t,
  ];
  const getV = (vi) => {
    const p3 = vi * 3;
    const u2 = vi * 2;
    return [pos[p3], pos[p3 + 1] + yOff, pos[p3 + 2], uv[u2], uv[u2 + 1]];
  };

  for (let k = 0; k < idx.length; k += 3) {
    const i0 = idx[k];
    const i1 = idx[k + 1];
    const i2 = idx[k + 2];
    const x0 = pos[i0 * 3], z0 = pos[i0 * 3 + 2];
    const x1 = pos[i1 * 3], z1 = pos[i1 * 3 + 2];
    const x2 = pos[i2 * 3], z2 = pos[i2 * 3 + 2];
    if ((x0 < -lim && x1 < -lim && x2 < -lim) || (x0 > lim && x1 > lim && x2 > lim) ||
        (z0 < -lim && z1 < -lim && z2 < -lim) || (z0 > lim && z1 > lim && z2 > lim)) continue;
    if (x0 >= -lim && x0 <= lim && z0 >= -lim && z0 <= lim &&
        x1 >= -lim && x1 <= lim && z1 >= -lim && z1 <= lim &&
        x2 >= -lim && x2 <= lim && z2 >= -lim && z2 <= lim) {
      dst.idx.push(pushV(i0), pushV(i1), pushV(i2));
      continue;
    }
    let poly = [getV(i0), getV(i1), getV(i2)];
    for (const pl of CLIP_PLANOS) {
      if (poly.length < 3) break;
      const out = [];
      for (let a = 0; a < poly.length; a++) {
        const A = poly[a];
        const B = poly[(a + 1) % poly.length];
        const inA = pl.inside(A, lim);
        const inB = pl.inside(B, lim);
        if (inB) {
          if (!inA) out.push(lerp5(A, B, Math.min(1, Math.max(0, pl.hit(A, B, lim)))));
          out.push(B);
        } else if (inA) {
          out.push(lerp5(A, B, Math.min(1, Math.max(0, pl.hit(A, B, lim)))));
        }
      }
      poly = out;
    }
    if (poly.length >= 3) {
      const base = dst.pos.length / 3;
      for (const v of poly) {
        dst.pos.push(Math.min(lim, Math.max(-lim, v[0])), v[1], Math.min(lim, Math.max(-lim, v[2])));
        dst.uv.push(v[3], v[4]);
      }
      for (let p = 1; p + 1 < poly.length; p++) dst.idx.push(base, base + p, base + p + 1);
    }
  }
}

function quad(arr, a, b, y0, y1, color) {
  const P = [[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]];
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const U = [[0, y0 / 2.2], [L / 2.2, y0 / 2.2], [L / 2.2, y1 / 2.2], [0, y1 / 2.2]];
  for (const i of [0, 1, 2, 0, 2, 3]) {
    arr.pos.push(...P[i]);
    arr.col.push(...color);
    if (arr.uv1) arr.uv1.push(...U[i]);
  }
}

function fachadaGenerica(G, a, b, n, base, pl, alto, color) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const veces = Math.max(1, Math.round(L / 3.2));
  const p = (s, y) => [a[0] + (b[0] - a[0]) * s + n[0] * 0.02, y, a[1] + (b[1] - a[1]) * s + n[1] * 0.02];
  const banda = (y0, y1, v0, v1) => {
    const P = [[0, y0, 0, v0], [1, y0, veces, v0], [1, y1, veces, v1], [0, y1, 0, v1]];
    for (const k of [0, 1, 2, 0, 2, 3]) {
      G.pos.push(...p(P[k][0], P[k][1]));
      G.uv.push(P[k][2], P[k][3]);
      G.col.push(...color);
    }
  };
  for (let k = 0; k < pl; k++) banda(base + 3.2 * k, base + 3.2 * (k + 1), k ? 0.5 : 0, k ? 1 : 0.5);
  if (alto > 3.2 * pl) banda(base + 3.2 * pl, base + alto, 0.5, 0.52);
}

let cacheComun = null;
function obtenerComun() {
  if (cacheComun) return cacheComun;
  const N = 256;
  const cvB = document.createElement('canvas');
  const cvR = document.createElement('canvas');
  cvB.width = cvB.height = cvR.width = cvR.height = N;
  const gB = cvB.getContext('2d');
  const gR = cvR.getContext('2d');
  const imB = gB.createImageData(N, N);
  const imR = gR.createImageData(N, N);
  let seed = 1337;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const base = new Float32Array(N * N);
  for (let i = 0; i < base.length; i++) base[i] = rnd();
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const c = base[y * N + x];
      const m = (base[((y - 2 + N) % N) * N + x] + base[((y + 2) % N) * N + x] + base[y * N + ((x - 2 + N) % N)] + base[y * N + ((x + 2) % N)]) * 0.25;
      const g = (base[((y - 6 + N) % N) * N + ((x - 6 + N) % N)] + base[((y + 6) % N) * N + ((x + 6) % N)]) * 0.5;
      const v = 128 + (c - 0.5) * 38 + (m - 0.5) * 44 + (g - 0.5) * 32;
      const r = 216 + (c - 0.5) * 28 + (m - 0.5) * 20;
      const idx = (y * N + x) * 4;
      imB.data[idx] = imB.data[idx + 1] = imB.data[idx + 2] = Math.max(0, Math.min(255, v));
      imB.data[idx + 3] = 255;
      imR.data[idx] = imR.data[idx + 1] = imR.data[idx + 2] = Math.max(165, Math.min(255, r));
      imR.data[idx + 3] = 255;
    }
  }
  gB.putImageData(imB, 0, 0);
  gR.putImageData(imR, 0, 0);
  const mk = (cv) => {
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    if ('channel' in t) t.channel = 1;
    return t;
  };

  const cvG = document.createElement('canvas');
  cvG.width = 256;
  cvG.height = 512;
  const gg = cvG.getContext('2d');
  const W = 256, H = 256, px = W / 3.2;
  const planta = (y0, alta) => {
    gg.fillStyle = '#ffffff';
    gg.fillRect(0, y0, W, H);
    for (let i = 0; i < 400; i++) {
      gg.fillStyle = `rgba(0,0,0,${Math.random() * 0.03})`;
      gg.fillRect(Math.random() * W, y0 + Math.random() * H, 3, 3);
    }
    const x0 = 1.05 * px, x1 = 2.15 * px;
    if (!alta) {
      gg.fillStyle = '#b9ab94';
      gg.fillRect(0, y0 + H - 0.7 * px, W, 0.7 * px);
      gg.fillStyle = '#a3957d';
      gg.fillRect(0, y0 + H - 0.72 * px, W, 4);
      const v0 = y0 + H - 2.4 * px, v1 = y0 + H - 0.9 * px;
      gg.fillStyle = '#e8e4da';
      gg.fillRect(x0 - 6, v0 - 6, x1 - x0 + 12, v1 - v0 + 12);
      gg.fillStyle = '#3a4048';
      gg.fillRect(x0, v0, x1 - x0, v1 - v0);
      gg.strokeStyle = '#151515';
      gg.lineWidth = 3;
      for (let x = x0 + 8; x < x1; x += 11) {
        gg.beginPath(); gg.moveTo(x, v0 - 4); gg.lineTo(x, v1 + 4); gg.stroke();
      }
      for (const y of [v0 + 6, (v0 + v1) / 2, v1 - 6]) {
        gg.beginPath(); gg.moveTo(x0 - 4, y); gg.lineTo(x1 + 4, y); gg.stroke();
      }
      gg.fillStyle = '#d6d0c2';
      gg.fillRect(x0 - 8, v1 + 6, x1 - x0 + 16, 7);
    } else {
      const v0 = y0 + H - 2.5 * px, v1 = y0 + H - 0.05 * px;
      gg.fillStyle = '#e8e4da';
      gg.fillRect(x0 - 6, v0 - 6, x1 - x0 + 12, v1 - v0 + 6);
      gg.fillStyle = '#5b3d28';
      gg.fillRect(x0, v0, x1 - x0, v1 - v0);
      gg.fillStyle = '#3a4048';
      gg.fillRect(x0 + 8, v0 + 8, (x1 - x0) / 2 - 12, (v1 - v0) * 0.45);
      gg.fillRect((x0 + x1) / 2 + 4, v0 + 8, (x1 - x0) / 2 - 12, (v1 - v0) * 0.45);
      gg.fillStyle = '#c9c2b2';
      gg.fillRect(x0 - 18, v1 - 8, x1 - x0 + 36, 10);
      gg.strokeStyle = '#151515';
      gg.lineWidth = 2.5;
      gg.beginPath(); gg.moveTo(x0 - 16, v1 - 8 - 0.95 * px); gg.lineTo(x1 + 16, v1 - 8 - 0.95 * px); gg.stroke();
      for (let x = x0 - 14; x <= x1 + 14; x += 9) {
        gg.beginPath(); gg.moveTo(x, v1 - 8 - 0.95 * px); gg.lineTo(x, v1 - 8); gg.stroke();
      }
    }
  };
  planta(256, false);
  planta(0, true);
  const TEXG = new THREE.CanvasTexture(cvG);
  TEXG.colorSpace = THREE.SRGBColorSpace;
  TEXG.wrapS = THREE.RepeatWrapping;
  TEXG.anisotropy = 4;

  cacheComun = { stuccoBump: mk(cvB), stuccoRough: mk(cvR), TEXG };
  return cacheComun;
}

class MoguerRealEscena {
  constructor(scene, objetivoConfig, buildingSize, opciones = {}) {
    this.scene = scene;
    this.objetivoConfig = objetivoConfig;
    this.buildingSize = buildingSize;
    this.renderer = opciones.renderer || null;
    this.efectos = opciones.efectos || null;
    this.sonido = opciones.sonido || null;
    this.calidad = opciones.esMovil ? 'baja' : 'media';

    const cxCfg = Number(objetivoConfig.moguerCentro?.[0]);
    const czCfg = Number(objetivoConfig.moguerCentro?.[1]);
    this.wx0 = Number.isFinite(cxCfg) ? cxCfg : IGLESIA_REAL.wx;
    this.wz0 = Number.isFinite(czCfg) ? czCfg : IGLESIA_REAL.wz;
    this.suelo0 = Number(objetivoConfig.moguerSuelo) || 49.44;
    this.esCustom = Boolean(objetivoConfig.esLocal || objetivoConfig.autodetectado);
    this.radioExclusionCustom = this.esCustom
      ? Math.max(buildingSize.x, buildingSize.z) * 0.56 + 6
      : 0;

    this.grupoMundo = new THREE.Group();
    this.grupoMundo.name = 'Entorno_Moguer_Real';
    this.grupoMundo.position.set(-this.wx0, -this.suelo0, -this.wz0);

    this.grupoNat = new THREE.Group();
    this.grupoNat.name = 'Moguer_Naturaleza';
    this.grupoNat.position.set(-this.wx0, -this.suelo0, -this.wz0);

    scene.add(this.grupoMundo, this.grupoNat);

    this.zonas = [];
    this.zonasByXY = new Map();
    this.zonasCargadas = new Set();
    this.fondoCota = null;
    this.natChunks = [];
    this.companeros = [];
    this.arboles = [];
    this.arbolesGrid = new Map();
    this.casasDestruidasIds = new Set();
    this.casasDestruidasBoxes = [];
    this.stats = { casas: 0, arboles: 0, bloquesCompanero: 0 };
    this.blobUrlsGlobales = [];
    this.foco = { x: this.wx0, z: this.wz0 };
    this._tStream = 0;
    this._destruido = false;
    this.companerosCargados = 0;

    this.maxAniso = this.renderer ? Math.min(4, this.renderer.capabilities.getMaxAnisotropy()) : 2;
    const baja = this.calidad === 'baja';
    this.maxHdZonas = baja ? 1 : 2;
    this.maxHdFachadas = baja ? 400 : 680;
    this.radioHdCarga = baja ? 115 : 155;
    this.radioHdDescarga = 260;
    this.radioBase = baja ? 460 : 650;

    this._texLoader = new THREE.TextureLoader();
    this._texLoader.setCrossOrigin('anonymous');
    this._gltfLoader = loaderGlbMoguer;
  }

  _texLocal(url) {
    const t = this._texLoader.load(url);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = this.maxAniso;
    return t;
  }

  _texRemota(url) {
    return new Promise((resolve) => {
      this._texLoader.load(
        url,
        (t) => {
          t.colorSpace = THREE.SRGBColorSpace;
          t.anisotropy = this.maxAniso;
          resolve(t);
        },
        undefined,
        () => resolve(null)
      );
    });
  }

  _crearOrtoTextura(b64, maxPx) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        if (this._destruido) { resolve(null); return; }
        let t;
        if (maxPx && img.width > maxPx) {
          const cv = document.createElement('canvas');
          cv.width = maxPx;
          cv.height = Math.max(1, Math.round(maxPx * img.height / img.width));
          cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
          t = new THREE.CanvasTexture(cv);
        } else {
          t = new THREE.CanvasTexture(img);
        }
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = this.maxAniso;
        resolve(t);
      };
      img.onerror = () => resolve(null);
      img.src = 'data:image/jpeg;base64,' + b64;
    });
  }

  _esEnSolarExcluido(wx, wz) {
    if (esEnSolarSantaClara(wx, wz)) return true;
    if (esEnSolarIglesia(wx, wz)) return true;
    if (this.esCustom && Math.hypot(wx - this.wx0, wz - this.wz0) < this.radioExclusionCustom) return true;
    return false;
  }

  _cotaNiveladaDesdeBruta(wx, wz, zBruta) {
    const f = factorNivelSantaClara(wx, wz);
    if (f <= 0) return zBruta;
    return zBruta * (1 - f) + (SANTA_CLARA_REAL.suelo - 0.08) * f;
  }

  zonaEnPunto(wx, wz) {
    const gx = Math.floor((wx + CX0 - 690047) / 300);
    const gy = Math.floor((CY0 - wz - 4125300) / 300);
    return this.zonasByXY.get(`${gx},${gy}`) || null;
  }

  cotaGlobalNivelada(wx, wz) {
    let bruta = null;
    const z = this.zonaEnPunto(wx, wz);
    if (z && z.cotaLocal) {
      bruta = z.cotaLocal(wx - z.dx, wz - z.dz);
    } else {
      for (const z2 of this.zonas) {
        if (z2.cotaLocal && Math.abs(wx - z2.dx) <= 190 && Math.abs(wz - z2.dz) <= 190) {
          bruta = z2.cotaLocal(wx - z2.dx, wz - z2.dz);
          break;
        }
      }
    }
    if (bruta === null) {
      bruta = this.fondoCota ? this.fondoCota(wx, wz) : this.suelo0;
    }
    return this._cotaNiveladaDesdeBruta(wx, wz, bruta);
  }

  getAlturaSuelo = (x, z) => {
    return this.cotaGlobalNivelada(x + this.wx0, z + this.wz0) - this.suelo0;
  };

  async construir() {
    const comun = obtenerComun();
    this.stuccoBump = comun.stuccoBump;
    this.stuccoRough = comun.stuccoRough;
    this.TEXG = comun.TEXG;

    // Texturas locales instantáneas desde ./texturas/
    const tA = this._texLocal('./texturas/suelo_andalucia.jpg');
    const tB = this._texLocal('./texturas/suelo_adoquin.jpg');
    const tC = this._texLocal('./texturas/suelo_asfalto.jpg');
    const tAc = this._texLocal('./texturas/suelo_acera.jpg');
    const tBo = this._texLocal('./texturas/suelo_bordillo.jpg');

    tA.wrapS = THREE.RepeatWrapping; tA.wrapT = THREE.ClampToEdgeWrapping;
    tB.wrapS = tB.wrapT = THREE.RepeatWrapping;
    tC.wrapS = tC.wrapT = THREE.RepeatWrapping;
    tAc.wrapS = tAc.wrapT = THREE.RepeatWrapping;
    tBo.wrapS = THREE.RepeatWrapping; tBo.wrapT = THREE.ClampToEdgeWrapping;

    this.matSuelo = {
      andalucia: new THREE.MeshStandardMaterial({ map: tA, roughness: 0.82, metalness: 0.0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
      adoquin: new THREE.MeshStandardMaterial({ map: tB, roughness: 0.84, metalness: 0.0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
      asfalto: new THREE.MeshStandardMaterial({ map: tC, roughness: 0.86, metalness: 0.0, polygonOffset: true, polygonOffsetFactor: -1.5, polygonOffsetUnits: -1.5 }),
      acera: new THREE.MeshStandardMaterial({ map: tAc, roughness: 0.85, metalness: 0.0 }),
      bordillo: new THREE.MeshStandardMaterial({ map: tBo, roughness: 0.80, metalness: 0.0 }),
    };
    this.localTextures = [tA, tB, tC, tAc, tBo];

    this.matMuro = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.90, metalness: 0.0,
      bumpMap: this.stuccoBump, bumpScale: 0.024, roughnessMap: this.stuccoRough, side: THREE.DoubleSide,
    });
    this.matGen = new THREE.MeshStandardMaterial({
      map: this.TEXG, vertexColors: true, roughness: 0.88, metalness: 0.0, side: THREE.DoubleSide,
    });

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15000);
    let zonasResp;
    try {
      const r = await fetch(MOGUER_BASE + 'zonas.json', { signal: ctrl.signal });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      zonasResp = await r.json();
    } finally {
      clearTimeout(timer);
    }
    if (this._destruido) return;

    this.zonas = zonasResp;
    for (const z of this.zonas) {
      const [b0, b1, b2, b3] = z.bbox || [CX0 - 150, CY0 - 150, CX0 + 150, CY0 + 150];
      z.dx = (b0 + b2) * 0.5 - CX0;
      z.dz = -((b1 + b3) * 0.5 - CY0);
      z.baseState = 'idle';
      z.hdState = 'idle';
      z.detalleCancelado = false;
      this.zonasByXY.set(`${z.x},${z.y}`, z);
    }

    // Precargar zonas base alrededor del objetivo activo (hasta 4 zonas dentro de 360 m)
    const iniciales = this.zonas
      .map((z) => ({ z, d: Math.hypot(z.dx - this.wx0, z.dz - this.wz0) }))
      .filter((it) => it.d <= 360)
      .sort((a, b) => a.d - b.d)
      .slice(0, 4)
      .map((it) => it.z);

    if (iniciales.length === 0) {
      throw new Error('No hay zonas cercanas de Moguer-3d');
    }

    await Promise.all(iniciales.map((z) => this._cargarBaseZona(z)));
    if (this._destruido) return;

    const algunCargado = iniciales.some((z) => z.baseState === 'loaded');
    if (!algunCargado) {
      throw new Error('No se pudo cargar base.json de Moguer-3d');
    }

    // Afinar la cota base real si el catálogo no fijó moguerSuelo o difiere levemente
    if (!this.objetivoConfig.moguerSuelo) {
      this.suelo0 = this.cotaGlobalNivelada(this.wx0, this.wz0);
      this.grupoMundo.position.y = -this.suelo0;
      this.grupoNat.position.y = -this.suelo0;
    }

    // Cargas en segundo plano: monumento compañero real, detalle HD de fachadas, fondo lejano y naturaleza
    this._cargarMonumentoCompanero();
    this._cargarFondo();
    this._cargarNaturaleza();
    this._actualizarStreaming(true);
  }

  _construirBaseDesdeDatos(z, esc, suelos, ortoTex) {
    z.esc = esc;
    z.cotaLocal = hacerCotaLocal(esc);
    const cotaL = z.cotaLocal;
    const [cx0, cz0, cx1, cz1] = esc.caja;
    const uvOrto = (x, zz) => [(x - cx0) / (cx1 - cx0), 1 - (zz - cz0) / (cz1 - cz0)];

    const root = new THREE.Group();
    root.position.set(z.dx, 0, z.dz);
    z.rootGroup = root;
    z.baseTextures = ortoTex ? [ortoTex] : [];
    z.fotoMallas = [];
    z.elementos = [];

    // 1) Relieve exacto 300x300 m con nivelado suave bajo el Monasterio de Santa Clara
    const gTerr = new THREE.PlaneGeometry(300, 300, 150, 150);
    gTerr.rotateX(-Math.PI / 2);
    const pTerr = gTerr.attributes.position;
    const uvTerr = gTerr.attributes.uv;
    for (let k = 0; k < pTerr.count; k++) {
      const x = pTerr.getX(k);
      const zz = pTerr.getZ(k);
      const wx = x + z.dx;
      const wz = zz + z.dz;
      const elev = this._cotaNiveladaDesdeBruta(wx, wz, cotaL(x, zz));
      pTerr.setXYZ(k, x, elev - 0.15, zz);
      uvTerr.setXY(k, (x - cx0) / (cx1 - cx0), 1 - (zz - cz0) / (cz1 - cz0));
    }
    gTerr.computeVertexNormals();
    const mTerr = new THREE.Mesh(gTerr, new THREE.MeshLambertMaterial({ map: ortoTex }));
    mTerr.receiveShadow = true;
    root.add(mTerr);

    // 2) Suelos recortados al cuadrado [-150, +150]
    const porModo = {};
    for (const s of suelos) {
      if (!this.matSuelo[s.modo]) continue;
      const dst = porModo[s.modo] || (porModo[s.modo] = { pos: [], uv: [], idx: [] });
      const yOff = s.modo === 'andalucia' ? 0.02 : 0.0;
      recortarTriangulosSuelo(s.pos, s.uv, s.idx, yOff, 150.0, dst);
    }
    for (const [modoS, d] of Object.entries(porModo)) {
      if (!d.idx.length) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(d.pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(d.uv, 2));
      g.setIndex(d.idx);
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, this.matSuelo[modoS]);
      m.receiveShadow = true;
      m.castShadow = (modoS === 'bordillo');
      m.renderOrder = modoS === 'andalucia' ? 2 : (modoS === 'acera' || modoS === 'bordillo') ? 0 : 1;
      root.add(m);
    }

    // 3) Casas reales + fachadas base + geometría HD para fotos (con rangos por casa para demolición)
    const M = { pos: [], col: [], uv1: [] };
    const BF = { pos: [], col: [], uv1: [] };
    const G = { pos: [], uv: [], col: [] };
    const techos = [];
    let roofVertTotal = 0;
    const fotosGeo = new Map();
    const rgb = (a) => new THREE.Color().setRGB(a[0] / 255, a[1] / 255, a[2] / 255, THREE.SRGBColorSpace);
    const zocaloGris = new THREE.Color(0xb7a58a);

    z.casas = [];
    z.casasGrid = new Map();

    for (let casaIdx = 0; casaIdx < esc.casas.length; casaIdx++) {
      const c = esc.casas[casaIdx];
      if (c.fuera) continue;
      const r = c.r;
      if (!r || !r.length) continue;

      // Excluir parcelas catastrales ocupadas por los monumentos 3D (Santa Clara / Iglesia / modelo propio)
      let sx = 0, sz = 0;
      let minLx = Infinity, maxLx = -Infinity, minLz = Infinity, maxLz = -Infinity;
      for (const p of r) {
        sx += p[0];
        sz += p[1];
        if (p[0] < minLx) minLx = p[0];
        if (p[0] > maxLx) maxLx = p[0];
        if (p[1] < minLz) minLz = p[1];
        if (p[1] > maxLz) maxLz = p[1];
      }
      const gcx = sx / r.length + z.dx;
      const gcz = sz / r.length + z.dz;
      if (this._esEnSolarExcluido(gcx, gcz)) continue;

      const casaId = `${z.id}:${casaIdx}`;
      const yaDestruida = this.casasDestruidasIds.has(casaId);
      const mStart = M.pos.length / 3;
      const bfStart = BF.pos.length / 3;
      const gStart = G.pos.length / 3;
      const tStart = roofVertTotal;
      const casaFotos = [];

      const y0 = (c.b0 ?? c.b) - 1.0;
      const fach = c.fach || [];
      const info = (fach[0] && esc.fotos[fach[0].foto]) || (c.ref && esc.fotos[c.ref]);
      const blanco = info ? rgb(info.pared) : new THREE.Color(BLANCOS[(r.length * 7 + Math.round(c.b * 10)) % BLANCOS.length]);
      const zocalo = info ? rgb(info.zocalo) : zocaloGris;
      const y1 = c.b + (fach.length && info && info.hf ? info.hf : c.h);

      const conFoto = new Set();
      for (const F of fach) for (const [a, b] of F.f) conFoto.add(`${a}|${b}`).add(`${b}|${a}`);
      const genericas = new Set();
      for (const [a, b, nx, nz] of c.fg || []) {
        genericas.add(`${a}|${b}`).add(`${b}|${a}`);
        fachadaGenerica(G, a, b, [nx, nz], c.b, Math.max(1, c.pl || 1), c.h, blanco.toArray());
        quad(M, a, b, y0, c.b, zocalo.toArray());
      }
      for (let k = 0; k < r.length; k++) {
        const a = r[k];
        const b = r[(k + 1) % r.length];
        if (conFoto.has(`${a}|${b}`) || genericas.has(`${a}|${b}`)) continue;
        quad(M, a, b, y0, c.b + 0.7, zocalo.toArray());
        quad(M, a, b, c.b + 0.7, y1, blanco.toArray());
      }
      const shape = new THREE.Shape(r.map(([x, zz]) => new THREE.Vector2(x, -zz)));
      const sg = new THREE.ShapeGeometry(shape);
      const sp = sg.attributes.position;
      const uvs = [], pos = [];
      for (let k = 0; k < sp.count; k++) {
        const x = sp.getX(k), zz = -sp.getY(k);
        pos.push(x, y1, zz);
        uvs.push(...uvOrto(x, zz));
      }
      techos.push({ pos, uvs, ix: sg.index.array });
      roofVertTotal += sp.count;
      sg.dispose();

      for (const F of fach) {
        const finfo = esc.fotos[F.foto];
        if (!finfo) continue;
        const largos = F.f.map(([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1]));
        const total = F.ft || largos.reduce((s, v) => s + v, 0);
        const V = finfo.v || [[0, 0], [1, c.h]];
        const anchoFoto = finfo && finfo.asp ? finfo.asp * V[V.length - 1][1] : total;
        const veces = finfo.veces || (total / anchoFoto >= 1.5 ? Math.round(total / anchoFoto) : 1);
        const gf = fotosGeo.get(F.foto) || { pos: [], uv: [], uv1: [] };
        const gfStart = gf.pos.length / 3;
        const vDe = (m) => interp(m, V.map((p) => p[1]), V.map((p) => p[0]));
        const ytop = V[V.length - 1][1];
        const huecos = [];
        for (const h of finfo.huecos || []) {
          for (let rr = 0; rr < veces; rr++) {
            huecos.push({
              s0: (rr + h.u0) / veces * total,
              s1: (rr + h.u1) / veces * total,
              y0: h.y0,
              y1: Math.min(h.y1, ytop),
              clase: h.clase,
              arco: h.arco || null,
            });
          }
        }
        const sombraHueco = blanco.clone().multiplyScalar(0.62).toArray();
        let S0 = F.fo || 0;
        const bArr = blanco.toArray();
        const zArr = zocalo.toArray();

        F.f.forEach(([a, b], i) => {
          quad(BF, a, b, c.b, Math.min(y1, c.b + 0.7), zArr);
          if (y1 > c.b + 0.7) quad(BF, a, b, c.b + 0.7, y1, bArr);

          const L = largos[i];
          const eu = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
          const n = F.fn ? F.fn[i] : [0, 0];
          const pt = (s, m, d = 0) => [a[0] + eu[0] * s - n[0] * d, c.b + m, a[1] + eu[1] * s - n[1] * d];
          const uvDe = (s, m) => [(S0 + s) / total * veces, vDe(m)];
          const uv1De = (s, m) => [(S0 + s) / 2.2, m / 2.2];
          const hs = huecos.map((h) => {
            const os0 = h.s0 - S0, os1 = h.s1 - S0;
            return { ...h, s0: Math.max(os0, 0), s1: Math.min(os1, L), clipped: (os0 < -0.02 || os1 > L + 0.02) };
          }).filter((h) => h.s1 - h.s0 > 0.15);
          const xs = [...new Set([0, L, ...hs.flatMap((h) => [h.s0, h.s1])])].sort((p, q) => p - q);
          const ys = [...new Set([...V.map((p) => p[1]), ...hs.flatMap((h) => [h.y0, h.y1])].filter((m) => m >= 0 && m <= ytop))].sort((p, q) => p - q);
          const tri = (P) => {
            for (const k of [0, 1, 2, 0, 2, 3]) {
              gf.pos.push(...P[k].p); gf.uv.push(...P[k].uv); gf.uv1.push(...P[k].uv1);
            }
          };
          const tri3 = (P) => {
            for (const k of [0, 1, 2]) {
              gf.pos.push(...P[k].p); gf.uv.push(...P[k].uv); gf.uv1.push(...P[k].uv1);
            }
          };
          for (let ix = 0; ix + 1 < xs.length; ix++) {
            for (let iy = 0; iy + 1 < ys.length; iy++) {
              const sa = xs[ix], sb = xs[ix + 1], ma = ys[iy], mb = ys[iy + 1], sc = (sa + sb) / 2, mc = (ma + mb) / 2;
              if (hs.some((h) => sc > h.s0 && sc < h.s1 && mc > h.y0 && mc < h.y1)) continue;
              tri([[sa, ma], [sb, ma], [sb, mb], [sa, mb]].map(([s, m]) => ({ p: pt(s, m), uv: uvDe(s, m), uv1: uv1De(s, m) })));
            }
          }
          for (const h of hs) {
            const d = h.clase === 'ventana' ? 0.22 : 0.3;
            const lado = (s1, m1, s2, m2) => {
              const P = [pt(s1, m1), pt(s2, m2), pt(s2, m2, d), pt(s1, m1, d)];
              const U = [uv1De(s1, m1), uv1De(s2, m2), uv1De(s2, m2), uv1De(s1, m1)];
              for (const k of [0, 1, 2, 0, 2, 3]) {
                M.pos.push(...P[k]); M.col.push(...sombraHueco); M.uv1.push(...U[k]);
              }
            };
            if (h.arco && !h.clipped && (h.s1 - h.s0) > 0.15 && (h.y1 - h.y0) > 0.25) {
              const rx = (h.s1 - h.s0) * 0.5, sc = (h.s0 + h.s1) * 0.5;
              const ry = h.arco === 'rebajado' ? Math.min(rx * 0.42, (h.y1 - h.y0) * 0.25) : Math.min(rx, (h.y1 - h.y0) * 0.46);
              const yImp = h.y1 - ry, N = 12, A = [];
              for (let k = 0; k <= N; k++) {
                const th = Math.PI * k / N;
                A.push([sc + rx * Math.cos(th), yImp + ry * Math.sin(th)]);
              }
              const mk = (s, m, dep = 0) => ({ p: pt(s, m, dep), uv: uvDe(s, m), uv1: uv1De(s, m) });
              for (let k = 0; k < N / 2; k++) tri3([mk(A[k][0], A[k][1]), mk(h.s1, h.y1), mk(A[k + 1][0], A[k + 1][1])]);
              for (let k = N / 2; k < N; k++) tri3([mk(A[k][0], A[k][1]), mk(h.s0, h.y1), mk(A[k + 1][0], A[k + 1][1])]);
              if (yImp > h.y0 + 0.02) tri([[h.s0, h.y0], [h.s1, h.y0], [h.s1, yImp], [h.s0, yImp]].map(([s, m]) => mk(s, m, d)));
              for (let k = 0; k < N; k++) tri3([mk(sc, yImp, d), mk(A[k][0], A[k][1], d), mk(A[k + 1][0], A[k + 1][1], d)]);
              if (yImp > h.y0 + 0.02) { lado(h.s0, h.y0, h.s0, yImp); lado(h.s1, h.y0, h.s1, yImp); }
              lado(h.s0, h.y0, h.s1, h.y0);
              for (let k = 0; k < N; k++) lado(A[k][0], A[k][1], A[k + 1][0], A[k + 1][1]);
            } else {
              tri([[h.s0, h.y0], [h.s1, h.y0], [h.s1, h.y1], [h.s0, h.y1]].map(([s, m]) => ({ p: pt(s, m, d), uv: uvDe(s, m), uv1: uv1De(s, m) })));
              lado(h.s0, h.y0, h.s0, h.y1); lado(h.s1, h.y0, h.s1, h.y1); lado(h.s0, h.y1, h.s1, h.y1); lado(h.s0, h.y0, h.s1, h.y0);
            }
          }
          quad(M, a, b, y0, c.b + (V[0] ? V[0][1] : 0), zocalo.toArray());
          S0 += L;
        });
        const gfCount = gf.pos.length / 3 - gfStart;
        if (gfCount > 0) casaFotos.push({ ref: F.foto, start: gfStart, count: gfCount });
        fotosGeo.set(F.foto, gf);
      }

      const minWx = minLx + z.dx;
      const maxWx = maxLx + z.dx;
      const minWz = minLz + z.dz;
      const maxWz = maxLz + z.dz;
      const cw = Math.max(2.5, maxWx - minWx);
      const cd = Math.max(2.5, maxWz - minWz);
      const yBase = c.b;
      const yTop = y1;
      const altura = Math.max(2.5, yTop - yBase);
      const wx = (minWx + maxWx) * 0.5;
      const wz = (minWz + maxWz) * 0.5;
      const boxEscena = new THREE.Box3(
        new THREE.Vector3(minWx - this.wx0, yBase - 1.0 - this.suelo0, minWz - this.wz0),
        new THREE.Vector3(maxWx - this.wx0, yTop + 0.5 - this.suelo0, maxWz - this.wz0)
      );
      const hpInit = Math.min(185, Math.max(46, cw * cd * 0.14 + altura * 6.0));
      const casaObj = {
        id: casaId,
        zona: z,
        wx,
        wz,
        minWx,
        maxWx,
        minWz,
        maxWz,
        yBase,
        yTop,
        altura,
        w: cw,
        d: cd,
        rad: Math.hypot(cw, cd) * 0.5,
        posEscena: new THREE.Vector3(wx - this.wx0, (yBase + yTop) * 0.5 - this.suelo0, wz - this.wz0),
        boxEscena,
        colorMuro: blanco.getHex(),
        colorTecho: 0xb65e3b,
        hp: hpInit,
        maxHp: hpInit,
        cracked: false,
        destroyed: yaDestruida,
        mStart,
        mCount: M.pos.length / 3 - mStart,
        bfStart,
        bfCount: BF.pos.length / 3 - bfStart,
        gStart,
        gCount: G.pos.length / 3 - gStart,
        tStart,
        tCount: roofVertTotal - tStart,
        fotos: casaFotos,
      };
      z.casas.push(casaObj);
      const gx0 = Math.floor(minWx / 25);
      const gx1 = Math.floor(maxWx / 25);
      const gz0 = Math.floor(minWz / 25);
      const gz1 = Math.floor(maxWz / 25);
      for (let gx = gx0; gx <= gx1; gx++) {
        for (let gz = gz0; gz <= gz1; gz++) {
          const gk = `${gx},${gz}`;
          let cell = z.casasGrid.get(gk);
          if (!cell) z.casasGrid.set(gk, (cell = []));
          cell.push(casaObj);
        }
      }
    }
    z.fotosGeo = fotosGeo;

    z.meshM = null;
    z.meshBF = null;
    z.meshG = null;
    z.meshT = null;

    if (M.pos.length) {
      const gM = new THREE.BufferGeometry();
      gM.setAttribute('position', new THREE.Float32BufferAttribute(M.pos, 3));
      gM.setAttribute('color', new THREE.Float32BufferAttribute(M.col, 3));
      gM.setAttribute('uv1', new THREE.Float32BufferAttribute(M.uv1, 2));
      gM.computeVertexNormals();
      const mM = new THREE.Mesh(gM, this.matMuro);
      mM.castShadow = mM.receiveShadow = true;
      z.meshM = mM;
      root.add(mM);
    }
    if (BF.pos.length) {
      const gBF = new THREE.BufferGeometry();
      gBF.setAttribute('position', new THREE.Float32BufferAttribute(BF.pos, 3));
      gBF.setAttribute('color', new THREE.Float32BufferAttribute(BF.col, 3));
      gBF.setAttribute('uv1', new THREE.Float32BufferAttribute(BF.uv1, 2));
      gBF.computeVertexNormals();
      const mBF = new THREE.Mesh(gBF, this.matMuro);
      mBF.castShadow = mBF.receiveShadow = true;
      z.baseFachadaMesh = mBF;
      z.meshBF = mBF;
      root.add(mBF);
    }
    if (G.pos.length) {
      const gG = new THREE.BufferGeometry();
      gG.setAttribute('position', new THREE.Float32BufferAttribute(G.pos, 3));
      gG.setAttribute('uv', new THREE.Float32BufferAttribute(G.uv, 2));
      gG.setAttribute('color', new THREE.Float32BufferAttribute(G.col, 3));
      gG.computeVertexNormals();
      const mG = new THREE.Mesh(gG, this.matGen);
      mG.receiveShadow = true;
      z.meshG = mG;
      root.add(mG);
    }
    if (techos.length) {
      const pos = [], uv = [], ix = [];
      for (const t of techos) {
        const o = pos.length / 3;
        pos.push(...t.pos);
        uv.push(...t.uvs);
        for (const i of t.ix) ix.push(i + o);
      }
      const gT = new THREE.BufferGeometry();
      gT.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      gT.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      gT.setIndex(ix);
      gT.computeVertexNormals();
      const mT = new THREE.Mesh(gT, new THREE.MeshStandardMaterial({ map: ortoTex, roughness: 0.92, metalness: 0.0, side: THREE.DoubleSide }));
      mT.castShadow = mT.receiveShadow = true;
      z.meshT = mT;
      root.add(mT);
    }

    for (const casa of z.casas) {
      if (casa.destroyed) this._colapsarMallasCasa(casa);
    }

    this.grupoMundo.add(root);
    this.zonasCargadas.add(z);
  }

  _colapsarRango(mesh, start, count) {
    if (!mesh || !mesh.geometry || count <= 0) return;
    const pos = mesh.geometry.attributes.position;
    if (!pos) return;
    const end = Math.min(pos.count, start + count);
    for (let i = start; i < end; i++) {
      pos.setXYZ(i, 0, -500, 0);
    }
    pos.needsUpdate = true;
  }

  _colapsarMallasCasa(casa) {
    const z = casa.zona;
    this._colapsarRango(z.meshM, casa.mStart, casa.mCount);
    this._colapsarRango(z.meshBF, casa.bfStart, casa.bfCount);
    this._colapsarRango(z.meshG, casa.gStart, casa.gCount);
    this._colapsarRango(z.meshT, casa.tStart, casa.tCount);
    if (z.fotoMallasByRef) {
      for (const f of casa.fotos) {
        this._colapsarRango(z.fotoMallasByRef.get(f.ref), f.start, f.count);
      }
    }
    if (z.elementos && z.elementos.length) {
      for (const elMesh of z.elementos) {
        const pos = elMesh?.geometry?.attributes?.position;
        if (!pos) continue;
        let touched = false;
        for (let i = 0; i + 2 < pos.count; i += 3) {
          const lx = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3;
          const ly = (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3;
          const lz = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3;
          const wx = lx + z.dx;
          const wz = lz + z.dz;
          if (
            wx >= casa.minWx - 1.35 && wx <= casa.maxWx + 1.35 &&
            wz >= casa.minWz - 1.35 && wz <= casa.maxWz + 1.35 &&
            ly >= casa.yBase - 1.2 && ly <= casa.yTop + 2.8
          ) {
            pos.setXYZ(i, 0, -500, 0);
            pos.setXYZ(i + 1, 0, -500, 0);
            pos.setXYZ(i + 2, 0, -500, 0);
            touched = true;
          }
        }
        if (touched) pos.needsUpdate = true;
      }
    }
  }

  _agrietarCasa(casa) {
    if (casa.cracked) return;
    casa.cracked = true;
    const z = casa.zona;
    const oscurecer = (mesh, start, count) => {
      const col = mesh?.geometry?.attributes?.color;
      if (!col || count <= 0) return;
      const end = Math.min(col.count, start + count);
      for (let i = start; i < end; i++) {
        col.setXYZ(i, col.getX(i) * 0.72, col.getY(i) * 0.72, col.getZ(i) * 0.72);
      }
      col.needsUpdate = true;
    };
    oscurecer(z.meshM, casa.mStart, casa.mCount);
    oscurecer(z.meshBF, casa.bfStart, casa.bfCount);
    oscurecer(z.meshG, casa.gStart, casa.gCount);
  }

  _derribarCasa(casa, origenImpacto, efectos, sonido) {
    if (casa.destroyed) return;
    casa.destroyed = true;
    this.casasDestruidasIds.add(casa.id);
    this.casasDestruidasBoxes.push({
      minWx: casa.minWx - 1.35,
      maxWx: casa.maxWx + 1.35,
      minWz: casa.minWz - 1.35,
      maxWz: casa.maxWz + 1.35,
      yBase: casa.yBase - 1.2,
      yTop: casa.yTop + 2.8,
    });
    this._colapsarMallasCasa(casa);
    const fx = efectos || this.efectos;
    if (fx) {
      fx.spawnEscombrosEdificio(
        casa.posEscena,
        casa.w,
        casa.altura,
        casa.d,
        casa.colorMuro,
        casa.colorTecho,
        origenImpacto,
        this.getAlturaSuelo
      );
    }
    const snd = sonido || this.sonido;
    if (snd) snd.reproducirDerrumbe(5);
    this.stats.casas += 1;
  }

  _derribarArbol(arb, origenImpacto, efectos, sonido) {
    if (arb.destroyed) return;
    arb.destroyed = true;
    const dummy = new THREE.Object3D();
    dummy.scale.set(0, 0, 0);
    dummy.position.set(0, -500, 0);
    dummy.updateMatrix();
    arb.trunkMesh.setMatrixAt(arb.idx, dummy.matrix);
    arb.crownMesh.setMatrixAt(arb.idx, dummy.matrix);
    arb.trunkMesh.instanceMatrix.needsUpdate = true;
    arb.crownMesh.instanceMatrix.needsUpdate = true;

    const fx = efectos || this.efectos;
    if (fx) {
      const baseEsc = new THREE.Vector3(arb.sx, arb.sy, arb.sz);
      const dir = origenImpacto
        ? new THREE.Vector3(arb.sx - origenImpacto.x, 0, arb.sz - origenImpacto.z)
        : new THREE.Vector3(1, 0, 0.3);
      fx.spawnObjetoTumbado(
        baseEsc,
        arb.h,
        arb.rCopa,
        arb.colorTronco,
        arb.colorCopa,
        dir,
        arb.tipoCopa,
        this.getAlturaSuelo
      );
      fx.emitirImpacto(new THREE.Vector3(arb.sx, arb.sy + arb.h * 0.4, arb.sz), 0.55, arb.colorCopa, 'bola');
    }
    const snd = sonido || this.sonido;
    if (snd) snd.reproducirCizalla(0.5);
    this.stats.arboles += 1;
  }

  _recogerCasasEnRadio(escX, escZ, radio) {
    const wx = escX + this.wx0;
    const wz = escZ + this.wz0;
    const gx0 = Math.floor((wx - radio) / 25);
    const gx1 = Math.floor((wx + radio) / 25);
    const gz0 = Math.floor((wz - radio) / 25);
    const gz1 = Math.floor((wz + radio) / 25);
    const vistas = new Set();
    const res = [];
    for (const z of this.zonas) {
      if (z.baseState !== 'loaded' || !z.casasGrid) continue;
      if (Math.abs(wx - z.dx) > 155 + radio || Math.abs(wz - z.dz) > 155 + radio) continue;
      for (let gx = gx0; gx <= gx1; gx++) {
        for (let gz = gz0; gz <= gz1; gz++) {
          const list = z.casasGrid.get(`${gx},${gz}`);
          if (!list) continue;
          for (const casa of list) {
            if (casa.destroyed || vistas.has(casa)) continue;
            vistas.add(casa);
            res.push(casa);
          }
        }
      }
    }
    return res;
  }

  _recogerArbolesEnRadio(escX, escZ, radio) {
    const wx = escX + this.wx0;
    const wz = escZ + this.wz0;
    const gx0 = Math.floor((wx - radio) / 25);
    const gx1 = Math.floor((wx + radio) / 25);
    const gz0 = Math.floor((wz - radio) / 25);
    const gz1 = Math.floor((wz + radio) / 25);
    const res = [];
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const list = this.arbolesGrid.get(`${gx},${gz}`);
        if (!list) continue;
        for (const a of list) {
          if (!a.destroyed) res.push(a);
        }
      }
    }
    return res;
  }

  aplicarImpactoEntorno(posicion, radio = 10, fuerza = 90, tipo = 'bola', efectos = null, sonido = null) {
    let afectados = 0;
    let nuevosDerribados = 0;
    let colapsados = 0;
    const fx = efectos || this.efectos;
    const snd = sonido || this.sonido;

    // 1) Monumento compañero (Santa Clara / Iglesia) si el jugador llega hasta allí
    for (const comp of this.companeros) {
      const before = comp.destroyedChunks;
      const r = comp.aplicarImpacto(posicion, radio, fuerza, tipo);
      if (r.afectados > 0) {
        afectados += r.afectados;
        nuevosDerribados += r.nuevosDerribados;
        colapsados += r.colapsados;
        this.stats.bloquesCompanero += Math.max(0, comp.destroyedChunks - before);
      }
    }

    // 2) Casas reales de Moguer
    const casas = this._recogerCasasEnRadio(posicion.x, posicion.z, radio + 18);
    for (const casa of casas) {
      const dist = casa.boxEscena.distanceToPoint(posicion);
      if (dist > radio + 0.8) continue;
      const factor = Math.max(0.28, 1 - dist / (radio + 4.5));
      const dano = fuerza * factor * (tipo === 'bola' ? 1.15 : 1.0);
      casa.hp -= dano;
      afectados += 1;
      if (casa.hp <= 0) {
        this._derribarCasa(casa, posicion, fx, snd);
        nuevosDerribados += 1;
      } else {
        if (casa.hp < casa.maxHp * 0.6) this._agrietarCasa(casa);
        if (fx) fx.emitirImpacto(posicion, 0.55, casa.colorMuro, tipo);
      }
    }

    // 3) Árboles de Moguer
    const arbs = this._recogerArbolesEnRadio(posicion.x, posicion.z, radio + 4);
    for (const a of arbs) {
      const d = Math.hypot(a.sx - posicion.x, a.sz - posicion.z);
      const dy = Math.max(0, posicion.y - (a.sy + a.h));
      if (d <= radio + a.rCopa * 0.85 && dy <= radio + 3) {
        this._derribarArbol(a, posicion, fx, snd);
        afectados += 1;
        nuevosDerribados += 1;
      }
    }

    return { afectados, nuevosDerribados, colapsados };
  }

  aplicarEmbestidaChasis(px, pz, radioMaquina = 3.8, velocidad = 0, efectos = null, sonido = null) {
    let pushX = 0;
    let pushZ = 0;
    const fx = efectos || this.efectos;
    const snd = sonido || this.sonido;
    const origen = new THREE.Vector3(px, (this.getAlturaSuelo ? this.getAlturaSuelo(px, pz) : 0) + 1.5, pz);

    // Árboles arrollados al pasar
    const arbs = this._recogerArbolesEnRadio(px, pz, radioMaquina + 1.4);
    for (const a of arbs) {
      if (Math.hypot(a.sx - px, a.sz - pz) <= radioMaquina + 1.2) {
        this._derribarArbol(a, origen, fx, snd);
      }
    }

    // Choque / embestida contra casas reales de Moguer
    const wx = px + this.wx0;
    const wz = pz + this.wz0;
    const casas = this._recogerCasasEnRadio(px, pz, radioMaquina + 16);
    for (const casa of casas) {
      const mMinX = casa.minWx - radioMaquina;
      const mMaxX = casa.maxWx + radioMaquina;
      const mMinZ = casa.minWz - radioMaquina;
      const mMaxZ = casa.maxWz + radioMaquina;
      if (wx >= mMinX && wx <= mMaxX && wz >= mMinZ && wz <= mMaxZ) {
        if (velocidad > 2.2) {
          casa.hp -= velocidad * 12;
          if (casa.hp <= 0) {
            this._derribarCasa(casa, origen, fx, snd);
            continue;
          }
          if (casa.hp < casa.maxHp * 0.6) this._agrietarCasa(casa);
        }
        const dxL = wx - mMinX;
        const dxR = mMaxX - wx;
        const dzT = wz - mMinZ;
        const dzB = mMaxZ - wz;
        const m = Math.min(dxL, dxR, dzT, dzB);
        if (m === dxL) pushX -= dxL;
        else if (m === dxR) pushX += dxR;
        else if (m === dzT) pushZ -= dzT;
        else pushZ += dzB;
      }
    }

    // Colisión contra monumento compañero
    for (const comp of this.companeros) {
      const before = comp.destroyedChunks;
      const col = comp.colisionarCirculo(px, pz, radioMaquina);
      if (col.hit) {
        pushX += col.pushX;
        pushZ += col.pushZ;
        if (velocidad > 4.5) {
          comp.aplicarImpacto(origen, radioMaquina * 1.7, 22, 'bola');
          this.stats.bloquesCompanero += Math.max(0, comp.destroyedChunks - before);
        }
      }
    }

    return { hit: pushX !== 0 || pushZ !== 0, pushX, pushZ };
  }

  buscarBlancoEntorno(pos, maxDist = 75) {
    let bestPt = null;
    let bestDist = maxDist;
    let bestTipo = null;

    for (const comp of this.companeros) {
      const b = comp.buscarPuntoMasCercano(pos);
      if (b && b.distancia < bestDist) {
        bestDist = b.distancia;
        bestPt = b.chunk.center.clone();
        bestTipo = 'companero';
      }
    }

    const casas = this._recogerCasasEnRadio(pos.x, pos.z, maxDist);
    const tmpP = new THREE.Vector3();
    for (const casa of casas) {
      const d = casa.boxEscena.distanceToPoint(pos);
      if (d < bestDist) {
        casa.boxEscena.clampPoint(pos, tmpP);
        if (tmpP.y < casa.boxEscena.min.y + 1.2) {
          tmpP.y = (casa.boxEscena.min.y + casa.boxEscena.max.y) * 0.55;
        }
        bestDist = d;
        bestPt = tmpP.clone();
        bestTipo = 'casa';
      }
    }

    const arbs = this._recogerArbolesEnRadio(pos.x, pos.z, Math.min(maxDist, 32));
    for (const a of arbs) {
      const d = Math.hypot(a.sx - pos.x, a.sz - pos.z);
      if (d < bestDist) {
        bestDist = d;
        bestPt = new THREE.Vector3(a.sx, a.sy + a.h * 0.5, a.sz);
        bestTipo = 'arbol';
      }
    }

    return bestPt ? { punto: bestPt, distancia: bestDist, tipo: bestTipo } : null;
  }

  obtenerPosicionEnRayoEntorno(raycaster) {
    let bestDist = Infinity;
    let bestPt = null;

    for (const comp of this.companeros) {
      const pt = comp.obtenerPosicionEnRayo(raycaster);
      if (pt) {
        const d = pt.distanceTo(raycaster.ray.origin);
        if (d < bestDist) {
          bestDist = d;
          bestPt = pt;
        }
      }
    }

    const ox = raycaster.ray.origin.x;
    const oz = raycaster.ray.origin.z;
    const hitPt = new THREE.Vector3();
    for (const z of this.zonas) {
      if (z.baseState !== 'loaded' || !z.casas) continue;
      if (Math.hypot(z.dx - this.wx0 - ox, z.dz - this.wz0 - oz) > 360) continue;
      for (const casa of z.casas) {
        if (casa.destroyed) continue;
        if (raycaster.ray.intersectBox(casa.boxEscena, hitPt)) {
          const d = hitPt.distanceTo(raycaster.ray.origin);
          if (d < bestDist && d < 220) {
            bestDist = d;
            bestPt = hitPt.clone();
          }
        }
      }
    }

    return bestPt;
  }

  getEstadisticasEntorno() {
    return {
      casas: this.stats.casas,
      arboles: this.stats.arboles,
      bloquesCompanero: this.stats.bloquesCompanero,
      total: this.stats.casas + this.stats.arboles + this.stats.bloquesCompanero,
    };
  }

  async _cargarBaseZona(z) {
    if (z.baseState !== 'idle' || this._destruido) return;
    z.baseState = 'loading';
    try {
      const rb = await fetch(`${MOGUER_BASE}zonas/${z.id}/base.json`);
      if (!rb.ok || this._destruido) throw new Error('sin base.json');
      const b2 = await rb.json();
      if (this._destruido) return;
      const maxPx = this.calidad === 'baja' ? 512 : z.fachadas > 0 ? 768 : 512;
      const ortoTex = await this._crearOrtoTextura(b2.orto, maxPx);
      if (this._destruido) { if (ortoTex) ortoTex.dispose(); return; }
      this._construirBaseDesdeDatos(z, b2.escena, b2.suelos, ortoTex);
      z.baseState = 'loaded';
    } catch (err) {
      console.warn('Error cargando base zona', z.id, err?.message || err);
      z.baseState = 'error';
    }
  }

  _dividirElementosIron(mesh, z = null) {
    const g = mesh.geometry;
    const col = g.attributes.color;
    const pos = g.attributes.position;
    if (!col || !pos) return null;
    mesh.updateMatrixWorld(true);
    const mw = mesh.matrixWorld;
    const gNon = g.index ? g.toNonIndexed() : g;
    const cA = gNon.attributes.color;
    const pA = gNon.attributes.position;
    const nA = gNon.attributes.normal;
    const iron = { p: [], c: [], n: [] };
    const obra = { p: [], c: [], n: [] };
    const vTmp = new THREE.Vector3();
    const normMat = new THREE.Matrix3().getNormalMatrix(mw);
    const nTmp = new THREE.Vector3();

    for (let i = 0; i + 2 < pA.count; i += 3) {
      let sx = 0, sy = 0, sz = 0;
      const triP = [];
      const triN = [];
      for (let k = 0; k < 3; k++) {
        const idx = i + k;
        vTmp.set(pA.getX(idx), pA.getY(idx), pA.getZ(idx)).applyMatrix4(mw);
        triP.push(vTmp.x, vTmp.y, vTmp.z);
        sx += vTmp.x; sy += vTmp.y; sz += vTmp.z;
        if (nA) {
          nTmp.set(nA.getX(idx), nA.getY(idx), nA.getZ(idx)).applyMatrix3(normMat).normalize();
          triN.push(nTmp.x, nTmp.y, nTmp.z);
        }
      }
      if (z) {
        const wx = sx / 3 + z.dx;
        const ly = sy / 3;
        const wz = sz / 3 + z.dz;
        if (this._esEnSolarExcluido(wx, wz)) continue;
        let enCasaDestruida = false;
        for (const db of this.casasDestruidasBoxes) {
          if (wx >= db.minWx && wx <= db.maxWx && wz >= db.minWz && wz <= db.maxWz && ly >= db.yBase && ly <= db.yTop) {
            enCasaDestruida = true;
            break;
          }
        }
        if (enCasaDestruida) continue;
      }

      const lum = (cA.getX(i) + cA.getY(i) + cA.getZ(i)) / 3;
      const dst = lum < 0.08 ? iron : obra;
      dst.p.push(...triP);
      for (let k = 0; k < 3; k++) {
        const idx = i + k;
        dst.c.push(cA.getX(idx), cA.getY(idx), cA.getZ(idx));
      }
      if (nA) dst.n.push(...triN);
    }
    const res = [];
    for (const [sub, esHierro] of [[iron, true], [obra, false]]) {
      if (!sub.p.length) continue;
      const sg = new THREE.BufferGeometry();
      sg.setAttribute('position', new THREE.Float32BufferAttribute(sub.p, 3));
      sg.setAttribute('color', new THREE.Float32BufferAttribute(sub.c, 3));
      if (sub.n.length) sg.setAttribute('normal', new THREE.Float32BufferAttribute(sub.n, 3));
      else sg.computeVertexNormals();
      const mat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        flatShading: true,
        side: THREE.DoubleSide,
        roughness: esHierro ? 0.42 : 0.85,
        metalness: esHierro ? 0.55 : 0.0,
      });
      const sm = new THREE.Mesh(sg, mat);
      sm.castShadow = sm.receiveShadow = !esHierro;
      res.push(sm);
    }
    if (gNon !== g) gNon.dispose();
    return res;
  }

  _destruirDetalleGrupo(z) {
    if (z.detalleGroup) {
      if (z.rootGroup) z.rootGroup.remove(z.detalleGroup);
      z.detalleGroup.traverse((o) => {
        if (!o.isMesh) return;
        if (o.geometry) o.geometry.dispose();
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const mt of mats) {
          if (!mt) continue;
          if (mt.map && mt.map !== this.TEXG) mt.map.dispose();
          mt.dispose();
        }
      });
    }
    if (z.blobUrls) for (const u of z.blobUrls) URL.revokeObjectURL(u);
    z.detalleGroup = null;
    z.blobUrls = null;
    z.fotoMallas = [];
    z.fotoMallasByRef = null;
    z.elementos = [];
    z.hdState = 'idle';
    if (z.baseFachadaMesh) z.baseFachadaMesh.visible = true;
  }

  async _cargarDetalleZona(z) {
    if (z.baseState !== 'loaded' || z.hdState !== 'idle' || this._destruido) return;
    z.hdState = 'loading';
    z.detalleCancelado = false;
    const blobUrls = [];
    const detGroup = new THREE.Group();
    try {
      const resp = await fetch(`${MOGUER_BASE}zonas/${z.id}/detalle.json`);
      if (!resp.ok || z.detalleCancelado || this._destruido) { z.hdState = 'idle'; return; }
      const detJson = await resp.json();
      if (z.detalleCancelado || this._destruido) { z.hdState = 'idle'; return; }

      const FOTO = {};
      for (const [k, b64] of Object.entries(detJson.fotos || {})) {
        const u = b64url(b64, 'image/webp');
        blobUrls.push(u);
        FOTO[k] = u;
      }

      const fotoMallas = [];
      const fotoMallasByRef = new Map();
      await Promise.all([...z.fotosGeo].map(async ([ref, d]) => {
        if (z.detalleCancelado || this._destruido || !d.pos.length) return;
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(d.pos, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(d.uv, 2));
        g.setAttribute('uv1', new THREE.Float32BufferAttribute(d.uv1, 2));
        g.computeVertexNormals();
        const t = FOTO[ref] ? await this._texRemota(FOTO[ref]) : null;
        if (z.detalleCancelado || this._destruido) { if (t) t.dispose(); g.dispose(); return; }
        if (t) t.wrapS = THREE.RepeatWrapping;
        const matPbr = new THREE.MeshStandardMaterial({
          map: t,
          roughness: 0.88,
          metalness: 0.0,
          bumpMap: this.stuccoBump,
          bumpScale: 0.032,
          roughnessMap: this.stuccoRough,
          side: THREE.DoubleSide,
          alphaTest: 0.5,
        });
        const m = new THREE.Mesh(g, matPbr);
        m.receiveShadow = true;
        detGroup.add(m);
        fotoMallas.push(m);
        fotoMallasByRef.set(ref, m);
      }));

      for (const casa of z.casas || []) {
        if (casa.destroyed) {
          for (const f of casa.fotos) {
            this._colapsarRango(fotoMallasByRef.get(f.ref), f.start, f.count);
          }
        }
      }

      const elementos = [];
      if (!z.detalleCancelado && !this._destruido && detJson.elementos) {
        try {
          const j = detJson.elementos;
          let bin = Uint8Array.from(atob(j.gz || j.glb), (ch) => ch.charCodeAt(0)).buffer;
          if (j.gz && typeof DecompressionStream !== 'undefined') {
            bin = await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
          }
          const cib = window.createImageBitmap;
          window.createImageBitmap = undefined;
          let glb;
          try {
            glb = await this._gltfLoader.parseAsync(bin, '');
          } finally {
            window.createImageBitmap = cib;
          }
          if (!z.detalleCancelado && !this._destruido && glb) {
            glb.scene.updateMatrixWorld(true);
            const nodos = [];
            glb.scene.traverse((o) => {
              if (o.isMesh && o.geometry) nodos.push(o);
            });
            for (const o of nodos) {
              const partes = this._dividirElementosIron(o, z);
              if (partes && partes.length) {
                for (const sm of partes) {
                  detGroup.add(sm);
                  elementos.push(sm);
                }
              }
              if (o.geometry) o.geometry.dispose();
            }
          }
        } catch {
          // Sin elementos extra
        }
      }

      if (z.detalleCancelado || this._destruido) {
        detGroup.traverse((o) => {
          if (o.geometry) o.geometry.dispose();
          const ms = Array.isArray(o.material) ? o.material : [o.material];
          for (const mt of ms) if (mt) { if (mt.map && mt.map !== this.TEXG) mt.map.dispose(); mt.dispose(); }
        });
        for (const u of blobUrls) URL.revokeObjectURL(u);
        z.hdState = 'idle';
        return;
      }

      z.detalleGroup = detGroup;
      z.blobUrls = blobUrls;
      z.fotoMallas = fotoMallas;
      z.fotoMallasByRef = fotoMallasByRef;
      z.elementos = elementos;
      if (z.rootGroup) z.rootGroup.add(detGroup);
      if (z.baseFachadaMesh && fotoMallas.length) z.baseFachadaMesh.visible = false;
      z.hdState = 'loaded';
    } catch {
      for (const u of blobUrls) URL.revokeObjectURL(u);
      z.hdState = 'error';
    }
  }

  _actualizarStreaming(inmediato = false) {
    if (this._destruido || !this.zonas.length) return;
    const fx = this.foco.x, fz = this.foco.z;
    const distToBox = (z) => Math.hypot(Math.max(0, Math.abs(fx - z.dx) - 150), Math.max(0, Math.abs(fz - z.dz) - 150));

    // 1) Zonas base cercanas
    const enVueloBase = this.zonas.filter((z) => z.baseState === 'loading').length;
    if (enVueloBase < 2) {
      const candBase = this.zonas
        .filter((z) => z.baseState === 'idle' && distToBox(z) <= this.radioBase)
        .sort((a, b) => distToBox(a) - distToBox(b));
      for (let i = 0; i < Math.min(2 - enVueloBase, candBase.length); i++) {
        this._cargarBaseZona(candBase[i]);
      }
    }

    // 2) Streaming HD de fachadas fotográficas
    const cercanasHD = this.zonas
      .filter((z) => z.fachadas > 0 && distToBox(z) <= this.radioHdCarga)
      .sort((a, b) => distToBox(a) - distToBox(b));

    const elegidasHD = new Set();
    let fachAcum = 0;
    for (const z of cercanasHD) {
      if (elegidasHD.size >= this.maxHdZonas) break;
      const f = z.fachadas || 1;
      if (elegidasHD.size === 0 || fachAcum + f <= this.maxHdFachadas) {
        elegidasHD.add(z);
        fachAcum += f;
      }
    }

    const activasHD = this.zonas.filter((z) => z.hdState !== 'idle').sort((a, b) => distToBox(a) - distToBox(b));
    let hdEnUso = 0, fachEnUso = 0;
    for (const z of activasHD) {
      const d = distToBox(z), f = z.fachadas || 1;
      if (!elegidasHD.has(z) && (d > this.radioHdDescarga || hdEnUso >= this.maxHdZonas || fachEnUso + f > this.maxHdFachadas)) {
        z.detalleCancelado = true;
        this._destruirDetalleGrupo(z);
      } else if (z.hdState !== 'idle') {
        hdEnUso++;
        fachEnUso += f;
      }
    }

    let hdEnVuelo = this.zonas.filter((z) => z.hdState === 'loading').length;
    for (const z of elegidasHD) {
      if (z.baseState === 'loaded' && z.hdState === 'idle' && (inmediato || hdEnVuelo < 2)) {
        hdEnVuelo++;
        this._cargarDetalleZona(z);
      }
    }
  }

  async _cargarMonumentoCompanero() {
    const id = this.objetivoConfig.id;
    const fragsComp = this.calidad === 'baja' ? 32 : 48;
    const cargarComp = async (cfg) => {
      const comp = new DestructibleBuilding(this.scene, cfg, this.efectos, this.sonido);
      await comp.cargar();
      if (this._destruido) {
        comp.dispose();
        return;
      }
      this.companeros.push(comp);
      this.companerosCargados += 1;
    };

    try {
      if (id !== 'iglesia-granada') {
        await cargarComp({
          id: 'iglesia-companero',
          nombre: 'Iglesia de Ntra. Sra. de la Granada',
          archivo: './iglesia_granada_moguer.glb',
          fragmentosObjetivo: fragsComp,
          posicionMundo: [
            IGLESIA_REAL.wx - this.wx0,
            IGLESIA_REAL.suelo - this.suelo0,
            IGLESIA_REAL.wz - this.wz0,
          ],
          transformExacto: {
            centroModelo: IGLESIA_REAL.centroModelo,
            escalaVec: IGLESIA_REAL.escalaVec,
            rotY: IGLESIA_REAL.giro,
            offsetY: 0,
          },
          ocultar: IGLESIA_REAL.ocultar,
        });
      }

      if (id !== 'santa-clara' && !this._destruido) {
        await cargarComp({
          id: 'santa-clara-companero',
          nombre: 'Monasterio de Santa Clara',
          archivo: './monasterio_santa_clara_moguer.glb',
          anchoObjetivo: SANTA_CLARA_REAL.ancho,
          rotY: SANTA_CLARA_REAL.rotY,
          fragmentosObjetivo: fragsComp,
          posicionMundo: [
            SANTA_CLARA_REAL.wx - this.wx0,
            SANTA_CLARA_REAL.suelo - this.suelo0,
            SANTA_CLARA_REAL.wz - this.wz0,
          ],
        });
      }
    } catch (err) {
      console.warn('Error cargando monumento compañero destruible:', err?.message || err);
    }
  }

  async _cargarFondo() {
    try {
      const resp = await fetch(MOGUER_BASE + 'fondo.json');
      if (!resp.ok || this._destruido) return;
      const F = await resp.json();
      if (this._destruido) return;
      const [E0, N0, E1, N1] = F.utm;
      const { nx, ny, paso, z: Z } = F;

      this.fondoCota = (wx, wz) => {
        const E = wx + CX0;
        const N = CY0 - wz;
        const fx = (E - E0) / paso - 0.5;
        const fy = (N1 - N) / paso - 0.5;
        const i = Math.min(Math.max(Math.floor(fx), 0), nx - 2);
        const j = Math.min(Math.max(Math.floor(fy), 0), ny - 2);
        const tx = Math.min(Math.max(fx - i, 0), 1);
        const ty = Math.min(Math.max(fy - j, 0), 1);
        const a = Z[j * nx + i] * (1 - tx) + Z[j * nx + i + 1] * tx;
        const b = Z[(j + 1) * nx + i] * (1 - tx) + Z[(j + 1) * nx + i + 1] * tx;
        return a * (1 - ty) + b * ty;
      };

      const u = b64url(F.orto, 'image/jpeg');
      this.blobUrlsGlobales.push(u);
      const of = await this._texRemota(u);
      if (this._destruido) return;

      const g = new THREE.PlaneGeometry((nx - 1) * paso, (ny - 1) * paso, nx - 1, ny - 1);
      g.rotateX(-Math.PI / 2);
      const p = g.attributes.position;
      const uv = g.attributes.uv;
      for (let k = 0; k < p.count; k++) {
        const i = k % nx;
        const j = Math.floor(k / nx);
        const E = E0 + (i + 0.5) * paso;
        const N = N1 - (j + 0.5) * paso;
        p.setXYZ(k, E - CX0, Z[j * nx + i] - 1.2, -(N - CY0));
        uv.setXY(k, (E - E0) / (E1 - E0), (N - N0) / (N1 - N0));
      }
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: of }));
      m.receiveShadow = true;
      this.grupoMundo.add(m);

      const W = { pos: [], col: [] };
      const col = new THREE.Color(0xf2eee4).toArray();
      const techoCol = new THREE.Color(0xc9b8a4).toArray();
      for (const c of F.sueltas || []) {
        const r = c.r.map(([E, N]) => [E - CX0, -(N - CY0)]);
        for (let k = 0; k < r.length; k++) quad(W, r[k], r[(k + 1) % r.length], c.b - 1.5, c.b + c.h, col);
        const sg = new THREE.ShapeGeometry(new THREE.Shape(r.map(([x, zz]) => new THREE.Vector2(x, -zz))));
        const sp = sg.attributes.position;
        for (const i of sg.index.array) {
          W.pos.push(sp.getX(i), c.b + c.h, -sp.getY(i));
          W.col.push(...techoCol);
        }
        sg.dispose();
      }
      if (W.pos.length) {
        const gw = new THREE.BufferGeometry();
        gw.setAttribute('position', new THREE.Float32BufferAttribute(W.pos, 3));
        gw.setAttribute('color', new THREE.Float32BufferAttribute(W.col, 3));
        gw.computeVertexNormals();
        const mw = new THREE.Mesh(gw, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
        this.grupoMundo.add(mw);
      }
    } catch {
      // Sin fondo
    }
  }

  async _cargarNaturaleza() {
    try {
      const resp = await fetch(MOGUER_BASE + 'naturaleza.json');
      if (!resp.ok || this._destruido) return;
      const N = await resp.json();
      if (this._destruido) return;

      const crearEspecie = (h, cTronco, cCopa, tipoCopa) => {
        const bG = new THREE.CylinderGeometry(0.12, 0.22, h * 0.48, 6);
        bG.translate(0, h * 0.24 - 0.1, 0);
        const lG = tipoCopa === 'pino'
          ? new THREE.CylinderGeometry(h * 0.35, h * 0.18, h * 0.32, 8)
          : new THREE.DodecahedronGeometry(h * 0.32, 1);
        lG.translate(0, h * 0.65, 0);
        return {
          h,
          cTronco,
          cCopa,
          tipoCopa,
          bGeo: bG,
          lGeo: lG,
          bMat: new THREE.MeshStandardMaterial({ color: cTronco, roughness: 0.92 }),
          lMat: new THREE.MeshStandardMaterial({ color: cCopa, roughness: 0.82 }),
        };
      };

      const especies = [
        crearEspecie(4.5, 0xa6927e, 0x5c9638, 'naranjo'),
        crearEspecie(6.4, 0x7a624b, 0x4c8030, 'palmera'),
        crearEspecie(8.8, 0xb5957b, 0x557f3b, 'pino'),
        crearEspecie(4.4, 0xbeb6a8, 0x7c9662, 'olivo'),
      ];

      const radioMax = this.calidad === 'baja' ? 320 : 520;
      const spawnWx = this.wx0 + (this.objetivoConfig.spawnMaquina?.[0] || 0);
      const spawnWz = this.wz0 + (this.objetivoConfig.spawnMaquina?.[2] || 0);
      const arByType = [[], [], [], []];
      const arb = N.arboles || [];

      for (let i = 0; i < arb.length; i += 7) {
        const x = arb[i], y = arb[i + 1], z = arb[i + 2], s = arb[i + 3], rot = arb[i + 4], tp = arb[i + 5];
        if (Math.hypot(x - this.wx0, z - this.wz0) > radioMax) continue;
        if (this._esEnSolarExcluido(x, z)) continue;
        if (Math.hypot(x - spawnWx, z - spawnWz) < 12) continue;
        if (arByType[tp]) arByType[tp].push([x, y, z, s, rot]);
      }

      const dummy = new THREE.Object3D();
      const poblar = (tpIdx, items, maxDist) => {
        if (!items.length || this._destruido) return;
        const esp = especies[tpIdx];
        const chunks = new Map();
        for (const it of items) {
          const k = Math.floor(it[0] / 400) + ',' + Math.floor(it[2] / 400);
          let l = chunks.get(k);
          if (!l) chunks.set(k, l = []);
          l.push(it);
        }
        for (const lista of chunks.values()) {
          const bIm = new THREE.InstancedMesh(esp.bGeo, esp.bMat, lista.length);
          const lIm = new THREE.InstancedMesh(esp.lGeo, esp.lMat, lista.length);
          bIm.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
          lIm.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
          bIm.receiveShadow = true;
          lIm.receiveShadow = true;
          let cx = 0, cz = 0;
          for (let i = 0; i < lista.length; i++) {
            const it = lista[i];
            dummy.position.set(it[0], it[1], it[2]);
            dummy.rotation.set(0, it[4], 0);
            dummy.scale.setScalar(it[3]);
            dummy.updateMatrix();
            bIm.setMatrixAt(i, dummy.matrix);
            lIm.setMatrixAt(i, dummy.matrix);
            cx += it[0];
            cz += it[2];

            const reg = {
              trunkMesh: bIm,
              crownMesh: lIm,
              idx: i,
              wx: it[0],
              wz: it[2],
              sx: it[0] - this.wx0,
              sy: it[1] - this.suelo0,
              sz: it[2] - this.wz0,
              scale: it[3],
              h: esp.h * it[3],
              rCopa: esp.h * 0.32 * it[3],
              colorTronco: esp.cTronco,
              colorCopa: esp.cCopa,
              tipoCopa: esp.tipoCopa === 'pino' ? 'pino' : (tpIdx === 1 ? 'palmera' : 'arbol'),
              destroyed: false,
            };
            this.arboles.push(reg);
            const gk = `${Math.floor(it[0] / 25)},${Math.floor(it[2] / 25)}`;
            let gList = this.arbolesGrid.get(gk);
            if (!gList) this.arbolesGrid.set(gk, (gList = []));
            gList.push(reg);
          }
          bIm.instanceMatrix.needsUpdate = true;
          lIm.instanceMatrix.needsUpdate = true;
          bIm.computeBoundingSphere();
          lIm.computeBoundingSphere();
          this.grupoNat.add(bIm, lIm);
          const mcx = cx / lista.length;
          const mcz = cz / lista.length;
          this.natChunks.push({ mesh: bIm, x: mcx, z: mcz, maxDist });
          this.natChunks.push({ mesh: lIm, x: mcx, z: mcz, maxDist });
        }
      };

      const maxDistArb = this.calidad === 'baja' ? 280 : 460;
      for (let tp = 0; tp < 4; tp++) {
        poblar(tp, arByType[tp], maxDistArb);
      }
    } catch {
      // Sin naturaleza
    }
  }

  update(dt, machinePos, camera) {
    if (this._destruido) return;
    for (const comp of this.companeros) {
      comp.update(dt, this.getAlturaSuelo);
    }
    if (machinePos) {
      this.foco.x = machinePos.x + this.wx0;
      this.foco.z = machinePos.z + this.wz0;
    }
    if (camera) {
      const cx = camera.position.x + this.wx0;
      const cz = camera.position.z + this.wz0;
      for (const c of this.natChunks) {
        c.mesh.visible = Math.hypot(c.x - cx, c.z - cz) <= (c.maxDist || 460) + 200;
      }
    }
    if ((this._tStream += dt) >= 0.35) {
      this._tStream = 0;
      this._actualizarStreaming(false);
    }
  }

  getInfoMoguer() {
    let base = 0;
    let hd = 0;
    for (const z of this.zonas) {
      if (z.baseState === 'loaded') base += 1;
      if (z.hdState === 'loaded') hd += 1;
    }
    return {
      modo: 'moguer-3d',
      calidad: this.calidad,
      zonasBaseCargadas: base,
      zonasHdCargadas: hd,
      companerosCargados: this.companerosCargados,
    };
  }

  dispose() {
    this._destruido = true;
    for (const comp of this.companeros) {
      comp.dispose();
    }
    this.companeros = [];
    for (const z of this.zonas) {
      z.detalleCancelado = true;
      this._destruirDetalleGrupo(z);
      if (z.baseTextures) for (const t of z.baseTextures) t.dispose();
    }
    for (const u of this.blobUrlsGlobales) URL.revokeObjectURL(u);
    this.blobUrlsGlobales = [];
    if (this.localTextures) for (const t of this.localTextures) t.dispose();
    this.scene.remove(this.grupoMundo, this.grupoNat);
    for (const group of [this.grupoMundo, this.grupoNat]) {
      group.traverse((o) => {
        if (!o.isMesh) return;
        if (o.geometry) o.geometry.dispose();
        const ms = Array.isArray(o.material) ? o.material : [o.material];
        for (const mt of ms) {
          if (!mt) continue;
          if (mt.map && mt.map !== cacheComun?.TEXG) mt.map.dispose();
          mt.dispose();
        }
      });
    }
  }
}

// =========================================================================
// Respaldo offline automático (si no hay red hacia Moguer-3d)
// =========================================================================
let cacheDatosMoguerOffline = null;

async function cargarDatosMoguerOffline() {
  if (cacheDatosMoguerOffline) return cacheDatosMoguerOffline;
  const resp = await fetch('./datos/moguer-circuito.json');
  if (!resp.ok) throw new Error(`No se pudo cargar moguer-circuito.json (${resp.status})`);
  cacheDatosMoguerOffline = await resp.json();
  return cacheDatosMoguerOffline;
}

function crearTexturaFachadaAndaluza() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f4efe6';
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = '#d4b475';
  ctx.fillRect(0, 212, 256, 44);
  ctx.fillStyle = '#c49d5a';
  ctx.fillRect(0, 210, 256, 4);

  const cols = [42, 118, 194];
  const rows = [42, 130];
  for (const y of rows) {
    for (const x of cols) {
      ctx.fillStyle = '#33404a';
      ctx.fillRect(x - 16, y - 22, 32, 46);
      ctx.fillStyle = '#486049';
      ctx.fillRect(x - 24, y - 22, 8, 46);
      ctx.fillRect(x + 16, y - 22, 8, 46);
      ctx.fillStyle = '#25282c';
      ctx.fillRect(x - 20, y + 18, 40, 4);
      for (let rx = -16; rx <= 16; rx += 8) ctx.fillRect(x + rx, y + 4, 2, 14);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(0.16, 0.14);
  return tex;
}

function cargarTexturaSuelo(ruta, repeatX = 18, repeatY = 18) {
  const loader = new THREE.TextureLoader();
  const tex = loader.load(ruta);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  return tex;
}

function areaPoligono(pts) {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(s) * 0.5;
}

function hashId(n) {
  const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function construirMallaCombinadaConRangos(items, material, propPrefix) {
  if (!items.length) return null;
  let totalPos = 0, totalIdx = 0, hasUv = true;
  for (const it of items) {
    totalPos += it.geom.attributes.position.count;
    totalIdx += it.geom.index ? it.geom.index.count : it.geom.attributes.position.count;
    if (!it.geom.attributes.uv) hasUv = false;
  }
  const pos = new Float32Array(totalPos * 3);
  const norm = new Float32Array(totalPos * 3);
  const uv = hasUv ? new Float32Array(totalPos * 2) : null;
  const idx = new Uint32Array(totalIdx);
  let pOff = 0, iOff = 0;
  for (const it of items) {
    const g = it.geom;
    pos.set(g.attributes.position.array, pOff * 3);
    norm.set(g.attributes.normal.array, pOff * 3);
    if (uv && g.attributes.uv) uv.set(g.attributes.uv.array, pOff * 2);
    const vCount = g.attributes.position.count;
    it.meta[`${propPrefix}Start`] = pOff;
    it.meta[`${propPrefix}Count`] = vCount;
    if (g.index) {
      const srcIdx = g.index.array;
      for (let k = 0; k < srcIdx.length; k++) idx[iOff + k] = srcIdx[k] + pOff;
      iOff += srcIdx.length;
    } else {
      for (let k = 0; k < vCount; k++) idx[iOff + k] = pOff + k;
      iOff += vCount;
    }
    pOff += vCount;
    g.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  if (uv) merged.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  merged.setIndex(new THREE.BufferAttribute(idx, 1));
  merged.computeBoundingSphere();
  const mesh = new THREE.Mesh(merged, material);
  mesh.castShadow = mesh.receiveShadow = true;
  for (const it of items) it.meta[`${propPrefix}Mesh`] = mesh;
  return mesh;
}

async function _crearEntornoMoguerOffline(scene, objetivoConfig, buildingSize, spawnMaquina = [0, 0, 56], opciones = {}) {
  const group = new THREE.Group();
  group.name = 'Entorno_Moguer_Offline';
  scene.add(group);

  const efectos = opciones.efectos || null;
  const sonido = opciones.sonido || null;
  const disposableGeoms = [];
  const disposableMats = [];
  const disposableTex = [];
  const stats = { casas: 0, arboles: 0, bloquesCompanero: 0 };

  const datos = await cargarDatosMoguerOffline();
  const centro = objetivoConfig.moguerCentro || [IGLESIA_REAL.wx, IGLESIA_REAL.wz];
  const cx0 = centro[0];
  const cz0 = centro[1];
  const clearRadius = Math.max(28, Math.max(buildingSize.x, buildingSize.z) * 0.56 + 18);
  const spawnX = spawnMaquina[0] || 0;
  const spawnZ = spawnMaquina[2] || 56;

  const texAdoquin = cargarTexturaSuelo('./texturas/suelo_adoquin.jpg', 28, 28);
  const texAndalucia = cargarTexturaSuelo('./texturas/suelo_andalucia.jpg', 38, 38);
  const texAsfalto = cargarTexturaSuelo('./texturas/suelo_asfalto.jpg', 4, 24);
  const texFachada = crearTexturaFachadaAndaluza();
  disposableTex.push(texAdoquin, texAndalucia, texAsfalto, texFachada);

  const sueloGeom = new THREE.PlaneGeometry(1100, 1100);
  sueloGeom.rotateX(-Math.PI / 2);
  const sueloMat = new THREE.MeshStandardMaterial({ color: 0xd9cdb8, map: texAndalucia, roughness: 0.94, metalness: 0.02 });
  const sueloMesh = new THREE.Mesh(sueloGeom, sueloMat);
  sueloMesh.receiveShadow = true;
  group.add(sueloMesh);
  disposableGeoms.push(sueloGeom);
  disposableMats.push(sueloMat);

  const plazaRadio = Math.max(clearRadius + 24, 64);
  const plazaGeom = new THREE.CircleGeometry(plazaRadio, 48);
  plazaGeom.rotateX(-Math.PI / 2);
  const plazaMat = new THREE.MeshStandardMaterial({ color: 0xe6dfd0, map: texAdoquin, roughness: 0.88, metalness: 0.04 });
  const plazaMesh = new THREE.Mesh(plazaGeom, plazaMat);
  plazaMesh.position.y = 0.03;
  plazaMesh.receiveShadow = true;
  group.add(plazaMesh);
  disposableGeoms.push(plazaGeom);
  disposableMats.push(plazaMat);

  const paletteFachadas = [0xf4f1ea, 0xf7f4ee, 0xefe9dc, 0xf2eee4];
  const paletteTejados = [0xb65c3a, 0xa24c2e, 0xc36b43];
  const matsFachada = paletteFachadas.map((col) => {
    const m = new THREE.MeshStandardMaterial({ color: col, map: texFachada, roughness: 0.88, metalness: 0.02 });
    disposableMats.push(m);
    return m;
  });
  const matsTejado = paletteTejados.map((col) => {
    const m = new THREE.MeshStandardMaterial({ color: col, roughness: 0.82, metalness: 0.05 });
    disposableMats.push(m);
    return m;
  });

  const wallItems = paletteFachadas.map(() => []);
  const roofItems = paletteTejados.map(() => []);
  const casasOffline = [];
  const casas = datos.casas || [];

  for (let i = 0; i < casas.length; i++) {
    const poly = casas[i];
    if (!Array.isArray(poly) || poly.length < 3) continue;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, sx = 0, sz = 0;
    const pts = [];
    for (const p of poly) {
      const lx = p[0] - cx0, lz = p[1] - cz0;
      pts.push([lx, lz]);
      sx += lx; sz += lz;
      minX = Math.min(minX, lx); maxX = Math.max(maxX, lx);
      minZ = Math.min(minZ, lz); maxZ = Math.max(maxZ, lz);
    }
    const cx = sx / pts.length, cz = sz / pts.length;
    const distOrigin = Math.hypot(cx, cz);
    if (distOrigin > 350) continue;
    const houseRad = Math.hypot(maxX - minX, maxZ - minZ) * 0.5;
    if (distOrigin - houseRad < clearRadius + 2) continue;
    if (Math.hypot(cx - spawnX, cz - spawnZ) - houseRad < 15) continue;
    const area = areaPoligono(pts);
    if (area < 18 || area > 5000) continue;

    const rnd = hashId(i + 1);
    const floors = area > 450 ? 2 : (rnd > 0.62 ? 2 : 1);
    const altura = floors === 1 ? 4.4 + rnd * 1.8 : 7.6 + rnd * 2.4;

    const shape = new THREE.Shape();
    shape.moveTo(pts[0][0], -pts[0][1]);
    for (let k = 1; k < pts.length; k++) shape.lineTo(pts[k][0], -pts[k][1]);
    shape.closePath();

    const gWall = new THREE.ExtrudeGeometry(shape, { depth: altura, bevelEnabled: false, steps: 1 });
    gWall.rotateX(-Math.PI / 2);
    const gRoof = new THREE.ExtrudeGeometry(shape, { depth: 0.75, bevelEnabled: true, bevelThickness: 0.35, bevelSize: 0.35, bevelSegments: 1 });
    gRoof.rotateX(-Math.PI / 2);
    gRoof.translate(0, altura, 0);

    const meta = {
      w: Math.max(2.5, maxX - minX),
      d: Math.max(2.5, maxZ - minZ),
      minX,
      maxX,
      minZ,
      maxZ,
      altura,
      center: new THREE.Vector3((minX + maxX) * 0.5, altura * 0.5, (minZ + maxZ) * 0.5),
      box: new THREE.Box3(new THREE.Vector3(minX, 0, minZ), new THREE.Vector3(maxX, altura + 1, maxZ)),
      colorMuro: paletteFachadas[i % paletteFachadas.length],
      colorTecho: paletteTejados[i % paletteTejados.length],
      hp: Math.min(180, Math.max(46, area * 0.18 + altura * 6.0)),
      destroyed: false,
      wallMesh: null,
      wallStart: 0,
      wallCount: 0,
      roofMesh: null,
      roofStart: 0,
      roofCount: 0,
    };
    casasOffline.push(meta);
    wallItems[i % paletteFachadas.length].push({ geom: gWall, meta });
    roofItems[i % paletteTejados.length].push({ geom: gRoof, meta });
  }

  for (let i = 0; i < wallItems.length; i++) {
    const m = construirMallaCombinadaConRangos(wallItems[i], matsFachada[i], 'wall');
    if (m) { group.add(m); disposableGeoms.push(m.geometry); }
  }
  for (let i = 0; i < roofItems.length; i++) {
    const m = construirMallaCombinadaConRangos(roofItems[i], matsTejado[i], 'roof');
    if (m) { group.add(m); disposableGeoms.push(m.geometry); }
  }

  const colapsarMesh = (mesh, start, count) => {
    const pos = mesh?.geometry?.attributes?.position;
    if (!pos || count <= 0) return;
    const end = Math.min(pos.count, start + count);
    for (let k = start; k < end; k++) pos.setXYZ(k, 0, -500, 0);
    pos.needsUpdate = true;
  };

  const derribarOffline = (c, origen, fx, snd) => {
    if (c.destroyed) return;
    c.destroyed = true;
    colapsarMesh(c.wallMesh, c.wallStart, c.wallCount);
    colapsarMesh(c.roofMesh, c.roofStart, c.roofCount);
    const fxUse = fx || efectos;
    if (fxUse) fxUse.spawnEscombrosEdificio(c.center, c.w, c.altura, c.d, c.colorMuro, c.colorTecho, origen, null);
    const sndUse = snd || sonido;
    if (sndUse) sndUse.reproducirDerrumbe(5);
    stats.casas += 1;
  };

  return {
    cieloColor: 0xa4cbe8,
    nieblaColor: 0xc2d8e6,
    nieblaNear: 210,
    nieblaFar: 560,
    getAlturaSuelo: () => 0,
    update() {},
    getInfoMoguer: () => ({ modo: 'offline', calidad: 'offline', zonasBaseCargadas: 0, zonasHdCargadas: 0, companerosCargados: 0 }),
    aplicarImpactoEntorno(posicion, radio = 10, fuerza = 90, tipo = 'bola', fx = null, snd = null) {
      let afectados = 0, nuevosDerribados = 0;
      for (const c of casasOffline) {
        if (c.destroyed) continue;
        const d = c.box.distanceToPoint(posicion);
        if (d > radio + 0.8) continue;
        c.hp -= fuerza * Math.max(0.28, 1 - d / (radio + 4.5));
        afectados += 1;
        if (c.hp <= 0) {
          derribarOffline(c, posicion, fx, snd);
          nuevosDerribados += 1;
        } else if (fx || efectos) {
          (fx || efectos).emitirImpacto(posicion, 0.55, c.colorMuro, tipo);
        }
      }
      return { afectados, nuevosDerribados, colapsados: 0 };
    },
    aplicarEmbestidaChasis(px, pz, radioMaquina = 3.8, velocidad = 0, fx = null, snd = null) {
      let pushX = 0, pushZ = 0;
      const orig = new THREE.Vector3(px, 1.5, pz);
      for (const c of casasOffline) {
        if (c.destroyed) continue;
        const cMinX = c.minX - radioMaquina, cMaxX = c.maxX + radioMaquina;
        const cMinZ = c.minZ - radioMaquina, cMaxZ = c.maxZ + radioMaquina;
        if (px >= cMinX && px <= cMaxX && pz >= cMinZ && pz <= cMaxZ) {
          if (velocidad > 2.2) {
            c.hp -= velocidad * 12;
            if (c.hp <= 0) { derribarOffline(c, orig, fx, snd); continue; }
          }
          const dxL = px - cMinX, dxR = cMaxX - px, dzT = pz - cMinZ, dzB = cMaxZ - pz;
          const m = Math.min(dxL, dxR, dzT, dzB);
          if (m === dxL) pushX -= dxL;
          else if (m === dxR) pushX += dxR;
          else if (m === dzT) pushZ -= dzT;
          else pushZ += dzB;
        }
      }
      return { hit: pushX !== 0 || pushZ !== 0, pushX, pushZ };
    },
    buscarBlancoEntorno(pos, maxDist = 75) {
      let bestPt = null, bestDist = maxDist;
      const tmp = new THREE.Vector3();
      for (const c of casasOffline) {
        if (c.destroyed) continue;
        const d = c.box.distanceToPoint(pos);
        if (d < bestDist) {
          c.box.clampPoint(pos, tmp);
          bestDist = d;
          bestPt = tmp.clone();
        }
      }
      return bestPt ? { punto: bestPt, distancia: bestDist, tipo: 'casa' } : null;
    },
    obtenerPosicionEnRayoEntorno(raycaster) {
      let bestDist = Infinity, bestPt = null;
      const hit = new THREE.Vector3();
      for (const c of casasOffline) {
        if (c.destroyed) continue;
        if (raycaster.ray.intersectBox(c.box, hit)) {
          const d = hit.distanceTo(raycaster.ray.origin);
          if (d < bestDist && d < 220) {
            bestDist = d;
            bestPt = hit.clone();
          }
        }
      }
      return bestPt;
    },
    getEstadisticasEntorno: () => ({ ...stats, total: stats.casas + stats.arboles + stats.bloquesCompanero }),
    dispose() {
      scene.remove(group);
      for (const g of disposableGeoms) g.dispose();
      for (const m of disposableMats) m.dispose();
      for (const t of disposableTex) t.dispose();
    },
  };
}

export async function crearEntornoMoguer(scene, objetivoConfig, buildingSize, spawnMaquina = [0, 0, 56], opciones = {}) {
  const real = new MoguerRealEscena(scene, objetivoConfig, buildingSize, opciones);
  try {
    await real.construir();
    return {
      cieloColor: 0x9cc3e6,
      nieblaColor: 0xc2d8e6,
      nieblaNear: 380,
      nieblaFar: 1350,
      getAlturaSuelo: real.getAlturaSuelo,
      update: (dt, machinePos, camera) => real.update(dt, machinePos, camera),
      getInfoMoguer: () => real.getInfoMoguer(),
      aplicarImpactoEntorno: (p, r, f, t, fx, snd) => real.aplicarImpactoEntorno(p, r, f, t, fx, snd),
      aplicarEmbestidaChasis: (x, z, r, v, fx, snd) => real.aplicarEmbestidaChasis(x, z, r, v, fx, snd),
      buscarBlancoEntorno: (p, maxDist) => real.buscarBlancoEntorno(p, maxDist),
      obtenerPosicionEnRayoEntorno: (rc) => real.obtenerPosicionEnRayoEntorno(rc),
      getEstadisticasEntorno: () => real.getEstadisticasEntorno(),
      dispose: () => real.dispose(),
    };
  } catch (err) {
    real.dispose();
    console.warn('Usando entorno Moguer de respaldo offline:', err?.message || err);
    return _crearEntornoMoguerOffline(scene, objetivoConfig, buildingSize, spawnMaquina, opciones);
  }
}
