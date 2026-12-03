import { useState, useEffect } from "react";
import { ArrowLeft, Pencil, Check, X, BookOpenCheck, TentTree, Headphones, IdCard, LockKeyhole, Smile } from "lucide-react";
import { useAuth } from "../../modules/auth/auth.context";
import { useFrames } from "../hooks/useFrames";
import { AvatarFrame } from "./AvatarFrame";
import { completedBookOneStarterStops, emptyLearnerCurriculumState, type LearnerCurriculumState } from "../../hooks/learnerCurriculumState";
import { toast } from "sonner";
import { GrownUpConfirm } from "./GrownUpConfirm";
import { ReadingWorldBackdrop } from "./ReadingWorldBackdrop";
import "./settings.css";
import "./profile.css";

interface ProfilePageProps {
  onBack: () => void;
  onAvatarUpdate: (avatar: string) => void;
  onNameUpdate: (name: string) => void;
  curriculumState?: LearnerCurriculumState;
  completedBooks?: string[];
}

interface LearnerProfile {
  id: number;
  name: string;
  avatar: string;
  grade: number;
}

export function ProfilePage({ onBack, onAvatarUpdate, onNameUpdate, curriculumState=emptyLearnerCurriculumState(), completedBooks=[] }: ProfilePageProps) {
  const { user, token } = useAuth();
  const API_URL = import.meta.env.VITE_API_URL || "http://localhost:3000/api";
  const { equippedAssetKey,frames,avatars,equipFrame,isLoadingFrames,refetchFrames } = useFrames();
  const [equipping,setEquipping]=useState(false);

  const [profile, setProfile] = useState<LearnerProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [isEditingName, setIsEditingName] = useState(false);
  const [isPickingAvatar, setIsPickingAvatar] = useState(false);
  const [editedName, setEditedName] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  // Confirmation dialog state
  const [pendingName, setPendingName] = useState("");
  const [pendingAvatar, setPendingAvatar] = useState("");
  const [showNameConfirm, setShowNameConfirm] = useState(false);
  const [showAvatarConfirm, setShowAvatarConfirm] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const fetchAll = async () => {
      if (!token) {
        setProfile(null);
        setIsLoading(false);
        return;
      }
      setIsLoading(true);
      setProfile(null);
      try {
        const profileRes = await fetch(`${API_URL}/learner/me`, {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        });
        if (profileRes.ok) {
          const data = await profileRes.json();
          if (controller.signal.aborted) return;
          setProfile(data.learner);
          setEditedName(data.learner.name);
        } else {
          toast.error("Could not load your profile. Try refreshing!");
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        console.error("Failed to fetch profile data:", err);
        toast.error("Something went wrong loading your profile!");
      } finally {
        if (!controller.signal.aborted) setIsLoading(false);
      }
    };
    fetchAll();
    return () => controller.abort();
  }, [token, loadAttempt, API_URL]);

  const saveChanges = async (updates: { name?: string; avatar?: string }) => {
    if (!token || isSaving) return false;
    setIsSaving(true);
    try {
      const response = await fetch(`${API_URL}/learner/me`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(updates),
      });
      if (response.ok) {
        const data = await response.json();
        setProfile(data.learner);
        setEditedName(data.learner.name);
        if (updates.name) {
          onNameUpdate(data.learner.name);
          toast.success("Nickname saved");
        }
        if (updates.avatar) {
          onAvatarUpdate(data.learner.avatar);
          toast.success("Avatar saved");
        }
        return true;
      } else {
        toast.error("Could not save. Try again!");
      }
    } catch {
      toast.error("Something went wrong!");
    } finally {
      setIsSaving(false);
    }
    return false;
  };

  // Name flow: pencil → edit → checkmark → confirm dialog → save
  const handleSaveName = () => {
    if (!editedName.trim() || editedName.trim() === profile?.name) {
      setIsEditingName(false);
      return;
    }
    setPendingName(editedName.trim());
    setShowNameConfirm(true);
    setIsEditingName(false);
  };

  const handleConfirmName = async () => {
    if (await saveChanges({ name: pendingName })) setShowNameConfirm(false);
  };

  const handleCancelName = () => {
    setEditedName(profile?.name || "");
    setShowNameConfirm(false);
  };

  // Avatar flow: pencil → picker → click emoji → confirm dialog → save
  const handlePickAvatar = (emoji: string) => {
    if (emoji === profile?.avatar) {
      setIsPickingAvatar(false);
      return;
    }
    setPendingAvatar(emoji);
    setIsPickingAvatar(false);
    setShowAvatarConfirm(true);
  };

  const handleConfirmAvatar = async () => {
    if (await saveChanges({ avatar: pendingAvatar })) setShowAvatarConfirm(false);
  };

  const handleCancelAvatar = () => {
    setPendingAvatar("");
    setShowAvatarConfirm(false);
  };

  const starterStops=completedBookOneStarterStops(curriculumState);
  const journeyRows=[
    {label:'Learning Camp welcome',value:Math.min(3,curriculumState.campOrientationStep),total:3},
    {label:'First Book 1 treasures',value:starterStops,total:3},
    {label:'Reading chronicles',value:Math.min(10,completedBooks.length),total:10},
  ];

  const displayName = profile?.name || user?.name || "Reader";
  const displayAvatar = profile?.avatar || "🦊";
  const displayGrade = profile?.grade || 1;

  const cancelEdit = () => {
    setIsEditingName(false);
    setEditedName(profile?.name || "");
  };

  return (
    <div className="settings-page profile-page size-full relative isolate overflow-auto">
      <ReadingWorldBackdrop welcome />
      <div className="settings-inset min-h-full">
        <main className="settings-panel max-w-3xl mx-auto" aria-labelledby="profile-title">
          <header className="settings-heading profile-heading">
            <button type="button" className="settings-secondary profile-icon-button" title="Back to Books" aria-label="Back to Books" onClick={onBack}>
              <ArrowLeft size={20} aria-hidden="true" />
            </button>
            <h1 id="profile-title">My Profile</h1>
          </header>

          {isLoading ? <p role="status" className="settings-card">Loading your profile...</p> :
            !profile ? <div className="settings-card profile-empty"><p role="status">Your profile could not load.</p>
              <button type="button" className="settings-secondary" onClick={() => setLoadAttempt(value => value + 1)}>Try again</button>
            </div> : <>
              <section className="settings-card profile-identity" aria-label="Learner profile">
                <div className="profile-portrait">
                  <AvatarFrame assetKey={equippedAssetKey} size={76}>
                    <span className="text-4xl" aria-hidden="true">{displayAvatar}</span>
                  </AvatarFrame>
                </div>
                <div className="profile-identity__details">
                  {isEditingName ? <form className="profile-name-form" onSubmit={event => { event.preventDefault(); handleSaveName(); }}>
                    <label htmlFor="profile-nickname" className="sr-only">Nickname</label>
                    <input id="profile-nickname" autoFocus value={editedName} maxLength={20} className="settings-confirm-input"
                      onChange={event => setEditedName(event.target.value)}
                      onKeyDown={event => { if (event.key === "Escape") cancelEdit(); }} />
                    <button type="submit" className="settings-primary profile-icon-button" title="Save nickname" aria-label="Save nickname"
                      disabled={!editedName.trim() || editedName.trim() === profile.name}>
                      <Check size={18} aria-hidden="true" />
                    </button>
                    <button type="button" className="settings-secondary profile-icon-button" title="Cancel editing" aria-label="Cancel editing" onClick={cancelEdit}>
                      <X size={18} aria-hidden="true" />
                    </button>
                  </form> : <div className="profile-name">
                    <h2>{displayName}</h2>
                    <button type="button" className="settings-secondary profile-icon-button" title="Edit nickname" aria-label="Edit nickname"
                      disabled={isSaving} onClick={() => setIsEditingName(true)}>
                      <Pencil size={17} aria-hidden="true" />
                    </button>
                  </div>}
                  <p className="profile-grade">Grade {displayGrade} Learner</p>
                </div>
                <button type="button" className="settings-secondary profile-looks" aria-expanded={isPickingAvatar} aria-controls={isPickingAvatar ? "profile-looks" : undefined}
                  disabled={isSaving} onClick={() => setIsPickingAvatar(open => !open)}>
                  {isPickingAvatar ? <X size={17} aria-hidden="true" /> : <Smile size={17} aria-hidden="true" />}
                  {isPickingAvatar ? "Close picker" : "Avatars & borders"}
                </button>
              </section>

              {isPickingAvatar && <section id="profile-looks" className="settings-card profile-options" aria-labelledby="profile-avatar-title">
                <h2 id="profile-avatar-title" className="settings-section-heading"><Smile size={20} aria-hidden="true" /> Avatars</h2>
                <div className="profile-options__grid">
                  {avatars.map(({avatar, name, hint, unlocked}) => <button type="button" key={avatar} disabled={!unlocked || isSaving}
                    aria-pressed={displayAvatar === avatar} className="profile-option" onClick={() => handlePickAvatar(avatar)}>
                    <span className="profile-option__avatar" aria-hidden="true">{avatar}</span>
                    <span>{name}</span>
                    {displayAvatar === avatar && <Check size={16} className="profile-option__mark" aria-hidden="true" />}
                    {!unlocked && <small><LockKeyhole size={12} aria-hidden="true" />{hint}</small>}
                  </button>)}
                </div>
                {!avatars.length && <div className="profile-empty"><p role="status">{isLoadingFrames ? "Loading your avatars..." : "Your avatars could not load."}</p>
                  {!isLoadingFrames && <button type="button" className="settings-secondary" onClick={() => void refetchFrames(true)}>Try again</button>}
                </div>}
                <div className="profile-borders">
                  <h2 className="settings-section-heading">Avatar borders</h2>
                  <div className="profile-options__grid">
                    {frames.map(frame => <button type="button" key={frame.id} disabled={!frame.unlocked || equipping}
                      aria-pressed={frame.equipped} className="profile-option" onClick={async () => {
                        setEquipping(true);
                        const saved = await equipFrame(frame.id);
                        setEquipping(false);
                        if (!saved) toast.error("Your border could not be saved. Please try again.");
                      }}>
                      <AvatarFrame assetKey={frame.asset_key} size={54}><span className="text-2xl" aria-hidden="true">{displayAvatar}</span></AvatarFrame>
                      <span>{frame.name}</span>
                      {frame.equipped && <Check size={16} className="profile-option__mark" aria-hidden="true" />}
                      {!frame.unlocked && <small><LockKeyhole size={12} aria-hidden="true" />{frame.design_notes || "Locked"}</small>}
                    </button>)}
                  </div>
                  {!frames.length && <div className="profile-empty"><p role="status">{isLoadingFrames ? "Loading your borders..." : "Your borders could not load."}</p>
                    {!isLoadingFrames && <button type="button" className="settings-secondary" onClick={() => void refetchFrames(true)}>Retry</button>}
                  </div>}
                </div>
              </section>}

              <section className="settings-card profile-journey" aria-labelledby="profile-journey-title">
                <h2 id="profile-journey-title" className="settings-section-heading"><BookOpenCheck size={20} aria-hidden="true" /> My Progress</h2>
                <dl className="profile-stats">
                  {[
                    { label: "Books read", value: journeyRows[2].value, total: 10, icon: BookOpenCheck },
                    { label: "First treasures", value: starterStops, total: 3, icon: TentTree },
                    { label: "Sound visits", value: curriculumState.soundRecordings.length, icon: Headphones },
                  ].map(({ label, value, total, icon: Icon }) => <div key={label}>
                    <dt><Icon size={18} aria-hidden="true" /> {label}</dt>
                    <dd>{value}{total !== undefined && <span> / {total}</span>}</dd>
                  </div>)}
                </dl>
                <div className="profile-bars">
                  {journeyRows.map(row => <div key={row.label}>
                    <div className="profile-bar-label"><span>{row.label}</span><span>{row.value} / {row.total}</span></div>
                    <progress aria-label={row.label} value={row.value} max={row.total} />
                  </div>)}
                </div>
              </section>

              <section className="settings-card profile-account" aria-labelledby="profile-account-title">
                <h2 id="profile-account-title" className="settings-section-heading"><IdCard size={20} aria-hidden="true" /> Account</h2>
                <dl>
                  <div><dt>Email</dt><dd>{user?.email}</dd></div>
                  <div><dt>Role</dt><dd className="capitalize">{user?.role}</dd></div>
                  <div><dt>Grade</dt><dd>Grade {displayGrade}</dd></div>
                </dl>
              </section>
          </>}
        </main>
      </div>

      <GrownUpConfirm className="settings-confirm" open={showNameConfirm} question="Save this nickname?" busy={isSaving}
        onConfirm={handleConfirmName} onCancel={handleCancelName}>
        <p>{profile?.name} <span aria-hidden="true">→</span> <strong>{pendingName}</strong></p>
      </GrownUpConfirm>
      <GrownUpConfirm className="settings-confirm" open={showAvatarConfirm} question="Save this avatar?" busy={isSaving}
        onConfirm={handleConfirmAvatar} onCancel={handleCancelAvatar}>
        <div className="flex items-center justify-center gap-4 mb-2" aria-label={`Change avatar from ${displayAvatar} to ${pendingAvatar}`}>
          <span className="settings-avatar-sample">{displayAvatar}</span>
          <span aria-hidden="true">→</span>
          <span className="settings-avatar-sample is-selected">{pendingAvatar}</span>
        </div>
      </GrownUpConfirm>
    </div>
  );
}
