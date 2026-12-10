/**
 * Esfera holográfica do assistente virtual (Jarvis).
 *
 * Renderização em Canvas 2D com partículas, ondas internas, anéis
 * orbitais e quatro estados visuais: idle, listening, thinking e speaking.
 *
 * API pública:
 *   initJarvisOrb()
 *   setJarvisState('idle' | 'listening' | 'thinking' | 'speaking')
 *   getJarvisState()
 *   setJarvisAmplitude(0..1)   // preparado para o volume real da voz
 *   onJarvisStateChange(fn)
 *
 * O estado também é espelhado em `document` pelo evento 'jarvis:statechange'.
 */

const TWO_PI = Math.PI * 2;
const VALID_STATES = ['idle', 'listening', 'thinking', 'speaking'];

const STATE_CONFIG = {
  idle: {
    speed: 0.9,
    pulseAmp: 0.012,
    pulseHz: 0.55,
    waveAmp: 0.055,
    waveSpeed: 1.0,
    ringSpeed: 0.25,
    particleSpeed: 0.32,
    glow: 0.55,
    inward: 0,
    voiceRing: 0,
    dataArc: 0,
    burst: 0,
    energy: 0.45,
  },
  listening: {
    speed: 1.35,
    pulseAmp: 0.022,
    pulseHz: 1.35,
    waveAmp: 0.085,
    waveSpeed: 1.5,
    ringSpeed: 0.55,
    particleSpeed: 0.55,
    glow: 0.8,
    inward: 0.55,
    voiceRing: 0.9,
    dataArc: 0,
    burst: 0.5,
    energy: 0.7,
  },
  thinking: {
    speed: 2.1,
    pulseAmp: 0.02,
    pulseHz: 2.3,
    waveAmp: 0.11,
    waveSpeed: 2.6,
    ringSpeed: 1.1,
    particleSpeed: 1.4,
    glow: 0.9,
    inward: 0.2,
    voiceRing: 0.12,
    dataArc: 1,
    burst: 0.15,
    energy: 0.9,
  },
  speaking: {
    speed: 1.7,
    pulseAmp: 0.035,
    pulseHz: 3.2,
    waveAmp: 0.13,
    waveSpeed: 2.0,
    ringSpeed: 0.7,
    particleSpeed: 0.75,
    glow: 1,
    inward: 0,
    voiceRing: 1,
    dataArc: 0.2,
    burst: 1,
    energy: 0.85,
  },
};

const RUNTIME_KEYS = Object.keys(STATE_CONFIG.idle);

const STAGE_STATUS = {
  idle: 'Aguardando interação',
  listening: 'Ouvindo você',
  thinking: 'Processando pergunta',
  speaking: 'Respondendo por voz',
};

const listeners = new Set();
const boundButtons = new WeakSet();

let activeState = 'idle';
let orb = null;
let controlsReady = false;
let amplitudeTarget = 0;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

const normalizeState = (state) => {
  if (state === 'processing') return 'thinking';
  return VALID_STATES.includes(state) ? state : 'idle';
};

/* ---------- controles da demonstração ---------- */

function refreshStateControls() {
  const stage = document.querySelector('.stage');
  if (stage) stage.dataset.orbState = activeState;

  document.querySelectorAll('[data-orb-state]').forEach((button) => {
    const isActive = button.dataset.orbState === activeState;
    button.classList.toggle('is-active', isActive);
    button.setAttribute('aria-pressed', String(isActive));
  });

  const status = document.getElementById('orbStageStatus');
  if (status) status.textContent = STAGE_STATUS[activeState] || STAGE_STATUS.idle;
}

function bindStateControls() {
  if (controlsReady) return;
  controlsReady = true;

  document.querySelectorAll('[data-orb-state]').forEach((button) => {
    if (boundButtons.has(button)) return;
    boundButtons.add(button);

    button.addEventListener('click', () => {
      setJarvisState(button.dataset.orbState);
    });
  });

  refreshStateControls();
}

function notifyStateChange(state, previous) {
  listeners.forEach((listener) => {
    try {
      listener(state, { previous });
    } catch (error) {
      console.error('[esfera] Falha em um assinante de estado:', error);
    }
  });

  document.dispatchEvent(new CustomEvent('jarvis:statechange', {
    detail: { state, previous },
  }));
}

/* ---------- API pública ---------- */

export function setJarvisState(next) {
  const requested = next === 'processing' ? 'thinking' : next;

  if (!VALID_STATES.includes(requested)) {
    console.warn(`[esfera] Estado inválido: "${next}". Use idle, listening, thinking ou speaking.`);
    return activeState;
  }

  const previous = activeState;
  activeState = requested;

  orb?.setState(activeState);
  refreshStateControls();

  if (previous !== activeState) notifyStateChange(activeState, previous);

  return activeState;
}

export function getJarvisState() {
  return activeState;
}

export function setJarvisAmplitude(value) {
  const level = Number(value);
  amplitudeTarget = Number.isFinite(level) ? clamp(level, 0, 1) : 0;
  orb?.setAmplitude(amplitudeTarget);
  return amplitudeTarget;
}

export function onJarvisStateChange(listener) {
  if (typeof listener !== 'function') return () => {};

  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function initJarvisOrb() {
  bindStateControls();

  if (orb) return true;

  const canvas = document.getElementById('jarvisOrb');
  const stage = canvas?.closest('.stage') || document.querySelector('.stage');

  if (!canvas || !stage) return false;

  const context = canvas.getContext('2d', { alpha: true });

  if (!context) {
    stage.classList.add('is-fallback');
    console.warn('[esfera] Canvas 2D indisponível. Exibindo a esfera de fallback em CSS.');
    return false;
  }

  try {
    orb = createOrbEngine({ canvas, context, stage });
    orb.setState(activeState);
    return true;
  } catch (error) {
    stage.classList.add('is-fallback');
    console.error('[esfera] Não foi possível iniciar a animação:', error);
    return false;
  }
}

/* ---------- sprites e partículas ---------- */

function createGlowSprite(color) {
  const size = 64;
  const sprite = document.createElement('canvas');
  sprite.width = size;
  sprite.height = size;

  const g = sprite.getContext('2d');
  const gradient = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(255,255,255,0.95)');
  gradient.addColorStop(0.22, color);
  gradient.addColorStop(0.65, color.replace(/[\d.]+\)$/, '0.18)'));
  gradient.addColorStop(1, 'rgba(0,0,0,0)');

  g.fillStyle = gradient;
  g.fillRect(0, 0, size, size);
  return sprite;
}

function createBlobSprite(rgb) {
  const size = 192;
  const sprite = document.createElement('canvas');
  sprite.width = size;
  sprite.height = size;

  const g = sprite.getContext('2d');
  const gradient = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, `rgba(${rgb},0.95)`);
  gradient.addColorStop(0.35, `rgba(${rgb},0.42)`);
  gradient.addColorStop(1, `rgba(${rgb},0)`);

  g.fillStyle = gradient;
  g.fillRect(0, 0, size, size);
  return sprite;
}

function createParticleField() {
  const colors = ['cyan', 'blue', 'white', 'cyan', 'blue', 'violet', 'white', 'cyan'];
  const field = [];

  for (let index = 0; index < 76; index += 1) {
    const tilt = Math.random() * Math.PI;

    field.push({
      angle: Math.random() * TWO_PI,
      orbit: 1.08 + Math.random() * 0.58,
      speed: (0.3 + Math.random() * 0.85) * (Math.random() < 0.45 ? -1 : 1),
      size: 1 + Math.random() * 2.2,
      alpha: 0.25 + Math.random() * 0.55,
      phase: Math.random() * TWO_PI,
      squash: 0.35 + Math.random() * 0.62,
      tilt,
      cosTilt: Math.cos(tilt),
      sinTilt: Math.sin(tilt),
      drift: 0.4 + Math.random() * 0.9,
      color: colors[index % colors.length],
    });
  }

  return field;
}

/* ---------- motor de renderização ---------- */

function createOrbEngine({ canvas, context, stage }) {
  const reducedQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

  const sprites = {
    cyan: createGlowSprite('rgba(0,214,255,0.85)'),
    blue: createGlowSprite('rgba(74,120,255,0.8)'),
    violet: createGlowSprite('rgba(156,92,255,0.75)'),
    white: createGlowSprite('rgba(234,244,255,0.92)'),
  };

  const blobs = {
    cyan: createBlobSprite('0,214,255'),
    blue: createBlobSprite('58,96,255'),
    violet: createBlobSprite('150,72,255'),
  };

  const rings = [
    {
      rx: 1.42,
      ry: 0.2,
      tilt: -0.3,
      speed: 0.11,
      width: 1.2,
      color: 'rgba(0,168,255,0.7)',
      glow: 'rgba(0,168,255,0.12)',
      dash: null,
      nodePhase: 0.6,
      nodeSize: 0.042,
      nodeColor: 'cyan',
    },
    {
      rx: 1.24,
      ry: 0.32,
      tilt: 0.32,
      speed: -0.17,
      width: 1,
      color: 'rgba(132,96,255,0.62)',
      glow: 'rgba(120,90,255,0.13)',
      dash: [1, 6],
      nodePhase: 2.1,
      nodeSize: 0.036,
      nodeColor: 'violet',
    },
    {
      rx: 1.58,
      ry: 0.14,
      tilt: 0.12,
      speed: 0.07,
      width: 1,
      color: 'rgba(130,232,255,0.5)',
      glow: 'rgba(0,200,255,0.08)',
      dash: [2, 10],
      nodePhase: 4.2,
      nodeSize: 0.032,
      nodeColor: 'white',
    },
  ];

  const runtime = { ...STATE_CONFIG.idle };
  const particles = createParticleField();

  let target = STATE_CONFIG.idle;
  let currentState = 'idle';
  let reducedMotion = reducedQuery.matches;
  let amplitude = 0;
  let ampTarget = 0;
  let elapsed = 0;
  let rafId = 0;
  let lastFrame = 0;
  let inView = true;
  let destroyed = false;
  let width = 0;
  let height = 0;
  let centerX = 0;
  let centerY = 0;
  let baseRadius = 0;
  let activeParticles = 0;
  let auraGradient = null;

  function buildAura() {
    auraGradient = context.createRadialGradient(
      centerX,
      centerY,
      baseRadius * 0.35,
      centerX,
      centerY,
      baseRadius * 2.7,
    );
    auraGradient.addColorStop(0, 'rgba(0,190,255,0.2)');
    auraGradient.addColorStop(0.35, 'rgba(0,91,255,0.12)');
    auraGradient.addColorStop(0.7, 'rgba(70,40,180,0.05)');
    auraGradient.addColorStop(1, 'rgba(5,7,13,0)');
  }

  function resize() {
    if (destroyed) return;

    const rect = canvas.getBoundingClientRect();
    width = Math.max(1, rect.width);
    height = Math.max(1, rect.height);

    const dpr = Math.min(window.devicePixelRatio || 1, width < 480 ? 1.75 : 2);
    const pixelWidth = Math.max(1, Math.round(width * dpr));
    const pixelHeight = Math.max(1, Math.round(height * dpr));

    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;

    context.setTransform(dpr, 0, 0, dpr, 0, 0);

    const topReserve = 16;
    const bottomReserve = height < 320 ? 84 : Math.max(76, height * 0.18);
    const available = Math.max(90, height - topReserve - bottomReserve);

    baseRadius = Math.max(40, Math.min(width * 0.31, available * 0.47, 150));
    centerX = width / 2;
    centerY = topReserve + available / 2 + Math.min(8, height * 0.02);

    activeParticles = baseRadius < 88 ? 40 : baseRadius < 118 ? 56 : 72;

    buildAura();
    if (reducedMotion) render();
  }

  function update(dt) {
    const damping = 1 - Math.exp(-dt * 3.4);
    RUNTIME_KEYS.forEach((key) => {
      runtime[key] += (target[key] - runtime[key]) * damping;
    });

    amplitude += (ampTarget - amplitude) * (1 - Math.exp(-dt * 6));
    elapsed += dt * runtime.speed;
  }

  function shouldAnimate() {
    return !destroyed && !reducedMotion && !document.hidden && inView;
  }

  function sync() {
    if (shouldAnimate()) {
      if (!rafId) {
        lastFrame = performance.now();
        rafId = window.requestAnimationFrame(frame);
      }
      return;
    }

    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }

    if (!destroyed && !document.hidden && inView) render();
  }

  function frame(now) {
    rafId = 0;

    if (!shouldAnimate()) {
      sync();
      return;
    }

    const dt = Math.min(0.05, Math.max(0.001, (now - lastFrame) / 1000));
    lastFrame = now;

    update(dt);
    render();

    rafId = window.requestAnimationFrame(frame);
  }

  const handleVisibility = () => sync();
  const handleWindowResize = () => {
    resize();
    sync();
  };
  const handleReducedChange = (event) => {
    reducedMotion = event.matches;

    if (reducedMotion) elapsed = 0;
    sync();
  };

  const resizeObserver = new ResizeObserver(() => {
    resize();
    sync();
  });

  const intersectionObserver = new IntersectionObserver((entries) => {
    inView = entries.some((entry) => entry.isIntersecting);
    sync();
  }, { threshold: 0.01 });

  function setState(name) {
    currentState = name;
    target = STATE_CONFIG[name] || STATE_CONFIG.idle;

    if (reducedMotion) {
      Object.assign(runtime, target);
      amplitude = ampTarget;
      render();
    }
  }

  function setAmplitude(value) {
    ampTarget = clamp(value, 0, 1);

    if (reducedMotion) {
      amplitude = ampTarget;
      render();
    }
  }

  function destroy() {
    destroyed = true;

    if (rafId) window.cancelAnimationFrame(rafId);
    rafId = 0;

    resizeObserver.disconnect();
    intersectionObserver.disconnect();
    document.removeEventListener('visibilitychange', handleVisibility);
    window.removeEventListener('resize', handleWindowResize);

    if (reducedQuery.removeEventListener) {
      reducedQuery.removeEventListener('change', handleReducedChange);
    } else if (reducedQuery.removeListener) {
      reducedQuery.removeListener(handleReducedChange);
    }
  }

  resizeObserver.observe(stage);
  intersectionObserver.observe(stage);
  document.addEventListener('visibilitychange', handleVisibility);
  window.addEventListener('resize', handleWindowResize);

  if (reducedQuery.addEventListener) {
    reducedQuery.addEventListener('change', handleReducedChange);
  } else if (reducedQuery.addListener) {
    reducedQuery.addListener(handleReducedChange);
  }

  resize();
  sync();

  /* ---------- primitivas de desenho ---------- */

function drawSprite(sprite, x, y, size, alpha) {
  if (!sprite || alpha <= 0) return;

  context.globalAlpha = clamp(alpha, 0, 1);
  context.drawImage(sprite, x - size / 2, y - size / 2, size, size);
}

function drawBlob(sprite, offsetX, offsetY, radius, alpha, rotation) {
  context.save();
  context.translate(centerX + offsetX, centerY + offsetY);
  context.rotate(rotation);
  context.scale(1, 0.82);
  context.globalAlpha = clamp(alpha, 0, 1);
  context.drawImage(sprite, -radius, -radius, radius * 2, radius * 2);
  context.restore();
}

/* ---------- partículas ---------- */

function drawParticles(t, r, frontHalf) {
  context.save();
  context.globalCompositeOperation = 'lighter';

  for (let index = 0; index < activeParticles; index += 1) {
    const particle = particles[index];
    const angle = particle.angle + t * particle.speed * (0.18 + runtime.particleSpeed * 0.9);
    const depth = Math.sin(angle);
    const isFront = depth >= 0;

    if (isFront !== frontHalf) continue;

    const pull = runtime.inward * 0.34 * (0.5 + 0.5 * Math.sin(t * 1.8 + particle.phase));
    const orbit = r * particle.orbit * (1 - pull) + Math.sin(t * 0.8 + particle.phase) * r * 0.025;

    const localX = Math.cos(angle) * orbit;
    const localY = Math.sin(angle) * orbit * particle.squash;

    const x = centerX + localX * particle.cosTilt - localY * particle.sinTilt;
    const y = centerY + localX * particle.sinTilt + localY * particle.cosTilt;

    const twinkle = 0.6 + 0.4 * Math.sin(t * (1.2 + particle.drift) + particle.phase);
    const alpha = particle.alpha
      * twinkle
      * (frontHalf ? 1 : 0.45)
      * Math.min(1.25, 0.55 + runtime.glow * 0.7);
    const size = particle.size * (5 + runtime.energy * 2.6) * (1 + amplitude * 0.35);

    drawSprite(sprites[particle.color], x, y, size, alpha);
  }

  context.restore();
}

/* ---------- anéis orbitais ---------- */

function drawRings(t, r, frontHalf) {
  context.save();
  context.globalCompositeOperation = 'lighter';

  rings.forEach((ring) => {
    const rotation = ring.tilt + t * ring.speed * (0.5 + runtime.ringSpeed * 1.4);
    const rx = r * ring.rx * (1 + 0.02 * Math.sin(t * 0.9 + ring.nodePhase));
    const ry = r * ring.ry;

    context.save();
    context.translate(centerX, centerY);
    context.rotate(rotation);

    context.globalAlpha = frontHalf
      ? 0.55 + runtime.glow * 0.3
      : 0.14 + runtime.glow * 0.14;

    context.beginPath();
    context.ellipse(0, 0, rx, ry, 0, 0, frontHalf ? Math.PI : TWO_PI);
    context.setLineDash([]);
    context.lineWidth = frontHalf ? 5 : 7;
    context.strokeStyle = ring.glow;
    context.stroke();

    context.beginPath();
    context.ellipse(0, 0, rx, ry, 0, 0, frontHalf ? Math.PI : TWO_PI);
    context.setLineDash(ring.dash || []);
    context.lineWidth = ring.width;
    context.strokeStyle = ring.color;
    context.stroke();
    context.setLineDash([]);

    if (frontHalf) {
      const nodeAngle = t * (0.35 + Math.abs(ring.speed) * 1.2) + ring.nodePhase;

      if (Math.sin(nodeAngle) > -0.05) {
        const nodeX = Math.cos(nodeAngle) * rx;
        const nodeY = Math.sin(nodeAngle) * ry;
        const nodeSize = Math.max(11, r * ring.nodeSize * 6);
        drawSprite(
          sprites[ring.nodeColor],
          nodeX,
          nodeY,
          nodeSize,
          0.6 + runtime.glow * 0.3,
        );
      }
    }

    context.restore();
  });

  context.restore();
}

/* ---------- corpo da esfera ---------- */

function drawSphere(t, r) {
  const bodyGradient = context.createRadialGradient(
    centerX - r * 0.36,
    centerY - r * 0.42,
    r * 0.04,
    centerX,
    centerY,
    r * 1.12,
  );
  bodyGradient.addColorStop(0, 'rgba(240,255,255,0.98)');
  bodyGradient.addColorStop(0.1, 'rgba(150,248,255,0.95)');
  bodyGradient.addColorStop(0.28, 'rgba(0,190,255,0.92)');
  bodyGradient.addColorStop(0.52, 'rgba(0,91,255,0.9)');
  bodyGradient.addColorStop(0.72, 'rgba(38,36,160,0.92)');
  bodyGradient.addColorStop(0.9, 'rgba(9,14,48,0.96)');
  bodyGradient.addColorStop(1, 'rgba(3,7,22,0.98)');

  context.save();
  context.beginPath();
  context.arc(centerX, centerY, r, 0, TWO_PI);
  context.clip();

  context.globalAlpha = 0.95;
  context.fillStyle = bodyGradient;
  context.fillRect(centerX - r, centerY - r, r * 2, r * 2);
  context.globalAlpha = 1;

  /* malha holográfica sutil */
  context.strokeStyle = 'rgba(140,225,255,0.1)';
  context.lineWidth = 0.7;

  for (let index = -3; index <= 3; index += 1) {
    const ratio = index * 0.24;
    const latitudeRadius = Math.sqrt(Math.max(0, 1 - ratio * ratio)) * r;

    context.beginPath();
    context.ellipse(
      centerX,
      centerY + ratio * r,
      latitudeRadius,
      latitudeRadius * 0.16,
      0,
      0,
      TWO_PI,
    );
    context.stroke();
  }

  [0.22, 0.52, 0.82].forEach((ratio) => {
    context.beginPath();
    context.ellipse(centerX, centerY, r * ratio, r * 0.98, 0, 0, TWO_PI);
    context.stroke();
  });

  /* energia interna: manchas em movimento */
  context.globalCompositeOperation = 'screen';
  const blobSpeed = 1 + runtime.energy * 0.6;

  drawBlob(
    blobs.cyan,
    Math.sin(t * 0.72 * blobSpeed) * r * 0.36,
    Math.cos(t * 0.9 * blobSpeed) * r * 0.28 - r * 0.12,
    r * (0.78 + 0.08 * Math.sin(t * 1.3)),
    0.42 + runtime.energy * 0.2,
    -t * 0.35,
  );

  drawBlob(
    blobs.blue,
    Math.cos(t * 0.58 * blobSpeed) * r * 0.46,
    Math.sin(t * 1.05 * blobSpeed) * r * 0.32 + r * 0.08,
    r * 0.92,
    0.4,
    t * 0.28,
  );

  drawBlob(
    blobs.violet,
    Math.sin(t * 0.47 * blobSpeed + 2) * r * 0.4,
    Math.cos(t * 0.8 * blobSpeed + 1) * r * 0.38 + r * 0.24,
    r * 0.72,
    0.3 + amplitude * 0.15,
    -t * 0.22,
  );

  /* ondas internas */
  context.globalCompositeOperation = 'lighter';
  context.lineCap = 'round';

  const waveCount = 9;
  const wavePhase = t * (0.8 + runtime.waveSpeed * 0.6);

  for (let line = 0; line < waveCount; line += 1) {
    const row = (line - (waveCount - 1) / 2) / ((waveCount - 1) / 2);
    const yBase = centerY + row * r * 0.6;
    const waveAmplitude = r
      * (0.035 + runtime.waveAmp * (0.75 + 0.35 * Math.sin(t * 1.2 + line * 0.8)))
      * (0.8 + amplitude * 0.7);
    const lineAlpha = (0.1 + runtime.energy * 0.12) * (1 - Math.abs(row) * 0.35);

    context.beginPath();

    for (let x = -r; x <= r; x += 4) {
      const normalizedX = x / r;
      const envelope = Math.sqrt(Math.max(0, 1 - normalizedX * normalizedX));
      const y = yBase
        + Math.sin(normalizedX * 4.2 + wavePhase * 1.3 + line * 0.7) * waveAmplitude * envelope
        + Math.sin(normalizedX * 8.6 - wavePhase * 1.9 + line * 0.4) * waveAmplitude * 0.42 * envelope;

      if (x === -r) context.moveTo(centerX + x, y);
      else context.lineTo(centerX + x, y);
    }

    context.strokeStyle = line % 3 === 0
      ? `rgba(170,245,255,${lineAlpha.toFixed(3)})`
      : line % 3 === 1
        ? `rgba(95,140,255,${lineAlpha.toFixed(3)})`
        : `rgba(175,110,255,${(lineAlpha * 0.8).toFixed(3)})`;
    context.lineWidth = line === 4 ? 1.4 : 0.9;
    context.stroke();
  }

  /* sombreado inferior para dar volume */
  context.globalCompositeOperation = 'source-over';

  const shade = context.createLinearGradient(centerX, centerY - r, centerX, centerY + r);
  shade.addColorStop(0, 'rgba(0,0,0,0)');
  shade.addColorStop(0.62, 'rgba(2,6,20,0.05)');
  shade.addColorStop(1, 'rgba(2,5,16,0.48)');

  context.fillStyle = shade;
  context.fillRect(centerX - r, centerY - r, r * 2, r * 2);

  /* núcleo luminoso e reflexo */
  context.globalCompositeOperation = 'lighter';

  const corePulse = 0.9 + 0.1 * Math.sin(t * 2.1);
  context.globalAlpha = clamp(0.3 + runtime.energy * 0.18 + amplitude * 0.28, 0, 1) * corePulse;
  const coreSize = r * (0.9 + 0.05 * Math.sin(t * 1.7));
  context.drawImage(sprites.white, centerX - coreSize / 2, centerY - coreSize / 2, coreSize, coreSize);

  const flareSize = r * 0.52;
  context.globalAlpha = 0.68;
  context.drawImage(
    sprites.white,
    centerX - r * 0.58,
    centerY - r * 0.6,
    flareSize,
    flareSize,
  );

  context.globalAlpha = 1;
  context.globalCompositeOperation = 'source-over';
  context.restore();

  /* borda luminosa e brilho volumétrico */
  context.save();
  context.globalCompositeOperation = 'lighter';

  context.beginPath();
  context.arc(centerX, centerY, r, 0, TWO_PI);
  context.lineWidth = 10;
  context.strokeStyle = 'rgba(0,120,255,0.08)';
  context.stroke();

  context.beginPath();
  context.arc(centerX, centerY, r, 0, TWO_PI);
  context.lineWidth = 4;
  context.strokeStyle = 'rgba(0,190,255,0.12)';
  context.stroke();

  context.beginPath();
  context.arc(centerX, centerY, r - 0.7, 0, TWO_PI);
  context.lineWidth = 1.4;
  context.strokeStyle = `rgba(155,242,255,${(0.48 + runtime.glow * 0.22).toFixed(3)})`;
  context.stroke();

  context.beginPath();
  context.arc(centerX, centerY, r - 1.2, Math.PI * 1.05, Math.PI * 1.72);
  context.lineWidth = 1.6;
  context.strokeStyle = 'rgba(255,255,255,0.8)';
  context.stroke();

  context.beginPath();
  context.arc(centerX, centerY, r - 1.5, Math.PI * 0.12, Math.PI * 0.72);
  context.lineWidth = 1.2;
  context.strokeStyle = 'rgba(150,100,255,0.55)';
  context.stroke();

  context.restore();
}

/* ---------- ondas expansivas ---------- */

function drawBursts(t, r) {
  const intensity = runtime.burst;

  if (intensity < 0.03) return;

  const rate = 0.32 + intensity * 0.55;
  const count = 3;

  context.save();
  context.globalCompositeOperation = 'lighter';

  for (let index = 0; index < count; index += 1) {
    const phase = (t * rate + index / count) % 1;
    const radius = r * (1.12 + phase * (0.55 + intensity * 0.25));
    const alpha = Math.pow(1 - phase, 2) * (0.25 + intensity * 0.28) * (1 + amplitude * 0.5);

    context.beginPath();
    context.arc(centerX, centerY, radius, 0, TWO_PI);
    context.globalAlpha = clamp(alpha, 0, 1);
    context.lineWidth = 1.5;
    context.strokeStyle = index === 1 ? 'rgba(150,100,255,0.9)' : 'rgba(0,210,255,0.85)';
    context.stroke();
  }

  context.restore();
}

/* ---------- arcos de processamento ---------- */

function drawDataArcs(t, r) {
  const intensity = runtime.dataArc;

  if (intensity < 0.03) return;

  context.save();
  context.translate(centerX, centerY);
  context.globalCompositeOperation = 'lighter';

  for (let index = 0; index < 3; index += 1) {
    const radius = r * (1.16 + index * 0.07);
    const rotation = t * (0.5 + index * 0.25) * (0.6 + intensity);

    context.save();
    context.rotate(rotation);
    context.beginPath();
    context.arc(0, 0, radius, index * 0.7, index * 0.7 + 1.5);
    context.setLineDash([3, 9]);
    context.lineWidth = 1.8;
    context.globalAlpha = clamp(0.25 + intensity * 0.4, 0, 1);
    context.strokeStyle = index === 1
      ? 'rgba(165,110,255,0.9)'
      : 'rgba(110,235,255,0.9)';
    context.stroke();
    context.setLineDash([]);
    context.restore();
  }

  context.restore();
}

/* ---------- espectro circular (ouvindo/falando) ---------- */

function drawVoiceRing(t, r) {
  const intensity = runtime.voiceRing;

  if (intensity < 0.04) return;

  const bars = 64;

  context.save();
  context.globalCompositeOperation = 'lighter';
  context.lineCap = 'round';

  for (let index = 0; index < bars; index += 1) {
    const angle = (index / bars) * TWO_PI + t * 0.12;
    const modulation = 0.5 + 0.5 * Math.sin(
      index * 2.13
      + t * (5.5 + runtime.energy * 2)
      + Math.sin(index * 0.45) * 1.8,
    );
    const length = r * (0.018 + 0.07 * modulation * intensity) * (1 + amplitude * 1.1);
    const inner = r * (1.04 + (index % 2) * 0.015);
    const outer = inner + length;

    context.beginPath();
    context.moveTo(
      centerX + Math.cos(angle) * inner,
      centerY + Math.sin(angle) * inner,
    );
    context.lineTo(
      centerX + Math.cos(angle) * outer,
      centerY + Math.sin(angle) * outer,
    );

    context.globalAlpha = clamp((0.18 + modulation * 0.42) * intensity, 0, 1);
    context.strokeStyle = index % 4 === 0
      ? 'rgba(180,248,255,0.95)'
      : index % 3 === 0
        ? 'rgba(155,115,255,0.85)'
        : 'rgba(70,205,255,0.85)';
    context.lineWidth = index % 4 === 0 ? 1.6 : 1;
    context.stroke();
  }

  context.restore();
}

/* ---------- base de energia sob a esfera ---------- */

function drawBaseGlow(t, r) {
  const size = r * 2.1 * (1 + 0.03 * Math.sin(t * 1.2));

  context.save();
  context.globalCompositeOperation = 'lighter';
  context.translate(centerX, centerY + r * 1.18);
  context.scale(1, 0.2);
  context.globalAlpha = 0.2 + runtime.glow * 0.16;
  context.drawImage(sprites.cyan, -size / 2, -size / 2, size, size);
  context.restore();
}

/* ---------- quadro completo ---------- */

function render() {
  if (!width || !height) return;

  const t = elapsed;
  const speechBoost = currentState === 'speaking'
    ? 0.16
    : currentState === 'listening'
      ? 0.06
      : 0.03;
  const pulse = 1
    + runtime.pulseAmp * Math.sin(t * TWO_PI * runtime.pulseHz)
    + amplitude * speechBoost;
  const glowFactor = Math.min(
    1,
    (0.35 + runtime.glow * 0.6) * (1 + Math.sin(t * TWO_PI * runtime.pulseHz * 0.5) * 0.06),
  );
  const radius = baseRadius * pulse;

  context.clearRect(0, 0, width, height);

  if (auraGradient) {
    context.save();
    context.globalAlpha = glowFactor;
    context.fillStyle = auraGradient;
    context.fillRect(0, 0, width, height);
    context.restore();
  }

  drawParticles(t, radius, false);
  drawRings(t, radius, false);
  drawSphere(t, radius);
  drawParticles(t, radius, true);
  drawRings(t, radius, true);
  drawVoiceRing(t, radius);
  drawDataArcs(t, radius);
  drawBursts(t, radius);
  drawBaseGlow(t, radius);
}

  return { setState, setAmplitude, destroy, canvas, stage };
}
