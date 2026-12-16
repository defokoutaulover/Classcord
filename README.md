# Classcord — Versión 0.3 Beta

Plataforma de chat ligera, privada y sin cuentas inspirada en Discord, pensada para grupos pequeños de amigos y alojable directamente en **GitHub Pages** como web estática.

## Características principales (v0.3 Beta)
- **Sin cuentas ni registro**: Entra con un nombre temporal y personaliza tu icono y color de avatar.
- **Salas temporales P2P (WebRTC / PeerJS)**: Soporta hasta **30 participantes** simultáneos (el anfitrión mantiene la sala abierta mientras tenga la pestaña activa).
- **Canales personalizables**: El anfitrión puede crear, renombrar, reordenar y eliminar canales de texto en tiempo real.
- **Chat enriquecido**: Mensajes en tiempo real, emojis, enlaces clicables, menciones con autocompletado (`@usuario` y `@everyone` restringido al anfitrión) y notificaciones visuales/sonoras.
- **Imágenes con vista previa y compresión**: Seleccionar o pegar imágenes (`Ctrl + V`) abre una vista previa obligatoria y comprime la imagen antes de enviarla.
- **GIFs con Tenor API**: Buscador integrado desde el chat.
- **Moderación funcional**: Menú contextual (clic derecho sobre un miembro) y botones rápidos para silenciar, quitar silencio, expulsar, banear en la sesión o ver información.
- **Minijuegos sincronizados (Activities)**: *Dibuja y adivina*, *Trivia rápida* y *Cadena de palabras* sincronizados entre todos los participantes.
- **Personalización y sistema Premium ficticio**: Tema claro/oscuro, colores de acento, asignación de Nitro ficticio por el anfitrión y botón **«Plan gratuito»** con pantalla completa y cuenta atrás de 15 segundos.

## Configuración de Tenor API (GIFs)
1. Obtén una API Key gratuita de Tenor API v2 en Google Cloud Console.
2. Abre `js/config.js` y pega tu clave en:
   ```js
   TENOR_API_KEY: 'TU_API_KEY_AQUI',
   ```
3. Si la dejas vacía, Classcord mostrará un aviso explicativo sin afectar al funcionamiento del chat.

## Despliegue y actualización en GitHub Pages
1. Sube todo el contenido de este ZIP (`index.html`, `css/`, `js/`, `README.md`) a la rama principal (`main`) de tu repositorio en GitHub.
2. Ve a **Settings → Pages** en tu repositorio.
3. En **Source**, selecciona `Deploy from a branch`, elige la rama `main` y la carpeta `/ (root)`, y pulsa **Save**.
4. Para futuras actualizaciones, simplemente reemplaza los archivos modificados en el repositorio y GitHub Pages publicará los cambios automáticamente en 1-2 minutos.
