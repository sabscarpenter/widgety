import { Injectable, OnModuleDestroy } from '@nestjs/common';
import pg from 'pg';

/**
 * Accesso al database dell'app (database "widgety") con SQL normale.
 * Si inietta nei servizi che ne hanno bisogno: `constructor(private db: DatabaseService)`.
 *
 * Esempio:
 *   const { rows } = await this.db.query<{ id: string }>(
 *     'SELECT id FROM plugins WHERE enabled = $1', [true]);
 *
 * Usare sempre i parametri $1, $2... e mai concatenare valori nella stringa SQL
 * (protegge dalla SQL injection).
 */
@Injectable()
export class DatabaseService implements OnModuleDestroy {
  /** Pool di connessioni: riusa le connessioni invece di aprirne una per query. */
  private readonly pool: pg.Pool;

  constructor() {
    const connectionString = process.env['DATABASE_URL'];
    if (!connectionString) {
      throw new Error('DATABASE_URL is not set');
    }
    this.pool = new pg.Pool({ connectionString });
  }

  query<R extends pg.QueryResultRow = pg.QueryResultRow>(
    sql: string,
    params: unknown[] = [],
  ): Promise<pg.QueryResult<R>> {
    return this.pool.query<R>(sql, params);
  }

  /** Esegue più query nella stessa transazione: o vanno tutte a buon fine o nessuna. */
  async transaction<T>(work: (client: pg.PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async onModuleDestroy() {
    await this.pool.end();
  }
}
