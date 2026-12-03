import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { defaultMiloAppearance, isMiloFur, isMiloScarf, miloFur, miloScarves } from "../src/hooks/miloAppearance.ts";
import { getLearningSettings, resetLearningSettings, subscribeLearningSettings, updateLearningSettings } from "../src/hooks/learningSettings.ts";
import { MILO_FUR_COLORS, MILO_SCARF_COLORS } from "../../backend/src/modules/settings/settings.types.ts";

test("each color group accepts only its own named palettes", () => {
  assert.ok(Object.keys(miloFur).every(isMiloFur));
  assert.ok(Object.keys(miloScarves).every(isMiloScarf));
  for (const invalid of ["constructor", "__proto__", "#ff0000", null, {}, 1]) {
    assert.equal(isMiloFur(invalid), false);
    assert.equal(isMiloScarf(invalid), false);
  }
  assert.equal(isMiloFur("mint"), false);
  assert.equal(isMiloScarf("purple"), false);
});

test("every picker option is accepted by the API and the expanded database constraints", () => {
  const sql = readFileSync(new URL("../../backend/supabase/migrations/202612030002_expand_milo_colors.sql", import.meta.url), "utf8");
  for (const [key, colors, palette] of [
    ["milo_fur", MILO_FUR_COLORS, miloFur],
    ["milo_scarf", MILO_SCARF_COLORS, miloScarves],
  ] as const) {
    const constraint = sql.match(new RegExp(`${key} in \\(([^)]+)\\)`));
    assert.ok(constraint);
    assert.deepEqual(Object.keys(palette), [...colors]);
    assert.deepEqual([...constraint[1].matchAll(/'([^']+)'/g)].map(match => match[1]), [...colors]);
  }
});

test("saved colors update independently, notify mounted companions and reset between learners", () => {
  const seen: string[] = [];
  const unsubscribe = subscribeLearningSettings(() => {
    const { milo_fur, milo_scarf } = getLearningSettings();
    seen.push(`${milo_fur}/${milo_scarf}`);
  });
  resetLearningSettings();
  updateLearningSettings({ milo_fur: "blue" });
  updateLearningSettings({ milo_scarf: "gold" });
  updateLearningSettings({ sound_volume: 40 });
  assert.equal(getLearningSettings().milo_fur, "blue");
  assert.equal(getLearningSettings().milo_scarf, "gold");
  resetLearningSettings();
  assert.equal(getLearningSettings().milo_fur, defaultMiloAppearance.milo_fur);
  assert.equal(getLearningSettings().milo_scarf, defaultMiloAppearance.milo_scarf);
  unsubscribe();
  assert.deepEqual(seen, ["purple/mint", "blue/mint", "blue/gold", "blue/gold", "purple/mint"]);
});
