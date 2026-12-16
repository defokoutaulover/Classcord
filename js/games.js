/**
 * CLASSCORD v0.3 BETA - MINIJUEGOS SINCRONIZADOS (ACTIVITIES)
 * Incluye:
 * 1. Dibuja y adivina (Pizarra compartida en tiempo real + puntuación)
 * 2. Trivia rápida (Preguntas de cultura general + clasificación)
 * 3. Cadena de palabras (Turnos sincronizados y validación)
 */
const ClasscordGames = (() => {
  const DRAW_WORDS = [
    'Gato', 'Cohete', 'Pizza', 'Guitarra', 'Castillo', 'Pingüino',
    'Volcán', 'Submarino', 'Unicornio', 'Robot', 'Dinosaurio', 'Helado',
    'Telescopio', 'Bicicleta', 'Fantasma', 'Reloj', 'Montaña', 'Dragón'
  ];

  const TRIVIA_QUESTIONS = [
    { q: '¿Cuál es el planeta más grande del sistema solar?', opts: ['Marte', 'Júpiter', 'Saturno', 'Neptuno'], a: 1 },
    { q: '¿En qué año llegó el ser humano a la Luna por primera vez?', opts: ['1965', '1969', '1972', '1959'], a: 1 },
    { q: '¿Cuál es el elemento químico con símbolo "Au"?', opts: ['Plata', 'Aluminio', 'Oro', 'Argón'], a: 2 },
    { q: '¿Qué país tiene forma de bota?', opts: ['Grecia', 'Portugal', 'Italia', 'Croacia'], a: 2 },
    { q: '¿Cuántos huesos tiene aproximadamente un cuerpo humano adulto?', opts: ['206', '185', '250', '312'], a: 0 },
    { q: '¿Cuál es el océano más grande de la Tierra?', opts: ['Atlántico', 'Índico', 'Ártico', 'Pacífico'], a: 3 },
    { q: '¿Quién pintó "La noche estrellada"?', opts: ['Picasso', 'Van Gogh', 'Dalí', 'Monet'], a: 1 },
    { q: '¿Cuál es la capital de Japón?', opts: ['Kioto', 'Osaka', 'Tokio', 'Seúl'], a: 2 }
  ];

  let callbacks = null;
  let activeGame = null; // 'draw' | 'trivia' | 'words' | null

  // Estado sincronizado del juego
  let state = {
    type: null,
    scores: {}, // { peerId: { name, pts } }
    // Dibuja y adivina
    drawerId: null,
    drawerName: '',
    secretWord: '',
    guessedBy: [],
    // Trivia
    qIndex: 0,
    answeredBy: {},
    questionStart: 0,
    // Cadena de palabras
    currentWord: 'CLASSCORD',
    usedWords: ['CLASSCORD'],
    turnIndex: 0,
    turnOrder: []
  };

  let isDrawing = false;
  let lastPt = null;
  let brushColor = '#ffffff';
  let brushSize = 4;

  function init(cb) {
    callbacks = cb;
  }

  function getContainer() {
    return document.getElementById('gameContainer');
  }

  function openGame(gameType) {
    const me = callbacks.getSelf();
    if (!callbacks.isHost()) {
      // Si es invitado, abre la vista si ya existe o avisa que el anfitrión inicia la partida
      if (state.type === gameType) {
        activeGame = gameType;
        render();
      } else {
        callbacks.toast('Pide al anfitrión que inicie este minijuego para toda la sala.');
      }
      return;
    }

    activeGame = gameType;
    const members = callbacks.getAllMembers();
    const scores = {};
    members.forEach(m => {
      scores[m.id] = { name: m.name, pts: state.scores[m.id]?.pts || 0 };
    });

    if (gameType === 'draw') {
      const randomMember = members[Math.floor(Math.random() * members.length)];
      const word = DRAW_WORDS[Math.floor(Math.random() * DRAW_WORDS.length)];
      state = {
        ...state,
        type: 'draw',
        scores,
        drawerId: randomMember.id,
        drawerName: randomMember.name,
        secretWord: word,
        guessedBy: []
      };
    } else if (gameType === 'trivia') {
      state = {
        ...state,
        type: 'trivia',
        scores,
        qIndex: Math.floor(Math.random() * TRIVIA_QUESTIONS.length),
        answeredBy: {},
        questionStart: Date.now()
      };
    } else if (gameType === 'words') {
      const starters = ['SOL', 'CASA', 'GATO', 'LUNA', 'NUBE', 'FUEGO', 'LIBRO'];
      const startWord = starters[Math.floor(Math.random() * starters.length)];
      state = {
        ...state,
        type: 'words',
        scores,
        currentWord: startWord,
        usedWords: [startWord],
        turnOrder: members.map(m => ({ id: m.id, name: m.name })),
        turnIndex: 0
      };
    }

    broadcastState(true);
    render();
    callbacks.sendSystem(`🎮 ${me.name} ha iniciado el minijuego: ${getGameTitle(gameType)}`);
  }

  function closeGame(fromNetwork = false) {
    activeGame = null;
    state.type = null;
    const box = getContainer();
    if (box) {
      box.classList.add('hidden');
      box.innerHTML = '';
    }
    if (!fromNetwork && callbacks.isHost()) {
      callbacks.sendGamePacket({ action: 'close' });
    }
  }

  function getGameTitle(t) {
    if (t === 'draw') return '🎨 Dibuja y adivina';
    if (t === 'trivia') return '🧠 Trivia rápida';
    if (t === 'words') return '🔤 Cadena de palabras';
    return 'Minijuego';
  }

  function broadcastState(clearCanvas = false) {
    if (!callbacks.isHost()) return;
    // Ocultar palabra secreta a quienes no dibujan enviando versión filtrada
    const members = callbacks.getAllMembers();
    members.forEach(m => {
      if (m.id === callbacks.getSelf().id) return;
      const safeState = {
        ...state,
        secretWord: (state.type === 'draw' && m.id !== state.drawerId)
          ? '_'.repeat(state.secretWord.length)
          : state.secretWord
      };
      callbacks.sendGamePacketTo(m.id, { action: 'sync', state: safeState, clearCanvas });
    });
  }

  function handlePacket(pkt, fromId) {
    if (!pkt) return;

    if (pkt.action === 'close') {
      closeGame(true);
      return;
    }

    if (pkt.action === 'sync') {
      state = pkt.state;
      activeGame = state.type;
      render();
      if (pkt.clearCanvas) clearBoardLocal();
      return;
    }

    if (pkt.action === 'stroke') {
      drawLineLocal(pkt.x0, pkt.y0, pkt.x1, pkt.y1, pkt.color, pkt.size);
      if (callbacks.isHost()) {
        callbacks.relayGamePacket(pkt, fromId);
      }
      return;
    }

    if (pkt.action === 'clearCanvas') {
      clearBoardLocal();
      if (callbacks.isHost()) {
        callbacks.relayGamePacket(pkt, fromId);
      }
      return;
    }

    // Acciones que procesa el anfitrión como autoridad de la partida
    if (callbacks.isHost()) {
      if (pkt.action === 'guessWord' && state.type === 'draw') {
        processDrawGuess(fromId, pkt.guess);
      } else if (pkt.action === 'triviaAnswer' && state.type === 'trivia') {
        processTriviaAnswer(fromId, pkt.optionIndex);
      } else if (pkt.action === 'submitWord' && state.type === 'words') {
        processChainWord(fromId, pkt.word);
      }
    }
  }

  // ==================== LÓGICA DIBUJA Y ADIVINA ====================
  function processDrawGuess(playerId, rawGuess) {
    if (state.type !== 'draw') return;
    if (playerId === state.drawerId || state.guessedBy.includes(playerId)) return;
    const cleanGuess = (rawGuess || '').trim().toLowerCase();
    const target = (state.secretWord || '').trim().toLowerCase();
    if (!cleanGuess) return;

    const player = callbacks.getMemberById(playerId);
    const playerName = player ? player.name : 'Jugador';

    if (cleanGuess === target) {
      state.guessedBy.push(playerId);
      if (!state.scores[playerId]) state.scores[playerId] = { name: playerName, pts: 0 };
      if (!state.scores[state.drawerId]) state.scores[state.drawerId] = { name: state.drawerName, pts: 0 };
      state.scores[playerId].pts += 100;
      state.scores[state.drawerId].pts += 50;

      callbacks.sendSystem(`🎉 ¡${playerName} ha adivinado la palabra secreta (+100 pts)!`);
      broadcastState(false);
      render();
    } else {
      callbacks.sendSystem(`🎨 [${playerName} intentó]: ${rawGuess}`);
    }
  }

  function nextDrawRound() {
    if (!callbacks.isHost()) return;
    const members = callbacks.getAllMembers();
    const currentIdx = members.findIndex(m => m.id === state.drawerId);
    const nextMember = members[(currentIdx + 1) % members.length];
    const word = DRAW_WORDS[Math.floor(Math.random() * DRAW_WORDS.length)];
    state.drawerId = nextMember.id;
    state.drawerName = nextMember.name;
    state.secretWord = word;
    state.guessedBy = [];
    clearBoardLocal();
    broadcastState(true);
    render();
    callbacks.sendSystem(`🎨 Nuevo turno de dibujo para ${nextMember.name}.`);
  }

  // ==================== LÓGICA TRIVIA ====================
  function processTriviaAnswer(playerId, optionIndex) {
    if (state.type !== 'trivia') return;
    if (state.answeredBy[playerId] !== undefined) return;
    const q = TRIVIA_QUESTIONS[state.qIndex];
    if (!q) return;

    const player = callbacks.getMemberById(playerId);
    const playerName = player ? player.name : 'Jugador';
    state.answeredBy[playerId] = optionIndex;

    if (!state.scores[playerId]) state.scores[playerId] = { name: playerName, pts: 0 };
    if (optionIndex === q.a) {
      state.scores[playerId].pts += 100;
      callbacks.sendSystem(`✅ ¡${playerName} acertó la pregunta de Trivia (+100 pts)!`);
    } else {
      callbacks.sendSystem(`❌ ${playerName} falló la pregunta de Trivia.`);
    }

    broadcastState(false);
    render();
  }

  function nextTriviaQuestion() {
    if (!callbacks.isHost()) return;
    state.qIndex = (state.qIndex + 1) % TRIVIA_QUESTIONS.length;
    state.answeredBy = {};
    state.questionStart = Date.now();
    broadcastState(false);
    render();
  }

  // ==================== LÓGICA CADENA DE PALABRAS ====================
  function processChainWord(playerId, rawWord) {
    if (state.type !== 'words') return;
    const currentTurn = state.turnOrder[state.turnIndex % state.turnOrder.length];
    if (!currentTurn || currentTurn.id !== playerId) return;

    const word = (rawWord || '').trim().toUpperCase().replace(/[^A-ZÁÉÍÓÚÑ]/g, '');
    const requiredLetter = state.currentWord.slice(-1);

    if (word.length < 3) {
      callbacks.sendSystem(`⚠️ La palabra debe tener al menos 3 letras.`);
      return;
    }
    if (word[0] !== requiredLetter) {
      callbacks.sendSystem(`⚠️ ${currentTurn.name}: la palabra debe empezar por "${requiredLetter}".`);
      return;
    }
    if (state.usedWords.includes(word)) {
      callbacks.sendSystem(`⚠️ La palabra "${word}" ya se ha usado.`);
      return;
    }

    state.currentWord = word;
    state.usedWords.push(word);
    if (!state.scores[playerId]) state.scores[playerId] = { name: currentTurn.name, pts: 0 };
    state.scores[playerId].pts += word.length * 10;
    state.turnIndex = (state.turnIndex + 1) % state.turnOrder.length;

    callbacks.sendSystem(`🔤 ${currentTurn.name} jugó "${word}" (+${word.length * 10} pts). Siguiente letra: "${word.slice(-1)}"`);
    broadcastState(false);
    render();
  }

  // ==================== RENDERIZADO DE INTERFAZ DE JUEGOS ====================
  function renderScoreboard() {
    const list = Object.values(state.scores).sort((a, b) => b.pts - a.pts);
    return list.map((s, idx) =>
      `<span class="score-chip">${idx === 0 ? '🏆 ' : ''}${Utils.escapeHtml(s.name)}: <b>${s.pts}</b></span>`
    ).join('');
  }

  function render() {
    const box = getContainer();
    if (!box || !activeGame) return;
    box.classList.remove('hidden');
    const me = callbacks.getSelf();
    const host = callbacks.isHost();

    if (activeGame === 'draw') {
      const amDrawer = state.drawerId === me.id;
      const wordDisplay = amDrawer
        ? `Tu palabra: <strong class="secret-word">${Utils.escapeHtml(state.secretWord)}</strong>`
        : `Dibuja <strong>${Utils.escapeHtml(state.drawerName)}</strong> · Pista: <strong class="secret-word">${state.secretWord.split('').join(' ')}</strong>`;

      box.innerHTML = `
        <div class="game-header">
          <div>
            <strong>🎨 Dibuja y adivina</strong>
            <div class="small">${wordDisplay}</div>
          </div>
          <div class="game-actions">
            ${host ? '<button class="ghost" id="nextDrawBtn">Siguiente turno ↻</button>' : ''}
            <button class="ghost danger-ghost" id="closeGameBtn">Cerrar</button>
          </div>
        </div>
        <div class="scoreboard">${renderScoreboard()}</div>
        <div class="draw-area">
          <canvas id="drawCanvas" width="640" height="250"></canvas>
          ${amDrawer ? `
            <div class="draw-toolbar">
              <div class="draw-colors">
                ${['#ffffff','#ff647c','#ffd166','#06d6a0','#7584ff','#111318'].map(c =>
                  `<button class="color-dot ${brushColor === c ? 'active' : ''}" data-c="${c}" style="background:${c}"></button>`
                ).join('')}
              </div>
              <button class="ghost" id="clearCanvasBtn">🧹 Limpiar</button>
            </div>
          ` : `
            <div class="guess-bar">
              <input id="drawGuessInput" placeholder="Escribe aquí tu respuesta para adivinar..." ${state.guessedBy.includes(me.id) ? 'disabled' : ''}>
              <button class="send" id="drawGuessBtn" ${state.guessedBy.includes(me.id) ? 'disabled' : ''}>Adivinar</button>
            </div>
          `}
        </div>
      `;

      bindCanvasEvents(amDrawer);
      if (host) {
        const nb = document.getElementById('nextDrawBtn');
        if (nb) nb.onclick = nextDrawRound;
      }
      const gb = document.getElementById('drawGuessBtn');
      const gi = document.getElementById('drawGuessInput');
      if (gb && gi) {
        const sendGuess = () => {
          const val = gi.value.trim();
          if (!val) return;
          gi.value = '';
          if (host) processDrawGuess(me.id, val);
          else callbacks.sendGamePacket({ action: 'guessWord', guess: val });
        };
        gb.onclick = sendGuess;
        gi.onkeydown = e => { if (e.key === 'Enter') sendGuess(); };
      }
    }

    if (activeGame === 'trivia') {
      const q = TRIVIA_QUESTIONS[state.qIndex] || TRIVIA_QUESTIONS[0];
      const myAns = state.answeredBy[me.id];
      box.innerHTML = `
        <div class="game-header">
          <div>
            <strong>🧠 Trivia rápida</strong>
            <div class="small">Responde antes que tus amigos</div>
          </div>
          <div class="game-actions">
            ${host ? '<button class="ghost" id="nextTriviaBtn">Siguiente pregunta ↻</button>' : ''}
            <button class="ghost danger-ghost" id="closeGameBtn">Cerrar</button>
          </div>
        </div>
        <div class="scoreboard">${renderScoreboard()}</div>
        <div class="trivia-box">
          <h4>${Utils.escapeHtml(q.q)}</h4>
          <div class="trivia-options">
            ${q.opts.map((opt, idx) => {
              let cls = 'trivia-opt';
              if (myAns !== undefined) {
                if (idx === q.a) cls += ' correct';
                else if (idx === myAns) cls += ' wrong';
              }
              return `<button class="${cls}" data-idx="${idx}" ${myAns !== undefined ? 'disabled' : ''}>${Utils.escapeHtml(opt)}</button>`;
            }).join('')}
          </div>
        </div>
      `;
      box.querySelectorAll('.trivia-opt').forEach(btn => {
        btn.onclick = () => {
          const idx = Number(btn.dataset.idx);
          if (host) processTriviaAnswer(me.id, idx);
          else callbacks.sendGamePacket({ action: 'triviaAnswer', optionIndex: idx });
        };
      });
      if (host) {
        const nt = document.getElementById('nextTriviaBtn');
        if (nt) nt.onclick = nextTriviaQuestion;
      }
    }

    if (activeGame === 'words') {
      const turn = state.turnOrder[state.turnIndex % Math.max(1, state.turnOrder.length)] || { id: me.id, name: me.name };
      const isMyTurn = turn.id === me.id;
      const needed = state.currentWord.slice(-1);

      box.innerHTML = `
        <div class="game-header">
          <div>
            <strong>🔤 Cadena de palabras</strong>
            <div class="small">Turno de: <b>${Utils.escapeHtml(turn.name)}</b> ${isMyTurn ? '(¡Te toca!)' : ''}</div>
          </div>
          <div class="game-actions">
            <button class="ghost danger-ghost" id="closeGameBtn">Cerrar</button>
          </div>
        </div>
        <div class="scoreboard">${renderScoreboard()}</div>
        <div class="words-box">
          <div class="word-current">Última palabra: <span>${Utils.escapeHtml(state.currentWord)}</span> → Empieza por <strong>${needed}</strong></div>
          <div class="guess-bar">
            <input id="chainWordInput" placeholder="${isMyTurn ? 'Escribe una palabra que empiece por ' + needed : 'Esperando el turno de ' + turn.name + '...'}" ${!isMyTurn ? 'disabled' : ''}>
            <button class="send" id="chainWordBtn" ${!isMyTurn ? 'disabled' : ''}>Enviar</button>
          </div>
        </div>
      `;

      const wb = document.getElementById('chainWordBtn');
      const wi = document.getElementById('chainWordInput');
      if (wb && wi && isMyTurn) {
        const submit = () => {
          const w = wi.value.trim();
          if (!w) return;
          wi.value = '';
          if (host) processChainWord(me.id, w);
          else callbacks.sendGamePacket({ action: 'submitWord', word: w });
        };
        wb.onclick = submit;
        wi.onkeydown = e => { if (e.key === 'Enter') submit(); };
      }
    }

    const closeBtn = document.getElementById('closeGameBtn');
    if (closeBtn) {
      closeBtn.onclick = () => {
        if (host) closeGame(false);
        else {
          activeGame = null;
          box.classList.add('hidden');
        }
      };
    }
  }

  // ==================== CANVAS PIZARRA P2P ====================
  function clearBoardLocal() {
    const c = document.getElementById('drawCanvas');
    if (!c) return;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#12151d';
    ctx.fillRect(0, 0, c.width, c.height);
  }

  function drawLineLocal(x0, y0, x1, y1, color, size) {
    const c = document.getElementById('drawCanvas');
    if (!c) return;
    const ctx = c.getContext('2d');
    ctx.strokeStyle = color || '#ffffff';
    ctx.lineWidth = size || 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }

  function bindCanvasEvents(canDraw) {
    const c = document.getElementById('drawCanvas');
    if (!c) return;
    clearBoardLocal();

    if (!canDraw) return;

    document.querySelectorAll('.color-dot').forEach(dot => {
      dot.onclick = () => {
        brushColor = dot.dataset.c;
        document.querySelectorAll('.color-dot').forEach(d => d.classList.remove('active'));
        dot.classList.add('active');
      };
    });

    const clearBtn = document.getElementById('clearCanvasBtn');
    if (clearBtn) {
      clearBtn.onclick = () => {
        clearBoardLocal();
        callbacks.sendGamePacket({ action: 'clearCanvas' });
      };
    }

    const getPos = e => {
      const rect = c.getBoundingClientRect();
      const clientX = e.touches ? e.touches[0].clientX : e.clientX;
      const clientY = e.touches ? e.touches[0].clientY : e.clientY;
      return {
        x: ((clientX - rect.left) / rect.width) * c.width,
        y: ((clientY - rect.top) / rect.height) * c.height
      };
    };

    const start = e => {
      isDrawing = true;
      lastPt = getPos(e);
    };
    const move = e => {
      if (!isDrawing || !lastPt) return;
      e.preventDefault();
      const pt = getPos(e);
      drawLineLocal(lastPt.x, lastPt.y, pt.x, pt.y, brushColor, brushSize);
      callbacks.sendGamePacket({
        action: 'stroke',
        x0: Math.round(lastPt.x),
        y0: Math.round(lastPt.y),
        x1: Math.round(pt.x),
        y1: Math.round(pt.y),
        color: brushColor,
        size: brushSize
      });
      lastPt = pt;
    };
    const stop = () => {
      isDrawing = false;
      lastPt = null;
    };

    c.onmousedown = start;
    c.onmousemove = move;
    window.addEventListener('mouseup', stop);
    c.ontouchstart = start;
    c.ontouchmove = move;
    c.ontouchend = stop;
  }

  return {
    init,
    openGame,
    closeGame,
    handlePacket,
    onMembersChanged: () => {
      if (callbacks.isHost() && activeGame) broadcastState(false);
    }
  };
})();
