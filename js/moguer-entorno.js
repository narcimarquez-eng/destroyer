import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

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

    // 3) Casas reales + fachadas base + geometría HD para fotos
    const M = { pos: [], col: [], uv1: [] };
    const BF = { pos: [], col: [], uv1: [] };
    const G = { pos: [], uv: [], col: [] };
    const techos = [];
    const fotosGeo = new Map();
    const rgb = (a) => new THREE.Color().setRGB(a[0] / 255, a[1] / 255, a[2] / 255, THREE.SRGBColorSpace);
    const zocaloGris = new THREE.Color(0xb7a58a);

    for (const c of esc.casas) {
      if (c.fuera) continue;
      const r = c.r;
      if (!r || !r.length) continue;

      // Excluir parcelas catastrales ocupadas por los monumentos 3D (Santa Clara / Iglesia / modelo propio)
      let sx = 0, sz = 0;
      for (const p of r) { sx += p[0]; sz += p[1]; }
      const gcx = sx / r.length + z.dx;
      const gcz = sz / r.length + z.dz;
      if (this._esEnSolarExcluido(gcx, gcz)) continue;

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
        fotosGeo.set(F.foto, gf);
      }
    }
    z.fotosGeo = fotosGeo;

    if (M.pos.length) {
      const gM = new THREE.BufferGeometry();
      gM.setAttribute('position', new THREE.Float32BufferAttribute(M.pos, 3));
      gM.setAttribute('color', new THREE.Float32BufferAttribute(M.col, 3));
      gM.setAttribute('uv1', new THREE.Float32BufferAttribute(M.uv1, 2));
      gM.computeVertexNormals();
      const mM = new THREE.Mesh(gM, this.matMuro);
      mM.castShadow = mM.receiveShadow = true;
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
      root.add(mT);
    }

    this.grupoMundo.add(root);
    this.zonasCargadas.add(z);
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

  _dividirElementosIron(mesh) {
    const g = mesh.geometry;
    const col = g.attributes.color;
    const pos = g.attributes.position;
    if (!col || !pos) return null;
    const gNon = g.index ? g.toNonIndexed() : g;
    const cA = gNon.attributes.color;
    const pA = gNon.attributes.position;
    const nA = gNon.attributes.normal;
    const iron = { p: [], c: [], n: [] };
    const obra = { p: [], c: [], n: [] };
    for (let i = 0; i < pA.count; i += 3) {
      const lum = (cA.getX(i) + cA.getY(i) + cA.getZ(i)) / 3;
      const dst = lum < 0.08 ? iron : obra;
      for (let k = 0; k < 3; k++) {
        const idx = i + k;
        dst.p.push(pA.getX(idx), pA.getY(idx), pA.getZ(idx));
        dst.c.push(cA.getX(idx), cA.getY(idx), cA.getZ(idx));
        if (nA) dst.n.push(nA.getX(idx), nA.getY(idx), nA.getZ(idx));
      }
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
      }));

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
            const tmpB = new THREE.Box3();
            const tmpC = new THREE.Vector3();
            const reemplazos = [];
            glb.scene.traverse((o) => {
              if (!o.isMesh || !o.geometry) return;
              o.geometry.computeBoundingBox();
              if (o.geometry.boundingBox) {
                tmpB.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld);
                tmpB.getCenter(tmpC);
                if (this._esEnSolarExcluido(tmpC.x + z.dx, tmpC.z + z.dz)) {
                  o.visible = false;
                  return;
                }
              }
              const partes = this._dividirElementosIron(o);
              if (partes && partes.length) reemplazos.push([o, partes]);
              else {
                o.material = new THREE.MeshStandardMaterial({
                  vertexColors: true,
                  flatShading: true,
                  roughness: 0.80,
                  metalness: 0.08,
                  side: THREE.DoubleSide,
                });
                o.castShadow = o.receiveShadow = true;
                elementos.push(o);
              }
            });
            for (const [o, partes] of reemplazos) {
              const parent = o.parent;
              for (const sm of partes) {
                parent.add(sm);
                elementos.push(sm);
              }
              parent.remove(o);
              if (o.geometry) o.geometry.dispose();
            }
            detGroup.add(glb.scene);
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
    try {
      if (id !== 'iglesia-granada') {
        const gltf = await this._gltfLoader.loadAsync('./iglesia_granada_moguer.glb');
        if (this._destruido) return;
        const root = gltf.scene || gltf.scenes[0];
        root.traverse((o) => {
          const nom = (o.name || '').toLowerCase();
          if (nom && IGLESIA_REAL.ocultar.some((p) => nom.startsWith(p))) {
            o.visible = false;
          } else if (o.isMesh) {
            o.castShadow = o.receiveShadow = true;
          }
        });
        const cm = IGLESIA_REAL.centroModelo;
        root.position.set(-cm[0], -cm[1], -cm[2]);
        const grupo = new THREE.Group();
        grupo.add(root);
        grupo.scale.set(...IGLESIA_REAL.escalaVec);
        grupo.rotation.y = IGLESIA_REAL.giro;
        grupo.position.set(IGLESIA_REAL.wx, IGLESIA_REAL.suelo, IGLESIA_REAL.wz);
        this.grupoMundo.add(grupo);
        this.companerosCargados += 1;
      }

      if (id !== 'santa-clara') {
        const gltf = await this._gltfLoader.loadAsync('./monasterio_santa_clara_moguer.glb');
        if (this._destruido) return;
        const root = gltf.scene || gltf.scenes[0];
        root.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(root);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);
        const escala = SANTA_CLARA_REAL.ancho / Math.max(0.01, size.x, size.z);
        root.traverse((o) => {
          if (o.isMesh) o.castShadow = o.receiveShadow = true;
        });
        root.position.set(-center.x, -box.min.y, -center.z);
        const grupo = new THREE.Group();
        grupo.add(root);
        grupo.scale.setScalar(escala);
        grupo.rotation.y = SANTA_CLARA_REAL.rotY;
        grupo.position.set(SANTA_CLARA_REAL.wx, SANTA_CLARA_REAL.suelo, SANTA_CLARA_REAL.wz);
        this.grupoMundo.add(grupo);
        this.companerosCargados += 1;
      }
    } catch {
      // Compañero opcional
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
      const poblar = (geo, mat, items, maxDist) => {
        if (!items.length || this._destruido) return;
        const chunks = new Map();
        for (const it of items) {
          const k = Math.floor(it[0] / 400) + ',' + Math.floor(it[2] / 400);
          let l = chunks.get(k);
          if (!l) chunks.set(k, l = []);
          l.push(it);
        }
        for (const lista of chunks.values()) {
          const im = new THREE.InstancedMesh(geo, mat, lista.length);
          im.receiveShadow = true;
          let cx = 0, cz = 0;
          for (let i = 0; i < lista.length; i++) {
            const it = lista[i];
            dummy.position.set(it[0], it[1], it[2]);
            dummy.rotation.set(0, it[4], 0);
            dummy.scale.setScalar(it[3]);
            dummy.updateMatrix();
            im.setMatrixAt(i, dummy.matrix);
            cx += it[0];
            cz += it[2];
          }
          im.instanceMatrix.needsUpdate = true;
          im.computeBoundingSphere();
          this.grupoNat.add(im);
          this.natChunks.push({ mesh: im, x: cx / lista.length, z: cz / lista.length, maxDist });
        }
      };

      const maxDistArb = this.calidad === 'baja' ? 280 : 460;
      for (let tp = 0; tp < 4; tp++) {
        poblar(especies[tp].bGeo, especies[tp].bMat, arByType[tp], maxDistArb);
        poblar(especies[tp].lGeo, especies[tp].lMat, arByType[tp], maxDistArb);
      }
    } catch {
      // Sin naturaleza
    }
  }

  update(dt, machinePos, camera) {
    if (this._destruido) return;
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

function construirMallaCombinada(geometrias, material) {
  if (!geometrias.length) return null;
  let totalPos = 0, totalIdx = 0, hasUv = true;
  for (const g of geometrias) {
    totalPos += g.attributes.position.count;
    totalIdx += g.index ? g.index.count : g.attributes.position.count;
    if (!g.attributes.uv) hasUv = false;
  }
  const pos = new Float32Array(totalPos * 3);
  const norm = new Float32Array(totalPos * 3);
  const uv = hasUv ? new Float32Array(totalPos * 2) : null;
  const idx = new Uint32Array(totalIdx);
  let pOff = 0, iOff = 0;
  for (const g of geometrias) {
    pos.set(g.attributes.position.array, pOff * 3);
    norm.set(g.attributes.normal.array, pOff * 3);
    if (uv && g.attributes.uv) uv.set(g.attributes.uv.array, pOff * 2);
    const vCount = g.attributes.position.count;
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
  return mesh;
}

async function _crearEntornoMoguerOffline(scene, objetivoConfig, buildingSize, spawnMaquina = [0, 0, 56]) {
  const group = new THREE.Group();
  group.name = 'Entorno_Moguer_Offline';
  scene.add(group);

  const disposableGeoms = [];
  const disposableMats = [];
  const disposableTex = [];
  const extrasDestruibles = [];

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

  const wallGeoms = paletteFachadas.map(() => []);
  const roofGeoms = paletteTejados.map(() => []);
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

    wallGeoms[i % paletteFachadas.length].push(gWall);
    roofGeoms[i % paletteTejados.length].push(gRoof);
  }

  for (let i = 0; i < wallGeoms.length; i++) {
    const m = construirMallaCombinada(wallGeoms[i], matsFachada[i]);
    if (m) { group.add(m); disposableGeoms.push(m.geometry); }
  }
  for (let i = 0; i < roofGeoms.length; i++) {
    const m = construirMallaCombinada(roofGeoms[i], matsTejado[i]);
    if (m) { group.add(m); disposableGeoms.push(m.geometry); }
  }

  return {
    cieloColor: 0xa4cbe8,
    nieblaColor: 0xc2d8e6,
    nieblaNear: 210,
    nieblaFar: 560,
    extrasDestruibles,
    getAlturaSuelo: () => 0,
    update() {},
    getInfoMoguer: () => ({ modo: 'offline', calidad: 'offline', zonasBaseCargadas: 0, zonasHdCargadas: 0, companerosCargados: 0 }),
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
      extrasDestruibles: [],
      getAlturaSuelo: real.getAlturaSuelo,
      update: (dt, machinePos, camera) => real.update(dt, machinePos, camera),
      getInfoMoguer: () => real.getInfoMoguer(),
      dispose: () => real.dispose(),
    };
  } catch (err) {
    real.dispose();
    console.warn('Usando entorno Moguer de respaldo offline:', err?.message || err);
    return _crearEntornoMoguerOffline(scene, objetivoConfig, buildingSize, spawnMaquina);
  }
}
