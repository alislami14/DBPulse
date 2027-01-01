import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireNonDemo } from '../middleware/authMiddleware.js';
import { validateBody } from '../middleware/validate.js';
import {
  listExplorerTables,
  previewTableRows,
  saveExplorerCredential,
} from '../services/tableExplorerService.js';

const router = Router();
router.use(requireAuth);

const credentialSchema = z.object({
  explorerKey: z.string().trim().max(2048).optional().or(z.literal('')),
});

router.get('/:projectId/tables', async (req, res, next) => {
  try {
    const data = await listExplorerTables(req.user.id, req.params.projectId, { userRole: req.user.role });
    return res.json(data);
  } catch (err) {
    return next(err);
  }
});

router.get('/:projectId/tables/:tableName/rows', async (req, res, next) => {
  try {
    const data = await previewTableRows(req.user.id, req.params.projectId, {
      tableName: req.params.tableName,
      limit: Number(req.query.limit || 20),
      offset: Number(req.query.offset || 0),
      orderBy: String(req.query.orderBy || ''),
      orderDir: String(req.query.orderDir || 'desc'),
      userRole: req.user.role,
    });
    return res.json(data);
  } catch (err) {
    return next(err);
  }
});

router.put(
  '/:projectId/credential',
  requireNonDemo('Menyimpan kunci Table Explorer dinonaktifkan di akun Demo demi keamanan. Daftar akun pribadi gratis untuk fitur ini.'),
  validateBody(credentialSchema),
  async (req, res, next) => {
    try {
      const result = await saveExplorerCredential(
        req.user.id,
        req.params.projectId,
        req.validatedBody.explorerKey || '',
        { userRole: req.user.role }
      );
      return res.json(result);
    } catch (err) {
      return next(err);
    }
  }
);

export default router;
