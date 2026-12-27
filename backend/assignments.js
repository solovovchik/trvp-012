import { randomUUID } from 'node:crypto';
import { atomic, rows } from './db.js';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function field(data, key, label, maxLength) {
  const value = typeof data[key] === 'string' ? data[key].trim() : '';
  if (!value || value.length > maxLength || /[\u0000-\u001f]/u.test(value)) {
    throw new HttpError(400, `Поле «${label}» должно содержать от 1 до ${maxLength} символов.`);
  }
  return value;
}

async function requireRecord(connection, table, id, label) {
  const [row] = await rows(connection, `SELECT * FROM ${table} WHERE id = ?`, [id]);
  if (!row) throw new HttpError(404, `${label} не найден.`);
  return row;
}

function recordId(prefix) {
  return `${prefix}-${randomUUID()}`;
}

async function assertNoClients(connection, manager) {
  const [first] = await rows(connection, 'SELECT id FROM clients WHERE manager_id = ? LIMIT 1', [manager]);
  if (first) throw new HttpError(409, 'Сначала вручную переведите клиентов к подходящим менеджерам.');
}

async function chooseManager(connection, requested, profile, clientId, limit) {
  if (requested === 'auto') {
    const [best] = await rows(connection, `
      SELECT m.id, COUNT(c.id) AS client_count
      FROM managers AS m
      LEFT JOIN clients AS c ON c.manager_id = m.id AND (? IS NULL OR c.id <> ?)
      WHERE m.profile_id = ?
      GROUP BY m.id
      HAVING COUNT(c.id) < ?
      ORDER BY client_count, m.id
      LIMIT 1`, [clientId ?? null, clientId ?? null, profile, limit]);
    if (!best) throw new HttpError(409, 'Нет менеджера нужного профиля со свободным местом.');
    return best.id;
  }

  const manager = await requireRecord(connection, 'managers', requested, 'Менеджер');
  if (manager.profile_id !== profile) {
    throw new HttpError(409, 'Профиль клиента не совпадает с профилем менеджера.');
  }
  const [{ total }] = await rows(connection, `
    SELECT COUNT(*) AS total FROM clients WHERE manager_id = ? AND (? IS NULL OR id <> ?)`,
  [manager.id, clientId ?? null, clientId ?? null]);
  if (total >= limit) throw new HttpError(409, `У менеджера достигнут лимит — ${limit} клиентов.`);
  return manager.id;
}

export function assignmentService(pool) {
  return {
    async read(entity, id) {
      if (entity === 'settings') {
        return (await rows(pool, 'SELECT client_limit FROM settings WHERE id = 1'))[0];
      }
      const result = id ? await requireRecord(pool, entity, id, 'Объект')
        : await rows(pool, `SELECT * FROM ${entity} ORDER BY id`);
      if (entity !== 'profiles') return result;
      return id ? { id, name: result.name } : result.map(({ id, name }) => ({ id, name }));
    },

    async save(entity, id, data) {
      return atomic(pool, async (connection, settings) => {
        const previous = id ? await requireRecord(connection, entity, id, 'Объект') : null;
        if (entity === 'profiles') {
          const name = field(data, 'name', 'Название профиля', 100);
          const profileId = recordId('P');
          const nameKey = name.normalize('NFKC').toLocaleLowerCase('ru');
          if (nameKey.length > 100) throw new HttpError(400, 'Название профиля слишком длинное.');
          await rows(connection, 'INSERT INTO profiles (id, name, name_key) VALUES (?, ?, ?)',
            [profileId, name, nameKey]);
          return { id: profileId, name };
        }

        const profile = field(data, 'profile_id', 'Профиль', 40);
        await requireRecord(connection, 'profiles', profile, 'Профиль');
        if (entity === 'managers') {
          const name = field(data, 'full_name', 'ФИО', 120);
          const managerId = id ?? recordId('M');
          if (previous && previous.profile_id !== profile) {
            await assertNoClients(connection, managerId);
          }
          if (id) await rows(connection, 'UPDATE managers SET full_name = ?, profile_id = ? WHERE id = ?', [name, profile, id]);
          else await rows(connection, 'INSERT INTO managers (full_name, profile_id, id) VALUES (?, ?, ?)', [name, profile, managerId]);
          return { id: managerId, full_name: name, profile_id: profile };
        }

        const name = field(data, 'name', 'Наименование', 120);
        const legalForm = field(data, 'legal_form', 'Оргформа', 60);
        const requested = field(data, 'manager_id', 'Способ назначения или менеджер', 40);
        const manager = await chooseManager(connection, requested, profile, id, settings.client_limit);
        const clientId = id ?? recordId('C');
        if (id) {
          await rows(connection, 'UPDATE clients SET name = ?, legal_form = ?, profile_id = ?, manager_id = ? WHERE id = ?',
            [name, legalForm, profile, manager, id]);
        } else {
          await rows(connection, 'INSERT INTO clients (name, legal_form, profile_id, manager_id, id) VALUES (?, ?, ?, ?, ?)',
            [name, legalForm, profile, manager, clientId]);
        }
        return { id: clientId, name, legal_form: legalForm, profile_id: profile, manager_id: manager };
      });
    },

    async remove(entity, id) {
      return atomic(pool, async (connection) => {
        await requireRecord(connection, entity, id, 'Объект');
        if (entity === 'managers') await assertNoClients(connection, id);
        if (entity === 'profiles') {
          const [manager] = await rows(connection, 'SELECT id FROM managers WHERE profile_id = ? LIMIT 1', [id]);
          if (manager) throw new HttpError(409, 'Профиль можно удалить только после перевода или удаления его менеджеров.');
        }
        await rows(connection, `DELETE FROM ${entity} WHERE id = ?`, [id]);
      });
    },
  };
}
