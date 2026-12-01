/**
 * Production host for the built site and the local mouse, transfer, show,
 * screenshot, camera, and print APIs. Listens on 0.0.0.0:5173.
 */
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import http from 'node:http';
import { extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { attachLocalApi } from './local-api.mjs';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)), 'dist');
const port = Number(process.env.PORT || 5173);
const host = process.env.HOST || '0.0.0.0';

const types = new Map([
  ['.css', 'text/css; charset=utf-8'],
  ['.gif', 'image/gif'],
  ['.html', 'text/html; charset=utf-8'],
  ['.ico', 'image/x-icon'],
  ['.jpeg', 'image/jpeg'],
  ['.jpg', 'image/jpeg'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.map', 'application/json; charset=utf-8'],
  ['.mjs', 'text/javascript; charset=utf-8'],
  ['.mp4', 'video/mp4'],
  ['.png', 'image/png'],
  ['.svg', 'image/svg+xml'],
  ['.wasm', 'application/wasm'],
  ['.webm', 'video/webm'],
  ['.webp', 'image/webp'],
  ['.woff', 'font/woff'],
  ['.woff2', 'font/woff2'],
]);

const routes = [];
attachLocalApi({
  middlewares: {
    use(prefix, handler) {
      routes.push({ prefix, handler });
    },
  },
});

function fileFor(pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (decoded.includes('\0') || decoded.includes('\\')) return null;
  const parts = decoded.split('/').filter((part) => part && part !== '.' && part !== '..');
  return resolve(root, ...parts);
}

function sendFile(res, filePath, pathname) {
  const type = types.get(extname(filePath).toLowerCase()) || 'application/octet-stream';
  res.statusCode = 200;
  res.setHeader('content-type', type);
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader(
    'cache-control',
    pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
  );
  createReadStream(filePath)
    .on('error', () => {
      if (!res.headersSent) {
        res.statusCode = 500;
        res.end('Internal Server Error');
      } else {
        res.destroy();
      }
    })
    .pipe(res);
}

async function serveStatic(req, res) {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  const filePath = fileFor(pathname);
  if (filePath) {
    try {
      const info = await stat(filePath);
      if (info.isFile()) {
        sendFile(res, filePath, pathname);
        return;
      }
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  if (extname(pathname)) {
    res.statusCode = 404;
    res.setHeader('content-type', 'text/plain; charset=utf-8');
    res.end('Not Found');
    return;
  }
  const indexPath = fileFor('/index.html');
  try {
    await stat(indexPath);
    sendFile(res, indexPath, '/index.html');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    res.statusCode = 500;
    res.setHeader('content-type', 'text/plain; charset=utf-8');
    res.end('dist/index.html is missing. Run npm run build first.');
  }
}

function handleApi(req, res) {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  const route = routes.find((item) => pathname === item.prefix || pathname.startsWith(`${item.prefix}/`));
  if (!route) return false;
  req.url = req.url.slice(route.prefix.length) || '/';
  route.handler(req, res, (error) => {
    if (!error || res.headersSent) return;
    console.error('local API request failed', error);
    res.statusCode = 500;
    res.setHeader('content-type', 'text/plain; charset=utf-8');
    res.end('Internal Server Error');
  });
  return true;
}

const server = http.createServer((req, res) => {
  if (handleApi(req, res)) return;
  serveStatic(req, res).catch((error) => {
    console.error('static request failed', error);
    if (res.headersSent) {
      res.destroy();
      return;
    }
    res.statusCode = 500;
    res.setHeader('content-type', 'text/plain; charset=utf-8');
    res.end('Internal Server Error');
  });
});

server.listen(port, host, () => {
  console.log(new Date().toISOString(), `Mouse Man 2 production http://${host}:${port}`);
});
