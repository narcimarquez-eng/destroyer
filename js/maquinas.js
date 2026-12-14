import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

const loaderMaquinas = (() => {
  const gltf = new GLTFLoader();
  const draco = new DRACOLoader();
  draco.setDecoderPath('./vendor/three/libs/draco/');
  gltf.setDRACOLoader(draco);
  return gltf;
})();

function clonarMatMaquina(mat) {
  if (!mat) {
    return new THREE.MeshStandardMaterial({ color: 0xd89e1b, roughness: 0.45, metalness: 0.45 });
  }
  const c = mat.clone();
  c.side = THREE.DoubleSide;
  return c;
}

function construirMallaDeBuckets(buckets, materiales) {
  const geom = new THREE.BufferGeometry();
  let totalVerts = 0;
  for (const b of buckets.values()) totalVerts += b.pos.length / 3;
  if (totalVerts === 0) return null;

  const posOut = new Float32Array(totalVerts * 3);
  const normOut = new Float32Array(totalVerts * 3);
  const uvOut = new Float32Array(totalVerts * 2);
  const meshMats = [];
  let vCursor = 0;

  for (const [matIdx, b] of buckets.entries()) {
    const vCount = b.pos.length / 3;
    const matLocal = meshMats.length;
    meshMats.push(materiales[matIdx]);
    posOut.set(b.pos, vCursor * 3);
    normOut.set(b.norm, vCursor * 3);
    uvOut.set(b.uv, vCursor * 2);
    geom.addGroup(vCursor, vCount, matLocal);
    vCursor += vCount;
  }

  geom.setAttribute('position', new THREE.BufferAttribute(posOut, 3));
  geom.setAttribute('normal', new THREE.BufferAttribute(normOut, 3));
  geom.setAttribute('uv', new THREE.BufferAttribute(uvOut, 2));
  geom.computeBoundingSphere();

  const mesh = new THREE.Mesh(geom, meshMats.length === 1 ? meshMats[0] : meshMats);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export class DemolitionMachine {
  constructor(scene, config, efectos, sonido) {
    this.scene = scene;
    this.config = config;
    this.efectos = efectos;
    this.sonido = sonido;
    this.tipo = config.tipo || 'bola';

    this.root = new THREE.Group();
    this.root.name = `Maquina_${config.id}`;
    scene.add(this.root);

    this.chassisGroup = new THREE.Group();
    this.turretGroup = new THREE.Group();
    this.root.add(this.chassisGroup);
    this.turretGroup.position.set(0, 0, 0);
    this.chassisGroup.add(this.turretGroup);

    // Sub-ensamblajes específicos según máquina
    this.boomGroup = new THREE.Group(); // R 980 brazo articulado
    this.boomPivot = new THREE.Vector3(0, 2.35, 1.45);
    this.boomPitch = 0.0; // radianes (positivo baja, negativo sube)
    this.shearGlow = null;
    this.shearPhase = 0;

    // HS 8100.2 péndulo de bola 3D y cables
    this.ballMesh = null;
    this.ballRadius = 1.25;
    this.ballPos = new THREE.Vector3(0, 7.0, 10.55);
    this.ballPrevPos = new THREE.Vector3(0, 7.0, 10.55);
    this.ballVel = new THREE.Vector3();
    this.cableLength = 17.5;
    this.cableTipLocal = new THREE.Vector3(0, 24.45, 10.55);
    this.fairleadLocal = new THREE.Vector3(0, 2.55, 2.35);
    this.hoistCable = null;
    this.dragCable = null;

    // Estado cinemático y de ataque
    this.yaw = 0;
    this.turretYaw = 0;
    this.turretAngVel = 0;
    this.moveSpeed = 0;
    this.chargePower = 0;
    this.whipTimer = 0;
    this.whipDir = 1;
    this.attackCooldown = 0;
    this.impactCooldown = 0;
    this.shearTimer = 0;
    this.escalaUsuario = 1.0;
    this.disposed = false;
    this.createdMaterials = [];
    this.createdGeometries = [];
  }

  async cargar() {
    const gltf = await loaderMaquinas.loadAsync(this.config.archivo);
    const srcScene = gltf.scene || gltf.scenes[0];
    srcScene.updateMatrixWorld(true);

    const scale = Number(this.config.escala) || 1.0;
    const matEscala = new THREE.Matrix4().makeScale(scale, scale, scale);
    const normalMat = new THREE.Matrix3();
    const vA = new THREE.Vector3();
    const vB = new THREE.Vector3();
    const vC = new THREE.Vector3();
    const nA = new THREE.Vector3();
    const nB = new THREE.Vector3();
    const nC = new THREE.Vector3();

    const materiales = [];
    const matMap = new Map();
    const getMatIdx = (mOrig) => {
      if (matMap.has(mOrig)) return matMap.get(mOrig);
      const idx = materiales.length;
      const cm = clonarMatMaquina(mOrig);
      materiales.push(cm);
      this.createdMaterials.push(cm);
      matMap.set(mOrig, idx);
      return idx;
    };

    const splitY = this.tipo === 'bola' ? 1.38 : 1.62;
    const bucketsChassis = new Map();
    const bucketsTurret = new Map();
    const bucketsBoom = new Map();
    const bucketsBall = new Map();

    const appendTri = (map, mIdx, a, b, c, na, nb, nc, ua, ub, uc) => {
      if (!map.has(mIdx)) {
        map.set(mIdx, { pos: [], norm: [], uv: [] });
      }
      const d = map.get(mIdx);
      d.pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
      d.norm.push(na.x, na.y, na.z, nb.x, nb.y, nb.z, nc.x, nc.y, nc.z);
      d.uv.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1]);
    };

    let ballCenterSum = new THREE.Vector3();
    let ballVertCount = 0;

    srcScene.traverse((obj) => {
      if (!obj.isMesh || !obj.geometry?.attributes?.position) return;
      const geom = obj.geometry;
      if (!geom.attributes.normal) geom.computeVertexNormals();
      const posAttr = geom.attributes.position;
      const normAttr = geom.attributes.normal;
      const uvAttr = geom.attributes.uv || null;
      const idxAttr = geom.index;

      const worldMat = new THREE.Matrix4().multiplyMatrices(matEscala, obj.matrixWorld);
      normalMat.getNormalMatrix(worldMat);

      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      const groups = (Array.isArray(obj.material) && geom.groups && geom.groups.length > 0)
        ? geom.groups
        : [{ start: 0, count: idxAttr ? idxAttr.count : posAttr.count, materialIndex: 0 }];

      const objName = (obj.name || '').toLowerCase();

      for (const grp of groups) {
        const mIdx = getMatIdx(mats[grp.materialIndex || 0] || mats[0]);
        const start = grp.start || 0;
        const end = Math.min(idxAttr ? idxAttr.count : posAttr.count, start + (grp.count || 0));

        for (let i = start; i + 2 < end; i += 3) {
          const i0 = idxAttr ? idxAttr.getX(i) : i;
          const i1 = idxAttr ? idxAttr.getX(i + 1) : i + 1;
          const i2 = idxAttr ? idxAttr.getX(i + 2) : i + 2;

          vA.fromBufferAttribute(posAttr, i0).applyMatrix4(worldMat);
          vB.fromBufferAttribute(posAttr, i1).applyMatrix4(worldMat);
          vC.fromBufferAttribute(posAttr, i2).applyMatrix4(worldMat);

          nA.fromBufferAttribute(normAttr, i0).applyMatrix3(normalMat).normalize();
          nB.fromBufferAttribute(normAttr, i1).applyMatrix3(normalMat).normalize();
          nC.fromBufferAttribute(normAttr, i2).applyMatrix3(normalMat).normalize();

          const ua = uvAttr ? [uvAttr.getX(i0), uvAttr.getY(i0)] : [0, 0];
          const ub = uvAttr ? [uvAttr.getX(i1), uvAttr.getY(i1)] : [0, 0];
          const uc = uvAttr ? [uvAttr.getX(i2), uvAttr.getY(i2)] : [0, 0];

          const cx = (vA.x + vB.x + vC.x) / 3;
          const cy = (vA.y + vB.y + vC.y) / 3;
          const cz = (vA.z + vB.z + vC.z) / 3;

          if (this.tipo === 'bola') {
            const esBola =
              objName.includes('bola') ||
              (Math.abs(cx) < 1.35 && cy > 4.8 && cy < 7.8 && cz > 9.1 && cz < 12.0 && Math.hypot(cx, cy - 6.3, cz - 10.55) < 1.45);
            if (esBola) {
              appendTri(bucketsBall, mIdx, vA, vB, vC, nA, nB, nC, ua, ub, uc);
              ballCenterSum.add(vA).add(vB).add(vC);
              ballVertCount += 3;
              continue;
            }
            // Excluir cable vertical estático original (se reemplaza con cable físico dinámico)
            const esCableEstatico = Math.hypot(cx, cz - 10.55) < 0.32 && cy > 7.4 && cy < 23.85;
            if (esCableEstatico) continue;

            if (cy < splitY) {
              appendTri(bucketsChassis, mIdx, vA, vB, vC, nA, nB, nC, ua, ub, uc);
            } else {
              appendTri(bucketsTurret, mIdx, vA, vB, vC, nA, nB, nC, ua, ub, uc);
            }
          } else {
            // Liebherr R 980 Demolition
            if (cy < splitY) {
              appendTri(bucketsChassis, mIdx, vA, vB, vC, nA, nB, nC, ua, ub, uc);
            } else if (cz > 2.28 || cy > 4.72) {
              // Brazo articulado y cizalla centrados alrededor del bulón de pivote
              const pA = vA.clone().sub(this.boomPivot);
              const pB = vB.clone().sub(this.boomPivot);
              const pC = vC.clone().sub(this.boomPivot);
              appendTri(bucketsBoom, mIdx, pA, pB, pC, nA, nB, nC, ua, ub, uc);
            } else {
              appendTri(bucketsTurret, mIdx, vA, vB, vC, nA, nB, nC, ua, ub, uc);
            }
          }
        }
      }
    });

    const chassisMesh = construirMallaDeBuckets(bucketsChassis, materiales);
    if (chassisMesh) {
      this.chassisGroup.add(chassisMesh);
      this.createdGeometries.push(chassisMesh.geometry);
    }

    const turretMesh = construirMallaDeBuckets(bucketsTurret, materiales);
    if (turretMesh) {
      this.turretGroup.add(turretMesh);
      this.createdGeometries.push(turretMesh.geometry);
    }

    if (this.tipo === 'bola') {
      // Construir bola maciza centrada en su origen para péndulo 3D
      let ballCenter = new THREE.Vector3(0, 6.3, 10.55);
      if (ballVertCount > 0) {
        ballCenter.copy(ballCenterSum).divideScalar(ballVertCount);
      }
      if (bucketsBall.size > 0) {
        for (const b of bucketsBall.values()) {
          for (let i = 0; i < b.pos.length; i += 3) {
            b.pos[i] -= ballCenter.x;
            b.pos[i + 1] -= ballCenter.y;
            b.pos[i + 2] -= ballCenter.z;
          }
        }
        this.ballMesh = construirMallaDeBuckets(bucketsBall, materiales);
      }
      if (!this.ballMesh) {
        const sg = new THREE.SphereGeometry(1.25, 24, 18);
        const sm = new THREE.MeshStandardMaterial({ color: 0x2b3038, metalness: 0.78, roughness: 0.35 });
        this.ballMesh = new THREE.Mesh(sg, sm);
        this.createdGeometries.push(sg);
        this.createdMaterials.push(sm);
      } else {
        this.createdGeometries.push(this.ballMesh.geometry);
      }
      this.ballMesh.castShadow = true;
      this.scene.add(this.ballMesh);

      // Cables dinámicos de acero (cable principal de tiro + cable de retención al cabrestante)
      const cableMat = new THREE.MeshStandardMaterial({ color: 0x1c2026, metalness: 0.85, roughness: 0.35 });
      const hoistGeom = new THREE.CylinderGeometry(0.055, 0.055, 1, 8);
      const dragGeom = new THREE.CylinderGeometry(0.04, 0.04, 1, 8);
      this.hoistCable = new THREE.Mesh(hoistGeom, cableMat);
      this.dragCable = new THREE.Mesh(dragGeom, cableMat);
      this.scene.add(this.hoistCable);
      this.scene.add(this.dragCable);
      this.createdMaterials.push(cableMat);
      this.createdGeometries.push(hoistGeom, dragGeom);

      this.sincronizarPendulo();
    } else {
      // R 980: añadir brazo articulado en el pivote y baliza luminosa de corte en la punta
      this.boomGroup.position.copy(this.boomPivot);
      this.turretGroup.add(this.boomGroup);
      const boomMesh = construirMallaDeBuckets(bucketsBoom, materiales);
      if (boomMesh) {
        this.boomGroup.add(boomMesh);
        this.createdGeometries.push(boomMesh.geometry);
      }

      const tipGlowGeom = new THREE.SphereGeometry(0.85, 12, 10);
      const tipGlowMat = new THREE.MeshBasicMaterial({
        color: 0xffa030,
        transparent: true,
        opacity: 0.0,
      });
      this.shearGlow = new THREE.Mesh(tipGlowGeom, tipGlowMat);
      this.shearGlow.position.set(0, 24.4 - this.boomPivot.y, 25.4 - this.boomPivot.z);
      this.boomGroup.add(this.shearGlow);
      this.createdGeometries.push(tipGlowGeom);
      this.createdMaterials.push(tipGlowMat);
    }

    if (this.escalaUsuario !== 1) {
      this.root.scale.setScalar(this.escalaUsuario);
      if (this.ballMesh) this.ballMesh.scale.setScalar(this.escalaUsuario);
      if (this.tipo === 'bola') this.sincronizarPendulo();
    }
  }

  setEscala(factor, edificio = null, getAlturaSuelo = null) {
    const anterior = this.escalaUsuario || 1.0;
    const nuevo = Math.max(1.0, Math.min(2.5, Number(factor) || 1.0));
    this.escalaUsuario = nuevo;
    this.root.scale.setScalar(nuevo);

    let px = this.root.position.x;
    let pz = this.root.position.z;
    if (edificio && nuevo > anterior) {
      for (let i = 0; i < 4; i++) {
        const col = edificio.colisionarCirculo(px, pz, 4.0 * nuevo);
        if (!col.hit) break;
        px = THREE.MathUtils.clamp(px + col.pushX, -600, 600);
        pz = THREE.MathUtils.clamp(pz + col.pushZ, -600, 600);
      }
    }
    const groundY = getAlturaSuelo ? getAlturaSuelo(px, pz) : this.root.position.y;
    this.root.position.set(px, groundY, pz);

    if (this.tipo === 'bola') {
      if (this.ballMesh) {
        this.ballMesh.scale.setScalar(nuevo);
      }
      const ratio = nuevo / anterior;
      this.cableLength = THREE.MathUtils.clamp(this.cableLength * ratio, 6.0 * nuevo, 21.8 * nuevo);
      this.sincronizarPendulo(getAlturaSuelo);
    }
  }

  colocarEn(x, z, rotY = Math.PI, getAlturaSuelo = null) {
    const groundY = getAlturaSuelo ? getAlturaSuelo(x, z) : 0;
    this.root.position.set(x, groundY, z);
    this.yaw = rotY;
    this.chassisGroup.rotation.y = this.yaw;
    this.turretYaw = 0;
    this.turretGroup.rotation.y = 0;
    this.turretAngVel = 0;
    this.moveSpeed = 0;
    if (this.tipo === 'bola') {
      this.sincronizarPendulo(getAlturaSuelo);
    }
  }

  sincronizarPendulo(getAlturaSuelo = null) {
    this.root.updateMatrixWorld(true);
    const s = this.escalaUsuario;
    const effBallR = this.ballRadius * s;
    const tipWorld = this.cableTipLocal.clone().applyMatrix4(this.turretGroup.matrixWorld);
    const groundY = getAlturaSuelo ? getAlturaSuelo(tipWorld.x, tipWorld.z) : 0;
    this.ballPos.set(tipWorld.x, Math.max(groundY + effBallR + 0.25, tipWorld.y - this.cableLength), tipWorld.z);
    this.ballPrevPos.copy(this.ballPos);
    this.ballVel.set(0, 0, 0);
    if (this.ballMesh) this.ballMesh.position.copy(this.ballPos);
    this._actualizarCables(tipWorld);
  }

  _actualizarCables(tipWorld) {
    if (!this.hoistCable || !this.dragCable) return;
    const s = this.escalaUsuario;
    const effBallR = this.ballRadius * s;
    const up = new THREE.Vector3(0, 1, 0);

    // Cable de izado: punta de pluma -> anilla superior de la bola
    const ballTop = this.ballPos.clone().add(new THREE.Vector3(0, effBallR * 0.9, 0));
    const vHoist = new THREE.Vector3().subVectors(ballTop, tipWorld);
    const lenHoist = Math.max(0.2, vHoist.length());
    this.hoistCable.position.copy(tipWorld).addScaledVector(vHoist, 0.5);
    this.hoistCable.scale.set(s, lenHoist, s);
    this.hoistCable.quaternion.setFromUnitVectors(up, vHoist.normalize());

    // Cable de tiro (dragline): guía frontal -> bola
    const fairWorld = this.fairleadLocal.clone().applyMatrix4(this.turretGroup.matrixWorld);
    const vDrag = new THREE.Vector3().subVectors(this.ballPos, fairWorld);
    const lenDrag = Math.max(0.2, vDrag.length());
    this.dragCable.position.copy(fairWorld).addScaledVector(vDrag, 0.5);
    this.dragCable.scale.set(s, lenDrag, s);
    this.dragCable.quaternion.setFromUnitVectors(up, vDrag.normalize());
  }

  obtenerPosicionHerramienta() {
    this.root.updateMatrixWorld(true);
    if (this.tipo === 'bola') {
      return this.ballPos.clone();
    }
    return new THREE.Vector3(0, 24.4 - this.boomPivot.y, 25.4 - this.boomPivot.z).applyMatrix4(this.boomGroup.matrixWorld);
  }

  dispararGolpe(puntoObjetivo = null) {
    if (this.tipo !== 'bola') return;
    if (this.attackCooldown > 0) return;

    const s = this.escalaUsuario;
    this.attackCooldown = 0.68;
    this.whipTimer = 0.42;

    this.root.updateMatrixWorld(true);
    let dir;
    if (puntoObjetivo) {
      dir = new THREE.Vector3().subVectors(puntoObjetivo, this.ballPos);
      // Ajustar suavemente orientación de torreta hacia el impacto
      const rel = puntoObjetivo.clone().sub(this.root.position);
      const desiredTotalYaw = Math.atan2(rel.x, rel.z);
      let diff = desiredTotalYaw - (this.yaw + this.turretYaw);
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.whipDir = diff >= 0 ? 1 : -1;
      this.turretYaw += THREE.MathUtils.clamp(diff, -0.35, 0.35);
    } else {
      const fwd = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw + this.turretYaw);
      dir = fwd;
    }

    dir.y = Math.max(-0.25, Math.min(0.42, dir.y));
    if (dir.lengthSq() < 0.001) dir.set(0, 0, -1);
    dir.normalize();

    const impulso = (32 + this.chargePower * 22) * (1 + (s - 1) * 0.45);
    this.ballVel.addScaledVector(dir, impulso);
    this.chargePower = 0;
  }

  update(dt, controles, edificio, entorno = null, getAlturaSuelo = null) {
    const dtClamped = Math.min(dt, 0.05);
    const s = this.escalaUsuario;
    this.attackCooldown = Math.max(0, this.attackCooldown - dtClamped);
    this.impactCooldown = Math.max(0, this.impactCooldown - dtClamped);

    // 1. Locomoción sobre orugas (W/S avance, A/D giro)
    const turbo = controles.turbo ? 1.55 : 1.0;
    const vMax = (Number(this.config.velocidadAvance) || 7.2) * turbo * (1 + (s - 1) * 0.45);
    const targetSpeed = controles.avance * vMax;
    this.moveSpeed = THREE.MathUtils.lerp(this.moveSpeed, targetSpeed, dtClamped * 6.0);

    const gMax = (Number(this.config.velocidadGiro) || 1.1) * (controles.turbo ? 1.2 : 1.0);
    this.yaw += controles.giroChasis * gMax * dtClamped;
    this.chassisGroup.rotation.y = this.yaw;

    const fwdX = Math.sin(this.yaw);
    const fwdZ = Math.cos(this.yaw);
    let px = this.root.position.x;
    let pz = this.root.position.z;
    if (Math.abs(this.moveSpeed) > 0.03) {
      const nextX = px + fwdX * this.moveSpeed * dtClamped;
      const nextZ = pz + fwdZ * this.moveSpeed * dtClamped;

      // Límites amplios de ciudad (600 m para recorrer Moguer) y colisión con estructura
      px = THREE.MathUtils.clamp(nextX, -600, 600);
      pz = THREE.MathUtils.clamp(nextZ, -600, 600);

      if (edificio) {
        const col = edificio.colisionarCirculo(px, pz, 3.6 * s);
        if (col.hit) {
          px += col.pushX;
          pz += col.pushZ;
          // El chasis al embestir un muro débil también transfiere vibración
          if (Math.abs(this.moveSpeed) > 5.0) {
            const gHit = getAlturaSuelo ? getAlturaSuelo(px, pz) : 0;
            edificio.aplicarImpacto(new THREE.Vector3(px + fwdX * 3.5 * s, gHit + 2.2 * s, pz + fwdZ * 3.5 * s), 6.2 * s, 22 * s, 'bola');
          }
        }
      }
      if (entorno?.aplicarEmbestidaChasis) {
        const colEnt = entorno.aplicarEmbestidaChasis(px, pz, 3.8 * s, Math.abs(this.moveSpeed), this.efectos, this.sonido);
        if (colEnt && colEnt.hit) {
          px += colEnt.pushX;
          pz += colEnt.pushZ;
        }
      }
    }
    const groundY = getAlturaSuelo ? getAlturaSuelo(px, pz) : 0;
    this.root.position.set(px, groundY, pz);

    // 2. Rotación 360° de la superestructura / torreta (Q/E)
    const vTorreta = Number(this.config.velocidadTorreta) || 1.15;
    let targetAngVel = controles.giroTorreta * vTorreta * turbo;
    if (this.whipTimer > 0) {
      this.whipTimer -= dtClamped;
      targetAngVel += this.whipDir * 1.45 * (this.whipTimer / 0.42);
    }
    this.turretAngVel = THREE.MathUtils.lerp(this.turretAngVel, targetAngVel, dtClamped * 8.0);
    this.turretYaw += this.turretAngVel * dtClamped;
    this.turretGroup.rotation.y = this.turretYaw;

    this.root.updateMatrixWorld(true);

    // 3. Control de altura (R/F) y herramienta
    if (this.tipo === 'bola') {
      if (controles.altura !== 0) {
        this.cableLength = THREE.MathUtils.clamp(
          this.cableLength - controles.altura * (8.5 * s) * dtClamped,
          6.0 * s,
          21.8 * s
        );
      }

      if (controles.atacar) {
        this.chargePower = Math.min(1.0, this.chargePower + dtClamped * 1.4);
      } else if (this.chargePower > 0.05) {
        this.dispararGolpe();
      }

      this._actualizarFisicaPendulo(dtClamped, edificio, entorno, getAlturaSuelo);
    } else {
      // R 980 Brazo articulado de 42 m + cizalla hidráulica
      if (controles.altura !== 0) {
        this.boomPitch = THREE.MathUtils.clamp(this.boomPitch - controles.altura * 0.42 * dtClamped, -0.32, 0.28);
      }
      this.boomGroup.rotation.x = this.boomPitch;
      this.root.updateMatrixWorld(true);

      const shearTip = this.obtenerPosicionHerramienta();
      if (controles.atacar) {
        this.shearPhase += dtClamped * 18.0;
        this.boomGroup.rotation.x = this.boomPitch + Math.sin(this.shearPhase) * 0.018;
        if (this.shearGlow) this.shearGlow.material.opacity = 0.35 + 0.25 * Math.sin(this.shearPhase);

        this.shearTimer -= dtClamped;
        if (this.shearTimer <= 0) {
          this.shearTimer = 0.14;
          let impactoAlgo = false;
          const radio = (Number(this.config.radioImpacto) || 10.5) * (1 + (s - 1) * 0.75);
          const fuerza = 62 * (Number(this.config.potencia) || 1.15) * (1 + (s - 1) * 0.8);

          if (edificio) {
            const res = edificio.aplicarImpacto(shearTip, radio, fuerza, 'cizalla');
            if (res.afectados > 0) impactoAlgo = true;
          }
          if (entorno?.aplicarImpactoEntorno) {
            const resEnt = entorno.aplicarImpactoEntorno(shearTip, radio, fuerza, 'cizalla', this.efectos, this.sonido);
            if (resEnt.afectados > 0) impactoAlgo = true;
          }
          if (impactoAlgo && this.sonido) {
            this.sonido.reproducirCizalla(1.0);
          } else if (this.sonido) {
            this.sonido.reproducirCizalla(0.45);
          }
        }
      } else if (this.shearGlow) {
        this.shearGlow.material.opacity = 0;
        this.shearTimer = 0;
      }
    }

    if (this.sonido) {
      const carga = Math.min(1, (Math.abs(this.moveSpeed) / (9 * s) + Math.abs(this.turretAngVel) / 1.4 + (controles.atacar ? 0.5 : 0)));
      this.sonido.actualizarMotor(carga);
    }
  }

  _actualizarFisicaPendulo(dt, edificio, entorno = null, getAlturaSuelo = null) {
    const s = this.escalaUsuario;
    const effBallR = this.ballRadius * s;
    const tipWorld = this.cableTipLocal.clone().applyMatrix4(this.turretGroup.matrixWorld);
    this.ballPrevPos.copy(this.ballPos);

    // Integración semi-implícita bajo gravedad + amortiguación de aire
    this.ballVel.y -= 26.5 * dt;
    this.ballVel.multiplyScalar(Math.max(0.92, 1 - 0.52 * dt));
    this.ballPos.addScaledVector(this.ballVel, dt);

    // Restricción de cuerda inextensible hacia la punta de la pluma
    const offset = new THREE.Vector3().subVectors(this.ballPos, tipWorld);
    const dist = Math.max(0.001, offset.length());
    if (dist > this.cableLength) {
      const n = offset.divideScalar(dist);
      this.ballPos.copy(tipWorld).addScaledVector(n, this.cableLength);
      const radialVel = this.ballVel.dot(n);
      if (radialVel > 0) {
        this.ballVel.addScaledVector(n, -radialVel * 1.02);
      }
    }

    // Suelo de seguridad para la bola sobre la cota local real
    const groundY = getAlturaSuelo ? getAlturaSuelo(this.ballPos.x, this.ballPos.z) : 0;
    const minY = groundY + effBallR + 0.25;
    if (this.ballPos.y < minY) {
      this.ballPos.y = minY;
      if (this.ballVel.y < -3.0) {
        this.ballVel.y *= -0.35;
        if (this.efectos) this.efectos.emitirImpacto(new THREE.Vector3(this.ballPos.x, groundY + 0.3, this.ballPos.z), 0.7 * s, 0x8e8679, 'bola');
      } else {
        this.ballVel.y = 0;
      }
      this.ballVel.x *= 0.85;
      this.ballVel.z *= 0.85;
    }

    if (this.ballMesh) {
      this.ballMesh.position.copy(this.ballPos);
      // Leve giro visual de la bola acorde a la velocidad lineal
      this.ballMesh.rotation.z -= this.ballVel.x * dt * (0.25 / s);
      this.ballMesh.rotation.x += this.ballVel.z * dt * (0.25 / s);
    }
    this._actualizarCables(tipWorld);

    // Impacto cinético contra el monumento / edificio y casas destruibles del entorno
    const speed = this.ballVel.length();
    if (speed > 4.2 && this.impactCooldown <= 0) {
      const radio = (Number(this.config.radioImpacto) || 14.0) * (1 + (s - 1) * 0.75);
      const radioGolpe = Math.min(radio, (6.8 + speed * 0.28) * (1 + (s - 1) * 0.65));
      const fuerza = Math.min(440, (speed * 6.8 + 42) * (Number(this.config.potencia) || 1.35) * (1 + (s - 1) * 0.85));
      let golpeado = false;

      if (edificio) {
        const res = edificio.aplicarImpacto(this.ballPos, radioGolpe, fuerza, 'bola');
        if (res.afectados > 0) {
          golpeado = true;
        }
      }

      if (entorno?.aplicarImpactoEntorno) {
        const resEnt = entorno.aplicarImpactoEntorno(this.ballPos, radioGolpe, fuerza, 'bola', this.efectos, this.sonido);
        if (resEnt.afectados > 0) {
          golpeado = true;
        }
      }

      if (golpeado) {
        this.impactCooldown = 0.24;
        if (this.sonido) this.sonido.reproducirGolpeBola(Math.min(1.8, (speed / 22) * (1 + (s - 1) * 0.35)));
        // Rebote realista de la bola contra la masa del edificio
        this.ballVel.multiplyScalar(-0.34);
        this.ballVel.y += 2.8;
      }
    }
  }

  getEstadoHud() {
    if (this.tipo === 'bola') {
      const velBola = Math.round(this.ballVel.length() * 3.6);
      const altura = Math.max(0, Math.round(this.ballPos.y * 10) / 10);
      return {
        indicadorEtiqueta: 'Bola / Cable',
        indicadorValor: `${altura.toFixed(1)} m · ${velBola} km/h`,
        carga: this.chargePower,
      };
    }
    const alturaReal = Math.max(0, this.obtenerPosicionHerramienta().y);
    const alcance = Math.round(alturaReal * 10) / 10;
    return {
      indicadorEtiqueta: 'Altura de cizalla',
      indicadorValor: `${alcance.toFixed(1)} m`,
      carga: 0,
    };
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    if (this.ballMesh) this.scene.remove(this.ballMesh);
    if (this.hoistCable) this.scene.remove(this.hoistCable);
    if (this.dragCable) this.scene.remove(this.dragCable);
    this.scene.remove(this.root);
    for (const g of this.createdGeometries) g.dispose();
    for (const m of this.createdMaterials) m.dispose();
  }
}
