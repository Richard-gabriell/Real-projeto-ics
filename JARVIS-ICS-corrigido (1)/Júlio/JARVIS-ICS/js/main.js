/**
 * Ponto de entrada do frontend.
 *
 * Inicializa navegação, projetos, chat, partículas e o menu de perfil.
 * Também expõe `window.Jarvis` — a superfície pública que as próximas
 * etapas (IA, voz e MediaPipe) vão utilizar.
 */

import { initNavigation, goTo, getRoute, onRouteChange } from './navigation.js';
import { initProjects, openProject, projects } from './projects.js';
import {
  initChat,
  openChat,
  closeChat,
  clearChat,
  sendMessage,
  pushAssistantMessage,
  setResponder,
  setSpeaker,
} from './chat.js';
import {
  initJarvisOrb,
  setJarvisState,
  getJarvisState,
  setJarvisAmplitude,
  onJarvisStateChange,
} from './jarvis-orb.js';
import { createAiResponder, checkAiHealth, startNewConversation } from './jarvis-ai.js';
import { createVoice } from './voice.js';

const AVATAR_LABELS = {
  idle: 'Assistente em espera',
  listening: 'Ouvindo você',
  thinking: 'Processando comando...',
  speaking: 'Respondendo...',
};

const stageStatusText = document.getElementById('avatarState');
const waveform = document.getElementById('waveform');

/* ---------- estado visual da esfera ---------- */

function syncAvatarUi(state = getJarvisState()) {
  const label = AVATAR_LABELS[state] ?? AVATAR_LABELS.idle;

  if (stageStatusText) stageStatusText.textContent = label;
  if (waveform) waveform.dataset.active = String(state !== 'idle');
}

function setAvatarState(state = 'idle') {
  const normalized = state === 'processing' ? 'thinking' : state;

  setJarvisState(normalized);
  syncAvatarUi(getJarvisState());

  return getJarvisState();
}

/* Compatibilidade: o chat e integrações antigas chamam setMood('processing'). */
const setAvatarMood = setAvatarState;

let voiceController = null;

/* ---------- voz ---------- */

function initVoice() {
  const micButton = document.getElementById('chatMic');
  const voiceButton = document.getElementById('chatVoice');
  const input = document.getElementById('chatInput');
  const voiceSelect = document.getElementById('voiceSelect');
  const previewButton = document.getElementById('voicePreview');
  const voiceMode = document.getElementById('voiceMode');
  const voiceModeStatus = document.getElementById('voiceModeStatus');
  const voiceModeEnd = document.getElementById('voiceModeEnd');
  const defaultPlaceholder = input?.getAttribute('placeholder') || 'Pergunte ao JARVIS...';
  let voiceSession = false;

  let voiceInstance = null;

  function populateVoiceSelect(available) {
    if (!voiceSelect) return;
    const selected = voiceInstance?.selectedVoiceURI;
    voiceSelect.replaceChildren();
    if (!available.length) {
      const option = new Option('Voz padrão do dispositivo', '');
      voiceSelect.add(option);
      voiceSelect.disabled = true;
      return;
    }
    voiceSelect.disabled = false;
    available.forEach((item, index) => {
      const option = new Option(`${index + 1}. ${item.name} (${item.lang})`, item.voiceURI);
      voiceSelect.add(option);
    });
    if (available.some((item) => item.voiceURI === selected)) voiceSelect.value = selected;
    else if (available[0] && voiceInstance) { voiceInstance.selectVoice(available[0].voiceURI); voiceSelect.value = available[0].voiceURI; }
  }

  const voice = createVoice({
    onListeningChange(isListening) {
      micButton?.classList.toggle('is-listening', isListening);
      micButton?.setAttribute('aria-pressed', String(isListening));
      if (voiceModeStatus && voiceSession) voiceModeStatus.textContent = isListening ? 'Estou ouvindo você...' : 'Preparando o microfone...';
      if (isListening) setAvatarState('listening');
      else if (getJarvisState() === 'listening') setAvatarState('idle');
      if (!isListening && input) input.placeholder = defaultPlaceholder;
    },
    onTranscript(text, { final }) {
      if (!input) return;
      if (!final) { input.value = text; input.dataset.voiceDraft = 'true'; return; }
      input.value = '';
      input.dataset.voiceDraft = 'false';
      if (text) sendMessage(text);
    },
    onSpeakingChange(isSpeaking) {
      if (voiceModeStatus && voiceSession) voiceModeStatus.textContent = isSpeaking ? 'JARVIS está falando...' : 'Estou ouvindo você...';
      if (isSpeaking) setAvatarState('speaking');
      else if (getJarvisState() === 'speaking') setAvatarState('idle');
    },
    onAmplitude(level) { setJarvisAmplitude(level); },
    onVoicesChange(available) { populateVoiceSelect(available); },
    onError({ message }) { pushAssistantMessage(message, [], { error: true }); if (/permissão|microfone/i.test(message)) endVoiceMode(); },
  });
  voiceInstance = voice;

  function startVoiceMode() {
    if (!voice.recognitionSupported) { pushAssistantMessage('Seu navegador não oferece reconhecimento de voz. Use Chrome ou Edge atualizado e permita o acesso ao microfone.', [], { error: true }); return; }
    voiceSession = true;
    document.body.classList.add('voice-mode-active');
    if (voiceMode) voiceMode.hidden = false;
    if (voiceModeStatus) voiceModeStatus.textContent = 'Conectando ao microfone...';
    voiceModeEnd && (voiceModeEnd.hidden = false);
    voice.startListening();
  }

  function endVoiceMode() {
    voiceSession = false;
    voice.stopListening();
    voice.stopSpeaking();
    document.body.classList.remove('voice-mode-active');
    if (voiceMode) voiceMode.hidden = true;
    if (voiceModeEnd) voiceModeEnd.hidden = true;
    setAvatarState('idle');
  }

  micButton?.addEventListener('click', () => voiceSession ? endVoiceMode() : startVoiceMode());
  voiceModeEnd?.addEventListener('click', endVoiceMode);
  voiceSelect?.addEventListener('change', () => voice.selectVoice(voiceSelect.value));
  previewButton?.addEventListener('click', () => voice.speak('Olá! Eu sou o JARVIS, seu assistente virtual do Instituto Café Solidário. Como posso ajudar?'));

  const syncVoiceButton = () => {
    if (!voiceButton) return;
    const enabled = voice.enabled && voice.synthesisSupported;
    voiceButton.innerHTML = `<i data-lucide="${enabled ? 'volume-2' : 'volume-x'}"></i>`;
    voiceButton.setAttribute('aria-pressed', String(enabled));
    voiceButton.setAttribute('aria-label', enabled ? 'Desativar respostas por voz' : 'Ativar respostas por voz');
    voiceButton.title = enabled ? 'Voz ativada' : 'Voz desativada';
    window.lucide?.createIcons();
  };
  if (!voice.recognitionSupported && micButton) { micButton.disabled = true; micButton.title = 'Reconhecimento de voz indisponível neste navegador.'; }
  if (!voice.synthesisSupported && voiceButton) { voiceButton.disabled = true; voiceButton.title = 'Síntese de voz indisponível neste navegador.'; }
  else voiceButton?.addEventListener('click', () => { voice.setEnabled(!voice.enabled); syncVoiceButton(); });
  syncVoiceButton();
  populateVoiceSelect();
  return voice;
}

/* ---------- IA ---------- */

function initAi(voice) {
  setResponder(createAiResponder());

  setSpeaker({
    speak: (text) => {
      const resultado = voice.speak(text);
      if (!resultado && voice.synthesisSupported) {
        console.warn('[voz] Síntese de fala não iniciou. Verifique se há vozes instaladas no sistema.');
      }
      return resultado;
    },
    stop: () => voice.stopSpeaking(),
    get enabled() {
      return voice.enabled && voice.synthesisSupported;
    },
  });

  const status = document.getElementById('chatStatus');

  const setStatus = (text) => {
    if (status) status.textContent = text;
  };

  checkAiHealth()
    .then((health) => {
      if (health.online && health.aiConfigured) {
        setStatus(`JARVIS AI · ${health.model || 'Groq'} · online`);
      } else if (health.online) {
        setStatus('JARVIS AI · chave da API não configurada no servidor (backend/.env)');
      } else if (health.error) {
        setStatus('JARVIS AI · servidor offline — inicie: backend/ > npm start');
      } else {
        setStatus('JARVIS AI · servidor indisponível');
      }
    })
    .catch(() => setStatus('JARVIS AI · servidor offline — inicie: backend/ > npm start'));
}


/* ---------- partículas de fundo ---------- */

function initParticles() {
  const canvas = document.getElementById('particleField');
  if (!canvas || typeof canvas.getContext !== 'function') return;

  const context = canvas.getContext('2d');
  if (!context) return;

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);

  let width = 0;
  let height = 0;
  let particles = [];
  let frameId = null;
  let resizeTimer = null;

  function buildField() {
    width = window.innerWidth;
    height = window.innerHeight;

    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(height * pixelRatio);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);

    const amount = Math.max(22, Math.min(64, Math.round((width * height) / 28000)));

    particles = Array.from({ length: amount }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      radius: 0.6 + Math.random() * 1.5,
      speedX: (Math.random() - 0.5) * 0.08,
      speedY: -(0.05 + Math.random() * 0.14),
      alpha: 0.14 + Math.random() * 0.34,
      phase: Math.random() * Math.PI * 2,
    }));
  }

  function drawField(time = 0) {
    context.clearRect(0, 0, width, height);

    particles.forEach((particle) => {
      particle.x += particle.speedX;
      particle.y += particle.speedY;

      if (particle.y < -8) {
        particle.y = height + 8;
        particle.x = Math.random() * width;
      }
      if (particle.x < -8) particle.x = width + 8;
      if (particle.x > width + 8) particle.x = -8;

      const twinkle = reduceMotion ? 1 : 0.65 + 0.35 * Math.sin(time / 1600 + particle.phase);

      context.beginPath();
      context.arc(particle.x, particle.y, particle.radius, 0, Math.PI * 2);
      context.fillStyle = `rgba(0, 168, 255, ${(particle.alpha * twinkle).toFixed(3)})`;
      context.fill();
    });

    frameId = reduceMotion ? null : window.requestAnimationFrame(drawField);
  }

  function restart() {
    if (frameId) {
      window.cancelAnimationFrame(frameId);
      frameId = null;
    }
    buildField();
    drawField(performance.now());
  }

  buildField();
  drawField(0);

  window.addEventListener('resize', () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(restart, 200);
  });

  document.addEventListener('visibilitychange', () => {
    if (reduceMotion) return;

    if (document.hidden && frameId) {
      window.cancelAnimationFrame(frameId);
      frameId = null;
    } else if (!document.hidden && !frameId) {
      drawField(performance.now());
    }
  });
}

/* ---------- menu de perfil ---------- */

function initProfileMenu() {
  const button = document.getElementById('profileBtn');
  const popover = document.getElementById('profilePopover');
  if (!button || !popover) return { close: () => {} };

  const setOpen = (isOpen) => {
    popover.hidden = !isOpen;
    button.setAttribute('aria-expanded', String(isOpen));
  };

  const close = () => setOpen(false);

  button.addEventListener('click', (event) => {
    event.stopPropagation();
    setOpen(popover.hidden);
  });

  document.addEventListener('click', (event) => {
    if (popover.hidden) return;
    if (popover.contains(event.target) || button.contains(event.target)) return;
    close();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || popover.hidden) return;
    close();
    button.focus({ preventScroll: true });
  });

  onRouteChange(close);

  return { close };
}

/* ---------- gatilhos do chat ---------- */

function initChatTriggers(profileMenu) {
  document.getElementById('heroChatBtn')?.addEventListener('click', () => {
    openChat();
  });

  document.getElementById('profileChatBtn')?.addEventListener('click', () => {
    profileMenu.close();
    openChat();
  });

  document.querySelectorAll('[data-command]').forEach((button) => {
    button.addEventListener('click', () => {
      const command = button.dataset.command;
      if (!command) return;

      openChat({ focus: false });
      sendMessage(command);
    });
  });
}

/* ---------- superfície pública (integrações futuras) ---------- */

function exposePublicApi() {
  window.Jarvis = {
    version: '1.0.0',
    navigation: { goTo, getRoute, onRouteChange },
    projects: {
      list: () => projects.map((project) => ({ ...project })),
      open: openProject,
    },
    chat: {
      open: openChat,
      close: closeChat,
      clear: clearChat,
      send: sendMessage,
      push: pushAssistantMessage,
      setResponder,
    },
    ai: {
      checkHealth: checkAiHealth,
      newConversation: startNewConversation,
    },
    voice: {
      speak: (text) => voiceController?.speak(text) ?? false,
      stop: () => voiceController?.stopSpeaking(),
      startListening: () => voiceController?.startListening(),
      stopListening: () => voiceController?.stopListening(),
      get enabled() {
        return Boolean(voiceController?.enabled);
      },
    },
    avatar: {
      setMood: setAvatarState,
      setState: setAvatarState,
      getState: getJarvisState,
      setAmplitude: setJarvisAmplitude,
      onStateChange: onJarvisStateChange,
    },
    setState: setAvatarState,
  };

  window.setJarvisState = setAvatarState;
  window.setJarvisAmplitude = setJarvisAmplitude;
}

/* ---------- inicialização ---------- */

function boot() {
  initNavigation();
  initProjects();

  initJarvisOrb();
  onJarvisStateChange((state) => syncAvatarUi(state));

  voiceController = initVoice();

  initChat({
    onMood: setAvatarMood,
    onReset: () => {
      startNewConversation();
    },
  });

  initAi(voiceController);

  initParticles();

  const profileMenu = initProfileMenu();
  initChatTriggers(profileMenu);

  document.getElementById('chatNew')?.addEventListener('click', clearChat);

  setAvatarState('idle');
  syncAvatarUi();

  if (window.lucide?.createIcons) {
    window.lucide.createIcons();
  } else {
    console.warn('[ícones] Lucide não carregou. Os ícones ficarão ausentes, mas a navegação continua funcionando.');
  }

  exposePublicApi();
}

try {
  boot();
} catch (error) {
  console.error('[app] Falha ao inicializar a interface:', error);
}
