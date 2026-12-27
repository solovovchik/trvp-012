import { assignmentService, HttpError } from './assignments.js';

async function body(request) {
  if (request.headers['content-type']?.split(';')[0].trim() !== 'application/json') {
    throw new HttpError(415, 'Ожидается тело запроса в формате JSON.');
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > 8192) {
      request.resume();
      throw new HttpError(413, 'Слишком большой запрос.');
    }
    chunks.push(chunk);
  }
  let result;
  try {
    result = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, 'Не удалось прочитать JSON.');
  }
  if (!result || typeof result !== 'object' || Array.isArray(result)) {
    throw new HttpError(400, 'Ожидается объект JSON.');
  }
  if ('id' in result) throw new HttpError(400, 'ID формируется сервером и не изменяется.');
  return result;
}

export function sendJson(response, status, data) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(data === undefined ? undefined : JSON.stringify(data));
}

export function createApi(pool) {
  const assignments = assignmentService(pool);
  return async function api(request, response, path) {
    const method = request.method;
    const match = /^\/api\/(profiles|managers|clients|settings)(?:\/([A-Za-z0-9-]+))?$/.exec(path);
    if (!match) throw new HttpError(404, 'Адрес не найден.');
    const [, entity, id] = match;
    if (entity === 'settings' && id) throw new HttpError(404, 'Адрес не найден.');
    if (method === 'GET') return sendJson(response, 200, await assignments.read(entity, id));
    const allowed = entity === 'settings' ? 'GET' : id
      ? (entity === 'profiles' ? 'GET, DELETE' : 'GET, PUT, DELETE') : 'GET, POST';
    if (!allowed.split(', ').includes(method)) {
      response.setHeader('Allow', allowed);
      throw new HttpError(405, 'Метод не поддерживается.');
    }
    if (method === 'DELETE') {
      await assignments.remove(entity, id);
      return sendJson(response, 204);
    }
    const record = await assignments.save(entity, id, await body(request));
    if (!id) response.setHeader('Location', `/api/${entity}/${record.id}`);
    sendJson(response, id ? 200 : 201, record);
  };
}
