// back/src/routes/monitoring.routes.ts
import { Router } from 'express';
import { authMiddleware } from '../middleware/auth.middleware';
import { DatabaseServiceFactory } from '../services/DatabaseServiceFactory';
import { parseLimit } from '../utils/validation';

const router = Router();

// Aplicar middleware a todas las rutas para asegurar que el usuario esté autenticado
router.use(authMiddleware);

// GET /api/monitoring/resources
router.get('/resources', async (req, res) => {
  try {
    const session = req.dbSession!;
    const service = DatabaseServiceFactory.create(session);
    const data = await service.getResourceMetrics();
    
    res.json({ 
      success: true, 
      data 
    });
  } catch (error) {
    console.error('Error getting resources:', error);
    res.status(500).json({ 
      success: false, 
      error: (error as Error).message 
    });
  }
});

// GET /api/monitoring/queries/top?limit=5
router.get('/queries/top', async (req, res) => {
  try {
    const session = req.dbSession!;
    const limit = parseLimit(req.query.limit);
    
    const service = DatabaseServiceFactory.create(session);
    const data = await service.getTopQueries(limit);
    
    res.json({ 
      success: true, 
      data 
    });
  } catch (error) {
    console.error('Error getting top queries:', error);
    res.status(500).json({ 
      success: false, 
      error: (error as Error).message 
    });
  }
});

// GET /api/monitoring/backup/last
router.get('/backup/last', async (req, res) => {
  try {
    const session = req.dbSession!;
    const service = DatabaseServiceFactory.create(session);
    
    const data = await service.getLastBackup();
    
    res.json({ 
      success: true, 
      data 
    });
  } catch (error) {
    console.error('Error getting backup info:', error);
    res.status(500).json({ 
      success: false, 
      error: (error as Error).message 
    });
  }
});

// GET /api/monitoring/objects/invalid
router.get('/objects/invalid', async (req, res) => {
  try {
    const session = req.dbSession!;
    const service = DatabaseServiceFactory.create(session);
    
    const data = await service.getInvalidObjects();
    
    res.json({ 
      success: true, 
      data 
    });
  } catch (error) {
    console.error('Error getting invalid objects:', error);
    res.status(500).json({ 
      success: false, 
      error: (error as Error).message 
    });
  }
});

// GET /api/monitoring/connections
router.get('/connections', async (req, res) => {
  try {
    const session = req.dbSession!;
    const service = DatabaseServiceFactory.create(session);
    
    const data = await service.getActiveConnections();
    
    res.json({ 
      success: true, 
      data 
    });
  } catch (error) {
    console.error('Error getting connections:', error);
    res.status(500).json({ 
      success: false, 
      error: (error as Error).message 
    });
  }
});

export default router;