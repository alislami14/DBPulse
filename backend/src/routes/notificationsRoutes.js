import { Router } from 'express';
import { requireAuth } from '../middleware/authMiddleware.js';
import { supabaseAdmin } from '../config/supabase.js';

const router = Router();
router.use(requireAuth);

router.get('/', async (req, res, next) => {
  try {
    const unreadOnly = req.query.unread === 'true';
    let query = supabaseAdmin
      .from('notifications')
      .select('*, projects(project_name)')
      .eq('owner_id', req.user.id)
      .order('created_at', { ascending: false })
      .limit(100);

    if (unreadOnly) query = query.eq('is_read', false);

    const [{ data, error }, { count: unreadCount }] = await Promise.all([
      query,
      supabaseAdmin
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('owner_id', req.user.id)
        .eq('is_read', false),
    ]);

    if (error) throw error;
    return res.json({ rows: data || [], unreadCount: unreadCount || 0 });
  } catch (err) {
    return next(err);
  }
});

router.put('/read-all', async (req, res, next) => {
  try {
    await supabaseAdmin
      .from('notifications')
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq('owner_id', req.user.id)
      .eq('is_read', false);
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

router.put('/:id/read', async (req, res, next) => {
  try {
    await supabaseAdmin
      .from('notifications')
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq('id', req.params.id)
      .eq('owner_id', req.user.id);
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

export default router;
