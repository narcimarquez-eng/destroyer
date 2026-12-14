import * as THREE from 'three';

const MAX_ESCOMBROS = 260;
const MAX_POLVO = 110;
const MAX_CHISPAS = 120;
const MAX_ONDAS = 16;
const MAX_BLOQUES_CAIDA = 220;
const MAX_TUMBADOS = 36;

export class EffectsSystem {
  constructor(scene) {
    this.scene = scene;
    this.shakeIntensity = 0;

    // 1. Escombros sólidos con InstancedMesh
    const geomEscombro = new THREE.DodecahedronGeometry(0.65, 0);
    const matEscombro = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.88,
      metalness: 0.12,
    });
    this.debrisMesh = new THREE.InstancedMesh(geomEscombro, matEscombro, MAX_ESCOMBROS);
    this.debrisMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.debrisMesh.castShadow = true;
    this.debrisMesh.receiveShadow = true;
    this.debrisMesh.frustumCulled = false;
    scene.add(this.debrisMesh);

    this.debris = Array.from({ length: MAX_ESCOMBROS }, () => ({
      active: false,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      rot: new THREE.Euler(),
      ang: new THREE.Vector3(),
      scale: new THREE.Vector3(1, 1, 1),
      life: 0,
      maxLife: 1,
    }));
    this.debrisHead = 0;

    // 1b. Bloques de fachada / tejado al derrumbar casas y torres del entorno
    const geomBloque = new THREE.BoxGeometry(1, 1, 1);
    const matBloque = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.86,
      metalness: 0.08,
    });
    this.slabMesh = new THREE.InstancedMesh(geomBloque, matBloque, MAX_BLOQUES_CAIDA);
    this.slabMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.slabMesh.castShadow = true;
    this.slabMesh.receiveShadow = true;
    this.slabMesh.frustumCulled = false;
    scene.add(this.slabMesh);

    this.slabs = Array.from({ length: MAX_BLOQUES_CAIDA }, () => ({
      active: false,
      settled: false,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      rot: new THREE.Euler(),
      ang: new THREE.Vector3(),
      scale: new THREE.Vector3(1, 1, 1),
      life: 0,
      maxLife: 12,
    }));
    this.slabHead = 0;

    // 1c. Pool de árboles, palmeras, farolas y barreras cayendo de costado
    const gTumbTronco = new THREE.CylinderGeometry(0.32, 0.44, 1, 6);
    gTumbTronco.translate(0, 0.5, 0);
    const gTumbCopaEsf = new THREE.DodecahedronGeometry(1, 1);
    const gTumbCopaCono = new THREE.ConeGeometry(1, 1, 7);
    const gTumbCaja = new THREE.BoxGeometry(1, 1, 1);
    gTumbCaja.translate(0, 0.5, 0);

    this.topplePool = Array.from({ length: MAX_TUMBADOS }, () => {
      const pivot = new THREE.Group();
      pivot.rotation.order = 'YXZ';
      pivot.visible = false;
      const matBase = new THREE.MeshStandardMaterial({ color: 0x7a624b, roughness: 0.9 });
      const matCopa = new THREE.MeshStandardMaterial({ color: 0x4e8436, roughness: 0.82 });
      const trunk = new THREE.Mesh(gTumbTronco, matBase);
      const crownEsf = new THREE.Mesh(gTumbCopaEsf, matCopa);
      const crownCono = new THREE.Mesh(gTumbCopaCono, matCopa);
      const box = new THREE.Mesh(gTumbCaja, matBase);
      trunk.castShadow = trunk.receiveShadow = true;
      crownEsf.castShadow = crownEsf.receiveShadow = true;
      crownCono.castShadow = crownCono.receiveShadow = true;
      box.castShadow = box.receiveShadow = true;
      pivot.add(trunk, crownEsf, crownCono, box);
      scene.add(pivot);
      return {
        active: false,
        bounced: false,
        pivot,
        trunk,
        crownEsf,
        crownCono,
        box,
        matBase,
        matCopa,
        tilt: 0,
        angVel: 0,
        targetTilt: Math.PI * 0.49,
        basePos: new THREE.Vector3(),
        altura: 4,
        tipPoint: new THREE.Vector3(),
        life: 0,
        maxLife: 11.5,
      };
    });
    this.toppleHead = 0;

    // 2. Nubes de polvo de hormigón (translúcidas y finas)
    const geomPolvo = new THREE.IcosahedronGeometry(0.65, 1);
    const matPolvo = new THREE.MeshStandardMaterial({
      color: 0xd9d2c5,
      roughness: 1.0,
      metalness: 0.0,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    });
    this.dustMesh = new THREE.InstancedMesh(geomPolvo, matPolvo, MAX_POLVO);
    this.dustMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.dustMesh.frustumCulled = false;
    scene.add(this.dustMesh);

    this.dust = Array.from({ length: MAX_POLVO }, () => ({
      active: false,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      size: 1,
      grow: 1.6,
      life: 0,
      maxLife: 0.9,
    }));
    this.dustHead = 0;

    // 3. Chispas metálicas / cizalla
    const geomChispa = new THREE.BoxGeometry(0.18, 0.18, 0.9);
    const matChispa = new THREE.MeshBasicMaterial({
      color: 0xffb340,
      transparent: true,
      opacity: 0.95,
    });
    this.sparkMesh = new THREE.InstancedMesh(geomChispa, matChispa, MAX_CHISPAS);
    this.sparkMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.sparkMesh.frustumCulled = false;
    scene.add(this.sparkMesh);

    this.sparks = Array.from({ length: MAX_CHISPAS }, () => ({
      active: false,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      life: 0,
      maxLife: 0.45,
    }));
    this.sparkHead = 0;

    // 4. Ondas expansivas en el punto de impacto
    this.waves = [];
    const geomOnda = new THREE.RingGeometry(0.7, 1.0, 28);
    geomOnda.rotateX(-Math.PI / 2);
    for (let i = 0; i < MAX_ONDAS; i++) {
      const matOnda = new THREE.MeshBasicMaterial({
        color: 0xf5c26b,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(geomOnda, matOnda);
      mesh.visible = false;
      scene.add(mesh);
      this.waves.push({ mesh, active: false, life: 0, maxLife: 0.55, maxScale: 10 });
    }
    this.waveHead = 0;

    this._dummy = new THREE.Object3D();
    this._color = new THREE.Color();
    this._zeroAll();
  }

  _zeroAll() {
    this._dummy.scale.set(0, 0, 0);
    this._dummy.position.set(0, -500, 0);
    this._dummy.updateMatrix();
    for (let i = 0; i < MAX_ESCOMBROS; i++) {
      this.debrisMesh.setMatrixAt(i, this._dummy.matrix);
      this.debrisMesh.setColorAt(i, new THREE.Color(0x9a9389));
    }
    for (let i = 0; i < MAX_BLOQUES_CAIDA; i++) {
      this.slabMesh.setMatrixAt(i, this._dummy.matrix);
      this.slabMesh.setColorAt(i, new THREE.Color(0xf0ebe1));
    }
    for (let i = 0; i < MAX_POLVO; i++) {
      this.dustMesh.setMatrixAt(i, this._dummy.matrix);
    }
    for (let i = 0; i < MAX_CHISPAS; i++) {
      this.sparkMesh.setMatrixAt(i, this._dummy.matrix);
    }
    for (const tp of this.topplePool) {
      tp.active = false;
      tp.pivot.visible = false;
    }
    this.debrisMesh.instanceMatrix.needsUpdate = true;
    if (this.debrisMesh.instanceColor) this.debrisMesh.instanceColor.needsUpdate = true;
    this.slabMesh.instanceMatrix.needsUpdate = true;
    if (this.slabMesh.instanceColor) this.slabMesh.instanceColor.needsUpdate = true;
    this.dustMesh.instanceMatrix.needsUpdate = true;
    this.sparkMesh.instanceMatrix.needsUpdate = true;
  }

  agregarSacudida(cantidad) {
    this.shakeIntensity = Math.min(2.6, Math.max(this.shakeIntensity, cantidad));
  }

  emitirImpacto(pos, intensidad = 1.0, colorHex = 0xa99f91, tipo = 'bola') {
    const cantidadEscombros = Math.min(34, Math.round(14 * intensidad));
    const cantidadPolvo = Math.min(10, Math.round(4 * intensidad));
    const cantidadChispas = tipo === 'cizalla' ? Math.round(18 * intensidad) : Math.round(8 * intensidad);

    for (let i = 0; i < cantidadEscombros; i++) {
      const slot = this.debris[this.debrisHead];
      this.debrisHead = (this.debrisHead + 1) % MAX_ESCOMBROS;
      slot.active = true;
      slot.pos.copy(pos).add(
        new THREE.Vector3(
          (Math.random() - 0.5) * 2.6,
          (Math.random() - 0.3) * 2.0,
          (Math.random() - 0.5) * 2.6
        )
      );
      const speed = (6 + Math.random() * 14) * Math.min(1.6, 0.7 + intensidad * 0.4);
      const az = Math.random() * Math.PI * 2;
      slot.vel.set(
        Math.cos(az) * speed,
        4 + Math.random() * (9 * Math.min(1.5, intensidad)),
        Math.sin(az) * speed
      );
      slot.rot.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      slot.ang.set((Math.random() - 0.5) * 7, (Math.random() - 0.5) * 7, (Math.random() - 0.5) * 7);
      const s = 0.55 + Math.random() * 1.15 * Math.min(1.5, 0.7 + intensidad * 0.35);
      slot.scale.set(s * (0.7 + Math.random() * 0.6), s * (0.6 + Math.random() * 0.5), s);
      slot.life = 0;
      slot.maxLife = 2.6 + Math.random() * 1.8;

      this._color.setHex(colorHex).offsetHSL(0, 0, (Math.random() - 0.5) * 0.14);
      this.debrisMesh.setColorAt(
        (this.debrisHead - 1 + MAX_ESCOMBROS) % MAX_ESCOMBROS,
        this._color
      );
    }
    if (this.debrisMesh.instanceColor) this.debrisMesh.instanceColor.needsUpdate = true;

    for (let i = 0; i < cantidadPolvo; i++) {
      const slot = this.dust[this.dustHead];
      this.dustHead = (this.dustHead + 1) % MAX_POLVO;
      slot.active = true;
      slot.pos.copy(pos).add(
        new THREE.Vector3((Math.random() - 0.5) * 3.0, Math.random() * 1.6, (Math.random() - 0.5) * 3.0)
      );
      slot.vel.set((Math.random() - 0.5) * 4.5, 2.2 + Math.random() * 3.8, (Math.random() - 0.5) * 4.5);
      slot.size = (0.95 + Math.random() * 1.0) * Math.min(1.5, 0.65 + intensidad * 0.35);
      slot.grow = 2.0 + Math.random() * 1.4;
      slot.life = 0;
      slot.maxLife = 0.85 + Math.random() * 0.5;
    }

    for (let i = 0; i < cantidadChispas; i++) {
      const slot = this.sparks[this.sparkHead];
      this.sparkHead = (this.sparkHead + 1) % MAX_CHISPAS;
      slot.active = true;
      slot.pos.copy(pos);
      const speed = 10 + Math.random() * 16;
      const az = Math.random() * Math.PI * 2;
      slot.vel.set(Math.cos(az) * speed, 3 + Math.random() * 10, Math.sin(az) * speed);
      slot.life = 0;
      slot.maxLife = 0.25 + Math.random() * 0.28;
    }

    if (intensidad >= 0.75) {
      const w = this.waves[this.waveHead];
      this.waveHead = (this.waveHead + 1) % MAX_ONDAS;
      w.active = true;
      w.life = 0;
      w.maxLife = 0.45;
      w.maxScale = Math.min(18, 6 + intensidad * 6);
      w.mesh.position.set(pos.x, Math.max(0.18, pos.y * 0.12), pos.z);
      w.mesh.visible = true;
    }

    this.agregarSacudida(Math.min(1.8, intensidad * (tipo === 'bola' ? 0.95 : 0.42)));
  }

  emitirDerrumbe(pos, radio = 10, colorHex = 0xb5aba0) {
    this.emitirImpacto(pos, Math.min(2.2, 0.9 + radio * 0.09), colorHex, 'bola');
  }

  spawnEscombrosEdificio(
    centro,
    ancho = 10,
    alto = 7,
    prof = 10,
    colorMuro = 0xf0ebe1,
    colorTecho = 0xb65e3b,
    origenGolpe = null,
    getAlturaSuelo = null
  ) {
    const cx = centro?.x || 0;
    const cy = centro?.y || 0;
    const cz = centro?.z || 0;
    const span = Math.max(6, Math.max(ancho, prof));
    this.emitirDerrumbe(new THREE.Vector3(cx, cy + alto * 0.3, cz), Math.min(24, span * 0.52), colorMuro);

    const nMuro = Math.min(16, Math.max(8, Math.round((ancho + prof) * 0.34)));
    const nTecho = Math.min(6, Math.max(3, Math.round((ancho + prof) * 0.14)));
    const ox = origenGolpe ? origenGolpe.x : cx;
    const oz = origenGolpe ? origenGolpe.z : cz;
    const wClamp = Math.min(ancho, 36);
    const dClamp = Math.min(prof, 36);
    const hClamp = Math.min(alto, 28);

    for (let i = 0; i < nMuro + nTecho; i++) {
      const esTecho = i >= nMuro;
      const idx = this.slabHead;
      this.slabHead = (this.slabHead + 1) % MAX_BLOQUES_CAIDA;
      const sl = this.slabs[idx];
      sl.active = true;
      sl.settled = false;
      sl.life = 0;
      sl.maxLife = 12.0 + Math.random() * 2.5;

      const rx = cx + (Math.random() - 0.5) * wClamp * 0.72;
      const rz = cz + (Math.random() - 0.5) * dClamp * 0.72;
      const baseG = getAlturaSuelo ? getAlturaSuelo(rx, rz) : cy - hClamp * 0.5;
      const ry = esTecho
        ? baseG + Math.max(1.8, hClamp * (0.65 + Math.random() * 0.35))
        : baseG + Math.max(1.2, hClamp * (0.2 + Math.random() * 0.65));

      sl.pos.set(rx, ry, rz);
      let dx = rx - ox + (Math.random() - 0.5) * 4.0;
      let dz = rz - oz + (Math.random() - 0.5) * 4.0;
      const dl = Math.hypot(dx, dz) || 1;
      dx /= dl;
      dz /= dl;
      const hSpeed = 2.5 + Math.random() * 6.5;
      sl.vel.set(dx * hSpeed, 1.5 + Math.random() * 5.2, dz * hSpeed);
      sl.rot.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      sl.ang.set((Math.random() - 0.5) * 4.2, (Math.random() - 0.5) * 4.2, (Math.random() - 0.5) * 4.2);

      const sc = Math.min(2.2, Math.max(0.85, Math.min(wClamp, dClamp) * 0.14));
      if (esTecho) {
        sl.scale.set((1.4 + Math.random() * 1.4) * sc, 0.36 + Math.random() * 0.28, (1.3 + Math.random() * 1.3) * sc);
        this._color.setHex(colorTecho).offsetHSL(0, 0, (Math.random() - 0.5) * 0.08);
      } else {
        sl.scale.set((1.1 + Math.random() * 1.5) * sc, 0.85 + Math.random() * 1.25, (0.75 + Math.random() * 1.1) * sc);
        this._color.setHex(colorMuro).offsetHSL(0, 0, (Math.random() - 0.5) * 0.1);
      }
      this.slabMesh.setColorAt(idx, this._color);
    }
    if (this.slabMesh.instanceColor) this.slabMesh.instanceColor.needsUpdate = true;
  }

  spawnObjetoTumbado(
    posBase,
    altura = 5.0,
    radioCopa = 2.0,
    colorTronco = 0x7a624b,
    colorCopa = 0x4e8436,
    dirCaida = null,
    tipo = 'arbol',
    getAlturaSuelo = null
  ) {
    const tp = this.topplePool[this.toppleHead];
    this.toppleHead = (this.toppleHead + 1) % MAX_TUMBADOS;

    const gy = getAlturaSuelo ? getAlturaSuelo(posBase.x, posBase.z) : posBase.y;
    tp.basePos.set(posBase.x, gy, posBase.z);
    tp.pivot.position.copy(tp.basePos);
    tp.pivot.scale.set(1, 1, 1);

    let dx = dirCaida ? dirCaida.x : (Math.random() - 0.5);
    let dz = dirCaida ? dirCaida.z : (Math.random() - 0.5);
    if (Math.hypot(dx, dz) < 0.01) { dx = 0; dz = 1; }
    const yaw = Math.atan2(dx, dz);
    tp.pivot.rotation.set(0, yaw, 0);

    tp.matBase.color.setHex(colorTronco);
    tp.matCopa.color.setHex(colorCopa);
    tp.matCopa.emissive?.setHex(tipo === 'farola' ? 0xffe49e : 0x000000);
    tp.matCopa.emissiveIntensity = tipo === 'farola' ? 0.8 : 0;

    tp.trunk.visible = tipo !== 'barrera';
    tp.crownEsf.visible = tipo === 'arbol';
    tp.crownCono.visible = tipo === 'palmera' || tipo === 'pino';
    tp.box.visible = tipo === 'barrera' || tipo === 'farola';

    const h = Math.max(1.1, altura);
    const r = Math.max(0.4, radioCopa);
    if (tipo === 'barrera') {
      tp.box.scale.set(3.8, 1.15, 0.85);
      tp.box.position.set(0, 0, 0);
      tp.targetTilt = Math.PI * 0.45;
    } else if (tipo === 'farola') {
      tp.trunk.scale.set(0.32, h, 0.32);
      tp.box.scale.set(0.75, 0.35, 0.55);
      tp.box.position.set(0, h - 0.15, 0.25);
      tp.matCopa.color.setHex(0xfff1be);
      tp.box.material = tp.matCopa;
      tp.targetTilt = Math.PI * 0.49;
    } else {
      tp.box.material = tp.matBase;
      const troncoH = tipo === 'palmera' ? h * 0.82 : h * 0.54;
      const tScale = Math.max(0.5, Math.min(1.6, h * 0.14));
      tp.trunk.scale.set(tScale, troncoH, tScale);
      if (tipo === 'palmera' || tipo === 'pino') {
        tp.crownCono.position.set(0, tipo === 'palmera' ? h * 0.86 : h * 0.72, 0);
        tp.crownCono.scale.set(r, tipo === 'palmera' ? -r * 0.8 : h * 0.45, r);
      } else {
        tp.crownEsf.position.set(0, h * 0.7, 0);
        tp.crownEsf.scale.set(r * 0.95, r * 0.85, r * 0.95);
      }
      tp.targetTilt = Math.PI * 0.48;
    }

    const len = Math.hypot(dx, dz) || 1;
    tp.tipPoint.set(posBase.x + (dx / len) * h * 0.65, gy + 0.35, posBase.z + (dz / len) * h * 0.65);
    tp.altura = h;
    tp.tilt = 0.04;
    tp.angVel = 0.8;
    tp.bounced = false;
    tp.life = 0;
    tp.maxLife = 11.5;
    tp.active = true;
    tp.pivot.visible = true;
  }

  update(dt, camera, getAlturaSuelo = null) {
    const dtClamped = Math.min(dt, 0.05);

    // Escombros
    let anyDebris = false;
    for (let i = 0; i < MAX_ESCOMBROS; i++) {
      const d = this.debris[i];
      if (!d.active) continue;
      anyDebris = true;
      d.life += dtClamped;
      if (d.life >= d.maxLife) {
        d.active = false;
        this._dummy.scale.set(0, 0, 0);
        this._dummy.position.set(0, -500, 0);
        this._dummy.updateMatrix();
        this.debrisMesh.setMatrixAt(i, this._dummy.matrix);
        continue;
      }
      d.vel.y -= 24.0 * dtClamped;
      d.pos.addScaledVector(d.vel, dtClamped);
      const minY = (getAlturaSuelo ? getAlturaSuelo(d.pos.x, d.pos.z) : 0) + 0.28;
      if (d.pos.y < minY) {
        d.pos.y = minY;
        d.vel.y *= -0.32;
        d.vel.x *= 0.68;
        d.vel.z *= 0.68;
        d.ang.multiplyScalar(0.75);
      }
      d.rot.x += d.ang.x * dtClamped;
      d.rot.y += d.ang.y * dtClamped;
      d.rot.z += d.ang.z * dtClamped;

      const fade = d.life > d.maxLife * 0.7 ? (1 - (d.life - d.maxLife * 0.7) / (d.maxLife * 0.3)) : 1;
      this._dummy.position.copy(d.pos);
      this._dummy.rotation.copy(d.rot);
      this._dummy.scale.copy(d.scale).multiplyScalar(Math.max(0.01, fade));
      this._dummy.updateMatrix();
      this.debrisMesh.setMatrixAt(i, this._dummy.matrix);
    }
    if (anyDebris) this.debrisMesh.instanceMatrix.needsUpdate = true;

    // Bloques grandes de casas / torres derrumbadas
    let anySlab = false;
    for (let i = 0; i < MAX_BLOQUES_CAIDA; i++) {
      const sl = this.slabs[i];
      if (!sl.active) continue;
      anySlab = true;
      sl.life += dtClamped;
      if (sl.life >= sl.maxLife) {
        sl.active = false;
        this._dummy.scale.set(0, 0, 0);
        this._dummy.position.set(0, -500, 0);
        this._dummy.updateMatrix();
        this.slabMesh.setMatrixAt(i, this._dummy.matrix);
        continue;
      }
      if (!sl.settled) {
        sl.vel.y -= 25.0 * dtClamped;
        sl.pos.addScaledVector(sl.vel, dtClamped);
        const groundY = getAlturaSuelo ? getAlturaSuelo(sl.pos.x, sl.pos.z) : 0;
        const minY = groundY + sl.scale.y * 0.38;
        if (sl.pos.y <= minY) {
          sl.pos.y = minY;
          if (Math.abs(sl.vel.y) > 3.6) {
            sl.vel.y *= -0.24;
            sl.vel.x *= 0.56;
            sl.vel.z *= 0.56;
            sl.ang.multiplyScalar(0.5);
          } else {
            sl.settled = true;
            sl.vel.set(0, 0, 0);
            sl.ang.set(0, 0, 0);
          }
        }
        sl.rot.x += sl.ang.x * dtClamped;
        sl.rot.y += sl.ang.y * dtClamped;
        sl.rot.z += sl.ang.z * dtClamped;
      }
      const fade = sl.life > sl.maxLife - 2.2 ? Math.max(0.01, (sl.maxLife - sl.life) / 2.2) : 1;
      this._dummy.position.copy(sl.pos);
      this._dummy.rotation.copy(sl.rot);
      this._dummy.scale.copy(sl.scale).multiplyScalar(fade);
      this._dummy.updateMatrix();
      this.slabMesh.setMatrixAt(i, this._dummy.matrix);
    }
    if (anySlab) this.slabMesh.instanceMatrix.needsUpdate = true;

    // Árboles / farolas / barreras cayendo
    for (const tp of this.topplePool) {
      if (!tp.active) continue;
      tp.life += dtClamped;
      if (tp.life >= tp.maxLife) {
        tp.active = false;
        tp.pivot.visible = false;
        continue;
      }
      if (tp.tilt < tp.targetTilt || Math.abs(tp.angVel) > 0.05) {
        tp.angVel += 6.8 * dtClamped;
        tp.tilt += tp.angVel * dtClamped;
        if (tp.tilt >= tp.targetTilt) {
          tp.tilt = tp.targetTilt;
          if (!tp.bounced && tp.angVel > 1.6) {
            tp.angVel *= -0.24;
            tp.bounced = true;
            this.emitirImpacto(tp.tipPoint, 0.45, tp.matCopa.color.getHex(), 'bola');
          } else {
            tp.angVel = 0;
          }
        }
        tp.pivot.rotation.x = tp.tilt;
      }
      if (tp.life > tp.maxLife - 1.5) {
        const sFade = Math.max(0.01, (tp.maxLife - tp.life) / 1.5);
        tp.pivot.scale.setScalar(sFade);
      }
    }

    // Polvo
    let anyDust = false;
    for (let i = 0; i < MAX_POLVO; i++) {
      const p = this.dust[i];
      if (!p.active) continue;
      anyDust = true;
      p.life += dtClamped;
      if (p.life >= p.maxLife) {
        p.active = false;
        this._dummy.scale.set(0, 0, 0);
        this._dummy.position.set(0, -500, 0);
        this._dummy.updateMatrix();
        this.dustMesh.setMatrixAt(i, this._dummy.matrix);
        continue;
      }
      p.pos.addScaledVector(p.vel, dtClamped);
      p.vel.multiplyScalar(0.95);
      const t = p.life / p.maxLife;
      const s = p.size * (1 + t * p.grow * 0.5) * (1 - t * 0.65);
      this._dummy.position.copy(p.pos);
      this._dummy.rotation.set(t * 2, t * 1.4, 0);
      this._dummy.scale.set(s, s * 0.75, s);
      this._dummy.updateMatrix();
      this.dustMesh.setMatrixAt(i, this._dummy.matrix);
    }
    if (anyDust) this.dustMesh.instanceMatrix.needsUpdate = true;

    // Chispas
    let anySpark = false;
    for (let i = 0; i < MAX_CHISPAS; i++) {
      const s = this.sparks[i];
      if (!s.active) continue;
      anySpark = true;
      s.life += dtClamped;
      if (s.life >= s.maxLife) {
        s.active = false;
        this._dummy.scale.set(0, 0, 0);
        this._dummy.position.set(0, -500, 0);
        this._dummy.updateMatrix();
        this.sparkMesh.setMatrixAt(i, this._dummy.matrix);
        continue;
      }
      s.vel.y -= 28.0 * dtClamped;
      s.pos.addScaledVector(s.vel, dtClamped);
      const fade = 1 - s.life / s.maxLife;
      this._dummy.position.copy(s.pos);
      this._dummy.lookAt(s.pos.clone().add(s.vel));
      this._dummy.scale.set(fade, fade, Math.max(0.2, fade * 1.4));
      this._dummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, this._dummy.matrix);
    }
    if (anySpark) this.sparkMesh.instanceMatrix.needsUpdate = true;

    // Ondas
    for (const w of this.waves) {
      if (!w.active) continue;
      w.life += dtClamped;
      if (w.life >= w.maxLife) {
        w.active = false;
        w.mesh.visible = false;
        continue;
      }
      const t = w.life / w.maxLife;
      const sc = 1 + t * w.maxScale;
      w.mesh.scale.set(sc, 1, sc);
      w.mesh.material.opacity = (1 - t) * 0.55;
    }

    // Sacudida de cámara
    if (camera && this.shakeIntensity > 0.01) {
      camera.position.x += (Math.random() - 0.5) * this.shakeIntensity * 0.55;
      camera.position.y += (Math.random() - 0.5) * this.shakeIntensity * 0.4;
      camera.position.z += (Math.random() - 0.5) * this.shakeIntensity * 0.55;
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dtClamped * 3.4);
    }
  }

  reset() {
    this.shakeIntensity = 0;
    for (const d of this.debris) d.active = false;
    for (const sl of this.slabs) sl.active = false;
    for (const tp of this.topplePool) {
      tp.active = false;
      tp.pivot.visible = false;
    }
    for (const p of this.dust) p.active = false;
    for (const s of this.sparks) s.active = false;
    for (const w of this.waves) {
      w.active = false;
      w.mesh.visible = false;
    }
    this._zeroAll();
  }
}
