/**
 * Settings Module Types
 */

export const MILO_FUR_COLORS = ['purple', 'blue', 'green', 'pink', 'orange', 'red', 'teal', 'brown'] as const;
export const MILO_SCARF_COLORS = ['mint', 'coral', 'gold', 'sky', 'red', 'lilac', 'green', 'navy'] as const;
export type MiloFur = typeof MILO_FUR_COLORS[number];
export type MiloScarf = typeof MILO_SCARF_COLORS[number];

export interface SettingsResponse {
  milo_fur: MiloFur;
  milo_scarf: MiloScarf;
  milo_voice: 'milo' | 'classic';
  narration_mode: 'full' | 'concise';
  sound_volume: number;
  voice_feedback: boolean;
  daily_reminders: boolean;
  achievement_alerts: boolean;
  dark_mode: boolean;
  language: string;
}

export interface UpdateSettingsRequest {
  milo_fur?: MiloFur;
  milo_scarf?: MiloScarf;
  milo_voice?: 'milo' | 'classic';
  narration_mode?: 'full' | 'concise';
  sound_volume?: number;
  voice_feedback?: boolean;
  daily_reminders?: boolean;
  achievement_alerts?: boolean;
  dark_mode?: boolean;
  language?: string;
}
