import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const CATALOG = [
  { id: 'cube', name: 'Cubo', category: 'Primitivas', model: '/models/cube.mesh.json', format: 'mesh-json' },
  { id: 'pyramid', name: 'Pirâmide', category: 'Primitivas', model: '/models/pyramid.mesh.json', format: 'mesh-json' },
  { id: 'sphere', name: 'Esfera', category: 'Primitivas', model: '/models/sphere.mesh.json', format: 'mesh-json' },
  { id: 'cylinder', name: 'Cilindro', category: 'Primitivas', model: '/models/cylinder.mesh.json', format: 'mesh-json' },
  { id: 'torus', name: 'Torus', category: 'Primitivas', model: '/models/torus.mesh.json', format: 'mesh-json' },
  { id: 'crystal', name: 'Cristal', category: 'Decorativos', model: '/models/crystal.mesh.json', format: 'mesh-json' },
  { id: 'star', name: 'Estrela', category: 'Decorativos', model: '/models/star.mesh.json', format: 'mesh-json' },
  { id: 'arrow', name: 'Seta', category: 'Utilitários', model: '/models/arrow.mesh.json', format: 'mesh-json' },
];

const state = {
  activeCategory: 'Todas',
  selectedFigureId: null,
  openedFigureId: null,
  objects: [],
  selectedObjectId: null,
  nextId: 1,
  handControlEnabled: false,
  cameraEnabled: false,
  showPreview: false,
  gestureName: 'nenhum',
  handsDetected: false,
  resizeActive: false,
  resizeModeArmed: false, // ativado por joinha
  carryingFigureId: null,  // figura "coletada" pelo cursor para colocar na cena
  status: 'Pronto',
};

let scene, camera, renderer, controls, raycaster, pointer;
let gridHelper, axesHelper;
let viewportEl;
let draggingObject = false;
let dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
let dragOffset = new THREE.Vector3();
let dragIntersection = new THREE.Vector3();
let lastFrame = performance.now();
let fps = 0;

function $(id) { return document.getElementById(id); }

function getCategories() {
  return ['Todas', ...new Set(CATALOG.map(f => f.category))];
}
function visibleFigures() {
  if (state.activeCategory === 'Todas') return CATALOG;
  return CATALOG.filter(f => f.category === state.activeCategory);
}
function getSelectedFigure() {
  return CATALOG.find(f => f.id === state.selectedFigureId) || null;
}
function getSelectedObject() {
  return state.objects.find(o => o.id === state.selectedObjectId) || null;
}

function setStatus(msg) {
  state.status = msg;
  $('viewport-status').textContent = msg;
}

function initUI() {
  renderCategories();
  renderCatalog();
  bindMenus();
  bindActions();
  bindKeyboard();
  updateProperties();
  updateGesturePanel();
  updateStatusBar();
}

function renderCategories() {
  const el = $('category-list');
  el.innerHTML = '';
  for (const cat of getCategories()) {
    const btn = document.createElement('button');
    btn.className = 'cat-btn' + (cat === state.activeCategory ? ' active' : '');
    btn.innerHTML = `<span>${cat}</span><span class="cat-dot"></span>`;
    btn.onclick = () => { state.activeCategory = cat; renderCategories(); renderCatalog(); };
    el.appendChild(btn);
  }
}

function iconSvg(id) {
  const stroke = '#7aa6d6';
  const dim = '#56708c';
  const bg = '#27313d';
  const common = `fill="none" stroke="${stroke}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"`;
  const map = {
    cube: `<svg viewBox="0 0 64 64" ${common}><path d="M16 22 32 14l16 8-16 8-16-8Z" fill="${bg}"/><path d="M16 22v20l16 8 16-8V22"/><path d="M32 30v20"/><path d="M16 22l16 8 16-8" stroke="${dim}"/></svg>`,
    pyramid: `<svg viewBox="0 0 64 64" ${common}><path d="M32 14 14 46h36L32 14Z" fill="${bg}"/><path d="M32 14v32M14 46l18-10 18 10"/><path d="M14 46h36" stroke="${dim}"/></svg>`,
    sphere: `<svg viewBox="0 0 64 64" ${common}><circle cx="32" cy="32" r="18" fill="${bg}"/><ellipse cx="32" cy="32" rx="18" ry="7" stroke="${dim}"/><ellipse cx="32" cy="32" rx="7" ry="18" stroke="${dim}"/><path d="M14 32h36"/></svg>`,
    cylinder: `<svg viewBox="0 0 64 64" ${common}><ellipse cx="32" cy="18" rx="14" ry="5" fill="${bg}"/><path d="M18 18v28c0 2.8 6.3 5 14 5s14-2.2 14-5V18"/><ellipse cx="32" cy="46" rx="14" ry="5" stroke="${dim}"/><path d="M32 23v23" stroke="${dim}"/></svg>`,
    torus: `<svg viewBox="0 0 64 64" ${common}><ellipse cx="32" cy="32" rx="20" ry="10" fill="${bg}"/><ellipse cx="32" cy="32" rx="8" ry="4" fill="#1a1d22"/><path d="M12 32c0-5.5 9-10 20-10s20 4.5 20 10-9 10-20 10-20-4.5-20-10Z"/></svg>`,
    crystal: `<svg viewBox="0 0 64 64" ${common}><path d="M32 10 46 28 32 54 18 28 32 10Z" fill="${bg}"/><path d="M18 28h28M32 10v44M32 10 24 28l8 26 8-26-8-18Z" stroke="${dim}"/></svg>`,
    star: `<svg viewBox="0 0 64 64" ${common}><path d="m32 12 5.6 11.4L50 25.2 40.8 35l2.2 13L32 41.8 21 48l2.2-13L14 25.2l12.4-1.8L32 12Z" fill="${bg}"/></svg>`,
    arrow: `<svg viewBox="0 0 64 64" ${common}><path d="M28 48V30H16l16-18 16 18H36v18H28Z" fill="${bg}"/></svg>`,
  };
  return map[id] || map.cube;
}

function renderCatalog() {
  const el = $('catalog-grid');
  const figs = visibleFigures();
  $('lib-count').textContent = `${figs.length} itens`;
  el.innerHTML = '';
  for (const fig of figs) {
    const card = document.createElement('button');
    card.className = 'card' + (fig.id === state.selectedFigureId ? ' selected' : '');
    card.innerHTML = `
      <div class="card-thumb">${iconSvg(fig.id)}</div>
      <div class="card-name">${fig.name}</div>
      <div class="card-cat">${fig.category}</div>
      <div class="card-tag">${fig.id === state.selectedFigureId ? 'SELECIONADO' : ''}</div>
    `;
    card.onclick = () => selectFigure(fig.id);
    card.ondblclick = () => { selectFigure(fig.id); insertSelectedFigure(); };
    el.appendChild(card);
  }
  updateLibraryFooter();
}

function selectFigure(id) {
  state.selectedFigureId = id;
  const fig = getSelectedFigure();
  $('lib-status').textContent = fig ? `Selecionado: ${fig.name} (${fig.category})` : 'Nenhum modelo selecionado.';
  renderCatalog();
}

function updateLibraryFooter() {
  const fig = getSelectedFigure();
  $('lib-selected').textContent = fig ? `Selecionado: ${fig.name} | ${fig.category} | ${fig.id}` : 'Nenhum modelo selecionado.';
  $('btn-insert').disabled = !fig;
}

async function insertSelectedFigure() {
  const fig = getSelectedFigure();
  if (!fig) { setStatus('Selecione um modelo na biblioteca primeiro.'); return; }
  try {
    const res = await fetch(fig.model);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const meshData = await res.json();
    const obj = addObjectFromMesh(fig, meshData);
    state.openedFigureId = fig.id;
    $('lib-status').textContent = `Inserido na cena: ${fig.name}`;
    setStatus(`Inserido: ${obj.userData.name} (obj #${obj.userData.objId})`);
    selectObject(obj.userData.objId);
  } catch (err) {
    console.error(err);
    setStatus(`Erro ao inserir ${fig.name}: ${err.message}`);
  }
}

async function insertFigureAtCursor(fig, nx, ny, opts = {}) {
  const now = performance.now();
  if (handState._lastPlaceTime && (now - handState._lastPlaceTime) < 900) return;
  handState._lastPlaceTime = now;
  try {
    const res = await fetch(fig.model);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const meshData = await res.json();
    const obj = addObjectFromMesh(fig, meshData);

    // posiciona no ponto do cursor projetado no plano do chão
    const rect = renderer.domElement.getBoundingClientRect();
    const { x: pageX, y: pageY } = getHandPagePoint(nx, ny);
    const localX = pageX - rect.left;
    const localY = pageY - rect.top;
    pointer.x = (localX / rect.width) * 2 - 1;
    pointer.y = -(localY / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const hitPoint = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(floor, hitPoint)) {
      obj.position.set(hitPoint.x, 0, hitPoint.z);
    }

    state.openedFigureId = fig.id;
    $('lib-status').textContent = `Inserido na cena: ${fig.name}`;
    setStatus(`Coletado e colocado: ${obj.userData.name} (obj #${obj.userData.objId})`);
    selectObject(obj.userData.objId);
    state.carryingFigureId = null;
    if (opts.grabAfterPlace) {
      handState.dragObjId = obj.userData.objId;
      handState.lastPinchPos = { x: nx, y: ny };
    }
  } catch (err) {
    console.error(err);
    setStatus(`Erro ao inserir ${fig.name}: ${err.message}`);
  }
}

function initThree() {
  viewportEl = $('viewport');
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1a1d22);

  const w = viewportEl.clientWidth || 800;
  const h = viewportEl.clientHeight || 600;
  camera = new THREE.PerspectiveCamera(50, w / h, 0.1, 200);
  camera.position.set(5.5, 4.5, 7.5);

  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(w, h);
  viewportEl.appendChild(renderer.domElement);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.target.set(0, 0.2, 0);
  controls.update();

  // lights (sutis)
  const amb = new THREE.AmbientLight(0xffffff, 0.75);
  scene.add(amb);
  const dir = new THREE.DirectionalLight(0xddeeff, 0.8);
  dir.position.set(6, 10, 6);
  scene.add(dir);
  const dir2 = new THREE.DirectionalLight(0x88aacc, 0.25);
  dir2.position.set(-6, 4, -4);
  scene.add(dir2);

  // grid
  gridHelper = new THREE.GridHelper(16, 16, 0x4a5562, 0x2f3640);
  gridHelper.position.y = -1.2;
  scene.add(gridHelper);

  // axes
  axesHelper = new THREE.AxesHelper(2.4);
  axesHelper.position.set(0, -1.2, 0);
  scene.add(axesHelper);

  // ground reference plane (invisible) for ray hit tests
  const planeGeo = new THREE.PlaneGeometry(100, 100);
  const planeMat = new THREE.MeshBasicMaterial({ visible: false });
  const ground = new THREE.Mesh(planeGeo, planeMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -1.2;
  ground.name = '__ground__';
  scene.add(ground);

  raycaster = new THREE.Raycaster();
  raycaster.params.Line.threshold = 0.06;
  pointer = new THREE.Vector2();

  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  renderer.domElement.addEventListener('pointermove', onPointerMove);
  renderer.domElement.addEventListener('pointerup', onPointerUp);
  renderer.domElement.addEventListener('pointerleave', onPointerUp);
  window.addEventListener('resize', onResize);
}

function buildWireframeObject(meshData) {
  const verts = (meshData.vertices || []).map(v => new THREE.Vector3(v[0], v[1], v[2]));
  const edges = meshData.edges || [];
  const positions = [];
  for (const [a, b] of edges) {
    if (!verts[a] || !verts[b]) continue;
    positions.push(verts[a].x, verts[a].y, verts[a].z);
    positions.push(verts[b].x, verts[b].y, verts[b].z);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const mat = new THREE.LineBasicMaterial({ color: 0xaab2ba, transparent: true, opacity: 0.95 });
  const line = new THREE.LineSegments(geo, mat);
  line.userData.kind = 'wireframe';
  return line;
}

function buildSelectionBox() {
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const edges = new THREE.EdgesGeometry(boxGeo);
  boxGeo.dispose();
  const mat = new THREE.LineBasicMaterial({ color: 0x00beff, transparent: true, opacity: 0.9 });
  const box = new THREE.LineSegments(edges, mat);
  box.userData.kind = 'selection';
  box.visible = false;
  box.renderOrder = 2;
  return box;
}

function addObjectFromMesh(fig, meshData) {
  const group = new THREE.Group();
  const wire = buildWireframeObject(meshData);
  group.add(wire);

  // store base geometry bounds for selection box sizing
  wire.geometry.computeBoundingBox();
  const bbox = wire.geometry.boundingBox.clone();
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  bbox.getSize(size);
  bbox.getCenter(center);
  // normalize center to origin for easier transforms
  wire.position.sub(center);
  bbox.translate(center.clone().multiplyScalar(-1));

  const selBox = buildSelectionBox();
  const padding = 0.08;
  selBox.scale.set(size.x + padding, size.y + padding, size.z + padding);
  selBox.position.set(0, 0, 0);
  group.add(selBox);

  // small origin marker
  const markerGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(-0.08,0,0), new THREE.Vector3(0.08,0,0),
    new THREE.Vector3(0,-0.08,0), new THREE.Vector3(0,0.08,0),
    new THREE.Vector3(0,0,-0.08), new THREE.Vector3(0,0,0.08),
  ]);
  const marker = new THREE.LineSegments(markerGeo, new THREE.LineBasicMaterial({ color: 0x00a8ff, transparent: true, opacity: 0.7 }));
  marker.userData.kind = 'marker';
  marker.visible = false;
  group.add(marker);

  // position offset (like desktop)
  const idx = state.objects.length;
  const offsetX = (idx % 5) * 1.6 - 3.2;
  const depth = Math.floor(idx / 5) * -1.2;
  group.position.set(offsetX, 0, depth);
  group.rotation.set(THREE.MathUtils.degToRad(20), THREE.MathUtils.degToRad(25), 0);

  const objId = state.nextId++;
  group.userData = {
    objId,
    name: fig.name,
    sourceFigureId: fig.id,
    category: fig.category,
    source: meshData.source || 'local-demo',
    format: meshData.format || 'mesh-json',
    verticesCount: (meshData.vertices || []).length,
    edgesCount: (meshData.edges || []).length,
  };

  scene.add(group);
  state.objects.push(group);
  refreshViewportHint();
  updateStatusBar();
  return group;
}

function refreshViewportHint() {
  $('viewport-hint').classList.toggle('hidden', state.objects.length > 0);
}

function selectObject(objId) {
  state.selectedObjectId = objId;
  for (const obj of state.objects) {
    const selected = obj.userData.objId === objId;
    const wire = obj.children.find(c => c.userData.kind === 'wireframe');
    const box = obj.children.find(c => c.userData.kind === 'selection');
    const marker = obj.children.find(c => c.userData.kind === 'marker');
    if (wire) {
      wire.material.color.setHex(selected ? 0x00beff : 0xaab2ba);
      wire.material.opacity = selected ? 1 : 0.85;
    }
    if (box) box.visible = selected;
    if (marker) marker.visible = selected;
  }
  updateProperties();
  updateGesturePanel();
  updateStatusBar();
  const sel = getSelectedObject();
  if (sel) setStatus(`Objeto selecionado: ${sel.userData.name} (#${sel.userData.objId})`);
}

function getPickableMeshes() {
  // raycast against wireframe lines by using bounding boxes via children
  const pickables = [];
  for (const obj of state.objects) {
    obj.traverse(child => {
      if (child.isLineSegments && child.userData.kind === 'wireframe') pickables.push(child);
    });
  }
  return pickables;
}

function onPointerDown(event) {
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);

  const hits = raycaster.intersectObjects(getPickableMeshes(), false);
  if (hits.length > 0) {
    // find owning group
    let obj = hits[0].object;
    while (obj && !obj.userData?.objId && obj.parent) obj = obj.parent;
    if (obj && obj.userData?.objId) {
      selectObject(obj.userData.objId);
      // start drag
      draggingObject = true;
      controls.enabled = false;
      dragPlane.set(new THREE.Vector3(0, 1, 0), -obj.position.y);
      if (raycaster.ray.intersectPlane(dragPlane, dragIntersection)) {
        dragOffset.copy(dragIntersection).sub(obj.position);
      }
      renderer.domElement.setPointerCapture?.(event.pointerId);
      return;
    }
  }
  // clicked empty space: keep selection (CAD-like) but allow orbit
}

function onPointerMove(event) {
  if (!draggingObject) return;
  const sel = getSelectedObject();
  if (!sel) return;
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  dragPlane.set(new THREE.Vector3(0, 1, 0), -sel.position.y);
  if (raycaster.ray.intersectPlane(dragPlane, dragIntersection)) {
    sel.position.copy(dragIntersection.sub(dragOffset));
    updateProperties();
  }
}

function onPointerUp() {
  if (draggingObject) {
    draggingObject = false;
    controls.enabled = true;
    const sel = getSelectedObject();
    if (sel) setStatus(`Objeto posicionado: ${sel.userData.name}`);
  }
}

function updateProperties() {
  const el = $('properties');
  const obj = getSelectedObject();
  const fig = getSelectedFigure();
  if (obj) {
    const p = obj.position, r = obj.rotation, s = obj.scale;
    el.innerHTML = `
      <div class="prop-group">
        <div class="prop-group-title">OBJETO</div>
        <div class="prop-row"><span class="prop-label">Nome</span><span class="prop-value">${escapeHtml(obj.userData.name)}</span></div>
        <div class="prop-row"><span class="prop-label">ID da cena</span><span class="prop-value">#${obj.userData.objId}</span></div>
        <div class="prop-row"><span class="prop-label">Origem / Categoria</span><span class="prop-value">${escapeHtml(obj.userData.sourceFigureId)} • ${escapeHtml(obj.userData.category)}</span></div>
      </div>
      <div class="prop-group">
        <div class="prop-group-title">TRANSFORMAÇÃO</div>
        <div class="prop-row"><span class="prop-label">Posição (X, Y, Z)</span><span class="prop-value">${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)}</span></div>
        <div class="prop-row"><span class="prop-label">Rotação (X, Y, Z)</span><span class="prop-value">${THREE.MathUtils.radToDeg(r.x).toFixed(1)}°, ${THREE.MathUtils.radToDeg(r.y).toFixed(1)}°, ${THREE.MathUtils.radToDeg(r.z).toFixed(1)}°</span></div>
        <div class="prop-row"><span class="prop-label">Escala</span><span class="prop-value accent">${s.x.toFixed(2)} (${Math.round(s.x * 100)}%)</span></div>
      </div>
      <div class="prop-group">
        <div class="prop-group-title">MALHA</div>
        <div class="prop-row"><span class="prop-label">Vértices / Arestas</span><span class="prop-value">${obj.userData.verticesCount} / ${obj.userData.edgesCount}</span></div>
        <div class="prop-row"><span class="prop-label">Fonte</span><span class="prop-value">${escapeHtml(obj.userData.source || '')}</span></div>
      </div>
      <div class="dim">Dica: arraste o objeto no viewport. Use [ e ] para escala, setas para mover, Delete para remover.</div>
    `;
  } else if (fig) {
    el.innerHTML = `
      <div class="prop-group">
        <div class="prop-group-title">BIBLIOTECA</div>
        <div class="prop-row"><span class="prop-label">Nome</span><span class="prop-value">${escapeHtml(fig.name)}</span></div>
        <div class="prop-row"><span class="prop-label">ID / Categoria</span><span class="prop-value">${escapeHtml(fig.id)} • ${escapeHtml(fig.category)}</span></div>
        <div class="prop-row"><span class="prop-label">Formato</span><span class="prop-value">${escapeHtml(fig.format)}</span></div>
        <div class="prop-row"><span class="prop-label">Modelo</span><span class="prop-value">${escapeHtml(fig.model)}</span></div>
        <div class="prop-row"><span class="prop-label">Status</span><span class="prop-value warn">Selecionado (não inserido)</span></div>
      </div>
    `;
  } else {
    el.innerHTML = `<div class="prop-empty muted">Nenhum objeto selecionado.<br><span class="dim">Clique em um objeto na cena ou selecione na biblioteca.</span></div>`;
  }
}

function updateGesturePanel() {
  const sel = getSelectedObject();
  $('g-camera').textContent = state.cameraEnabled ? 'Ativa (web)' : 'Indisponível (web demo)';
  $('g-camera').className = 'value ' + (state.cameraEnabled ? 'on' : 'off');
  $('g-hands').textContent = state.handsDetected ? 'Sim' : 'Não';
  $('g-hands').className = 'value ' + (state.handsDetected ? 'on' : 'off');
  $('g-gesture').textContent = state.handControlEnabled ? state.gestureName : 'desativado';
  $('g-gesture').className = 'value ' + (state.handControlEnabled ? 'accent' : 'off');
  $('g-selected').textContent = sel ? `${sel.userData.name} (#${sel.userData.objId})` : 'Nenhum';
  $('g-selected').className = 'value ' + (sel ? 'accent' : 'off');
  $('g-resize').textContent = (state.resizeModeArmed ? 'MODO ATIVO (joinha) ' : '') + (state.resizeActive ? 'redimensionando' : 'pronto');
  $('g-resize').className = 'value ' + ((state.resizeModeArmed || state.resizeActive) ? 'on' : 'off');
  $('g-control').textContent = state.handControlEnabled ? 'ON' : 'OFF';
  $('g-control').className = 'value ' + (state.handControlEnabled ? 'on' : 'off');
  $('gesture-dot').classList.toggle('on', state.handControlEnabled);
}

function updateStatusBar() {
  const sel = getSelectedObject();
  $('sb-objects').textContent = `Objetos: ${state.objects.length}`;
  $('sb-selected').textContent = `Selecionado: ${sel ? sel.userData.name + ' #' + sel.userData.objId : 'Nenhum'}`;
  $('sb-mode').textContent = `Controle: ${state.handControlEnabled ? 'Gestos + Mouse' : 'Mouse/Teclado'}`;
  $('sb-gestures').textContent = `Gestos: ${state.handControlEnabled ? 'ON' : 'OFF'}`;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

function deleteSelected() {
  const sel = getSelectedObject();
  if (!sel) { setStatus('Nenhum objeto selecionado para remover.'); return; }
  const name = sel.userData.name;
  scene.remove(sel);
  sel.traverse(c => { if (c.geometry) c.geometry.dispose(); if (c.material) c.material.dispose?.(); });
  state.objects = state.objects.filter(o => o.userData.objId !== sel.userData.objId);
  state.selectedObjectId = state.objects.length ? state.objects[state.objects.length - 1].userData.objId : null;
  selectObject(state.selectedObjectId);
  refreshViewportHint();
  setStatus(`Objeto removido: ${name}`);
  updateStatusBar();
}

function resetScene() {
  for (const obj of [...state.objects]) {
    scene.remove(obj);
    obj.traverse(c => { if (c.geometry) c.geometry.dispose(); if (c.material) c.material.dispose?.(); });
  }
  state.objects = [];
  state.selectedObjectId = null;
  state.nextId = 1;
  refreshViewportHint();
  updateProperties();
  updateGesturePanel();
  updateStatusBar();
  setStatus('Cena reiniciada.');
}

function resetCamera() {
  camera.position.set(5.5, 4.5, 7.5);
  controls.target.set(0, 0.2, 0);
  controls.update();
  setStatus('Câmera resetada.');
}

function frameScene() {
  if (state.objects.length === 0) { resetCamera(); return; }
  const box = new THREE.Box3();
  for (const obj of state.objects) box.expandByObject(obj);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);
  const maxDim = Math.max(size.x, size.y, size.z, 1);
  const dist = maxDim * 2.2 + 2;
  camera.position.set(center.x + dist * 0.7, center.y + dist * 0.55, center.z + dist * 0.8);
  controls.target.copy(center);
  controls.update();
  setStatus('Visualização ajustada à cena.');
}

function toggleGrid() {
  gridHelper.visible = !gridHelper.visible;
  $('btn-grid').classList.toggle('active', gridHelper.visible);
  setStatus(`Grade: ${gridHelper.visible ? 'ON' : 'OFF'}`);
}
function toggleAxes() {
  axesHelper.visible = !axesHelper.visible;
  $('btn-axes').classList.toggle('active', axesHelper.visible);
  setStatus(`Eixos: ${axesHelper.visible ? 'ON' : 'OFF'}`);
}



function exportScene() {
  const data = {
    name: 'telecinese-scene',
    exportedAt: new Date().toISOString(),
    objects: state.objects.map(o => ({
      id: o.userData.objId,
      name: o.userData.name,
      sourceFigureId: o.userData.sourceFigureId,
      category: o.userData.category,
      position: o.position.toArray(),
      rotation: [o.rotation.x, o.rotation.y, o.rotation.z].map(THREE.MathUtils.radToDeg),
      scale: o.scale.x,
    })),
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'telecinese-scene.json';
  a.click();
  URL.revokeObjectURL(a.href);
  setStatus('Cena exportada (JSON).');
}

function toggleLibrary() {
  const panel = $('library-panel');
  const ws = document.querySelector('.workspace');
  const isHidden = panel.style.display === 'none';
  if (isHidden) {
    panel.style.display = '';
    ws.style.gridTemplateColumns = '';
    setStatus('Biblioteca visível.');
  } else {
    panel.style.display = 'none';
    ws.style.gridTemplateColumns = 'minmax(420px, 1fr) 340px';
    setStatus('Biblioteca ocultada.');
  }
}

function bindMenus() {
  const menus = Array.from(document.querySelectorAll('.menu'));
  menus.forEach(menu => {
    const btn = menu.querySelector('.menu-btn');
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const isOpen = menu.classList.contains('open');
      menus.forEach(m => m.classList.remove('open'));
      if (!isOpen) menu.classList.add('open');
    });
  });
  document.addEventListener('click', () => menus.forEach(m => m.classList.remove('open')));
}

function bindActions() {
  document.body.addEventListener('click', (e) => {
    const actionEl = e.target.closest('[data-action]');
    if (!actionEl) return;
    const action = actionEl.dataset.action;
    runAction(action);
    // close menus if clicked inside dropdown
    if (actionEl.closest('.menu-drop')) {
      document.querySelectorAll('.menu').forEach(m => m.classList.remove('open'));
    }
  });
  $('btn-insert').addEventListener('click', insertSelectedFigure);
}

function runAction(action) {
  switch (action) {
    case 'new-project': resetScene(); setStatus('Novo projeto criado.'); break;
    case 'export-scene': exportScene(); break;
    case 'reset-scene': resetScene(); break;
    case 'delete-selected': deleteSelected(); break;
    case 'frame-scene': frameScene(); break;
    case 'toggle-library': toggleLibrary(); break;
    case 'insert-selected': insertSelectedFigure(); break;
    case 'toggle-grid': toggleGrid(); break;
    case 'toggle-axes': toggleAxes(); break;
    case 'reset-camera': resetCamera(); break;
    case 'toggle-wireframe': toggleWireframe(); break;
    case 'toggle-gestures': toggleGestures(); break;
    case 'toggle-camera': toggleCamera(); break;
    case 'toggle-preview': togglePreview(); break;
    default: break;
  }
}

function toggleWireframe() {
  // in this CAD view objects are already wireframe; toggle to semi-solid look
  for (const obj of state.objects) {
    const wire = obj.children.find(c => c.userData.kind === 'wireframe');
    if (!wire) continue;
    wire.material.opacity = wire.material.opacity > 0.6 ? 0.35 : 1.0;
  }
  setStatus('Modo de exibição alternado.');
}

function bindKeyboard() {
  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.isContentEditable)) return;
    const k = e.key.toLowerCase();
    if (k === 'l') { toggleLibrary(); }
    else if (k === 'g') { toggleGestures(); }
    else if (k === 'c') { toggleCamera(); }
    else if (k === 'p') { togglePreview(); }
    else if (k === 'r') { resetScene(); }
    else if (k === 'f') { frameScene(); }
    else if (k === 'delete' || k === 'backspace') { deleteSelected(); }
    else if (k === 'escape') { state.selectedObjectId = null; selectObject(null); setStatus('Seleção limpa.'); }
    else if (k === 'home') { resetCamera(); }
    else if (k === '[' || k === ']') { scaleSelected(k === ']' ? 1.05 : 0.95); }
    else if (e.key.startsWith('Arrow')) { nudgeSelected(e.key); e.preventDefault(); }
  });
}

function scaleSelected(factor) {
  const obj = getSelectedObject();
  if (!obj) return;
  const s = Math.max(0.2, Math.min(4, obj.scale.x * factor));
  obj.scale.setScalar(s);
  updateProperties();
  setStatus(`Escala: ${obj.userData.name} (${Math.round(s * 100)}%)`);
}

function nudgeSelected(key) {
  const obj = getSelectedObject();
  if (!obj) return;
  const step = 0.1;
  if (key === 'ArrowLeft') obj.position.x -= step;
  if (key === 'ArrowRight') obj.position.x += step;
  if (key === 'ArrowUp') obj.position.z -= step;
  if (key === 'ArrowDown') obj.position.z += step;
  updateProperties();
}

function onResize() {
  if (!renderer || !camera || !viewportEl) return;
  const w = viewportEl.clientWidth;
  const h = viewportEl.clientHeight;
  if (w <= 0 || h <= 0) return;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}

function animate() {
  requestAnimationFrame(animate);
  const now = performance.now();
  const dt = (now - lastFrame) / 1000;
  lastFrame = now;
  fps = fps * 0.9 + (1 / Math.max(dt, 0.001)) * 0.1;
  controls.update();
  renderer.render(scene, camera);
  $('sb-fps').textContent = `FPS: ${Math.round(fps)}`;
  $('viewport-stats').textContent = `Objetos: ${state.objects.length} | Zoom: ${camera.position.distanceTo(controls.target).toFixed(1)}`;
}

function init() {
  initUI();
  initThree();
  onResize();
  // default states for buttons
  $('btn-grid').classList.add('active');
  $('btn-axes').classList.add('active');
  setStatus('Pronto. Selecione um modelo na biblioteca para começar.');
  animate();
}

init();
﻿
// ===================== Hand Tracking (Web / MediaPipe) =====================
let HandLandmarker=null, FilesetResolver=null;
async function loadMediaPipe(){
  if (HandLandmarker && FilesetResolver) return;
  const mod = await import('@mediapipe/tasks-vision');
  HandLandmarker = mod.HandLandmarker;
  FilesetResolver = mod.FilesetResolver;
}

const handState = {
  landmarker: null,
  video: null,
  canvas: null,
  ctx: null,
  running: false,
  lastVideoTime: -1,
  rafId: null,
  stream: null,
  cursor: { x: 0.5, y: 0.5, visible: false },
  smooth: { x: 0.5, y: 0.5 },
  pinching: false,
  wasPinching: false,
  dragObjId: null,
  lastPinchPos: null,
  resizeActive: false,
  resizeStartDist: 0,
  resizeStartScale: 1,
  openHand: false,
  twoFingers: false,
  fist: false,
  lastHandPos: null,
};

async function ensureHandLandmarker() {
  if (handState.landmarker) return handState.landmarker;
  await loadMediaPipe();
  setStatus('Carregando modelo de mãos (MediaPipe)...');
  const vision = await FilesetResolver.forVisionTasks(
    'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/wasm'
  );
  handState.landmarker = await HandLandmarker.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
      delegate: 'GPU'
    },
    runningMode: 'VIDEO',
    numHands: 2,
    minHandDetectionConfidence: 0.5,
    minHandPresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  });
  return handState.landmarker;
}

async function startCamera() {
  try {
    await ensureHandLandmarker();
  } catch (err) {
    console.error(err);
    setStatus('Erro ao carregar MediaPipe: ' + err.message);
    state.cameraEnabled = false;
    updateGesturePanel();
    return;
  }
  try {
    handState.video = $('webcam');
    handState.canvas = $('hand-overlay');
    handState.ctx = handState.canvas.getContext('2d');
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 480 }, height: { ideal: 360 }, facingMode: 'user' },
        audio: false
      });
    } catch (e1) {
      stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
    }
    handState.stream = stream;
    handState.video.srcObject = stream;
    await handState.video.play();
    handState.running = true;
    state.cameraEnabled = true;
    state.showPreview = true;
    state.handControlEnabled = true; // ativa reconhecimento junto com a câmera
    $('camera-preview').classList.remove('hidden');
    $('cam-dot').classList.add('on');
    $('camera-status-text').textContent = 'Câmera ativa - rastreando mãos';
    setStatus('Câmera ativa. Mostre a mão para controlar.');
    updateGesturePanel();
    updateStatusBar();
    requestHandLoop();
  } catch (err) {
    console.error(err);
    const name = err && err.name ? err.name : '';
    const msg = (name === 'NotAllowedError' || name === 'PermissionDeniedError')
      ? 'Permissão negada. Clique no cadeado do navegador e permita a câmera, depois pressione C.'
      : (name === 'NotFoundError' || name === 'DevicesNotFoundError')
      ? 'Nenhuma webcam encontrada no computador.'
      : (name === 'NotReadableError' || name === 'TrackStartError')
      ? 'Webcam em uso por outro app (feche Câmera/Teams/Zoom) ou bloqueada pelo Windows.'
      : ('Não foi possível acessar a webcam: ' + (err && err.message ? err.message : err));
    $('camera-status-text').textContent = msg;
    $('camera-preview').classList.remove('hidden');
    $('cam-dot').classList.remove('on');
    setStatus(msg);
    state.cameraEnabled = false;
    updateGesturePanel();
  }
}

function stopCamera() {
  handState.running = false;
  if (handState.rafId) { cancelAnimationFrame(handState.rafId); handState.rafId = null; }
  if (handState.stream) {
    handState.stream.getTracks().forEach(t => t.stop());
    handState.stream = null;
  }
  if (handState.video) handState.video.srcObject = null;
  if (handState.ctx && handState.canvas) handState.ctx.clearRect(0,0,handState.canvas.width, handState.canvas.height);
  state.cameraEnabled = false;
  state.handsDetected = false;
  state.handControlEnabled = false;
  state.gestureName = 'nenhum';
  state.resizeActive = false;
  handState.pinching = false;
  handState.wasPinching = false;
  handState.dragObjId = null;
  handState.resizeActive = false;
  $('cam-dot').classList.remove('on');
  $('camera-status-text').textContent = 'Câmera desligada';
  $('hand-cursor').classList.add('hidden');
  updateGesturePanel();
  updateStatusBar();
  setStatus('Câmera desligada.');
}

function requestHandLoop() {
  if (!handState.running) return;
  handState.rafId = requestAnimationFrame(handLoop);
}

function handLoop() {
  if (!handState.running) return;
  const video = handState.video;
  const now = performance.now();
  // throttle detection to reduce CPU/GPU load (prevents freezing)
  const minInterval = 60; // ~16 fps (resposta rápida)
  if (!handState._lastDetect) handState._lastDetect = 0;
  if (video && video.readyState >= 2 && handState.landmarker && !handState._detecting && (now - handState._lastDetect) >= minInterval) {
    if (video.currentTime !== handState.lastVideoTime) {
      handState.lastVideoTime = video.currentTime;
      handState._lastDetect = now;
      handState._detecting = true;
      try {
        const result = handState.landmarker.detectForVideo(video, now);
        if (result) processHands(result);
      } catch (e) {
        // ignore frame errors
      } finally {
        handState._detecting = false;
      }
    }
  }
  requestHandLoop();
}

function lmDist(a,b){ const dx=a.x-b.x, dy=a.y-b.y; return Math.hypot(dx,dy); }
function isFingerExtended(lm, tip, pip, mcp){
  // simple: tip farther from wrist than pip
  const wrist = lm[0];
  return lmDist(lm[tip], wrist) > lmDist(lm[pip], wrist) * 1.02;
}
function isOpenHand(lm){
  if (!lm) return false;
  const tips=[8,12,16,20]; const pips=[6,10,14,18];
  let count=0;
  for (let i=0;i<tips.length;i++) if (isFingerExtended(lm,tips[i],pips[i],pips[i]-2)) count++;
  // thumb
  if (lmDist(lm[4], lm[17]) > lmDist(lm[3], lm[17])) count++;
  return count >= 4;
}
function isFist(lm){
  if (!lm) return false;
  const tips=[8,12,16,20]; const pips=[6,10,14,18];
  let count=0;
  for (let i=0;i<tips.length;i++) if (isFingerExtended(lm,tips[i],pips[i],pips[i]-2)) count++;
  if (lmDist(lm[4], lm[17]) > lmDist(lm[3], lm[17])*1.1) count++;
  return count <= 1;
}
function isTwoFingers(lm){
  if (!lm) return false;
  const idx = isFingerExtended(lm,8,6,5);
  const mid = isFingerExtended(lm,12,10,9);
  const ring = isFingerExtended(lm,16,14,13);
  const pink = isFingerExtended(lm,20,18,17);
  return idx && mid && !ring && !pink;
}
function pinchStrength(lm){
  if (!lm) return 0;
  const d = lmDist(lm[4], lm[8]);
  const ref = lmDist(lm[0], lm[9]) || 0.1;
  const norm = d / ref;
  // norm small => pinching
  const strength = 1 - Math.min(1, Math.max(0, (norm - 0.15) / 0.35));
  return strength;
}
function isPinching(lm){ return pinchStrength(lm) > 0.50; }

function isThumbsUp(lm){
  if (!lm) return false;
  // thumb extended upward, other fingers curled
  const thumbUp = lm[4].y < lm[3].y && lm[3].y < lm[2].y;
  const idxCurled = lm[8].y > lm[6].y;
  const midCurled = lm[12].y > lm[10].y;
  const ringCurled = lm[16].y > lm[14].y;
  const pinkCurled = lm[20].y > lm[18].y;
  const thumbExtended = Math.abs(lm[4].x - lm[3].x) > 0.02 || Math.abs(lm[4].y - lm[2].y) > 0.06;
  return thumbUp && idxCurled && midCurled && ringCurled && pinkCurled && thumbExtended;
}

function processHands(result) {
  const lms = result.landmarks || [];
  const count = lms.length;
  state.handsDetected = count > 0;
  drawHandOverlay(result);
  const camText = $('camera-status-text');
  if (camText) camText.textContent = state.cameraEnabled ? (`Câmera ativa • Mãos: ${count}`) : 'Câmera desligada';

  if (count === 0) {
    state.gestureName = state.handControlEnabled ? 'nenhum' : 'desativado';
    handState.pinching = false;
    handState.wasPinching = false;
    handState.dragObjId = null;
    handState.resizeActive = false;
    state.resizeActive = false;
    $('hand-cursor').classList.add('hidden');
    updateGesturePanel();
    return;
  }

  if (!state.handControlEnabled) {
    state.gestureName = 'desativado';
    $('hand-cursor').classList.add('hidden');
    updateGesturePanel();
    return;
  }

  // Two-hand resize: ativado por joinha (modo escala) OU por duas pinças
  if (count >= 2) {
    const p1 = isPinching(lms[0]);
    const p2 = isPinching(lms[1]);
    const resizeByPinch = p1 && p2;
    const resizeByMode = !!state.resizeModeArmed;
    if (resizeByPinch || resizeByMode) {
      const a = lms[0][8], b = lms[1][8];
      const dist = Math.hypot(a.x-b.x, a.y-b.y);
      const sel = getSelectedObject();
      if (sel) {
        if (!handState.resizeActive) {
          handState.resizeActive = true;
          handState.resizeStartDist = Math.max(0.05, dist);
          handState.resizeStartScale = sel.scale.x;
          setStatus(`Redimensionando: ${sel.userData.name}`);
        }
        const ratio = dist / Math.max(0.05, handState.resizeStartDist);
        const newScale = Math.max(0.25, Math.min(4, handState.resizeStartScale * ratio));
        sel.scale.setScalar(newScale);
        updateProperties();
        state.resizeActive = true;
        state.gestureName = resizeByPinch ? 'redimensionamento (2 pinças)' : 'modo escala (2 mãos)';
        updateGesturePanel();
        const midX = 1 - ((a.x+b.x)/2); // mirror for cursor
        positionHandCursor(midX, (a.y+b.y)/2, 'redimensionar (2 mãos)');
      } else {
        state.gestureName = 'modo escala (selecione um objeto)';
        updateGesturePanel();
        const midX = 1 - ((a.x+b.x)/2);
        positionHandCursor(midX, (a.y+b.y)/2, 'selecione um objeto', false);
        setStatus('Modo escala ativo: selecione um objeto para redimensionar.');
      }
      // No modo escala armado, consome o frame para evitar conflito com gestos de 1 mão.
      if (resizeByPinch || resizeByMode) return;
    } else {
      if (handState.resizeActive) {
        handState.resizeActive = false;
        state.resizeActive = false;
        setStatus('Redimensionamento finalizado.');
      }
    }
  } else {
    if (handState.resizeActive) {
      handState.resizeActive = false;
      state.resizeActive = false;
    }
  }

  const lm = lms[0];
  // Use index fingertip as cursor, mirrored to match preview
  const cursorX = 1 - lm[8].x; // mirror
  const cursorY = lm[8].y;
  handState.smooth.x += (cursorX - handState.smooth.x) * 0.55;
  handState.smooth.y += (cursorY - handState.smooth.y) * 0.55;

  const pinching = isPinching(lm);
  const open = isOpenHand(lm);
  const fist = isFist(lm);
  const two = isTwoFingers(lm);
  const thumbsUp = isThumbsUp(lm);

  // joinha: ativa/desativa modo de escala com duas mãos
  const nowMs = performance.now();
  if (thumbsUp && !handState._thumbWasUp && (nowMs - (handState._thumbLastToggle||0) > 1200)) {
    state.resizeModeArmed = !state.resizeModeArmed;
    handState._thumbLastToggle = nowMs;
    setStatus(state.resizeModeArmed ? 'Modo escala ATIVADO (use duas mãos para aumentar/diminuir)' : 'Modo escala desativado');
  }
  handState._thumbWasUp = thumbsUp;

  // determine gesture
  let gesture = 'mão detectada';
  if (thumbsUp) gesture = 'joinha (modo escala)';
  else if (pinching) gesture = 'pinça';
  else if (fist) gesture = 'punho fechado';
  else if (two) gesture = 'dois dedos';
  else if (open) gesture = 'mão aberta';
  else gesture = 'indicador';
  state.gestureName = gesture;
  state.resizeActive = handState.resizeActive;

  // Map to actions
  const sx = handState.smooth.x;
  const sy = handState.smooth.y;
  const sel = getSelectedObject();

  if (pinching) {
    // pinça: coletar/selecionar/arrastar objeto
    if (!handState.wasPinching) {
      handPickObject(sx, sy);
      // fallback: se está no viewport com objeto selecionado, garante que pega
      if (!state.carryingFigureId && !handState.dragObjId) {
        const sel = getSelectedObject();
        if (sel && isCursorOverViewport(sx, sy)) {
          handState.dragObjId = sel.userData.objId;
          setStatus(`Objeto agarrado: ${sel.userData.name}`);
        }
      }
      handState.wasPinching = true;
      handState.lastPinchPos = {x:sx, y:sy};
      handState.lastHandPos = {x:sx, y:sy};
    } else {
      if (state.carryingFigureId) {
        // carregando modelo da biblioteca: apenas guia o cursor até o viewport
        handState.lastPinchPos = {x:sx, y:sy};
        handState.lastHandPos = {x:sx, y:sy};
      } else {
        // se ainda não tem dragObjId mas há objeto selecionado, pega agora
        if (!handState.dragObjId) {
          const sel = getSelectedObject();
          if (sel && isCursorOverViewport(sx, sy)) handState.dragObjId = sel.userData.objId;
        }
        handDragObject(sx, sy);
        handState.lastPinchPos = {x:sx, y:sy};
        handState.lastHandPos = {x:sx, y:sy};
      }
    }
    if (state.carryingFigureId) {
      const fig = getSelectedFigure();
      const name = fig ? fig.name : 'modelo';
      positionHandCursor(sx, sy, `coletado: ${name} (solte para colocar)`, true);
    } else {
      positionHandCursor(sx, sy, 'pinça / mover objeto', true);
    }
  } else {
    if (handState.wasPinching) {
      // Se estava carregando uma figura da biblioteca, soltar no viewport = colocar
      if (state.carryingFigureId) {
        const fig = getSelectedFigure();
        const overViewport = isCursorOverViewport(sx, sy);
        if (fig && fig.id === state.carryingFigureId && overViewport) {
          insertFigureAtCursor(fig, sx, sy);
        } else if (fig && fig.id === state.carryingFigureId) {
          setStatus(`Posicione o cursor no viewport para colocar: ${fig.name}`);
        }
      } else if (handState.dragObjId) {
        setStatus('Objeto solto.');
      }
      handState.wasPinching = false;
      handState.dragObjId = null;
      handState.lastPinchPos = null;
    }

    if (fist) {
      // punho: cancelar manipulação
      handState.dragObjId = null;
      handState.lastHandPos = null;
      positionHandCursor(sx, sy, 'punho / cancelar');
    } else if (two) {
      // dois dedos: zoom
      if (handState.lastHandPos) {
        const dy = (handState.lastHandPos.y - sy);
        if (Math.abs(dy) > 0.002) zoomCameraBy(dy * 12);
      }
      handState.lastHandPos = {x:sx, y:sy};
      positionHandCursor(sx, sy, 'dois dedos / zoom');
    } else if (open) {
      // mão aberta: rotacionar objeto selecionado (ou orbitar câmera se não houver seleção)
      if (handState.lastHandPos) {
        const dx = (sx - handState.lastHandPos.x);
        const dy = (sy - handState.lastHandPos.y);
        if (sel) {
          // rotação suave do objeto (movimento natural da mão)
          sel.rotation.y += dx * 4.5;
          sel.rotation.x += dy * 3.2;
          updateProperties();
          setStatus(`Rotacionando: ${sel.userData.name}`);
          positionHandCursor(sx, sy, 'mão aberta / rotacionar');
        } else {
          orbitCameraBy(dx * 140, dy * 100);
          positionHandCursor(sx, sy, 'mão aberta / orbitar');
        }
      } else {
        positionHandCursor(sx, sy, sel ? 'mão aberta / rotacionar' : 'mão aberta / orbitar');
      }
      handState.lastHandPos = {x:sx, y:sy};
    } else {
      handState.lastHandPos = {x:sx, y:sy};
      positionHandCursor(sx, sy, 'cursor');
    }
  }

  handState.pinching = pinching;
  updateGesturePanel();
}

function handPickObject(nx, ny) {
  const { x: pageX, y: pageY } = getHandPagePoint(nx, ny);
  const rect = renderer.domElement.getBoundingClientRect();

  // 1) Se o cursor estiver sobre a biblioteca/botões, permite "coletar"/clicar
  const el = document.elementFromPoint(pageX, pageY);
  if (el) {
    const card = el.closest('.card');
    if (card) {
      // selecionar e marcar como "coletado" para colocar na área de trabalho
      card.click();
      const fig = getSelectedFigure();
      if (fig) {
        state.carryingFigureId = fig.id;
        handState.dragObjId = null;
        setStatus(`Coletado: ${fig.name}. Leve ao viewport e solte a pinça para colocar.`);
      }
      return;
    }
    const btn = el.closest('#btn-insert');
    if (btn) { btn.click(); return; }
    const cat = el.closest('.cat-btn');
    if (cat) { cat.click(); return; }
    const actionBtn = el.closest('[data-action]');
    if (actionBtn && !el.closest('#viewport')) {
      actionBtn.click();
      return;
    }
  }

  // 2) Seleção/manipulação no viewport 3D (somente se cursor estiver sobre o viewport)
  const overViewport = isCursorOverViewport(nx, ny);
  if (overViewport) {
    const localX = pageX - rect.left;
    const localY = pageY - rect.top;
    pointer.x = (localX / rect.width) * 2 - 1;
    pointer.y = -(localY / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(getPickableMeshes(), false);
    if (hits.length > 0) {
      let obj = hits[0].object;
      while (obj && !obj.userData?.objId && obj.parent) obj = obj.parent;
      if (obj && obj.userData?.objId) {
        selectObject(obj.userData.objId);
        handState.dragObjId = obj.userData.objId;
        state.carryingFigureId = null;
        setStatus(`Objeto agarrado: ${obj.userData.name}`);
        return;
      }
    } else {
      // fallback por proximidade na tela (mais fácil de pegar com a mão)
      let best = null, bestD = 50; // px
      for (const o of state.objects) {
        const p = o.position.clone().project(camera);
        const sxp = (p.x * 0.5 + 0.5) * rect.width + rect.left;
        const syp = (-p.y * 0.5 + 0.5) * rect.height + rect.top;
        const d = Math.hypot(sxp - pageX, syp - pageY);
        if (d < bestD) { bestD = d; best = o; }
      }
      if (best) {
        selectObject(best.userData.objId);
        handState.dragObjId = best.userData.objId;
        state.carryingFigureId = null;
        setStatus(`Objeto agarrado: ${best.userData.name}`);
        return;
      }
    }
  }

  // 3) Se há figura selecionada na biblioteca (coletada), colocar na área de trabalho
  const fig = getSelectedFigure();
  if (fig && state.carryingFigureId === fig.id && overViewport) {
    insertFigureAtCursor(fig, nx, ny, { grabAfterPlace: true });
    return;
  }

  // fallback: se já existe objeto selecionado, permite arrastar sem mirar exatamente (dentro do viewport)
  const sel = getSelectedObject();
  if (sel && overViewport) {
    handState.dragObjId = sel.userData.objId;
    setStatus(`Objeto agarrado: ${sel.userData.name}`);
    return;
  }
  handState.dragObjId = null;
}

function handDragObject(nx, ny) {
  if (!handState.dragObjId) return;
  const sel = getSelectedObject();
  if (!sel || sel.userData.objId !== handState.dragObjId) return;
  if (!handState.lastPinchPos) {
    handState.lastPinchPos = { x: nx, y: ny };
    return;
  }
  const dx = (nx - handState.lastPinchPos.x);
  const dy = (ny - handState.lastPinchPos.y);
  if (Math.abs(dx) < 0.0005 && Math.abs(dy) < 0.0005) return;
  // map screen delta to world movement on XZ plane based on camera distance
  const dist = camera.position.distanceTo(controls.target);
  const scale = dist * 1.6;
  // camera right and forward vectors projected on XZ
  const forward = new THREE.Vector3();
  camera.getWorldDirection(forward);
  forward.y = 0; forward.normalize();
  const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0,1,0)).normalize();
  sel.position.addScaledVector(right, dx * scale);
  sel.position.addScaledVector(forward, -dy * scale);
  updateProperties();
}

function orbitCameraBy(dx, dy) {
  // rotate around target
  const offset = new THREE.Vector3().copy(camera.position).sub(controls.target);
  const spherical = new THREE.Spherical().setFromVector3(offset);
  spherical.theta -= dx * 0.01;
  spherical.phi -= dy * 0.01;
  spherical.phi = Math.max(0.2, Math.min(Math.PI - 0.2, spherical.phi));
  offset.setFromSpherical(spherical);
  camera.position.copy(controls.target).add(offset);
  camera.lookAt(controls.target);
  controls.update();
}

function zoomCameraBy(delta) {
  const offset = new THREE.Vector3().copy(camera.position).sub(controls.target);
  const dist = offset.length();
  const newDist = Math.max(2, Math.min(40, dist * (1 - delta * 0.05)));
  offset.setLength(newDist);
  camera.position.copy(controls.target).add(offset);
  controls.update();
}

function isCursorOverViewport(nx, ny) {
  const { x: pageX, y: pageY } = getHandPagePoint(nx, ny);
  const vp = viewportEl.getBoundingClientRect();
  return pageX >= vp.left && pageX <= vp.right && pageY >= vp.top && pageY <= vp.bottom;
}

function getWorkspaceRect() {
  return document.querySelector('.workspace').getBoundingClientRect();
}

function getHandPagePoint(nx, ny) {
  const ws = getWorkspaceRect();
  return {
    x: ws.left + nx * ws.width,
    y: ws.top + ny * ws.height,
    ws,
  };
}

function positionHandCursor(nx, ny, label, pinching=false) {
  const el = $('hand-cursor');
  const { x: pageX, y: pageY, ws } = getHandPagePoint(nx, ny);
  // position relative to workspace
  const x = pageX - ws.left;
  const y = pageY - ws.top;
  el.style.left = x + 'px';
  el.style.top = y + 'px';
  el.classList.toggle('hidden', false);
  el.classList.toggle('pinching', !!pinching);
  $('hand-cursor-label').textContent = label;
}

function drawHandOverlay(result) {
  const canvas = handState.canvas;
  const ctx = handState.ctx;
  if (!canvas || !ctx) return;
  const w = canvas.width = canvas.clientWidth || 320;
  const h = canvas.height = canvas.clientHeight || 240;
  ctx.clearRect(0,0,w,h);
  const hands = result.landmarks || [];
  for (let i=0;i<hands.length;i++) {
    const lm = hands[i];
    ctx.strokeStyle = '#00a8ff';
    ctx.lineWidth = 2;
    ctx.fillStyle = '#eaf4ff';
    const conns = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];
    for (const [a,b] of conns) {
      ctx.beginPath(); ctx.moveTo(lm[a].x*w, lm[a].y*h); ctx.lineTo(lm[b].x*w, lm[b].y*h); ctx.stroke();
    }
    for (let p=0;p<lm.length;p++) {
      ctx.beginPath(); ctx.arc(lm[p].x*w, lm[p].y*h, (p===4||p===8)?4:2.5, 0, Math.PI*2); ctx.fill();
    }
  }
}

// Override controls
function toggleCamera() {
  if (state.cameraEnabled) stopCamera();
  else startCamera();
}
function toggleGestures(forceOn = false) {
  const turningOn = forceOn || !state.handControlEnabled;
  if (turningOn) {
    state.handControlEnabled = true;
    state.showPreview = true;
    $('camera-preview').classList.remove('hidden');
    if (!state.cameraEnabled) {
      startCamera(); // startCamera atualiza status/painéis
      return;
    }
    setStatus('Controle por gestos: ON (mãos, câmera e prévia ativos).');
  } else {
    state.handControlEnabled = false;
    setStatus('Controle por gestos: OFF');
  }
  updateGesturePanel();
  updateStatusBar();
}
function togglePreview() {
  state.showPreview = !state.showPreview;
  const el = $('camera-preview');
  if (state.showPreview) {
    el.classList.remove('hidden');
    if (!state.cameraEnabled) setStatus('Prévia ligada (ative a câmera com C).');
  } else {
    el.classList.add('hidden');
  }
}

// when camera starts, preview is shown; when stopped, keep preview state
// also update toggleLibrary was redefined earlier; this is fine.
