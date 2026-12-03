import { useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { BookOpen, Check, CloudDownload, Download, Pause, RotateCw, Trash2, X } from 'lucide-react';
import { BOOK_RESOURCE_CACHE, formatBookResourceSize, type BookResourceManifest } from '../../hooks/bookResourceManifest';
import { checkBookResources, downloadBookResources, loadBookResourceManifest, type BookResourceProgress } from '../../hooks/bookResourceDownload';
import { registerReadlrOfflineWorker } from '../../hooks/offlinePack';
import './bookResourceDownloads.css';

const PREFERENCE = 'readlr_book_download_choice_v1';
type Choice = 'download' | 'online' | 'paused' | null;
type Phase = 'checking' | 'available' | 'downloading' | 'ready' | 'paused' | 'unavailable';

function readChoice(): Choice {
  try {
    const value = localStorage.getItem(PREFERENCE);
    return value === 'download' || value === 'online' || value === 'paused' ? value : null;
  } catch { return null; }
}

const supported = () => window.isSecureContext && 'serviceWorker' in navigator && 'caches' in window && !!crypto.subtle;

export function BookResourceDownloads({ offer, requested, onClose, onOpenChange }: { offer: boolean; requested: boolean; onClose: () => void; onOpenChange?: (open: boolean) => void }) {
  const [choice, setChoice] = useState<Choice>(readChoice);
  const [phase, setPhase] = useState<Phase>('checking');
  const [manifest, setManifest] = useState<BookResourceManifest | null>(null);
  const [progress, setProgress] = useState<BookResourceProgress | null>(null);
  const [message, setMessage] = useState('');
  const [stayOpen, setStayOpen] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const running = useRef<AbortController | null>(null);
  const currentChoice = useRef(choice);

  function remember(next: Choice) {
    currentChoice.current = next;
    setChoice(next);
    try { if (next) localStorage.setItem(PREFERENCE, next); } catch { /* The browser may not remember this choice. */ }
  }

  useEffect(() => {
    const controller = new AbortController();
    const active = () => !controller.signal.aborted;
    const inspect = async () => {
      if (!supported()) {
        setPhase('unavailable');
        setMessage('Downloads are unavailable in this browser. You can still read online.');
        return;
      }
      setPhase('checking');
      setMessage('');
      try {
        const loaded = await loadBookResourceManifest(controller.signal);
        const saved = await checkBookResources(loaded);
        if (!active()) return;
        setManifest(loaded);
        setProgress(saved);
        setPhase(saved.books.length === loaded.books.length ? 'ready' : 'available');
        // A pre-existing pack can still be used if this browser has not started its worker yet.
        if (saved.bytes) void registerReadlrOfflineWorker();
      } catch {
        if (!active()) return;
        setPhase('unavailable');
        setMessage('The download list could not load. Try again when you are online.');
      }
    };
    const online = () => {
      if (!running.current) setRefresh(value => value + 1);
    };
    const offline = () => {
      if (!running.current) return;
      running.current.abort();
      setPhase('paused');
      setMessage('Waiting for internet. Your saved files are kept.');
    };
    void inspect();
    window.addEventListener('online', online);
    window.addEventListener('offline', offline);
    return () => { controller.abort(); window.removeEventListener('online', online); window.removeEventListener('offline', offline); };
  }, [refresh]);

  useEffect(() => () => {
    running.current?.abort();
    running.current = null;
  }, []);

  async function start(pack: BookResourceManifest) {
    if (running.current) return;
    const controller = new AbortController();
    running.current = controller;
    const active = () => running.current === controller && !controller.signal.aborted;
    setPhase('downloading');
    setMessage('');
    try {
      if (!await registerReadlrOfflineWorker()) throw new Error('Readlr could not start downloads on this browser.');
      if (!active()) return;
      const cacheStatus = await checkBookResources(pack);
      const estimate = await navigator.storage?.estimate?.().catch(() => undefined);
      if (estimate?.quota !== undefined && estimate.usage !== undefined && estimate.quota - estimate.usage < cacheStatus.totalBytes - cacheStatus.bytes) {
        throw new Error('This browser does not have enough space. Free some space or continue online.');
      }
      await downloadBookResources(pack, { signal: controller.signal, onProgress: update => { if (active()) setProgress(update); } });
      if (active()) setPhase('ready');
    } catch (error) {
      if (active()) {
        setPhase('paused');
        setMessage(error instanceof Error && error.name !== 'AbortError' && error.name !== 'TypeError' && error.name !== 'QuotaExceededError'
          ? error.message : 'Some files could not download. Your saved files are kept.');
      }
    } finally {
      if (running.current === controller) {
        running.current = null;
        if (controller.signal.aborted && currentChoice.current === 'download' && navigator.onLine) setRefresh(value => value + 1);
      }
    }
  }

  useEffect(() => {
    if (choice === 'download' && phase === 'available' && manifest) void start(manifest);
  }, [choice, phase, manifest]);

  function close() {
    if (currentChoice.current === null) remember('online');
    setStayOpen(false);
    onClose();
  }

  function pause() {
    remember('paused');
    running.current?.abort();
    setPhase('paused');
    setMessage('Downloads paused. Your saved files are kept.');
  }

  async function remove() {
    remember('online');
    setMessage('');
    setPhase('checking');
    try {
      await caches.delete(BOOK_RESOURCE_CACHE);
      navigator.serviceWorker.controller?.postMessage('readlr-book-resources-changed');
      setRefresh(value => value + 1);
    } catch {
      setPhase('paused');
      setMessage('Readlr could not remove the downloaded files.');
    }
  }

  function download() {
    if (!manifest) return;
    remember('download');
    setStayOpen(true);
    void navigator.storage?.persist?.().catch(() => false);
    if (!running.current) void start(manifest);
  }

  const bookOneReady = progress?.books.includes('gate') ?? false;
  const ready = phase === 'ready';
  const downloading = phase === 'downloading';
  const autoOffer = offer && choice === null && phase === 'available' && !ready;
  const percent = progress?.totalBytes ? Math.min(100, Math.floor(progress.bytes * 100 / progress.totalBytes)) : 0;
  const isOpen = requested || stayOpen || autoOffer;
  // Tells the app while this dialog is showing so other pop-ups can wait their turn.
  useEffect(() => {
    if (!isOpen) return;
    onOpenChange?.(true);
    return () => onOpenChange?.(false);
  }, [isOpen, onOpenChange]);
  return <Dialog.Root open={isOpen} onOpenChange={open => { if (!open) close(); }}>
    <Dialog.Portal>
      <Dialog.Overlay className="book-download-overlay" />
      <Dialog.Content className="book-download-dialog">
        <Dialog.Close className="book-download-close" aria-label="Close book downloads"><X size={20} /></Dialog.Close>
        <div className="book-download-emblem" aria-hidden="true"><BookOpen size={34} /><CloudDownload size={22} /></div>
        <Dialog.Title>Book downloads</Dialog.Title>
        <Dialog.Description>Save the book pictures and sounds in this browser for faster loading.</Dialog.Description>
        {progress && <div className="book-download-status">
          <div className="book-download-row"><strong>{bookOneReady ? <><Check size={18} /> Book 1 is ready</> : 'Book 1 downloads first'}</strong>
            <span>{formatBookResourceSize(progress.bookOneBytes)}</span></div>
          <div className="book-download-row"><span>{progress.books.length} of 10 books ready</span>
            <span>{progress.bytes ? `${formatBookResourceSize(progress.bytes)} of ` : ''}{formatBookResourceSize(progress.totalBytes)}</span></div>
          <progress value={percent} max={100} aria-label="Book download progress" aria-valuetext={`${percent}% downloaded`} />
        </div>}
        {phase === 'checking' && <p role="status">Checking downloads...</p>}
        {downloading && <p role="status">{bookOneReady ? 'The other books are downloading in the background.' : 'Downloading Book 1...'}</p>}
        {message && <p role="status" className="book-download-message">{message}</p>}
        <p className="book-download-note">Sign-in, progress sync, and speech checks still need internet.</p>
        <div className="book-download-actions">
          {(['available', 'paused'] as Phase[]).includes(phase) && manifest && <button type="button" className="book-download-primary" onClick={download}>
            <Download size={18} />{progress?.bytes ? 'Resume download' : 'Download books'}
          </button>}
          {phase === 'unavailable' && supported() && <button type="button" className="book-download-primary" onClick={() => setRefresh(value => value + 1)}><RotateCw size={18} /> Try again</button>}
          {(ready || downloading && bookOneReady) && <button type="button" className="book-download-primary" onClick={close}><BookOpen size={18} /> Keep reading</button>}
          {!ready && !(downloading && bookOneReady) && <button type="button" className="book-download-secondary" onClick={close}>Continue online</button>}
          {downloading && <button type="button" className="book-download-secondary" onClick={pause}><Pause size={18} /> Pause download</button>}
          {!downloading && phase !== 'checking' && !!progress?.bytes && <button type="button" className="book-download-secondary" onClick={() => void remove()}><Trash2 size={18} /> Remove downloads</button>}
        </div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
