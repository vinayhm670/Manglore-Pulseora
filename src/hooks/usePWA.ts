import { useCallback, useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    install,
  };
}

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}

export interface QueuedOfflineItem {
  id: string;
  endpoint: string;
  method: 'POST' | 'PUT';
  body: Record<string, unknown>;
  label: string;
  queuedAt: string;
}

const OFFLINE_QUEUE_KEY = 'pulseora_offline_queue_v1';

export function useOfflineQueue(
  isOnline: boolean,
  soundEnabled: boolean,
  apiFetch: <T>(url: string, init?: RequestInit) => Promise<T>,
  onSynced: () => void
) {
  const [queue, setQueue] = useState<QueuedOfflineItem[]>(() => {
    try {
      const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
      return raw ? (JSON.parse(raw) as QueuedOfflineItem[]) : [];
    } catch {
      return [];
    }
  });
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(queue));
    } catch {
      // Ignore storage quota errors
    }
  }, [queue]);

  const playGentleChime = useCallback(() => {
    if (!soundEnabled) return;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, ctx.currentTime);
      gain.gain.setValueAtTime(0.06, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.35);
    } catch {
      // Browser blocked autoplay audio without gesture
    }
  }, [soundEnabled]);

  const enqueue = useCallback(
    (item: Omit<QueuedOfflineItem, 'id' | 'queuedAt'>) => {
      const next: QueuedOfflineItem = {
        ...item,
        id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        queuedAt: new Date().toISOString(),
      };
      setQueue((prev) => [...prev, next]);
      playGentleChime();
    },
    [playGentleChime]
  );

  const flushQueue = useCallback(async () => {
    if (!isOnline || queue.length === 0 || syncing) return;
    setSyncing(true);
    const remaining: QueuedOfflineItem[] = [];
    for (const item of queue) {
      try {
        await apiFetch(item.endpoint, {
          method: item.method,
          body: JSON.stringify(item.body),
        });
      } catch {
        remaining.push(item);
      }
    }
    setQueue(remaining);
    setSyncing(false);
    if (remaining.length < queue.length) {
      onSynced();
    }
  }, [apiFetch, isOnline, onSynced, queue, syncing]);

  useEffect(() => {
    if (isOnline && queue.length > 0) {
      void flushQueue();
    }
  }, [isOnline, queue.length, flushQueue]);

  return { queue, syncing, enqueue, flushQueue };
}
