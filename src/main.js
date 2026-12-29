import { createSceneTools } from './core/sceneTools.js';
import { boardSize, homeBoard, catalogueBoard, catalogueCapacity, projectBoard, directoryBoard } from './core/board.js';
import { DEFAULT_PALETTE } from './core/utils.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Text } from 'troika-three-text';
import pagesData from './data/pages.json';
import { createBlock } from './core/blockFactory.js';
import { previewCorner, selectWork } from './core/printing.js';
import { generateLayout } from './core/layoutEngine.js';
import { ModalManager } from './core/modalManager.js';
import { StateManager } from './core/stateManager.js';
import { TransitionManager, disposeGroup } from './core/transitionManager.js';
import { getPageIdFromHash, getProjectNavigation, isCataloguePage } from './core/projectNavigation.js';
import { InfiniteGrid, getLayoutFootprints } from './core/infiniteGrid.js';
import { DEFAULT_CAMERA, getCameraDevice, getResizedViewSize, getSceneCameraOffset, getSiteMapCameraLayout } from './core/cameraFraming.js';
import { createSiteMap } from './core/siteMap.js';
import { BoardRise, createBoardPreview, getBoardProgress } from './core/siteBoards.js';
import { hasBlockAction, ReadingDrag, ContinuedOrbitDrag } from './core/readingView.js';
import { normalizeTag } from './core/projectTags.js';
import { createTagsPage } from './core/tagDirectory.js';
import { createTagProjectPage } from './core/tagResults.js';

const canvas = document.querySelector('#scene');
const stage = canvas.parentElement;
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const portfolio = createSceneTools(pagesData.pages, { navigate, onView, onBrowse: browseCatalogue });
const fallbackPageId = 'home';
const fillerRings = 0;
const floorY = -0.0002;
const maxDevicePixelRatio = 2;
const pageCameraFar = 500;
const cameraControlsConfig = {
  enabled: true,
  enableRotate: true,
  enablePan: true,
  enableZoom: true,
  damping: 0.08,
  minZoom: 1.2,
  maxZoom: 4,
  minPolarAngle: THREE.MathUtils.degToRad(0.5),
  maxPolarAngle: THREE.MathUtils.degToRad(74),
  minAzimuthAngle: THREE.MathUtils.degToRad(-80),
  maxAzimuthAngle: THREE.MathUtils.degToRad(110),
  targetMin: new THREE.Vector3(-2.5, -0.4, -3.8),
  targetMax: new THREE.Vector3(2.5, 3.8, 3.8),
};

const requestedPageId = getPageIdFromUrl();
const initialHistoryState = getRouteHistoryState(requestedPageId ?? fallbackPageId);
restoreNavigationPages(initialHistoryState, requestedPageId, (page) => {
  const index = pagesData.pages.findIndex((candidate) => candidate.id === page.id);
  if (index < 0) pagesData.pages.push(page);
  else pagesData.pages[index] = page;
});
const initialOverlayPageId = pagesData.pages.find((page) => page.id === requestedPageId && page.template === 'overlay')?.id;
const tagPages = pagesData.pages.find(page => page.id === 'tags').tags.map(
  tag => createTagProjectPage(pagesData, tag.id),
);
const sitePages = [...pagesData.pages.filter(page => !page.id.startsWith('tag:')), ...tagPages];
const stateManager = new StateManager({ pages: [...tagPages, ...pagesData.pages] }, getInitialPageId());
const projectNavigationById = new Map(sitePages.map(page => [page.id, getProjectNavigation(pagesData.pages, page.id)]));
let portrait = stage.clientWidth < stage.clientHeight * 1.08;
let compactCatalogue = needsCompactCatalogue();
let siteMap = createSiteMap(sitePages, { portrait, compact: compactCatalogue });

portfolio.render(stateManager.getCurrentPage(), getSavedGalleryBackTarget(initialHistoryState));
const initialLayout = getCameraLayout();
let currentCameraViewSize = initialLayout.viewSize;
let viewportBaseViewSize = currentCameraViewSize;
let viewportBaseTarget = initialLayout.target;
let viewportBasePosition = initialLayout.position;
let viewportCameraDevice = getCurrentCameraDevice();

const scene = new THREE.Scene();
scene.background = new THREE.Color(DEFAULT_PALETTE[0]);

const context = canvas.getContext('webgl2', {
  antialias: true,
  alpha: false,
  powerPreference: 'high-performance',
});
const renderer = context && new THREE.WebGLRenderer({ canvas, context });
if (renderer) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
}

const camera = new THREE.OrthographicCamera(-2, 2, 2, -2, 0.1, pageCameraFar);
applyCameraViewSize(initialLayout.viewSize);
camera.position.copy(initialLayout.position);
camera.zoom = initialLayout.zoom;
camera.lookAt(initialLayout.target);

const controls = new OrbitControls(camera, canvas);
controls.enabled = cameraControlsConfig.enabled;
controls.enableDamping = true;
controls.dampingFactor = cameraControlsConfig.damping;
controls.enableRotate = cameraControlsConfig.enableRotate;
controls.enablePan = cameraControlsConfig.enablePan;
controls.enableZoom = cameraControlsConfig.enableZoom;
controls.minZoom = cameraControlsConfig.minZoom;
controls.maxZoom = cameraControlsConfig.maxZoom;
controls.minPolarAngle = cameraControlsConfig.minPolarAngle;
controls.maxPolarAngle = cameraControlsConfig.maxPolarAngle;
controls.minAzimuthAngle = cameraControlsConfig.minAzimuthAngle;
controls.maxAzimuthAngle = cameraControlsConfig.maxAzimuthAngle;
controls.target.copy(initialLayout.target);
controls.update();

const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(1000, 1000),
  new THREE.MeshBasicMaterial({ color: DEFAULT_PALETTE[4] }),
);
floor.rotation.x = -Math.PI / 2;
floor.position.y = floorY;
floor.receiveShadow = true;
scene.add(floor);

// The ambient and key lights on horizontal Lambert surfaces add up to π.
// This keeps unshadowed block tops the same color as the 2D overlays.
const lightOffset = new THREE.Vector3(-5.4, 11, 3.5);
const ambientShare = 0.64;
scene.add(new THREE.HemisphereLight(0xffffff, 0xcac4b8, Math.PI * ambientShare));
const keyLight = new THREE.DirectionalLight(0xffffff,
  Math.PI * (1 - ambientShare) * lightOffset.length() / lightOffset.y);
const frontFill = new THREE.DirectionalLight(0xffffff, Math.PI * 0.09);
frontFill.position.set(0, 0, 1);
scene.add(frontFill);
keyLight.shadow.normalBias = 0.013;
keyLight.shadow.bias = -0.0003;
keyLight.castShadow = true;
keyLight.shadow.camera.left = -8;
keyLight.shadow.camera.right = 8;
keyLight.shadow.camera.top = 8;
keyLight.shadow.camera.bottom = -8;
keyLight.shadow.mapSize.set(1536, 1536);
scene.add(keyLight);
scene.add(keyLight.target);
const infiniteGrid = new InfiniteGrid();
scene.add(infiniteGrid);

const modalManager = new ModalManager();
const transitionManager = new TransitionManager({ floorY });
const textureLoader = new THREE.TextureLoader(new THREE.LoadingManager(invalidate, invalidate));
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const mapGround = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.25);
const mapHitPoint = new THREE.Vector3();
const mapLabelPoint = new THREE.Vector3();
const mapGestureAnchor = new THREE.Vector3();
const mapGestureOffset = new THREE.Vector3();
const cameraResetTarget = new THREE.Vector3();
const cameraStartPosition = new THREE.Vector3();
const cameraEndPosition = new THREE.Vector3();
const cameraStartTarget = new THREE.Vector3();
const cameraEndTarget = new THREE.Vector3();
const cameraStartQuaternion = new THREE.Quaternion();
const cameraEndQuaternion = new THREE.Quaternion();
const cameraTargetObject = new THREE.Object3D();
const cameraResetThresholds = {
  position: 0.02,
  target: 0.02,
  rotationRadians: THREE.MathUtils.degToRad(0.25),
  viewSize: 0.001,
};
let tagSection = stateManager.getCurrentPage().tagKind ?? initialHistoryState.tagSection ?? 'topic';
let catalogueOffset = initialHistoryState.catalogueOffset ?? 0;
let previousPageId = fallbackPageId;
let galleryBackTarget = getSavedGalleryBackTarget(initialHistoryState);
const siteBoards = new Map();
let currentGroup = new THREE.Group();
let fallbackBoardId;
let hoveredMesh = null;
const liftingKeys = new Set();
let needsRender = true;
controls.addEventListener('change', () => {
  if (cameraViewMode === 'free') lastFreeViewMove = performance.now();
  invalidate();
});
function invalidate() {
  needsRender = true;
}
let cameraResetAnimationId = 0;
let isCameraResetting = false;
let resizeAfterCamera = false;
let isPageTransitioning = false;
let hasInitializedViewport = false;
let queuedNavigation = null;
let queuedView = null;
let cameraViewMode = 'default';
let freeViewReturnMode = 'default';
let freeViewFrame = null;
let lastFreeViewMove = 0;
const freeViewDetails = new Set();
let readingLayout = null;
let pointerGesture = null;
let activeOverlayPageId = null;
let overlayHistoryPending = false;
if (renderer) rebuildSiteBoards();

// Capture reading gestures before OrbitControls can rotate or pan the camera.
canvas.addEventListener('pointermove', handlePointerMove, true);
canvas.addEventListener('pointerleave', clearHover);
canvas.addEventListener('pointerdown', handlePointerDown, true);
canvas.addEventListener('pointerup', handlePointerUp, true);
// The board already handles a tap on pointerup. Suppress the compatibility
// click so it can't activate a link inside the dialog the tap just opened.
canvas.addEventListener('touchend', event => event.preventDefault(), { passive: false });
canvas.addEventListener('pointercancel', handlePointerCancel, true);
canvas.addEventListener('lostpointercapture', handlePointerCancel);
stage.addEventListener('wheel', handleFreeViewWheel, { capture: true, passive: false });
reducedMotion.addEventListener('change', invalidate);
window.addEventListener('popstate', handlePopState);
if (!initialOverlayPageId) syncUrlToPage(stateManager.currentPageId, { replace: true, historyState: getNavigationHistoryState() });

function needsCompactCatalogue() {
  return stage.clientWidth < 990 || stage.clientHeight < 570;
}

function finishBoardTransition() {
  isPageTransitioning = false;
  invalidate();
  // Keep the current layout intact while catalogue keys are animating.
  if (portrait !== (stage.clientWidth < stage.clientHeight * 1.08) || compactCatalogue !== needsCompactCatalogue()) resize();
}

function resize() {
  invalidate();
  if (isCameraResetting) {
    resizeAfterCamera = true;
    return;
  }
  const width = stage.clientWidth || 1;
  const height = stage.clientHeight || 1;
  const aspect = width / height;
  const device = getCurrentCameraDevice();
  const nextPortrait = width < height * 1.08;
  const changed = portrait !== nextPortrait || compactCatalogue !== needsCompactCatalogue();
  if (changed && isPageTransitioning) return;
  portrait = nextPortrait;
  compactCatalogue = needsCompactCatalogue();
  if (changed) rebuildSiteBoards();
  const cameraDeviceChanged = device !== viewportCameraDevice || changed;
  const defaultLayout = getCameraLayout();
  const layout = cameraViewMode === 'free' ? resizeFreeView() : getNavigationCameraLayout();
  const viewSize = hasInitializedViewport && !cameraDeviceChanged && cameraViewMode === 'default'
    ? getResizedViewSize(currentCameraViewSize, viewportBaseViewSize, layout.viewSize)
    : layout.viewSize;
  viewportBaseViewSize = defaultLayout.viewSize;
  viewportCameraDevice = device;
  applyCameraViewSize(viewSize, aspect);

  if (!hasInitializedViewport || cameraDeviceChanged || cameraViewMode !== 'default') {
    camera.position.copy(layout.position);
    camera.zoom = layout.zoom;
    controls.target.copy(layout.target);
    camera.lookAt(layout.target);
    hasInitializedViewport = true;
    if (cameraViewMode === 'top') readingLayout = layout;
  } else if (!isPageTransitioning && !isCameraResetting) {
    // Keep any manual pan, orbit or zoom while adjusting for the tools.
    const shift = layout.target.clone().sub(viewportBaseTarget);
    controls.target.add(shift);
    camera.position.add(shift);
  }
  viewportBaseTarget = defaultLayout.target;
  viewportBasePosition = defaultLayout.position;

  camera.far = layout.far ?? pageCameraFar;
  camera.updateProjectionMatrix();
  controls.update();

  renderer.setPixelRatio(THREE.MathUtils.clamp(window.devicePixelRatio, 1.5, maxDevicePixelRatio));
  renderer.setSize(width, height, false);
}

function animate(now = performance.now()) {
  requestAnimationFrame(animate);
  if (!modalManager.projectDetails.root.hidden && !isPageTransitioning) return;
  if (!activeOverlayPageId && !isCameraResetting && !isPageTransitioning && cameraViewMode !== 'top' && !pointerGesture?.returning) {
    if (cameraViewMode === 'default') clampControlsTarget();
    controls.update();
    if (cameraViewMode === 'free') keepFreeViewAtGroundHeight();
  }

  // Idle boards need no GPU work. The last transition frame and asynchronously
  // loaded artwork must still paint even when the camera has not moved.
  if (!needsRender && !liftingKeys.size && !pointerGesture && !isPageTransitioning &&
      !isCameraResetting && !transitionManager.isTransitioning) return;
  needsRender = isPageTransitioning || isCameraResetting || transitionManager.isTransitioning;
  if (!isCameraResetting && !isPageTransitioning && cameraViewMode === 'default') {
    portfolio.setMoved(camera.position.distanceToSquared(viewportBasePosition) > 0.0004 ||
      controls.target.distanceToSquared(viewportBaseTarget) > 0.0004 ||
      Math.abs(camera.zoom - DEFAULT_CAMERA.zoom) > 0.001);
  }
  updateKeys();
  updateSiteBoards(now);
  // The light and floor travel with the viewport along the full gallery.
  floor.position.x = controls.target.x;
  floor.position.z = controls.target.z;
  const floorScale = cameraViewMode === 'free'
    ? Math.max(1, currentCameraViewSize / camera.zoom * (stage.clientWidth / stage.clientHeight + 2.5) / 1000)
    : 1;
  floor.scale.setScalar(floorScale);
  keyLight.position.copy(lightOffset);
  keyLight.position.x += controls.target.x;
  keyLight.position.z += controls.target.z;
  keyLight.target.position.set(controls.target.x, 0, controls.target.z);
  infiniteGrid.update(camera);
  renderer.render(scene, camera);
}

if (renderer) {
  new ResizeObserver(resize).observe(stage);
  resize();
  animate();
} else {
  portfolio.showFallback(galleryBackTarget);
}
if (initialOverlayPageId) openPageOverlay(initialOverlayPageId, { replaceUrl: true, historyState: initialHistoryState });

function rebuildSiteBoards() {
  clearHover(true);
  pointerGesture = null;
  const boardProgress = new Map([...siteBoards].map(([id, board]) => [id, board.rise.progress]));
  for (const board of siteBoards.values()) {
    removeBoardDetails(board);
    board.preview.dispose();
    scene.remove(board.group);
  }
  siteBoards.clear();
  freeViewDetails.clear();
  fallbackBoardId = undefined;
  siteMap = createSiteMap(sitePages, { portrait, compact: compactCatalogue });
  for (const page of sitePages) {
    if (siteMap.entries.has(page.id)) addSiteBoard(page, siteMap.entries.get(page.id), boardProgress.get(page.id));
  }
  prepareSiteBoard(stateManager.getCurrentPage());
  refreshGridExclusions();
  portfolio.setMapLabels(siteMap.labels, navigate);
  invalidate();
}

function addSiteBoard(page, location, progress) {
  const group = new THREE.Group();
  group.name = `site-board-${page.id}`;
  group.position.set(location.x, 0, location.z);
  const board = { page, group, location };
  siteBoards.set(page.id, board);
  replaceBoardPreview(board, getPageBlocks(page), getBoardVariant(page, false), progress);
  scene.add(group);
  return board;
}

function getBoardVariant(page, active) {
  if (isCataloguePage(page.id)) {
    return active ? Math.floor(catalogueOffset / catalogueCapacity(portrait, compactCatalogue)) : 0;
  }
  if (page.template === 'tagDirectory') return active ? tagSection : 'topic';
  return null;
}

function getPageBlocks(page, variant = getBoardVariant(page, false)) {
  if (page.id === 'home') return homeBoard(page, portrait, pagesData.pages);
  if (isCataloguePage(page.id)) return catalogueLayout(page, { pageIndex: variant });
  if (page.template === 'tagDirectory') return directoryBoard(page, portrait, variant, compactCatalogue);
  const navigation = projectNavigationById.get(page.id);
  if (navigation) {
    return projectBoard({ ...page, projectNavigation: { ...navigation, backTarget: galleryBackTarget } }, portrait);
  }
  return generateLayout(page, { isMobile: portrait, fillerRings });
}

function replaceBoardPreview(board, blocks, variant, progress = board.details ? board.rise.progress : 0) {
  if (board.preview) {
    board.group.remove(board.preview);
    board.preview.dispose();
  }
  board.blocks = blocks;
  board.variant = variant;
  board.rise = new BoardRise(blocks, progress);
  board.preview = createBoardPreview(blocks, progress);
  board.preview.visible = !board.details;
  board.footprints = getLayoutFootprints(blocks, board.location);
  board.group.add(board.preview);
  board.rise.applyToDetails(board.details);
}

function removeBoardDetails(board) {
  if (!board?.details) return;
  board.details.traverse(object => {
    if (object.material?.map?.isCanvasTexture) object.material.map.dispose();
  });
  board.group.remove(board.details);
  disposeGroup(board.details);
  board.details = null;
  board.preview.visible = true;
}

function prepareSiteBoard(page) {
  let board = siteBoards.get(page.id);
  if (!board) {
    const old = siteBoards.get(fallbackBoardId);
    if (old) {
      removeBoardDetails(old);
      old.preview.dispose();
      scene.remove(old.group);
      siteBoards.delete(fallbackBoardId);
    }
    fallbackBoardId = page.id;
    board = addSiteBoard(page, siteMap.fallback);
    refreshGridExclusions();
  }
  board.page = page;
  const variant = getBoardVariant(page, true);
  if (board.variant !== variant) {
    removeBoardDetails(board);
    replaceBoardPreview(board, getPageBlocks(page, variant), variant);
    refreshGridExclusions();
  }
  buildBoardDetails(board);
  board.preview.visible = false;
  currentGroup = board.details;
  board.group.updateMatrixWorld(true);
  const back = projectNavigationById.get(page.id) ? galleryBackTarget : page.backTarget;
  if (back) updateGroupBackTarget(currentGroup, back);
  return board;
}

function buildBoardDetails(board) {
  if (board.details) return;
  const details = new THREE.Group();
  details.name = `page-${board.page.id}`;
  for (const block of board.blocks) details.add(createPageBlock(block));
  board.rise.applyToDetails(details);
  board.group.add(details);
  board.details = details;
}

function catalogueLayout(page, { pageIndex, direction = 0 } = {}) {
  // Keep a project in view across orientation changes, even when the number
  // of rows per page changes.
  const capacity = catalogueCapacity(portrait, compactCatalogue);
  return catalogueBoard(page, portrait, pagesData.pages, {
    compact: compactCatalogue,
    pageIndex: pageIndex ?? Math.floor(catalogueOffset / capacity) + direction,
  });
}

function createPageBlock(block) {
  const group = createBlock(block, textureLoader);
  group.traverse(object => {
    if (object instanceof Text) object.addEventListener('synccomplete', invalidate);
  });
  return group;
}

function refreshGridExclusions() {
  infiniteGrid.setExclusions([...siteBoards.values()].flatMap(board => board.footprints));
  invalidate();
}

function updateSiteBoards(now) {
  camera.updateMatrixWorld();
  const showMap = cameraViewMode === 'free';
  const visibleHeight = currentCameraViewSize / camera.zoom;
  const showDetails = visibleHeight <= 34 && visibleHeight * stage.clientWidth / stage.clientHeight <= 48;
  if (showMap) updateFreeViewDetails(now, showDetails);
  const viewScale = visibleHeight / (viewportBaseViewSize / DEFAULT_CAMERA.zoom);
  infiniteGrid.setOverview(THREE.MathUtils.smoothstep(viewScale, 2, 8));
  for (const board of siteBoards.values()) {
    const { preview, details } = board;
    preview.visible = !details || (showMap && !showDetails);
    if (details) details.visible = !preview.visible;
    if (board.rise.update(board, camera, now, reducedMotion.matches)) invalidate();
  }
  if (showMap) portfolio.updateMapLabels(projectMapLabel, stateManager.currentPageId);
}

function updateFreeViewDetails(now, showDetails) {
  if (isCameraResetting) return;
  if (!showDetails) {
    clearFreeViewDetails();
    return;
  }
  // Wait until the user settles over a board before printing its full-resolution faces.
  if (now - lastFreeViewMove < 120 || pointerGesture) {
    invalidate();
    return;
  }
  const activePageId = stateManager.currentPageId;
  const nearby = new Set([...siteBoards.values()]
    .filter(board => board.page.id !== activePageId && getBoardProgress(camera, board.group.position) > 0)
    .sort((a, b) => a.group.position.distanceToSquared(controls.target) - b.group.position.distanceToSquared(controls.target))
    .slice(0, 3));
  for (const board of freeViewDetails) {
    if (!nearby.has(board)) {
      removeBoardDetails(board);
      freeViewDetails.delete(board);
    }
  }
  for (const board of nearby) {
    buildBoardDetails(board);
    freeViewDetails.add(board);
  }
}

function clearFreeViewDetails(keepPageId) {
  for (const board of freeViewDetails) {
    if (board.page.id !== keepPageId) removeBoardDetails(board);
  }
  freeViewDetails.clear();
}

async function goToPage(pageId, options = {}) {
  if (navigationBusy()) {
    queuedNavigation = { pageId, options };
    queuedView = null;
    return;
  }
  queuedNavigation = null;
  const lastPageId = stateManager.currentPageId;
  if (options.historyState) {
    restoreNavigationPages(options.historyState, pageId, (page) => stateManager.upsertPage(page));
    galleryBackTarget = getSavedGalleryBackTarget(options.historyState);
    tagSection = stateManager.getPage(pageId)?.tagKind ?? options.historyState.tagSection ?? 'topic';
    catalogueOffset = options.historyState.catalogueOffset ?? 0;
  } else if (options.tag && pageId !== lastPageId) {
    const tagPage = createTagProjectPage(pagesData, options.tag, options.backTarget);
    stateManager.upsertPage(tagPage);
    tagSection = tagPage.tagKind;
  } else if (options.openDirectory && lastPageId !== 'tags' && !lastPageId.startsWith('tag:')) {
    stateManager.upsertPage(createTagsPage(pagesData, { backTarget: lastPageId }));
  }
  if (!stateManager.getPage(pageId)) pageId = fallbackPageId;
  if (stateManager.getPage(pageId)?.template === 'overlay') {
    openPageOverlay(pageId, options);
    return;
  }
  if (!options.preserveOverlay) closePageOverlay();
  const navigation = projectNavigationById.get(pageId);
  const lastNavigation = projectNavigationById.get(lastPageId);
  const staysInGallery = navigation && lastNavigation?.categoryId === navigation.categoryId;
  if (pageId !== lastPageId && isCataloguePage(pageId) && !options.historyState) {
    // Return to the original result page or keep the last project in view.
    const returningToTag = lastNavigation && pageId.startsWith('tag:') && pageId === galleryBackTarget;
    if (!returningToTag) catalogueOffset = lastNavigation?.categoryId === pageId ? lastNavigation.index : 0;
  }
  if (navigation && !options.historyState && !staysInGallery && !options.preservePrevious) {
    galleryBackTarget = isCataloguePage(lastPageId) ? lastPageId : fallbackPageId;
  }
  if (navigation && options.preservePrevious && !options.historyState &&
      (lastPageId === galleryBackTarget || lastPageId === 'tags')) {
    galleryBackTarget = fallbackPageId;
  }

  const wasFree = cameraViewMode === 'free';
  if (wasFree) closeFreeView(pageId);
  const nextPage = stateManager.goToPage(pageId);
  portfolio.render(nextPage, galleryBackTarget);
  if (options.preserveOverlay) portfolio.setTitle(stateManager.getPage(activeOverlayPageId));
  if (pageId !== lastPageId && !options.preservePrevious && !staysInGallery) previousPageId = lastPageId;
  if (!options.preserveOverlay) syncUrlToPage(pageId, {
    replace: options.replaceUrl ?? false, historyState: getNavigationHistoryState(nextPage),
  });
  if (!renderer) return;

  pointerGesture = null;
  clearHover(true);
  prepareSiteBoard(nextPage);
  if (pageId === lastPageId && !wasFree && !options.resetView) return;

  const nextLayout = getCameraLayout();
  viewportBaseViewSize = nextLayout.viewSize;
  viewportBaseTarget = nextLayout.target;
  viewportBasePosition = nextLayout.position;
  portfolio.setMoved(false);
  controls.enabled = false;
  isPageTransitioning = true;

  try {
    const layout = getNavigationCameraLayout();
    const distance = controls.target.distanceTo(layout.target);
    const duration = Math.min(1120, 440 + distance * 6);
    await animateCameraToLayout(layout, duration);
  } finally {
    if (pageId !== lastPageId) removeBoardDetails(siteBoards.get(lastPageId));
    finishBoardTransition();
    if (cameraViewMode === 'top') readingLayout = getReadingCameraLayout();
    syncControlAvailability();
    drainNavigation();
  }
}

function navigationBusy() {
  return isPageTransitioning || transitionManager.isTransitioning || isCameraResetting || overlayHistoryPending;
}

function drainNavigation() {
  if (navigationBusy()) return;
  if (queuedNavigation) {
    const { pageId, options } = queuedNavigation;
    queuedNavigation = null;
    void goToPage(pageId, options);
  }
  if (queuedView && !navigationBusy()) {
    const action = queuedView;
    queuedView = null;
    onView(action);
  }
}

function navigate(page, tag, origin, { back = false, galleryStep = false } = {}) {
  if (back) return goToPage(page, { preservePrevious: true });
  if (tag) return goToTagPage(tag);
  if (page === 'tags') return goToTagsDirectory();
  return goToPage(page, { origin, resetView: page === fallbackPageId, preservePrevious: galleryStep });
}

function onView(action, origin) {
  if (action === 'details') {
    const modal = stateManager.getCurrentPage().projectDetails?.modal;
    if (modal) activateBlock({ type: 'moreInfo', modal }, origin);
    return;
  }
  if (!renderer || activeOverlayPageId) return;
  if (action === 'free') action = cameraViewMode === 'free' ? 'map-exit' : 'map-enter';
  if (action === 'top') action = cameraViewMode === 'top' ? 'orbit' : 'reading';
  const mapAdjustment = action.startsWith('map-') && action !== 'map-exit' && action !== 'map-enter';
  if (navigationBusy()) {
    if (!mapAdjustment) queuedView = action;
    return;
  }
  if (!mapAdjustment) queuedView = null;
  if (action === 'map-enter') {
    if (cameraViewMode !== 'free') void enterFreeView();
  } else if (action === 'map-exit') {
    if (cameraViewMode === 'free') void leaveFreeView();
  } else if (mapAdjustment) {
    if (cameraViewMode === 'free') handleFreeViewAction(action);
  } else if (action === 'reading') {
    if (cameraViewMode === 'free') void leaveFreeView('top');
    else void enterReadingView();
  } else if (action === 'orbit') {
    if (cameraViewMode === 'free') void leaveFreeView('default');
    else if (cameraViewMode === 'top') void leaveReadingView();
  } else if (action === 'reset' && cameraViewMode === 'default') {
    void animateCameraToDefault(450);
  }
}

function openPageOverlay(pageId, { replaceUrl = false, origin, historyState = {} } = {}) {
  const page = stateManager.getPage(pageId);
  if (!page?.overlay) return;
  if (!replaceUrl && activeOverlayPageId === pageId && modalManager.projectDetails.root.dataset.state === 'open') return;
  clearHover();
  pointerGesture = null;
  syncControlsToCamera();
  controls.enabled = false;
  activeOverlayPageId = pageId;
  queuedView = null;
  const savedBackground = replaceUrl ? stateManager.getPage(historyState.backgroundPageId) : null;
  const backgroundPageId = savedBackground && savedBackground.template !== 'overlay'
    ? savedBackground.id : stateManager.currentPageId;
  const overlayPushed = !replaceUrl || historyState.overlayPushed === true;
  syncUrlToPage(pageId, { replace: replaceUrl, historyState: {
    ...getNavigationHistoryState(stateManager.getPage(backgroundPageId)), backgroundPageId, overlayPushed,
  } });
  portfolio.setTitle(page);
  modalManager.openPage(page.overlay, {
    origin,
    onTag: tag => goToTagPage(tag, 'tags'),
    onDismiss: () => {
      portfolio.setTitle(stateManager.getPage(backgroundPageId));
      // User dismissal owns one history step; route-driven closes never do.
      activeOverlayPageId = null;
      syncControlAvailability();
      if (getPageIdFromUrl() !== pageId) return;
      if (overlayPushed) {
        overlayHistoryPending = true;
        window.history.back();
      } else {
        syncUrlToPage(backgroundPageId, { replace: true, historyState: getNavigationHistoryState(stateManager.getPage(backgroundPageId)) });
      }
    },
  });
  if (backgroundPageId !== stateManager.currentPageId) {
    // Restore this history entry's background beneath the covering 2D panels.
    void goToPage(backgroundPageId, { replaceUrl: true, preservePrevious: true, preserveOverlay: true });
  }
}

function closePageOverlay() {
  activeOverlayPageId = null;
  modalManager.closePage();
  syncControlAvailability();
}

function handlePopState() {
  const pageId = getPageIdFromUrl() ?? fallbackPageId;
  // Capture this entry before a running transition queues the navigation.
  const options = { replaceUrl: true, historyState: getRouteHistoryState(pageId), resetView: pageId === fallbackPageId };
  if (overlayHistoryPending && queuedNavigation) {
    overlayHistoryPending = false;
    drainNavigation();
    return;
  }
  overlayHistoryPending = false;
  void goToPage(pageId, options);
}

function handlePointerMove(event) {
  const gesture = pointerGesture?.pointerId === event.pointerId ? pointerGesture : null;
  if (gesture) {
    const drag = gesture.drag.move(event.clientX, event.clientY);
    if (gesture.viewMode === 'top') {
      event.stopImmediatePropagation();
      event.preventDefault();
      clearHover();
      if (gesture.returning) {
        continueReadingReturnDrag(gesture, event);
      } else if (drag.released) {
        beginReadingReturnDrag(gesture, event);
      } else {
        applyReadingDrag(drag);
      }
      return;
    }
    if (!drag.isClick) {
      clearHover();
      return;
    }
  }
  if (transitionManager.isTransitioning || isPageTransitioning || isCameraResetting) return;
  if (cameraViewMode === 'free') {
    if (event.buttons) return;
    const board = getMapHit(event);
    canvas.style.cursor = board ? 'pointer' : '';
    portfolio.setMapHover(board && getMapPageTitle(board.page), event.clientX, event.clientY);
    return;
  }
  const hit = getInteractiveHit(event);
  if (hit?.object === hoveredMesh) return;
  clearHover();
  if (hit) {
    hoveredMesh = hit.object;
    liftingKeys.add(hoveredMesh);
    canvas.style.cursor = 'pointer';
  }
}

function handlePointerDown(event) {
  if (transitionManager.isTransitioning || isPageTransitioning || isCameraResetting) {
    event.stopImmediatePropagation();
    return;
  }
  const freeView = cameraViewMode === 'free';
  if (freeView && pointerGesture && pointerGesture.pointerId !== event.pointerId) pointerGesture.mapPageId = undefined;
  if (event.button !== 0 || pointerGesture) return;
  const topView = cameraViewMode === 'top';
  if (freeView) clearHover();
  pointerGesture = {
    pointerId: event.pointerId,
    viewMode: cameraViewMode,
    drag: new ReadingDrag(event.clientX, event.clientY, getCurrentCameraDevice() === 'mobile' ? 64 : 84),
    hit: freeView ? null : getInteractiveHit(event),
    mapPageId: freeView ? getMapHit(event)?.page.id : undefined,
    returning: false,
  };
  if (pointerGesture.hit) liftingKeys.add(pointerGesture.hit.object);
  if (topView) {
    event.stopImmediatePropagation();
    event.preventDefault();
    canvas.setPointerCapture(event.pointerId);
  }
}

function handlePointerUp(event) {
  const gesture = pointerGesture;
  if (!gesture || gesture.pointerId !== event.pointerId) return;
  pointerGesture = null;
  if (gesture.hit) liftingKeys.add(gesture.hit.object);
  const drag = gesture.drag.move(event.clientX, event.clientY);
  if (gesture.viewMode === 'free') {
    if (drag.isClick && cameraViewMode === 'free' && gesture.mapPageId && gesture.mapPageId === getMapHit(event)?.page.id) {
      void navigate(gesture.mapPageId);
    }
    return;
  }
  if (gesture.viewMode === 'top') {
    event.stopImmediatePropagation();
    event.preventDefault();
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    if (gesture.returning) {
      continueReadingReturnDrag(gesture, event);
      finishReadingReturnDrag();
      return;
    }
    if (drag.released) {
      void leaveReadingView();
      return;
    }
    if (!drag.isClick) {
      void animateCameraToLayout(readingLayout, 180);
      return;
    }
  }
  // A drag that starts on a button must never activate that button on release.
  if (!drag.isClick || isCameraResetting || isPageTransitioning) return;
  // Shift-click a tile corner during development. Reload to restore the defaults.
  if (import.meta.env.DEV && event.shiftKey) {
    const blockHit = getBlockHit(event);
    if (blockHit) previewCorner(currentGroup, blockHit);
    invalidate();
    return;
  }
  const hit = getInteractiveHit(event);
  if (hit?.object !== gesture.hit?.object) return;
  activateBlock(hit?.object.userData.blockData, { x: event.clientX, y: event.clientY });
}

function handlePointerCancel(event) {
  if (pointerGesture?.pointerId !== event.pointerId) return;
  const gesture = pointerGesture;
  pointerGesture = null;
  if (gesture.hit) liftingKeys.add(gesture.hit.object);
  if (gesture.returning) {
    finishReadingReturnDrag();
    return;
  }
  if (gesture.viewMode === 'top' && !gesture.returning && readingLayout && !isCameraResetting) {
    void animateCameraToLayout(readingLayout, 180);
  }
}

function activateBlock(blockData, origin) {
  if (!blockData) return;
  if (!hasBlockAction(blockData)) return;
  if (blockData.action?.type === 'state') {
    if (blockData.action.target === 'tags') {
      goToTagsDirectory();
      return;
    }
    goToPage(blockData.action.target, { origin });
    return;
  }
  if (blockData.action?.type === 'project') {
    goToPage(blockData.action.target, { preservePrevious: true });
    return;
  }
  if (blockData.action?.type === 'cataloguePage') {
    if (!blockData.isCurrentPage) void turnCataloguePage(blockData.action);
    return;
  }
  if (blockData.action?.type === 'tagSection') {
    if (tagSection !== blockData.action.kind) {
      tagSection = blockData.action.kind;
      syncUrlToPage('tags', { replace: true, historyState: getNavigationHistoryState() });
      prepareSiteBoard(stateManager.getCurrentPage());
    }
    return;
  }
  if (blockData.action?.type === 'tag') {
    goToTagPage(blockData.action.tag);
    return;
  }
  if (blockData.action?.type === 'back') {
    goToPage(blockData.action.target ?? previousPageId, { preservePrevious: true });
    return;
  }
  if (blockData.type === 'moreInfo') {
    clearHover(true);
    modalManager.openModal(blockData.modal, {
      projectId: stateManager.currentPageId,
      projectDetails: stateManager.getCurrentPage().projectDetails,
      origin,
      onTag: goToTagPage,
    });
    return;
  }
  if (blockData.action?.type === 'link') {
    window.open(blockData.action.url, '_blank', 'noopener,noreferrer');
  }
}

async function turnCataloguePage(action, selectEdge = false) {
  if (isPageTransitioning || transitionManager.isTransitioning) return;
  const page = stateManager.getCurrentPage();
  const layout = catalogueLayout(page, action);
  const cubes = layout.filter(block => block.subtype === 'pageIndicator');
  const active = cubes.find(block => block.isCurrentPage);
  if (!active) return;
  catalogueOffset = active.pageIndex * catalogueCapacity(portrait, compactCatalogue);
  syncUrlToPage(page.id, { replace: true, historyState: getNavigationHistoryState() });
  clearHover(true);
  // Keep the controls in place while the project rows sink and rise.
  for (const child of currentGroup.children) {
    const { blockData, mesh } = child.userData;
    if (blockData.subtype !== 'pageIndicator') continue;
    const next = cubes[blockData.pageIndex];
    if (next.isCurrentPage === blockData.isCurrentPage) continue;
    Object.assign(blockData, next);
    mesh.material.color.set(next.color);
    child.scale.y = next.height / mesh.userData.originalHeight;
  }
  const work = layout.filter(block => block.face === 'work');
  const selected = selectEdge && work.at(action.direction === 1 ? 0 : -1);
  if (selected) selected.selected = true;
  isPageTransitioning = true;
  try {
    await transitionManager.replaceChildren({
      parent: currentGroup,
      oldChildren: currentGroup.children.filter(child => child.userData.blockData.face === 'work'),
      newChildren: work.map(createPageBlock),
      camera,
      reduceMotion: reducedMotion.matches,
    });
    replaceBoardPreview(siteBoards.get(page.id), layout, active.pageIndex);
    refreshGridExclusions();
  } finally {
    finishBoardTransition();
    drainNavigation();
  }
  return selected?.content;
}

function browseCatalogue(key) {
  if (isPageTransitioning || transitionManager.isTransitioning || cameraViewMode === 'free') return;
  const tiles = currentGroup.children.map(child => child.userData.blockData).filter(block => block.face === 'work');
  if (!tiles.length) return;
  const index = tiles.findIndex(tile => tile.selected);
  if (key === 'Enter') {
    if (index >= 0) activateBlock(tiles[index]);
    return;
  }
  const direction = key === 'ArrowLeft' ? -1 : 1;
  if (index >= 0 && !tiles[index + direction] &&
      currentGroup.children.some(child => child.userData.blockData.subtype === 'pageIndicator')) {
    return turnCataloguePage({ direction }, true);
  }
  const start = index < 0 && direction < 0 ? 0 : index;
  const tile = tiles[(start + direction + tiles.length) % tiles.length];
  clearHover(true);
  selectWork(currentGroup, tile.action.target);
  return tile.content;
}

function goToTagsDirectory() {
  return goToPage('tags', { openDirectory: true });
}

function getValidBackTarget(target, fallback = fallbackPageId) {
  if (typeof target === 'string' && target.startsWith('tag:') && normalizeTag(target.slice(4))) {
    return getTagPageId(target.slice(4));
  }
  return pagesData.pages.some((page) => page.id === target && page.template !== 'overlay') ? target : fallback;
}

function getSavedGalleryBackTarget(historyState = {}) {
  const target = getValidBackTarget(historyState.galleryBackTarget);
  return isCataloguePage(target) ? target : fallbackPageId;
}

function restoreNavigationPages(historyState, pageId, upsert) {
  // The directory's origin differs from a result page's own Back target (Tags).
  const tagsTarget = getValidBackTarget(historyState.tagsBackTarget
    ?? (historyState.pageId === 'tags' ? historyState.backTarget : undefined));
  upsert(createTagsPage(pagesData, { backTarget: tagsTarget === 'tags' ? fallbackPageId : tagsTarget }));
  const savedGalleryTarget = getSavedGalleryBackTarget(historyState);
  if (savedGalleryTarget.startsWith('tag:')) {
    upsert(createTagProjectPage(pagesData, savedGalleryTarget.slice(4), getValidBackTarget(historyState.galleryTagBackTarget, 'tags')));
  }
  const resultPageId = pageId?.startsWith('tag:') ? pageId : historyState.backgroundPageId;
  if (resultPageId?.startsWith('tag:')) {
    const backTarget = getValidBackTarget(historyState.backTarget, 'tags');
    upsert(createTagProjectPage(pagesData, resultPageId.slice(4), backTarget === resultPageId ? 'tags' : backTarget));
  }
}

function getNavigationHistoryState(page = stateManager.getCurrentPage()) {
  return {
    tagsBackTarget: stateManager.getPage('tags')?.backTarget ?? fallbackPageId,
    tagSection,
    ...(isCataloguePage(page?.id) || galleryBackTarget.startsWith('tag:') ? { catalogueOffset } : {}),
    galleryBackTarget,
    ...(galleryBackTarget.startsWith('tag:') ? {
      galleryTagBackTarget: stateManager.getPage(galleryBackTarget)?.backTarget ?? 'tags',
    } : {}),
    ...(page?.backTarget ? { backTarget: page.backTarget } : {}),
  };
}

function updateGroupBackTarget(group, target) {
  group.traverse((object) => {
    const action = object.userData.blockData?.action;
    if (action?.type === 'back') action.target = target;
  });
}

function goToTagPage(tag, backTarget = stateManager.currentPageId) {
  const id = normalizeTag(tag);
  if (id) return goToPage(getTagPageId(id), { tag, backTarget });
}

function setPointerRay(x, y, rect = canvas.getBoundingClientRect()) {
  pointer.x = ((x - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((y - rect.top) / rect.height) * 2 + 1;
  camera.updateMatrixWorld();
  raycaster.setFromCamera(pointer, camera);
}

function getMapHit(event) {
  setPointerRay(event.clientX, event.clientY);
  const boards = [...siteBoards.values()];
  // A raised tile's visible face can project beyond its ground footprint.
  const tileHit = raycaster.intersectObjects(boards.map(board => board.preview), false)
    .find(hit => hit.point.y >= floorY);
  if (tileHit) return boards.find(board => board.preview === tileHit.object);

  if (!raycaster.ray.intersectPlane(mapGround, mapHitPoint)) return null;
  return boards.find(board => board.footprints.some(({ minX, maxX, minZ, maxZ }) =>
    mapHitPoint.x >= minX && mapHitPoint.x <= maxX && mapHitPoint.z >= minZ && mapHitPoint.z <= maxZ,
  ));
}

function getMapPageTitle(page) {
  return page.projectDetails?.tileTitle ?? page.projectDetails?.title ?? page.title ??
    siteMap.labels.find(label => label.pageId === page.id)?.text ?? page.id;
}

function getBlockHit(event) {
  setPointerRay(event.clientX, event.clientY);
  const hits = raycaster.intersectObjects(currentGroup.children, true);
  return hits.find((hit) => hit.object.userData?.isBlockMesh && hit.object.scale.y > 0.01 && hit.point.y > floorY);
}

function getInteractiveHit(event) {
  const blockHit = getBlockHit(event);
  if (!blockHit || !hasBlockAction(blockHit.object.userData.blockData)) return null;
  return blockHit;
}

function updateKeys() {
  for (const mesh of liftingKeys) {
    const pressed = pointerGesture?.hit?.object === mesh && pointerGesture.drag.maxDistance < 6;
    const active = hoveredMesh === mesh;
    const limit = mesh.userData.blockData.subtype === 'pageIndicator' ? 0.055 : 0.14;
    const offset = reducedMotion.matches ? 0 : pressed ? -0.06 : active ? limit : 0;
    const y = mesh.userData.originalY + offset;
    mesh.position.y = THREE.MathUtils.lerp(mesh.position.y, y, pressed ? 0.65 : 0.34);
    const print = mesh.userData.print;
    if (print) print.material.color.setHex(pressed ? 0xc0bdb6 : active ? 0xf1eee6 : 0xffffff);
    if (Math.abs(mesh.position.y - y) < 0.003) {
      mesh.position.y = y;
      liftingKeys.delete(mesh);
    }
  }
}

function clearHover(immediate = false) {
  if (cameraViewMode === 'free') portfolio.setMapHover(null);
  if (hoveredMesh) liftingKeys.add(hoveredMesh);
  hoveredMesh = null;
  if (immediate === true) {
    for (const mesh of liftingKeys) {
      mesh.position.y = mesh.userData.originalY;
      mesh.userData.print?.material.color.setHex(0xffffff);
    }
    liftingKeys.clear();
    invalidate();
  }
  canvas.style.cursor = '';
}

function applyCameraViewSize(viewSize, aspect = stage.clientWidth / stage.clientHeight) {
  currentCameraViewSize = viewSize;
  camera.left = (-viewSize * aspect) / 2;
  camera.right = (viewSize * aspect) / 2;
  camera.top = viewSize / 2;
  camera.bottom = -viewSize / 2;
  camera.updateProjectionMatrix();
}

function getCameraLayout(pageId = stateManager.currentPageId, reading = false) {
  const width = stage.clientWidth || 1;
  const height = stage.clientHeight || 1;
  const vertical = width < height * 1.08;
  const page = stateManager.getPage(pageId);
  const catalogue = isCataloguePage(pageId);
  const [w, d] = boardSize(page, vertical, needsCompactCatalogue());
  const widePhone = height <= 540 && width / height > 1.55;
  // Fit the board to the viewport without changing the viewing angle.
  const layout = reading
    ? { ...DEFAULT_CAMERA, azimuthAngleDegrees: 0, polarAngleDegrees: 0.5 }
    : DEFAULT_CAMERA;
  const a = THREE.MathUtils.degToRad(layout.azimuthAngleDegrees);
  const p = THREE.MathUtils.degToRad(layout.polarAngleDegrees);
  const projectedW = w * Math.cos(a) + d * Math.sin(a);
  const projectedH = (w * Math.sin(a) + d * Math.cos(a)) * Math.cos(p) + 1.25 * Math.sin(p);
  const inset = reading ? 0.93 : vertical ? 0.97 : widePhone || catalogue ? 0.94 : 0.87;
  // Keep the board centered between the top contacts and bottom view controls.
  const available = Math.max(height * 0.32, Math.min(height * inset, height - 2 * portfolio.clearance()));
  const scale = Math.max(projectedH / available, projectedW / (width * inset));
  const viewSize = scale * height * layout.zoom;
  const { x, z } = siteMap.entries.get(pageId) ?? siteMap.fallback;
  const target = new THREE.Vector3(x, 1.25, z);
  return { ...layout, viewSize, target, position: target.clone().add(getSceneCameraOffset(layout)) };
}

function getCurrentCameraDevice() {
  return getCameraDevice(window.innerWidth, window.matchMedia('(pointer: coarse)').matches);
}

function getInitialPageId() {
  if (initialOverlayPageId) {
    const background = pagesData.pages.find((page) => page.id === initialHistoryState.backgroundPageId && page.template !== 'overlay');
    return background?.id ?? fallbackPageId;
  }
  return requestedPageId && pagesData.pages.some((page) => page.id === requestedPageId)
    ? requestedPageId
    : fallbackPageId;
}

function getPageIdFromUrl() {
  return getPageIdFromHash(window.location.hash);
}

function getRouteHistoryState(pageId) {
  const state = window.history.state;
  return state?.pageId === pageId ? { ...state } : {};
}

function syncUrlToPage(pageId, { replace = false, historyState = {} } = {}) {
  const targetHash = pageId === fallbackPageId ? '#/' : `#/${encodeURIComponent(pageId)}`;
  const targetUrl = `${window.location.pathname}${window.location.search}${targetHash}`;

  if (`${window.location.pathname}${window.location.search}${window.location.hash}` === targetUrl) {
    if (Object.keys(historyState).length) {
      window.history.replaceState({ pageId, ...historyState }, '', targetUrl);
    }
    return;
  }

  if (replace) {
    window.history.replaceState({ pageId, ...historyState }, '', targetUrl);
  } else {
    window.history.pushState({ pageId, ...historyState }, '', targetUrl);
  }
}

function getTagPageId(tag) {
  return `tag:${normalizeTag(tag)}`;
}

function animateCameraToDefault(duration) {
  return animateCameraToLayout(getNavigationCameraLayout(), duration);
}

function getNavigationCameraLayout(pageId = stateManager.currentPageId) {
  return cameraViewMode === 'top' ? getReadingCameraLayout(pageId) : getCameraLayout(pageId);
}

function getReadingCameraLayout(pageId = stateManager.currentPageId) {
  return getCameraLayout(pageId, true);
}

function getFreeCameraLayout() {
  const bounds = { ...siteMap.bounds };
  for (const board of siteBoards.values()) {
    for (const footprint of board.footprints) {
      bounds.minX = Math.min(bounds.minX, footprint.minX);
      bounds.maxX = Math.max(bounds.maxX, footprint.maxX);
      bounds.minZ = Math.min(bounds.minZ, footprint.minZ);
      bounds.maxZ = Math.max(bounds.maxZ, footprint.maxZ);
    }
  }
  return getSiteMapCameraLayout(stage.clientWidth || 1, stage.clientHeight || 1, bounds, portfolio.clearance());
}

function projectMapLabel({ x, z }) {
  mapLabelPoint.set(x, 1.25, z).project(camera);
  if (Math.abs(mapLabelPoint.x) >= 1 || Math.abs(mapLabelPoint.y) >= 1 || Math.abs(mapLabelPoint.z) >= 1) return null;
  return {
    x: (mapLabelPoint.x + 1) * stage.clientWidth / 2,
    y: (1 - mapLabelPoint.y) * stage.clientHeight / 2,
  };
}

async function enterFreeView() {
  clearHover(true);
  pointerGesture = null;
  syncControlsToCamera();
  freeViewReturnMode = cameraViewMode;
  cameraViewMode = 'free';
  portfolio.setReading(false);
  portfolio.setFreeView(true);
  readingLayout = null;
  await fitFreeView(780);
}

async function fitFreeView(duration) {
  clearHover();
  const frame = getFreeCameraLayout();
  configureFreeViewControls(frame);
  controls.enabled = false;
  await animateCameraToLayout(frame, duration);
}

function closeFreeView(keepPageId) {
  controls.enabled = false;
  pointerGesture = null;
  configureFreeViewControls(null);
  clearFreeViewDetails(keepPageId);
  cameraViewMode = 'default';
  portfolio.setFreeView(false);
}

function configureFreeViewControls(frame) {
  const free = Boolean(frame);
  controls.enableRotate = cameraControlsConfig.enableRotate && !free;
  controls.enableDamping = !free;
  controls.zoomToCursor = free;
  controls.mouseButtons.LEFT = free ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
  controls.touches.ONE = free ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE;
  controls.minZoom = frame?.minZoom ?? cameraControlsConfig.minZoom;
  controls.maxZoom = free ? frame.viewSize / 8 : cameraControlsConfig.maxZoom;
  const polar = free ? THREE.MathUtils.degToRad(frame.polarAngleDegrees) : null;
  const azimuth = free ? THREE.MathUtils.degToRad(frame.azimuthAngleDegrees) : null;
  controls.minPolarAngle = polar ?? cameraControlsConfig.minPolarAngle;
  controls.maxPolarAngle = polar ?? cameraControlsConfig.maxPolarAngle;
  controls.minAzimuthAngle = azimuth ?? cameraControlsConfig.minAzimuthAngle;
  controls.maxAzimuthAngle = azimuth ?? cameraControlsConfig.maxAzimuthAngle;
  freeViewFrame = frame;
}

function resizeFreeView() {
  const previous = freeViewFrame;
  const frame = getFreeCameraLayout();
  configureFreeViewControls(frame);
  if (!previous) return frame;
  const shift = controls.target.clone().sub(previous.target);
  shift.y = 0;
  return {
    ...frame,
    target: frame.target.clone().add(shift),
    position: frame.position.clone().add(shift),
    zoom: THREE.MathUtils.clamp(frame.zoom * camera.zoom / previous.zoom, controls.minZoom, controls.maxZoom),
  };
}

function keepFreeViewAtGroundHeight() {
  const heightChange = freeViewFrame.target.y - controls.target.y;
  if (Math.abs(heightChange) < 1e-8) return;
  // Keep the drag matched to the screen while grounding the camera after a pan or pinch.
  mapGestureOffset.subVectors(camera.position, controls.target);
  translateFreeView(mapGestureOffset.multiplyScalar(heightChange / mapGestureOffset.y));
}

function translateFreeView(offset) {
  controls.target.add(offset);
  camera.position.add(offset);
  camera.updateMatrixWorld();
  lastFreeViewMove = performance.now();
  invalidate();
}

function handleFreeViewAction(action) {
  clearHover();
  if (action === 'map-fit') {
    void fitFreeView(450);
  } else if (action === 'map-zoom-in' || action === 'map-zoom-out') {
    zoomFreeView(action === 'map-zoom-in' ? 1.35 : 1 / 1.35);
  } else {
    const step = Math.min(stage.clientWidth, stage.clientHeight) * 0.12;
    const offsets = {
      'map-left': [step, 0], 'map-right': [-step, 0],
      'map-up': [0, step], 'map-down': [0, -step],
    };
    if (offsets[action]) panFreeView(...offsets[action]);
  }
}

function handleFreeViewWheel(event) {
  if (cameraViewMode !== 'free' || !event.target.closest('#scene, .scene-map__label')) return;
  event.preventDefault();
  event.stopPropagation();
  if (!controls.enabled || isCameraResetting || isPageTransitioning) return;
  if (pointerGesture) pointerGesture.mapPageId = undefined;
  clearHover();
  const scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? stage.clientHeight : 1;
  const dx = event.deltaX * scale;
  const dy = event.deltaY * scale;
  if (!event.ctrlKey && (event.shiftKey || Math.abs(dx) > Math.abs(dy))) {
    panFreeView(event.shiftKey && dx === 0 ? -dy : -dx, event.shiftKey ? 0 : -dy);
    return;
  }
  zoomFreeView(Math.exp(-dy * (event.ctrlKey ? 0.008 : 0.002)), event.clientX, event.clientY);
}

function panFreeView(dx, dy) {
  const rect = canvas.getBoundingClientRect();
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  setPointerRay(x, y, rect);
  if (!raycaster.ray.intersectPlane(mapGround, mapGestureAnchor)) return;
  setPointerRay(x + dx, y + dy, rect);
  if (!raycaster.ray.intersectPlane(mapGround, mapHitPoint)) return;
  translateFreeView(mapGestureOffset.subVectors(mapGestureAnchor, mapHitPoint));
}

function zoomFreeView(multiplier, clientX, clientY) {
  const zoom = THREE.MathUtils.clamp(camera.zoom * multiplier, controls.minZoom, controls.maxZoom);
  if (zoom === camera.zoom) return;
  const rect = canvas.getBoundingClientRect();
  const x = clientX ?? rect.left + rect.width / 2;
  const y = clientY ?? rect.top + rect.height / 2;
  setPointerRay(x, y, rect);
  const anchor = raycaster.ray.intersectPlane(mapGround, mapGestureAnchor);
  camera.zoom = zoom;
  camera.updateProjectionMatrix();
  setPointerRay(x, y, rect);
  if (anchor && raycaster.ray.intersectPlane(mapGround, mapHitPoint)) {
    translateFreeView(mapGestureOffset.subVectors(anchor, mapHitPoint));
  } else {
    lastFreeViewMove = performance.now();
    invalidate();
  }
}

async function leaveFreeView(mode = freeViewReturnMode) {
  closeFreeView();
  if (mode === 'top') {
    await enterReadingView({ preserveZoom: true });
    return;
  }
  await animateCameraToDefault(680);
}

async function enterReadingView({ preserveZoom = false } = {}) {
  if (cameraViewMode === 'top') return;
  clearHover();
  pointerGesture = null;
  if (!preserveZoom) syncControlsToCamera();
  cameraViewMode = 'top';
  portfolio.setReading(true);
  controls.enabled = false;
  readingLayout = getReadingCameraLayout();
  await animateCameraToLayout(readingLayout, 480);
}

function applyReadingDrag(drag) {
  if (!readingLayout) return;
  // Only a few pixels of movement get through before the release threshold.
  const unitsPerPixel = readingLayout.viewSize / readingLayout.zoom / stage.clientHeight;
  const outward = readingLayout.position.clone().sub(readingLayout.target).normalize();
  const right = new THREE.Vector3(outward.z, 0, -outward.x).normalize();
  const up = new THREE.Vector3().crossVectors(outward, right);
  const offset = right.multiplyScalar(-drag.x * unitsPerPixel).addScaledVector(up, -drag.y * unitsPerPixel);
  controls.target.copy(readingLayout.target).add(offset);
  camera.position.copy(readingLayout.position).add(offset);
  camera.lookAt(controls.target);
}

function beginReadingReturnDrag(gesture, event) {
  gesture.returning = true;
  gesture.orbitLayout = getCameraLayout();
  const spherical = new THREE.Spherical().setFromVector3(
    gesture.orbitLayout.position.clone().sub(gesture.orbitLayout.target),
  );
  gesture.orbitRadius = spherical.radius;
  gesture.orbit = new ContinuedOrbitDrag(event.clientX, event.clientY, window.innerHeight,
    spherical.phi, spherical.theta, cameraControlsConfig);
  void leaveReadingView(gesture);
}

function getContinuedDragLayout(gesture) {
  return {
    ...gesture.orbitLayout,
    position: new THREE.Vector3().setFromSphericalCoords(
      gesture.orbitRadius, gesture.orbit.polarAngle, gesture.orbit.azimuthAngle,
    ).add(gesture.orbitLayout.target),
  };
}

function continueReadingReturnDrag(gesture, event) {
  gesture.orbit.move(event.clientX, event.clientY);
  if (!isCameraResetting) {
    const layout = getContinuedDragLayout(gesture);
    camera.position.copy(layout.position);
    controls.target.copy(layout.target);
    camera.lookAt(layout.target);
  }
}

function finishReadingReturnDrag() {
  if (!isCameraResetting) {
    syncControlsToCamera();
    syncControlAvailability();
  }
}

async function leaveReadingView(gesture) {
  clearHover();
  if (!gesture) pointerGesture = null;
  cameraViewMode = 'default';
  portfolio.setReading(false);
  readingLayout = null;
  controls.enabled = false;
  // The destination keeps following the held drag during the tween. After
  // arrival, that same pointer continues rotating until it is released.
  await animateCameraToLayout(getCameraLayout(), 420,
    gesture ? () => getContinuedDragLayout(gesture) : undefined);
}

function animateCameraToLayout(layout, duration, getLiveLayout) {
  if (reducedMotion.matches) duration = 0;
  const startViewSize = currentCameraViewSize;
  const endViewSize = layout.viewSize ?? startViewSize;
  const changesViewSize = endViewSize !== startViewSize;
  const startZoom = camera.zoom;
  const endZoom = layout.zoom ?? startZoom;
  const changesZoom = endZoom !== startZoom;
  const endFar = layout.far ?? pageCameraFar;
  camera.far = Math.max(camera.far, endFar);
  camera.updateProjectionMatrix();

  cameraStartPosition.copy(camera.position);
  cameraEndPosition.copy(layout.position);
  cameraStartTarget.copy(controls.target);
  cameraEndTarget.copy(layout.target);
  cameraStartQuaternion.copy(camera.quaternion);
  cameraTargetObject.position.copy(layout.position);
  cameraTargetObject.lookAt(layout.target);
  cameraEndQuaternion.copy(cameraTargetObject.quaternion);

  cameraResetAnimationId += 1;
  if (!hasCameraMovedToLayout(startViewSize, endViewSize) && Math.abs(startZoom - endZoom) < 0.001) {
    camera.far = endFar;
    camera.updateProjectionMatrix();
    finishCameraReset();
    return Promise.resolve();
  }

  const animationId = cameraResetAnimationId;
  const start = performance.now();

  isCameraResetting = true;
  syncControlAvailability();

  return new Promise((resolve) => {
    const finish = () => {
      camera.position.copy(cameraEndPosition);
      controls.target.copy(cameraEndTarget);
      camera.lookAt(cameraEndTarget);
      if (changesViewSize) applyCameraViewSize(endViewSize);
      camera.zoom = endZoom;
      camera.far = endFar;
      camera.updateProjectionMatrix();
      syncControlsToCamera();
      finishCameraReset();
      resolve();
    };

    if (duration === 0) {
      finish();
      return;
    }

    const tick = (now) => {
      if (animationId !== cameraResetAnimationId) {
        resolve();
        return;
      }

      const progress = THREE.MathUtils.clamp((now - start) / duration, 0, 1);
      const eased = easeInOutCubic(progress);

      if (getLiveLayout) cameraEndPosition.copy(getLiveLayout().position);
      camera.position.lerpVectors(cameraStartPosition, cameraEndPosition, eased);
      cameraResetTarget.lerpVectors(cameraStartTarget, cameraEndTarget, eased);
      controls.target.copy(cameraResetTarget);
      camera.lookAt(cameraResetTarget);
      if (changesViewSize) {
        applyCameraViewSize(startViewSize * (endViewSize / startViewSize) ** eased);
      }
      if (changesZoom) {
        camera.zoom = startZoom * (endZoom / startZoom) ** eased;
        camera.updateProjectionMatrix();
      }

      if (progress >= 1) {
        finish();
        return;
      }

      requestAnimationFrame(tick);
    };

    requestAnimationFrame(tick);
  });
}

function finishCameraReset() {
  isCameraResetting = false;
  if (resizeAfterCamera) {
    resizeAfterCamera = false;
    resize();
  }
  syncControlAvailability();
  if (queuedNavigation || queuedView) requestAnimationFrame(drainNavigation);
  invalidate();
}

function syncControlAvailability() {
  controls.enabled = cameraControlsConfig.enabled && !navigationBusy() && !activeOverlayPageId &&
    cameraViewMode !== 'top' && !pointerGesture?.returning;
}

function hasCameraMovedToLayout(startViewSize, endViewSize) {
  const rotationDelta = 2 * Math.acos(Math.min(1, Math.abs(cameraStartQuaternion.dot(cameraEndQuaternion))));

  return (
    cameraStartPosition.distanceTo(cameraEndPosition) > cameraResetThresholds.position ||
    cameraStartTarget.distanceTo(cameraEndTarget) > cameraResetThresholds.target ||
    rotationDelta > cameraResetThresholds.rotationRadians ||
    Math.abs(startViewSize - endViewSize) > cameraResetThresholds.viewSize
  );
}

function syncControlsToCamera() {
  // Drain leftover gesture damping without letting it shift the restored view.
  const position = camera.position.clone();
  const target = controls.target.clone();
  const zoom = camera.zoom;
  const wasDampingEnabled = controls.enableDamping;
  controls.enableDamping = false;
  controls.update();
  camera.position.copy(position);
  controls.target.copy(target);
  camera.zoom = zoom;
  camera.lookAt(target);
  camera.updateProjectionMatrix();
  controls.update();
  controls.enableDamping = wasDampingEnabled;
}

function clampControlsTarget() {
  const origin = viewportBaseTarget;
  controls.target.x = THREE.MathUtils.clamp(
    controls.target.x,
    origin.x + cameraControlsConfig.targetMin.x,
    origin.x + cameraControlsConfig.targetMax.x,
  );
  controls.target.y = THREE.MathUtils.clamp(
    controls.target.y,
    cameraControlsConfig.targetMin.y,
    cameraControlsConfig.targetMax.y,
  );
  controls.target.z = THREE.MathUtils.clamp(
    controls.target.z,
    origin.z + cameraControlsConfig.targetMin.z,
    origin.z + cameraControlsConfig.targetMax.z,
  );
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}
