export const miloFur = {
  purple: { label: "Purple", light: "#b896ff", swatch: "#8b4ff0", shade: "#6430b7", bodyLight: "#a576f5", bodyShade: "#7138c5", highlight: "#cda6ff", tuft: "#dbc9f5", brow: "#653396", paw: "#cfb9eb", claw: "#9770c4" },
  blue: { label: "Blue", light: "#91d8ff", swatch: "#3989df", shade: "#2452a0", bodyLight: "#69b6ec", bodyShade: "#2b62b6", highlight: "#abe2ff", tuft: "#c2eaff", brow: "#274b85", paw: "#c0daf2", claw: "#5c8dbc" },
  green: { label: "Green", light: "#9fe6ae", swatch: "#38996b", shade: "#22614d", bodyLight: "#76ce94", bodyShade: "#2b7457", highlight: "#abe8ba", tuft: "#cdf4d5", brow: "#225840", paw: "#b9dfbd", claw: "#5d9a72" },
  pink: { label: "Pink", light: "#ffc0df", swatch: "#d25795", shade: "#91386d", bodyLight: "#ed92bf", bodyShade: "#ac467f", highlight: "#ffc4de", tuft: "#ffe1ee", brow: "#81365e", paw: "#f3c2d9", claw: "#b96690" },
  orange: { label: "Orange", light: "#ffd392", swatch: "#ed963e", shade: "#ab541c", bodyLight: "#ffb65f", bodyShade: "#bc6327", highlight: "#ffdcab", tuft: "#ffe9c9", brow: "#843c24", paw: "#f4c397", claw: "#b97c50" },
  red: { label: "Red", light: "#ffaca4", swatch: "#df5b56", shade: "#992d3a", bodyLight: "#f48678", bodyShade: "#ac3945", highlight: "#ffb9ab", tuft: "#ffd7c4", brow: "#81323e", paw: "#f1b3ad", claw: "#bd6b70" },
  teal: { label: "Teal", light: "#91ede5", swatch: "#289d98", shade: "#1a5f71", bodyLight: "#59cbbf", bodyShade: "#227577", highlight: "#a1f1e3", tuft: "#c5f5eb", brow: "#215d64", paw: "#a9ded7", claw: "#55928e" },
  brown: { label: "Brown", light: "#dcb49c", swatch: "#a56e54", shade: "#714330", bodyLight: "#c38f71", bodyShade: "#835039", highlight: "#e2bda1", tuft: "#edd1ba", brow: "#653d34", paw: "#dbaf98", claw: "#996f61" },
};

export const miloScarves = {
  mint: { label: "Mint", swatch: "#2dd4af", shade: "#0b9e89", knot: "#9df5cf" },
  coral: { label: "Coral", swatch: "#f27461", shade: "#be433d", knot: "#ffb49b" },
  gold: { label: "Gold", swatch: "#ffcf59", shade: "#ca851f", knot: "#ffec9a" },
  sky: { label: "Sky", swatch: "#63cefa", shade: "#2885ba", knot: "#b7eeff" },
  red: { label: "Red", swatch: "#e55763", shade: "#a7324c", knot: "#ffadb1" },
  lilac: { label: "Lilac", swatch: "#bc9aed", shade: "#8057ba", knot: "#e6d3ff" },
  green: { label: "Green", swatch: "#8cc665", shade: "#498a41", knot: "#c9eb9d" },
  navy: { label: "Navy", swatch: "#34539a", shade: "#213475", knot: "#839bdb" },
};

export type MiloFur = keyof typeof miloFur;
export type MiloScarf = keyof typeof miloScarves;
export interface MiloAppearance { milo_fur: MiloFur; milo_scarf: MiloScarf }

export const defaultMiloAppearance: MiloAppearance = { milo_fur: "purple", milo_scarf: "mint" };
export const isMiloFur = (value: unknown): value is MiloFur =>
  typeof value === "string" && Object.prototype.hasOwnProperty.call(miloFur, value);
export const isMiloScarf = (value: unknown): value is MiloScarf =>
  typeof value === "string" && Object.prototype.hasOwnProperty.call(miloScarves, value);
