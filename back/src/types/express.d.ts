// back/src/types/express.d.ts
import type { SessionData } from './connection.types';

declare global {
  namespace Express {
    interface Request {
      dbSession?: SessionData;
    }
  }
}

export {};
