import mysql from 'mysql2/promise';

export function createPool(env = process.env) {
  return mysql.createPool({
    host: env.TRVP_MYSQL_HOST ?? '127.0.0.1',
    port: Number(env.TRVP_MYSQL_PORT ?? 3306),
    database: env.TRVP_MYSQL_DATABASE ?? 'trvp_012',
    user: env.TRVP_MYSQL_USER ?? 'trvp012_app',
    password: env.TRVP_MYSQL_PASSWORD ?? '',
    charset: 'utf8mb4',
    connectionLimit: 5,
    connectTimeout: 5000,
  });
}

export async function rows(connection, statement, params = []) {
  const [result] = await connection.execute(statement, params);
  return result;
}

export async function atomic(pool, operation) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    // Все изменения проходят через одну блокировку, включая выбор свободного места.
    const [settings] = await rows(connection,
      'SELECT client_limit FROM settings WHERE id = 1 FOR UPDATE');
    if (!settings) throw new Error('В MySQL не загружены начальные настройки.');
    const result = await operation(connection, settings);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}
