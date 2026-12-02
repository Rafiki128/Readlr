import { motion, AnimatePresence } from "motion/react";
import { Volume2, Bell, Moon, Globe, User, Shield, ChevronRight, X, Lock, Check, Download } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "../../modules/auth/auth.context";
import { useFrames } from "../hooks/useFrames";
import { getLearningSettings, updateLearningSettings } from "../../hooks/learningSettings";
import type { MiloVoice } from "../../hooks/miloVoice";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "./ui/select";
import "./settings.css";
import { applyDarkMode } from "../hooks/useDarkMode";
import { AvatarFrame } from "./AvatarFrame";
import { BackgroundMusicToggle } from "./BackgroundMusicToggle";
import { toast as notify } from "sonner";
import { GrownUpConfirm } from "./GrownUpConfirm";
import { ReadingWorldBackdrop } from "./ReadingWorldBackdrop";

const AVATAR_OPTIONS = [
  "🦊", "🐻", "🐼", "🐨", "🦁", "🐯",
  "🐸", "🐧", "🦋", "🐝", "🦄", "🐙",
  "🐳", "🦕", "🐢", "🐬",
];

// Settings messages replace one another and always offer an explicit close button.
const toast = {
  success: (message: string, options?: Parameters<typeof notify.success>[1]) =>
    notify.success(message, { id: "settings-feedback", closeButton: true, duration: 3500, ...options }),
  error: (message: string, options?: Parameters<typeof notify.error>[1]) =>
    notify.error(message, { id: "settings-feedback", closeButton: true, duration: 7000, ...options }),
};

interface SettingsProps {
  onNavigate?: (screen: string) => void;
  onAvatarUpdate?: (avatar: string) => void;
  onBookDownloads?: () => void;
}

interface SettingsPayload {
  milo_voice: MiloVoice;
  narration_mode: "full" | "concise";
  sound_volume: number;
  voice_feedback: boolean;
  daily_reminders: boolean;
  achievement_alerts: boolean;
  dark_mode: boolean;
  language: string;
}

function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      role="switch"
      aria-label={label}
      disabled={disabled}
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative w-11 h-6 rounded-full transition-colors ${
        checked ? "bg-[#4F46E5]" : "bg-[var(--track)]"
      }`}
    >
      <span
        className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${
          checked ? "translate-x-5" : ""
        }`}
      />
    </button>
  );
}

function Row({title, description, children}: {title:string; description?:string; children:React.ReactNode}) {
  return <div className="flex items-center justify-between gap-4 py-3.5">
    <div className="min-w-0"><p className="text-[var(--ink)]">{title}</p>{description&&<p className="text-xs text-[var(--ink-muted)] mt-0.5">{description}</p>}</div>
    <div className="flex-shrink-0">{children}</div>
  </div>;
}

export function Settings({ onNavigate, onAvatarUpdate, onBookDownloads }: SettingsProps) {
  const { token, logout } = useAuth();
  const API_URL = import.meta.env.VITE_API_URL || "http://localhost:3000/api";
  const { frames, equipFrame, equippedAssetKey } = useFrames();

  const [volume, setVolume] = useState(()=>getLearningSettings().sound_volume);
  const [miloVoice, setMiloVoice] = useState(()=>getLearningSettings().milo_voice);
  const [narrationMode, setNarrationMode] = useState(()=>getLearningSettings().narration_mode);
  const [voiceFeedback, setVoiceFeedback] = useState(()=>getLearningSettings().voice_feedback);
  const [notifications, setNotifications] = useState(()=>getLearningSettings().daily_reminders);
  const [achievementAlerts, setAchievementAlerts] = useState(()=>getLearningSettings().achievement_alerts);
  const [savingPreference, setSavingPreference] = useState(false);
  const [volumePending, setVolumePending] = useState(false);
  const savingPreferenceRef = useRef(false);
  const savedVolume = useRef(getLearningSettings().sound_volume);
  const [darkMode, setDarkMode] = useState(false);
  const [language, setLanguage] = useState("English");
  const [isLoadingSettings, setIsLoadingSettings] = useState(true);
  const [showAvatarPicker, setShowAvatarPicker] = useState(false);
  const [currentAvatar, setCurrentAvatar] = useState("🦊");
  const [isSaving, setIsSaving] = useState(false);
  const [pendingAvatar, setPendingAvatar] = useState("");
  const [showAvatarConfirm, setShowAvatarConfirm] = useState(false);
  const [deleteStep, setDeleteStep] = useState<"closed" | "ask" | "confirm">("closed");
  const [deleteText, setDeleteText] = useState("");
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);
  const [learnerId, setLearnerId] = useState<number | null>(null);

  const volumeSaveTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const fetchSettings = async () => {
      if (!token) {
        setIsLoadingSettings(false);
        return;
      }
      try {
        const [settingsRes, learnerRes] = await Promise.all([
          fetch(`${API_URL}/settings/me`, { headers: { Authorization: `Bearer ${token}` } }),
          fetch(`${API_URL}/learner/me`, { headers: { Authorization: `Bearer ${token}` } }),
        ]);
        if (settingsRes.ok) {
          const data = await settingsRes.json();
          updateLearningSettings(data.settings);
          setMiloVoice(getLearningSettings().milo_voice);
          setNarrationMode(getLearningSettings().narration_mode);
          setVolume(data.settings.sound_volume);
          savedVolume.current = data.settings.sound_volume;
          setVoiceFeedback(data.settings.voice_feedback);
          setNotifications(data.settings.daily_reminders);
          setAchievementAlerts(data.settings.achievement_alerts);
          setDarkMode(data.settings.dark_mode);
          // English is the only available language; older accounts saved as Filipino still show English.
          setLanguage("English");
        } else toast.error("Settings could not load", { description: "Your saved preferences are unavailable. Please try again later." });
        if (learnerRes.ok) {
          const data = await learnerRes.json();
          setCurrentAvatar(data.learner.avatar);
          setLearnerId(data.learner.id);
        }
      } catch (err) {
        console.error("Failed to fetch settings:", err);
        toast.error("Settings could not load", { description: "Check your connection and try again." });
      } finally {
        setIsLoadingSettings(false);
      }
    };
    fetchSettings();
  }, [token]);

  const saveSettings = async (updates: Partial<SettingsPayload>): Promise<boolean> => {
    if (!token) return false;
    savingPreferenceRef.current = true;
    setSavingPreference(true);
    try {
      const response = await fetch(`${API_URL}/settings/me`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(updates),
      });
      if (response.ok) updateLearningSettings(updates);
      return response.ok;
    } catch {
      return false;
    } finally {
      savingPreferenceRef.current = false;
      setSavingPreference(false);
    }
  };

  const handleVolumeChange = (value: number) => {
    if (savingPreferenceRef.current) return;
    setVolume(value);
    setVolumePending(true);
    if (volumeSaveTimeout.current) clearTimeout(volumeSaveTimeout.current);
    volumeSaveTimeout.current = setTimeout(async () => {
      volumeSaveTimeout.current = null;
      setVolumePending(false);
      const ok = await saveSettings({ sound_volume: value });
      if (ok) {
        savedVolume.current = value;
        toast.success("Volume saved", { description: value === 0 ? "Sound muted" : `Volume set to ${value}%` });
      } else {
        setVolume(savedVolume.current);
        toast.error("Could not save. Try again!");
      }
    }, 500);
  };

  const handleVoiceChange = async (value: MiloVoice) => {
    if (savingPreferenceRef.current || volumeSaveTimeout.current) return;
    const previous = miloVoice;
    setMiloVoice(value);
    if (await saveSettings({ milo_voice: value })) toast.success("Milo's voice saved");
    else { setMiloVoice(previous); toast.error("Could not save. Try again!"); }
  };

  const handleNarrationChange = async (value: "full" | "concise") => {
    if (savingPreferenceRef.current || volumeSaveTimeout.current) return;
    const previous = narrationMode;
    setNarrationMode(value);
    if (await saveSettings({ narration_mode: value })) toast.success("Milo's guidance updated");
    else { setNarrationMode(previous); toast.error("Could not save. Try again!"); }
  };

  const handleToggleSetting = async (
    key: keyof SettingsPayload,
    value: boolean,
    setter: (v: boolean) => void,
    label: string
  ) => {
    if (savingPreferenceRef.current || volumeSaveTimeout.current) return;
    setter(value);
    const ok = await saveSettings({ [key]: value } as Partial<SettingsPayload>);
    if (ok) {
      toast.success(`${label} ${value ? "on" : "off"}`);
    } else {
      setter(!value);
      toast.error("Could not save. Try again!");
    }
  };

  const handleLanguageChange = async (value: string) => {
    const previous = language;
    setLanguage(value);
    const ok = await saveSettings({ language: value });
    if (ok) {
      toast.success("Language updated!", { description: value });
    } else {
      setLanguage(previous);
      toast.error("Could not save. Try again!");
    }
  };

  const closeDelete = () => {
    setDeleteStep("closed");
    setDeleteText("");
    setDeletePassword("");
    setDeleteError("");
  };

  const handleConfirmDeleteData = async () => {
    setIsDeleting(true);
    setDeleteError("");
    try {
      const response = await fetch(`${API_URL}/auth/me`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ confirmation: deleteText, password: deletePassword }),
      });
      if (response.ok) {
        closeDelete();
        toast.success("Account deleted", {
          description: "All reading progress has been removed.",
        });
        await logout({ learnerId, accountDeleted: true });
      } else {
        const data = await response.json().catch(() => ({}));
        setDeletePassword("");
        setDeleteError(data.message || "Could not delete the account. Try again.");
      }
    } catch {
      setDeleteError("Something went wrong. Check your connection and try again.");
    } finally {
      setIsDeleting(false);
    }
  };

  const handlePickAvatar = (emoji: string) => {
    if (emoji === currentAvatar) {
      setShowAvatarPicker(false);
      return;
    }
    setPendingAvatar(emoji);
    setShowAvatarPicker(false);
    setShowAvatarConfirm(true);
  };

  const handleConfirmAvatar = async () => {
    setIsSaving(true);
    try {
      const response = await fetch(`${API_URL}/learner/me`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ avatar: pendingAvatar }),
      });
      if (response.ok) {
        setCurrentAvatar(pendingAvatar);
        onAvatarUpdate?.(pendingAvatar);
        toast.success("Avatar updated!", {
          description: `Looking good ${pendingAvatar}`,
        });
      } else {
        toast.error("Could not save. Try again!");
      }
    } catch {
      toast.error("Something went wrong!");
    } finally {
      setIsSaving(false);
      setShowAvatarConfirm(false);
    }
  };

  const handleCancelAvatar = () => {
    setPendingAvatar("");
    setShowAvatarConfirm(false);
  };

  const handleSelectFrame = async (frameId: number, name: string) => {
    const ok = await equipFrame(frameId);
    if (ok) {
      toast.success("Frame equipped!", { description: `Wearing "${name}" now` });
    } else {
      toast.error("Could not equip that frame. Try again!");
    }
  };

  const sections: Array<{
    id: string;
    title: string;
    subtitle: string;
    icon: typeof Volume2;
    tint: string;
    color: string;
  }> = [
    { id: "audio", title: "Audio", subtitle: "Sound and voice", icon: Volume2, tint: "#EEF2FF", color: "#4F46E5" },
    { id: "notif", title: "Notifications", subtitle: "Reminders and alerts", icon: Bell, tint: "#FCE7F3", color: "#DB2777" },
    { id: "appearance", title: "Appearance", subtitle: "Visual preferences", icon: Moon, tint: "#E0E7FF", color: "#4338CA" },
    { id: "language", title: "Language", subtitle: "Interface language", icon: Globe, tint: "#D1FAE5", color: "#10B981" },
    { id: "account", title: "Account", subtitle: "Profile settings", icon: User, tint: "#FFF7ED", color: "#F59E0B" },
    { id: "privacy", title: "Privacy & Safety", subtitle: "Data and security", icon: Shield, tint: "#F2EEE6", color: "#4B5266" },
  ];

  const SectionHeader = ({ id }: { id: string }) => {
    const s = sections.find((x) => x.id === id)!;
    const Icon = s.icon;
    return (
      <div className="flex items-center gap-3 mb-5">
        <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: s.tint }}>
          <Icon className="w-5 h-5" style={{ color: s.color }} />
        </div>
        <div className="leading-tight">
          <h2 className="text-lg text-[var(--ink)]">{s.title}</h2>
          <p className="text-xs text-[var(--ink-muted)]">{s.subtitle}</p>
        </div>
      </div>
    );
  };

  if (isLoadingSettings) {
    return (
      <div className="size-full bg-[var(--paper)] flex items-center justify-center">
        <motion.div
          animate={{ scale: [1, 1.1, 1] }}
          transition={{ repeat: Infinity, duration: 1.2 }}
          className="text-5xl"
        >
          🦊
        </motion.div>
      </div>
    );
  }

  return (
    <div className="settings-page size-full relative isolate overflow-auto">
      <ReadingWorldBackdrop welcome/>
      <div className="min-h-full px-6 md:px-10 py-8">
        <div className="settings-panel max-w-3xl mx-auto">
          {/* Title */}
          <motion.div
            initial={{ y: -8, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            className="mb-8"
          >
            <p className="text-xs uppercase tracking-wider text-[var(--ink-muted)] mb-2">Preferences</p>
            <h1 className="text-4xl md:text-5xl text-[var(--ink)] tracking-tight">Settings</h1>
            <p className="text-[var(--ink-soft)] mt-2">Make Readlr feel right for you.</p>
          </motion.div>

          <div className="space-y-4">
            {onBookDownloads && <section className="bg-card rounded-lg px-6 py-2 border border-[var(--hairline)]">
              <Row title="Book downloads" description="Pictures and sounds saved in this browser">
                <button type="button" aria-label="Manage book downloads" className="inline-flex min-h-11 items-center gap-2 rounded-md border border-teal-700 px-3 text-teal-800 dark:text-teal-200" onClick={onBookDownloads}>
                  <Download size={17} aria-hidden="true" /> Manage
                </button>
              </Row>
            </section>}
            {/* Audio */}
            <motion.section
              initial={{ y: 10, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ delay: 0.05 }}
              className="bg-card rounded-2xl p-6 border border-[var(--hairline)]"
            >
              <SectionHeader id="audio" />
              <div className="divide-y divide-[var(--hairline)]">
                <div className="py-3.5">
                  <label htmlFor="milo-voice" className="block text-[var(--ink)] mb-2">Milo's voice</label>
                  <Select value={miloVoice}
                    disabled={savingPreference || volumePending || !token}
                    onValueChange={value => void handleVoiceChange(value as MiloVoice)}>
                    <SelectTrigger id="milo-voice" aria-describedby="milo-voice-note" className="settings-select">
                      <Volume2 aria-hidden="true"/><SelectValue>{miloVoice === "milo" ? "Milo - Default" : "Classic Milo"}</SelectValue>
                    </SelectTrigger>
                    <SelectContent className="settings-select-menu" sideOffset={6}>
                      <SelectItem value="milo" textValue="Milo Default" className="settings-select-option">
                        <span className="settings-option-copy"><strong>Milo <small>Default</small></strong><span>New voice coming soon</span></span>
                      </SelectItem>
                      <SelectItem value="classic" textValue="Classic Milo" className="settings-select-option">
                        <span className="settings-option-copy"><strong>Classic Milo</strong><span>The original recorded voice</span></span>
                      </SelectItem>
                    </SelectContent>
                  </Select>
                  <p id="milo-voice-note" className="text-xs text-[var(--ink-muted)] mt-2">
                    {miloVoice === "milo" ? "Milo's new voice is on its way. You'll hear Classic Milo for now." : "Keep Milo's original recorded voice."}
                    {" "}If a recording is unavailable, a computer voice will read the line.
                  </p>
                </div>
                <div className="py-3.5">
                  <label htmlFor="milo-guidance" className="block text-[var(--ink)] mb-2">Milo's guidance</label>
                  <Select value={narrationMode}
                    disabled={savingPreference || volumePending || !token}
                    onValueChange={value => void handleNarrationChange(value as "full" | "concise")}>
                    <SelectTrigger id="milo-guidance" className="settings-select">
                      <SelectValue>{narrationMode === "concise" ? "Concise" : "Full"}</SelectValue>
                    </SelectTrigger>
                    <SelectContent className="settings-select-menu" sideOffset={6}>
                      <SelectItem value="concise" textValue="Concise guidance" className="settings-select-option">
                        <span className="settings-option-copy"><strong>Concise <small>Default</small></strong><span>Short reminders during activities</span></span>
                      </SelectItem>
                      <SelectItem value="full" textValue="Full guidance" className="settings-select-option">
                        <span className="settings-option-copy"><strong>Full guidance</strong><span>Complete instructions and reminders</span></span>
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="py-3.5">
                  <div className="flex items-baseline justify-between mb-2">
                    <p className="text-[var(--ink)]">Volume</p>
                    <span className="text-sm text-[#4F46E5]">{volume}%</span>
                  </div>
                  <input
                    aria-label="Sound volume"
                    aria-valuetext={volume === 0 ? "Muted" : `${volume} percent`}
                    disabled={savingPreference || !token}
                    type="range"
                    min={0}
                    max={100}
                    value={volume}
                    onChange={(e) => handleVolumeChange(Number(e.target.value))}
                    className="w-full h-1.5 bg-[var(--paper-deep)] rounded-full appearance-none cursor-pointer accent-[#4F46E5]"
                  />
                </div>
                <Row title="Background music" description="Play music while using Readlr">
                  <BackgroundMusicToggle />
                </Row>
                <Row title="Voice feedback" description="Hear Milo celebrate completed challenges">
                  <Toggle
                    label="Voice feedback"
                    disabled={savingPreference || volumePending || !token}
                    checked={voiceFeedback}
                    onChange={(v) => handleToggleSetting("voice_feedback", v, setVoiceFeedback, "Voice feedback")}
                  />
                </Row>
              </div>
            </motion.section>

            {/* Notifications */}
            <motion.section
              initial={{ y: 10, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ delay: 0.1 }}
              className="bg-card rounded-2xl p-6 border border-[var(--hairline)]"
            >
              <SectionHeader id="notif" />
              <div className="divide-y divide-[var(--hairline)]">
                <Row title="Daily reminders" description="A reminder when you open Readlr, once a day">
                  <Toggle
                    label="Daily reminders"
                    disabled={savingPreference || volumePending || !token}
                    checked={notifications}
                    onChange={(v) => handleToggleSetting("daily_reminders", v, setNotifications, "Daily reminders")}
                  />
                </Row>
                <Row title="Achievement alerts" description="Celebrate your wins">
                  <Toggle
                    label="Achievement alerts"
                    disabled={savingPreference || volumePending || !token}
                    checked={achievementAlerts}
                    onChange={(v) => handleToggleSetting("achievement_alerts", v, setAchievementAlerts, "Achievement alerts")}
                  />
                </Row>
              </div>
            </motion.section>

            {/* Appearance */}
            <motion.section
              initial={{ y: 10, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ delay: 0.15 }}
              className="bg-card rounded-2xl p-6 border border-[var(--hairline)]"
            >
              <SectionHeader id="appearance" />
              <div className="divide-y divide-[var(--hairline)]">
                <Row title="Dark mode" description="Reduce eye strain">
                  <Toggle
                    label="Dark mode"
                    disabled={savingPreference || volumePending || !token}
                    checked={darkMode}
                    onChange={(v) =>
                      handleToggleSetting("dark_mode", v, (x) => { setDarkMode(x); applyDarkMode(x); }, "Dark mode")
                    }
                  />
                </Row>
              </div>
            </motion.section>

            {/* Language */}
            <motion.section
              initial={{ y: 10, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ delay: 0.2 }}
              className="bg-card rounded-2xl p-6 border border-[var(--hairline)]"
            >
              <SectionHeader id="language" />
              <Select value={language} onValueChange={handleLanguageChange}>
                <SelectTrigger aria-label="Interface language" className="settings-select"><Globe aria-hidden="true"/><SelectValue/></SelectTrigger>
                <SelectContent className="settings-select-menu"><SelectItem value="English">English</SelectItem><SelectItem value="Filipino" disabled>Filipino (not available in this version yet)</SelectItem></SelectContent>
              </Select>
              <p className="text-sm text-[var(--ink-muted)] mt-2">Lessons and recordings are currently available in English.</p>
            </motion.section>

            {/* Account */}
            <motion.section
              initial={{ y: 10, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ delay: 0.25 }}
              className="bg-card rounded-2xl p-6 border border-[var(--hairline)]"
            >
              <SectionHeader id="account" />
              <div className="divide-y divide-[var(--hairline)]">
                {/* Edit profile — navigates to profile page */}
                <button
                  onClick={() => onNavigate?.("profile")}
                  className="w-full py-3.5 flex items-center justify-between text-left text-[var(--ink)] hover:text-[#4F46E5] transition-colors"
                >
                  <span>Edit profile</span>
                  <ChevronRight className="w-4 h-4 text-[var(--ink-muted)]" />
                </button>

                {/* Change avatar — opens popup */}
                <button
                  onClick={() => setShowAvatarPicker(true)}
                  className="w-full py-3.5 flex items-center justify-between text-left text-[var(--ink)] hover:text-[#4F46E5] transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <span>Change avatar</span>
                    <AvatarFrame assetKey={equippedAssetKey} size={32}>
                      <span className="text-lg">{currentAvatar}</span>
                    </AvatarFrame>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[var(--ink-muted)]" />
                </button>
              </div>
            </motion.section>

            {/* Privacy */}
            <motion.section
              initial={{ y: 10, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ delay: 0.3 }}
              className="bg-card rounded-2xl p-6 border border-[var(--hairline)]"
            >
              <SectionHeader id="privacy" />
              <div className="divide-y divide-[var(--hairline)]">
                <details className="settings-data-details">
                  <summary>Your data in Readlr <ChevronRight size={16}/></summary>
                  <p>Account settings and synced lesson progress are associated with your account. My Practice attempt history is stored separately in this browser for each learner and does not currently sync across devices. Logging out removes this learner's data from this browser.</p>
                  <p>Ask a grown-up before clearing browser data or deleting an account. Clearing browser data can remove device-only practice history.</p>
                </details>
                <button
                  onClick={() => setDeleteStep("ask")}
                  className="w-full py-3.5 flex items-center justify-between text-left text-[#DC2626] hover:opacity-80 transition-opacity"
                >
                  <span>Delete account</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </motion.section>
          </div>

          <p className="mt-8 text-center text-xs text-[var(--ink-muted)]">
            Readlr v1.0.0 · Team 2526-sem2-it332-27
          </p>
        </div>
      </div>

      {/* Avatar picker popup */}
      <AnimatePresence>
        {showAvatarPicker && (
          <>
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowAvatarPicker(false)}
              className="fixed inset-0 bg-black/30 z-40"
            />

            {/* Modal */}
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 16 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className="fixed inset-0 z-50 flex items-center justify-center p-4"
            >
              <div className="bg-card rounded-2xl p-6 border border-[var(--hairline)] w-full max-w-sm shadow-xl">
                <div className="flex items-center justify-between mb-5">
                  <div>
                    <h3 className="text-lg text-[var(--ink)]">Pick your avatar!</h3>
                    <p className="text-xs text-[var(--ink-muted)] mt-0.5">Choose your favourite character</p>
                  </div>
                  <button
                    aria-label="Close avatar picker"
                    title="Close avatar picker"
                    onClick={() => setShowAvatarPicker(false)}
                    className="w-8 h-8 bg-[var(--paper)] rounded-lg flex items-center justify-center hover:bg-[var(--paper-deep)] transition-colors"
                  >
                    <X className="w-4 h-4 text-[var(--ink-soft)]" />
                  </button>
                </div>

                <div className="grid grid-cols-4 gap-3">
                  {AVATAR_OPTIONS.map((emoji) => (
                    <button
                      key={emoji}
                      aria-label={`Choose ${emoji} avatar`}
                      aria-pressed={currentAvatar === emoji}
                      onClick={() => handlePickAvatar(emoji)}
                      disabled={isSaving}
                      className={`h-14 rounded-xl text-3xl flex items-center justify-center transition-all hover:scale-110 ${
                        currentAvatar === emoji
                          ? "bg-[var(--accent-soft)] ring-2 ring-[#4F46E5]"
                          : "bg-[var(--paper)] hover:bg-[var(--paper-deep)]"
                      }`}
                    >
                      {emoji}
                    </button>
                  ))}
                </div>

                {isSaving && (
                  <p className="text-xs text-center text-[var(--ink-muted)] mt-4">Saving...</p>
                )}

                {/* Frame picker */}
                <div className="mt-5 pt-5 border-t border-[var(--hairline)]">
                  <h3 className="text-sm text-[var(--ink)] mb-3">Pick a frame!</h3>
                  <div className="grid grid-cols-5 gap-3">
                    {frames.map((frame) => (
                      <button
                        key={frame.id}
                        onClick={() => frame.unlocked && handleSelectFrame(frame.id, frame.name)}
                        disabled={!frame.unlocked}
                        title={
                          frame.unlocked
                            ? frame.name
                            : `${frame.name} — finish ${frame.unlock_stage_title ?? `Stage ${frame.unlock_stage_number}`} to unlock`
                        }
                        className={`flex flex-col items-center gap-1 ${frame.unlocked ? "cursor-pointer" : "cursor-not-allowed"}`}
                      >
                        <div className={`relative ${frame.unlocked ? "" : "opacity-40 grayscale"}`}>
                          <AvatarFrame assetKey={frame.asset_key} size={44}>
                            <span className="text-base">{currentAvatar}</span>
                          </AvatarFrame>
                          {frame.equipped && (
                            <div className="absolute -bottom-1 -right-1 w-4 h-4 bg-[#4F46E5] rounded-full flex items-center justify-center">
                              <Check className="w-2.5 h-2.5 text-white" />
                            </div>
                          )}
                          {!frame.unlocked && (
                            <div className="absolute inset-0 flex items-center justify-center">
                              <Lock className="w-3.5 h-3.5 text-[var(--ink-soft)]" />
                            </div>
                          )}
                        </div>
                        <span className="text-[10px] text-[var(--ink-muted)] text-center leading-tight">
                          {frame.unlocked ? frame.name : `Stage ${frame.unlock_stage_number}`}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
      {/* Avatar confirmation pop-up */}
      <GrownUpConfirm open={showAvatarConfirm} question="Save these changes?" busy={isSaving}
        onConfirm={handleConfirmAvatar} onCancel={handleCancelAvatar}>
        <div className="flex items-center justify-center gap-4 mb-2" aria-label={`Change avatar from ${currentAvatar} to ${pendingAvatar}`}>
          <span className="w-14 h-14 rounded-full flex items-center justify-center text-3xl bg-[#e9ddff]">{currentAvatar}</span>
          <span aria-hidden="true">→</span>
          <span className="w-14 h-14 rounded-full flex items-center justify-center text-3xl bg-[#e9ddff] ring-2 ring-[#7c3aed]">{pendingAvatar}</span>
        </div>
      </GrownUpConfirm>

      {/* Delete account: ask first, then the guardian types DELETE and the account password */}
      <GrownUpConfirm open={deleteStep === "ask"} question="Do you want to delete this account? All reading progress will be removed."
        onConfirm={() => setDeleteStep("confirm")} onCancel={closeDelete}/>
      <GrownUpConfirm open={deleteStep === "confirm"} question="Type DELETE, then enter the guardian password." confirmLabel="Delete account"
        confirmDisabled={deleteText !== "DELETE" || !deletePassword} busy={isDeleting}
        onConfirm={handleConfirmDeleteData} onCancel={closeDelete}>
        <div className="space-y-3">
          <label className="block">
            <span className="block text-sm font-bold mb-1">Type DELETE</span>
            <input value={deleteText} onChange={(e) => setDeleteText(e.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false}
              className="w-full min-h-12 px-3 border-2 border-[#dbc6ff] rounded-md bg-white text-[#302044]"/>
          </label>
          <label className="block">
            <span className="block text-sm font-bold mb-1">Guardian password</span>
            <input type="password" value={deletePassword} onChange={(e) => setDeletePassword(e.target.value)} autoComplete="current-password"
              className="w-full min-h-12 px-3 border-2 border-[#dbc6ff] rounded-md bg-white text-[#302044]"/>
          </label>
          {deleteError && <p role="alert" className="text-sm">{deleteError}</p>}
        </div>
      </GrownUpConfirm>
    </div>
  );
}
