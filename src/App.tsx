import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GalleryEngine, isTouchDevice, type PlayerPosition } from './engine/GalleryEngine';
import { ROOMS, START } from './engine/layout';
import { artworks as galleryArtworks } from './data/artworks';
import type { Artwork, HallId } from './types';
import type { GalleryView } from './ui/types';
import { GalleryOverlay } from './ui/GalleryOverlay';
import { AmbientAudio } from './audio/AmbientAudio';

const START_PLAYER: PlayerPosition = { x: START.x, z: START.z, yaw: 0 };

function readStoredSoundPreference(): boolean {
  try {
    const value = window.localStorage.getItem('kugushev-gallery-sound');
    if (value === 'off') return false;
    if (value === 'on') return true;
  } catch {
    /* localStorage может быть недоступен */
  }
  return true;
}

export default function App() {
  const [view, setView] = useState<GalleryView>('loading');
  const [loadingProgress, setLoadingProgress] = useState(0);
  const [hall, setHall] = useState<HallId>('atrium');
  const [activeArtworkId, setActiveArtworkId] = useState<string | null>(null);
  const [focusedArtworkId, setFocusedArtworkId] = useState<string | null>(null);
  const [player, setPlayer] = useState<PlayerPosition>(START_PLAYER);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => readStoredSoundPreference());
  const [isTouch, setIsTouch] = useState<boolean>(() => isTouchDevice());
  const [engineError, setEngineError] = useState<string | null>(null);

  const sceneHostRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<GalleryEngine | null>(null);
  const audioRef = useRef<AmbientAudio | null>(null);
  const viewRef = useRef<GalleryView>('loading');
  const activeArtworkIdRef = useRef<string | null>(null);
  const hallRef = useRef<HallId>('atrium');
  const soundRef = useRef(soundEnabled);
  const isTouchRef = useRef(isTouch);
  const previousViewRef = useRef<GalleryView>('intro');
  const artworks = galleryArtworks as Artwork[];

  useEffect(() => {
    soundRef.current = soundEnabled;
  }, [soundEnabled]);
  useEffect(() => {
    isTouchRef.current = isTouch;
  }, [isTouch]);
  useEffect(() => {
    hallRef.current = hall;
  }, [hall]);
  useEffect(() => {
    activeArtworkIdRef.current = activeArtworkId;
  }, [activeArtworkId]);

  const activeArtwork = useMemo(
    () => (activeArtworkId ? artworks.find((art) => art.id === activeArtworkId) ?? null : null),
    [activeArtworkId, artworks],
  );
  const focusedArtwork = useMemo(
    () => (focusedArtworkId ? artworks.find((art) => art.id === focusedArtworkId) ?? null : null),
    [focusedArtworkId, artworks],
  );

  const ensureAudio = useCallback((): AmbientAudio => {
    if (!audioRef.current) audioRef.current = new AmbientAudio();
    return audioRef.current;
  }, []);

  const startAudioForGesture = useCallback(
    (audio: AmbientAudio) => {
      audio.setEnabled(soundRef.current);
      audio.setHall(hallRef.current);
      if (soundRef.current) {
        void audio.start().then(() => {
          audio.setEnabled(soundRef.current);
          audio.setHall(hallRef.current);
        });
      }
    },
    [],
  );

  const goTo = useCallback((next: GalleryView) => {
    viewRef.current = next;
    setView(next);
    engineRef.current?.setView(next);
  }, []);

  const resumeExploring = useCallback(() => {
    goTo('exploring');
    if (!isTouchRef.current) {
      engineRef.current?.requestPointerLock();
    }
  }, [goTo]);

  const openArtwork = useCallback(
    (id: string) => {
      if (!artworks.some((art) => art.id === id)) return;
      activeArtworkIdRef.current = id;
      setActiveArtworkId(id);
      goTo('artwork');
    },
    [artworks, goTo],
  );

  const closeArtwork = useCallback(() => {
    activeArtworkIdRef.current = null;
    setActiveArtworkId(null);
    resumeExploring();
  }, [resumeExploring]);

  const stepArtwork = useCallback(
    (direction: -1 | 1) => {
      const currentId = activeArtworkIdRef.current;
      if (!currentId) return;
      const index = artworks.findIndex((art) => art.id === currentId);
      if (index < 0) return;
      const next = artworks[(index + direction + artworks.length) % artworks.length];
      activeArtworkIdRef.current = next.id;
      setActiveArtworkId(next.id);
    },
    [artworks],
  );

  const pause = useCallback(() => {
    if (viewRef.current !== 'exploring') return;
    engineRef.current?.exitPointerLock();
    goTo('paused');
  }, [goTo]);

  const returnFromOverlay = useCallback(() => {
    const previous = previousViewRef.current;
    if (previous === 'exploring') {
      resumeExploring();
    } else if (previous === 'intro') {
      goTo('intro');
    } else {
      goTo('paused');
    }
  }, [goTo, resumeExploring]);

  const openIndex = useCallback(() => {
    if (viewRef.current === 'index') return;
    previousViewRef.current = viewRef.current;
    goTo('index');
  }, [goTo]);

  const closeIndex = useCallback(() => {
    returnFromOverlay();
  }, [returnFromOverlay]);

  const openHelp = useCallback(() => {
    if (viewRef.current === 'help') return;
    previousViewRef.current = viewRef.current;
    goTo('help');
  }, [goTo]);

  const closeHelp = useCallback(() => {
    returnFromOverlay();
  }, [returnFromOverlay]);

  const teleportToArtwork = useCallback(
    (id: string) => {
      engineRef.current?.teleportToArtwork(id);
      // Переход к работе из списка всегда возвращает в режим прогулки,
      // даже если список открыли из паузы.
      resumeExploring();
    },
    [resumeExploring],
  );

  const toggleSound = useCallback(() => {
    const next = !soundRef.current;
    soundRef.current = next;
    setSoundEnabled(next);
    try {
      window.localStorage.setItem('kugushev-gallery-sound', next ? 'on' : 'off');
    } catch {
      /* игнорируем */
    }
    const audio = ensureAudio();
    if (next) startAudioForGesture(audio);
    else audio.setEnabled(false);
  }, [ensureAudio, startAudioForGesture]);

  const enterGallery = useCallback(() => {
    const audio = ensureAudio();
    startAudioForGesture(audio);
    resumeExploring();
  }, [ensureAudio, resumeExploring, startAudioForGesture]);

  const restartGallery = useCallback(() => {
    engineRef.current?.resetView();
    setFocusedArtworkId(null);
    resumeExploring();
  }, [resumeExploring]);

  const handlePointerLockChange = useCallback(
    (locked: boolean) => {
      if (locked) return;
      // Захват указателя потерян (Esc). Показываем паузу, только если мы всё ещё в зале.
      if (viewRef.current === 'exploring' && !activeArtworkIdRef.current) {
        goTo('paused');
      }
    },
    [goTo],
  );

  useEffect(() => {
    const host = sceneHostRef.current;
    if (!host) return;
    let cancelled = false;

    const engine = new GalleryEngine(host, artworks, {
      onProgress: (progress) => {
        if (!cancelled) setLoadingProgress(progress);
      },
      onReady: () => {
        if (!cancelled) goTo('intro');
      },
      onFocusChange: (id) => {
        if (!cancelled) setFocusedArtworkId(id);
      },
      onPointerLockChange: (locked) => {
        if (!cancelled) handlePointerLockChange(locked);
      },
      onInteract: (id) => {
        if (!cancelled && id) openArtwork(id);
      },
      onHallChange: (nextHall) => {
        if (cancelled) return;
        hallRef.current = nextHall;
        setHall(nextHall);
        audioRef.current?.setHall(nextHall);
      },
      onPlayerChange: (nextPlayer) => {
        if (!cancelled) setPlayer(nextPlayer);
      },
      onFootstep: (surface) => {
        if (!cancelled) audioRef.current?.footstep(surface);
      },
      onError: (error) => {
        if (!cancelled) setEngineError(error.message || 'Не удалось запустить 3D-галерею');
      },
    });
    engineRef.current = engine;
    if (import.meta.env.DEV) {
      // Отладочная ручка для dev-режима и автотестов; в production-сборку не попадает.
      (window as unknown as { __galleryEngine?: GalleryEngine }).__galleryEngine = engine;
    }
    setIsTouch(engine.isTouch);
    isTouchRef.current = engine.isTouch;

    engine
      .init()
      .catch((error: unknown) => {
        if (cancelled) return;
        const message = error instanceof Error ? error.message : 'Не удалось запустить 3D-галерею';
        setEngineError(message);
      });

    return () => {
      cancelled = true;
      engine.dispose();
      if (engineRef.current === engine) engineRef.current = null;
      if (import.meta.env.DEV) {
        const debugWindow = window as unknown as { __galleryEngine?: GalleryEngine };
        if (debugWindow.__galleryEngine === engine) delete debugWindow.__galleryEngine;
      }
    };
  }, [artworks, goTo, handlePointerLockChange, openArtwork]);

  useEffect(() => {
    return () => {
      audioRef.current?.dispose();
      audioRef.current = null;
    };
  }, []);

  // Escape вне режима просмотра работы: пауза в зале, закрытие ширм и справки.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      const current = viewRef.current;
      if (current === 'exploring') {
        event.preventDefault();
        pause();
      } else if (current === 'index') {
        event.preventDefault();
        closeIndex();
      } else if (current === 'help') {
        event.preventDefault();
        closeHelp();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pause, closeIndex, closeHelp]);

  const fallbackArtwork = activeArtwork ?? artworks[0];
  const hallLabel = ROOMS[hall].label;

  return (
    <>
      <div id="scene-root" ref={sceneHostRef} />
      <div id="ui-root">
        {engineError ? (
          <div className="fatal-error" role="alert">
            <div className="fatal-error__inner">
              <p className="fatal-error__eyebrow">Кугушев · виртуальная галерея</p>
              <h1 className="fatal-error__title">Залы не открылись</h1>
              <p className="fatal-error__text">
                Для прогулки по галерее нужен браузер с поддержкой WebGL. Попробуйте обновить страницу или
                открыть её в Chrome, Edge, Firefox или Safari.
              </p>
              <p className="fatal-error__detail">{engineError}</p>
              <button type="button" className="fatal-error__button" onClick={() => window.location.reload()}>
                Обновить страницу
              </button>
            </div>
          </div>
        ) : (
          <GalleryOverlay
            artworks={artworks}
            view={view}
            loadingProgress={loadingProgress}
            hall={hall}
            activeArtwork={activeArtwork}
            focusedArtwork={focusedArtwork}
            player={player}
            soundEnabled={soundEnabled}
            isTouch={isTouch}
            onEnter={enterGallery}
            onResume={resumeExploring}
            onOpenIndex={openIndex}
            onCloseIndex={closeIndex}
            onOpenHelp={openHelp}
            onCloseHelp={closeHelp}
            onOpenArtwork={openArtwork}
            onCloseArtwork={closeArtwork}
            onStepArtwork={stepArtwork}
            onTeleport={teleportToArtwork}
            onToggleSound={toggleSound}
            onRestart={restartGallery}
            onPause={pause}
          />
        )}
      </div>
      <span className="sr-only" aria-live="polite">
        {view === 'artwork' && fallbackArtwork
          ? `Открыта работа «${fallbackArtwork.title}»${fallbackArtwork.year !== null ? `, ${fallbackArtwork.year}` : ""}`
          : view === 'exploring'
            ? `Вы в зале «${hallLabel}».`
            : ''}
      </span>
    </>
  );
}
