/**
 * CLASSCORD v0.3 BETA - ARCHIVO DE CONFIGURACIÓN
 * ---------------------------------------------------------
 * Aquí puedes configurar las claves externas y parámetros
 * de optimización sin tocar la lógica principal.
 */
const CLASSCORD_CONFIG = {
  APP_NAME: 'Classcord',
  VERSION: '0.3 Beta',
  MAX_ROOM_CAPACITY: 30,
  DEFAULT_CAPACITY: 10,

  // Límites de memoria y red (Optimización)
  MAX_MESSAGES_PER_CHANNEL: 90,
  MAX_IMAGE_INPUT_MB: 8,        // Tamaño máximo permitido antes de comprimir
  IMAGE_MAX_DIMENSION: 960,     // Resolución máxima (ancho/alto) tras compresión
  IMAGE_JPEG_QUALITY: 0.72,     // Calidad JPEG (0.1 a 1.0) para ahorrar ancho de banda

  // =========================================================
  // CONFIGURACIÓN DE TENOR API (BÚSQUEDA DE GIFs)
  // =========================================================
  // 1. Consigue una API Key gratuita en Google Cloud / Tenor API v2:
  //    https://developers.google.com/tenor/guides/quickstart
  // 2. Pega tu clave entre las comillas de TENOR_API_KEY.
  // Si se deja vacía, Classcord mostrará un aviso amigable sin romper el chat.
  TENOR_API_KEY: '',
  TENOR_CLIENT_KEY: 'classcord_web_v03',
  TENOR_LIMIT: 18,

  // =========================================================
  // CONFIGURACIÓN DE SERVIDOR DE SEÑALIZACIÓN PEERJS (OPCIONAL)
  // =========================================================
  // Por defecto usa el servidor gratuito en la nube de PeerJS (0.peerjs.com).
  // Si despliegas tu propio PeerServer con allow_discovery: true, configúralo aquí:
  PEER_OPTIONS: {
    debug: 1
    // Ejemplo servidor propio:
    // host: 'tu-servidor-peerjs.com',
    // port: 443,
    // path: '/myapp',
    // secure: true
  },

  // Vídeo para el botón "Plan gratuito" (Rick Astley - Never Gonna Give You Up)
  RICKROLL_EMBED_URL: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&rel=0'
};
