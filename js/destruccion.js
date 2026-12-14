import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

const loaderCompartido = (() => {
  const gltf = new GLTFLoader();
  const draco = new DRACOLoader();
  draco.setDecoderPath('./vendor/three/libs/draco/');
  gltf.setDRACOLoader(draco);
  return gltf;
})();

function hash3(ix, iy, iz, salt = 1) {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(iz, 2147483647) + Math.imul(salt, 1597334677);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function clonarMaterialSolido(mat, cracked = false) {
  if (!mat) {
    return new THREE.MeshStandardMaterial({
      color: cracked ? 0x6b5c4d : 0xb8b0a2,
      roughness: 0.9,
      metalness: 0.08,
      side: THREE.DoubleSide,
    });
  }
  const clon = mat.clone();
  clon.side = THREE.DoubleSide;
  if (cracked) {
    if (clon.color) {
      clon.color = clon.color.clone().multiplyScalar(0.68);
    }
    if ('roughness' in clon) clon.roughness = Math.min(1, (clon.roughness || 0.7) + 0.18);
  }
  return clon;
}

function extraerColorMaterial(mat) {
  if (mat && mat.color) {
    return mat.color.getHex();
  }
  return 0xb5aba0;
}

export class DestructibleBuilding {
  constructor(scene, config, efectos, sonido) {
    this.scene = scene;
    this.config = config;
    this.efectos = efectos;
    this.sonido = sonido;

    this.group = new THREE.Group();
    this.group.name = `Edificio_${config.id || 'objetivo'}`;
    scene.add(this.group);

    this.chunks = [];
    this.groundAnchorIds = [];
    this.delayedFalls = [];
    this.bounds = new THREE.Box3();
    this.size = new THREE.Vector3(60, 30, 60);
    this.totalChunks = 0;
    this.destroyedChunks = 0;
    this.structuralCollapseCount = 0;
    this.lastCollapseNotification = 0;

    this.baseMaterials = [];
    this.crackedMaterials = [];
  }

  async cargar() {
    const gltf = await loaderCompartido.loadAsync(this.config.archivo);
    const root = gltf.scene || gltf.scenes[0];
    if (!root) {
      throw new Error(`El archivo GLB ${this.config.archivo} no contiene ninguna escena 3D`);
    }

    // 1. Ocultar mallas auxiliares especificadas en catálogo (plazas, palmeras, farolas externas)
    const ocultarLista = (this.config.ocultar || []).map((s) => String(s).toLowerCase());
    if (ocultarLista.length > 0) {
      root.traverse((obj) => {
        const nom = (obj.name || '').toLowerCase();
        if (nom && ocultarLista.some((pat) => nom === pat || nom.startsWith(pat))) {
          obj.visible = false;
        }
      });
    }

    root.updateMatrixWorld(true);

    // 2. Calcular envolvente únicamente de las mallas visibles
    const boxRaw = new THREE.Box3();
    const tmpBox = new THREE.Box3();
    let visibleMeshCount = 0;
    root.traverse((obj) => {
      if (!obj.isMesh || !this._esVisibleEnJerarquia(obj)) return;
      if (!obj.geometry) return;
      obj.geometry.computeBoundingBox();
      if (!obj.geometry.boundingBox) return;
      tmpBox.copy(obj.geometry.boundingBox).applyMatrix4(obj.matrixWorld);
      boxRaw.union(tmpBox);
      visibleMeshCount += 1;
    });

    if (visibleMeshCount === 0 || boxRaw.isEmpty()) {
      throw new Error('El modelo GLB no contiene geometría visible');
    }

    const sizeRaw = new THREE.Vector3();
    const centerRaw = new THREE.Vector3();
    boxRaw.getSize(sizeRaw);
    boxRaw.getCenter(centerRaw);

    const horizRaw = Math.max(0.01, sizeRaw.x, sizeRaw.z);
    const escala = (Number(this.config.anchoObjetivo) || horizRaw) / horizRaw * (Number(this.config.escala) || 1.0);
    const rotY = Number(this.config.rotY) || 0;

    // 3. Transformación de normalización: exacta si viene en catálogo, o centrada en X/Z sobre Y=0
    const matNorm = new THREE.Matrix4();
    if (this.config.transformExacto) {
      const te = this.config.transformExacto;
      const cm = te.centroModelo || [0, 0, 0];
      const ev = te.escalaVec || [1, 1, 1];
      const rY = Number(te.rotY ?? rotY) || 0;
      const offY = Number(te.offsetY) || 0;
      const mT1 = new THREE.Matrix4().makeTranslation(-cm[0], -cm[1], -cm[2]);
      const mS = new THREE.Matrix4().makeScale(ev[0], ev[1], ev[2]);
      const mR = new THREE.Matrix4().makeRotationY(rY);
      const mOff = new THREE.Matrix4().makeTranslation(0, offY, 0);
      matNorm.multiplyMatrices(mOff, mR).multiply(mS).multiply(mT1);
    } else {
      const mTransOrigin = new THREE.Matrix4().makeTranslation(-centerRaw.x, -boxRaw.min.y, -centerRaw.z);
      const mScale = new THREE.Matrix4().makeScale(escala, escala, escala);
      const mRotY = new THREE.Matrix4().makeRotationY(rotY);
      matNorm.multiplyMatrices(mRotY, mScale).multiply(mTransOrigin);
    }

    if (Array.isArray(this.config.posicionMundo) && this.config.posicionMundo.length >= 3) {
      const [px, py, pz] = this.config.posicionMundo;
      matNorm.premultiply(new THREE.Matrix4().makeTranslation(Number(px) || 0, Number(py) || 0, Number(pz) || 0));
    }

    const boxNorm = new THREE.Box3();
    const normalMat = new THREE.Matrix3();
    const vA = new THREE.Vector3();
    const vB = new THREE.Vector3();
    const vC = new THREE.Vector3();
    const nA = new THREE.Vector3();
    const nB = new THREE.Vector3();
    const nC = new THREE.Vector3();

    // Extraer triángulos agrupados por material global
    const matMap = new Map();
    const getMatIdx = (matOrig) => {
      if (matMap.has(matOrig)) return matMap.get(matOrig);
      const idx = this.baseMaterials.length;
      const base = clonarMaterialSolido(matOrig, false);
      const cracked = clonarMaterialSolido(matOrig, true);
      this.baseMaterials.push(base);
      this.crackedMaterials.push(cracked);
      matMap.set(matOrig, idx);
      return idx;
    };

    const registros = []; // { pos: Float32Array, norm: Float32Array, uv: Float32Array, matIdx: Int32Array, cx: Float32Array, cy: Float32Array, cz: Float32Array, count }

    const triTmpA = new THREE.Vector3();
    const triTmpB = new THREE.Vector3();
    const triTmpC = new THREE.Vector3();
    const maxEdgeLen = Math.max(3.6, Math.min(8.2, (Number(this.config.anchoObjetivo) || 60) / 16));

    const expandirTri = (a, b, c, na, nb, nc, ua, ub, uc, depth = 0) => {
      const ab = a.distanceToSquared(b);
      const bc = b.distanceToSquared(c);
      const ca = c.distanceToSquared(a);
      const maxD2 = Math.max(ab, bc, ca);
      if (depth >= 4 || maxD2 <= maxEdgeLen * maxEdgeLen) {
        return [[a, b, c, na, nb, nc, ua, ub, uc]];
      }
      // Dividir por la arista más larga
      let p0 = a, p1 = b, p2 = c;
      let n0 = na, n1 = nb, n2 = nc;
      let t0 = ua, t1 = ub, t2 = uc;
      if (bc >= ab && bc >= ca) {
        p0 = b; p1 = c; p2 = a;
        n0 = nb; n1 = nc; n2 = na;
        t0 = ub; t1 = uc; t2 = ua;
      } else if (ca >= ab && ca >= bc) {
        p0 = c; p1 = a; p2 = b;
        n0 = nc; n1 = na; n2 = nb;
        t0 = uc; t1 = ua; t2 = ub;
      }
      const pm = new THREE.Vector3().addVectors(p0, p1).multiplyScalar(0.5);
      const nm = new THREE.Vector3().addVectors(n0, n1).normalize();
      const tm = [(t0[0] + t1[0]) * 0.5, (t0[1] + t1[1]) * 0.5];
      return [
        ...expandirTri(p0, pm, p2, n0, nm, n2, t0, tm, t2, depth + 1),
        ...expandirTri(pm, p1, p2, nm, n1, n2, tm, t1, t2, depth + 1),
      ];
    };

    root.traverse((obj) => {
      if (!obj.isMesh || !this._esVisibleEnJerarquia(obj)) return;
      const geom = obj.geometry;
      const posAttr = geom?.attributes?.position;
      if (!posAttr) return;

      if (!geom.attributes.normal) {
        geom.computeVertexNormals();
      }
      const normAttr = geom.attributes.normal;
      const uvAttr = geom.attributes.uv || null;
      const indexAttr = geom.index;

      const worldMat = new THREE.Matrix4().multiplyMatrices(matNorm, obj.matrixWorld);
      normalMat.getNormalMatrix(worldMat);

      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      const groups = (Array.isArray(obj.material) && geom.groups && geom.groups.length > 0)
        ? geom.groups
        : [{ start: 0, count: indexAttr ? indexAttr.count : posAttr.count, materialIndex: 0 }];

      const triOutPos = [];
      const triOutNorm = [];
      const triOutUv = [];
      const triOutCx = [];
      const triOutCy = [];
      const triOutCz = [];
      const triOutMat = [];

      for (const grp of groups) {
        const mOrig = mats[grp.materialIndex || 0] || mats[0];
        const mIdx = getMatIdx(mOrig);
        const startV = grp.start || 0;
        const endV = Math.min(indexAttr ? indexAttr.count : posAttr.count, startV + (grp.count || 0));

        for (let i = startV; i + 2 < endV; i += 3) {
          const i0 = indexAttr ? indexAttr.getX(i) : i;
          const i1 = indexAttr ? indexAttr.getX(i + 1) : i + 1;
          const i2 = indexAttr ? indexAttr.getX(i + 2) : i + 2;

          vA.fromBufferAttribute(posAttr, i0).applyMatrix4(worldMat);
          vB.fromBufferAttribute(posAttr, i1).applyMatrix4(worldMat);
          vC.fromBufferAttribute(posAttr, i2).applyMatrix4(worldMat);

          const ax = vB.x - vA.x, ay = vB.y - vA.y, az = vB.z - vA.z;
          const bx = vC.x - vA.x, by = vC.y - vA.y, bz = vC.z - vA.z;
          const crx = ay * bz - az * by;
          const cry = az * bx - ax * bz;
          const crz = ax * by - ay * bx;
          if (crx * crx + cry * cry + crz * crz < 1e-8) continue;

          if (normAttr) {
            nA.fromBufferAttribute(normAttr, i0).applyMatrix3(normalMat).normalize();
            nB.fromBufferAttribute(normAttr, i1).applyMatrix3(normalMat).normalize();
            nC.fromBufferAttribute(normAttr, i2).applyMatrix3(normalMat).normalize();
          } else {
            nA.set(crx, cry, crz).normalize();
            nB.copy(nA);
            nC.copy(nA);
          }

          const ua = uvAttr ? [uvAttr.getX(i0), uvAttr.getY(i0)] : [0, 0];
          const ub = uvAttr ? [uvAttr.getX(i1), uvAttr.getY(i1)] : [0, 0];
          const uc = uvAttr ? [uvAttr.getX(i2), uvAttr.getY(i2)] : [0, 0];

          const subTris = expandirTri(
            triTmpA.copy(vA).clone(),
            triTmpB.copy(vB).clone(),
            triTmpC.copy(vC).clone(),
            nA.clone(),
            nB.clone(),
            nC.clone(),
            ua, ub, uc, 0
          );

          for (const [sa, sb, sc, sna, snb, snc, sua, sub, suc] of subTris) {
            boxNorm.expandByPoint(sa);
            boxNorm.expandByPoint(sb);
            boxNorm.expandByPoint(sc);
            triOutPos.push(sa.x, sa.y, sa.z, sb.x, sb.y, sb.z, sc.x, sc.y, sc.z);
            triOutNorm.push(sna.x, sna.y, sna.z, snb.x, snb.y, snb.z, snc.x, snc.y, snc.z);
            triOutUv.push(sua[0], sua[1], sub[0], sub[1], suc[0], suc[1]);
            triOutCx.push((sa.x + sb.x + sc.x) / 3);
            triOutCy.push((sa.y + sb.y + sc.y) / 3);
            triOutCz.push((sa.z + sb.z + sc.z) / 3);
            triOutMat.push(mIdx);
          }
        }
      }

      if (triOutMat.length > 0) {
        registros.push({
          posArr: new Float32Array(triOutPos),
          normArr: new Float32Array(triOutNorm),
          uvArr: new Float32Array(triOutUv),
          cxArr: new Float32Array(triOutCx),
          cyArr: new Float32Array(triOutCy),
          czArr: new Float32Array(triOutCz),
          matIdxArr: new Int32Array(triOutMat),
          count: triOutMat.length,
        });
      }
    });

    this.bounds.copy(boxNorm);
    boxNorm.getSize(this.size);

    // 4. Particionado Voronoi espacial en 135..210 fragmentos estructurales
    const aspectX = Math.max(0.5, this.size.x / Math.max(1, this.size.y));
    const aspectZ = Math.max(0.5, this.size.z / Math.max(1, this.size.y));
    let nx = Math.max(4, Math.min(8, Math.round(Math.cbrt(180 * aspectX * aspectX / aspectZ))));
    let nz = Math.max(4, Math.min(8, Math.round(nx * (aspectZ / aspectX))));
    let ny = Math.max(3, Math.min(7, Math.round(180 / (nx * nz))));
    while (nx * ny * nz > 230 && (nx > 4 || nz > 4)) {
      if (nx >= nz && nx > 4) nx -= 1;
      else if (nz > 4) nz -= 1;
    }

    const sx = Math.max(0.5, this.size.x);
    const sy = Math.max(0.5, this.size.y);
    const sz = Math.max(0.5, this.size.z);
    const totalSeeds = nx * ny * nz;
    const seedPos = new Float32Array(totalSeeds * 3);
    for (let ix = 0; ix < nx; ix++) {
      for (let iy = 0; iy < ny; iy++) {
        for (let iz = 0; iz < nz; iz++) {
          const id = (ix * ny + iy) * nz + iz;
          const jx = (hash3(ix, iy, iz, 1) - 0.5) * 0.62;
          const jy = (hash3(ix, iy, iz, 2) - 0.5) * 0.58;
          const jz = (hash3(ix, iy, iz, 3) - 0.5) * 0.62;
          seedPos[id * 3] = boxNorm.min.x + ((ix + 0.5 + jx) / nx) * sx;
          seedPos[id * 3 + 1] = boxNorm.min.y + ((iy + 0.5 + jy) / ny) * sy;
          seedPos[id * 3 + 2] = boxNorm.min.z + ((iz + 0.5 + jz) / nz) * sz;
        }
      }
    }

    // Asignar cada triángulo al punto Voronoi más cercano (búsqueda 3x3x3 en rejilla)
    const cellTriIndices = Array.from({ length: totalSeeds }, () => []);
    for (let rIdx = 0; rIdx < registros.length; rIdx++) {
      const reg = registros[rIdx];
      for (let t = 0; t < reg.count; t++) {
        const x = reg.cxArr[t];
        const y = reg.cyArr[t];
        const z = reg.czArr[t];
        const gx = Math.max(0, Math.min(nx - 1, Math.floor(((x - boxNorm.min.x) / sx) * nx)));
        const gy = Math.max(0, Math.min(ny - 1, Math.floor(((y - boxNorm.min.y) / sy) * ny)));
        const gz = Math.max(0, Math.min(nz - 1, Math.floor(((z - boxNorm.min.z) / sz) * nz)));

        let bestCell = (gx * ny + gy) * nz + gz;
        let bestDist = Infinity;

        const ixMin = Math.max(0, gx - 1), ixMax = Math.min(nx - 1, gx + 1);
        const iyMin = Math.max(0, gy - 1), iyMax = Math.min(ny - 1, gy + 1);
        const izMin = Math.max(0, gz - 1), izMax = Math.min(nz - 1, gz + 1);

        for (let ix = ixMin; ix <= ixMax; ix++) {
          for (let iy = iyMin; iy <= iyMax; iy++) {
            for (let iz = izMin; iz <= izMax; iz++) {
              const cid = (ix * ny + iy) * nz + iz;
              const dx = x - seedPos[cid * 3];
              const dy = y - seedPos[cid * 3 + 1];
              const dz = z - seedPos[cid * 3 + 2];
              const d2 = dx * dx + dy * dy + dz * dz;
              if (d2 < bestDist) {
                bestDist = d2;
                bestCell = cid;
              }
            }
          }
        }
        cellTriIndices[bestCell].push((rIdx << 20) | t);
      }
    }

    // 5. Construir mallas de fragmentos centradas en su centro de masa
    const groundThreshold = boxNorm.min.y + Math.max(2.8, this.size.y * 0.085);
    const invCell = Math.max(sx / nx, sy / ny, sz / nz);

    for (let cid = 0; cid < totalSeeds; cid++) {
      const lista = cellTriIndices[cid];
      if (!lista || lista.length === 0) continue;

      const totalT = lista.length;
      const cBox = new THREE.Box3();
      const tmpV = new THREE.Vector3();

      // Ordenar por material para generar un único BufferGeometry multi-grupo por bloque
      const bucketsMat = new Map();
      let sumX = 0, sumY = 0, sumZ = 0;

      for (let k = 0; k < totalT; k++) {
        const packed = lista[k];
        const rIdx = packed >>> 20;
        const t = packed & 0xfffff;
        const reg = registros[rIdx];
        const mIdx = reg.matIdxArr[t];
        if (!bucketsMat.has(mIdx)) bucketsMat.set(mIdx, []);
        bucketsMat.get(mIdx).push(packed);

        sumX += reg.cxArr[t];
        sumY += reg.cyArr[t];
        sumZ += reg.czArr[t];

        const pOff = t * 9;
        for (let v = 0; v < 3; v++) {
          tmpV.set(reg.posArr[pOff + v * 3], reg.posArr[pOff + v * 3 + 1], reg.posArr[pOff + v * 3 + 2]);
          cBox.expandByPoint(tmpV);
        }
      }

      const cx = sumX / totalT;
      const cy = sumY / totalT;
      const cz = sumZ / totalT;

      const posOut = new Float32Array(totalT * 9);
      const normOut = new Float32Array(totalT * 9);
      const uvOut = new Float32Array(totalT * 6);
      const geom = new THREE.BufferGeometry();

      const meshMats = [];
      let cursor = 0;
      let dominantMatIdx = 0;
      let dominantCount = -1;

      for (const [mIdx, items] of bucketsMat.entries()) {
        const startVertex = cursor * 3;
        const matLocalIndex = meshMats.length;
        meshMats.push(this.baseMaterials[mIdx]);
        if (items.length > dominantCount) {
          dominantCount = items.length;
          dominantMatIdx = mIdx;
        }

        for (let q = 0; q < items.length; q++) {
          const packed = items[q];
          const rIdx = packed >>> 20;
          const t = packed & 0xfffff;
          const reg = registros[rIdx];
          const srcP = t * 9;
          const dstP = cursor * 9;
          const srcU = t * 6;
          const dstU = cursor * 6;

          for (let v = 0; v < 3; v++) {
            posOut[dstP + v * 3] = reg.posArr[srcP + v * 3] - cx;
            posOut[dstP + v * 3 + 1] = reg.posArr[srcP + v * 3 + 1] - cy;
            posOut[dstP + v * 3 + 2] = reg.posArr[srcP + v * 3 + 2] - cz;

            normOut[dstP + v * 3] = reg.normArr[srcP + v * 3];
            normOut[dstP + v * 3 + 1] = reg.normArr[srcP + v * 3 + 1];
            normOut[dstP + v * 3 + 2] = reg.normArr[srcP + v * 3 + 2];

            uvOut[dstU + v * 2] = reg.uvArr[srcU + v * 2];
            uvOut[dstU + v * 2 + 1] = reg.uvArr[srcU + v * 2 + 1];
          }
          cursor += 1;
        }
        geom.addGroup(startVertex, items.length * 3, matLocalIndex);
      }

      geom.setAttribute('position', new THREE.BufferAttribute(posOut, 3));
      geom.setAttribute('normal', new THREE.BufferAttribute(normOut, 3));
      geom.setAttribute('uv', new THREE.BufferAttribute(uvOut, 2));
      geom.computeBoundingSphere();

      const mesh = new THREE.Mesh(geom, meshMats.length === 1 ? meshMats[0] : meshMats);
      mesh.position.set(cx, cy, cz);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.chunkIndex = this.chunks.length;
      this.group.add(mesh);

      const cSize = new THREE.Vector3();
      cBox.getSize(cSize);
      const radius = Math.max(2.2, cSize.length() * 0.45);
      const isGroundAnchor = cBox.min.y <= groundThreshold;
      const baseHp = Math.max(42, Math.min(180, 52 + cSize.length() * 1.05 + (isGroundAnchor ? 22 : 0)));

      const chunk = {
        id: this.chunks.length,
        mesh,
        matIndices: Array.from(bucketsMat.keys()),
        colorHex: extraerColorMaterial(this.baseMaterials[dominantMatIdx]),
        center: new THREE.Vector3(cx, cy, cz),
        origCenter: new THREE.Vector3(cx, cy, cz),
        localMinY: cBox.min.y - cy,
        boxMin: cBox.min.clone(),
        boxMax: cBox.max.clone(),
        radius,
        hp: baseHp,
        maxHp: baseHp,
        cracked: false,
        state: 'intact', // 'intact' | 'falling' | 'settled'
        isGroundAnchor,
        neighbors: [],
        vel: new THREE.Vector3(),
        angVel: new THREE.Vector3(),
        collapseDelay: 0,
        collapseTriggerVel: null,
        settleTimer: 0,
      };

      if (isGroundAnchor) {
        this.groundAnchorIds.push(chunk.id);
      }
      this.chunks.push(chunk);
    }

    this.totalChunks = this.chunks.length;
    this._construirGrafoEstructural(invCell);
  }

  _esVisibleEnJerarquia(obj) {
    let cur = obj;
    while (cur) {
      if (cur.visible === false) return false;
      cur = cur.parent;
    }
    return true;
  }

  _construirGrafoEstructural(tamCelda) {
    const linkMaxDist = Math.max(6.0, tamCelda * 1.72);
    const pad = Math.max(1.2, tamCelda * 0.16);
    const n = this.chunks.length;

    for (let i = 0; i < n; i++) {
      const a = this.chunks[i];
      for (let j = i + 1; j < n; j++) {
        const b = this.chunks[j];
        if (a.center.distanceTo(b.center) > linkMaxDist) continue;
        // Verificar proximidad AABB con holgura
        const toca =
          a.boxMin.x - pad <= b.boxMax.x && a.boxMax.x + pad >= b.boxMin.x &&
          a.boxMin.y - pad <= b.boxMax.y && a.boxMax.y + pad >= b.boxMin.y &&
          a.boxMin.z - pad <= b.boxMax.z && a.boxMax.z + pad >= b.boxMin.z;
        if (toca) {
          a.neighbors.push(j);
          b.neighbors.push(i);
        }
      }
    }

    // Seguridad: si algún fragmento bajo quedó desconectado pero cerca del suelo, anclarlo
    if (this.groundAnchorIds.length === 0 && this.chunks.length > 0) {
      let minYChunk = this.chunks[0];
      for (const c of this.chunks) {
        if (c.boxMin.y < minYChunk.boxMin.y) minYChunk = c;
      }
      minYChunk.isGroundAnchor = true;
      this.groundAnchorIds.push(minYChunk.id);
    }
  }

  _aplicarAspectoAgrietado(chunk) {
    if (chunk.cracked) return;
    chunk.cracked = true;
    const mats = chunk.matIndices.map((idx) => this.crackedMaterials[idx]);
    chunk.mesh.material = mats.length === 1 ? mats[0] : mats;
    // Pequeño desplazamiento estructural de grieta
    chunk.mesh.rotation.set(
      (Math.random() - 0.5) * 0.055,
      (Math.random() - 0.5) * 0.055,
      (Math.random() - 0.5) * 0.055
    );
  }

  _derribarChunk(chunk, origen, intensidad, retraso = 0) {
    if (chunk.state !== 'intact') return;
    const dir = new THREE.Vector3().subVectors(chunk.center, origen);
    dir.y += 0.35;
    if (dir.lengthSq() < 0.01) dir.set(Math.random() - 0.5, 0.5, Math.random() - 0.5);
    dir.normalize();

    const velocidad = Math.min(26, 6.5 + intensidad * 0.22 + Math.random() * 5.0);
    const vel = dir.multiplyScalar(velocidad);
    vel.y += 2.0 + Math.random() * 4.5;

    if (retraso > 0.005) {
      chunk.collapseDelay = retraso;
      chunk.collapseTriggerVel = vel;
      this.delayedFalls.push(chunk);
      chunk.state = 'pending_fall';
      return;
    }

    this._activarCaida(chunk, vel);
  }

  _activarCaida(chunk, vel) {
    if (chunk.state === 'falling' || chunk.state === 'settled') return;
    chunk.state = 'falling';
    chunk.vel.copy(vel);
    chunk.angVel.set(
      (Math.random() - 0.5) * 2.4,
      (Math.random() - 0.5) * 2.4,
      (Math.random() - 0.5) * 2.4
    );
    chunk.settleTimer = 0;
    this.destroyedChunks += 1;

    if (this.efectos) {
      this.efectos.emitirImpacto(chunk.center, 0.65, chunk.colorHex, 'bola');
    }
  }

  _comprobarColapsoEstructural(origenGolpe) {
    const n = this.chunks.length;
    const reachable = new Uint8Array(n);
    const distMap = new Int16Array(n).fill(999);
    const queue = [];

    for (const gid of this.groundAnchorIds) {
      const g = this.chunks[gid];
      if (g && g.state === 'intact') {
        reachable[gid] = 1;
        distMap[gid] = 0;
        queue.push(gid);
      }
    }

    let head = 0;
    while (head < queue.length) {
      const curId = queue[head++];
      const cur = this.chunks[curId];
      for (const nid of cur.neighbors) {
        if (reachable[nid]) continue;
        const nb = this.chunks[nid];
        if (nb.state === 'intact') {
          reachable[nid] = 1;
          distMap[nid] = distMap[curId] + 1;
          queue.push(nid);
        }
      }
    }

    let colapsados = 0;
    for (let i = 0; i < n; i++) {
      const c = this.chunks[i];
      if (c.state === 'intact' && !reachable[i]) {
        colapsados += 1;
        this._derribarChunk(c, origenGolpe, 18, Math.min(0.45, 0.045 * colapsados));
      }
    }

    if (colapsados > 0) {
      this.structuralCollapseCount += colapsados;
      this.lastCollapseNotification = performance.now();
      if (this.sonido) this.sonido.reproducirDerrumbe(colapsados);
      if (this.efectos) this.efectos.emitirDerrumbe(origenGolpe, 12 + colapsados * 0.5, 0xb5aba0);
    }
    return colapsados;
  }

  aplicarImpacto(posicion, radio = 10, fuerza = 90, tipo = 'bola') {
    let afectados = 0;
    let nuevosDerribados = 0;
    let colorPrincipal = 0xb5aba0;
    let maxDistSq = 0;

    for (const c of this.chunks) {
      if (c.state !== 'intact') continue;
      const dist = c.center.distanceTo(posicion);
      const alcance = radio + c.radius * 0.72;
      if (dist > alcance) continue;

      const factor = Math.max(0.18, 1 - dist / (alcance * 1.08));
      const dano = fuerza * factor * (tipo === 'bola' ? 1.15 : 1.0);
      c.hp -= dano;
      afectados += 1;
      colorPrincipal = c.colorHex;
      if (dist > maxDistSq) maxDistSq = dist;

      if (c.hp <= 0) {
        this._derribarChunk(c, posicion, fuerza * factor, 0);
        nuevosDerribados += 1;
      } else if (c.hp < c.maxHp * 0.58) {
        this._aplicarAspectoAgrietado(c);
      }
    }

    if (afectados > 0) {
      if (this.efectos) {
        this.efectos.emitirImpacto(
          posicion,
          Math.min(2.1, 0.65 + (fuerza / 95) * (nuevosDerribados > 0 ? 1.25 : 0.7)),
          colorPrincipal,
          tipo
        );
      }
      let colapsados = 0;
      if (nuevosDerribados > 0) {
        colapsados = this._comprobarColapsoEstructural(posicion);
      }
      return { afectados, nuevosDerribados, colapsados };
    }
    return { afectados: 0, nuevosDerribados: 0, colapsados: 0 };
  }

  colisionarCirculo(x, z, radioMaquina = 3.2) {
    let minD = Infinity;
    let pushX = 0;
    let pushZ = 0;
    for (const c of this.chunks) {
      if (c.state !== 'intact') continue;
      // Solo chocar con bloques cercanos al nivel del chasis (< 5.2 m sobre la base)
      if (c.boxMin.y > this.bounds.min.y + 5.2) continue;
      const cMinX = c.boxMin.x - radioMaquina;
      const cMaxX = c.boxMax.x + radioMaquina;
      const cMinZ = c.boxMin.z - radioMaquina;
      const cMaxZ = c.boxMax.z + radioMaquina;
      if (x >= cMinX && x <= cMaxX && z >= cMinZ && z <= cMaxZ) {
        const dxL = x - cMinX;
        const dxR = cMaxX - x;
        const dzT = z - cMinZ;
        const dzB = cMaxZ - z;
        const m = Math.min(dxL, dxR, dzT, dzB);
        if (m < minD) {
          minD = m;
          if (m === dxL) { pushX = -dxL; pushZ = 0; }
          else if (m === dxR) { pushX = dxR; pushZ = 0; }
          else if (m === dzT) { pushX = 0; pushZ = -dzT; }
          else { pushX = 0; pushZ = dzB; }
        }
      }
    }
    return minD < Infinity ? { hit: true, pushX, pushZ } : { hit: false, pushX: 0, pushZ: 0 };
  }

  buscarPuntoMasCercano(pos) {
    let best = null;
    let bestDist = Infinity;
    for (const c of this.chunks) {
      if (c.state !== 'intact') continue;
      const d = c.center.distanceTo(pos);
      if (d < bestDist) {
        bestDist = d;
        best = c;
      }
    }
    return best ? { chunk: best, distancia: bestDist } : null;
  }

  obtenerPosicionEnRayo(raycaster) {
    const meshes = [];
    for (const c of this.chunks) {
      if (c.state === 'intact') meshes.push(c.mesh);
    }
    const hits = raycaster.intersectObjects(meshes, false);
    if (hits.length > 0) {
      return hits[0].point.clone();
    }
    return null;
  }

  update(dt, getAlturaSuelo = null) {
    const dtClamped = Math.min(dt, 0.05);

    // Caídas en cascada retardadas
    for (let i = this.delayedFalls.length - 1; i >= 0; i--) {
      const c = this.delayedFalls[i];
      c.collapseDelay -= dtClamped;
      if (c.collapseDelay <= 0) {
        this._activarCaida(c, c.collapseTriggerVel || new THREE.Vector3(0, -2, 0));
        this.delayedFalls.splice(i, 1);
      }
    }

    // Física de fragmentos cayendo y asentamiento en escombro
    for (const c of this.chunks) {
      if (c.state === 'falling') {
        c.vel.y -= 26.0 * dtClamped;
        c.center.addScaledVector(c.vel, dtClamped);
        c.mesh.position.copy(c.center);
        c.mesh.rotation.x += c.angVel.x * dtClamped;
        c.mesh.rotation.y += c.angVel.y * dtClamped;
        c.mesh.rotation.z += c.angVel.z * dtClamped;

        const groundY = getAlturaSuelo ? getAlturaSuelo(c.center.x, c.center.z) : 0;
        const floorY = groundY + Math.max(0.45, Math.abs(c.localMinY) * 0.42);
        if (c.center.y <= floorY) {
          c.center.y = floorY;
          c.mesh.position.y = floorY;
          if (Math.abs(c.vel.y) > 4.2) {
            c.vel.y *= -0.26;
            c.vel.x *= 0.58;
            c.vel.z *= 0.58;
            c.angVel.multiplyScalar(0.5);
          } else {
            c.state = 'settled';
            c.vel.set(0, 0, 0);
            c.angVel.set(0, 0, 0);
          }
        }
      } else if (c.state === 'settled') {
        if (c.settleTimer < 1.2) {
          c.settleTimer += dtClamped;
          const groundY = getAlturaSuelo ? getAlturaSuelo(c.center.x, c.center.z) : 0;
          c.mesh.scale.lerp(new THREE.Vector3(0.38, 0.2, 0.38), dtClamped * 3.0);
          c.mesh.position.y = THREE.MathUtils.lerp(c.mesh.position.y, groundY + 0.22, dtClamped * 3.0);
        }
      }
    }
  }

  getProgreso() {
    const intactos = Math.max(0, this.totalChunks - this.destroyedChunks);
    const pct = this.totalChunks > 0 ? Math.min(100, Math.round((this.destroyedChunks / this.totalChunks) * 100)) : 0;
    return {
      total: this.totalChunks,
      destruidos: this.destroyedChunks,
      intactos,
      porcentaje: pct,
      colapsos: this.structuralCollapseCount,
    };
  }

  dispose() {
    for (const c of this.chunks) {
      if (c.mesh.geometry) c.mesh.geometry.dispose();
    }
    for (const m of this.baseMaterials) m.dispose();
    for (const m of this.crackedMaterials) m.dispose();
    this.scene.remove(this.group);
    this.chunks = [];
  }
}
