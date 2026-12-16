# Classcord

Aplicación de chat entre amigos con salas, código de invitación, límite de participantes, contraseña opcional, avatares, enlaces clicables e imágenes (archivo o pegar con Ctrl+V).

## Publicar en GitHub Pages
1. Crea un repositorio público en GitHub.
2. Sube `index.html` a la raíz del repositorio.
3. En **Settings → Pages**, elige **Deploy from a branch**, selecciona `main` y `/ (root)`.
4. Guarda y abre la URL que te da GitHub Pages.

## Cómo funciona / limitaciones importantes
- Es una aplicación estática: GitHub Pages no ejecuta servidores.
- La conexión entre participantes usa WebRTC a través de PeerJS. Se necesita internet para cargar PeerJS y para el servidor público de señalización; después, el chat y las imágenes viajan directamente entre los dispositivos siempre que la red lo permita.
- Quien crea la sala debe mantener la pestaña abierta. Si el anfitrión cierra la página o pierde conexión, la sala deja de estar disponible.
- Comparte el código de sala o el botón **Invitar**. El enlace incluye el código y abre Classcord; el invitado escribe su nombre y, si corresponde, la contraseña.
- La contraseña es una comprobación básica en el cliente anfitrión, no seguridad de nivel profesional. No uses Classcord para información sensible.
- Los mensajes no se guardan en un servidor ni hay historial persistente. Los nuevos participantes no reciben mensajes anteriores.
- Para mejores resultados, usa una versión reciente de Chrome, Firefox o Edge. Algunas redes escolares pueden bloquear conexiones P2P/WebRTC.
