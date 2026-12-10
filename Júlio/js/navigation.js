/**
 * Navegação do site.
 *
 * - Roteamento por hash (#/inicio, #/projetos, ...).
 * - Destaque do item ativo no menu lateral.
 * - Controle do menu deslizante em telas pequenas.
 *
 * Ponto de extensão futuro: comandos de navegação vindos do assistente,
 * de gestos (MediaPipe) ou de voz podem chamar `goTo(rota)`.
 */

const LABELS = {
  inicio: 'Início',
  projetos: 'Projetos',
  sobre: 'Sobre',
  recursos: 'Recursos',
  ajuda: 'Ajuda',
};

const DEFAULT_ROUTE = 'inicio';
const listeners = new Set();

let currentRoute = null;
let elements = {};
let lastFocused = null;

const reducedMotion = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- utilidades ---------- */

function parseHash() {
  const raw = window.location.hash
    .replace(/^#\/?/, '')
    .replace(/\/+$/, '')
    .toLowerCase();

  return Object.prototype.hasOwnProperty.call(LABELS, raw) ? raw : DEFAULT_ROUTE;
}

function emit(route) {
  listeners.forEach((listener) => {
    try {
      listener(route);
    } catch (error) {
      console.error('[navegação] Falha em um assinante de rota:', error);
    }
  });
}

/* ---------- menu lateral (telas pequenas) ---------- */

function openSidebar() {
  if (!elements.sidebar) return;

  elements.sidebar.classList.add('is-open');
  elements.toggle?.setAttribute('aria-expanded', 'true');
  document.body.classList.add('nav-open');

  if (elements.scrim) {
    elements.scrim.hidden = false;
    requestAnimationFrame(() => elements.scrim.classList.add('is-visible'));
  }

  lastFocused = document.activeElement;
  elements.sidebar.querySelector('.nav-item')?.focus({ preventScroll: true });
}

function closeSidebar() {
  if (!elements.sidebar || !elements.sidebar.classList.contains('is-open')) return;

  elements.sidebar.classList.remove('is-open');
  elements.toggle?.setAttribute('aria-expanded', 'false');
  document.body.classList.remove('nav-open');

  if (elements.scrim) {
    elements.scrim.classList.remove('is-visible');
    window.setTimeout(() => {
      if (!elements.sidebar.classList.contains('is-open')) {
        elements.scrim.hidden = true;
      }
    }, 300);
  }

  if (lastFocused instanceof HTMLElement) {
    lastFocused.focus({ preventScroll: true });
    lastFocused = null;
  }
}

/* ---------- renderização da rota ---------- */

function applyRoute(route, { focus = false, scroll = false } = {}) {
  currentRoute = route;

  document.querySelectorAll('[data-view]').forEach((view) => {
    const isActive = view.dataset.view === route;
    view.hidden = !isActive;
    view.classList.remove('is-active');
  });

  const activeView = document.querySelector(`[data-view="${route}"]`);
  if (activeView) {
    void activeView.offsetWidth; // reinicia a animação de entrada
    activeView.classList.add('is-active');
  }

  document.querySelectorAll('.nav-item').forEach((item) => {
    const isActive = item.dataset.route === route;
    item.classList.toggle('is-active', isActive);

    if (isActive) {
      item.setAttribute('aria-current', 'page');
    } else {
      item.removeAttribute('aria-current');
    }
  });

  document.title = `${LABELS[route]} · JARVIS AI`;

  if (scroll) {
    window.scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' });
  }

  if (focus && activeView) {
    activeView.querySelector('h1')?.focus({ preventScroll: true });
  }

  closeSidebar();
  emit(route);
}

/* ---------- API pública ---------- */

export function getRoute() {
  return currentRoute ?? DEFAULT_ROUTE;
}

export function onRouteChange(listener) {
  if (typeof listener !== 'function') return () => {};

  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function goTo(route) {
  const target = Object.prototype.hasOwnProperty.call(LABELS, route)
    ? route
    : DEFAULT_ROUTE;

  if (parseHash() === target) {
    applyRoute(target, { focus: true, scroll: true });
    return;
  }

  window.location.hash = `#/${target}`;
}

/* ---------- inicialização ---------- */

export function initNavigation() {
  elements = {
    sidebar: document.getElementById('sidebar'),
    toggle: document.getElementById('navToggle'),
    close: document.getElementById('navClose'),
    scrim: document.getElementById('sidebarScrim'),
  };

  if (!window.location.hash) {
    window.history.replaceState(null, '', `#/${DEFAULT_ROUTE}`);
  }

  applyRoute(parseHash());

  window.addEventListener('hashchange', () => {
    applyRoute(parseHash(), { focus: true, scroll: true });
  });

  elements.toggle?.addEventListener('click', () => {
    if (elements.sidebar?.classList.contains('is-open')) {
      closeSidebar();
    } else {
      openSidebar();
    }
  });

  elements.close?.addEventListener('click', closeSidebar);
  elements.scrim?.addEventListener('click', closeSidebar);

  document.querySelectorAll('.nav-item').forEach((item) => {
    item.addEventListener('click', () => closeSidebar());
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeSidebar();
  });

  window.addEventListener('resize', () => {
    if (window.innerWidth > 1020) closeSidebar();
  });
}
