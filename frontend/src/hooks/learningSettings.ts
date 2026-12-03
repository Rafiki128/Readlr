import { defaultMiloAppearance, isMiloFur, isMiloScarf, type MiloAppearance } from "./miloAppearance.ts";
export interface LearningSettings extends MiloAppearance {
  narration_mode: "full" | "concise";
  sound_volume: number; voice_feedback: boolean; daily_reminders: boolean; achievement_alerts: boolean;
}
const defaults: LearningSettings = {...defaultMiloAppearance,narration_mode:"concise",sound_volume:80,voice_feedback:true,daily_reminders:true,achievement_alerts:true};
let current = {...defaults};
const listeners = new Set<() => void>();
export function subscribeLearningSettings(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export const getLearningSettings = () => current;
export function updateLearningSettings(value: Partial<LearningSettings>) {
  current = {...current,
    milo_fur: isMiloFur(value.milo_fur) ? value.milo_fur : current.milo_fur,
    milo_scarf: isMiloScarf(value.milo_scarf) ? value.milo_scarf : current.milo_scarf,
    narration_mode: value.narration_mode === "full" || value.narration_mode === "concise" ? value.narration_mode : current.narration_mode,
    sound_volume: typeof value.sound_volume === "number" && Number.isFinite(value.sound_volume) ? Math.max(0,Math.min(100,value.sound_volume)) : current.sound_volume,
    ...Object.fromEntries(["voice_feedback","daily_reminders","achievement_alerts"].filter(key=>typeof value[key as keyof LearningSettings]==="boolean").map(key=>[key,value[key as keyof LearningSettings]])),
  };
  listeners.forEach(listener => listener());
}
export function resetLearningSettings() {
  current={...defaults};
  listeners.forEach(listener => listener());
}
export const learningVolume = () => current.sound_volume / 100;
