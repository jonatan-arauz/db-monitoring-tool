// back/src/middleware/auth.middleware.ts
import { Request, Response, NextFunction } from 'express';
import ConnectionManager from '../services/ConnectionManager';

// Middleware para autenticar solicitudes usando el token de sesión 
// Cada solicitud debe incluir el token en el header 'x-db-token' que es un token unico por sesion
export const authMiddleware = (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  const token = req.headers['x-db-token'] as string;

  if (!token) {
    return res.status(401).json({
      success: false,
      error: 'Token de sesión requerido'
    });
  }

  const session = ConnectionManager.getSession(token);

  if (!session) {
    return res.status(401).json({
      success: false,
      error: 'Sesión inválida o expirada'
    });
  }

  // Agregar la sesión al request para usarla en las rutas
  req.dbSession = session;
  next();
};