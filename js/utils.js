/**
 * CLASSCORD v0.3 BETA - UTILIDADES, SEGURIDAD Y COMPRESIÓN
 */
const Utils = (() => {
  const PALETTE = [
    '#a6b5ff', '#83dfc1', '#ffbd8b', '#e6a3d8',
    '#9ed8ef', '#f2d47c', '#b8a2ff', '#ff9b9b',
    '#7ee8fa', '#f6d365', '#96e6a1', '#f093fb'
  ];

  const AVATAR_ICONS = [
    'AUTO', '🚀', '🐱', '🦊', '🐼', '🐸', '👾', '🎧',
    '⚡', '🔥', '🌟', '🍕', '🎮', '🎨', '🧠', '🛸'
  ];

  const EMOJIS = [
    '😀','😂','🥹','😍','😎','😭','😡','🤔',
    '🤯','👀','👍','👎','❤️','💀','🔥','✨',
    '🎉','💯','🙏','🤝','🙌','🚀','🍿','🐱',
    '💻','⚡','💜','😴','🥳','🤓','🫡','🤡',
    '🎨','🏆','👑','🎲','🎵','💡','✅','❌'
  ];

  function cleanName(v) {
    return (v || '').trim().replace(/\s+/g, ' ').slice(0, 24);
  }

  function makeCode(len = 6) {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    return Array.from(crypto.getRandomValues(new Uint8Array(len)), b => chars[b % chars.length]).join('');
  }

  function makeId(prefix = 'id') {
    return prefix + '_' + Math.random().toString(36).slice(2, 9);
  }

  function peerIdFromCode(code) {
    return 'classcord-v03-' + code.toLowerCase();
  }

  // Escapado estricto HTML para prevenir XSS
  function escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, c => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[c]));
  }

  // Formatea texto seguro: enlaces clicables y resaltado de menciones (@usuario y @everyone)
  function formatMessageText(text, currentUserName, knownNames = []) {
    let safe = escapeHtml(text);

    // 1. Convertir URLs en enlaces clicables seguros
    safe = safe.replace(/(https?:\/\/[^\s<]+)/g, url => {
      const cleanUrl = url.replace(/[),.!?]+$/, '');
      const trailing = url.slice(cleanUrl.length);
      return `<a href="${cleanUrl}" target="_blank" rel="noopener noreferrer">${cleanUrl}</a>${trailing}`;
    });

    // 2. Resaltar @everyone
    safe = safe.replace(/(^|\s)(@everyone)(?=\b|\s|$|[.,!?])/gi, (match, space, tag) => {
      return `${space}<span class="mention mention-everyone">${tag}</span>`;
    });

    // 3. Resaltar menciones a usuarios (@Nombre)
    safe = safe.replace(/(^|\s)@([a-zA-Z0-9_áéíóúÁÉÍÓÚñÑ-]{1,24})/g, (match, space, target) => {
      const isMe = currentUserName && target.toLowerCase() === currentUserName.toLowerCase();
      const exists = isMe || knownNames.some(n => n.toLowerCase() === target.toLowerCase());
      if (!exists) return match;
      return `${space}<span class="mention ${isMe ? 'mention-me' : ''}">@${target}</span>`;
    });

    return safe;
  }

  // Comprime imágenes en el navegador usando Canvas antes de enviarlas por WebRTC
  function compressImage(file, maxDim = 960, quality = 0.72) {
    return new Promise((resolve, reject) => {
      if (!file || !file.type.startsWith('image/')) {
        reject(new Error('El archivo seleccionado no es una imagen válida.'));
        return;
      }
      const maxBytes = (CLASSCORD_CONFIG.MAX_IMAGE_INPUT_MB || 8) * 1024 * 1024;
      if (file.size > maxBytes) {
        reject(new Error(`La imagen supera el límite de ${CLASSCORD_CONFIG.MAX_IMAGE_INPUT_MB} MB.`));
        return;
      }

      // Si es un GIF animado pequeño (< 1.5MB), mantenerlo tal cual para no perder animación
      if (file.type === 'image/gif' && file.size <= 1.5 * 1024 * 1024) {
        const reader = new FileReader();
        reader.onload = () => resolve({
          dataUrl: reader.result,
          name: file.name || 'animacion.gif',
          sizeKB: Math.round(file.size / 1024)
        });
        reader.onerror = () => reject(new Error('No se pudo leer el GIF.'));
        reader.readAsDataURL(file);
        return;
      }

      const reader = new FileReader();
      reader.onload = e => {
        const img = new Image();
        img.onload = () => {
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            if (width > height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, width, height);

          // Exportar como JPEG comprimido (o WebP si es transparente y soportado)
          const outputMime = file.type === 'image/png' ? 'image/webp' : 'image/jpeg';
          const compressedUrl = canvas.toDataURL(outputMime, quality);
          const approxKB = Math.round((compressedUrl.length * 3) / 4 / 1024);

          resolve({
            dataUrl: compressedUrl,
            name: file.name || 'imagen_comprimida.jpg',
            sizeKB: approxKB
          });
        };
        img.onerror = () => reject(new Error('Error al procesar la imagen.'));
        img.src = e.target.result;
      };
      reader.onerror = () => reject(new Error('Error al leer el archivo.'));
      reader.readAsDataURL(file);
    });
  }

  function formatTime(ts) {
    return new Date(ts || Date.now()).toLocaleTimeString('es-ES', {
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  function playNotificationBeep() {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(660, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.12);
      gain.gain.setValueAtTime(0.06, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.18);
    } catch (e) {
      // Silencioso si el navegador bloquea audio sin interacción
    }
  }

  return {
    PALETTE,
    AVATAR_ICONS,
    EMOJIS,
    cleanName,
    makeCode,
    makeId,
    peerIdFromCode,
    escapeHtml,
    formatMessageText,
    compressImage,
    formatTime,
    playNotificationBeep
  };
})();
