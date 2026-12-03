import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../lib/toast.ts', () => ({ showToast: vi.fn(), showUnmatchedToast: vi.fn() }));

const { mainVideo, watchPlayback } = await import('../lib/playback.ts');
const { WATCHED_THRESHOLD } = await import('../lib/config.ts');

function addVideo(width: number, height: number, duration: number, currentTime = 0): HTMLVideoElement {
  const v = document.createElement('video');
  Object.defineProperty(v, 'duration', { configurable: true, get: () => duration });
  Object.defineProperty(v, 'currentTime', { configurable: true, writable: true, value: currentTime });
  v.getBoundingClientRect = () => ({ width, height, top: 0, left: 0, right: width, bottom: height, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
  document.body.append(v);
  return v;
}

beforeEach(() => {
  vi.useFakeTimers();
  document.body.replaceChildren();
});
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
});

describe('mainVideo', () => {
  it('elige el video más grande de la página (no las vistas previas)', () => {
    addVideo(200, 100, 30);
    const main = addVideo(1280, 720, 1440);
    expect(mainVideo()).toBe(main);
  });
});

describe('watchPlayback · umbral del 85 % (QA: prioridad alta)', () => {
  it('el umbral es el 85 %', () => {
    expect(WATCHED_THRESHOLD).toBe(0.85);
  });

  it('no marca antes del 85 % y marca una sola vez al pasarlo', async () => {
    const video = addVideo(1280, 720, 1000, 849);
    const onWatched = vi.fn(async () => ({ ok: true, message: 'ok' }));
    watchPlayback({ currentKey: () => 'ep1', onWatched });

    await vi.advanceTimersByTimeAsync(2000);
    expect(onWatched).not.toHaveBeenCalled(); // 84,9 %

    video.currentTime = 850; // 85 %
    await vi.advanceTimersByTimeAsync(2000);
    expect(onWatched).toHaveBeenCalledTimes(1);
    expect(onWatched).toHaveBeenCalledWith('ep1');

    video.currentTime = 990;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(onWatched).toHaveBeenCalledTimes(1); // no lo repite para el mismo episodio
  });

  it('el episodio siguiente se marca aparte', async () => {
    const video = addVideo(1280, 720, 1000, 900);
    let key = 'ep1';
    const onWatched = vi.fn(async (_key: string) => null);
    watchPlayback({ currentKey: () => key, onWatched });
    await vi.advanceTimersByTimeAsync(2000);
    key = 'ep2';
    video.currentTime = 100;
    await vi.advanceTimersByTimeAsync(2000);
    expect(onWatched).toHaveBeenCalledTimes(1);
    video.currentTime = 870;
    await vi.advanceTimersByTimeAsync(2000);
    expect(onWatched.mock.calls.map(([k]) => k)).toEqual(['ep1', 'ep2']);
  });

  it('ignora videos cortos (avances, publicidad) y duraciones desconocidas', async () => {
    addVideo(1280, 720, 59, 58);
    const onWatched = vi.fn(async () => null);
    watchPlayback({ currentKey: () => 'ep1', onWatched });
    await vi.advanceTimersByTimeAsync(4000);
    document.body.replaceChildren();
    addVideo(1280, 720, Number.NaN, 10_000);
    await vi.advanceTimersByTimeAsync(4000);
    expect(onWatched).not.toHaveBeenCalled();
  });

  it('sin episodio identificado no marca', async () => {
    addVideo(1280, 720, 1000, 999);
    const onWatched = vi.fn(async () => null);
    watchPlayback({ currentKey: () => null, onWatched });
    await vi.advanceTimersByTimeAsync(4000);
    expect(onWatched).not.toHaveBeenCalled();
  });
});
