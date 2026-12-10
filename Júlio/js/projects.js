/**
 * Projetos exibidos no site.
 *
 * Para adicionar ou editar um projeto, altere apenas o array `projects`.
 * As duas vitrines (Início e página Projetos) são geradas a partir dele,
 * assim como o modal de detalhes.
 *
 * Campos:
 *   id          → identificador único (número ou texto)
 *   name        → nome exibido no cartão
 *   description → descrição breve
 *   image       → caminho de uma imagem; se vazio, usa a arte gerada em SVG
 *   status      → texto do selo de status
 *   url         → link externo do projeto (opcional)
 *   art         → variação da arte gerada: 'grid' | 'wave' | 'hex' | 'nodes'
 *   icon        → nome de um ícone Lucide
 */

export const projects = [
  {
    id: 1,
    name: 'Projeto 1',
    description: 'Descrição breve do projeto.',
    image: '',
    status: 'Em desenvolvimento',
    url: '',
    art: 'grid',
    icon: 'layout-dashboard',
  },
  {
    id: 2,
    name: 'Projeto 2',
    description: 'Descrição breve do projeto.',
    image: '',
    status: 'Em desenvolvimento',
    url: '',
    art: 'wave',
    icon: 'cpu',
  },
  {
    id: 3,
    name: 'Projeto 3',
    description: 'Descrição breve do projeto.',
    image: '',
    status: 'Em desenvolvimento',
    url: '',
    art: 'hex',
    icon: 'orbit',
  },
  {
    id: 4,
    name: 'Projeto 4',
    description: 'Descrição breve do projeto.',
    image: '',
    status: 'Em desenvolvimento',
    url: '',
    art: 'nodes',
    icon: 'network',
  },
];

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

/* ---------- arte gerada (substituível por imagem real) ---------- */

function hexagonPoints(centerX, centerY, radius) {
  return Array.from({ length: 6 }, (_, index) => {
    const angle = (Math.PI / 3) * index - Math.PI / 6;
    const x = centerX + radius * Math.cos(angle);
    const y = centerY + radius * Math.sin(angle);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
}

function artworkShapes(project, key) {
  switch (project.art) {
    case 'wave': {
      const waves = [0, 1, 2, 3].map((index) => {
        const y = 96 + index * 27;
        const width = index === 1 ? 2 : 1.4;
        const opacity = 0.95 - index * 0.2;
        return `<path d="M-10 ${y} C 50 ${y - 42} 110 ${y + 38} 200 ${y} S 338 ${y - 40} 410 ${y - 6}"
                      fill="none" stroke="url(#line-${key})" stroke-width="${width}" stroke-opacity="${opacity}"/>`;
      }).join('');

      const markers = [[86, 148], [158, 96], [244, 150], [320, 106]]
        .map(([x, y], index) => `<circle cx="${x}" cy="${y}" r="${index === 1 ? 3.4 : 2.4}" fill="#c6efff" opacity="${index === 1 ? 1 : 0.72}"/>`)
        .join('');

      const ticks = Array.from({ length: 11 }, (_, index) => {
        const x = 20 + index * 36;
        return `<path d="M${x} 212v-7" stroke="#00A8FF" stroke-opacity=".22"/>`;
      }).join('');

      return `
        <ellipse cx="200" cy="120" rx="160" ry="82" fill="url(#glow-${key})"/>
        ${waves}
        ${markers}
        ${ticks}`;
    }

    case 'hex': {
      const rings = [96, 66, 38].map((radius, index) => {
        const opacity = 0.72 - index * 0.15;
        return `<polygon points="${hexagonPoints(200, 112, radius)}"
                          fill="none" stroke="#00A8FF" stroke-opacity="${opacity}"
                          stroke-width="${index === 0 ? 1 : 1.3}"
                          ${index === 0 ? 'stroke-dasharray="6 8"' : ''}/>`;
      }).join('');

      const ticks = Array.from({ length: 24 }, (_, index) => {
        const angle = (Math.PI / 12) * index;
        const x1 = 200 + Math.cos(angle) * 100;
        const y1 = 112 + Math.sin(angle) * 100;
        const x2 = 200 + Math.cos(angle) * 110;
        const y2 = 112 + Math.sin(angle) * 110;
        return `<path d="M${x1.toFixed(1)} ${y1.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}" stroke="#00A8FF" stroke-opacity=".22"/>`;
      }).join('');

      return `
        <circle cx="200" cy="112" r="96" fill="url(#glow-${key})"/>
        ${ticks}
        ${rings}
        <circle cx="200" cy="112" r="6" fill="#EAF4FF" opacity=".95"/>
        <circle cx="200" cy="112" r="16" fill="none" stroke="#8fe3ff" stroke-opacity=".35" stroke-dasharray="2 5"/>
        <g fill="#00A8FF">
          <circle cx="283" cy="64" r="2.6" opacity=".8"/>
          <circle cx="250" cy="152" r="2.2" opacity=".6"/>
          <circle cx="117" cy="64" r="2.6" opacity=".8"/>
          <circle cx="150" cy="152" r="2.2" opacity=".6"/>
        </g>`;
    }

    case 'nodes': {
      const points = [
        [64, 156], [118, 74], [198, 112], [268, 58],
        [318, 152], [246, 182], [152, 170], [196, 34],
      ];
      const links = [
        [0, 1], [0, 2], [1, 2], [1, 7], [2, 3], [2, 6], [3, 4], [3, 7],
        [4, 5], [5, 6], [6, 2], [5, 2], [4, 2], [0, 6],
      ];

      const lines = links.map(([from, to]) => {
        const [x1, y1] = points[from];
        const [x2, y2] = points[to];
        return `<path d="M${x1} ${y1} L${x2} ${y2}" stroke="url(#line-${key})" stroke-opacity=".6" stroke-width="1.1"/>`;
      }).join('');

      const dots = points.map(([x, y], index) => {
        const radius = index === 2 ? 5 : 2.8;
        return `<circle cx="${x}" cy="${y}" r="${radius}" fill="#c6efff" opacity="${index === 2 ? 1 : 0.68}"/>`;
      }).join('');

      return `
        <circle cx="198" cy="112" r="86" fill="url(#glow-${key})"/>
        <circle cx="198" cy="112" r="42" fill="none" stroke="#00A8FF" stroke-opacity=".2" stroke-dasharray="3 7"/>
        ${lines}
        ${dots}`;
    }

    default: {
      const horizon = 106;

      const horizontal = [0, 1, 2, 3, 4, 5, 6].map((index) => {
        const y = horizon + 5 + Math.pow(index + 1, 1.85) * 3.1;
        const opacity = Math.max(0.08, 0.38 - index * 0.04);
        return `<path d="M0 ${y.toFixed(1)} H400" stroke="#00A8FF" stroke-opacity="${opacity.toFixed(3)}"/>`;
      }).join('');

      const vertical = Array.from({ length: 17 }, (_, index) => {
        const offset = (index - 8) * 74;
        return `<path d="M200 ${horizon} L${200 + offset} 226" stroke="#00A8FF" stroke-opacity=".16"/>`;
      }).join('');

      const brackets = `
        <g stroke="#00A8FF" stroke-opacity=".4" fill="none">
          <path d="M18 18h14M18 18v14"/>
          <path d="M382 18h-14M382 18v14"/>
        </g>`;

      return `
        <circle cx="200" cy="92" r="104" fill="url(#glow-${key})"/>
        ${horizontal}
        ${vertical}
        <path d="M0 ${horizon} H400" stroke="url(#line-${key})" stroke-width="1.5"/>
        <polygon points="${hexagonPoints(200, 70, 36)}" fill="none" stroke="#00A8FF" stroke-opacity=".85" stroke-width="1.5"/>
        <polygon points="${hexagonPoints(200, 70, 20)}" fill="none" stroke="#8fe3ff" stroke-opacity=".5" stroke-width="1"/>
        <circle cx="200" cy="70" r="3.4" fill="#EAF4FF"/>
        ${brackets}`;
    }
  }
}

function artwork(project) {
  const key = `art${project.id}`;

  return `
    <svg class="project-art" viewBox="0 0 400 225" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="bg-${key}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#0a1222"/>
          <stop offset="1" stop-color="#05080f"/>
        </linearGradient>
        <linearGradient id="line-${key}" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stop-color="#005BFF" stop-opacity=".08"/>
          <stop offset=".5" stop-color="#00A8FF" stop-opacity=".9"/>
          <stop offset="1" stop-color="#005BFF" stop-opacity=".08"/>
        </linearGradient>
        <radialGradient id="glow-${key}" cx="50%" cy="50%" r="50%">
          <stop offset="0" stop-color="#00A8FF" stop-opacity=".45"/>
          <stop offset=".6" stop-color="#005BFF" stop-opacity=".12"/>
          <stop offset="1" stop-color="#005BFF" stop-opacity="0"/>
        </radialGradient>
      </defs>

      <rect width="400" height="225" fill="url(#bg-${key})"/>
      ${artworkShapes(project, key)}
    </svg>`;
}

/* ---------- marcação dos cartões ---------- */

function projectCard(project, index) {
  const media = project.image
    ? `<img src="${escapeHtml(project.image)}" alt="Ilustração do ${escapeHtml(project.name)}" loading="lazy">`
    : artwork(project);

  return `
    <article class="project-card">
      <div class="project-media">
        ${media}
        <span class="project-status">
          <span class="status-dot" aria-hidden="true"></span>
          ${escapeHtml(project.status)}
        </span>
        <span class="project-index" aria-hidden="true">${String(index + 1).padStart(2, '0')}</span>
      </div>

      <div class="project-body">
        <h3>${escapeHtml(project.name)}</h3>
        <p>${escapeHtml(project.description)}</p>
        <div class="project-foot">
          <button class="btn btn-ghost btn-sm" type="button" data-open-project="${escapeHtml(project.id)}">
            <span>Explorar</span>
            <i data-lucide="arrow-right"></i>
          </button>
          <span class="project-icon" aria-hidden="true"><i data-lucide="${escapeHtml(project.icon || 'folder-kanban')}"></i></span>
        </div>
      </div>
    </article>`;
}

export function renderProjectGrids() {
  document.querySelectorAll('[data-projects-grid]').forEach((grid) => {
    grid.innerHTML = projects.map((project, index) => projectCard(project, index)).join('');
  });

  refreshIcons();
}

/* ---------- modal de detalhes ---------- */

let dialog = null;

function fillDialog(project) {
  if (!dialog) return;

  const artSlot = dialog.querySelector('[data-dialog-art]');
  const titleSlot = dialog.querySelector('[data-dialog-title]');
  const statusSlot = dialog.querySelector('[data-dialog-status]');
  const descriptionSlot = dialog.querySelector('[data-dialog-desc]');
  const linkSlot = dialog.querySelector('[data-dialog-url]');

  if (artSlot) artSlot.innerHTML = artwork(project);
  if (titleSlot) titleSlot.textContent = project.name;
  if (statusSlot) statusSlot.textContent = project.status;
  if (descriptionSlot) descriptionSlot.textContent = project.description;

  if (linkSlot) {
    linkSlot.innerHTML = project.url
      ? `<a class="text-link" href="${escapeHtml(project.url)}" target="_blank" rel="noopener noreferrer">Abrir projeto <i data-lucide="arrow-up-right"></i></a>`
      : 'Link: não informado';
  }

  refreshIcons();
}

export function openProject(id) {
  const project = projects.find((item) => String(item.id) === String(id));
  if (!project || !dialog) return;

  fillDialog(project);

  if (typeof dialog.showModal === 'function') {
    if (!dialog.open) dialog.showModal();
  } else {
    dialog.setAttribute('open', '');
  }
}

/* ---------- inicialização ---------- */

export function initProjects() {
  dialog = document.getElementById('projectDialog');

  renderProjectGrids();

  document.addEventListener('click', (event) => {
    const openTrigger = event.target.closest('[data-open-project]');

    if (openTrigger) {
      openProject(openTrigger.dataset.openProject);
      return;
    }

    if (event.target.closest('[data-close-dialog]')) {
      dialog?.close();
    }
  });

  dialog?.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
}
