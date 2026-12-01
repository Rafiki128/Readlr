import { ArrowRight, ExternalLink, Pause, WifiOff } from 'lucide-react';
import { useState } from 'react';
import type { ClassroomPolicy } from '../hooks/useClassroom';
import { GrownUpConfirm } from './GrownUpConfirm';

export function ClassroomNotice({ policy, error, onStage, onLogout, onRetry }: {
  policy: ClassroomPolicy | null; error: boolean; onStage: (stage: number) => void; onLogout: () => void | Promise<void>;
  onRetry?: () => void;
}) {
  const [logoutOpen,setLogoutOpen]=useState(false);
  const [loggingOut,setLoggingOut]=useState(false);
  if(!error&&!policy)return null;
  return <main className="flex min-h-screen items-center justify-center bg-[var(--paper)] p-6 text-[var(--ink)]">
    <div className="w-full max-w-lg text-center">
      {error ? <WifiOff className="mx-auto mb-6 h-12 w-12 text-amber-600" /> : <Pause className="mx-auto mb-6 h-12 w-12 text-violet-600" />}
      <h1 className="text-2xl font-bold">{error ? 'Let us reconnect' : policy?.mode === 'survey' ? 'A little check-in' : policy && ['stage', 'stages'].includes(policy.mode) ? 'Your next activity is ready' : 'Time for a little break'}</h1>
      <p className="mt-4 text-lg text-[var(--ink-soft)]">{error ? (onRetry ? 'Readlr is trying to open your account. You do not need to sign in again.' : 'We are checking your classroom connection. Your saved progress stays safe.') : policy?.message || (policy?.mode === 'paused' ? 'Your teacher will let you know when it is time to continue.' : 'Your teacher has chosen an activity for you.')}</p>
      {error && onRetry && <button className="mx-auto mt-6 rounded-lg bg-teal-700 px-6 py-3 font-bold text-white" onClick={onRetry}>Try again</button>}
      {!error && policy && ['stage', 'stages'].includes(policy.mode) && (policy.mode === 'stage' ? [policy.stage!] : policy.stages ?? []).map(stage => <button key={stage} onClick={() => onStage(stage)} className="mx-auto mt-6 flex items-center gap-2 rounded-lg bg-amber-500 px-6 py-4 font-bold text-white">Go to Stage {stage}<ArrowRight size={20} /></button>)}
      {!error && policy?.mode === 'survey' && <a href={policy.surveyUrl} target="_blank" rel="noopener noreferrer" className="mt-6 inline-flex items-center gap-2 rounded-lg bg-amber-500 px-6 py-4 font-bold text-white">Open check-in<ExternalLink size={18} /></a>}
      <button onClick={()=>setLogoutOpen(true)} className="mx-auto mt-8 block text-sm underline">Sign out</button>
    </div>
    <GrownUpConfirm open={logoutOpen} question="Do you want to log out?" busy={loggingOut} onCancel={()=>setLogoutOpen(false)}
      onConfirm={()=>{setLoggingOut(true);void Promise.resolve(onLogout()).finally(()=>{setLoggingOut(false);setLogoutOpen(false);});}}/>
  </main>;
}
