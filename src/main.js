import { createSceneTools } from './core/sceneTools.js';
import { boardSize, homeBoard, projectBoard, directoryBoard } from './core/board.js';
import { DEFAULT_PALETTE } from './core/utils.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Text } from 'troika-three-text';
import pagesData from './data/pages.json';
import { createBlock } from './core/blockFactory.js';
import { previewCorner } from './core/printing.js';
import { generateLayout } from './core/layoutEngine.js';
import { ModalManager } from './core/modalManager.js';
import { StateManager } from './core/stateManager.js';
import { TransitionManager, disposeGroup } from './core/transitionManager.js';
import { getNewestProjectItems, getProjectNavigation, isWorkCategory, resolveCategoryPageId } from './core/projectNavigation.js';
import { createProjectGallery, getProjectTilePosition, recordProjectVisit, getGalleryReturnPlan } from './core/projectGallery.js';
import { InfiniteGrid, getBlockFootprints } from './core/infiniteGrid.js';
import { DEFAULT_CAMERA, getCameraDevice, getResizedViewSize, getSceneCameraOffset } from './core/cameraFraming.js';
import { hasBlockAction, ReadingDrag, ContinuedOrbitDrag } from './core/readingView.js';
import { getProjectTags, normalizeTag } from './core/projectTags.js';
import { createTagsPage } from './core/tagDirectory.js';
import { resultRows, resultBlocks, resultsPerPage } from './core/tagResults.js';

const canvas = document.querySelector('#scene');
const stage = canvas.parentElement;
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const portfolio = createSceneTools(pagesData.pages, { navigate, onView });
const fallbackPageId = 'home';
const fillerRings = 0;
const floorY = -0.0002;
const transitionTimeScale = 0.7;
const blockSwapDurationScale = 0.3 / 0.7;
const blockTransitionTimeScale = reducedMotion.matches ? 0 : transitionTimeScale * blockSwapDurationScale;
const pageSwapTimeScale = 1 / 1.5;
const cameraTravelTimeScale = 0.7;
const maxDevicePixelRatio = 2;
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

const initialHistoryState = window.history.state ?? {};
restoreNavigationPages(initialHistoryState, getPageIdFromUrl(), (page) => {
  const index = pagesData.pages.findIndex((candidate) => candidate.id === page.id);
  if (index < 0) pagesData.pages.push(page);
  else pagesData.pages[index] = page;
});
const requestedPageId = getPageIdFromUrl();
const initialOverlayPageId = pagesData.pages.find((page) => page.id === requestedPageId && page.template === 'overlay')?.id;
const initialCategory = isWorkCategory(requestedPageId) ? requestedPageId : null;
const stateManager = new StateManager(pagesData, getInitialPageId());

portfolio.render(stateManager.getCurrentPage(), getSavedGalleryBackTarget(initialHistoryState));
const initialLayout = getCameraLayout();
let currentCameraViewSize = initialLayout.viewSize;
let viewportBaseViewSize = currentCameraViewSize;
let viewportBaseTarget = initialLayout.target;
let viewportBasePosition = initialLayout.position;
let viewportCameraDevice = getCurrentCameraDevice();
let portrait = stage.clientWidth < stage.clientHeight * 1.08;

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

const camera = new THREE.OrthographicCamera(-2, 2, 2, -2, 0.1, 500);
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
  new THREE.PlaneGeometry(200, 200),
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
const transitionManager = new TransitionManager({ floorY, timeScale: blockTransitionTimeScale, pageTimeScale: pageSwapTimeScale });
const textureLoader = new THREE.TextureLoader(new THREE.LoadingManager(invalidate, invalidate));
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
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
let tagSection = initialHistoryState.tagSection ?? 'topic';
let previousPageId = fallbackPageId;
let galleryBackTarget = getSavedGalleryBackTarget(initialHistoryState);
let currentGroup = renderer ? buildPageGroup(stateManager.getCurrentPage()) : new THREE.Group();
let hoveredMesh = null;
const liftingKeys = new Set();
let needsRender = true;
controls.addEventListener('change', invalidate);
function invalidate() {
  needsRender = true;
}
let cameraResetAnimationId = 0;
let isCameraResetting = false;
let isPageTransitioning = false;
let hasInitializedViewport = false;
let queuedNavigation = null;
let cameraViewMode = 'default';
let readingLayout = null;
let pointerGesture = null;
let activeOverlayPageId = null;
scene.add(currentGroup);
infiniteGrid.setExclusions(getBlockFootprints([currentGroup]));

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
window.addEventListener('popstate', handlePopState);
if (!initialOverlayPageId) syncUrlToPage(stateManager.currentPageId, { replace: true, historyState: getNavigationHistoryState() });

function resize() {
  invalidate();
  const width = stage.clientWidth || 1;
  const height = stage.clientHeight || 1;
  const aspect = width / height;
  const device = getCurrentCameraDevice();
  const nextPortrait = width < height * 1.08;
  const changed = portrait !== nextPortrait;
  if (changed && isPageTransitioning) return;
  portrait = nextPortrait;
  if (changed) rebuildBoard();
  const cameraDeviceChanged = device !== viewportCameraDevice || changed;
  const defaultLayout = getCameraLayout();
  const layout = cameraViewMode === 'top' ? getReadingCameraLayout() : defaultLayout;
  const viewSize = hasInitializedViewport && !cameraDeviceChanged && cameraViewMode !== 'top'
    ? getResizedViewSize(currentCameraViewSize, viewportBaseViewSize, layout.viewSize)
    : layout.viewSize;
  viewportBaseViewSize = defaultLayout.viewSize;
  viewportCameraDevice = device;
  applyCameraViewSize(viewSize, aspect);

  if (!hasInitializedViewport || cameraDeviceChanged || cameraViewMode === 'top') {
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

  camera.updateProjectionMatrix();
  controls.update();

  renderer.setPixelRatio(THREE.MathUtils.clamp(window.devicePixelRatio, 1.5, maxDevicePixelRatio));
  renderer.setSize(width, height, false);
}

function animate() {
  requestAnimationFrame(animate);
  if (!modalManager.projectDetails.root.hidden && !isPageTransitioning) return;
  if (!activeOverlayPageId && !isCameraResetting && !isPageTransitioning && cameraViewMode === 'default' && !pointerGesture?.returning) {
    clampControlsTarget();
    controls.update();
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
  // The light and floor travel with the viewport along the full gallery.
  floor.position.x = controls.target.x;
  floor.position.z = controls.target.z;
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
if (initialOverlayPageId) openPageOverlay(initialOverlayPageId, { replaceUrl: true });
if (initialCategory) portfolio.openIndex(initialCategory);

function rebuildBoard() {
  invalidate();
  clearHover(true);
  pointerGesture = null;
  const old = currentGroup;
  currentGroup = buildPageGroup(stateManager.getCurrentPage());
  for (const id of old.userData.visitedPageIds ?? []) {
    const tile = currentGroup.userData.projectTiles.get(id);
    transitionManager.setProjectTileActive(tile, true);
    recordProjectVisit(currentGroup, id);
  }
  scene.remove(old);
  disposeGroup(old);
  scene.add(currentGroup);
  infiniteGrid.setExclusions(getBlockFootprints([currentGroup]));
}

function buildPageGroup(page) {
  const projectNavigation = getProjectNavigation(pagesData.pages, page.id);
  if (projectNavigation) {
    const backTarget = galleryBackTarget;
    // Reserve every position for travel, but print faces and fetch artwork
    // only when that project's tile is first raised.
    const gallery = createProjectGallery(pagesData.pages, projectNavigation.categoryId, (projectPage, navigation) => {
      const tile = new THREE.Group();
      tile.userData.prepare = () => {
        buildSinglePageGroup({
          ...projectPage,
          projectNavigation: { ...navigation, backTarget: gallery.userData.backTarget },
        }, { galleryTile: true, group: tile });
      };
      return tile;
    });
    gallery.userData.backTarget = backTarget;
    for (const [pageId, tile] of gallery.userData.projectTiles) {
      transitionManager.setProjectTileActive(tile, pageId === page.id);
    }
    recordProjectVisit(gallery, page.id);
    return gallery;
  }

  return buildSinglePageGroup(page);
}

function buildSinglePageGroup(page, { galleryTile = false, group = new THREE.Group() } = {}) {
  const pageForLayout = isProjectListPage(page)
    ? createProjectsLayoutPage(page)
    : page;
  const layout = page.id === 'home' ? homeBoard(page, portrait, pagesData.pages)
    : page.template === 'tagDirectory' ? directoryBoard(page, portrait, tagSection)
    : galleryTile ? projectBoard(page, portrait)
    : generateLayout(pageForLayout, { isMobile: portrait, fillerRings });
  group.name = `page-${page.id}`;

  layout.forEach((blockData) => {
    group.add(createBlock(
      galleryTile ? { ...blockData, projectPageId: page.id } : blockData,
      textureLoader,
    ));
  });

  group.traverse(object => {
    if (object instanceof Text) object.addEventListener('synccomplete', invalidate);
  });
  group.updateMatrixWorld(true);
  return group;
}

function createProjectsLayoutPage(page) {
  return {
    ...page,
    blocks: [...(page.blocks ?? []), ...resultRows(page, pagesData.pages, page.resultIndex ?? 0)],
  };
}

function buildProjectDynamicGroups(page) {
  const layout = generateLayout(createProjectsLayoutPage(page), { isMobile: portrait, fillerRings });
  return layout
    .filter((blockData) => blockData.carouselDynamic)
    .map((blockData) => createBlock(blockData, textureLoader));
}

async function goToPage(pageId, options = {}) {
  pageId = resolveCategoryPageId(pagesData.pages, pageId);
  if (transitionManager.isTransitioning || isPageTransitioning) {
    queuedNavigation = { pageId, options };
    return;
  }
  if (options.historyState) {
    restoreNavigationPages(options.historyState, pageId, (page) => stateManager.upsertPage(page));
    galleryBackTarget = getSavedGalleryBackTarget(options.historyState);
    tagSection = options.historyState.tagSection ?? 'topic';
  }
  if (stateManager.getPage(pageId)?.template === 'overlay') {
    openPageOverlay(pageId, options);
    return;
  }
  if (!options.preserveOverlay) closePageOverlay();
  const navigation = getProjectNavigation(pagesData.pages, pageId);
  const lastPageId = stateManager.currentPageId;
  const lastNavigation = getProjectNavigation(pagesData.pages, lastPageId);
  const staysInGallery = navigation && lastNavigation?.categoryId === navigation.categoryId;
  if (navigation && !options.historyState && !staysInGallery && !options.preservePrevious) {
    galleryBackTarget = lastPageId.startsWith('tag:') ? lastPageId : fallbackPageId;
  }
  // Returning to the source project after opening a result must not send
  // the visitor straight back into the filter they've just left.
  if (navigation && options.preservePrevious && !options.historyState &&
      (lastPageId === galleryBackTarget || lastPageId === 'tags')) {
    galleryBackTarget = fallbackPageId;
  }
  if (staysInGallery && currentGroup.userData.backTarget !== galleryBackTarget) {
    currentGroup.userData.backTarget = galleryBackTarget;
    updateGroupBackTarget(currentGroup, galleryBackTarget);
  }
  if (pageId === lastPageId) {
    const page = stateManager.getCurrentPage();
    if (!options.preserveOverlay) portfolio.render(page, galleryBackTarget);
    if (renderer && options.historyState && (page.id === 'tags' || page.id.startsWith('tag:'))) rebuildBoard();
    if (page.backTarget) updateGroupBackTarget(currentGroup, page.backTarget);
    if (!options.preserveOverlay) syncUrlToPage(pageId, {
      replace: options.replaceUrl ?? false, historyState: getNavigationHistoryState(page),
    });
    return;
  }

  const nextPage = stateManager.goToPage(pageId);
  portfolio.render(nextPage, galleryBackTarget);
  if (options.preserveOverlay) portfolio.setTitle(stateManager.getPage(activeOverlayPageId));
  pointerGesture = null;
  clearHover(true);
  if (!options.preservePrevious && !staysInGallery) {
    previousPageId = lastPageId;
  }
  if (!options.preserveOverlay) syncUrlToPage(pageId, {
    replace: options.replaceUrl ?? false,
    historyState: getNavigationHistoryState(nextPage),
  });

  if (!renderer) {
    return;
  }
  const nextLayout = getCameraLayout();
  viewportBaseViewSize = nextLayout.viewSize;
  viewportBaseTarget = nextLayout.target;
  viewportBasePosition = nextLayout.position;
  portfolio.setMoved(false);
  controls.enabled = false;
  isPageTransitioning = true;

  try {
    const previousIndex = lastNavigation?.index ?? 0;
    const distance = getProjectTilePosition(previousIndex).distanceTo(getProjectTilePosition(navigation?.index ?? 0));
    // Home and each category's first tile share the same grid location.
    // Replace those tiles directly; reserve the grid sequence for actual travel.
    const gridTravel = distance > 0.02 ? {
      restoreGrid: () => infiniteGrid.animateExclusions([], { duration: 360 * blockTransitionTimeScale }),
      moveCamera: () => animateCameraToDefault(Math.min(1800, 650 + distance * 18) * transitionTimeScale * cameraTravelTimeScale),
      clearGrid: (group) => infiniteGrid.animateExclusions(getBlockFootprints([group]), { duration: 360 * blockTransitionTimeScale }),
    } : {
      // A manual pan/rotation/zoom can need correction even at the same tile.
      // At the default framing this resolves immediately, without a delay.
      moveCamera: () => animateCameraToDefault(450 * pageSwapTimeScale * blockSwapDurationScale),
      clearGrid: (group) => infiniteGrid.setExclusions(getBlockFootprints([group])),
    };
    if (staysInGallery) {
      await transitionManager.transitionProjectTile({
        newTile: currentGroup.userData.projectTiles.get(pageId),
        moveCamera: () => animateCameraToProject(pageId),
        clearGrid: () => infiniteGrid.animateExclusions(getBlockFootprints([currentGroup]), { duration: 360 * blockTransitionTimeScale }),
      });
      recordProjectVisit(currentGroup, pageId);
    } else if (currentGroup.userData.categoryId) {
      const exploringTags = nextPage.template === 'tagDirectory';
      const firstProjectId = currentGroup.userData.projectTiles.keys().next().value;
      const firstTile = currentGroup.userData.projectTiles.get(firstProjectId);
      const returnPlan = getGalleryReturnPlan(currentGroup, lastPageId, getProjectTilePosition(navigation?.index ?? 0));
      if (exploringTags) {
        // The first project is a visual waypoint, not an extra history entry.
        returnPlan.finalTile = firstTile;
        returnPlan.departures = returnPlan.departures.filter((entry) => entry.tile !== firstTile);
      }
      currentGroup = await transitionManager.returnThroughGallery({
        gallery: currentGroup,
        returnPlan,
        newGroupFactory: () => buildPageGroup(nextPage),
        scene,
        moveToDestination: (onProgress) => animateGalleryReturn(pageId, onProgress),
        prepareFinalTile: exploringTags ? async (tile) => {
          if (tile.visible) return;
          transitionManager.setProjectTileActive(tile, true, 0);
          await infiniteGrid.animateExclusions(getBlockFootprints([currentGroup]), { duration: 360 * blockTransitionTimeScale });
          await transitionManager.animateObjects([tile], 'enter', {
            duration: 260 * blockTransitionTimeScale, stagger: 4 * blockTransitionTimeScale,
          });
        } : undefined,
        restoreGrid: (group) => infiniteGrid.animateExclusions(getBlockFootprints([group]), { duration: 360 * blockTransitionTimeScale }),
        clearGrid: (group) => infiniteGrid.animateExclusions(getBlockFootprints([group]), { duration: 360 * blockTransitionTimeScale }),
        updateGrid: (group) => infiniteGrid.setExclusions(getBlockFootprints([group])),
      });
    } else {
      currentGroup = await transitionManager.transitionToPage({
        oldGroup: currentGroup,
        newGroupFactory: () => buildPageGroup(nextPage),
        scene,
        ...gridTravel,
      });
    }
  } finally {
    invalidate();
    isPageTransitioning = false;
    if (portrait !== (stage.clientWidth < stage.clientHeight * 1.08)) resize();
    if (cameraViewMode === 'top') {
      readingLayout = {
        ...getReadingCameraLayout(),
        position: camera.position.clone(),
        target: controls.target.clone(),
        viewSize: currentCameraViewSize,
        zoom: camera.zoom,
      };
    }
    controls.enabled = !activeOverlayPageId && cameraControlsConfig.enabled && cameraViewMode === 'default';
    syncControlsToCamera();
    drainNavigation();
  }
}

function drainNavigation() {
  if (!queuedNavigation) return;
  const { pageId, options } = queuedNavigation;
  queuedNavigation = null;
  void goToPage(pageId, options);
}

function navigate(page, tag, origin, back = false) {
  if (back) return goToPage(page, { preservePrevious: true });
  if (tag) return goToTagPage(tag);
  if (page === 'tags') return goToTagsDirectory();
  if (page === 'home' && page === stateManager.currentPageId) return onView('reset');
  goToPage(page, { origin });
}

function onView(action, origin) {
  if (action === 'details') {
    const details = stateManager.getCurrentPage().projectDetails;
    activateBlock({ type: 'moreInfo', modal: details.modal }, origin);
    return;
  }
  if (!renderer || isPageTransitioning || transitionManager.isTransitioning) return;
  if (cameraViewMode === 'top') {
    void leaveReadingView();
  } else if (action === 'top') {
    void enterReadingView();
  } else {
    void animateCameraToDefault(450);
  }
}

function openPageOverlay(pageId, { replaceUrl = false, origin } = {}) {
  const page = stateManager.getPage(pageId);
  if (!page?.overlay) return;
  if (activeOverlayPageId === pageId && modalManager.projectDetails.root.dataset.state === 'open') return;
  clearHover();
  pointerGesture = null;
  syncControlsToCamera();
  controls.enabled = false;
  activeOverlayPageId = pageId;
  const savedBackground = replaceUrl && window.history.state?.pageId === pageId
    ? stateManager.getPage(window.history.state?.backgroundPageId) : null;
  const backgroundPageId = savedBackground && savedBackground.template !== 'overlay'
    ? savedBackground.id : stateManager.currentPageId;
  const overlayPushed = !replaceUrl || (window.history.state?.pageId === pageId && window.history.state?.overlayPushed === true);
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
      controls.enabled = !isPageTransitioning && cameraControlsConfig.enabled && cameraViewMode === 'default';
      if (getPageIdFromUrl() !== pageId) return;
      if (overlayPushed) window.history.back();
      else syncUrlToPage(backgroundPageId, { replace: true, historyState: getNavigationHistoryState(stateManager.getPage(backgroundPageId)) });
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
  controls.enabled = cameraControlsConfig.enabled && cameraViewMode === 'default';
}

function handlePopState() {
  const pageId = getPageIdFromUrl();
  if (isWorkCategory(pageId)) {
    closePageOverlay();
    syncUrlToPage(stateManager.currentPageId, { replace: true, historyState: getNavigationHistoryState() });
    portfolio.openIndex(pageId);
    return;
  }
  const tag = getTagFromUrl();
  // Capture this entry before a running transition queues the navigation.
  const options = { replaceUrl: true, historyState: { ...(window.history.state ?? {}) } };
  if (tag) {
    goToPage(getTagPageId(tag), { ...options, preservePrevious: true });
    return;
  }
  goToPage(pageId && stateManager.getPage(pageId) ? pageId : fallbackPageId, options);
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
  if (event.button !== 0 || pointerGesture) return;
  const topView = cameraViewMode === 'top';
  pointerGesture = {
    pointerId: event.pointerId,
    viewMode: cameraViewMode,
    drag: new ReadingDrag(event.clientX, event.clientY, getCurrentCameraDevice() === 'mobile' ? 64 : 84),
    hit: getInteractiveHit(event),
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
  if (blockData.projectPageId && blockData.projectPageId !== stateManager.currentPageId) {
    goToPage(blockData.projectPageId, { preservePrevious: true });
    return;
  }
  if (!hasBlockAction(blockData)) return;
  if (blockData.action?.type === 'state') {
    if (isWorkCategory(blockData.action.target)) {
      clearHover(true);
      portfolio.openIndex(blockData.action.target);
      return;
    }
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
  if (blockData.action?.type === 'tagSection') {
    if (tagSection !== blockData.action.kind) {
      tagSection = blockData.action.kind;
      syncUrlToPage('tags', { replace: true, historyState: getNavigationHistoryState() });
      rebuildBoard();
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
  if (blockData.action?.type === 'carousel') {
    updateProjectsCarousel(blockData.action.direction);
    return;
  }
  if (blockData.action?.type === 'link') {
    window.open(blockData.action.url, '_blank', 'noopener,noreferrer');
  }
}

async function updateProjectsCarousel(direction) {
  if (transitionManager.isTransitioning || !isProjectListPage(stateManager.getCurrentPage())) {
    return;
  }

  const page = stateManager.getCurrentPage();
  const pageCount = Math.max(1, Math.ceil(getNewestProjectItems(page, pagesData.pages).length / resultsPerPage));

  if (pageCount <= 1) {
    return;
  }

  page.resultIndex = ((page.resultIndex ?? 0) + direction + pageCount) % pageCount;
  syncUrlToPage(page.id, { replace: true, historyState: getNavigationHistoryState() });
  clearHover(true);

  await transitionManager.replaceChildren({
    parent: currentGroup,
    oldChildren: currentGroup.children.filter((child) => child.userData.blockData?.carouselDynamic),
    newChildren: buildProjectDynamicGroups(page),
    onTransitionStart: () => infiniteGrid.setExclusions(getBlockFootprints([currentGroup])),
  });
  infiniteGrid.setExclusions(getBlockFootprints([currentGroup]));
  invalidate();
  drainNavigation();
}

function goToTagsDirectory() {
  const current = stateManager.currentPageId;
  if (current === 'tags') return;
  if (!current.startsWith('tag:')) stateManager.upsertPage(createTagsPage(pagesData, { backTarget: current }));
  goToPage('tags');
}

function getValidBackTarget(target, fallback = fallbackPageId) {
  if (typeof target === 'string' && target.startsWith('tag:') && normalizeTag(target.slice(4))) {
    return getTagPageId(target.slice(4));
  }
  return pagesData.pages.some((page) => page.id === target && page.template !== 'overlay') ? target : fallback;
}

function getSavedGalleryBackTarget(historyState = {}) {
  const target = getValidBackTarget(historyState.galleryBackTarget);
  return target.startsWith('tag:') ? target : fallbackPageId;
}

function restoreNavigationPages(historyState, pageId, upsert) {
  // The directory's origin differs from a result page's own Back target (Tags).
  const tagsTarget = getValidBackTarget(historyState.tagsBackTarget
    ?? (historyState.pageId === 'tags' ? historyState.backTarget : undefined));
  upsert(createTagsPage(pagesData, { backTarget: tagsTarget === 'tags' ? fallbackPageId : tagsTarget }));
  const savedGalleryTarget = getSavedGalleryBackTarget(historyState);
  if (savedGalleryTarget.startsWith('tag:')) {
    upsert(createTagProjectPage(savedGalleryTarget.slice(4), getValidBackTarget(historyState.galleryTagBackTarget, 'tags'), historyState.galleryResultIndex));
  }
  const resultPageId = pageId?.startsWith('tag:') ? pageId : historyState.backgroundPageId;
  if (resultPageId?.startsWith('tag:')) {
    upsert(createTagProjectPage(resultPageId.slice(4), getValidBackTarget(historyState.backTarget, 'tags'), historyState.resultIndex));
  }
}

function getNavigationHistoryState(page = stateManager.getCurrentPage()) {
  return {
    tagsBackTarget: stateManager.getPage('tags')?.backTarget ?? fallbackPageId,
    tagSection,
    resultIndex: page?.resultIndex,
    galleryBackTarget,
    ...(galleryBackTarget.startsWith('tag:') ? {
      galleryTagBackTarget: stateManager.getPage(galleryBackTarget)?.backTarget ?? 'tags',
      galleryResultIndex: stateManager.getPage(galleryBackTarget)?.resultIndex,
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
  const tagPage = createTagProjectPage(tag, backTarget);
  stateManager.upsertPage(tagPage);
  tagSection = stateManager.getPage('tags').tags.find(t => t.id === normalizeTag(tag))?.kind ?? 'topic';
  goToPage(tagPage.id);
}

function createTagProjectPage(tag, backTarget = fallbackPageId, resultIndex = 0) {
  const normalizedTag = normalizeTag(tag);
  const title = pagesData.pages.find(p => p.id === 'tags')?.tags.find(t => t.id === normalizedTag)?.label ?? tag;
  const matchingItems = getAllProjectItems().filter((item) =>
    (item.tags ?? []).some((itemTag) => normalizeTag(itemTag) === normalizedTag),
  );

  return {
    id: getTagPageId(tag),
    template: 'projectList',
    backTarget,
    title,
    projectItems: matchingItems,
    resultIndex: Number.isInteger(resultIndex) && resultIndex >= 0 && resultIndex * resultsPerPage < matchingItems.length ? resultIndex : 0,
    blocks: resultBlocks(getTagPageId(tag), title, backTarget, matchingItems.length),
  };
}

function getBlockHit(event) {
  const rect = canvas.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);

  const hits = raycaster.intersectObjects(currentGroup.children, true);
  return hits.find((hit) => hit.object.userData?.isBlockMesh && hit.object.scale.y > 0.01);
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
  const navigation = getProjectNavigation(pagesData.pages, pageId);
  const [w, d] = boardSize(page, vertical);
  const widePhone = height <= 540 && width / height > 1.55;
  const angle = vertical ? (navigation ? 5 : 6.5) : (widePhone ? 11 : 20);
  const layout = {
    ...DEFAULT_CAMERA,
    azimuthAngleDegrees: reading ? 0 : angle,
    polarAngleDegrees: reading ? 0.5 : vertical ? 27 : 41,
  };
  const a = THREE.MathUtils.degToRad(layout.azimuthAngleDegrees);
  const p = THREE.MathUtils.degToRad(layout.polarAngleDegrees);
  const projectedW = w * Math.cos(a) + d * Math.sin(a);
  const projectedH = (w * Math.sin(a) + d * Math.cos(a)) * Math.cos(p) + 1.25 * Math.sin(p);
  const inset = reading ? 0.93 : vertical ? 0.97 : widePhone ? 0.94 : 0.87;
  // Keep the board centered between the top contacts and bottom view controls.
  const available = Math.max(1, Math.min(height * inset, height - 2 * portfolio.clearance()));
  const scale = Math.max(projectedH / available, projectedW / (width * inset));
  const viewSize = scale * height * layout.zoom;
  const target = new THREE.Vector3(0, 1.25, 0);
  if (navigation) target.add(getProjectTilePosition(navigation.index));
  return { ...layout, viewSize, target, position: target.clone().add(getSceneCameraOffset(layout)) };
}

function getCurrentCameraDevice() {
  return getCameraDevice(window.innerWidth, window.matchMedia('(pointer: coarse)').matches);
}

function getInitialPageId() {
  if (initialCategory) return fallbackPageId;
  const tag = getTagFromUrl();
  if (tag) {
    return getTagPageId(tag);
  }

  const pageId = getPageIdFromUrl();
  if (pagesData.pages.find((page) => page.id === pageId)?.template === 'overlay') {
    const background = pagesData.pages.find((page) => page.id === window.history.state?.backgroundPageId && page.template !== 'overlay');
    return background ? resolveCategoryPageId(pagesData.pages, background.id) : fallbackPageId;
  }
  return pageId && pagesData.pages.some((page) => page.id === pageId)
    ? resolveCategoryPageId(pagesData.pages, pageId)
    : fallbackPageId;
}

function getPageIdFromUrl() {
  const hashPath = window.location.hash.replace(/^#\/?/, '');
  if (hashPath) {
    return decodeURIComponent(hashPath.split('/')[0]);
  }

  return null;
}

function getTagFromUrl() {
  const pageId = getPageIdFromUrl();

  if (!pageId?.startsWith('tag:')) {
    return null;
  }

  return pageId.slice(4);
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

function isProjectListPage(page) {
  return page?.id === 'projects' || page?.template === 'projectList';
}

function getAllProjectItems() {
  const allItems = pagesData.pages
    .filter((page) => ['projects', 'experiments', 'teaching'].includes(page.id))
    .flatMap((page) => page.projectItems ?? []);
  const uniqueItems = [...new Map(allItems.map((item) => [item.target, item])).values()];

  return uniqueItems.map((item) => {
    const detailPage = pagesData.pages.find((page) => page.id === item.target);
    return {
      ...item,
      tags: detailPage?.projectDetails ? getProjectTags(detailPage.projectDetails) : item.tags ?? [],
    };
  });
}

function getTagPageId(tag) {
  return `tag:${normalizeTag(tag)}`;
}

function animateCameraToDefault(duration) {
  return animateCameraToLayout(getNavigationCameraLayout(), duration);
}

function animateCameraToProject(pageId) {
  const layout = getNavigationCameraLayout(pageId);
  const distance = controls.target.distanceTo(layout.target);
  return animateCameraToLayout(
    layout,
    Math.min(1800, 650 + distance * 18) * transitionTimeScale * cameraTravelTimeScale,
  );
}

function animateGalleryReturn(pageId, onProgress) {
  const layout = getNavigationCameraLayout(pageId);
  const distance = controls.target.distanceTo(layout.target);
  return animateCameraToLayout(
    layout,
    Math.min(2800, 550 + distance * 35) * transitionTimeScale,
    onProgress,
  );
}

function getNavigationCameraLayout(pageId = stateManager.currentPageId) {
  return cameraViewMode === 'top' ? getReadingCameraLayout(pageId) : getCameraLayout(pageId);
}

function getReadingCameraLayout(pageId = stateManager.currentPageId) {
  return getCameraLayout(pageId, true);
}

async function enterReadingView() {
  if (cameraViewMode === 'top') return;
  clearHover();
  syncControlsToCamera();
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
    controls.enabled = cameraControlsConfig.enabled && !isPageTransitioning;
  }
}

async function leaveReadingView(gesture) {
  clearHover();
  cameraViewMode = 'default';
  portfolio.setReading(false);
  readingLayout = null;
  controls.enabled = false;
  // The destination keeps following the held drag during the tween. After
  // arrival, that same pointer continues rotating until it is released.
  await animateCameraToLayout(getCameraLayout(), 420, undefined,
    gesture ? () => getContinuedDragLayout(gesture) : undefined);
  controls.enabled = cameraControlsConfig.enabled && !isPageTransitioning
    && (!gesture || pointerGesture !== gesture);
}

function animateCameraToLayout(layout, duration, onProgress, getLiveLayout) {
  if (reducedMotion.matches) duration = 0;
  const startViewSize = currentCameraViewSize;
  const endViewSize = layout.viewSize ?? startViewSize;
  const changesViewSize = endViewSize !== startViewSize;
  const startZoom = camera.zoom;
  const endZoom = layout.zoom ?? startZoom;
  const changesZoom = endZoom !== startZoom;

  cameraStartPosition.copy(camera.position);
  cameraEndPosition.copy(layout.position);
  cameraStartTarget.copy(controls.target);
  cameraEndTarget.copy(layout.target);
  cameraStartQuaternion.copy(camera.quaternion);
  cameraTargetObject.position.copy(layout.position);
  cameraTargetObject.lookAt(layout.target);
  cameraEndQuaternion.copy(cameraTargetObject.quaternion);

  if (!hasCameraMovedToLayout(startViewSize, endViewSize) && Math.abs(startZoom - endZoom) < 0.001) {
    onProgress?.(1);
    return Promise.resolve();
  }

  cameraResetAnimationId += 1;
  const animationId = cameraResetAnimationId;
  const start = performance.now();

  isCameraResetting = true;

  return new Promise((resolve) => {
    const finish = () => {
      camera.position.copy(cameraEndPosition);
      controls.target.copy(cameraEndTarget);
      camera.lookAt(cameraEndTarget);
      if (changesViewSize) applyCameraViewSize(endViewSize);
      camera.zoom = endZoom;
      camera.updateProjectionMatrix();
      syncControlsToCamera();
      isCameraResetting = false;
      invalidate();
      resolve();
    };

    if (duration === 0) {
      onProgress?.(1);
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
      onProgress?.(eased);
      if (changesViewSize) {
        applyCameraViewSize(THREE.MathUtils.lerp(startViewSize, endViewSize, eased));
      }
      if (changesZoom) {
        camera.zoom = THREE.MathUtils.lerp(startZoom, endZoom, eased);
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
