const ARCHIVOS_MAQUINA = new Set([
  'grua_hs8100_bola.glb',
  'demoledora_r980.glb',
]);

const NOMBRES_ENTORNO = {
  barcelona: 'Barcelona',
  madrid: 'Madrid',
  moguer: 'Moguer',
  obra: 'Zona de obra',
};

function formatearNombreArchivo(nombreArchivo) {
  const sinExt = nombreArchivo
    .replace(/^.*\//, '')
    .replace(/\.glb$/i, '')
    .replace(/[_-]+/g, ' ')
    .trim();
  return sinExt.replace(/\b\w/g, (c) => c.toUpperCase()) || 'Modelo personalizado';
}

function crearObjetivoDesdeGlb(rutaRelativa, nombreArchivo) {
  const limpio = nombreArchivo.toLowerCase();
  const idBase = limpio.replace(/\.glb$/i, '').replace(/[^a-z0-9]+/g, '-');
  let entorno = 'obra';
  let moguerCentro = null;
  let anchoObjetivo = 56;

  if (limpio.includes('moguer')) {
    entorno = 'moguer';
    moguerCentro = [-57.07, 11.16]; // Plaza del Cabildo / centro urbano
  } else if (limpio.includes('barcelona') || limpio.includes('camp')) {
    entorno = 'barcelona';
    anchoObjetivo = 120;
  } else if (limpio.includes('madrid') || limpio.includes('bernabeu')) {
    entorno = 'madrid';
    anchoObjetivo = 120;
  }

  return {
    id: `auto-${idBase}`,
    nombre: formatearNombreArchivo(nombreArchivo),
    ciudad: NOMBRES_ENTORNO[entorno] || 'Personalizado',
    archivo: rutaRelativa,
    entorno,
    anchoObjetivo,
    escala: 1.0,
    rotY: 0,
    moguerCentro,
    moguerSuelo: entorno === 'moguer' ? 49.18 : null,
    ocultar: [],
    spawnMaquina: [0, 0, Math.max(46, Math.round(anchoObjetivo * 0.85))],
    rotMaquina: Math.PI,
    materialBase: 'Modelo GLB detectado automáticamente en el repositorio',
    descripcion: 'Edificio o monumento añadido al repositorio. Destruible pieza a pieza con ambas máquinas.',
    autodetectado: true,
  };
}

async function descubrirModelosServidor(archivosConocidos) {
  const encontrados = [];
  try {
    const resp = await fetch('./api/modelos', { cache: 'no-store' });
    if (resp.ok) {
      const lista = await resp.json();
      if (Array.isArray(lista)) {
        for (const item of lista) {
          const archivo = typeof item === 'string' ? item : item?.archivo;
          const nombre = typeof item === 'string' ? item.replace(/^.*\//, '') : item?.nombre;
          if (!archivo || !nombre) continue;
          if (ARCHIVOS_MAQUINA.has(nombre.toLowerCase())) continue;
          const norm = archivo.replace(/^\.\//, '');
          if (archivosConocidos.has(norm)) continue;
          archivosConocidos.add(norm);
          encontrados.push(crearObjetivoDesdeGlb(archivo, nombre));
        }
        return encontrados;
      }
    }
  } catch {
    // El servidor estático (por ejemplo GitHub Pages) no expone /api/modelos
  }

  // En GitHub Pages descubre modelos adicionales vía API pública de GitHub
  if (typeof window !== 'undefined' && window.location.hostname.endsWith('github.io')) {
    const carpetas = ['', 'modelos'];
    for (const carpeta of carpetas) {
      try {
        const url = `https://api.github.com/repos/narcimarquez-eng/destroyer/contents/${carpeta}`;
        const resp = await fetch(url);
        if (!resp.ok) continue;
        const items = await resp.json();
        if (!Array.isArray(items)) continue;
        for (const it of items) {
          if (it.type !== 'file' || !/\.glb$/i.test(it.name)) continue;
          if (ARCHIVOS_MAQUINA.has(it.name.toLowerCase())) continue;
          const rutaNorm = carpeta ? `${carpeta}/${it.name}` : it.name;
          if (archivosConocidos.has(rutaNorm)) continue;
          archivosConocidos.add(rutaNorm);
          encontrados.push(crearObjetivoDesdeGlb(`./${rutaNorm}`, it.name));
        }
      } catch {
        // Sin acceso a la API
      }
    }
  }
  return encontrados;
}

export async function cargarCatalogo() {
  const resp = await fetch('./catalogo.json', { cache: 'no-store' });
  if (!resp.ok) {
    throw new Error(`No se pudo cargar catalogo.json (${resp.status})`);
  }
  const datos = await resp.json();
  const conocidos = new Set(
    (datos.objetivos || []).map((o) => String(o.archivo || '').replace(/^\.\//, ''))
  );
  const extra = await descubrirModelosServidor(conocidos);
  return {
    titulo: datos.titulo || 'Destroyer 3D',
    maquinas: datos.maquinas || [],
    objetivos: [...(datos.objetivos || []), ...extra],
  };
}

export function registrarObjetivoLocal(archivoFile, opciones = {}) {
  const blobUrl = URL.createObjectURL(archivoFile);
  const entorno = opciones.entorno || 'obra';
  const anchoObjetivo = Math.max(12, Math.min(340, Number(opciones.anchoObjetivo) || 55));
  const nombre = (opciones.nombre || '').trim() || formatearNombreArchivo(archivoFile.name);
  const ciudad = NOMBRES_ENTORNO[entorno] || 'Personalizado';
  const spawnZ = Math.max(38, Math.round(anchoObjetivo * 0.78 + 16));

  return {
    id: `local-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    nombre,
    ciudad,
    archivo: blobUrl,
    blobUrl,
    entorno,
    anchoObjetivo,
    escala: 1.0,
    rotY: 0,
    moguerCentro: entorno === 'moguer' ? [-57.07, 11.16] : null,
    moguerSuelo: entorno === 'moguer' ? 49.18 : null,
    ocultar: [],
    spawnMaquina: [0, 0, spawnZ],
    rotMaquina: Math.PI,
    materialBase: `Archivo local cargado (${(archivoFile.size / (1024 * 1024)).toFixed(2)} MB)`,
    descripcion: 'Estructura personalizada cargada en directo dentro de la aplicación.',
    esLocal: true,
  };
}
