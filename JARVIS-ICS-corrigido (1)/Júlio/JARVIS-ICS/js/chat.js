/**
 * Chat do JARVIS AI.
 *
 * O respondedor real vem de js/jarvis-ai.js (backend + Groq) e é registrado
 * em main.js. Este módulo cuida da interface, do estado e da conversa.
 *
 * A voz é injetada por setSpeaker(); assim o chat não depende da Web Speech API.
 */

import { goTo } from './navigation.js';

const ROUTE_LABELS = {
  inicio: 'Início',
  projetos: 'Projetos',
  sobre: 'Sobre',
  recursos: 'Recursos',
  ajuda: 'Ajuda',
};

const WELCOME_TEXT =
  'Olá! Seja bem-vindo ao Instituto Café Solidário. Sou o JARVIS, seu assistente virtual com inteligência artificial.\n' +
  'Posso apresentar a instituição, explicar as atividades, orientar sobre matrículas e ajudar você a navegar pelo site. Como posso ajudar?';

const WELCOME_ACTIONS = [
  { label: 'Conhecer o ICS', command: 'O que é o ICS?' },
  { label: 'Ver projetos', route: 'projetos' },
];

const state = {
  open: false,
  busy: false,
  greeted: false,
  responder: null,
  speaker: null,
  onMood: null,
  onReset: null,
};

const elements = {};

/* ---------- utilitários ---------- */

const escapeHtml = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[character]));

const refreshIcons = () => {
  if (window.lucide?.createIcons) window.lucide.createIcons();
};

function setMood(mood) {
  try {
    state.onMood?.(mood);
  } catch (error) {
    console.error('[chat] Falha ao atualizar o estado do avatar:', error);
  }
}

function scrollToEnd() {
  if (!elements.log) return;
  elements.log.scrollTop = elements.log.scrollHeight;
}

/* ---------- renderização ---------- */

function createActionButton(action) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'msg-action';

  if (action.route) button.dataset.actionRoute = action.route;
  if (action.command) button.dataset.actionCommand = action.command;

  button.innerHTML = `<span>${escapeHtml(action.label)}</span><i data-lucide="${action.route ? 'arrow-right' : 'corner-down-right'}"></i>`;

  return button;
}

function appendMessage(role, text, actions = [], { error = false } = {}) {
  const wrapper = document.createElement('div');
  wrapper.className = `msg msg--${role}${error ? ' msg--error' : ''}`;

  if (role === 'assistant') {
    const avatar = document.createElement('span');
    avatar.className = 'msg-avatar';
    avatar.setAttribute('aria-hidden', 'true');
    avatar.innerHTML = '<i data-lucide="sparkles"></i>';
    wrapper.appendChild(avatar);
  }

  const body = document.createElement('div');
  body.className = 'msg-body';
  body.innerHTML = escapeHtml(text).replace(/\n/g, '<br>');

  if (actions.length) {
    const row = document.createElement('div');
    row.className = 'msg-actions';
    actions.forEach((action) => row.appendChild(createActionButton(action)));
    body.appendChild(row);
  }

  wrapper.appendChild(body);
  elements.log.appendChild(wrapper);
  refreshIcons();
  scrollToEnd();

  return wrapper;
}

function appendTyping() {
  const wrapper = document.createElement('div');
  wrapper.className = 'msg msg--assistant';
  wrapper.setAttribute('aria-hidden', 'true');

  const avatar = document.createElement('span');
  avatar.className = 'msg-avatar';
  avatar.innerHTML = '<i data-lucide="sparkles"></i>';

  const body = document.createElement('div');
  body.className = 'msg-body typing';
  body.innerHTML = '<span></span><span></span><span></span>';

  wrapper.append(avatar, body);
  elements.log.appendChild(wrapper);
  refreshIcons();
  scrollToEnd();

  return wrapper;
}

/* ---------- API do chat ---------- */

export async function openChat({ focus = true } = {}) {
  if (!elements.panel) return;

  // Verifica saúde do servidor ao abrir o chat
  try {
    const { checkAiHealth } = await import('./jarvis-ai.js');
    const health = await checkAiHealth();
    if (!health.online) {
      appendMessage('assistant', 'O servidor do JARVIS está offline. Inicie o backend em backend/ com `npm start` antes de conversar.', [], { error: true });
    } else if (!health.aiConfigured) {
      appendMessage('assistant', 'O servidor está online, mas a chave da API da Groq não está configurada. Peça ao responsável para configurar `GROQ_API_KEY` no backend/.env.', [], { error: true });
    }
  } catch {
    // Ignora erro de import/health na abertura do chat; o responder já trata erros de rede.
  }

  if (!state.greeted) {
    state.greeted = true;
    appendMessage('assistant', WELCOME_TEXT, WELCOME_ACTIONS);
  }

  elements.panel.classList.add('is-open');
  elements.panel.setAttribute('aria-hidden', 'false');
  state.open = true;

  if (focus) elements.input?.focus({ preventScroll: true });
}

export function closeChat() {
  if (!elements.panel) return;

  elements.panel.classList.remove('is-open');
  elements.panel.setAttribute('aria-hidden', 'true');
  state.open = false;

  state.speaker?.stop?.();
}

export function clearChat() {
  if (!elements.log) return;

  state.speaker?.stop?.();
  elements.log.innerHTML = '';
  state.greeted = true;

  try {
    state.onReset?.();
  } catch (error) {
    console.error('[chat] Falha ao reiniciar a sessão:', error);
  }

  appendMessage('assistant', WELCOME_TEXT, WELCOME_ACTIONS);
}

export function pushAssistantMessage(text, actions = [], options = {}) {
  if (!elements.log || !text) return;
  appendMessage('assistant', String(text), Array.isArray(actions) ? actions : [], options);
}

export function setResponder(responder) {
  if (typeof responder !== 'function') {
    console.warn('[chat] O respondedor precisa ser uma função.');
    return;
  }

  state.responder = responder;
}

/**
 * speaker: { speak(text) → boolean, stop(), enabled }
 */
export function setSpeaker(speaker) {
  if (!speaker || typeof speaker.speak !== 'function') {
    console.warn('[chat] Speaker inválido.');
    return;
  }

  state.speaker = speaker;
}

export async function sendMessage(rawMessage) {
  if (!elements.log || state.busy) return;

  const message = String(rawMessage ?? '').trim();
  if (!message) return;

  if (!state.open) openChat({ focus: false });

  state.speaker?.stop?.();
  appendMessage('user', message);
  elements.input.value = '';

  state.busy = true;
  elements.send.disabled = true;
  setMood('thinking');

  const typing = appendTyping();

  let answer;

  try {
    const result = await Promise.resolve(state.responder?.(message));
    answer = typeof result === 'string' ? { text: result } : result;
  } catch (error) {
    console.error('[chat] Falha ao gerar resposta:', error);
    answer = {
      text: 'Não consegui processar sua mensagem agora. Verifique se o servidor está rodando e tente novamente.',
      error: true,
    };
  }

  typing.remove();

  if (!answer?.text) {
    answer = { text: 'Não encontrei uma resposta para isso. Tente reformular a pergunta.', error: true };
  }

  appendMessage('assistant', answer.text, Array.isArray(answer.actions) ? answer.actions : [], {
    error: Boolean(answer.error),
  });

  state.busy = false;
  elements.send.disabled = false;

  const spoken = !answer.error && state.speaker?.speak ? state.speaker.speak(answer.text) : false;
  if (!spoken) setMood('idle');

  elements.input.focus({ preventScroll: true });

  if (answer.navigate && ROUTE_LABELS[answer.navigate]) {
    goTo(answer.navigate);
  }
}

/* ---------- eventos ---------- */

function handleLogClick(event) {
  const routeButton = event.target.closest('[data-action-route]');
  if (routeButton) {
    goTo(routeButton.dataset.actionRoute);
    return;
  }

  const commandButton = event.target.closest('[data-action-command]');
  if (commandButton) {
    sendMessage(commandButton.dataset.actionCommand);
  }
}

export function initChat({ onMood, onReset } = {}) {
  elements.panel = document.getElementById('chatPanel');
  elements.log = document.getElementById('chatLog');
  elements.form = document.getElementById('chatForm');
  elements.input = document.getElementById('chatInput');
  elements.send = document.getElementById('chatSend');
  elements.close = document.getElementById('chatClose');
  elements.clear = document.getElementById('chatClear');

  if (!elements.panel || !elements.log || !elements.form) return;

  state.onMood = typeof onMood === 'function' ? onMood : null;
  state.onReset = typeof onReset === 'function' ? onReset : null;

  state.responder = async () => ({
    text: 'O JARVIS ainda não foi conectado ao servidor. Verifique se o backend está rodando.',
    error: true,
  });

  elements.form.addEventListener('submit', (event) => {
    event.preventDefault();
    sendMessage(elements.input.value);
  });

  elements.log.addEventListener('click', handleLogClick);
  elements.close?.addEventListener('click', closeChat);
  elements.clear?.addEventListener('click', clearChat);

  elements.input.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeChat();
  });
}
