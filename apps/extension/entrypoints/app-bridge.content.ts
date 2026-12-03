import { APP_MATCHES } from '../lib/config.ts';
import { startAppBridge } from '../lib/app-bridge.ts';

/*
 * Corre dentro de tu app (solo la dirección publicada en el ZIP de producción).
 * La lógica está en lib/app-bridge.ts para poder probarla.
 */
export default defineContentScript({
  matches: APP_MATCHES,
  allFrames: false,
  main() {
    startAppBridge();
  },
});
