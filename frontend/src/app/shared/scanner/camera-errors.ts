export type CameraProblem = 'denied' | 'no-camera' | 'insecure' | 'in-use' | 'unknown';

export const CAMERA_MESSAGES: Record<CameraProblem, { title: string; help: string }> = {
  denied: {
    title: 'No tenemos permiso para usar la cámara',
    help: 'Toca el candado de la barra del navegador, permite el acceso a la cámara y vuelve a intentar.',
  },
  'no-camera': {
    title: 'No encontramos una cámara en este dispositivo',
    help: 'Elige la mesa de la lista o identifícala con su número y PIN.',
  },
  insecure: {
    title: 'La cámara solo funciona en una conexión segura',
    help: 'Abre la aplicación desde la dirección https:// o elige la mesa de la lista.',
  },
  'in-use': {
    title: 'La cámara está ocupada por otra aplicación',
    help: 'Cierra las otras aplicaciones que usen la cámara y vuelve a intentar.',
  },
  unknown: {
    title: 'No se pudo iniciar la cámara',
    help: 'Vuelve a intentar o elige la mesa de la lista.',
  },
};

/** True when the page may ask for the camera (HTTPS or localhost, and the browser exposes `mediaDevices`). */
export function cameraAvailable(env: { isSecureContext?: boolean; mediaDevices?: unknown }): CameraProblem | null {
  if (env.isSecureContext === false) return 'insecure';
  if (!env.mediaDevices) return 'insecure';
  return null;
}

/** Maps what `getUserMedia` / html5-qrcode throw to a problem the waiter can act on. */
export function classifyCameraError(error: unknown): CameraProblem {
  const raw = typeof error === 'string' ? error : ((error as { name?: string; message?: string } | null)?.name ?? '');
  const text = `${raw} ${typeof error === 'string' ? '' : ((error as { message?: string } | null)?.message ?? '')}`;
  if (/NotAllowed|Permission|denied/i.test(text)) return 'denied';
  if (/NotFound|DevicesNotFound|no camera|Requested device not found/i.test(text)) return 'no-camera';
  if (/NotReadable|TrackStart|in use|Could not start video/i.test(text)) return 'in-use';
  if (/Secure|insecure|https/i.test(text)) return 'insecure';
  return 'unknown';
}
