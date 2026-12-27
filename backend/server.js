import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { createPool } from './db.js';
import { HttpError } from './assignments.js';
import { createApi, sendJson } from './routes.js';

const assets = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/api.js', ['api.js', 'text/javascript; charset=utf-8']],
  ['/forms.js', ['forms.js', 'text/javascript; charset=utf-8']],
  ['/solobank-mark.png', ['solobank-mark.png', 'image/png']],
]);

export function createApp(pool) {
  const api = createApi(pool);
  const server = createServer(async (request, response) => {
    try {
      const path = new URL(request.url, 'http://localhost').pathname;
      if (path.startsWith('/api/')) return await api(request, response, path);
      const asset = assets.get(path);
      if (!asset || !['GET', 'HEAD'].includes(request.method)) {
        throw new HttpError(404, 'Страница не найдена.');
      }
      const [filename, type] = asset;
      const content = readFileSync(new URL(`../public/${filename}`, import.meta.url));
      response.writeHead(200, {
        'Content-Type': type,
        'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'; base-uri 'none'",
        'X-Content-Type-Options': 'nosniff',
      });
      response.end(request.method === 'HEAD' ? undefined : content);
    } catch (error) {
      if (error instanceof HttpError) return sendJson(response, error.status, { error: error.message });
      if (error.code === 'ER_DUP_ENTRY') {
        return sendJson(response, 409, { error: 'Запись с таким названием уже существует.' });
      }
      if (error.code === 'ER_ROW_IS_REFERENCED_2' || error.code === 'ER_NO_REFERENCED_ROW_2') {
        return sendJson(response, 409, { error: 'Операция нарушает связь между клиентом, профилем и менеджером.' });
      }
      console.error(error);
      sendJson(response, 500, { error: 'Ошибка сервера. Повторите попытку.' });
    }
  });
  return server;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const pool = createPool();
  try {
    await pool.query('SELECT client_limit FROM settings WHERE id = 1');
    const port = Number(process.env.PORT ?? 3000);
    const server = createApp(pool);
    server.once('close', () => pool.end());
    const listening = once(server, 'listening');
    server.listen(port, '127.0.0.1');
    await listening;
    console.log(`Приложение доступно по адресу http://127.0.0.1:${server.address().port}`);
    console.log('Чтобы остановить сервер, нажмите Ctrl+C в этом терминале.');
  } catch (error) {
    if (error.code === 'EADDRINUSE') {
      console.error('Порт уже занят. Откройте запущенное приложение или остановите предыдущий запуск.');
    } else {
      console.error(`Не удалось запустить приложение: ${error.code ?? error.message}`);
    }
    await pool.end();
    process.exitCode = 1;
  }
}
