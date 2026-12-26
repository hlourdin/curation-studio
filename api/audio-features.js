import { fetchReccoBeatsAudioFeatures, sanitizeTrackIds } from './_lib/audio-features.js';
import { requireCurator, sendError } from './_lib/supabase.js';

const MAX_TRACK_IDS_PER_REQUEST = 500;

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'METHOD_NOT_ALLOWED' });
  }

  try {
    await requireCurator(req);

    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    if (!Array.isArray(body.trackIds)) {
      return res.status(400).json({ error: 'INVALID_TRACK_IDS' });
    }

    const trackIds = sanitizeTrackIds(body.trackIds);
    if (trackIds.length > MAX_TRACK_IDS_PER_REQUEST) {
      return res.status(400).json({ error: 'TOO_MANY_TRACK_IDS' });
    }

    const result = await fetchReccoBeatsAudioFeatures(trackIds);
    if (result.requested > 0 && result.matched === 0 && result.failedBatches > 0) {
      return res.status(502).json({
        error: result.errors[0] || 'AUDIO_FEATURES_UPSTREAM_FAILED',
        ...result
      });
    }

    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json(result);
  } catch (error) {
    return sendError(res, error);
  }
}
