/**
 * CLASSCORD v0.3 BETA - LÓGICA PRINCIPAL DE RED, CANALES, CHAT Y MODERACIÓN
 */
(() => {
  const $ = id => document.getElementById(id);

  // Estado principal de la aplicación
  let peer = null;
  let connections = new Map();     // peerId -> DataConnection (solo en anfitrión)
  let peersInfo = new Map();       // peerId -> { id, name, avatar, isHost, premium }
  let hostConn = null;             // DataConnection al anfitrión (solo en invitados)

  let profile = null;              // { id, name, avatar: { color, icon, letter }, isHost, premium }
  let roomCode = '';
  let roomPassword = '';
  let maxPeople = CLASSCORD_CONFIG.DEFAULT_CAPACITY;
  let isHost = false;
  let publicRoom = true;
  let roomPremium = false;

  // Moderación en sesión
  let bannedNames = new Set();
  let mutedPeers = new Set();
  let isMuted = false;

  // Canales de texto (por sesión)
  let channels = [];               // [{ id, name, desc }]
  let activeChannelId = 'general';
  let messagesByChannel = new Map(); // channelId -> Array<Message>

  // Imagen pendiente en vista previa (NO se envía automáticamente)
  let pendingImage = null;         // { dataUrl, name, sizeKB }

  // Preferencias visuales
  let selectedIcon = 'AUTO';
  let selectedColor = Utils.PALETTE[0];
  let currentAccent = '#5865f2';
  const ACCENT_PRESETS = ['#5865f2', '#10b981', '#ec4899', '#f59e0b', '#06b6d4', '#8b5cf6'];

  // ==================== INICIALIZACIÓN DE PERFIL Y TEMA ====================
  function initLandingPickers() {
    const iconBox = $('avatarIconChoices');
    const colorBox = $('avatarColorChoices');

    Utils.AVATAR_ICONS.forEach(icon => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'choice-btn' + (icon === selectedIcon ? ' active' : '');
      btn.textContent = icon === 'AUTO' ? 'Aa' : icon;
      btn.title = icon === 'AUTO' ? 'Inicial del nombre' : icon;
      btn.onclick = () => {
        selectedIcon = icon;
        iconBox.querySelectorAll('.choice-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        updateProfilePreview();
      };
      iconBox.appendChild(btn);
    });

    Utils.PALETTE.forEach(color => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'color-swatch' + (color === selectedColor ? ' active' : '');
      btn.style.background = color;
      btn.onclick = () => {
        selectedColor = color;
        colorBox.querySelectorAll('.color-swatch').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        updateProfilePreview();
      };
      colorBox.appendChild(btn);
    });

    const syncNameInput = e => {
      const val = e.target.value;
      if ($('createName').value !== val) $('createName').value = val;
      if ($('joinName').value !== val) $('joinName').value = val;
      updateProfilePreview();
    };
    $('createName').addEventListener('input', syncNameInput);
    $('joinName').addEventListener('input', syncNameInput);
    updateProfilePreview();
  }

  function updateProfilePreview() {
    const rawName = Utils.cleanName($('createName').value || $('joinName').value);
    const display = rawName || 'Tu Perfil Temporal';
    $('previewName').textContent = display;
    $('previewAvatar').style.background = selectedColor;
    $('previewAvatar').textContent = selectedIcon === 'AUTO'
      ? (display[0] || '?').toUpperCase()
      : selectedIcon;
  }

  function buildAvatarObj(name) {
    const letter = (name.trim()[0] || '?').toUpperCase();
    return {
      color: selectedColor,
      icon: selectedIcon,
      display: selectedIcon === 'AUTO' ? letter : selectedIcon
    };
  }

  function toggleTheme() {
    const html = document.documentElement;
    const next = html.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    html.setAttribute('data-theme', next);
    toast(next === 'dark' ? '🌙 Tema oscuro activado' : '☀️ Tema claro activado');
  }

  function cycleAccent() {
    const idx = (ACCENT_PRESETS.indexOf(currentAccent) + 1) % ACCENT_PRESETS.length;
    currentAccent = ACCENT_PRESETS[idx];
    document.documentElement.style.setProperty('--accent2', currentAccent);
    document.documentElement.style.setProperty('--accent', currentAccent);
    toast('🎨 Color de acento actualizado');
  }

  // ==================== NOTIFICACIONES Y MODALES ====================
  function toast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.add('hidden'), 3200);
  }

  function showModal(title, htmlBody, actions = []) {
    const root = $('modalRoot');
    root.innerHTML = `
      <div class="modal-bg" id="activeModalBg">
        <div class="modal">
          <h3>${Utils.escapeHtml(title)}</h3>
          <div class="modal-content">${htmlBody}</div>
          <div class="modal-actions" id="modalActions"></div>
        </div>
      </div>
    `;
    const actBox = $('modalActions');
    actions.forEach(a => {
      const b = document.createElement('button');
      b.className = a.cls || 'ghost';
      b.textContent = a.label;
      b.onclick = () => {
        if (a.onClick) a.onClick();
        if (a.close !== false) closeModal();
      };
      actBox.appendChild(b);
    });
    $('activeModalBg').onclick = e => {
      if (e.target.id === 'activeModalBg') closeModal();
    };
  }

  function closeModal() {
    $('modalRoot').innerHTML = '';
  }

  // ==================== GESTIÓN DE CANALES ====================
  function initDefaultChannels() {
    channels = [
      { id: 'general', name: 'general', desc: 'Chat principal de la sala' },
      { id: 'offtopic', name: 'off-topic', desc: 'Charla libre, memes y enlaces' }
    ];
    messagesByChannel.clear();
    channels.forEach(c => messagesByChannel.set(c.id, []));
    activeChannelId = 'general';
  }

  function renderChannels() {
    const list = $('channelList');
    list.innerHTML = '';

    channels.forEach((ch, idx) => {
      const row = document.createElement('div');
      row.className = 'channel-item' + (ch.id === activeChannelId ? ' active' : '');
      row.onclick = () => switchChannel(ch.id);

      const label = document.createElement('span');
      label.className = 'channel-name';
      label.textContent = '# ' + ch.name;
      row.appendChild(label);

      if (isHost) {
        const ctrls = document.createElement('div');
        ctrls.className = 'channel-ctrls';
        ctrls.onclick = e => e.stopPropagation();

        if (idx > 0) {
          const up = document.createElement('button');
          up.textContent = '↑';
          up.title = 'Subir canal';
          up.onclick = () => moveChannel(idx, -1);
          ctrls.appendChild(up);
        }

        const edit = document.createElement('button');
        edit.textContent = '✎';
        edit.title = 'Renombrar canal';
        edit.onclick = () => promptRenameChannel(ch);
        ctrls.appendChild(edit);

        if (channels.length > 1) {
          const del = document.createElement('button');
          del.textContent = '✕';
          del.title = 'Eliminar canal';
          del.onclick = () => deleteChannel(ch.id);
          ctrls.appendChild(del);
        }
        row.appendChild(ctrls);
      }

      list.appendChild(row);
    });

    const activeCh = channels.find(c => c.id === activeChannelId) || channels[0];
    if (activeCh) {
      $('activeChannelTitle').textContent = '# ' + activeCh.name;
      $('activeChannelDesc').textContent = activeCh.desc || 'Canal de texto';
      $('messageInput').placeholder = `Escribe un mensaje en #${activeCh.name}… (@ para mencionar)`;
    }
  }

  function switchChannel(channelId) {
    if (!channels.some(c => c.id === channelId)) return;
    activeChannelId = channelId;
    renderChannels();
    renderChannelMessages();
    closeMobileDrawers();
  }

  function syncChannelsToPeers() {
    if (!isHost) return;
    broadcastPacket({ type: 'channelsSync', channels });
  }

  function promptCreateChannel() {
    if (!isHost) return;
    showModal('Crear canal de texto', `
      <div class="field">
        <label>Nombre del canal</label>
        <input id="newChName" maxlength="20" placeholder="ej. deberes, memes, música">
      </div>
      <div class="field">
        <label>Descripción breve (opcional)</label>
        <input id="newChDesc" maxlength="50" placeholder="¿De qué trata este canal?">
      </div>
    `, [
      { label: 'Cancelar', cls: 'ghost' },
      {
        label: 'Crear canal',
        cls: 'primary',
        onClick: () => {
          const raw = ($('newChName').value || '').trim().toLowerCase().replace(/[^a-z0-9áéíóúñ-]/g, '-').replace(/-+/g, '-');
          if (!raw) return toast('Escribe un nombre válido.');
          const id = Utils.makeId('ch');
          const desc = ($('newChDesc').value || '').trim() || 'Canal de texto';
          channels.push({ id, name: raw, desc });
          messagesByChannel.set(id, []);
          syncChannelsToPeers();
          switchChannel(id);
          sendSystem(`Canal #${raw} creado por el anfitrión.`);
        }
      }
    ]);
  }

  function promptRenameChannel(ch) {
    if (!isHost) return;
    showModal('Renombrar canal', `
      <div class="field">
        <label>Nuevo nombre para #${Utils.escapeHtml(ch.name)}</label>
        <input id="renameChInput" maxlength="20" value="${Utils.escapeHtml(ch.name)}">
      </div>
    `, [
      { label: 'Cancelar', cls: 'ghost' },
      {
        label: 'Guardar',
        cls: 'primary',
        onClick: () => {
          const raw = ($('renameChInput').value || '').trim().toLowerCase().replace(/[^a-z0-9áéíóúñ-]/g, '-');
          if (!raw) return;
          ch.name = raw;
          syncChannelsToPeers();
          renderChannels();
        }
      }
    ]);
  }

  function moveChannel(idx, dir) {
    if (!isHost) return;
    const target = idx + dir;
    if (target < 0 || target >= channels.length) return;
    [channels[idx], channels[target]] = [channels[target], channels[idx]];
    syncChannelsToPeers();
    renderChannels();
  }

  function deleteChannel(chId) {
    if (!isHost || channels.length <= 1) return;
    channels = channels.filter(c => c.id !== chId);
    messagesByChannel.delete(chId);
    if (activeChannelId === chId) activeChannelId = channels[0].id;
    syncChannelsToPeers();
    renderChannels();
    renderChannelMessages();
  }

  // ==================== MIEMBROS, MODERACIÓN Y MENÚ CONTEXTUAL ====================
  function getAllMembers() {
    return [profile, ...Array.from(peersInfo.values())].filter(Boolean);
  }

  function renderMembers() {
    const members = getAllMembers();
    $('memberCount').textContent = `MIEMBROS — ${members.length}/${maxPeople}`;
    const box = $('memberList');
    box.innerHTML = '';

    members.forEach(m => {
      const isMe = m.id === profile.id;
      const muted = mutedPeers.has(m.id);
      const hasPremium = roomPremium || m.premium;

      const row = document.createElement('div');
      row.className = 'member' + (hasPremium ? ' member-premium' : '');

      const av = document.createElement('div');
      av.className = 'avatar';
      av.style.background = m.avatar.color;
      av.textContent = m.avatar.display;

      const info = document.createElement('div');
      info.className = 'member-info';

      const nameEl = document.createElement('strong');
      nameEl.textContent = m.name + (isMe ? ' (tú)' : '');
      if (hasPremium) nameEl.classList.add('premium-text');

      const roleEl = document.createElement('span');
      roleEl.className = 'member-role';
      roleEl.textContent = [
        m.isHost ? '👑 Anfitrión' : 'Miembro',
        hasPremium ? '✨ Nitro' : '',
        muted ? '🔇 Silenciado' : ''
      ].filter(Boolean).join(' · ');

      info.append(nameEl, roleEl);

      const dot = document.createElement('span');
      dot.className = 'online';

      row.append(av, info, dot);

      // Controles rápidos visibles para el anfitrión
      if (isHost && !isMe) {
        const tools = document.createElement('div');
        tools.className = 'member-tools';

        const muteBtn = document.createElement('button');
        muteBtn.textContent = muted ? '🔊' : '🔇';
        muteBtn.title = muted ? 'Quitar silencio' : 'Silenciar';
        muteBtn.onclick = e => { e.stopPropagation(); moderate(m.id, muted ? 'unmute' : 'mute'); };

        const kickBtn = document.createElement('button');
        kickBtn.textContent = '✕';
        kickBtn.title = 'Expulsar';
        kickBtn.onclick = e => { e.stopPropagation(); moderate(m.id, 'kick'); };

        tools.append(muteBtn, kickBtn);
        row.appendChild(tools);
      }

      // Menú contextual al hacer clic derecho sobre cualquier miembro
      row.oncontextmenu = e => {
        e.preventDefault();
        openMemberContextMenu(e.clientX, e.clientY, m);
      };

      box.appendChild(row);
    });

    // Actualizar banner de Premium propio
    const myPremium = roomPremium || profile.premium;
    $('premiumStatusBanner').classList.toggle('hidden', !myPremium);
  }

  function openMemberContextMenu(x, y, member) {
    const menu = $('contextMenu');
    const isMe = member.id === profile.id;
    const muted = mutedPeers.has(member.id);

    let items = [
      {
        label: '👤 Ver información del usuario',
        action: () => showUserInfoModal(member)
      },
      {
        label: `💬 Mencionar @${member.name}`,
        action: () => insertMention(member.name)
      }
    ];

    if (isHost && !isMe) {
      items.push({ divider: true });
      items.push({
        label: member.premium ? '⭐ Quitar Premium ficticio' : '👑 Dar Premium ficticio',
        action: () => toggleUserPremium(member.id)
      });
      items.push({
        label: muted ? '🔊 Quitar silencio' : '🔇 Silenciar usuario',
        action: () => moderate(member.id, muted ? 'unmute' : 'mute')
      });
      items.push({
        label: '🚪 Expulsar de la sala',
        danger: true,
        action: () => moderate(member.id, 'kick')
      });
      items.push({
        label: '⛔ Banear (sesión actual)',
        danger: true,
        action: () => moderate(member.id, 'ban')
      });
    }

    menu.innerHTML = '';
    items.forEach(it => {
      if (it.divider) {
        const hr = document.createElement('div');
        hr.className = 'ctx-divider';
        menu.appendChild(hr);
        return;
      }
      const btn = document.createElement('button');
      btn.className = 'ctx-item' + (it.danger ? ' danger' : '');
      btn.textContent = it.label;
      btn.onclick = () => {
        menu.classList.add('hidden');
        it.action();
      };
      menu.appendChild(btn);
    });

    menu.style.left = Math.min(x, window.innerWidth - 220) + 'px';
    menu.style.top = Math.min(y, window.innerHeight - 240) + 'px';
    menu.classList.remove('hidden');
  }

  function showUserInfoModal(m) {
    const hasPremium = roomPremium || m.premium;
    showModal('Información del miembro', `
      <div class="user-info-card">
        <div class="avatar avatar-lg" style="background:${m.avatar.color}">${m.avatar.display}</div>
        <div>
          <h4>${Utils.escapeHtml(m.name)}</h4>
          <p class="small">Rol: <b>${m.isHost ? 'Anfitrión de la sala' : 'Participante'}</b></p>
          <p class="small">Estado: ${mutedPeers.has(m.id) ? '🔇 Silenciado' : '🟢 Conectado'}</p>
          <p class="small">Plan: ${hasPremium ? '👑 Classcord Nitro (Ficticio)' : 'Plan Estándar'}</p>
          <p class="small">ID Sesión: <code>${Utils.escapeHtml(m.id)}</code></p>
        </div>
      </div>
    `, [{ label: 'Cerrar', cls: 'primary' }]);
  }

  function moderate(targetId, action) {
    if (!isHost) return;
    const conn = connections.get(targetId);
    const who = peersInfo.get(targetId);
    if (!conn || !who) return;

    if (action === 'mute') {
      mutedPeers.add(targetId);
      conn.send({ type: 'moderation', action: 'mute' });
      renderMembers();
      sendSystem(`🔇 ${who.name} ha sido silenciado por el anfitrión.`);
    } else if (action === 'unmute') {
      mutedPeers.delete(targetId);
      conn.send({ type: 'moderation', action: 'unmute' });
      renderMembers();
      sendSystem(`🔊 ${who.name} ya puede volver a escribir.`);
    } else if (action === 'kick' || action === 'ban') {
      if (action === 'ban') {
        bannedNames.add(who.name.toLowerCase());
      }
      try {
        conn.send({
          type: 'moderation',
          action,
          reason: action === 'ban'
            ? 'Has sido baneado de esta sala durante la sesión actual.'
            : 'El anfitrión te ha expulsado de la sala.'
        });
      } catch (e) {}
      setTimeout(() => { try { conn.close(); } catch (e) {} }, 150);
      removePeer(targetId);
      sendSystem(action === 'ban'
        ? `⛔ ${who.name} ha sido baneado de la sala (bloqueado mientras la sala siga activa).`
        : `🚪 ${who.name} ha sido expulsado de la sala.`);
    }
  }

  // ==================== SISTEMA PREMIUM FICTICIO Y RICKROLL ====================
  function toggleUserPremium(targetId) {
    if (!isHost) return;
    const m = peersInfo.get(targetId);
    if (!m) return;
    m.premium = !m.premium;
    peersInfo.set(targetId, m);
    syncMembersToPeers();
    renderMembers();
    sendSystem(`👑 ${m.name} ahora ${m.premium ? 'tiene' : 'ya no tiene'} Classcord Nitro (ficticio).`);
  }

  function openHostSettingsModal() {
    if (!isHost) return;
    showModal('👑 Panel del Anfitrión — Sala ' + roomCode, `
      <p class="small">Activa ventajas visuales de Classcord Nitro (ficticio y 100% gratuito) para toda la sala.</p>
      <label class="check" style="margin:14px 0">
        <input type="checkbox" id="toggleRoomPremiumChk" ${roomPremium ? 'checked' : ''}>
        <span>Activar Premium ficticio para toda la sala</span>
      </label>
      <p class="small">Para dar Premium individual, haz <b>clic derecho</b> sobre un miembro en la lista.</p>
    `, [
      { label: 'Cerrar', cls: 'ghost' },
      {
        label: 'Aplicar cambios',
        cls: 'primary',
        onClick: () => {
          roomPremium = $('toggleRoomPremiumChk').checked;
          syncMembersToPeers();
          renderMembers();
          sendSystem(roomPremium
            ? '👑 ¡El anfitrión ha activado Classcord Nitro para toda la sala!'
            : 'El modo Nitro de sala se ha desactivado.');
        }
      }
    ]);
  }

  // Botón "Plan gratuito" -> Pantalla completa con Rickroll y cuenta atrás de 15s
  let rickrollTimer = null;
  function triggerRickroll() {
    const overlay = $('rickrollOverlay');
    const iframe = $('rickrollIframe');
    const closeBtn = $('rickrollCloseBtn');
    const countLabel = $('rickrollCountdown');

    iframe.src = CLASSCORD_CONFIG.RICKROLL_EMBED_URL;
    overlay.classList.remove('hidden');
    closeBtn.disabled = true;

    let secondsLeft = 15;
    countLabel.textContent = `Podrás volver al chat en ${secondsLeft}s…`;
    closeBtn.textContent = `Espera ${secondsLeft}s`;

    clearInterval(rickrollTimer);
    rickrollTimer = setInterval(() => {
      secondsLeft--;
      if (secondsLeft > 0) {
        countLabel.textContent = `Podrás volver al chat en ${secondsLeft}s…`;
        closeBtn.textContent = `Espera ${secondsLeft}s`;
      } else {
        clearInterval(rickrollTimer);
        countLabel.textContent = '¡Listo! Ya puedes volver al chat.';
        closeBtn.disabled = false;
        closeBtn.textContent = '← Volver al chat';
      }
    }, 1000);
  }

  function closeRickroll() {
    clearInterval(rickrollTimer);
    $('rickrollIframe').src = '';
    $('rickrollOverlay').classList.add('hidden');
  }

  // ==================== CHAT, MENSAJES, MENCIONES E IMÁGENES ====================
  function storeAndRenderMessage(msg) {
    const chId = msg.channelId || 'general';
    if (!messagesByChannel.has(chId)) {
      messagesByChannel.set(chId, []);
    }
    const list = messagesByChannel.get(chId);
    list.push(msg);
    if (list.length > CLASSCORD_CONFIG.MAX_MESSAGES_PER_CHANNEL) {
      list.shift();
    }

    // Comprobar menciones dirigidas al usuario actual
    if (msg.text && msg.senderId !== profile.id && !msg.isSystem) {
      const lower = msg.text.toLowerCase();
      const mentionedMe = lower.includes('@' + profile.name.toLowerCase()) || lower.includes('@everyone');
      if (mentionedMe) {
        Utils.playNotificationBeep();
        toast(`🔔 ${msg.name} te ha mencionado en #${getChannelName(chId)}`);
      }
    }

    if (chId === activeChannelId) {
      appendMessageDOM(msg);
    } else {
      // Marcar visualmente canal con mensajes nuevos
      renderChannels();
    }
  }

  function getChannelName(chId) {
    const c = channels.find(x => x.id === chId);
    return c ? c.name : chId;
  }

  function renderChannelMessages() {
    const box = $('messages');
    const ch = channels.find(c => c.id === activeChannelId);
    box.innerHTML = `<div class="welcome">✦ Estás en <b>#${Utils.escapeHtml(ch ? ch.name : 'general')}</b>. ¡Comparte mensajes, GIFs o imágenes!</div>`;
    const list = messagesByChannel.get(activeChannelId) || [];
    list.forEach(m => appendMessageDOM(m));
    box.scrollTop = box.scrollHeight;
  }

  function appendMessageDOM(msg) {
    const box = $('messages');
    const knownNames = getAllMembers().map(m => m.name);

    // Detectar si el mensaje menciona al usuario actual para destacarlo
    const isMentioned = msg.text && !msg.isSystem && (
      msg.text.toLowerCase().includes('@' + profile.name.toLowerCase()) ||
      msg.text.toLowerCase().includes('@everyone')
    );

    const d = document.createElement('div');
    d.className = 'msg' + (msg.isSystem ? ' msg-system' : '') + (isMentioned ? ' msg-highlighted' : '');

    const av = document.createElement('div');
    av.className = 'avatar';
    av.style.background = msg.avatar.color;
    av.textContent = msg.avatar.display || msg.avatar.letter || '✦';

    const body = document.createElement('div');
    body.className = 'msgbody';

    const head = document.createElement('div');
    head.className = 'msghead';

    const name = document.createElement('strong');
    name.textContent = msg.name;
    if (msg.premium) name.classList.add('premium-text');

    const time = document.createElement('time');
    time.textContent = Utils.formatTime(msg.time);

    head.append(name, time);
    body.appendChild(head);

    if (msg.text) {
      const t = document.createElement('div');
      t.className = 'msgtext';
      t.innerHTML = Utils.formatMessageText(msg.text, profile.name, knownNames);
      body.appendChild(t);
    }

    if (msg.image) {
      const img = document.createElement('img');
      img.className = 'msgimage';
      img.loading = 'lazy';
      img.src = msg.image;
      img.alt = 'Contenido multimedia';
      img.onclick = () => window.open(msg.image, '_blank', 'noopener');
      body.appendChild(img);
    }

    d.append(av, body);
    box.appendChild(d);

    while (box.querySelectorAll('.msg').length > CLASSCORD_CONFIG.MAX_MESSAGES_PER_CHANNEL) {
      box.querySelector('.msg')?.remove();
    }
    box.scrollTop = box.scrollHeight;
  }

  function sendChatMessage(text, imageUrl = null) {
    if (isMuted) {
      toast('🔇 Estás silenciado por el anfitrión.');
      return;
    }

    // Restringir @everyone solo al anfitrión
    let cleanText = text || '';
    if (!isHost && /@everyone/i.test(cleanText)) {
      cleanText = cleanText.replace(/@everyone/gi, '@​everyone');
      toast('ℹ️ Solo el anfitrión puede usar @everyone.');
    }

    if (!cleanText && !imageUrl) return;

    const msg = {
      type: 'message',
      id: Utils.makeId('msg'),
      channelId: activeChannelId,
      senderId: profile.id,
      name: profile.name,
      avatar: profile.avatar,
      premium: roomPremium || profile.premium,
      text: cleanText,
      image: imageUrl,
      time: Date.now()
    };

    storeAndRenderMessage(msg);
    broadcastPacket(msg);
  }

  function sendSystem(text, targetChannelId = null) {
    const msg = {
      type: 'message',
      isSystem: true,
      id: Utils.makeId('sys'),
      channelId: targetChannelId || activeChannelId,
      senderId: 'system',
      name: 'Classcord',
      avatar: { display: '✦', color: '#9aa5ff' },
      text,
      time: Date.now()
    };
    storeAndRenderMessage(msg);
    if (isHost) broadcastPacket(msg);
  }

  // ==================== GESTIÓN DE IMÁGENES CON VISTA PREVIA OBLIGATORIA ====================
  async function handleImageSelected(file) {
    if (!file) return;
    try {
      toast('⏳ Optimizando imagen...');
      const compressed = await Utils.compressImage(
        file,
        CLASSCORD_CONFIG.IMAGE_MAX_DIMENSION,
        CLASSCORD_CONFIG.IMAGE_JPEG_QUALITY
      );
      pendingImage = compressed;
      $('imagePreviewImg').src = compressed.dataUrl;
      $('imagePreviewName').textContent = compressed.name;
      $('imagePreviewSize').textContent = `Comprimida (${compressed.sizeKB} KB) · Pulsa Enviar o Enter`;
      $('imagePreviewBar').classList.remove('hidden');
      $('messageInput').focus();
    } catch (err) {
      toast('⚠️ ' + err.message);
    }
  }

  function clearPendingImage() {
    pendingImage = null;
    $('imagePreviewImg').src = '';
    $('imagePreviewBar').classList.add('hidden');
  }

  // ==================== AUTOCOMPLETADO DE MENCIONES (@) ====================
  function updateMentionAutocomplete() {
    const input = $('messageInput');
    const popup = $('mentionAutocomplete');
    const cursor = input.selectionStart;
    const textBefore = input.value.slice(0, cursor);
    const match = textBefore.match(/(?:^|\s)@([a-zA-Z0-9_áéíóúÁÉÍÓÚñÑ-]*)$/);

    if (!match) {
      popup.classList.add('hidden');
      return;
    }

    const query = match[1].toLowerCase();
    const candidates = getAllMembers().map(m => ({
      tag: m.name,
      desc: m.isHost ? 'Anfitrión' : 'Miembro',
      avatar: m.avatar
    }));

    if (isHost) {
      candidates.unshift({
        tag: 'everyone',
        desc: 'Notificar a todos en la sala',
        avatar: { display: '📢', color: '#f59e0b' }
      });
    }

    const filtered = candidates.filter(c => c.tag.toLowerCase().startsWith(query));
    if (!filtered.length) {
      popup.classList.add('hidden');
      return;
    }

    popup.innerHTML = '';
    filtered.forEach(item => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mention-option';
      btn.innerHTML = `
        <span class="avatar avatar-xs" style="background:${item.avatar.color}">${item.avatar.display}</span>
        <strong>@${Utils.escapeHtml(item.tag)}</strong>
        <span class="small">${Utils.escapeHtml(item.desc)}</span>
      `;
      btn.onclick = () => {
        const prefix = textBefore.slice(0, textBefore.length - match[1].length - 1);
        const suffix = input.value.slice(cursor);
        input.value = `${prefix}@${item.tag} ${suffix}`;
        popup.classList.add('hidden');
        input.focus();
      };
      popup.appendChild(btn);
    });

    popup.classList.remove('hidden');
  }

  function insertMention(name) {
    const input = $('messageInput');
    input.value += (input.value && !input.value.endsWith(' ') ? ' ' : '') + `@${name} `;
    input.focus();
  }

  // ==================== BUSCADOR DE GIFS CON TENOR API ====================
  async function searchTenorGifs(query = '') {
    const grid = $('gifGrid');
    const apiKey = (CLASSCORD_CONFIG.TENOR_API_KEY || '').trim();

    if (!apiKey) {
      grid.innerHTML = `
        <div class="tenor-missing-box">
          <strong>🔑 API Key de Tenor no configurada</strong>
          <p class="small">Para activar el buscador de GIFs, abre el archivo <code>js/config.js</code> y pega tu clave gratuita en <code>TENOR_API_KEY</code>.</p>
          <p class="small">El resto del chat sigue funcionando con normalidad.</p>
        </div>
      `;
      return;
    }

    grid.innerHTML = '<div class="small">Buscando GIFs en Tenor…</div>';
    try {
      const endpoint = query.trim()
        ? `https://tenor.googleapis.com/v2/search?q=${encodeURIComponent(query)}&key=${apiKey}&client_key=${CLASSCORD_CONFIG.TENOR_CLIENT_KEY}&limit=${CLASSCORD_CONFIG.TENOR_LIMIT}&media_filter=tinygif,gif`
        : `https://tenor.googleapis.com/v2/featured?key=${apiKey}&client_key=${CLASSCORD_CONFIG.TENOR_CLIENT_KEY}&limit=${CLASSCORD_CONFIG.TENOR_LIMIT}&media_filter=tinygif,gif`;

      const res = await fetch(endpoint);
      if (!res.ok) throw new Error('Error de respuesta de Tenor (' + res.status + ')');
      const data = await res.json();
      const results = data.results || [];

      if (!results.length) {
        grid.innerHTML = '<div class="small">No se encontraron GIFs para esa búsqueda.</div>';
        return;
      }

      grid.innerHTML = '';
      results.forEach(item => {
        const previewUrl = item.media_formats?.tinygif?.url || item.media_formats?.gif?.url;
        const fullUrl = item.media_formats?.gif?.url || previewUrl;
        if (!previewUrl) return;

        const img = document.createElement('img');
        img.src = previewUrl;
        img.alt = item.content_description || 'GIF';
        img.loading = 'lazy';
        img.onclick = () => {
          sendChatMessage('', fullUrl);
          $('gifPanel').classList.add('hidden');
        };
        grid.appendChild(img);
      });
    } catch (err) {
      grid.innerHTML = `<div class="small">No se pudieron cargar los GIFs: ${Utils.escapeHtml(err.message)}</div>`;
    }
  }

  // ==================== RED P2P (PEERJS / WEBRTC) ====================
  function broadcastPacket(packet, excludePeerId = null) {
    if (isHost) {
      connections.forEach((conn, pid) => {
        if (pid !== excludePeerId && conn.open) {
          try { conn.send(packet); } catch (e) {}
        }
      });
    } else if (hostConn && hostConn.open) {
      try { hostConn.send(packet); } catch (e) {}
    }
  }

  function syncMembersToPeers() {
    if (!isHost) return;
    const list = getAllMembers();
    broadcastPacket({
      type: 'membersSync',
      members: list,
      roomPremium
    });
  }

  function removePeer(pid) {
    connections.delete(pid);
    peersInfo.delete(pid);
    mutedPeers.delete(pid);
    renderMembers();
    if (isHost) {
      syncMembersToPeers();
      ClasscordGames.onMembersChanged();
    }
  }

  function handleHostIncomingConn(conn) {
    conn.on('data', data => {
      if (!data || typeof data !== 'object') return;

      // Consulta de directorio público
      if (data.type === 'directory') {
        if (publicRoom) {
          conn.send({
            type: 'directoryInfo',
            code: roomCode,
            hostName: profile.name,
            max: maxPeople,
            count: peersInfo.size + 1,
            locked: !!roomPassword
          });
        }
        setTimeout(() => { try { conn.close(); } catch (e) {} }, 250);
        return;
      }

      // Petición de entrada a la sala
      if (data.type === 'hello') {
        const person = data.profile || {};
        const cleanPersonName = Utils.cleanName(person.name);

        if (!cleanPersonName) {
          conn.send({ type: 'reject', reason: 'Nombre inválido.' });
          conn.close();
          return;
        }
        if (bannedNames.has(cleanPersonName.toLowerCase())) {
          conn.send({ type: 'reject', reason: 'Estás baneado de esta sala.' });
          conn.close();
          return;
        }
        if (peersInfo.size >= maxPeople - 1) {
          conn.send({ type: 'reject', reason: `La sala está llena (${maxPeople}/${maxPeople}).` });
          conn.close();
          return;
        }
        if (roomPassword && data.password !== roomPassword) {
          conn.send({ type: 'reject', reason: 'Contraseña incorrecta.' });
          conn.close();
          return;
        }

        const memberObj = {
          id: conn.peer,
          name: cleanPersonName,
          avatar: person.avatar || buildAvatarObj(cleanPersonName),
          isHost: false,
          premium: false
        };

        connections.set(conn.peer, conn);
        peersInfo.set(conn.peer, memberObj);

        conn.send({
          type: 'welcome',
          assignedId: conn.peer,
          room: roomCode,
          max: maxPeople,
          publicRoom,
          roomPremium,
          channels,
          members: getAllMembers()
        });

        syncMembersToPeers();
        renderMembers();
        ClasscordGames.onMembersChanged();
        sendSystem(`👋 ${memberObj.name} se ha unido a la sala.`, 'general');
        return;
      }

      // Mensajes de chat de invitados
      if (data.type === 'message') {
        if (!peersInfo.has(conn.peer)) return;
        if (mutedPeers.has(conn.peer)) {
          conn.send({ type: 'moderation', action: 'mute' });
          return;
        }
        // Sanitizar remitente y evitar @everyone no autorizado
        const sender = peersInfo.get(conn.peer);
        data.senderId = conn.peer;
        data.name = sender.name;
        data.avatar = sender.avatar;
        data.premium = roomPremium || sender.premium;
        if (data.text && /@everyone/i.test(data.text)) {
          data.text = data.text.replace(/@everyone/gi, '@​everyone');
        }

        storeAndRenderMessage(data);
        broadcastPacket(data, conn.peer);
        return;
      }

      // Paquetes de minijuegos
      if (data.type === 'game') {
        ClasscordGames.handlePacket(data.payload, conn.peer);
      }
    });

    conn.on('close', () => {
      const p = peersInfo.get(conn.peer);
      removePeer(conn.peer);
      if (p) sendSystem(`👋 ${p.name} ha salido de la sala.`, 'general');
    });

    conn.on('error', () => removePeer(conn.peer));
  }

  function startHost() {
    const name = Utils.cleanName($('createName').value);
    if (!name) {
      toast('Escribe tu nombre antes de crear una sala.');
      $('createName').focus();
      return;
    }

    maxPeople = Math.max(2, Math.min(CLASSCORD_CONFIG.MAX_ROOM_CAPACITY, Number($('capacity').value) || 10));
    roomPassword = $('createPass').value;
    publicRoom = $('publicRoom').checked;
    isHost = true;
    roomPremium = false;
    roomCode = Utils.makeCode(6);

    $('createBtn').disabled = true;
    $('createBtn').textContent = 'Creando sala…';

    peer = new Peer(Utils.peerIdFromCode(roomCode), CLASSCORD_CONFIG.PEER_OPTIONS);

    peer.on('open', id => {
      profile = {
        id,
        name,
        avatar: buildAvatarObj(name),
        isHost: true,
        premium: false
      };
      initDefaultChannels();
      enterChatScreen();
      sendSystem(`🚀 Sala ${roomCode} creada (${publicRoom ? 'pública' : 'privada'}, máx. ${maxPeople} personas). Mantén esta pestaña abierta para que la sala siga activa.`);
      $('createBtn').disabled = false;
      $('createBtn').innerHTML = 'Crear sala <span>→</span>';
    });

    peer.on('connection', conn => {
      handleHostIncomingConn(conn);
    });

    peer.on('error', err => {
      console.error(err);
      toast('Error al conectar con el servidor de señalización. Inténtalo de nuevo.');
      $('createBtn').disabled = false;
      $('createBtn').innerHTML = 'Crear sala <span>→</span>';
      try { peer.destroy(); } catch (e) {}
    });

    peer.on('disconnected', () => {
      if (peer && !peer.destroyed) peer.reconnect();
    });
  }

  function startJoin() {
    const name = Utils.cleanName($('joinName').value);
    const code = ($('roomCode').value || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');

    if (!name || !code) {
      toast('Escribe tu nombre y el código de la sala.');
      return;
    }

    roomCode = code;
    roomPassword = $('joinPass').value;
    isHost = false;

    $('joinBtn').disabled = true;
    $('joinBtn').textContent = 'Conectando…';

    peer = new Peer(CLASSCORD_CONFIG.PEER_OPTIONS);

    peer.on('open', myPeerId => {
      profile = {
        id: myPeerId,
        name,
        avatar: buildAvatarObj(name),
        isHost: false,
        premium: false
      };

      hostConn = peer.connect(Utils.peerIdFromCode(roomCode), { reliable: true });

      hostConn.on('open', () => {
        hostConn.send({
          type: 'hello',
          profile,
          password: roomPassword
        });
      });

      hostConn.on('data', data => {
        if (!data || typeof data !== 'object') return;

        if (data.type === 'reject') {
          toast('⛔ ' + data.reason);
          hostConn.close();
          peer.destroy();
          $('joinBtn').disabled = false;
          $('joinBtn').innerHTML = 'Unirme a la sala <span>→</span>';
          return;
        }

        if (data.type === 'welcome') {
          maxPeople = data.max || 10;
          publicRoom = !!data.publicRoom;
          roomPremium = !!data.roomPremium;
          channels = data.channels || [];
          messagesByChannel.clear();
          channels.forEach(c => messagesByChannel.set(c.id, []));
          activeChannelId = channels[0]?.id || 'general';

          peersInfo.clear();
          (data.members || []).forEach(m => {
            if (m.id === profile.id) profile.premium = m.premium;
            else peersInfo.set(m.id, m);
          });

          enterChatScreen();
          sendSystem(`✨ Te has unido a la sala ${roomCode}.`);
          $('joinBtn').disabled = false;
          $('joinBtn').innerHTML = 'Unirme a la sala <span>→</span>';
          return;
        }

        if (data.type === 'membersSync') {
          roomPremium = !!data.roomPremium;
          peersInfo.clear();
          (data.members || []).forEach(m => {
            if (m.id === profile.id) profile.premium = m.premium;
            else peersInfo.set(m.id, m);
          });
          renderMembers();
          return;
        }

        if (data.type === 'channelsSync') {
          channels = data.channels || channels;
          channels.forEach(c => {
            if (!messagesByChannel.has(c.id)) messagesByChannel.set(c.id, []);
          });
          if (!channels.some(c => c.id === activeChannelId)) {
            activeChannelId = channels[0]?.id || 'general';
            renderChannelMessages();
          }
          renderChannels();
          return;
        }

        if (data.type === 'message') {
          storeAndRenderMessage(data);
          return;
        }

        if (data.type === 'moderation') {
          if (data.action === 'mute') {
            isMuted = true;
            $('messageInput').disabled = true;
            $('sendBtn').disabled = true;
            toast('🔇 El anfitrión te ha silenciado.');
          } else if (data.action === 'unmute') {
            isMuted = false;
            $('messageInput').disabled = false;
            $('sendBtn').disabled = false;
            toast('🔊 Ya puedes volver a escribir.');
          } else if (data.action === 'kick' || data.action === 'ban') {
            toast(data.reason || 'Has sido expulsado.');
            setTimeout(leaveRoom, 400);
          }
          return;
        }

        if (data.type === 'game') {
          ClasscordGames.handlePacket(data.payload, 'host');
        }
      });

      hostConn.on('close', () => {
        if (!$('chat').classList.contains('hidden')) {
          toast('⚠️ Se perdió la conexión con el anfitrión.');
          sendSystem('Conexión perdida: el anfitrión ha cerrado la sala o se ha desconectado.');
        }
      });

      hostConn.on('error', () => {
        toast('No se pudo conectar. Revisa el código y que el anfitrión siga conectado.');
        $('joinBtn').disabled = false;
        $('joinBtn').innerHTML = 'Unirme a la sala <span>→</span>';
      });
    });

    peer.on('error', () => {
      toast('Sala no encontrada o sin conexión. Comprueba el código.');
      $('joinBtn').disabled = false;
      $('joinBtn').innerHTML = 'Unirme a la sala <span>→</span>';
    });
  }

  function enterChatScreen() {
    $('landing').classList.add('hidden');
    $('chat').classList.remove('hidden');

    $('sideRoom').textContent = roomCode;
    $('roomPrivacyTag').textContent = publicRoom ? '🌐 Pública' : '🔒 Privada';
    $('sideMeta').textContent = `${isHost ? 'Anfitrión' : 'Invitado'} · Máx. ${maxPeople}`;
    $('myName').textContent = profile.name;
    $('myRoleLabel').textContent = isHost ? '👑 Anfitrión' : 'En línea';
    $('myAvatar').textContent = profile.avatar.display;
    $('myAvatar').style.background = profile.avatar.color;

    // Mostrar controles exclusivos del anfitrión
    document.querySelectorAll('.host-only').forEach(el => {
      el.classList.toggle('hidden', !isHost);
    });

    renderChannels();
    renderChannelMessages();
    renderMembers();
  }

  function leaveRoom() {
    ClasscordGames.closeGame(true);
    closeRickroll();
    clearPendingImage();

    if (peer) {
      try { peer.destroy(); } catch (e) {}
    }
    peer = null;
    connections.clear();
    peersInfo.clear();
    bannedNames.clear();
    mutedPeers.clear();
    messagesByChannel.clear();
    isMuted = false;
    hostConn = null;
    isHost = false;

    $('messageInput').disabled = false;
    $('sendBtn').disabled = false;
    $('chat').classList.add('hidden');
    $('landing').classList.remove('hidden');
  }

  // ==================== DESCUBRIMIENTO DE SALAS PÚBLICAS ====================
  function refreshPublicRooms() {
    const box = $('publicRooms');
    box.innerHTML = '<div class="small">Consultando salas públicas disponibles…</div>';

    if (peer && !peer.destroyed) {
      box.innerHTML = '<div class="small">Sal de la sala actual para explorar otras salas.</div>';
      return;
    }

    const scanner = new Peer(CLASSCORD_CONFIG.PEER_OPTIONS);
    scanner.on('open', () => {
      // Nota: El servidor público 0.peerjs.com suele desactivar listAllPeers por privacidad/carga.
      if (typeof scanner.listAllPeers !== 'function') {
        box.innerHTML = '<div class="small">ℹ️ El servidor de señalización público no expone el listado global de salas. Usa un <b>código de invitación</b> para entrar al instante.</div>';
        scanner.destroy();
        return;
      }

      scanner.listAllPeers(ids => {
        const roomIds = (ids || []).filter(id => id.startsWith('classcord-v03-'));
        if (!roomIds.length) {
          box.innerHTML = '<div class="small">No hay salas públicas listadas ahora mismo. Puedes crear una o entrar con un código de invitación.</div>';
          scanner.destroy();
          return;
        }

        let found = [];
        let pending = roomIds.length;
        const done = () => {
          if (--pending === 0) {
            scanner.destroy();
            renderPublicRoomsList(found);
          }
        };

        roomIds.forEach(id => {
          const c = scanner.connect(id, { reliable: true });
          let settled = false;
          const finish = () => { if (!settled) { settled = true; done(); } };
          c.on('open', () => c.send({ type: 'directory' }));
          c.on('data', d => { if (d.type === 'directoryInfo') found.push(d); c.close(); finish(); });
          c.on('error', finish);
          setTimeout(() => { try { c.close(); } catch (e) {} finish(); }, 1800);
        });
      });
    });

    scanner.on('error', () => {
      box.innerHTML = '<div class="small">ℹ️ Listado público no disponible en este servidor. Introduce el <b>código de invitación</b> arriba para unirte.</div>';
      try { scanner.destroy(); } catch (e) {}
    });
  }

  function renderPublicRoomsList(rooms) {
    const box = $('publicRooms');
    box.innerHTML = '';
    if (!rooms.length) {
      box.innerHTML = '<div class="small">No hay salas públicas disponibles. ¡Crea una o entra con código!</div>';
      return;
    }
    rooms.forEach(r => {
      const el = document.createElement('div');
      el.className = 'room-entry';
      el.innerHTML = `
        <div class="room-info">
          <strong>Sala ${Utils.escapeHtml(r.code)}</strong>
          <span>Anfitrión: ${Utils.escapeHtml(r.hostName || 'Anónimo')} · ${r.count}/${r.max} · ${r.locked ? '🔒 Privada' : 'Abierta'}</span>
        </div>
      `;
      const btn = document.createElement('button');
      btn.textContent = 'Entrar';
      btn.onclick = () => {
        $('roomCode').value = r.code;
        $('joinName').focus();
        toast(`Código ${r.code} seleccionado. Escribe tu nombre y pulsa Unirme.`);
      };
      el.appendChild(btn);
      box.appendChild(el);
    });
  }

  // ==================== NAVEGACIÓN MÓVIL Y EVENTOS ====================
  function closeMobileDrawers() {
    $('leftSidebar').classList.remove('open');
    $('rightSidebar').classList.remove('open');
    $('mobileBackdrop').classList.add('hidden');
  }

  function initEvents() {
    $('landingThemeBtn').onclick = toggleTheme;
    $('landingAccentBtn').onclick = cycleAccent;
    $('refreshRooms').onclick = refreshPublicRooms;
    $('createBtn').onclick = startHost;
    $('joinBtn').onclick = startJoin;
    $('leaveBtn').onclick = leaveRoom;

    $('addChannelBtn').onclick = promptCreateChannel;
    $('hostSettingsBtn').onclick = openHostSettingsModal;
    $('freePlanBtn').onclick = triggerRickroll;
    $('rickrollCloseBtn').onclick = closeRickroll;

    // Editar apariencia dentro del chat
    $('editProfileBtn').onclick = () => {
      showModal('Apariencia y Perfil', `
        <p class="small">Personaliza el aspecto de la interfaz en tiempo real:</p>
        <div class="row" style="margin-top:12px">
          <button type="button" class="ghost" id="modalThemeToggle">🌓 Cambiar Tema Claro/Oscuro</button>
          <button type="button" class="ghost" id="modalAccentToggle">🎨 Cambiar Color de Acento</button>
        </div>
      `, [{ label: 'Listo', cls: 'primary' }]);
      $('modalThemeToggle').onclick = toggleTheme;
      $('modalAccentToggle').onclick = cycleAccent;
    };

    // Invitar con enlace y código
    $('inviteBtn').onclick = () => {
      const url = location.href.split('#')[0] + '#' + roomCode;
      const text = `¡Únete a mi sala en Classcord!
Código: ${roomCode}
Enlace directo: ${url}`;
      if (navigator.clipboard) {
        navigator.clipboard.writeText(text)
          .then(() => toast('📋 Enlace y código de invitación copiados'))
          .catch(() => prompt('Copia la invitación:', text));
      } else {
        prompt('Copia la invitación:', text);
      }
    };

    // Envío de mensaje (texto + imagen en vista previa si existe)
    $('sendBtn').onclick = () => {
      const text = $('messageInput').value.trim();
      const imgData = pendingImage ? pendingImage.dataUrl : null;
      if (!text && !imgData) return;

      sendChatMessage(text, imgData);
      $('messageInput').value = '';
      $('messageInput').style.height = 'auto';
      $('mentionAutocomplete').classList.add('hidden');
      clearPendingImage();
    };

    $('messageInput').addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        $('sendBtn').click();
      }
    });

    $('messageInput').addEventListener('input', e => {
      e.target.style.height = 'auto';
      e.target.style.height = Math.min(e.target.scrollHeight, 130) + 'px';
      updateMentionAutocomplete();
    });

    // Panel de Emojis
    const emojiPanel = $('emojiPanel');
    Utils.EMOJIS.forEach(em => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = em;
      b.onclick = () => {
        const t = $('messageInput');
        const pos = t.selectionStart;
        t.value = t.value.slice(0, pos) + em + t.value.slice(t.selectionEnd);
        t.focus();
        t.selectionStart = t.selectionEnd = pos + em.length;
        emojiPanel.classList.add('hidden');
      };
      emojiPanel.appendChild(b);
    });

    $('emojiBtn').onclick = e => {
      e.stopPropagation();
      $('gifPanel').classList.add('hidden');
      emojiPanel.classList.toggle('hidden');
    };

    // Panel de GIFs Tenor
    $('gifBtn').onclick = e => {
      e.stopPropagation();
      emojiPanel.classList.add('hidden');
      $('gifPanel').classList.toggle('hidden');
      if (!$('gifPanel').classList.contains('hidden')) {
        $('gifSearchInput').focus();
        searchTenorGifs($('gifSearchInput').value);
      }
    };
    $('closeGifBtn').onclick = () => $('gifPanel').classList.add('hidden');

    let gifSearchTimer = null;
    $('gifSearchInput').addEventListener('input', e => {
      clearTimeout(gifSearchTimer);
      gifSearchTimer = setTimeout(() => searchTenorGifs(e.target.value), 400);
    });

    // Selección y pegado de imágenes (SIEMPRE pasan por vista previa, nunca envío automático)
    $('imageBtn').onclick = () => $('fileInput').click();
    $('fileInput').onchange = e => {
      if (e.target.files[0]) handleImageSelected(e.target.files[0]);
      e.target.value = '';
    };
    $('cancelImageBtn').onclick = clearPendingImage;

    document.addEventListener('paste', e => {
      if ($('chat').classList.contains('hidden')) return;
      const items = e.clipboardData?.items || [];
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          e.preventDefault();
          handleImageSelected(item.getAsFile());
          break;
        }
      }
    });

    // Botones de Minijuegos
    document.querySelectorAll('.activity-btn').forEach(btn => {
      btn.onclick = () => {
        closeMobileDrawers();
        ClasscordGames.openGame(btn.dataset.game);
      };
    });

    // Drawers en móvil
    $('toggleChannelsBtn').onclick = () => {
      $('leftSidebar').classList.add('open');
      $('mobileBackdrop').classList.remove('hidden');
    };
    $('toggleMembersBtn').onclick = () => {
      $('rightSidebar').classList.add('open');
      $('mobileBackdrop').classList.remove('hidden');
    };
    $('mobileBackdrop').onclick = closeMobileDrawers;

    // Cerrar popovers al hacer clic fuera
    document.addEventListener('click', e => {
      if (!e.target.closest('#contextMenu')) $('contextMenu').classList.add('hidden');
      if (!e.target.closest('#emojiPanel') && !e.target.closest('#emojiBtn')) emojiPanel.classList.add('hidden');
      if (!e.target.closest('#gifPanel') && !e.target.closest('#gifBtn')) $('gifPanel').classList.add('hidden');
    });

    // Conectar módulo de minijuegos con la red P2P
    ClasscordGames.init({
      isHost: () => isHost,
      getSelf: () => profile,
      getAllMembers,
      getMemberById: id => (id === profile.id ? profile : peersInfo.get(id)),
      toast,
      sendSystem: txt => sendSystem(txt),
      sendGamePacket: payload => broadcastPacket({ type: 'game', payload }),
      sendGamePacketTo: (peerId, payload) => {
        const c = connections.get(peerId);
        if (c && c.open) c.send({ type: 'game', payload });
      },
      relayGamePacket: (payload, excludePeerId) => {
        broadcastPacket({ type: 'game', payload }, excludePeerId);
      }
    });

    // Detectar código en el hash de la URL (#XXXXXX)
    if (location.hash.length > 1) {
      const hashCode = location.hash.slice(1).toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (hashCode) {
        $('roomCode').value = hashCode;
        toast(`Código ${hashCode} detectado desde el enlace. Escribe tu nombre para entrar.`);
      }
    }
  }

  // Arranque
  initLandingPickers();
  initEvents();
  setTimeout(refreshPublicRooms, 800);
})();
