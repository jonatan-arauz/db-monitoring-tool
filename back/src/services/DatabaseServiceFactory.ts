// back/src/services/DatabaseServiceFactory.ts
import type { SessionData } from '../types/connection.types';
import type { IDatabaseService } from './interfaces/IDatabaseService';
import { SQLServerService } from './SQLServerService';
import { OracleService } from './OracleService';
import { DemoService } from './DemoService';

// Devuelve la implementación (Strategy) que corresponde al motor de la sesión
export class DatabaseServiceFactory {
  static create(session: SessionData): IDatabaseService {
    switch (session.dbType) {
      case 'sqlserver':
        return new SQLServerService(session.pool);
      case 'oracle':
        return new OracleService(session.pool);
      case 'demo':
        return new DemoService(session.createdAt);
      default:
        throw new Error(`Motor no soportado: ${(session as SessionData).dbType}`);
    }
  }
}
