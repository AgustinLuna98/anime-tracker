import {
  AIRING_ALARM,
  checkNewEpisodes,
  ensureAiringAlarm,
  onNotificationButton,
  onNotificationClicked,
  onNotificationClosed,
} from '../lib/airing-notify.ts';
import { handleMessage } from '../lib/background-handler.ts';
import { startCrunchyrollTokenCapture } from '../lib/crunchyroll-api.ts';
import { dropLegacyData } from '../lib/storage.ts';
import { retryPendingEpisodes } from '../lib/tracker.ts';

export default defineBackground(() => {
  startCrunchyrollTokenCapture();
  // Revisión M1/M3: el token viejo de `storage.local` y los datos sin dueño se borran.
  void dropLegacyData();
  // B-SEC-1: episodios que quedaron pendientes porque AniList no respondía.
  void retryPendingEpisodes().catch(() => undefined);
  // Revisión M1: los content scripts no leen el almacenamiento de la extensión (si el navegador lo permite).
  const local = browser.storage.local as typeof browser.storage.local & {
    setAccessLevel?: (o: { accessLevel: 'TRUSTED_CONTEXTS' }) => Promise<void>;
  };
  void local.setAccessLevel?.({ accessLevel: 'TRUSTED_CONTEXTS' })?.catch(() => undefined);

  // Fase 7: avisos de episodios nuevos, cada 30 minutos (solo con el navegador abierto).
  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === AIRING_ALARM) void checkNewEpisodes().catch(() => undefined);
  });
  browser.notifications.onClicked.addListener((id) => void onNotificationClicked(id).catch(() => undefined));
  browser.notifications.onButtonClicked?.addListener((id, index) => void onNotificationButton(id, index).catch(() => undefined));
  browser.notifications.onClosed.addListener((id) => void onNotificationClosed(id).catch(() => undefined));
  void ensureAiringAlarm().catch(() => undefined);

  const ctx = { runtimeId: browser.runtime.id, popupUrl: browser.runtime.getURL('/popup.html') };
  browser.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
    handleMessage(message, sender, ctx).then(sendResponse, (err: Error) =>
      sendResponse({ ok: false, error: err.message, message: err.message }),
    );
    return true;
  });
});
