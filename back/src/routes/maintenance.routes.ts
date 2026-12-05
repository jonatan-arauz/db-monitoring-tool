// back/src/routes/maintenance.routes.ts
import { Router } from 'express';
import { authMiddleware } from '../middleware/auth.middleware';
import { DatabaseServiceFactory } from '../services/DatabaseServiceFactory';

const router = Router();

// Aplicar middleware
router.use(authMiddleware);

// POST /api/maintenance/statistics/update
router.post('/statistics/update', async (req, res) => {
  try {
    const session = req.dbSession!;
    const service = DatabaseServiceFactory.create(session);
    
    const result = await service.updateStatistics();

    // Si el motor rechazó la operación se responde 500 con el motivo, para que
    // el frontend lo muestre (antes llegaba un 200 sin mensaje: "Error 200")
    if (!result.success) {
      console.error('Error updating statistics:', result.message);
      return res.status(500).json({ success: false, error: result.message });
    }
    res.json({ success: true, message: result.message });
  } catch (error) {
    console.error('Error updating statistics:', error);
    res.status(500).json({ 
      success: false, 
      error: (error as Error).message 
    });
  }
});

export default router;