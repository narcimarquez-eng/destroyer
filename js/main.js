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
      cargaWrap: document.getElementById('hud-carga-wrap'),
      barraCargaAtaque: document.getElementById('barra-carga-ataque'),
      toastColapso: document.getElementById('toast-colapso'),
      btnHs8100: document.getElementById('btn-maq-hs8100'),
      btnR980: document.getElementById('btn-maq-r980'),
      btnObjetivos: document.getElementById('btn-abrir-objetivos'),
      btnCamara: document.getElementById('btn-camara'),
      btnReiniciar: document.getElementById('btn-reiniciar'),
      btnSonido: document.getElementById('btn-sonido'),
      btnAtacar: document.getElementById('btn-atacar'),
      btnSubir: document.getElementById('btn-subir'),
      btnBajar: document.getElementById('btn-bajar'),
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

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(52, window.innerWidth / window.innerHeight, 0.8, 1800);

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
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
    this.victoriaMostrada = false;
    this.ultimoCollapseToast = 0;
    this.transicionando = false;
    this.clock = new THREE.Clock();
    this.raycaster = new THREE.Raycaster();

    this._vincularEventos();
  }

  _configurarLuces() {
    const hemi = new THREE.HemisphereLight(0xf6f9ff, 0x8d8171, 1.05);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff6e8, 2.15);
    sun.position.set(140, 220, 130);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 20;
    sun.shadow.camera.far = 700;
    const d = 220;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0005;
    this.scene.add(sun);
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
      // Limpiar escenario previo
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
      const spawnX = Number(obj.spawnMaquina?.[0]) || 0;
      const margenHerramienta = maqCfg.tipo === 'cizalla' ? 30 : 22;
      const spawnZ = Math.max(
        Number(obj.spawnMaquina?.[2]) || 48,
        Math.ceil(this.edificio.bounds.max.z + margenHerramienta)
      );
      const rotY = obj.rotMaquina !== undefined ? Number(obj.rotMaquina) : Math.PI;

      // 2. Construir el entorno urbano (Moguer real, Barcelona, Madrid u obra)
      this.entorno = await crearEntorno(
        this.scene,
        obj.entorno,
        obj,
        this.edificio.size,
        [spawnX, 0, spawnZ]
      );

      this.scene.background = new THREE.Color(this.entorno.cieloColor);
      this.scene.fog = new THREE.Fog(
        this.entorno.nieblaColor,
        this.entorno.nieblaNear,
        this.entorno.nieblaFar
      );

      // 3. Cargar máquina demolidora articulada
      this._actualizarProgresoCarga(85, `Desplegando ${maqCfg.nombre}…`);
      this.maquina = new DemolitionMachine(this.scene, maqCfg, this.efectos, this.sonido);
      await this.maquina.cargar();
      this.maquina.colocarEn(spawnX, spawnZ, rotY);

      // Ajustar cámara orbital inicial mirando a máquina + objetivo
      this.orbitYaw = 0.52;
      this.orbitPitch = 0.34;
      this.orbitDist = Math.max(46, Math.min(82, Math.max(this.edificio.size.x, this.edificio.size.z) * 0.28 + 30));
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

      // Mantener la posición evitando que la pluma larga de R 980 nazca dentro de un muro
      let safeZ = prevPos.z;
      if (this.edificio && maqCfg.tipo === 'cizalla') {
        const col = this.edificio.colisionarCirculo(prevPos.x, safeZ, 5.5);
        if (col.hit) safeZ += 12;
      }
      this.maquina.colocarEn(prevPos.x, safeZ, prevYaw);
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

    this.dom.btnAtacar.textContent = this.maquinaConfig.tipo === 'bola'
      ? 'Lanzar bola (Espacio)'
      : 'Morder cizalla (Espacio)';
    this.dom.btnCamara.textContent = `Cámara: ${MODOS_CAMARA[this.camaraModo].nombre}`;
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
    const posM = this.maquina.root.position;
    const offset = new THREE.Vector3(
      Math.sin(this.orbitYaw) * Math.cos(this.orbitPitch) * this.orbitDist,
      Math.sin(this.orbitPitch) * this.orbitDist + 7,
      Math.cos(this.orbitYaw) * Math.cos(this.orbitPitch) * this.orbitDist
    );
    this.camSmoothPos.copy(posM).add(offset);
    this.camSmoothLook.set(posM.x * 0.45, Math.min(22, (this.edificio?.size.y || 24) * 0.36), posM.z * 0.35);
    this.camera.position.copy(this.camSmoothPos);
    this.camera.lookAt(this.camSmoothLook);
  }

  _actualizarCamara(dt) {
    if (!this.maquina) return;
    const posM = this.maquina.root.position;
    const totalYaw = this.maquina.yaw + this.maquina.turretYaw;
    const modo = MODOS_CAMARA[this.camaraModo].id;

    const desiredPos = new THREE.Vector3();
    const desiredLook = new THREE.Vector3();

    if (modo === 'seguimiento') {
      const dist = this.orbitDist;
      desiredPos.set(
        posM.x + Math.sin(this.orbitYaw) * Math.cos(this.orbitPitch) * dist,
        Math.max(4, posM.y + Math.sin(this.orbitPitch) * dist + 5),
        posM.z + Math.cos(this.orbitYaw) * Math.cos(this.orbitPitch) * dist
      );
      const bCenterY = Math.min(20, (this.edificio?.size.y || 24) * 0.32);
      desiredLook.set(posM.x * 0.55, bCenterY, posM.z * 0.48);
    } else if (modo === 'cabina') {
      const atras = new THREE.Vector3(-Math.sin(totalYaw), 0, -Math.cos(totalYaw));
      const toolPos = this.maquina.obtenerPosicionHerramienta();
      desiredPos.copy(posM).addScaledVector(atras, 16).add(new THREE.Vector3(2.4, 9.2, 0));
      desiredLook.copy(toolPos);
    } else if (modo === 'aerea') {
      const span = Math.max(85, Math.max(this.edificio?.size.x || 90, this.edificio?.size.z || 90) * 0.9);
      desiredPos.set(
        Math.sin(this.orbitYaw) * span * 0.85,
        Math.max(65, (this.edificio?.size.y || 35) * 1.9),
        Math.cos(this.orbitYaw) * span * 0.85
      );
      desiredLook.set(0, 10, 0);
    } else {
      // A pie de obra lateral dramático
      const lat = new THREE.Vector3(Math.cos(totalYaw), 0, -Math.sin(totalYaw));
      const toolPos = this.maquina.obtenerPosicionHerramienta();
      desiredPos.copy(posM).addScaledVector(lat, 24).add(new THREE.Vector3(0, 4.2, 16));
      desiredLook.copy(toolPos).multiplyScalar(0.55).add(new THREE.Vector3(0, 6, 0));
    }

    const alpha = 1 - Math.exp(-dt * 6.5);
    this.camSmoothPos.lerp(desiredPos, alpha);
    this.camSmoothLook.lerp(desiredLook, alpha);
    this.camera.position.copy(this.camSmoothPos);
    this.camera.lookAt(this.camSmoothLook);
  }

  _leerControles() {
    let avance = 0;
    let giroChasis = 0;
    let giroTorreta = 0;
    let altura = 0;

    if (this.teclas.has('KeyW') || this.teclas.has('ArrowUp')) avance += 1;
    if (this.teclas.has('KeyS') || this.teclas.has('ArrowDown')) avance -= 1;
    if (this.teclas.has('KeyA')) giroChasis += 1;
    if (this.teclas.has('KeyD')) giroChasis -= 1;

    if (this.teclas.has('KeyQ') || this.teclas.has('ArrowLeft')) giroTorreta += 1;
    if (this.teclas.has('KeyE') || this.teclas.has('ArrowRight')) giroTorreta -= 1;

    if (this.teclas.has('KeyR') || this.holdUp) altura += 1;
    if (this.teclas.has('KeyF') || this.holdDown) altura -= 1;

    const atacar = this.teclas.has('Space') || this.pointerAttack;
    const turbo = this.teclas.has('ShiftLeft') || this.teclas.has('ShiftRight');

    return { avance, giroChasis, giroTorreta, altura, atacar, turbo };
  }

  _vincularEventos() {
    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });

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

    // Órbita con ratón/táctil + clic directo sobre el edificio para dirigir golpe
    let dragging = false;
    let draggedDist = 0;
    let lastX = 0;
    let lastY = 0;

    this.canvas.addEventListener('pointerdown', (e) => {
      this.sonido.desbloquear();
      dragging = true;
      draggedDist = 0;
      lastX = e.clientX;
      lastY = e.clientY;
    });

    window.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      draggedDist += Math.hypot(dx, dy);
      lastX = e.clientX;
      lastY = e.clientY;

      this.orbitYaw -= dx * 0.006;
      this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + dy * 0.005, 0.08, 1.15);
    });

    window.addEventListener('pointerup', (e) => {
      if (dragging && draggedDist < 6 && e.target === this.canvas) {
        this._intentarGolpeEnPuntero(e.clientX, e.clientY);
      }
      dragging = false;
      this.pointerAttack = false;
    });

    this.canvas.addEventListener('wheel', (e) => {
      this.orbitDist = THREE.MathUtils.clamp(this.orbitDist + e.deltaY * 0.05, 18, 240);
    }, { passive: true });

    // Botones HUD
    this.dom.btnHs8100.addEventListener('click', () => { this.sonido.desbloquear(); this.cambiarMaquina('hs8100'); });
    this.dom.btnR980.addEventListener('click', () => { this.sonido.desbloquear(); this.cambiarMaquina('r980'); });
    this.dom.btnObjetivos.addEventListener('click', () => this.abrirDrawer());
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
    this.dom.btnSonido.textContent = this.sonido.silenciado ? 'Audio: OFF' : 'Audio: ON';
    this.dom.btnSonido.setAttribute('aria-pressed', String(this.sonido.silenciado));
  }

  _buscarBlancoDelante() {
    if (!this.edificio || !this.maquina) return null;
    const tip = this.maquina.obtenerPosicionHerramienta();
    const res = this.edificio.buscarPuntoMasCercano(tip);
    return res ? res.chunk.center.clone() : null;
  }

  _intentarGolpeEnPuntero(clientX, clientY) {
    if (!this.edificio || !this.maquina) return;
    const ndc = new THREE.Vector2(
      (clientX / window.innerWidth) * 2 - 1,
      -(clientY / window.innerHeight) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const punto = this.edificio.obtenerPosicionEnRayo(this.raycaster);
    if (!punto) return;

    // Orientar ligeramente la torreta hacia donde el usuario hace clic
    const rel = punto.clone().sub(this.maquina.root.position);
    const desiredTotalYaw = Math.atan2(rel.x, rel.z);
    let diff = desiredTotalYaw - (this.maquina.yaw + this.maquina.turretYaw);
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.maquina.turretYaw += THREE.MathUtils.clamp(diff, -0.55, 0.55);

    if (this.maquina.tipo === 'bola') {
      this.maquina.dispararGolpe(punto);
    } else {
      // Cizalla: muerde si está dentro del alcance cercano del brazo
      const shearPos = this.maquina.obtenerPosicionHerramienta();
      if (shearPos.distanceTo(punto) < 16) {
        this.edificio.aplicarImpacto(shearPos, 11, 75, 'cizalla');
        this.sonido.reproducirCizalla(1.0);
      } else {
        this.edificio.aplicarImpacto(punto, 5.5, 25, 'cizalla');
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
      if (this.maquina) {
        this.maquina.update(dt, controles, this.edificio, this.entorno?.extrasDestruibles || []);
      }
      if (this.edificio) {
        this.edificio.update(dt);
      }
      this._actualizarCamara(dt);
      this.efectos.update(dt, this.camera);
      this._actualizarHudDinamico();
    }

    this.renderer.render(this.scene, this.camera);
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
          camaraModo: MODOS_CAMARA[self.camaraModo]?.id,
          progreso: self.edificio ? self.edificio.getProgreso() : null,
          objetivosDisponibles: self.catalogo?.objetivos.map((o) => ({ id: o.id, nombre: o.nombre, ciudad: o.ciudad })),
          maquinaPos: self.maquina ? self.maquina.root.position.toArray() : null,
        };
      },
      cambiarObjetivo: (id) => self.cargarEscenario(id, self.maquinaConfig?.id),
      cambiarMaquina: (id) => self.cambiarMaquina(id),
      cambiarCamara: (idx) => {
        self.camaraModo = ((Number(idx) || 0) % MODOS_CAMARA.length + MODOS_CAMARA.length) % MODOS_CAMARA.length;
        self._actualizarHudEscenario();
      },
      reiniciarObjetivo: () => self.reiniciarObjetivo(),
      golpearEn(x, y, z, radio = 18, fuerza = 140) {
        if (!self.edificio) return null;
        return self.edificio.aplicarImpacto(new THREE.Vector3(x, y, z), radio, fuerza, self.maquina?.tipo || 'bola');
      },
      acercarYGolpear() {
        if (!self.edificio || !self.maquina) return null;
        const tip = self.maquina.obtenerPosicionHerramienta();
        const blanco = self.edificio.buscarPuntoMasCercano(tip);
        if (!blanco) return null;
        const p = blanco.chunk.center.clone();
        // Acercar máquina si hace falta y aplicar golpe real
        const dir = p.clone().sub(self.maquina.root.position);
        dir.y = 0;
        if (dir.length() > 14) {
          const distStop = self.maquina.tipo === 'bola' ? 11 : 19;
          const targetBase = p.clone().addScaledVector(dir.normalize(), -distStop);
          self.maquina.colocarEn(targetBase.x, targetBase.z, Math.atan2(p.x - targetBase.x, p.z - targetBase.z));
        }
        if (self.maquina.tipo === 'bola') {
          self.maquina.dispararGolpe(p);
        }
        const res = self.edificio.aplicarImpacto(p, 16, 155, self.maquina.tipo);
        self.sonido.desbloquear();
        self.sonido.reproducirGolpeBola(1.2);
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
