import { Global, Module } from '@nestjs/common';
import { DatabaseService } from './database.service.js';

/** Modulo globale: DatabaseService è disponibile in tutta l'app senza reimportarlo. */
@Global()
@Module({
  providers: [DatabaseService],
  exports: [DatabaseService],
})
export class DatabaseModule {}
