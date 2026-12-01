import { useEffect, useRef, useState } from 'react';
import {
  CURRICULUM_STATE_CHANGED, CURRICULUM_STATE_RESTORED, curriculumStateKey, emptyLearnerCurriculumState,
  readLearnerCurriculumState, saveLearnerCurriculumState, type LearnerCurriculumState,
} from '../../hooks/learnerCurriculumState';
import { acceptCurriculumReceipt, isCurriculumSnapshot, reconcileCurriculum } from '../../hooks/curriculumSyncState';
import { recoveryDelay, RequestStatusError } from '../../hooks/connectionRecovery';

const API = import.meta.env.VITE_API_URL || 'http://localhost:3000/api';
type SyncStatus = 'idle' | 'syncing' | 'pending' | 'saved' | 'unavailable';

function hydrateLegacy(learnerId: number, state: LearnerCurriculumState, reset: boolean) {
  if (reset) localStorage.removeItem(`readlr_first_reward_v1_${learnerId}`);
  localStorage.setItem(`readlr_aral_guided_v1_${learnerId}`, JSON.stringify(state.guidedStops));
  localStorage.setItem(`readlr_aral_carousel_v1_${learnerId}`, String(state.carouselFocus));
  Object.entries(state.guidedActivities).forEach(([key, done]) => {
    const split = key.indexOf(':');
    if (done && split > 0) localStorage.setItem(`readlr_aral_activity_v1_${learnerId}_${key.slice(0, split)}_${key.slice(split+1)}`, 'done');
  });
  Object.entries(state.guidedRounds).forEach(([chapter, round]) =>
    localStorage.setItem(`readlr_aral_round_v1_${learnerId}_${chapter}`, JSON.stringify(round)));
}

export function useLearnerCurriculumState(learnerId: number | null, token: string | null, expireSession: (token: string) => void) {
  const account = learnerId && token ? `${learnerId}:${token}` : null;
  const [view, setView] = useState<{ account: string; state: LearnerCurriculumState; status: SyncStatus; loading: boolean } | null>(null);
  const retryRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!learnerId || !token || !account) { setView(null); return; }
    const controller = new AbortController();
    const storageKey = curriculumStateKey(learnerId);
    const isCurrent = () => !controller.signal.aborted && localStorage.getItem('auth_token') === token;
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
    let loaded = false, requested = false, running = false, failures = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let savedNotice: ReturnType<typeof setTimeout> | undefined;
    const show = (state: LearnerCurriculumState, status: SyncStatus, loading = false) => {
      if (!controller.signal.aborted) setView({ account, state, status, loading });
    };
    const read = () => readLearnerCurriculumState(learnerId);
    const accept = (result: { state: LearnerCurriculumState; reset: boolean }) => {
      saveLearnerCurriculumState(learnerId, result.state, false);
      hydrateLegacy(learnerId, result.state, result.reset);
      if (result.reset) window.dispatchEvent(new CustomEvent(CURRICULUM_STATE_RESTORED, { detail: { learnerId } }));
      return result.state;
    };
    const schedule = (delay: number) => {
      clearTimeout(timer);
      if (!controller.signal.aborted && !document.hidden) timer = setTimeout(() => void sync(), delay);
    };
    const request = async (method: 'GET' | 'PUT', body?: LearnerCurriculumState) => {
      const response = await fetch(`${API}/evidence/me/curriculum-state`, {
        method, headers, body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]),
      });
      const data = await response.json().catch(() => null);
      if (response.status === 409 && data?.code === 'curriculum_reset' && isCurriculumSnapshot(data.state)) {
        return { state: data.state as LearnerCurriculumState, reset: true };
      }
      if (!response.ok) throw new RequestStatusError(response.status);
      if (!isCurriculumSnapshot(data)) throw new Error('Invalid curriculum response');
      return { state: data, reset: false };
    };
    async function sync() {
      if (running || controller.signal.aborted) return;
      clearTimeout(timer);
      running = true;
      requested = false;
      let retryDelay: number | undefined;
      try {
        if (!isCurrent()) return;
        if (navigator.onLine === false) throw new Error('Offline');
        if (!loaded) {
          const remote = await request('GET');
          if (!isCurrent()) return;
          accept(reconcileCurriculum(read(), remote.state));
          loaded = true;
        }
        const local = read();
        if (!local.pendingSync) { show(local, 'idle'); return; }
        clearTimeout(savedNotice);
        show(local, 'syncing');
        const sent = localStorage.getItem(storageKey);
        const remote = await request('PUT', local);
        if (!isCurrent()) return;
        const receipt = remote.reset ? { state: { ...remote.state, pendingSync: false }, reset: true }
          : acceptCurriculumReceipt(read(), remote.state, localStorage.getItem(storageKey) !== sent);
        const confirmed = accept(receipt);
        if (confirmed.pendingSync) { requested = true; show(confirmed, 'pending'); }
        else if (receipt.reset) show(confirmed, 'idle');
        else {
          show(confirmed, 'saved');
          savedNotice = setTimeout(() => { if (!read().pendingSync) show(read(), 'idle'); }, 4000);
        }
        failures = 0;
      } catch (error) {
        if (controller.signal.aborted) return;
        const local = read();
        if (error instanceof RequestStatusError && error.status === 401) { expireSession(token!); return; }
        const retryable = !(error instanceof RequestStatusError) || error.status >= 500 || [408, 429].includes(error.status);
        show(local, retryable ? (local.pendingSync ? 'pending' : 'idle') : 'unavailable');
        if (retryable) retryDelay = recoveryDelay(++failures);
      } finally {
        running = false;
        if (retryDelay !== undefined) schedule(retryDelay);
        else if (requested) schedule(450);
      }
    }
    const retry = () => { if (running) { requested = true; return; } void sync(); };
    retryRef.current = retry;
    const changed = (event: Event) => {
      if ((event as CustomEvent).detail?.learnerId !== learnerId) return;
      clearTimeout(savedNotice);
      show(read(), 'pending');
      if (running) requested = true;
      else schedule(450);
    };
    const storage = (event: StorageEvent) => {
      if (event.key !== storageKey) return;
      const state = read();
      show(state, state.pendingSync ? 'pending' : 'idle');
      if (state.pendingSync) { if (running) requested = true; else schedule(450); }
    };
    const visible = () => { if (!document.hidden && (!loaded || read().pendingSync)) retry(); };
    show(read(), 'idle', true);
    window.addEventListener(CURRICULUM_STATE_CHANGED, changed);
    window.addEventListener('storage', storage);
    window.addEventListener('online', visible);
    document.addEventListener('visibilitychange', visible);
    void sync();
    return () => {
      controller.abort();
      clearTimeout(timer);
      clearTimeout(savedNotice);
      retryRef.current = null;
      window.removeEventListener(CURRICULUM_STATE_CHANGED, changed);
      window.removeEventListener('storage', storage);
      window.removeEventListener('online', visible);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [learnerId, token, account, expireSession]);

  const active = view?.account === account ? view : null;
  return {
    state: active?.state ?? (learnerId ? readLearnerCurriculumState(learnerId) : emptyLearnerCurriculumState()),
    loading: Boolean(account && (!active || active.loading)),
    status: active?.status ?? 'idle',
    retry: () => retryRef.current?.(),
  };
}
