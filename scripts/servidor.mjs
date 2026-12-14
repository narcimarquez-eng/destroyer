import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.env.PORT || 4173);
const HOST = process.env.HOST || '127.0.0.1';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.wasm': 'application/wasm',
};

async function escanearGlbEn(carpetaRelativa) {
  const dirAbs = path.join(ROOT, carpetaRelativa);
  const resultados = [];
  try {
    const entries = await fs.readdir(dirAbs, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile() || !/\.glb$/i.test(entry.name)) continue;
      const rutaRel = carpetaRelativa ? `./${carpetaRelativa}/${entry.name}` : `./${entry.name}`;
      resultados.push({ nombre: entry.name, archivo: rutaRel });
    }
  } catch {
    // Carpeta inexistente o inaccesible
  }
  return resultados;
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
    const reqPath = decodeURIComponent(url.pathname);

    if (reqPath === '/api/modelos') {
      const raiz = await escanearGlbEn('');
      const carpetaModelos = await escanearGlbEn('modelos');
      const cuerpo = JSON.stringify([...raiz, ...carpetaModelos], null, 2);
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(cuerpo);
      return;
    }

    const cleanRel = reqPath === '/' ? 'index.html' : reqPath.replace(/^\/+/, '');
    const fileAbs = path.resolve(ROOT, cleanRel);
    if (!fileAbs.startsWith(ROOT)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Acceso denegado');
      return;
    }

    let finalPath = fileAbs;
    const stat = await fs.stat(finalPath).catch(() => null);
    if (!stat || stat.isDirectory()) {
      finalPath = path.join(finalPath, 'index.html');
    }

    const data = await fs.readFile(finalPath);
    const ext = path.extname(finalPath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    res.end(data);
  } catch (err) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('No encontrado');
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Destroyer 3D activo en http://${HOST}:${PORT}`);
});
