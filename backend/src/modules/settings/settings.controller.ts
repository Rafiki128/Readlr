/**
 * Settings Controller
 * HTTP request handlers for learner settings
 */

import { Request, Response } from 'express';
import { getOrCreateSettings, updateSettings } from './settings.service.js';
import { MILO_FUR_COLORS, MILO_SCARF_COLORS, type UpdateSettingsRequest } from './settings.types.js';

// Only English is available in this version; Filipino is shown in Settings as coming later.
const ALLOWED_LANGUAGES = ['English'];

/**
 * GET /api/settings/me
 * Get the authenticated learner's settings (created with defaults if missing)
 */
export async function handleGetMySettings(req: Request, res: Response) {
  try {
    const userId = (req as any).userId;
    const settings = await getOrCreateSettings(userId);
    return res.json({ success: true, settings });
  } catch (error) {
    console.error('Error fetching settings:', error);
    res.status(500).json({ error: 'Failed to fetch settings' });
  }
}

/**
 * PUT /api/settings/me
 * Update the authenticated learner's settings
 */
export async function handleUpdateMySettings(req: Request, res: Response) {
  try {
    const userId = (req as any).userId;
    const body = req.body as UpdateSettingsRequest;
    const updates: UpdateSettingsRequest = {};

    if (body.milo_fur !== undefined) {
      if (!MILO_FUR_COLORS.includes(body.milo_fur)) {
        return res.status(400).json({ error: 'Choose a supported Milo fur color' });
      }
      updates.milo_fur = body.milo_fur;
    }

    if (body.milo_scarf !== undefined) {
      if (!MILO_SCARF_COLORS.includes(body.milo_scarf)) {
        return res.status(400).json({ error: 'Choose a supported Milo scarf color' });
      }
      updates.milo_scarf = body.milo_scarf;
    }

    if (body.milo_voice !== undefined) {
      if (body.milo_voice !== 'milo' && body.milo_voice !== 'classic') {
        return res.status(400).json({ error: 'milo_voice must be milo or classic' });
      }
      updates.milo_voice = body.milo_voice;
    }

    if (body.narration_mode !== undefined) {
      if (body.narration_mode !== 'full' && body.narration_mode !== 'concise') {
        return res.status(400).json({ error: 'narration_mode must be full or concise' });
      }
      updates.narration_mode = body.narration_mode;
    }

    if (body.sound_volume !== undefined) {
      const volume = Number(body.sound_volume);
      if (!Number.isInteger(volume) || volume < 0 || volume > 100) {
        return res.status(400).json({ error: 'sound_volume must be an integer between 0 and 100' });
      }
      updates.sound_volume = volume;
    }

    for (const key of ['voice_feedback', 'daily_reminders', 'achievement_alerts', 'dark_mode'] as const) {
      if (body[key] !== undefined) {
        if (typeof body[key] !== 'boolean') {
          return res.status(400).json({ error: `${key} must be a boolean` });
        }
        updates[key] = body[key];
      }
    }

    if (body.language !== undefined) {
      if (!ALLOWED_LANGUAGES.includes(body.language)) {
        return res.status(400).json({ error: `language must be one of: ${ALLOWED_LANGUAGES.join(', ')}` });
      }
      updates.language = body.language;
    }

    const settings = await updateSettings(userId, updates);
    return res.json({ success: true, settings });
  } catch (error) {
    console.error('Error updating settings:', error);
    res.status(500).json({ error: 'Failed to update settings' });
  }
}
