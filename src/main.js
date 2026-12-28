import './style.css';
import './cricketDetails.css';
import './timeline.css';
import { createStudio } from './core/studio.js';
import { createPortfolio } from './core/portfolio.js';
import { DEFAULT_PALETTE } from './core/utils.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import pagesData from './data/pages.json';
import { createBlock } from './core/blockFactory.js';
import { generateLayout } from './core/layoutEngine.js';
import { ModalManager } from './core/modalManager.js';
import { StateManager } from './core/stateManager.js';
import { TransitionManager } from './core/transitionManager.js';
import { getNewestProjectItems, getProjectNavigation, resolveCategoryPageId } from './core/projectNavigation.js';
import { createProjectGallery, getProjectTilePosition, recordProjectVisit, getGalleryReturnPlan } from './core/projectGallery.js';
import { InfiniteGrid, getBlockFootprints } from './core/infiniteGrid.js';
import { DEFAULT_CAMERA, getCameraDevice, getViewportCameraFrame, getTopDownCameraLayout, getResizedViewSize, getSceneCameraOffset } from './core/cameraFraming.js';
import { hasBlockAction, ReadingDrag, ContinuedOrbitDrag } from './core/readingView.js';
import { getProjectTags, normalizeTag } from './core/projectTags.js';
import { createTagsPage } from './core/tagDirectory.js';
import { resultRows, resultBlocks, resultsPerPage } from './core/tagResults.js';

const canvas = document.querySelector('#scene');
const stage = canvas.parentElement;
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const portfolio = createPortfolio(pagesData.pages, { navigate, onView, onHighlight });
let highlightedTarget = null;
const fallbackPageId = 'home';
const fillerRings = 0;
const floorY = -0.0002;
const transitionTimeScale = 0.7;
const blockSwapDurationScale = 0.3 / 0.7;
const blockTransitionTimeScale = reducedMotion.matches ? 0.001 : transitionTimeScale * blockSwapDurationScale;
const pageSwapTimeScale = 1 / 1.5;
const cameraTravelTimeScale = 0.7;
const maxDevicePixelRatio = 2;
const defaultCameraConfig = {
  mobile: {
    ...DEFAULT_CAMERA,
    target: new THREE.Vector3(0, 0, 0),
  },
  desktop: {
    ...DEFAULT_CAMERA,
    target: new THREE.Vector3(0, 0, 0),
  },
};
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
const initialOverlayPageId = pagesData.pages.find((page) => page.id === getPageIdFromUrl() && page.template === 'overlay')?.id;
const stateManager = new StateManager(pagesData, getInitialPageId());

portfolio.render(stateManager.getCurrentPage(), getSavedGalleryBackTarget(initialHistoryState));
let currentCameraViewSize = getCameraLayout().viewSize;
let viewportBaseViewSize = currentCameraViewSize;
let viewportCameraDevice = getCurrentCameraDevice();
let narrowStage = stage.clientWidth <= 480;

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
applyCameraLayout();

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
controls.target.copy(getCameraLayout().target);
controls.update();

const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(200, 200),
  new THREE.ShadowMaterial({ color: 0x382e22, opacity: 0.19 }),
);
floor.rotation.x = -Math.PI / 2;
floor.position.y = floorY;
floor.receiveShadow = true;
scene.add(floor);

// On horizontal Lambert surfaces the two lights add up to exactly π.
// Unshadowed paint therefore has the same sRGB value as the printed index.
const lightOffset = new THREE.Vector3(-1, 11, 3.5);
const ambientShare = 0.59;
scene.add(new THREE.HemisphereLight(0xffffff, 0xece9e0, Math.PI * ambientShare));
const keyLight = new THREE.DirectionalLight(0xffffff,
  Math.PI * (1 - ambientShare) * lightOffset.length() / lightOffset.y);
const frontFill = new THREE.DirectionalLight(0xffffff, Math.PI * 0.32);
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
const textureLoader = new THREE.TextureLoader();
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
const hitFaceNormal = new THREE.Vector3();
const cameraResetThresholds = {
  position: 0.02,
  target: 0.02,
  rotationRadians: THREE.MathUtils.degToRad(0.25),
  viewSize: 0.001,
};
let projectsCarouselPage = 0;
let previousPageId = fallbackPageId;
let galleryBackTarget = getSavedGalleryBackTarget(initialHistoryState);
let currentGroup = renderer ? buildPageGroup(stateManager.getCurrentPage()) : new THREE.Group();
let hoveredMesh = null;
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
canvas.addEventListener('pointercancel', handlePointerCancel, true);
canvas.addEventListener('lostpointercapture', handlePointerCancel);
window.addEventListener('popstate', handlePopState);
if (!initialOverlayPageId) syncUrlToPage(stateManager.currentPageId, { replace: true, historyState: getNavigationHistoryState() });

function resize() {
  const width = stage.clientWidth || 1;
  const height = stage.clientHeight || 1;
  const aspect = width / height;
  const defaultLayout = getCameraLayout();
  const layout = cameraViewMode === 'top' ? getReadingCameraLayout() : defaultLayout;
  const device = getCurrentCameraDevice();
  const cameraDeviceChanged = device !== viewportCameraDevice || narrowStage !== (width <= 480);
  narrowStage = width <= 480;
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
  }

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
  const studio = currentGroup.userData.update;
  infiniteGrid.visible = !studio && stateManager.currentPageId !== 'home';
  if (!isPageTransitioning) studio?.(performance.now(), highlightedTarget, reducedMotion.matches);
  // The light and floor travel with the viewport along the full gallery.
  floor.position.x = controls.target.x;
  floor.position.z = controls.target.z;
  keyLight.position.copy(lightOffset);
  keyLight.position.x += controls.target.x;
  keyLight.position.z += controls.target.z;
  keyLight.target.position.set(controls.target.x, 0, controls.target.z);
  if (infiniteGrid.visible) infiniteGrid.update(camera);
  renderer.render(scene, camera);
}

if (renderer) {
  new ResizeObserver(resize).observe(stage);
  resize();
  animate();
} else {
  portfolio.showPoster(stateManager.getCurrentPage());
}
if (initialOverlayPageId) openPageOverlay(initialOverlayPageId, { replaceUrl: true });

function buildPageGroup(page) {
  if (page.id === 'home') return createStudio(page);
  const projectNavigation = getProjectNavigation(pagesData.pages, page.id);
  if (projectNavigation) {
    const backTarget = galleryBackTarget;
    const gallery = createProjectGallery(pagesData.pages, projectNavigation.categoryId, (projectPage, navigation) =>
      buildSinglePageGroup({
        ...projectPage,
        projectNavigation: { ...navigation, backTarget },
      }, { galleryTile: true }),
    );
    for (const [pageId, tile] of gallery.userData.projectTiles) {
      transitionManager.setProjectTileActive(tile, pageId === page.id);
    }
    gallery.userData.backTarget = backTarget;
    recordProjectVisit(gallery, page.id);
    return gallery;
  }

  return buildSinglePageGroup(page);
}

function buildSinglePageGroup(page, { galleryTile = false } = {}) {
  const pageForLayout = isProjectListPage(page)
    ? createProjectsLayoutPage(page)
    : page;
  const layout = generateLayout(pageForLayout, { isMobile: getCurrentCameraDevice() === 'mobile', fillerRings });
  const group = new THREE.Group();
  group.name = `page-${page.id}`;

  layout.forEach((blockData) => {
    group.add(createBlock(
      galleryTile ? { ...blockData, projectPageId: page.id } : blockData,
      textureLoader,
    ));
  });

  group.updateMatrixWorld(true);
  return group;
}

function createProjectsLayoutPage(page) {
  return {
    ...page,
    blocks: [...(page.blocks ?? []), ...resultRows(page, pagesData.pages, projectsCarouselPage)],
  };
}

function buildProjectDynamicGroups(page) {
  const layout = generateLayout(createProjectsLayoutPage(page), { isMobile: getCurrentCameraDevice() === 'mobile', fillerRings });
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
  }
  if (stateManager.getPage(pageId)?.template === 'overlay') {
    openPageOverlay(pageId, options);
    return;
  }
  if (!options.preserveOverlay) closePageOverlay();
  const navigation = getProjectNavigation(pagesData.pages, pageId);
  const staysInGallery = navigation && currentGroup.userData.categoryId === navigation.categoryId;
  const lastPageId = stateManager.currentPageId;
  if (navigation && !options.historyState && !staysInGallery && !options.preservePrevious) {
    galleryBackTarget = lastPageId.startsWith('tag:') ? lastPageId : fallbackPageId;
  }
  if (staysInGallery && currentGroup.userData.backTarget !== galleryBackTarget) {
    currentGroup.userData.backTarget = galleryBackTarget;
    updateGroupBackTarget(currentGroup, galleryBackTarget);
  }
  if (pageId === lastPageId) {
    const page = stateManager.getCurrentPage();
    if (!options.preserveOverlay) portfolio.setTitle(page);
    if (page.backTarget) updateGroupBackTarget(currentGroup, page.backTarget);
    if (!options.preserveOverlay) syncUrlToPage(pageId, {
      replace: options.replaceUrl ?? false, historyState: getNavigationHistoryState(page),
    });
    return;
  }

  const nextPage = stateManager.goToPage(pageId);
  if (pageId === 'home') {
    cameraViewMode = 'default';
    readingLayout = null;
    portfolio.setReading(false);
  }
  if (nextPage.template === 'projectList') projectsCarouselPage = 0;
  portfolio.render(nextPage, galleryBackTarget);
  if (options.preserveOverlay) portfolio.setTitle(stateManager.getPage(activeOverlayPageId));
  pointerGesture = null;
  clearHover();
  if (!options.preservePrevious && !staysInGallery) {
    previousPageId = lastPageId;
  }
  if (!options.preserveOverlay) syncUrlToPage(pageId, {
    replace: options.replaceUrl ?? false,
    historyState: getNavigationHistoryState(nextPage),
  });

  if (!renderer) {
    portfolio.showPoster(nextPage);
    return;
  }
  viewportBaseViewSize = getCameraLayout().viewSize;
  controls.enabled = false;
  isPageTransitioning = true;

  try {
    const previousTarget = getCameraLayout(lastPageId).target;
    const nextTarget = getCameraLayout().target;
    const distance = Math.hypot(nextTarget.x - previousTarget.x, nextTarget.z - previousTarget.z);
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
        moveToDestination: (onProgress) => animateGalleryReturn(exploringTags ? firstProjectId : pageId, onProgress),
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
    isPageTransitioning = false;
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

function navigate(page, tag, origin) {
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

function onHighlight(target) {
  highlightedTarget = target;
  portfolio.highlight(target);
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
    // Reading surfaces stay still; only buttons have the hover lift.
    if (hasBlockAction(hoveredMesh.userData.blockData)
      && hoveredMesh.userData.blockData.subtype !== 'pageIndicator') {
      if (currentGroup.name === 'page-home') onHighlight(hoveredMesh.userData.blockData.action.target);
      else hoveredMesh.position.y += 0.06;
    }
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
  const hit = getInteractiveHit(event);
  if (hit?.object !== gesture.hit?.object) return;
  activateBlock(hit?.object.userData.blockData, { x: event.clientX, y: event.clientY });
}

function handlePointerCancel(event) {
  if (pointerGesture?.pointerId !== event.pointerId) return;
  const gesture = pointerGesture;
  pointerGesture = null;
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
  if (!hasBlockAction(blockData)) {
    void enterReadingView();
    return;
  }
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
  if (blockData.action?.type === 'tag') {
    goToTagPage(blockData.action.tag);
    return;
  }
  if (blockData.action?.type === 'back') {
    goToPage(blockData.action.target ?? previousPageId, { preservePrevious: true });
    return;
  }
  if (blockData.type === 'moreInfo') {
    clearHover();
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

  projectsCarouselPage = (projectsCarouselPage + direction + pageCount) % pageCount;
  clearHover();

  await transitionManager.replaceChildren({
    parent: currentGroup,
    oldChildren: currentGroup.children.filter((child) => child.userData.blockData?.carouselDynamic),
    newChildren: buildProjectDynamicGroups(page),
    onTransitionStart: () => infiniteGrid.setExclusions(getBlockFootprints([currentGroup])),
  });
  infiniteGrid.setExclusions(getBlockFootprints([currentGroup]));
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
    upsert(createTagProjectPage(savedGalleryTarget.slice(4), getValidBackTarget(historyState.galleryTagBackTarget, 'tags')));
  }
  const resultPageId = pageId?.startsWith('tag:') ? pageId : historyState.backgroundPageId;
  if (resultPageId?.startsWith('tag:')) {
    upsert(createTagProjectPage(resultPageId.slice(4), getValidBackTarget(historyState.backTarget, 'tags')));
  }
}

function getNavigationHistoryState(page = stateManager.getCurrentPage()) {
  return {
    tagsBackTarget: stateManager.getPage('tags')?.backTarget ?? fallbackPageId,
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
  const tagPage = createTagProjectPage(tag, backTarget);
  stateManager.upsertPage(tagPage);
  projectsCarouselPage = 0;
  goToPage(tagPage.id);
}

function createTagProjectPage(tag, backTarget = fallbackPageId) {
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
    blocks: resultBlocks(getTagPageId(tag), title, backTarget, matchingItems.length),
  };
}

function getInteractiveHit(event) {
  const rect = canvas.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);

  const hits = raycaster.intersectObjects(currentGroup.children, true);
  if (currentGroup.name === 'page-home') {
    const hit = hits.find(h => h.object.userData.studioPiece);
    return hit ? { object: hit.object.userData.studioPiece } : null;
  }
  const blockHit = hits.find((hit) => hit.object.userData?.isBlockMesh && hit.object.scale.y > 0.01);

  if (!blockHit || !isTopFaceHit(blockHit)) {
    return null;
  }

  return blockHit;
}

function clearHover() {
  if (hoveredMesh) {
    if (currentGroup.name !== 'page-home') hoveredMesh.position.y = hoveredMesh.userData.originalY;
    hoveredMesh = null;
  }
  canvas.style.cursor = '';
  if (highlightedTarget) onHighlight(null);
}

function applyCameraLayout() {
  const layout = getCameraLayout();
  applyCameraViewSize(layout.viewSize);
  camera.position.copy(layout.position);
  camera.zoom = layout.zoom;
  camera.lookAt(layout.target);
}

function applyCameraViewSize(viewSize, aspect = stage.clientWidth / stage.clientHeight) {
  currentCameraViewSize = viewSize;
  camera.left = (-viewSize * aspect) / 2;
  camera.right = (viewSize * aspect) / 2;
  camera.top = viewSize / 2;
  camera.bottom = -viewSize / 2;
  camera.updateProjectionMatrix();
}

function getCameraLayout(pageId = stateManager.currentPageId) {
  const device = getCurrentCameraDevice();
  const presentation = stateManager.getPage(pageId)?.projectDetails?.presentation;
  const layout = {
    ...defaultCameraConfig[device],
    ...(device === 'mobile' ? presentation?.mobileCamera : {}),
  };
  const width = stage.clientWidth || 1;
  const height = stage.clientHeight || 1;
  if (pageId === 'home') {
    const config = { ...layout, azimuthAngleDegrees: 36, polarAngleDegrees: 58 };
    const target = new THREE.Vector3(0.26, 2.5, -0.18);
    return { ...config, target, position: target.clone().add(getSceneCameraOffset(config)),
      viewSize: Math.max(11.8 * height / width, 11.6) * config.zoom };
  }
  if (width <= 480) {
    layout.azimuthAngleDegrees = 17;
    layout.polarAngleDegrees = 28;
  }
  layout.framingZoom = 0.94;
  const frame = getViewportCameraFrame(width, height, layout);
  const target = layout.target.clone().add(frame.targetOffset);
  const projectNavigation = getProjectNavigation(pagesData.pages, pageId);
  if (projectNavigation) {
    target.add(getProjectTilePosition(projectNavigation.index));
  }
  const cameraOffset = getSceneCameraOffset(layout);

  return {
    ...layout,
    viewSize: frame.viewSize,
    target,
    position: target.clone().add(cameraOffset),
  };
}

function getCurrentCameraDevice() {
  return getCameraDevice(window.innerWidth, window.matchMedia('(pointer: coarse)').matches);
}

function getInitialPageId() {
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
  // All pages share this fit: only a user-adjusted camera needs scale correction.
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
  const page = stateManager.getPage(pageId);
  const navigation = getProjectNavigation(pagesData.pages, pageId);
  const tile = currentGroup.userData.projectTiles?.get(pageId)
    ?? (currentGroup.name === `page-${pageId}` ? currentGroup : null);
  // Destinations can still be below the grid, or not built yet. Frame their
  // authored blocks without depending on their current visibility or height.
  const blocks = tile
    ? tile.children.map((child) => child.userData.blockData).filter(Boolean)
    : generateLayout(navigation ? { ...page, projectNavigation: navigation } : page,
      { isMobile: getCurrentCameraDevice() === 'mobile', fillerRings });
  const origin = navigation ? getProjectTilePosition(navigation.index) : new THREE.Vector3();
  const bounds = {
    minX: Math.min(...blocks.map((block) => block.worldX - (block.worldW + (block.gapX ?? 0.08)) / 2)) + origin.x,
    maxX: Math.max(...blocks.map((block) => block.worldX + (block.worldW + (block.gapX ?? 0.08)) / 2)) + origin.x,
    minZ: Math.min(...blocks.map((block) => block.worldZ - (block.worldD + 0.08) / 2)) + origin.z,
    maxZ: Math.max(...blocks.map((block) => block.worldZ + (block.worldD + 0.08) / 2)) + origin.z,
    height: Math.max(...blocks.map((block) => block.height)) + 0.08,
  };
  return getTopDownCameraLayout(stage.clientWidth, stage.clientHeight, bounds, getCurrentCameraDevice() === 'mobile');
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
  if (reducedMotion.matches) duration = 1;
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
      resolve();
    };

    const tick = (now) => {
      if (animationId !== cameraResetAnimationId) {
        resolve();
        return;
      }

      const progress = Math.min(1, (now - start) / Math.max(1, duration));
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

function isTopFaceHit(hit) {
  if (!hit.object.userData?.isBlockMesh || !hit.face) {
    return false;
  }

  hitFaceNormal.copy(hit.face.normal).transformDirection(hit.object.matrixWorld);
  return hitFaceNormal.y > 0.9;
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
  const navigation = getProjectNavigation(pagesData.pages, stateManager.currentPageId);
  const origin = navigation ? getProjectTilePosition(navigation.index) : defaultCameraConfig.desktop.target;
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
