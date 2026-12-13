import * as THREE from 'three';

let cacheDatosMoguer = null;

async function cargarDatosMoguer() {
  if (cacheDatosMoguer) return cacheDatosMoguer;
  const resp = await fetch('./datos/moguer-circuito.json');
  if (!resp.ok) throw new Error(`No se pudo cargar moguer-circuito.json (${resp.status})`);
  cacheDatosMoguer = await resp.json();
  return cacheDatosMoguer;
}

function crearTexturaFachadaAndaluza() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');

  // Cal blanca cálida
  ctx.fillStyle = '#f4efe6';
  ctx.fillRect(0, 0, 256, 256);

  // Zócalo inferior albero/grisáceo
  ctx.fillStyle = '#d4b475';
  ctx.fillRect(0, 212, 256, 44);
  ctx.fillStyle = '#c49d5a';
  ctx.fillRect(0, 210, 256, 4);

  // Dos hileras de ventanas típicas moguerenas con rejas y contraventanas
  const cols = [42, 118, 194];
  const rows = [42, 130];
  for (const y of rows) {
    for (const x of cols) {
      // Marco y vidrio oscuro
      ctx.fillStyle = '#33404a';
      ctx.fillRect(x - 16, y - 22, 32, 46);
      // Contraventanas verde oliva o madera
      ctx.fillStyle = '#486049';
      ctx.fillRect(x - 24, y - 22, 8, 46);
      ctx.fillRect(x + 16, y - 22, 8, 46);
      // Balcón/forja negra
      ctx.fillStyle = '#25282c';
      ctx.fillRect(x - 20, y + 18, 40, 4);
      for (let rx = -16; rx <= 16; rx += 8) {
        ctx.fillRect(x + rx, y + 4, 2, 14);
      }
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(0.16, 0.14);
  return tex;
}

function cargarTexturaSuelo(ruta, repeatX = 18, repeatY = 18) {
  const loader = new THREE.TextureLoader();
  const tex = loader.load(ruta);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  return tex;
}

function areaPoligono(pts) {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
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
  let totalPos = 0;
  let totalIdx = 0;
  let hasUv = true;

  for (const g of geometrias) {
    totalPos += g.attributes.position.count;
    totalIdx += g.index ? g.index.count : g.attributes.position.count;
    if (!g.attributes.uv) hasUv = false;
  }

  const pos = new Float32Array(totalPos * 3);
  const norm = new Float32Array(totalPos * 3);
  const uv = hasUv ? new Float32Array(totalPos * 2) : null;
  const idx = new Uint32Array(totalIdx);

  let pOff = 0;
  let iOff = 0;

  for (const g of geometrias) {
    const gPos = g.attributes.position.array;
    const gNorm = g.attributes.normal.array;
    const vCount = g.attributes.position.count;

    pos.set(gPos, pOff * 3);
    norm.set(gNorm, pOff * 3);
    if (uv && g.attributes.uv) {
      uv.set(g.attributes.uv.array, pOff * 2);
    }

    if (g.index) {
      const srcIdx = g.index.array;
      for (let k = 0; k < srcIdx.length; k++) {
        idx[iOff + k] = srcIdx[k] + pOff;
      }
      iOff += srcIdx.length;
    } else {
      for (let k = 0; k < vCount; k++) {
        idx[iOff + k] = pOff + k;
      }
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
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export async function crearEntornoMoguer(scene, objetivoConfig, buildingSize, spawnMaquina = [0, 0, 56]) {
  const group = new THREE.Group();
  group.name = 'Entorno_Moguer';
  scene.add(group);

  const disposableGeoms = [];
  const disposableMats = [];
  const disposableTex = [];
  const extrasDestruibles = [];

  const datos = await cargarDatosMoguer();
  const centro = objetivoConfig.moguerCentro || [-57.07, 11.16];
  const cx0 = centro[0];
  const cz0 = centro[1];
  const clearRadius = Math.max(28, Math.max(buildingSize.x, buildingSize.z) * 0.56 + 18);
  const spawnX = spawnMaquina[0] || 0;
  const spawnZ = spawnMaquina[2] || 56;

  // Texturas locales reales de Moguer (copiadas desde Rallys)
  const texAdoquin = cargarTexturaSuelo('./texturas/suelo_adoquin.jpg', 28, 28);
  const texAndalucia = cargarTexturaSuelo('./texturas/suelo_andalucia.jpg', 38, 38);
  const texAsfalto = cargarTexturaSuelo('./texturas/suelo_asfalto.jpg', 4, 24);
  const texFachada = crearTexturaFachadaAndaluza();
  disposableTex.push(texAdoquin, texAndalucia, texAsfalto, texFachada);

  // 1. Terreno amplio de la campiña de Moguer
  const sueloGeom = new THREE.PlaneGeometry(1100, 1100);
  sueloGeom.rotateX(-Math.PI / 2);
  const sueloMat = new THREE.MeshStandardMaterial({
    color: 0xd9cdb8,
    map: texAndalucia,
    roughness: 0.94,
    metalness: 0.02,
  });
  const sueloMesh = new THREE.Mesh(sueloGeom, sueloMat);
  sueloMesh.receiveShadow = true;
  group.add(sueloMesh);
  disposableGeoms.push(sueloGeom);
  disposableMats.push(sueloMat);

  // 2. Explanada / Plaza mayor adoquinada bajo el monumento y la zona de demolición
  const plazaRadio = Math.max(clearRadius + 24, 64);
  const plazaGeom = new THREE.CircleGeometry(plazaRadio, 48);
  plazaGeom.rotateX(-Math.PI / 2);
  const plazaMat = new THREE.MeshStandardMaterial({
    color: 0xe6dfd0,
    map: texAdoquin,
    roughness: 0.88,
    metalness: 0.04,
  });
  const plazaMesh = new THREE.Mesh(plazaGeom, plazaMat);
  plazaMesh.position.y = 0.03;
  plazaMesh.receiveShadow = true;
  group.add(plazaMesh);
  disposableGeoms.push(plazaGeom);
  disposableMats.push(plazaMat);

  // Bordillo elegante alrededor de la plaza
  const anilloGeom = new THREE.RingGeometry(plazaRadio - 1.2, plazaRadio + 0.5, 48);
  anilloGeom.rotateX(-Math.PI / 2);
  const anilloMat = new THREE.MeshStandardMaterial({ color: 0xb9aa92, roughness: 0.85 });
  const anilloMesh = new THREE.Mesh(anilloGeom, anilloMat);
  anilloMesh.position.y = 0.045;
  anilloMesh.receiveShadow = true;
  group.add(anilloMesh);
  disposableGeoms.push(anilloGeom);
  disposableMats.push(anilloMat);

  // 3. Red real de calles de Moguer alrededor del centro
  const eje = datos.eje || [];
  const tramos = datos.tramos || [];
  const bucketsCalle = { asfalto: [], adoquin: [], andalucia: [] };

  for (let i = 0; i < eje.length - 1; i++) {
    const p1 = eje[i];
    const p2 = eje[i + 1];
    const x1 = p1[0] - cx0;
    const z1 = p1[1] - cz0;
    const x2 = p2[0] - cx0;
    const z2 = p2[1] - cz0;
    const mx = (x1 + x2) * 0.5;
    const mz = (z1 + z2) * 0.5;
    const dist = Math.hypot(mx, mz);
    if (dist > 390 || dist < clearRadius * 0.72) continue;

    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    if (len < 0.2 || len > 45) continue;

    const tramo = tramos[i] || {};
    const ancho = Math.max(5.0, Number(tramo.ancho) || 7.2);
    const nx = (-dz / len) * (ancho * 0.5);
    const nz = (dx / len) * (ancho * 0.5);

    const texKey = tramo.tex === 'adoquin' ? 'adoquin' : (tramo.tex === 'andalucia' ? 'andalucia' : 'asfalto');
    bucketsCalle[texKey].push({
      v: [
        x1 + nx, z1 + nz,
        x1 - nx, z1 - nz,
        x2 + nx, z2 + nz,
        x2 - nx, z2 - nz,
      ],
      len,
    });
  }

  const matCalles = {
    asfalto: new THREE.MeshStandardMaterial({ color: 0x62666b, map: texAsfalto, roughness: 0.9 }),
    adoquin: new THREE.MeshStandardMaterial({ color: 0xd6cab6, map: texAdoquin, roughness: 0.88 }),
    andalucia: new THREE.MeshStandardMaterial({ color: 0xddd2be, map: texAndalucia, roughness: 0.9 }),
  };
  Object.values(matCalles).forEach((m) => disposableMats.push(m));

  for (const [k, quads] of Object.entries(bucketsCalle)) {
    if (!quads.length) continue;
    const pos = new Float32Array(quads.length * 4 * 3);
    const norm = new Float32Array(quads.length * 4 * 3);
    const uv = new Float32Array(quads.length * 4 * 2);
    const idx = new Uint32Array(quads.length * 6);
    const yLvl = k === 'asfalto' ? 0.055 : 0.048;

    for (let q = 0; q < quads.length; q++) {
      const { v, len } = quads[q];
      const vBase = q * 4;
      for (let t = 0; t < 4; t++) {
        pos[(vBase + t) * 3] = v[t * 2];
        pos[(vBase + t) * 3 + 1] = yLvl;
        pos[(vBase + t) * 3 + 2] = v[t * 2 + 1];
        norm[(vBase + t) * 3] = 0;
        norm[(vBase + t) * 3 + 1] = 1;
        norm[(vBase + t) * 3 + 2] = 0;
      }
      uv[vBase * 2] = 0; uv[vBase * 2 + 1] = 0;
      uv[(vBase + 1) * 2] = 1; uv[(vBase + 1) * 2 + 1] = 0;
      uv[(vBase + 2) * 2] = 0; uv[(vBase + 2) * 2 + 1] = len * 0.15;
      uv[(vBase + 3) * 2] = 1; uv[(vBase + 3) * 2 + 1] = len * 0.15;

      const iBase = q * 6;
      idx[iBase] = vBase; idx[iBase + 1] = vBase + 1; idx[iBase + 2] = vBase + 2;
      idx[iBase + 3] = vBase + 1; idx[iBase + 4] = vBase + 3; idx[iBase + 5] = vBase + 2;
    }

    const cg = new THREE.BufferGeometry();
    cg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    cg.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
    cg.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    cg.setIndex(new THREE.BufferAttribute(idx, 1));
    const mesh = new THREE.Mesh(cg, matCalles[k]);
    mesh.receiveShadow = true;
    group.add(mesh);
    disposableGeoms.push(cg);
  }

  // 4. Casas reales del catastro de Moguer (extruidas por polígono y agrupadas por color encalado + tejado)
  const paletteFachadas = [0xf4f1ea, 0xf7f4ee, 0xefe9dc, 0xf2eee4];
  const paletteTejados = [0xb65c3a, 0xa24c2e, 0xc36b43];

  const matsFachada = paletteFachadas.map((col) => {
    const m = new THREE.MeshStandardMaterial({
      color: col,
      map: texFachada,
      roughness: 0.88,
      metalness: 0.02,
    });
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
  let destruiblesCount = 0;

  for (let i = 0; i < casas.length; i++) {
    const poly = casas[i];
    if (!Array.isArray(poly) || poly.length < 3) continue;

    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    let sx = 0, sz = 0;
    const pts = [];
    for (const p of poly) {
      const lx = p[0] - cx0;
      const lz = p[1] - cz0;
      pts.push([lx, lz]);
      sx += lx;
      sz += lz;
      minX = Math.min(minX, lx); maxX = Math.max(maxX, lx);
      minZ = Math.min(minZ, lz); maxZ = Math.max(maxZ, lz);
    }

    const cx = sx / pts.length;
    const cz = sz / pts.length;
    const distOrigin = Math.hypot(cx, cz);
    if (distOrigin > 350) continue;

    // Respetar el anillo limpio del monumento y de la zona inicial de la máquina
    const houseRad = Math.hypot(maxX - minX, maxZ - minZ) * 0.5;
    if (distOrigin - houseRad < clearRadius + 2) continue;
    if (Math.hypot(cx - spawnX, cz - spawnZ) - houseRad < 15) continue;

    const area = areaPoligono(pts);
    if (area < 18 || area > 5000) continue;

    const rnd = hashId(i + 1);
    const floors = area > 450 ? 2 : (rnd > 0.62 ? 2 : 1);
    const altura = floors === 1 ? 4.4 + rnd * 1.8 : 7.6 + rnd * 2.4;

    // Shape en plano XY con Y = -Z para rotar -PI/2 sobre X y quedar exactamente en (X, +Y, Z)
    const shape = new THREE.Shape();
    shape.moveTo(pts[0][0], -pts[0][1]);
    for (let k = 1; k < pts.length; k++) {
      shape.lineTo(pts[k][0], -pts[k][1]);
    }
    shape.closePath();

    const gWall = new THREE.ExtrudeGeometry(shape, { depth: altura, bevelEnabled: false, steps: 1 });
    gWall.rotateX(-Math.PI / 2);

    const gRoof = new THREE.ExtrudeGeometry(shape, { depth: 0.75, bevelEnabled: true, bevelThickness: 0.35, bevelSize: 0.35, bevelSegments: 1 });
    gRoof.rotateX(-Math.PI / 2);
    gRoof.translate(0, altura, 0);

    const colIdx = i % paletteFachadas.length;
    const roofIdx = i % paletteTejados.length;

    // Hasta 18 casas cercanas a la plaza son destruibles individualmente con bola o cizalla
    if (destruiblesCount < 18 && distOrigin < clearRadius + 56 && area < 420) {
      destruiblesCount += 1;
      const gWallCentered = gWall.clone();
      gWallCentered.translate(-cx, 0, -cz);
      const gRoofCentered = gRoof.clone();
      gRoofCentered.translate(-cx, 0, -cz);

      const houseGrp = new THREE.Group();
      houseGrp.position.set(cx, 0, cz);
      const mW = new THREE.Mesh(gWallCentered, matsFachada[colIdx]);
      const mR = new THREE.Mesh(gRoofCentered, matsTejado[roofIdx]);
      mW.castShadow = mW.receiveShadow = true;
      mR.castShadow = mR.receiveShadow = true;
      houseGrp.add(mW, mR);
      group.add(houseGrp);

      disposableGeoms.push(gWallCentered, gRoofCentered);
      gWall.dispose();
      gRoof.dispose();

      extrasDestruibles.push({
        pos: new THREE.Vector3(cx, altura * 0.5, cz),
        radius: Math.max(5.5, houseRad),
        hp: 110 + area * 0.15,
        destroyed: false,
        mesh: houseGrp,
        alDestruir() {
          if (this.destroyed) return;
          this.destroyed = true;
          this.mesh.scale.set(1.06, 0.14, 1.06);
          this.mesh.rotation.z = (Math.random() - 0.5) * 0.25;
        },
      });
      continue;
    }

    wallGeoms[colIdx].push(gWall);
    roofGeoms[roofIdx].push(gRoof);
  }

  for (let i = 0; i < wallGeoms.length; i++) {
    const mergedWall = construirMallaCombinada(wallGeoms[i], matsFachada[i]);
    if (mergedWall) {
      group.add(mergedWall);
      disposableGeoms.push(mergedWall.geometry);
    }
  }
  for (let i = 0; i < roofGeoms.length; i++) {
    const mergedRoof = construirMallaCombinada(roofGeoms[i], matsTejado[i]);
    if (mergedRoof) {
      group.add(mergedRoof);
      disposableGeoms.push(mergedRoof.geometry);
    }
  }

  // 5. Naranjos andaluces y farolas de forja alrededor de la plaza
  const naranjoCopaGeom = new THREE.IcosahedronGeometry(1.75, 1);
  const troncoGeom = new THREE.CylinderGeometry(0.18, 0.24, 2.2, 6);
  const copaMat = new THREE.MeshStandardMaterial({ color: 0x3b662f, roughness: 0.85 });
  const troncoMat = new THREE.MeshStandardMaterial({ color: 0x5c422c, roughness: 0.92 });
  const posteMat = new THREE.MeshStandardMaterial({ color: 0x20252b, metalness: 0.7, roughness: 0.4 });
  const farolMat = new THREE.MeshBasicMaterial({ color: 0xffe4a8 });
  disposableGeoms.push(naranjoCopaGeom, troncoGeom);
  disposableMats.push(copaMat, troncoMat, posteMat, farolMat);

  const nNaranjos = 16;
  const rPlazaArbol = plazaRadio - 2.4;
  const posteGeom = new THREE.CylinderGeometry(0.09, 0.14, 4.6, 6);
  const globoGeom = new THREE.SphereGeometry(0.32, 8, 8);
  disposableGeoms.push(posteGeom, globoGeom);

  for (let k = 0; k < nNaranjos; k++) {
    const ang = (k / nNaranjos) * Math.PI * 2 + 0.12;
    const ax = Math.cos(ang) * rPlazaArbol;
    const az = Math.sin(ang) * rPlazaArbol;
    if (Math.hypot(ax - spawnX, az - spawnZ) < 12) continue;

    if (k % 2 === 0) {
      const tr = new THREE.Mesh(troncoGeom, troncoMat);
      tr.position.set(ax, 1.1, az);
      tr.castShadow = true;
      const co = new THREE.Mesh(naranjoCopaGeom, copaMat);
      co.position.set(ax, 3.0, az);
      co.castShadow = true;
      group.add(tr, co);
    } else {
      const post = new THREE.Mesh(posteGeom, posteMat);
      post.position.set(ax, 2.3, az);
      const gl = new THREE.Mesh(globoGeom, farolMat);
      gl.position.set(ax, 4.7, az);
      group.add(post, gl);
    }
  }

  // 6. Lomas suaves de la campiña onubense y olivares en el horizonte lejano (sin muro vertical brusco)
  const lomaGeom = new THREE.SphereGeometry(95, 16, 10);
  const lomaMat = new THREE.MeshStandardMaterial({ color: 0xa6ae84, roughness: 1.0 });
  disposableGeoms.push(lomaGeom);
  disposableMats.push(lomaMat);

  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2 + 0.2;
    const distLoma = 460 + (i % 3) * 45;
    const loma = new THREE.Mesh(lomaGeom, lomaMat);
    loma.position.set(Math.cos(ang) * distLoma, -68, Math.sin(ang) * distLoma);
    loma.scale.set(2.2, 0.85, 1.5);
    group.add(loma);
  }

  return {
    cieloColor: 0xa4cbe8,
    nieblaColor: 0xc2d8e6,
    nieblaNear: 210,
    nieblaFar: 560,
    extrasDestruibles,
    dispose() {
      scene.remove(group);
      for (const g of disposableGeoms) g.dispose();
      for (const m of disposableMats) m.dispose();
      for (const t of disposableTex) t.dispose();
    },
  };
}
