import * as THREE from 'three';

const MAX_ESCOMBROS = 260;
const MAX_POLVO = 110;
const MAX_CHISPAS = 120;
const MAX_ONDAS = 16;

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
    for (let i = 0; i < MAX_POLVO; i++) {
      this.dustMesh.setMatrixAt(i, this._dummy.matrix);
    }
    for (let i = 0; i < MAX_CHISPAS; i++) {
      this.sparkMesh.setMatrixAt(i, this._dummy.matrix);
    }
    this.debrisMesh.instanceMatrix.needsUpdate = true;
    if (this.debrisMesh.instanceColor) this.debrisMesh.instanceColor.needsUpdate = true;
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
    for (const p of this.dust) p.active = false;
    for (const s of this.sparks) s.active = false;
    for (const w of this.waves) {
      w.active = false;
      w.mesh.visible = false;
    }
    this._zeroAll();
  }
}
