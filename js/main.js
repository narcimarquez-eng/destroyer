import * as THREE from 'three';
import { cargarCatalogo, registrarObjetivoLocal } from './catalogo.js';
import { EffectsSystem } from './efectos.js';
import { SoundEngine } from './sonido.js';
import { DestructibleBuilding } from './destruccion.js';
import { DemolitionMachine } from './maquinas.js';
import { crearEntorno } from './entornos.js';

const MODOS_CAMARA = [
  { id: 'seguimiento', nombre: 'Seguimiento' },
  { id: 'cabina', nombre: 'Brazo / Cabina' },
  { id: 'aerea', nombre: 'Panorámica' },
  { id: 'obra', nombre: 'A pie de obra' },
];

class DestroyerApp {
  constructor() {
    this.canvas = document.getElementById('canvas-escena');
    this.dom = {
      pantallaCarga: document.getElementById('pantalla-carga'),
      cargaTexto: document.getElementById('carga-texto'),
      cargaBarra: document.getElementById('carga-barra'),
      dropOverlay: document.getElementById('drop-overlay'),
      ciudad: document.getElementById('hud-ciudad'),
      nombre: document.getElementById('hud-nombre'),
      porcentaje: document.getElementById('hud-porcentaje'),
      barraProgreso: document.getElementById('barra-progreso'),
      bloques: document.getElementById('hud-bloques'),
      herramienta: document.getElementById('hud-herramienta'),
      entornoFila: document.getElementById('hud-entorno-fila'),
      entornoTexto: document.getElementById('hud-entorno-texto'),
      cargaWrap: document.getElementById('hud-carga-wrap'),
      barraCargaAtaque: document.getElementById('barra-carga-ataque'),
      toastColapso: document.getElementById('toast-colapso'),
      btnHs8100: document.getElementById('btn-maq-hs8100'),
      btnR980: document.getElementById('btn-maq-r980'),
      btnAbrirObjetivos: document.getElementById('btn-abrir-objetivos'),
      btnEscala: document.getElementById('btn-escala'),
      txtEscalaVal: document.getElementById('txt-escala-val'),
      btnCamara: document.getElementById('btn-camara'),
      txtCamaraPc: document.getElementById('txt-camara-pc'),
      btnReiniciar: document.getElementById('btn-reiniciar'),
      btnSonido: document.getElementById('btn-sonido'),
      txtSonidoPc: document.getElementById('txt-sonido-pc'),
      txtSonidoMovil: document.getElementById('txt-sonido-movil'),
      btnAtacar: document.getElementById('btn-atacar'),
      btnSubir: document.getElementById('btn-subir'),
      btnBajar: document.getElementById('btn-bajar'),
      joystickOrugas: document.getElementById('joystick-orugas'),
      joystickPerilla: document.getElementById('joystick-perilla'),
      btnMovIzq: document.getElementById('btn-mov-izq'),
      btnMovDer: document.getElementById('btn-mov-der'),
      btnMovSubir: document.getElementById('btn-mov-subir'),
      btnMovBajar: document.getElementById('btn-mov-bajar'),
      btnMovAtacar: document.getElementById('btn-mov-atacar'),
      bannerVictoria: document.getElementById('banner-victoria'),
      victoriaSub: document.getElementById('victoria-sub'),
      btnSiguienteObjetivo: document.getElementById('btn-siguiente-objetivo'),
      btnSeguirDemoliendo: document.getElementById('btn-seguir-demoliendo'),
      drawer: document.getElementById('drawer-objetivos'),
      btnCerrarDrawer: document.getElementById('btn-cerrar-drawer'),
      listaObjetivos: document.getElementById('lista-objetivos'),
      inputEntorno: document.getElementById('input-local-entorno'),
      inputTamano: document.getElementById('input-local-tamano'),
      inputArchivo: document.getElementById('input-archivo-glb'),
      estadoCargaLocal: document.getElementById('estado-carga-local'),
    };

    this.esMovil = window.innerWidth <= 900 || window.matchMedia('(pointer: coarse)').matches;
    this.escalaMaquina = 1;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(52, window.innerWidth / Math.max(1, window.innerHeight), 0.8, 1800);
    this._actualizarFovCamara();

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.esMovil ? 1.5 : 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this._configurarLuces();

    this.efectos = new EffectsSystem(this.scene);
    this.sonido = new SoundEngine();

    this.catalogo = null;
    this.objetivoActual = null;
    this.maquinaConfig = null;
    this.maquina = null;
    this.edificio = null;
    this.entorno = null;

    this.camaraModo = 0;
    this.orbitYaw = 0.55;
    this.orbitPitch = 0.34;
    this.orbitDist = 56;
    this.camSmoothPos = new THREE.Vector3(0, 26, 220);
    this.camSmoothLook = new THREE.Vector3(0, 12, 40);

    this.teclas = new Set();
    this.pointerAttack = false;
    this.holdUp = false;
    this.holdDown = false;
    this.joyAvance = 0;
    this.joyGiro = 0;
    this.touchFlags = {
      rotIzq: false,
      rotDer: false,
      subir: false,
      bajar: false,
      atacar: false,
    };

    this.victoriaMostrada = false;
    this.ultimoCollapseToast = 0;
    this.transicionando = false;
    this.clock = new THREE.Clock();
    this.raycaster = new THREE.Raycaster();

    this._vincularEventos();
  }

  _actualizarFovCamara() {
    const w = window.innerWidth;
    const h = Math.max(1, window.innerHeight);
    const aspect = w / h;
    this.camera.aspect = aspect;
    this.camera.fov = aspect < 0.85 ? 62 : 52;
    this.camera.updateProjectionMatrix();
  }

  _configurarLuces() {
    const hemi = new THREE.HemisphereLight(0xf6f9ff, 0x8d8171, 1.05);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff6e8, 2.15);
    sun.position.set(140, 220, 130);
    sun.castShadow = true;
    const shadowRes = this.esMovil ? 1024 : 2048;
    sun.shadow.mapSize.set(shadowRes, shadowRes);
    sun.shadow.camera.near = 20;
    sun.shadow.camera.far = 700;
    const d = 220;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0005;
    this.scene.add(sun);
    this.scene.add(sun.target);
    this.sol = sun;

    const fill = new THREE.DirectionalLight(0xbcd8f8, 0.55);
    fill.position.set(-140, 90, -110);
    this.scene.add(fill);
  }

  _actualizarProgresoCarga(pct, texto) {
    if (texto) this.dom.cargaTexto.textContent = texto;
    this.dom.cargaBarra.style.width = `${Math.min(100, Math.max(5, pct))}%`;
  }

  async iniciar() {
    this._actualizarProgresoCarga(20, 'Leyendo catálogo de escenarios y maquinaria…');
    this.catalogo = await cargarCatalogo();
    this._renderListaObjetivos();

    this.maquinaConfig = this.catalogo.maquinas[0];
    this.objetivoActual = this.catalogo.objetivos[0];

    await this.cargarEscenario(this.objetivoActual.id, this.maquinaConfig.id);

    this.dom.pantallaCarga.classList.add('oculto');
    window.destroyerGame = this._crearApiPublica();
    this._bucle();
  }

  setEscalaMaquina(factor) {
    const nuevo = Number(factor) >= 1.5 ? 2 : 1;
    const anterior = this.escalaMaquina;
    this.escalaMaquina = nuevo;

    if (this.maquina) {
      this.maquina.setEscala(nuevo, this.edificio, this.entorno?.getAlturaSuelo || null);
    }
    if (nuevo > anterior) {
      this.orbitDist = Math.max(this.orbitDist, Math.min(130, this.orbitDist * 1.32));
    } else if (nuevo < anterior) {
      this.orbitDist = Math.max(38, this.orbitDist / 1.25);
    }
    this._actualizarHudEscenario();
  }

  async cargarEscenario(objetivoId, maquinaId = null) {
    if (this.transicionando) return;
    this.transicionando = true;
    this.victoriaMostrada = false;
    this.dom.bannerVictoria.classList.add('oculto');
    this.dom.toastColapso.classList.add('oculto');

    const obj = this.catalogo.objetivos.find((o) => o.id === objetivoId) || this.catalogo.objetivos[0];
    const maqCfg = this.catalogo.maquinas.find((m) => m.id === (maquinaId || this.maquinaConfig?.id)) || this.catalogo.maquinas[0];

    this.dom.pantallaCarga.classList.remove('oculto');
    this._actualizarProgresoCarga(25, `Preparando estructura: ${obj.nombre}…`);

    try {
      if (this.edificio) {
        this.edificio.dispose();
        this.edificio = null;
      }
      if (this.entorno) {
        this.entorno.dispose();
        this.entorno = null;
      }
      if (this.maquina) {
        this.maquina.dispose();
        this.maquina = null;
      }
      this.efectos.reset();

      this.objetivoActual = obj;
      this.maquinaConfig = maqCfg;

      // 1. Cargar y fragmentar el monumento / estadio / edificio
      this.edificio = new DestructibleBuilding(this.scene, obj, this.efectos, this.sonido);
      await this.edificio.cargar();
      this._actualizarProgresoCarga(60, `Construyendo entorno urbano de ${obj.ciudad}…`);

      // Calcular posición de aparición segura sin tocar fachadas
      let spawnX = Number(obj.spawnMaquina?.[0]) || 0;
      let spawnZ = Number(obj.spawnMaquina?.[2]);
      if (!Number.isFinite(spawnZ)) spawnZ = 48;

      if (obj.spawnExacto) {
        const radCol = 4.5 * this.escalaMaquina;
        let intentos = 0;
        while (this.edificio.colisionarCirculo(spawnX, spawnZ, radCol).hit && intentos < 10) {
          const len = Math.hypot(spawnX, spawnZ) || 1;
          spawnX += (spawnX / len) * 2.5;
          spawnZ += (spawnZ / len) * 2.5;
          intentos++;
        }
      } else {
        const margenHerramienta = (maqCfg.tipo === 'cizalla' ? 30 : 22) * this.escalaMaquina;
        spawnZ = Math.max(
          spawnZ,
          Math.ceil(this.edificio.bounds.max.z + margenHerramienta)
        );
      }
      const rotY = obj.rotMaquina !== undefined ? Number(obj.rotMaquina) : Math.PI;

      // 2. Construir el entorno urbano (Moguer real, Barcelona, Madrid u obra)
      this.entorno = await crearEntorno(
        this.scene,
        obj.entorno,
        obj,
        this.edificio.size,
        [spawnX, 0, spawnZ],
        { renderer: this.renderer, esMovil: this.esMovil, efectos: this.efectos, sonido: this.sonido }
      );

      this.scene.background = new THREE.Color(this.entorno.cieloColor);
      this.scene.fog = new THREE.Fog(
        this.entorno.nieblaColor,
        this.entorno.nieblaNear,
        this.entorno.nieblaFar
      );

      // 3. Cargar máquina demolidora articulada con la escala activa (1x o 2x)
      this._actualizarProgresoCarga(85, `Desplegando ${maqCfg.nombre}…`);
      this.maquina = new DemolitionMachine(this.scene, maqCfg, this.efectos, this.sonido);
      await this.maquina.cargar();
      const getAltura = this.entorno?.getAlturaSuelo || null;
      this.maquina.colocarEn(spawnX, spawnZ, rotY, getAltura);
      this.maquina.setEscala(this.escalaMaquina, this.edificio, getAltura);

      if (this.sol) {
        const p = this.maquina.root.position;
        this.sol.target.position.set(p.x, p.y, p.z);
        this.sol.position.set(p.x + 140, p.y + 220, p.z + 130);
      }

      // Ajustar cámara orbital inicial mirando a máquina + objetivo
      this.orbitYaw = obj.spawnExacto ? Math.atan2(spawnX, spawnZ) + 0.34 : 0.52;
      this.orbitPitch = 0.34;
      const baseDist = Math.max(46, Math.min(82, Math.max(this.edificio.size.x, this.edificio.size.z) * 0.28 + 30));
      this.orbitDist = this.escalaMaquina > 1 ? Math.min(145, baseDist * 1.32) : baseDist;
      this._snapCamaraInicial();

      this._actualizarHudEscenario();
      this._renderListaObjetivos();
      this._actualizarProgresoCarga(100, '¡Listo para demoler!');
    } finally {
      this.dom.pantallaCarga.classList.add('oculto');
      this.transicionando = false;
    }
  }

  async cambiarMaquina(maquinaId) {
    if (this.transicionando) return;
    if (!this.catalogo) return;
    const maqCfg = this.catalogo.maquinas.find((m) => m.id === maquinaId);
    if (!maqCfg || (this.maquinaConfig && this.maquinaConfig.id === maqCfg.id)) return;

    this.transicionando = true;
    try {
      const prevPos = this.maquina ? this.maquina.root.position.clone() : new THREE.Vector3(0, 0, 120);
      const prevYaw = this.maquina ? this.maquina.yaw : Math.PI;

      if (this.maquina) {
        this.maquina.dispose();
        this.maquina = null;
      }

      this.maquinaConfig = maqCfg;
      this._actualizarHudEscenario();
      this.maquina = new DemolitionMachine(this.scene, maqCfg, this.efectos, this.sonido);
      await this.maquina.cargar();

      const getAltura = this.entorno?.getAlturaSuelo || null;
      let safeZ = prevPos.z;
      if (this.edificio && maqCfg.tipo === 'cizalla') {
        const col = this.edificio.colisionarCirculo(prevPos.x, safeZ, 5.5 * this.escalaMaquina);
        if (col.hit) safeZ += 12 * this.escalaMaquina;
      }
      this.maquina.colocarEn(prevPos.x, safeZ, prevYaw, getAltura);
      this.maquina.setEscala(this.escalaMaquina, this.edificio, getAltura);
      this._actualizarHudEscenario();
    } finally {
      this.transicionando = false;
    }
  }

  async reiniciarObjetivo() {
    if (!this.objetivoActual) return;
    await this.cargarEscenario(this.objetivoActual.id, this.maquinaConfig?.id);
  }

  async cargarArchivoLocal(file, opciones = {}) {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.glb')) {
      this.dom.estadoCargaLocal.textContent = 'Por favor selecciona un modelo 3D válido en formato .glb';
      return;
    }
    this.dom.estadoCargaLocal.textContent = `Cargando "${file.name}" en la arena…`;
    const nuevo = registrarObjetivoLocal(file, {
      entorno: opciones.entorno || this.dom.inputEntorno.value || 'obra',
      anchoObjetivo: opciones.anchoObjetivo || Number(this.dom.inputTamano.value) || 58,
      nombre: opciones.nombre || '',
    });
    this.catalogo.objetivos.push(nuevo);
    this._renderListaObjetivos();
    this.cerrarDrawer();
    await this.cargarEscenario(nuevo.id, this.maquinaConfig?.id);
    this.dom.estadoCargaLocal.textContent = `Cargado: ${nuevo.nombre}`;
  }

  _actualizarHudEscenario() {
    if (!this.objetivoActual || !this.maquinaConfig) return;
    this.dom.ciudad.textContent = this.objetivoActual.ciudad;
    this.dom.nombre.textContent = this.objetivoActual.nombre;

    this.dom.btnHs8100.classList.toggle('activo', this.maquinaConfig.id === 'hs8100');
    this.dom.btnR980.classList.toggle('activo', this.maquinaConfig.id === 'r980');

    const es2x = this.escalaMaquina >= 2;
    this.dom.btnEscala.classList.toggle('activo', es2x);
    this.dom.btnEscala.setAttribute('aria-pressed', String(es2x));
    this.dom.txtEscalaVal.textContent = `${this.escalaMaquina}×`;

    const esBola = this.maquinaConfig.tipo === 'bola';
    this.dom.btnAtacar.textContent = esBola ? 'Lanzar bola (Espacio)' : 'Morder cizalla (Espacio)';
    if (this.dom.btnMovAtacar) {
      this.dom.btnMovAtacar.textContent = esBola ? 'Lanzar bola' : 'Morder cizalla';
    }
    if (this.dom.txtCamaraPc) {
      this.dom.txtCamaraPc.textContent = `Cámara: ${MODOS_CAMARA[this.camaraModo].nombre}`;
    }
  }

  _renderListaObjetivos() {
    if (!this.catalogo) return;
    this.dom.listaObjetivos.innerHTML = '';
    for (const obj of this.catalogo.objetivos) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `tarjeta-objetivo ${this.objetivoActual?.id === obj.id ? 'activo' : ''}`;
      btn.dataset.objetivoId = obj.id;
      btn.innerHTML = `
        <div class="tarjeta-objetivo-top">
          <strong>${obj.nombre}</strong>
          <span class="chip-ciudad">${obj.ciudad}</span>
        </div>
        <p>${obj.descripcion || obj.materialBase}</p>
      `;
      btn.addEventListener('click', () => {
        this.cerrarDrawer();
        this.cargarEscenario(obj.id, this.maquinaConfig?.id);
      });
      this.dom.listaObjetivos.appendChild(btn);
    }
  }

  abrirDrawer() {
    this._renderListaObjetivos();
    this.dom.drawer.classList.remove('oculto');
    this.dom.drawer.setAttribute('aria-hidden', 'false');
  }

  cerrarDrawer() {
    this.dom.drawer.classList.add('oculto');
    this.dom.drawer.setAttribute('aria-hidden', 'true');
  }

  _snapCamaraInicial() {
    if (!this.maquina) return;
    const s = this.escalaMaquina;
    const posM = this.maquina.root.position;
    const totalYaw = this.maquina.yaw + this.maquina.turretYaw;
    const offset = new THREE.Vector3(
      Math.sin(this.orbitYaw) * Math.cos(this.orbitPitch) * this.orbitDist,
      Math.sin(this.orbitPitch) * this.orbitDist + 7,
      Math.cos(this.orbitYaw) * Math.cos(this.orbitPitch) * this.orbitDist
    );
    this.camSmoothPos.copy(posM).add(offset);
    const getAltura = this.entorno?.getAlturaSuelo;
    if (getAltura) {
      this.camSmoothPos.y = Math.max(this.camSmoothPos.y, getAltura(this.camSmoothPos.x, this.camSmoothPos.z) + 3.5);
    }
    const distOrigen = Math.hypot(posM.x, posM.z);
    const tOrigen = distOrigen < 95 ? 0.48 : Math.max(0, 0.48 * (1 - (distOrigen - 95) / 65));
    const kC = tOrigen / 0.48;
    const lookX = posM.x * (1 - tOrigen) + Math.sin(totalYaw) * 9 * (1 - kC);
    const lookZ = posM.z * (1 - tOrigen) + Math.cos(totalYaw) * 9 * (1 - kC);
    const lookY = posM.y * (1 - tOrigen) + Math.min(24 * s, (this.edificio?.size.y || 24) * 0.36) * kC + 6.5 * s * (1 - kC);
    this.camSmoothLook.set(lookX, lookY, lookZ);
    this.camera.position.copy(this.camSmoothPos);
    this.camera.lookAt(this.camSmoothLook);
  }

  _actualizarCamara(dt) {
    if (!this.maquina) return;
    const s = this.escalaMaquina;
    const posM = this.maquina.root.position;
    const getAltura = this.entorno?.getAlturaSuelo || null;
    const totalYaw = this.maquina.yaw + this.maquina.turretYaw;
    const modo = MODOS_CAMARA[this.camaraModo].id;

    const desiredPos = new THREE.Vector3();
    const desiredLook = new THREE.Vector3();

    if (modo === 'seguimiento') {
      const dist = this.orbitDist;
      desiredPos.set(
        posM.x + Math.sin(this.orbitYaw) * Math.cos(this.orbitPitch) * dist,
        Math.max(posM.y + 4, posM.y + Math.sin(this.orbitPitch) * dist + 5 * s),
        posM.z + Math.cos(this.orbitYaw) * Math.cos(this.orbitPitch) * dist
      );
      if (getAltura) {
        desiredPos.y = Math.max(desiredPos.y, getAltura(desiredPos.x, desiredPos.z) + 3.5);
      }
      const distOrigen = Math.hypot(posM.x, posM.z);
      const tOrigen = distOrigen < 95 ? 0.48 : Math.max(0, 0.48 * (1 - (distOrigen - 95) / 65));
      const kC = tOrigen / 0.48;
      const lookX = posM.x * (1 - tOrigen) + Math.sin(totalYaw) * 9 * (1 - kC);
      const lookZ = posM.z * (1 - tOrigen) + Math.cos(totalYaw) * 9 * (1 - kC);
      const bCenterY = posM.y * (1 - tOrigen) + Math.min(22 * s, (this.edificio?.size.y || 24) * 0.32 + (s - 1) * 8) * kC + 6.5 * s * (1 - kC);
      desiredLook.set(lookX, bCenterY, lookZ);
    } else if (modo === 'cabina') {
      const atras = new THREE.Vector3(-Math.sin(totalYaw), 0, -Math.cos(totalYaw));
      const toolPos = this.maquina.obtenerPosicionHerramienta();
      desiredPos.copy(posM).addScaledVector(atras, 16 * s).add(new THREE.Vector3(2.4 * s, 9.2 * s, 0));
      desiredLook.copy(toolPos);
    } else if (modo === 'aerea') {
      const span = Math.max(85, Math.max(this.edificio?.size.x || 90, this.edificio?.size.z || 90) * 0.9);
      const distOrig = Math.hypot(posM.x, posM.z);
      const ax = distOrig > 110 ? posM.x : 0;
      const az = distOrig > 110 ? posM.z : 0;
      desiredPos.set(
        ax + Math.sin(this.orbitYaw) * span * 0.85,
        Math.max(posM.y + 65, (this.edificio?.size.y || 35) * 1.9),
        az + Math.cos(this.orbitYaw) * span * 0.85
      );
      desiredLook.set(ax, distOrig > 110 ? posM.y + 8 : 10, az);
    } else {
      const lat = new THREE.Vector3(Math.cos(totalYaw), 0, -Math.sin(totalYaw));
      const toolPos = this.maquina.obtenerPosicionHerramienta();
      desiredPos.copy(posM).addScaledVector(lat, 24 * s).add(new THREE.Vector3(0, 4.2 * s, 16 * s));
      if (getAltura) {
        desiredPos.y = Math.max(desiredPos.y, getAltura(desiredPos.x, desiredPos.z) + 4.2 * s);
      }
      desiredLook.copy(toolPos).lerp(new THREE.Vector3(posM.x, posM.y + 6 * s, posM.z), 0.35);
    }

    const alpha = 1 - Math.exp(-dt * 6.5);
    this.camSmoothPos.lerp(desiredPos, alpha);
    this.camSmoothLook.lerp(desiredLook, alpha);
    this.camera.position.copy(this.camSmoothPos);
    this.camera.lookAt(this.camSmoothLook);
  }

  _leerControles() {
    let avance = this.joyAvance;
    let giroChasis = this.joyGiro;
    let giroTorreta = 0;
    let altura = 0;

    if (this.teclas.has('KeyW') || this.teclas.has('ArrowUp')) avance += 1;
    if (this.teclas.has('KeyS') || this.teclas.has('ArrowDown')) avance -= 1;
    if (this.teclas.has('KeyA')) giroChasis += 1;
    if (this.teclas.has('KeyD')) giroChasis -= 1;

    if (this.teclas.has('KeyQ') || this.teclas.has('ArrowLeft') || this.touchFlags.rotIzq) giroTorreta += 1;
    if (this.teclas.has('KeyE') || this.teclas.has('ArrowRight') || this.touchFlags.rotDer) giroTorreta -= 1;

    if (this.teclas.has('KeyR') || this.holdUp || this.touchFlags.subir) altura += 1;
    if (this.teclas.has('KeyF') || this.holdDown || this.touchFlags.bajar) altura -= 1;

    const atacar = this.teclas.has('Space') || this.pointerAttack || this.touchFlags.atacar;
    const turbo = this.teclas.has('ShiftLeft') || this.teclas.has('ShiftRight');

    return {
      avance: THREE.MathUtils.clamp(avance, -1, 1),
      giroChasis: THREE.MathUtils.clamp(giroChasis, -1, 1),
      giroTorreta: THREE.MathUtils.clamp(giroTorreta, -1, 1),
      altura: THREE.MathUtils.clamp(altura, -1, 1),
      atacar,
      turbo,
    };
  }

  _capturarPunteroSeguro(el, pointerId) {
    try {
      el.setPointerCapture(pointerId);
    } catch {
      // Eventos sintéticos pueden carecer de captura activa
    }
  }

  _vincularControlesMoviles() {
    const joy = this.dom.joystickOrugas;
    const perilla = this.dom.joystickPerilla;
    let joyPointerId = null;

    const actualizarJoystick = (clientX, clientY) => {
      const rect = joy.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      const maxR = Math.max(24, rect.width * 0.36);

      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxR) {
        dx = (dx / dist) * maxR;
        dy = (dy / dist) * maxR;
      }

      const nx = dx / maxR;
      const ny = dy / maxR;
      const mag = Math.hypot(nx, ny);
      if (mag < 0.12) {
        this.joyAvance = 0;
        this.joyGiro = 0;
      } else {
        this.joyAvance = THREE.MathUtils.clamp(-ny, -1, 1);
        this.joyGiro = THREE.MathUtils.clamp(-nx, -1, 1);
      }
      perilla.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
    };

    const soltarJoystick = () => {
      joyPointerId = null;
      this.joyAvance = 0;
      this.joyGiro = 0;
      perilla.style.transform = 'translate(0px, 0px)';
    };

    if (joy) {
      joy.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        this.sonido.desbloquear();
        if (joyPointerId !== null) return;
        joyPointerId = e.pointerId;
        this._capturarPunteroSeguro(joy, e.pointerId);
        actualizarJoystick(e.clientX, e.clientY);
      });

      joy.addEventListener('pointermove', (e) => {
        if (e.pointerId !== joyPointerId) return;
        e.stopPropagation();
        actualizarJoystick(e.clientX, e.clientY);
      });

      const finJoy = (e) => {
        if (e.pointerId !== joyPointerId) return;
        e.stopPropagation();
        soltarJoystick();
      };
      joy.addEventListener('pointerup', finJoy);
      joy.addEventListener('pointercancel', finJoy);
    }

    const vincularBotonSostenido = (el, flagKey, alPulsar = null, alSoltar = null) => {
      if (!el) return;
      let activoId = null;

      el.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        this.sonido.desbloquear();
        activoId = e.pointerId;
        this._capturarPunteroSeguro(el, e.pointerId);
        this.touchFlags[flagKey] = true;
        el.classList.add('pulsado');
        if (alPulsar) alPulsar();
      });

      const fin = (e) => {
        if (activoId !== null && e.pointerId !== activoId) return;
        e.stopPropagation();
        activoId = null;
        this.touchFlags[flagKey] = false;
        el.classList.remove('pulsado');
        if (alSoltar) alSoltar(e.type);
      };

      el.addEventListener('pointerup', fin);
      el.addEventListener('pointercancel', fin);
    };

    vincularBotonSostenido(this.dom.btnMovIzq, 'rotIzq');
    vincularBotonSostenido(this.dom.btnMovDer, 'rotDer');
    vincularBotonSostenido(this.dom.btnMovSubir, 'subir');
    vincularBotonSostenido(this.dom.btnMovBajar, 'bajar');

    let ataqueDownTime = 0;
    vincularBotonSostenido(
      this.dom.btnMovAtacar,
      'atacar',
      () => {
        ataqueDownTime = performance.now();
      },
      (tipoFin) => {
        if (tipoFin === 'pointerup' && this.maquina?.tipo === 'bola' && performance.now() - ataqueDownTime < 260) {
          this.maquina.dispararGolpe(this._buscarBlancoDelante());
        }
      }
    );
  }

  _vincularEventos() {
    const manejarRedimension = () => {
      this.esMovil = window.innerWidth <= 900 || window.matchMedia('(pointer: coarse)').matches;
      this._actualizarFovCamara();
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.esMovil ? 1.5 : 2));
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    };
    window.addEventListener('resize', manejarRedimension);
    window.addEventListener('orientationchange', () => setTimeout(manejarRedimension, 60));

    window.addEventListener('keydown', (e) => {
      if (['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
      this.sonido.desbloquear();
      this.teclas.add(e.code);

      if (e.code === 'Space') e.preventDefault();
      if (e.code === 'Tab') {
        e.preventDefault();
        const nextId = this.maquinaConfig?.id === 'hs8100' ? 'r980' : 'hs8100';
        this.cambiarMaquina(nextId);
      } else if (e.code === 'Digit1') {
        this.cambiarMaquina('hs8100');
      } else if (e.code === 'Digit2') {
        this.cambiarMaquina('r980');
      } else if (e.code === 'KeyX') {
        this.setEscalaMaquina(this.escalaMaquina === 1 ? 2 : 1);
      } else if (e.code === 'KeyC') {
        this.camaraModo = (this.camaraModo + 1) % MODOS_CAMARA.length;
        this._actualizarHudEscenario();
      } else if (e.code === 'KeyO') {
        if (this.dom.drawer.classList.contains('oculto')) this.abrirDrawer();
        else this.cerrarDrawer();
      } else if (e.code === 'KeyM') {
        this._alternarSonido();
      } else if (e.code === 'Escape') {
        this.cerrarDrawer();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.teclas.delete(e.code);
    });

    // Órbita con 1 dedo/ratón + zoom con pellizco de 2 dedos + toque directo en edificio
    const canvasPointers = new Map();
    let lastPinchDist = null;
    let hadPinch = false;

    const distanciaEntreDos = () => {
      const vals = Array.from(canvasPointers.values());
      if (vals.length < 2) return 0;
      return Math.hypot(vals[0].x - vals[1].x, vals[0].y - vals[1].y);
    };

    this.canvas.addEventListener('pointerdown', (e) => {
      this.sonido.desbloquear();
      this._capturarPunteroSeguro(this.canvas, e.pointerId);
      canvasPointers.set(e.pointerId, {
        x: e.clientX,
        y: e.clientY,
        moved: 0,
        downTime: performance.now(),
      });
      if (canvasPointers.size === 2) {
        hadPinch = true;
        lastPinchDist = distanciaEntreDos();
      }
    });

    this.canvas.addEventListener('pointermove', (e) => {
      const entry = canvasPointers.get(e.pointerId);
      if (!entry) return;

      const dx = e.clientX - entry.x;
      const dy = e.clientY - entry.y;
      entry.x = e.clientX;
      entry.y = e.clientY;
      entry.moved += Math.hypot(dx, dy);

      if (canvasPointers.size === 1) {
        this.orbitYaw -= dx * 0.006;
        this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + dy * 0.005, 0.08, 1.15);
      } else if (canvasPointers.size >= 2) {
        const dNow = distanciaEntreDos();
        if (lastPinchDist !== null) {
          const delta = dNow - lastPinchDist;
          this.orbitDist = THREE.MathUtils.clamp(this.orbitDist - delta * 0.25, 18, 260);
        }
        lastPinchDist = dNow;
      }
    });

    const finPunteroCanvas = (e) => {
      const entry = canvasPointers.get(e.pointerId);
      canvasPointers.delete(e.pointerId);
      if (canvasPointers.size < 2) {
        lastPinchDist = null;
      }
      if (entry && canvasPointers.size === 0) {
        const fueToqueCorto = !hadPinch && entry.moved < 10 && performance.now() - entry.downTime < 320;
        hadPinch = false;
        if (fueToqueCorto && e.type === 'pointerup') {
          this._intentarGolpeEnPuntero(e.clientX, e.clientY);
        }
      }
      this.pointerAttack = false;
    };

    this.canvas.addEventListener('pointerup', finPunteroCanvas);
    this.canvas.addEventListener('pointercancel', finPunteroCanvas);

    this.canvas.addEventListener('wheel', (e) => {
      this.orbitDist = THREE.MathUtils.clamp(this.orbitDist + e.deltaY * 0.05, 18, 260);
    }, { passive: true });

    // Botones HUD
    this.dom.btnHs8100.addEventListener('click', () => { this.sonido.desbloquear(); this.cambiarMaquina('hs8100'); });
    this.dom.btnR980.addEventListener('click', () => { this.sonido.desbloquear(); this.cambiarMaquina('r980'); });
    this.dom.btnEscala.addEventListener('click', () => {
      this.sonido.desbloquear();
      this.setEscalaMaquina(this.escalaMaquina === 1 ? 2 : 1);
    });
    this.dom.btnAbrirObjetivos.addEventListener('click', () => this.abrirDrawer());
    this.dom.btnCerrarDrawer.addEventListener('click', () => this.cerrarDrawer());
    this.dom.drawer.addEventListener('click', (e) => {
      if (e.target === this.dom.drawer) this.cerrarDrawer();
    });

    this.dom.btnCamara.addEventListener('click', () => {
      this.camaraModo = (this.camaraModo + 1) % MODOS_CAMARA.length;
      this._actualizarHudEscenario();
    });
    this.dom.btnReiniciar.addEventListener('click', () => this.reiniciarObjetivo());
    this.dom.btnSonido.addEventListener('click', () => this._alternarSonido());

    this.dom.btnAtacar.addEventListener('pointerdown', () => {
      this.sonido.desbloquear();
      if (this.maquina?.tipo === 'bola') {
        const objetivo = this._buscarBlancoDelante();
        this.maquina.dispararGolpe(objetivo);
      } else {
        this.pointerAttack = true;
      }
    });
    window.addEventListener('pointerup', () => {
      this.pointerAttack = false;
      this.holdUp = false;
      this.holdDown = false;
    });

    this.dom.btnSubir.addEventListener('pointerdown', () => { this.holdUp = true; });
    this.dom.btnBajar.addEventListener('pointerdown', () => { this.holdDown = true; });

    this._vincularControlesMoviles();

    this.dom.btnSiguienteObjetivo.addEventListener('click', () => {
      if (!this.catalogo || !this.objetivoActual) return;
      const lista = this.catalogo.objetivos;
      const idx = lista.findIndex((o) => o.id === this.objetivoActual.id);
      const sig = lista[(idx + 1) % lista.length];
      this.cargarEscenario(sig.id, this.maquinaConfig?.id);
    });
    this.dom.btnSeguirDemoliendo.addEventListener('click', () => {
      this.dom.bannerVictoria.classList.add('oculto');
    });

    // Subida de archivo .glb desde el input o drag & drop en toda la pantalla
    this.dom.inputArchivo.addEventListener('change', (e) => {
      const f = e.target.files?.[0];
      if (f) this.cargarArchivoLocal(f);
      e.target.value = '';
    });

    let dragCounter = 0;
    window.addEventListener('dragenter', (e) => {
      if (e.dataTransfer?.types?.includes('Files')) {
        dragCounter += 1;
        this.dom.dropOverlay.classList.remove('oculto');
      }
    });
    window.addEventListener('dragleave', () => {
      dragCounter = Math.max(0, dragCounter - 1);
      if (dragCounter === 0) this.dom.dropOverlay.classList.add('oculto');
    });
    window.addEventListener('dragover', (e) => {
      e.preventDefault();
    });
    window.addEventListener('drop', (e) => {
      e.preventDefault();
      dragCounter = 0;
      this.dom.dropOverlay.classList.add('oculto');
      const f = e.dataTransfer?.files?.[0];
      if (f) this.cargarArchivoLocal(f);
    });
  }

  _alternarSonido() {
    this.sonido.desbloquear();
    this.sonido.setSilenciado(!this.sonido.silenciado);
    if (this.dom.txtSonidoPc) {
      this.dom.txtSonidoPc.textContent = this.sonido.silenciado ? 'Audio: OFF' : 'Audio: ON';
    }
    if (this.dom.txtSonidoMovil) {
      this.dom.txtSonidoMovil.textContent = this.sonido.silenciado ? 'OFF' : 'ON';
    }
    this.dom.btnSonido.setAttribute('aria-pressed', String(this.sonido.silenciado));
  }

  _buscarBlancoDelante() {
    if (!this.maquina) return null;
    const tip = this.maquina.obtenerPosicionHerramienta();
    const resEd = this.edificio ? this.edificio.buscarPuntoMasCercano(tip) : null;
    const resEnt = this.entorno?.buscarBlancoEntorno
      ? this.entorno.buscarBlancoEntorno(tip, 65 * this.escalaMaquina)
      : null;
    if (resEd && (!resEnt || resEd.distancia <= resEnt.distancia)) {
      return resEd.chunk.center.clone();
    }
    return resEnt ? resEnt.punto.clone() : null;
  }

  _intentarGolpeEnPuntero(clientX, clientY) {
    if (!this.edificio || !this.maquina) return;
    const s = this.escalaMaquina;
    const ndc = new THREE.Vector2(
      (clientX / window.innerWidth) * 2 - 1,
      -(clientY / window.innerHeight) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const ptEd = this.edificio.obtenerPosicionEnRayo(this.raycaster);
    const ptEnt = this.entorno?.obtenerPosicionEnRayoEntorno
      ? this.entorno.obtenerPosicionEnRayoEntorno(this.raycaster)
      : null;

    let punto = ptEd;
    let desdeEntorno = false;
    if (ptEnt && (!ptEd || ptEnt.distanceTo(this.raycaster.ray.origin) < ptEd.distanceTo(this.raycaster.ray.origin))) {
      punto = ptEnt;
      desdeEntorno = true;
    }
    if (!punto) return;

    const rel = punto.clone().sub(this.maquina.root.position);
    const desiredTotalYaw = Math.atan2(rel.x, rel.z);
    let diff = desiredTotalYaw - (this.maquina.yaw + this.maquina.turretYaw);
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.maquina.turretYaw += THREE.MathUtils.clamp(diff, -0.55, 0.55);

    if (this.maquina.tipo === 'bola') {
      this.maquina.dispararGolpe(punto);
      if (desdeEntorno && punto.distanceTo(this.maquina.root.position) < 34 * s && this.entorno?.aplicarImpactoEntorno) {
        this.entorno.aplicarImpactoEntorno(punto, 9 * s, 95 * s, 'bola', this.efectos, this.sonido);
      }
    } else {
      const shearPos = this.maquina.obtenerPosicionHerramienta();
      if (shearPos.distanceTo(punto) < 16 * s) {
        this.edificio.aplicarImpacto(shearPos, 11 * s, 75 * s, 'cizalla');
        this.entorno?.aplicarImpactoEntorno?.(shearPos, 11 * s, 75 * s, 'cizalla', this.efectos, this.sonido);
        this.sonido.reproducirCizalla(1.0);
      } else {
        this.edificio.aplicarImpacto(punto, 5.5 * s, 25 * s, 'cizalla');
        this.entorno?.aplicarImpactoEntorno?.(punto, 6.5 * s, 45 * s, 'cizalla', this.efectos, this.sonido);
        this.sonido.reproducirCizalla(0.6);
      }
    }
  }

  _actualizarHudDinamico() {
    if (this.edificio) {
      const prog = this.edificio.getProgreso();
      this.dom.porcentaje.textContent = `${prog.porcentaje}%`;
      this.dom.barraProgreso.style.width = `${prog.porcentaje}%`;
      this.dom.bloques.textContent = `${prog.intactos} / ${prog.total} bloques en pie`;

      if (this.edificio.lastCollapseNotification > this.ultimoCollapseToast) {
        this.ultimoCollapseToast = this.edificio.lastCollapseNotification;
        this.dom.toastColapso.textContent = `¡Colapso estructural en cadena! (${prog.colapsos} bloques derrumbados)`;
        this.dom.toastColapso.classList.remove('oculto');
        clearTimeout(this._toastTimer);
        this._toastTimer = setTimeout(() => this.dom.toastColapso.classList.add('oculto'), 2600);
      }

      if (!this.victoriaMostrada && prog.porcentaje >= 90) {
        this.victoriaMostrada = true;
        this.dom.victoriaSub.textContent = `${this.objetivoActual?.nombre} superado al ${prog.porcentaje}%. Puedes seguir o cambiar de escenario.`;
        this.dom.bannerVictoria.classList.remove('oculto');
        this.sonido.reproducirVictoria();
      }
    }

    if (this.dom.entornoFila && this.dom.entornoTexto) {
      const est = this.entorno?.getEstadisticasEntorno ? this.entorno.getEstadisticasEntorno() : null;
      if (est && est.total > 0) {
        const partes = [];
        if (est.casas > 0) {
          partes.push(`${est.casas} ${this.objetivoActual?.entorno === 'moguer' ? (est.casas === 1 ? 'casa' : 'casas') : (est.casas === 1 ? 'edificio' : 'edificios')}`);
        }
        if (est.arboles > 0) {
          partes.push(`${est.arboles} ${est.arboles === 1 ? 'árbol/elem.' : 'árboles/elem.'}`);
        }
        if (est.bloquesCompanero > 0) {
          partes.push(`${est.bloquesCompanero} bloq. mon.`);
        }
        this.dom.entornoTexto.textContent = `Entorno: ${partes.join(' · ')}`;
        this.dom.entornoFila.classList.remove('oculto');
      } else {
        this.dom.entornoFila.classList.add('oculto');
      }
    }

    if (this.maquina) {
      const hud = this.maquina.getEstadoHud();
      this.dom.herramienta.textContent = `${hud.indicadorEtiqueta}: ${hud.indicadorValor}`;
      if (hud.carga > 0.02) {
        this.dom.cargaWrap.classList.remove('oculto');
        this.dom.barraCargaAtaque.style.width = `${Math.round(hud.carga * 100)}%`;
      } else {
        this.dom.cargaWrap.classList.add('oculto');
      }
    }
  }

  _bucle = () => {
    requestAnimationFrame(this._bucle);
    const dt = Math.min(this.clock.getDelta(), 0.05);

    if (!this.transicionando) {
      const controles = this._leerControles();
      const getAltura = this.entorno?.getAlturaSuelo || null;
      if (this.maquina) {
        this.maquina.update(dt, controles, this.edificio, this.entorno, getAltura);
      }
      if (this.edificio) {
        this.edificio.update(dt, getAltura);
      }
      this.entorno?.update?.(dt, this.maquina?.root.position, this.camera);
      this._actualizarCamara(dt);
      if (this.sol && this.maquina) {
        const posM = this.maquina.root.position;
        const sx = Math.round(posM.x / 4) * 4;
        const sy = Math.round(posM.y / 4) * 4;
        const sz = Math.round(posM.z / 4) * 4;
        this.sol.target.position.set(sx, sy, sz);
        this.sol.position.set(sx + 140, sy + 220, sz + 130);
      }
      this.efectos.update(dt, this.camera, getAltura);
      this._actualizarHudDinamico();
      this.renderer.render(this.scene, this.camera);
    }
  };

  _crearApiPublica() {
    const self = this;
    return {
      getEstado() {
        return {
          objetivoId: self.objetivoActual?.id,
          objetivoNombre: self.objetivoActual?.nombre,
          ciudad: self.objetivoActual?.ciudad,
          entorno: self.objetivoActual?.entorno,
          maquinaId: self.maquinaConfig?.id,
          escalaMaquina: self.escalaMaquina,
          camaraModo: MODOS_CAMARA[self.camaraModo]?.id,
          herramientaHud: self.maquina ? self.maquina.getEstadoHud() : null,
          progreso: self.edificio ? self.edificio.getProgreso() : null,
          entornoStats: self.entorno?.getEstadisticasEntorno ? self.entorno.getEstadisticasEntorno() : null,
          objetivosDisponibles: self.catalogo?.objetivos.map((o) => ({ id: o.id, nombre: o.nombre, ciudad: o.ciudad })),
          maquinaPos: self.maquina ? self.maquina.root.position.toArray() : null,
          moguerInfo: self.entorno?.getInfoMoguer ? self.entorno.getInfoMoguer() : null,
        };
      },
      setEscalaMaquina: (factor) => self.setEscalaMaquina(factor),
      cambiarObjetivo: (id) => self.cargarEscenario(id, self.maquinaConfig?.id),
      cambiarMaquina: (id) => self.cambiarMaquina(id),
      cambiarCamara: (idx) => {
        self.camaraModo = ((Number(idx) || 0) % MODOS_CAMARA.length + MODOS_CAMARA.length) % MODOS_CAMARA.length;
        self._actualizarHudEscenario();
      },
      reiniciarObjetivo: () => self.reiniciarObjetivo(),
      teletransportarA(x, z, rotY = null) {
        if (!self.maquina) return null;
        const getAltura = self.entorno?.getAlturaSuelo || null;
        self.maquina.colocarEn(Number(x) || 0, Number(z) || 0, rotY !== null ? Number(rotY) : self.maquina.yaw, getAltura);
        self._snapCamaraInicial();
        return self.maquina.root.position.toArray();
      },
      golpearEn(x, y, z, radio = 18, fuerza = 140) {
        const pt = new THREE.Vector3(x, y, z);
        const tipo = self.maquina?.tipo || 'bola';
        const resEd = self.edificio ? self.edificio.aplicarImpacto(pt, radio, fuerza, tipo) : null;
        const resEnt = self.entorno?.aplicarImpactoEntorno
          ? self.entorno.aplicarImpactoEntorno(pt, radio, fuerza, tipo, self.efectos, self.sonido)
          : null;
        self._actualizarHudDinamico();
        return { edificio: resEd, entorno: resEnt };
      },
      demolerEntornoCercano() {
        if (!self.entorno?.buscarBlancoEntorno || !self.maquina) return null;
        const s = self.escalaMaquina;
        const blanco = self.entorno.buscarBlancoEntorno(self.maquina.root.position, 95);
        if (!blanco) return null;
        const p = blanco.punto.clone();
        const rel = p.clone().sub(self.maquina.root.position);
        self.maquina.turretYaw = Math.atan2(rel.x, rel.z) - self.maquina.yaw;
        if (self.maquina.tipo === 'bola') self.maquina.dispararGolpe(p);
        const res = self.entorno.aplicarImpactoEntorno(p, 16 * s, 210 * s, self.maquina.tipo, self.efectos, self.sonido);
        self.sonido.desbloquear();
        self.sonido.reproducirGolpeBola(1.1);
        self._actualizarHudDinamico();
        return { tipo: blanco.tipo, punto: p.toArray(), res };
      },
      acercarYGolpear() {
        if (!self.edificio || !self.maquina) return null;
        const s = self.escalaMaquina;
        const tip = self.maquina.obtenerPosicionHerramienta();
        const blanco = self.edificio.buscarPuntoMasCercano(tip);
        if (!blanco) return null;
        const p = blanco.chunk.center.clone();
        const dir = p.clone().sub(self.maquina.root.position);
        dir.y = 0;
        if (dir.length() > 14 * s) {
          const distStop = (self.maquina.tipo === 'bola' ? 11 : 19) * s;
          const targetBase = p.clone().addScaledVector(dir.normalize(), -distStop);
          const getAltura = self.entorno?.getAlturaSuelo || null;
          self.maquina.colocarEn(targetBase.x, targetBase.z, Math.atan2(p.x - targetBase.x, p.z - targetBase.z), getAltura);
        }
        if (self.maquina.tipo === 'bola') {
          self.maquina.dispararGolpe(p);
        }
        const res = self.edificio.aplicarImpacto(p, 16 * s, 155 * s, self.maquina.tipo);
        self.sonido.desbloquear();
        self.sonido.reproducirGolpeBola(1.2);
        self._actualizarHudDinamico();
        return res;
      },
    };
  }
}

window.addEventListener('DOMContentLoaded', () => {
  const app = new DestroyerApp();
  app.iniciar().catch((err) => {
    console.error('Error iniciando Destroyer 3D:', err);
    const txt = document.getElementById('carga-texto');
    if (txt) txt.textContent = `Error al iniciar la escena 3D: ${err.message}`;
  });
});
