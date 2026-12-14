import * as THREE from 'three';
import { crearEntornoMoguer } from './moguer-entorno.js';

function crearTexturaVentanasUrbanas(tinteFondo = '#d8d0c4', tinteCristal = '#2a3948', iluminadas = '#e7cf98') {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = tinteFondo;
  ctx.fillRect(0, 0, 256, 256);

  const cols = 6;
  const rows = 8;
  const cw = 256 / cols;
  const ch = 256 / rows;

  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const lit = ((r * 7 + col * 13) % 11) === 0;
      ctx.fillStyle = lit ? iluminadas : tinteCristal;
      ctx.fillRect(col * cw + 6, r * ch + 5, cw - 12, ch - 10);
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(col * cw + 6, r * ch + 5, cw - 12, 3);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

function crearTexturaAsfaltoUrbano() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#3f444b';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 600; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.04)';
    ctx.fillRect((i * 53) % 256, (i * 97) % 256, 3, 3);
  }

  // Líneas discontinuas de carril
  ctx.fillStyle = '#e6e3da';
  ctx.fillRect(124, 16, 8, 72);
  ctx.fillRect(124, 144, 8, 72);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 24);
  return tex;
}

function crearEntornoBarcelona(scene, buildingSize, spawnMaquina) {
  const group = new THREE.Group();
  group.name = 'Entorno_Barcelona';
  scene.add(group);

  const geoms = [];
  const mats = [];
  const texs = [];
  const extrasDestruibles = [];

  const clearRad = Math.max(125, Math.max(buildingSize.x, buildingSize.z) * 0.54 + 28);
  const spawnZ = spawnMaquina[2] || 174;

  // Suelo urbano de Barcelona
  const groundG = new THREE.PlaneGeometry(1400, 1400);
  groundG.rotateX(-Math.PI / 2);
  const groundM = new THREE.MeshStandardMaterial({ color: 0x7a7e82, roughness: 0.94 });
  const groundMesh = new THREE.Mesh(groundG, groundM);
  groundMesh.receiveShadow = true;
  group.add(groundMesh);
  geoms.push(groundG);
  mats.push(groundM);

  // Explanada clara Espai Barça bajo el Camp Nou
  const plazaG = new THREE.CylinderGeometry(clearRad + 16, clearRad + 16, 0.14, 56);
  const plazaM = new THREE.MeshStandardMaterial({ color: 0xcbc4b5, roughness: 0.88 });
  const plazaMesh = new THREE.Mesh(plazaG, plazaM);
  plazaMesh.position.y = 0.06;
  plazaMesh.receiveShadow = true;
  group.add(plazaMesh);
  geoms.push(plazaG);
  mats.push(plazaM);

  // Avenidas Travessera de les Corts y Arístides Maillol
  const texAsfalto = crearTexturaAsfaltoUrbano();
  texs.push(texAsfalto);
  const roadMat = new THREE.MeshStandardMaterial({ map: texAsfalto, roughness: 0.9 });
  mats.push(roadMat);

  const rDist = clearRad + 26;
  const roadConfigs = [
    [0, rDist, 760, 18, 0],
    [0, -rDist, 760, 18, 0],
    [rDist, 0, 760, 18, Math.PI / 2],
    [-rDist, 0, 760, 18, Math.PI / 2],
  ];
  for (const [rx, rz, rw, rl, rot] of roadConfigs) {
    const rg = new THREE.PlaneGeometry(rl, rw);
    rg.rotateX(-Math.PI / 2);
    rg.rotateY(rot);
    const rm = new THREE.Mesh(rg, roadMat);
    rm.position.set(rx, 0.12, rz);
    rm.receiveShadow = true;
    group.add(rm);
    geoms.push(rg);
  }

  // Manzanas achaflanadas características del Ensanche / Les Corts alrededor del estadio
  const texEixample = crearTexturaVentanasUrbanas('#d7cab6', '#2b3944', '#f4d9a3');
  const texModerno = crearTexturaVentanasUrbanas('#aeb9c2', '#1c3448', '#a6d2eb');
  texs.push(texEixample, texModerno);
  const matEixample = new THREE.MeshStandardMaterial({ map: texEixample, roughness: 0.78 });
  const matModerno = new THREE.MeshStandardMaterial({ map: texModerno, roughness: 0.42, metalness: 0.35 });
  const matTecho = new THREE.MeshStandardMaterial({ color: 0xa2664f, roughness: 0.85 });
  mats.push(matEixample, matModerno, matTecho);

  const anilloEdificios = rDist + 42;
  const ringPts = [];
  for (let x = -anilloEdificios; x <= anilloEdificios; x += 82) {
    ringPts.push([x, anilloEdificios], [x, -anilloEdificios], [x, anilloEdificios + 96], [x, -anilloEdificios - 96]);
  }
  for (let z = -anilloEdificios + 82; z <= anilloEdificios - 82; z += 82) {
    ringPts.push([anilloEdificios, z], [-anilloEdificios, z], [anilloEdificios + 96, z], [-anilloEdificios - 96, z]);
  }

  for (let i = 0; i < ringPts.length; i++) {
    const [bx, bz] = ringPts[i];
    if (Math.hypot(bx, bz - spawnZ) < 42) continue;
    const w = 52 + ((i * 19) % 14);
    const d = 48 + ((i * 23) % 14);
    const h = i % 5 === 0 ? 38 + ((i * 11) % 24) : 22 + ((i * 7) % 14);

    // Manzana octa-chaflanada
    const bg = new THREE.CylinderGeometry(w * 0.62, w * 0.62, h, 8);
    bg.rotateY(Math.PI / 8);
    const bm = new THREE.Mesh(bg, i % 5 === 0 ? matModerno : matEixample);
    bm.position.set(bx, h * 0.5, bz);
    bm.castShadow = true;
    bm.receiveShadow = true;
    group.add(bm);

    const topG = new THREE.CylinderGeometry(w * 0.58, w * 0.6, 0.9, 8);
    topG.rotateY(Math.PI / 8);
    const topM = new THREE.Mesh(topG, matTecho);
    topM.position.set(bx, h + 0.45, bz);
    group.add(topM);
    geoms.push(bg, topG);
  }

  // Palmeras mediterráneas bordeando la explanada
  const palmTroncoG = new THREE.CylinderGeometry(0.24, 0.42, 7.5, 7);
  const palmCopaG = new THREE.ConeGeometry(3.1, 2.2, 7);
  const palmTroncoM = new THREE.MeshStandardMaterial({ color: 0x6f5742, roughness: 0.9 });
  const palmCopaM = new THREE.MeshStandardMaterial({ color: 0x3b7638, roughness: 0.8 });
  geoms.push(palmTroncoG, palmCopaG);
  mats.push(palmTroncoM, palmCopaM);

  for (let k = 0; k < 24; k++) {
    const ang = (k / 24) * Math.PI * 2;
    const px = Math.cos(ang) * (clearRad + 12);
    const pz = Math.sin(ang) * (clearRad + 12);
    if (Math.hypot(px, pz - spawnZ) < 16) continue;
    const t = new THREE.Mesh(palmTroncoG, palmTroncoM);
    t.position.set(px, 3.75, pz);
    t.castShadow = true;
    const c = new THREE.Mesh(palmCopaG, palmCopaM);
    c.position.set(px, 7.9, pz);
    c.castShadow = true;
    group.add(t, c);
  }

  // Sierra de Collserola de fondo
  const collG = new THREE.ConeGeometry(160, 85, 6);
  const collM = new THREE.MeshStandardMaterial({ color: 0x5c726b, roughness: 1.0 });
  const collMesh = new THREE.Mesh(collG, collM);
  collMesh.position.set(-140, 40, -520);
  collMesh.scale.set(2.4, 1, 0.9);
  group.add(collMesh);
  geoms.push(collG);
  mats.push(collM);

  return {
    cieloColor: 0x99c4e6,
    nieblaColor: 0xcfe0ec,
    nieblaNear: 320,
    nieblaFar: 920,
    extrasDestruibles,
    dispose() {
      scene.remove(group);
      geoms.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      texs.forEach((t) => t.dispose());
    },
  };
}

function crearEntornoMadrid(scene, buildingSize, spawnMaquina) {
  const group = new THREE.Group();
  group.name = 'Entorno_Madrid';
  scene.add(group);

  const geoms = [];
  const mats = [];
  const texs = [];
  const extrasDestruibles = [];

  const clearRad = Math.max(115, Math.max(buildingSize.x, buildingSize.z) * 0.56 + 24);
  const spawnZ = spawnMaquina[2] || 156;

  // Suelo de Madrid / Chamartín
  const groundG = new THREE.PlaneGeometry(1400, 1400);
  groundG.rotateX(-Math.PI / 2);
  const groundM = new THREE.MeshStandardMaterial({ color: 0x6f7378, roughness: 0.94 });
  const groundMesh = new THREE.Mesh(groundG, groundM);
  groundMesh.receiveShadow = true;
  group.add(groundMesh);
  geoms.push(groundG);
  mats.push(groundM);

  // Explanada de granito alrededor del Bernabéu (por debajo del acerado del propio GLB para evitar z-fighting)
  const plazaG = new THREE.BoxGeometry(clearRad * 2.1, 0.06, clearRad * 2.1);
  const plazaM = new THREE.MeshStandardMaterial({ color: 0xc2c3c6, roughness: 0.86 });
  const plazaMesh = new THREE.Mesh(plazaG, plazaM);
  plazaMesh.position.y = 0.015;
  plazaMesh.receiveShadow = true;
  group.add(plazaMesh);
  geoms.push(plazaG);
  mats.push(plazaM);

  // Gran Paseo de la Castellana (bulevar amplio con mediana ajardinada)
  const texAsfalto = crearTexturaAsfaltoUrbano();
  texs.push(texAsfalto);
  const roadMat = new THREE.MeshStandardMaterial({ map: texAsfalto, roughness: 0.88 });
  mats.push(roadMat);

  const distCastellana = clearRad + 34;
  for (const offset of [-distCastellana, distCastellana]) {
    const rg = new THREE.PlaneGeometry(24, 860);
    rg.rotateX(-Math.PI / 2);
    const rm = new THREE.Mesh(rg, roadMat);
    rm.position.set(offset, 0.055, 0);
    rm.receiveShadow = true;
    group.add(rm);
    geoms.push(rg);
  }
  // Concha Espina / Padre Damián transversales
  for (const zOff of [-distCastellana, distCastellana]) {
    const rg = new THREE.PlaneGeometry(860, 18);
    rg.rotateX(-Math.PI / 2);
    const rm = new THREE.Mesh(rg, roadMat);
    rm.position.set(0, 0.055, zOff);
    rm.receiveShadow = true;
    group.add(rm);
    geoms.push(rg);
  }

  // Bloques de Chamartín y rascacielos acristalados de AZCA / Cuatro Torres
  const texChamartin = crearTexturaVentanasUrbanas('#c9baa8', '#23313f', '#f4dba5');
  const texTorre = crearTexturaVentanasUrbanas('#849cb0', '#18374d', '#b8e1ff');
  texs.push(texChamartin, texTorre);

  const matChamartin = new THREE.MeshStandardMaterial({ map: texChamartin, roughness: 0.78 });
  const matTorre = new THREE.MeshStandardMaterial({ map: texTorre, roughness: 0.25, metalness: 0.62 });
  mats.push(matChamartin, matTorre);

  const anillo = distCastellana + 48;
  const coords = [];
  for (let x = -anillo; x <= anillo; x += 84) {
    coords.push([x, anillo], [x, -anillo], [x, anillo + 92], [x, -anillo - 92]);
  }
  for (let z = -anillo + 84; z <= anillo - 84; z += 84) {
    coords.push([anillo, z], [-anillo, z], [anillo + 92, z], [-anillo - 92, z]);
  }

  for (let i = 0; i < coords.length; i++) {
    const [bx, bz] = coords[i];
    if (Math.hypot(bx, bz - spawnZ) < 42) continue;
    const esTorre = (bx < -anillo + 10 || i % 7 === 0);
    const w = esTorre ? 36 + ((i * 13) % 14) : 52 + ((i * 17) % 18);
    const d = esTorre ? 36 + ((i * 11) % 14) : 44 + ((i * 13) % 18);
    const h = esTorre ? 64 + ((i * 29) % 58) : 26 + ((i * 11) % 16);

    const bg = new THREE.BoxGeometry(w, h, d);
    const bm = new THREE.Mesh(bg, esTorre ? matTorre : matChamartin);
    bm.position.set(bx, h * 0.5, bz);
    bm.castShadow = true;
    bm.receiveShadow = true;
    group.add(bm);
    geoms.push(bg);
  }

  // Plátanos de paseo en el bulevar
  const troncoG = new THREE.CylinderGeometry(0.22, 0.3, 4.2, 6);
  const copaG = new THREE.DodecahedronGeometry(2.8, 1);
  const troncoM = new THREE.MeshStandardMaterial({ color: 0x5d4735, roughness: 0.9 });
  const copaM = new THREE.MeshStandardMaterial({ color: 0x456f38, roughness: 0.85 });
  geoms.push(troncoG, copaG);
  mats.push(troncoM, copaM);

  for (let z = -clearRad - 10; z <= clearRad + 10; z += 24) {
    for (const sx of [-clearRad - 14, clearRad + 14]) {
      const t = new THREE.Mesh(troncoG, troncoM);
      t.position.set(sx, 2.1, z);
      const c = new THREE.Mesh(copaG, copaM);
      c.position.set(sx, 5.4, z);
      c.castShadow = true;
      group.add(t, c);
    }
  }

  return {
    cieloColor: 0x8fbce3,
    nieblaColor: 0xd0e0ec,
    nieblaNear: 310,
    nieblaFar: 900,
    extrasDestruibles,
    dispose() {
      scene.remove(group);
      geoms.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      texs.forEach((t) => t.dispose());
    },
  };
}

function crearEntornoObra(scene, buildingSize) {
  const group = new THREE.Group();
  group.name = 'Entorno_Obra';
  scene.add(group);

  const geoms = [];
  const mats = [];
  const clearRad = Math.max(48, Math.max(buildingSize.x, buildingSize.z) * 0.65 + 24);

  const groundG = new THREE.PlaneGeometry(900, 900);
  groundG.rotateX(-Math.PI / 2);
  const groundM = new THREE.MeshStandardMaterial({ color: 0x6f685f, roughness: 0.96 });
  const ground = new THREE.Mesh(groundG, groundM);
  ground.receiveShadow = true;
  group.add(ground);
  geoms.push(groundG);
  mats.push(groundM);

  const padG = new THREE.CylinderGeometry(clearRad + 12, clearRad + 12, 0.16, 44);
  const padM = new THREE.MeshStandardMaterial({ color: 0x8d8983, roughness: 0.9 });
  const pad = new THREE.Mesh(padG, padM);
  pad.position.y = 0.08;
  pad.receiveShadow = true;
  group.add(pad);
  geoms.push(padG);
  mats.push(padM);

  // Barreras Jersey naranjas/blancas delimitando el perímetro de demolición
  const barrG = new THREE.BoxGeometry(3.8, 1.15, 0.85);
  const barrNaranja = new THREE.MeshStandardMaterial({ color: 0xd96820, roughness: 0.72 });
  const barrBlanca = new THREE.MeshStandardMaterial({ color: 0xe6e4de, roughness: 0.78 });
  geoms.push(barrG);
  mats.push(barrNaranja, barrBlanca);

  const nBarr = 28;
  const rBarr = clearRad + 10;
  for (let i = 0; i < nBarr; i++) {
    const a = (i / nBarr) * Math.PI * 2;
    const b = new THREE.Mesh(barrG, i % 2 === 0 ? barrNaranja : barrBlanca);
    b.position.set(Math.cos(a) * rBarr, 0.58, Math.sin(a) * rBarr);
    b.rotation.y = -a + Math.PI / 2;
    b.castShadow = true;
    b.receiveShadow = true;
    group.add(b);
  }

  // Caseta de obra y grúa torre lejana de ambientación
  const cabinG = new THREE.BoxGeometry(9.5, 3.4, 3.6);
  const cabinM = new THREE.MeshStandardMaterial({ color: 0xd6d2c9, roughness: 0.7 });
  const cabin = new THREE.Mesh(cabinG, cabinM);
  cabin.position.set(-clearRad - 22, 1.7, 18);
  cabin.castShadow = true;
  group.add(cabin);
  geoms.push(cabinG);
  mats.push(cabinM);

  return {
    cieloColor: 0xa2c0d6,
    nieblaColor: 0xcad4db,
    nieblaNear: 240,
    nieblaFar: 640,
    extrasDestruibles: [],
    dispose() {
      scene.remove(group);
      geoms.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}

export async function crearEntorno(scene, tipoEntorno, objetivoConfig, buildingSize, spawnMaquina = [0, 0, 56], opciones = {}) {
  if (tipoEntorno === 'moguer') {
    return crearEntornoMoguer(scene, objetivoConfig, buildingSize, spawnMaquina, opciones);
  }
  const entorno =
    tipoEntorno === 'barcelona'
      ? await crearEntornoBarcelona(scene, buildingSize, spawnMaquina)
      : tipoEntorno === 'madrid'
        ? await crearEntornoMadrid(scene, buildingSize, spawnMaquina)
        : await crearEntornoObra(scene, buildingSize);
  return {
    getAlturaSuelo: () => 0,
    update() {},
    ...entorno,
  };
}
