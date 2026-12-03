import { useId, useState } from "react";
import { Check, Palette, RotateCcw } from "lucide-react";
import { CharacterCompanion } from "./CharacterCompanion";
import { defaultMiloAppearance, miloFur, miloScarves, type MiloAppearance } from "../../hooks/miloAppearance";

function Swatches<K extends string>({ label, options, value, onChange, disabled }: {
  label: string;
  options: Record<K, { label: string; swatch: string }>;
  value: K;
  onChange: (value: K) => void;
  disabled: boolean;
}) {
  const group = useId();
  return <fieldset className="milo-picker__colors" disabled={disabled}>
    <legend>{label}</legend>
    <div className="milo-picker__swatches">
      {(Object.keys(options) as K[]).map(key => <label key={key} className="milo-picker__choice">
        <input type="radio" name={group} value={key} checked={value === key} onChange={() => onChange(key)} />
        <span className="milo-picker__swatch" style={{ backgroundColor: options[key].swatch }}>
          {value === key && <Check size={17} aria-hidden="true" />}
        </span>
        <span>{options[key].label}</span>
      </label>)}
    </div>
  </fieldset>;
}

export function MiloAppearancePicker({ saved, disabled, onSave }: {
  saved: MiloAppearance;
  disabled: boolean;
  onSave: (appearance: MiloAppearance) => Promise<void>;
}) {
  const [draft, setDraft] = useState<MiloAppearance>(saved);
  const dirty = draft.milo_fur !== saved.milo_fur || draft.milo_scarf !== saved.milo_scarf;
  const isDefault = draft.milo_fur === defaultMiloAppearance.milo_fur && draft.milo_scarf === defaultMiloAppearance.milo_scarf;
  return <section className="milo-picker settings-card" aria-labelledby="milo-appearance-title">
    <h2 id="milo-appearance-title" className="settings-section-heading"><Palette size={20} aria-hidden="true" /> Customize Milo</h2>
    <div className="milo-picker__layout">
      <div className="milo-picker__preview"><CharacterCompanion state="idle" size={164} appearance={draft} /></div>
      <div className="milo-picker__controls">
        <Swatches label="Milo's color" options={miloFur} value={draft.milo_fur}
          onChange={milo_fur => setDraft(previous => ({...previous, milo_fur}))} disabled={disabled} />
        <Swatches label="Scarf color" options={miloScarves} value={draft.milo_scarf}
          onChange={milo_scarf => setDraft(previous => ({...previous, milo_scarf}))} disabled={disabled} />
        <div className="milo-picker__actions">
          <button type="button" className="settings-primary" disabled={disabled || !dirty} onClick={() => void onSave(draft)}>
            <Check size={18} aria-hidden="true" /> Save colors
          </button>
          <button type="button" className="settings-secondary" disabled={disabled || isDefault} onClick={() => setDraft(defaultMiloAppearance)}>
            <RotateCcw size={17} aria-hidden="true" /> Reset
          </button>
        </div>
      </div>
    </div>
  </section>;
}
