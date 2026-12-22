let debug = false; // Set to true for debugging, false for normal operation

// Timing
let puzzleTimeSeconds = debug ? 2 : 120;
let puzzleTransitionTimeSeconds = debug ? 2 : 6;
let audioFadeInSeconds = 3;

// Visual Scale Controls (Generous ~88-90% proportional framing with clean white borders)
let splashMarginRatio = 0.90;
let puzzleMarginRatio = 0.86;

// Puzzle Logic
let currentState = "loading";
let startVideo;
let endVideo;
let mainLoopStartTime = 0;
let puzzleNumber = 1;
let puzzleOrder = [1, 2, 3, 4, 5, 6, 7, 8];
shuffleArray(puzzleOrder);

let transitionTimeoutId = null;
let blankScreenTimeoutId = null;
let resizeTimeoutId = null;
let isAdvancing = false;
let isStartingExperience = false;
let isMobileDevice = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
let isEdgeBrowser = /Edg\//i.test(navigator.userAgent);
let isSafariBrowser = /^((?!chrome|android).)*safari/i.test(navigator.userAgent);

// Visual Stimuli
let iconWidth = 100;
let targetIconWidth = 100;
let iconImage;
let images = [];
let centroids = []; // Normalized 0..1 centroids so proportions never bloom

let alphaValue = 0;
let visualFadeSpeed = 6;
let splashScreenImage;
let blankScreenImage;
let transitionImages = [];

// Auditory Stimuli (3D Binaural HRTF Spatial Mixer)
let sounds = [];
let panners = [];
let smoothNoteVolumes = [0, 0, 0, 0, 0];
let backgroundSound = null;
let smoothBgVolume = 0.35;

let audioSustainLevel = 0.5;
let audioReleaseTime = 0.5;
let audioAttackTime = 0.1;
let audioDecayTime = 0.3;

let soundsPerNote = {
  Asharp: { min: 1, max: 18 },
  Csharp: { min: 19, max: 34 },
  Dsharp: { min: 35, max: 55 },
  Fsharp: { min: 56, max: 69 },
  Gsharp: { min: 71, max: 89 },
};

let volumeBackground = 0.4;
let volumeSettings = {
  Asharp: 0.2,
  Csharp: 0.2,
  Dsharp: 0.2,
  Fsharp: 0.2,
  Gsharp: 0.2,
};

// Face Tracking
let faceMesh = null;
let webcamElement = null;
let camCanvas = null;
let camCtx = null;
let camWidth = isMobileDevice ? 240 : 320;
let camHeight = isMobileDevice ? 180 : 240;
let faces = [];
let faceX = 0;
let faceY = 0;
let targetFaceX = 0;
let targetFaceY = 0;
let faceSmoothing = 0.22;
let faceProximityRatio = 0.5;
let isDetecting = false;
let cameraActive = false;
let lastDetectTime = 0;
let useMotionFallback = false;
let prevFrameData = null;
let consecutiveEmptyDetections = 0;

let options = { maxFaces: 1, refineLandmarks: false, flipHorizontal: false };

// Calculate proportional "contain" bounding box inside canvas so nothing stretches or overflows
function getFittedRect(mediaW, mediaH, marginRatio = 0.90) {
  if (!mediaW || !mediaH) {
    return {
      x: width * 0.5,
      y: height * 0.5,
      w: width * marginRatio,
      h: height * marginRatio,
    };
  }
  const availW = width * marginRatio;
  const availH = height * marginRatio;
  const scaleRatio = Math.min(availW / mediaW, availH / mediaH);
  const drawW = mediaW * scaleRatio;
  const drawH = mediaH * scaleRatio;
  return {
    x: width * 0.5,
    y: height * 0.5,
    w: drawW,
    h: drawH,
  };
}

function drawMediaFit(media, marginRatio = splashMarginRatio) {
  if (!media) return;
  const mw =
    (media.elt && media.elt.videoWidth) ||
    media.width ||
    width;
  const mh =
    (media.elt && media.elt.videoHeight) ||
    media.height ||
    height;
  const box = getFittedRect(mw, mh, marginRatio);
  push();
  imageMode(CENTER);
  image(media, box.x, box.y, box.w, box.h);
  pop();
}

// Enforce strict viewport bounds without blooming or scrollbars
function getOptimalCanvasSize() {
  const maxW = isMobileDevice ? 720 : 1280;
  const vw = Math.max(320, Math.floor(window.innerWidth));
  const vh = Math.max(240, Math.floor(window.innerHeight));

  let targetW = vw;
  let targetH = vh;

  if (targetW > maxW) {
    const ratio = maxW / targetW;
    targetW = maxW;
    targetH = Math.floor(targetH * ratio);
  }
  return { w: targetW, h: targetH, cssW: vw, cssH: vh };
}

function fitCanvasToWindow() {
  const size = getOptimalCanvasSize();
  resizeCanvas(size.w, size.h);
  const cnv = document.querySelector("canvas");
  if (cnv) {
    cnv.style.position = "fixed";
    cnv.style.top = "50%";
    cnv.style.left = "50%";
    cnv.style.transform = "translate(-50%, -50%)";
    cnv.style.width = size.cssW + "px";
    cnv.style.height = size.cssH + "px";
    cnv.style.maxWidth = "100vw";
    cnv.style.maxHeight = "100vh";
    cnv.style.display = "block";
  }
}

// Setup functions
// ------
function preload() {
  for (let i = 2; i <= 8; i++) {
    transitionImages[i] = loadImage("splashScreens/" + i + ".jpg");
  }
  iconImage = loadImage("assets/ICON_reconstruction.png");
  splashScreenImage = loadImage("splashScreens/StartPressKey.jpg");
  blankScreenImage = loadImage("splashScreens/Blank.jpg");

  startVideo = createVideo(["videos/startVideo.mp4"]);
  startVideo.hide();
  startVideo.elt.preload = "metadata";
  startVideo.elt.muted = false;
  startVideo.elt.playsInline = true;
  startVideo.elt.setAttribute("playsinline", "");
  startVideo.elt.setAttribute("webkit-playsinline", "");
  startVideo.onended(videoEnded);
  if (debug) {
    startVideo.elt.ontimeupdate = function () {
      if (startVideo.time() >= 4) {
        startVideo.stop();
        videoEnded();
      }
    };
  }

  endVideo = createVideo(["videos/endVideo.mp4"]);
  endVideo.hide();
  endVideo.elt.preload = "metadata";
  endVideo.elt.playsInline = true;
  endVideo.elt.setAttribute("playsinline", "");
  endVideo.elt.setAttribute("webkit-playsinline", "");
  endVideo.onended(reset);
  if (debug) {
    endVideo.elt.ontimeupdate = function () {
      if (endVideo.time() >= 4) {
        endVideo.stop();
        reset();
      }
    };
  }

  // Force CPU/WASM backend on Safari & Edge where WebGL float textures silently output empty face arrays
  if (typeof ml5 !== "undefined") {
    if (ml5.setBackend) {
      try {
        if (isSafariBrowser || isEdgeBrowser || isMobileDevice) {
          ml5.setBackend("cpu");
        } else {
          ml5.setBackend("webgl");
        }
      } catch (e) {}
    }
    if (typeof ml5.faceMesh === "function") {
      try {
        faceMesh = ml5.faceMesh(options);
      } catch (e) {
        console.warn("FaceMesh init deferred:", e);
      }
    }
  }
}

function setup() {
  document.documentElement.style.overflow = "hidden";
  document.body.style.margin = "0";
  document.body.style.padding = "0";
  document.body.style.overflow = "hidden";
  document.body.style.backgroundColor = "#ffffff";

  pixelDensity(1);
  const size = getOptimalCanvasSize();
  createCanvas(size.w, size.h);
  fitCanvasToWindow();
  background(255);
  frameRate(30);

  loadPuzzleAssets(1).then(() => {
    currentState = "splashScreen";
  });
}

// ----
// Main Animation
// ----
function draw() {
  if (currentState === "loading") {
    background(255);
    fill(0);
    textAlign(CENTER, CENTER);
    textSize(20);
    text("Loading...", width / 2, height / 2);
  } else if (currentState === "splashScreen") {
    background(255);
    drawMediaFit(splashScreenImage, splashMarginRatio);
    if (isStartingExperience) {
      fill(0, 175);
      rect(0, 0, width, height);
      fill(255);
      textAlign(CENTER, CENTER);
      textSize(20);
      text("Please allow camera access to begin...", width / 2, height / 2);
    }
  } else if (currentState === "startVideo") {
    background(255);
    drawMediaFit(startVideo, splashMarginRatio);
  } else if (currentState === "blankScreen") {
    background(255);
    drawMediaFit(blankScreenImage, splashMarginRatio);
  } else if (currentState === "transition") {
    background(255);
    if (transitionImages[puzzleNumber + 1]) {
      drawMediaFit(transitionImages[puzzleNumber + 1], splashMarginRatio);
    }
  } else if (currentState === "endVideo") {
    background(255);
    drawMediaFit(endVideo, splashMarginRatio);
  } else if (currentState === "mainLoop") {
    background(255);

    let face = faces[0];
    if (face) {
      let cx, cy, faceW, faceH;
      const vidW = camWidth;
      const vidH = camHeight;

      if (face.box) {
        cx = face.box.xMin + face.box.width * 0.5;
        cy = face.box.yMin + face.box.height * 0.5;
        faceW = face.box.width;
        faceH = face.box.height;
      } else if (face.keypoints && face.keypoints.length > 0) {
        let sumX = 0;
        let sumY = 0;
        let count = 0;
        let minX = Infinity;
        let maxX = -Infinity;
        let minY = Infinity;
        let maxY = -Infinity;
        for (let k = 0; k < face.keypoints.length; k += 4) {
          let kp = face.keypoints[k];
          sumX += kp.x;
          sumY += kp.y;
          count++;
          if (kp.x < minX) minX = kp.x;
          if (kp.x > maxX) maxX = kp.x;
          if (kp.y < minY) minY = kp.y;
          if (kp.y > maxY) maxY = kp.y;
        }
        cx = sumX / count;
        cy = sumY / count;
        faceW = maxX - minX;
        faceH = maxY - minY;
      }

      if (cx !== undefined) {
        // Normalize coordinates safely whether ml5 returns pixel units or 0..1 normalized units
        const normX = cx <= 1.0 && faceW <= 1.0 ? cx : cx / vidW;
        const normY = cy <= 1.0 && faceH <= 1.0 ? cy : cy / vidH;
        const areaFraction =
          faceW <= 1.0 && faceH <= 1.0
            ? faceW * faceH
            : (faceW * faceH) / (vidW * vidH);

        targetFaceX = map(normX, 0, 1, width, 0, true);
        targetFaceY = map(normY, 0, 1, 0, height, true);

        let linearProx = constrain(
          map(areaFraction, 0.025, 0.16, 0, 1),
          0,
          1
        );
        let curvedProx = pow(linearProx, 0.8);
        faceProximityRatio = lerp(faceProximityRatio, curvedProx, 0.18);
        targetIconWidth = map(faceProximityRatio, 0, 1, 35, 115);
      }
    } else if (!cameraActive) {
      // Only fall back to mouse pointer when camera permission was denied or no camera exists
      if (mouseX > 0 || mouseY > 0) {
        targetFaceX = constrain(mouseX, 0, width);
        targetFaceY = constrain(mouseY, 0, height);
      }
    }

    faceX = lerp(faceX, targetFaceX, faceSmoothing);
    faceY = lerp(faceY, targetFaceY, faceSmoothing);
    iconWidth = lerp(iconWidth, targetIconWidth, faceSmoothing);

    let isFadingIn = alphaValue < 255;
    if (isFadingIn) {
      drawingContext.globalAlpha = alphaValue / 255;
    }

    let normOffsetX = map(faceX, 0, width, -0.5, 0.5) * (width * 0.11);
    let rotation = map(faceY, 0, height, -PI, PI);
    let tscale = map(faceY, 0, height, 0.55, 1.3);

    // Draw puzzle layers proportionally fitted inside the canvas (~86% scale with clean white breathing room)
    imageMode(CENTER);
    for (let i = 0; i < images.length; i++) {
      if (centroids[i] && images[i]) {
        push();
        const box = getFittedRect(
          images[i].width,
          images[i].height,
          puzzleMarginRatio
        );
        const leftEdge = box.x - box.w * 0.5;
        const topEdge = box.y - box.h * 0.5;
        let cxCanvas = leftEdge + centroids[i].nx * box.w;
        let cyCanvas = topEdge + centroids[i].ny * box.h;

        let displacementX = normOffsetX * (random() - 0.5);
        let displacementY = normOffsetX * (random() - 0.5);

        translate(cxCanvas, cyCanvas);
        rotate(rotation);
        scale(tscale);
        translate(-cxCanvas, -cyCanvas);
        translate(displacementX, displacementY);

        image(images[i], box.x, box.y, box.w, box.h);
        pop();
      }
    }
    imageMode(CORNER);

    if (isFadingIn) {
      drawingContext.globalAlpha = 1.0;
      alphaValue = min(255, alphaValue + visualFadeSpeed);
    }

    updateVolumesBasedOnDistance();

    if (iconImage) {
      let scaledIcon = iconWidth * (width / 1280);
      scaledIcon = constrain(scaledIcon, 26, 110);
      image(
        iconImage,
        faceX - scaledIcon / 2,
        faceY - scaledIcon / 2,
        scaledIcon,
        scaledIcon
      );
    }

    if (
      !isAdvancing &&
      millis() - mainLoopStartTime >= puzzleTimeSeconds * 1000
    ) {
      advancePuzzle();
    }
  }
}

// User Interactions (Desktop + Mobile Touch)
// -----
function handleStartOrAdvance() {
  if (currentState === "splashScreen" && !isStartingExperience) {
    startFirstVideo();
  } else if (currentState === "startVideo") {
    startVideo.stop();
    videoEnded();
  } else if (currentState === "endVideo") {
    endVideo.stop();
    reset();
  } else if (currentState === "mainLoop" && !isAdvancing) {
    advancePuzzle();
  }
}

function keyPressed() {
  if (currentState === "splashScreen" && !isStartingExperience) {
    startFirstVideo();
  } else if (currentState === "mainLoop" && !isAdvancing) {
    advancePuzzle();
  }
}

function mouseClicked() {
  if (isMobileDevice) return; // Handled by touchStarted on mobile
  handleStartOrAdvance();
}

function touchStarted() {
  handleStartOrAdvance();
  return false;
}

// Advance puzzle functions
// -----
function advancePuzzle() {
  if (isAdvancing) return;
  isAdvancing = true;

  clearTimeout(transitionTimeoutId);
  clearTimeout(blankScreenTimeoutId);

  fadeOutAllSounds();

  if (puzzleNumber < 8) {
    currentState = "transition";
    transitionTimeoutId = setTimeout(
      startNextLoop,
      puzzleTransitionTimeSeconds * 1000
    );
  } else {
    currentState = "endVideo";
    transitionTimeoutId = setTimeout(
      playEndVideo,
      puzzleTransitionTimeSeconds * 1000
    );
  }
}

async function startNextLoop() {
  try {
    clearSounds();
    clearImages();

    puzzleNumber++;
    alphaValue = 0;
    smoothNoteVolumes = [0, 0, 0, 0, 0];

    if (puzzleNumber <= 8) {
      currentState = "blankScreen";
      const minBlankWait = new Promise((res) => setTimeout(res, 2000));

      await Promise.all([minBlankWait, loadPuzzleAssets(puzzleNumber)]);

      currentState = "mainLoop";
      mainLoopStartTime = millis();
      playAllSounds();
    }
  } catch (err) {
    console.error("Error transitioning to next puzzle:", err);
  } finally {
    isAdvancing = false;
  }
}

// Asset Loading (Memory-safe for iOS/Android + 3D Binaural HRTF Panners)
// -----
function loadSoundAsync(path) {
  return new Promise((resolve) => {
    loadSound(
      path,
      (snd) => resolve(snd),
      (err) => {
        console.warn("Sound skipped:", path, err);
        resolve(null);
      }
    );
  });
}

function loadImageAsync(path) {
  return new Promise((resolve) => {
    loadImage(
      path,
      (img) => resolve(img),
      (err) => {
        console.warn("Image skipped:", path, err);
        resolve(null);
      }
    );
  });
}

// Compute normalized (0..1) center of mass of non-transparent pixels
function computeNormalizedCentroid(img) {
  if (!img || !img.width || !img.height) return { nx: 0.5, ny: 0.5 };

  let sampleW = Math.min(160, img.width);
  let sampleH = Math.max(1, Math.round((img.height / img.width) * sampleW));
  let gfx = createGraphics(sampleW, sampleH);
  gfx.pixelDensity(1);
  gfx.image(img, 0, 0, sampleW, sampleH);
  gfx.loadPixels();

  let sumX = 0;
  let sumY = 0;
  let count = 0;
  const px = gfx.pixels;

  for (let y = 0; y < sampleH; y++) {
    for (let x = 0; x < sampleW; x++) {
      let idx = (y * sampleW + x) * 4;
      if (px[idx + 3] > 20) {
        sumX += x;
        sumY += y;
        count++;
      }
    }
  }

  gfx.remove();

  if (count === 0) return { nx: 0.5, ny: 0.5 };
  return {
    nx: sumX / count / sampleW,
    ny: sumY / count / sampleH,
  };
}

async function loadPuzzleAssets(pNum) {
  const noteKeys = Object.keys(soundsPerNote);
  const baseAngles = [-0.9, -0.45, 0, 0.45, 0.9];

  const basePath =
    "puzzles/curvilinear" +
    puzzleOrder[pNum - 1] +
    "_SILOUHETTEEXTRACTIONS";
  const loadedImgs = [];
  for (let i = 1; i <= 5; i++) {
    const img = await loadImageAsync(basePath + "/" + i + ".png");
    loadedImgs.push(img);
  }
  images = loadedImgs;
  centroids = images.map((img) => computeNormalizedCentroid(img));

  const loadedSounds = [];
  for (let i = 0; i < noteKeys.length; i++) {
    const note = noteKeys[i];
    const range = soundsPerNote[note];
    const sndNum =
      range.min + Math.round(Math.random() * (range.max - range.min));
    const file = "sounds/" + (i + 1) + "_" + note + "_mp3/" + sndNum + ".mp3";
    const snd = await loadSoundAsync(file);
    if (snd) {
      try {
        let panner = new p5.Panner3D();
        panner.panner.panningModel = isMobileDevice ? "equalpower" : "HRTF";
        panner.panner.distanceModel = "inverse";
        panner.panner.refDistance = 1;
        panner.panner.maxDistance = 100;
        panner.panner.rolloffFactor = 0.5;
        panner.set(sin(baseAngles[i]) * 3.5, 0, -cos(baseAngles[i]) * 3.5);
        snd.disconnect();
        panner.process(snd);
        panners[i] = panner;
      } catch (e) {
        panners[i] = null;
      }
    }
    loadedSounds.push(snd);
  }
  sounds = loadedSounds;

  const bgNum = Math.floor(Math.random() * 11) + 90;
  const bgFile = "sounds/6_wildcard_ambience/" + bgNum + "_WC.mp3";
  backgroundSound = await loadSoundAsync(bgFile);
}

function playAllSounds() {
  if (getAudioContext().state !== "running") {
    userStartAudio();
  }

  if (backgroundSound && backgroundSound.isLoaded()) {
    backgroundSound.setVolume(0);
    backgroundSound.loop();
  }

  for (let i = 0; i < sounds.length; i++) {
    let sound = sounds[i];
    if (sound && sound.isLoaded()) {
      sound.setVolume(0);
      sound.loop();
    }
  }
}

function fadeOutAllSounds() {
  let fadeDuration = max(0.5, puzzleTransitionTimeSeconds - 0.3);
  if (backgroundSound && backgroundSound.isPlaying()) {
    backgroundSound.setVolume(0, fadeDuration);
  }
  for (let sound of sounds) {
    if (sound && sound.isPlaying()) {
      sound.setVolume(0, fadeDuration);
    }
  }
}

function clearSounds() {
  if (backgroundSound) {
    try {
      backgroundSound.stop();
      backgroundSound.disconnect();
    } catch (e) {}
    backgroundSound = null;
  }
  for (let i = 0; i < sounds.length; i++) {
    if (sounds[i]) {
      try {
        sounds[i].stop();
        sounds[i].disconnect();
      } catch (e) {}
      sounds[i] = null;
    }
    if (panners[i]) {
      try {
        panners[i].disconnect();
      } catch (e) {}
      panners[i] = null;
    }
  }
  sounds = [];
  panners = [];
}

function updateVolumesBasedOnDistance() {
  if (isAdvancing) return;

  let elapsedSec = (millis() - mainLoopStartTime) / 1000;
  let fadeInGain = constrain(elapsedSec / audioFadeInSeconds, 0, 1);

  let focusSharpness = map(faceProximityRatio, 0, 1, 1.1, 2.6);
  let stageRadius = map(faceProximityRatio, 0, 1, 4.5, 2.2);
  let rawWeights = [];
  let weightSum = 0;

  let cursorPanX = map(faceX, 0, width, -1.0, 1.0, true);
  let cursorPanY = map(faceY, 0, height, 0.8, -0.8, true);

  for (let i = 0; i < centroids.length; i++) {
    if (centroids[i] && sounds[i] && sounds[i].isLoaded()) {
      const box = images[i]
        ? getFittedRect(images[i].width, images[i].height, puzzleMarginRatio)
        : {
            x: width * 0.5,
            y: height * 0.5,
            w: width * puzzleMarginRatio,
            h: height * puzzleMarginRatio,
          };
      let cxCanvas = box.x - box.w * 0.5 + centroids[i].nx * box.w;
      let cyCanvas = box.y - box.h * 0.5 + centroids[i].ny * box.h;
      let d = dist(faceX, faceY, cxCanvas, cyCanvas);

      let w = 1 / pow(d + 90, focusSharpness);
      rawWeights[i] = w;
      weightSum += w;

      if (panners[i]) {
        let shapeOffset = map(cxCanvas, 0, width, -0.35, 0.35, true);
        let spatialX = constrain(cursorPanX * 0.85 + shapeOffset, -1.2, 1.2);
        let azimuth = spatialX * (PI * 0.55);
        let posX = sin(azimuth) * stageRadius;
        let posZ = -cos(azimuth) * stageRadius;
        let posY = cursorPanY * 1.8;
        panners[i].set(posX, posY, posZ);
      }
    } else {
      rawWeights[i] = 0;
    }
  }

  let masterNoteEnergy = map(faceProximityRatio, 0, 1, 0.45, 1.05);

  for (let i = 0; i < sounds.length; i++) {
    if (sounds[i] && sounds[i].isLoaded() && weightSum > 0) {
      let share = rawWeights[i] / weightSum;
      let targetVol = constrain(sqrt(share) * masterNoteEnergy, 0, 0.9);
      smoothNoteVolumes[i] = lerp(smoothNoteVolumes[i], targetVol, 0.16);
      sounds[i].setVolume(smoothNoteVolumes[i] * fadeInGain);
    }
  }

  if (backgroundSound && backgroundSound.isLoaded()) {
    let targetBg = map(faceProximityRatio, 0, 1, 0.12, 0.75);
    smoothBgVolume = lerp(smoothBgVolume, targetBg, 0.14);
    backgroundSound.setVolume(smoothBgVolume * fadeInGain);
  }
}

// Face Tracker Functions (Safari CPU Backend + Built-in Vision Centroid Fallback)
// ----
function gotFaces(results) {
  faces = results || [];
  if (faces.length > 0) {
    consecutiveEmptyDetections = 0;
    useMotionFallback = false;
  } else {
    consecutiveEmptyDetections++;
    if (consecutiveEmptyDetections > 20) {
      useMotionFallback = true;
    }
  }
}

// Pure-JS camera presence/motion tracker if Safari blocks or stalls ML model weights
function trackCameraPresence(imageData) {
  const data = imageData.data;
  const w = imageData.width;
  const h = imageData.height;

  if (!prevFrameData || prevFrameData.length !== data.length) {
    prevFrameData = new Uint8ClampedArray(data);
    return;
  }

  let sumX = 0;
  let sumY = 0;
  let weightSum = 0;
  let minX = w;
  let maxX = 0;
  let minY = h;
  let maxY = 0;

  for (let y = 0; y < h; y += 2) {
    for (let x = 0; x < w; x += 2) {
      const idx = (y * w + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];

      const diff =
        Math.abs(r - prevFrameData[idx]) +
        Math.abs(g - prevFrameData[idx + 1]) +
        Math.abs(b - prevFrameData[idx + 2]);

      // Warm skin-tone / foreground presence + frame motion weighting
      const isWarmSkin =
        r > 70 && g > 40 && b > 25 && r > g && r > b && r - g > 10;
      const weight = (diff > 28 ? diff * 1.5 : 0) + (isWarmSkin ? 18 : 0);

      if (weight > 0) {
        sumX += x * weight;
        sumY += y * weight;
        weightSum += weight;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  prevFrameData.set(data);

  if (weightSum > 400) {
    const cx = sumX / weightSum;
    const cy = sumY / weightSum;
    const spanW = Math.max(20, maxX - minX);
    const spanH = Math.max(20, maxY - minY);

    faces = [
      {
        box: {
          xMin: cx - spanW * 0.5,
          yMin: cy - spanH * 0.5,
          width: spanW,
          height: spanH,
        },
      },
    ];
  }
}

function runCanvasDetectionLoop() {
  if (!isDetecting || !webcamElement || !camCanvas || !camCtx) {
    return;
  }

  const now = performance.now();
  const minInterval = isEdgeBrowser || isMobileDevice ? 66 : 40;

  if (
    now - lastDetectTime >= minInterval &&
    webcamElement.readyState >= 2 &&
    webcamElement.videoWidth > 0
  ) {
    lastDetectTime = now;
    try {
      camCtx.drawImage(webcamElement, 0, 0, camWidth, camHeight);
      const frame = camCtx.getImageData(0, 0, camWidth, camHeight);

      if (faceMesh && !useMotionFallback) {
        // Pass raw ImageData directly so ml5 never hits Safari tainted-canvas or video texture bugs
        faceMesh.detect(frame, (results) => {
          gotFaces(results);
          if (useMotionFallback) {
            trackCameraPresence(frame);
          }
          if (isDetecting) {
            requestAnimationFrame(runCanvasDetectionLoop);
          }
        });
        return;
      } else {
        trackCameraPresence(frame);
      }
    } catch (err) {
      console.warn("Face tracking fallback engaged:", err);
      useMotionFallback = true;
    }
  }

  if (isDetecting) {
    requestAnimationFrame(runCanvasDetectionLoop);
  }
}

async function startFaceDetection(onReadyCallback) {
  faceX = width / 2;
  faceY = height / 2;
  targetFaceX = width / 2;
  targetFaceY = height / 2;

  let finished = false;
  const finishOnce = () => {
    if (finished) return;
    finished = true;
    if (onReadyCallback) onReadyCallback();
  };

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    console.warn("getUserMedia unavailable; using pointer fallback.");
    finishOnce();
    return;
  }

  try {
    const videoConstraints =
      isSafariBrowser && !isMobileDevice
        ? true
        : {
            facingMode: "user",
            width: { ideal: camWidth },
            height: { ideal: camHeight },
          };

    const stream = await navigator.mediaDevices.getUserMedia({
      video: videoConstraints,
      audio: false,
    });

    cameraActive = true;

    webcamElement = document.createElement("video");
    webcamElement.autoplay = true;
    webcamElement.muted = true;
    webcamElement.playsInline = true;
    webcamElement.setAttribute("playsinline", "");
    webcamElement.setAttribute("webkit-playsinline", "");
    webcamElement.setAttribute("muted", "");

    // Keep video element subtly visible inside DOM so Safari never suspends hardware video decoding
    webcamElement.style.position = "fixed";
    webcamElement.style.bottom = "4px";
    webcamElement.style.right = "4px";
    webcamElement.style.width = "32px";
    webcamElement.style.height = "24px";
    webcamElement.style.opacity = "0.02";
    webcamElement.style.pointerEvents = "none";
    webcamElement.style.zIndex = "1";
    document.body.appendChild(webcamElement);

    webcamElement.srcObject = stream;

    await new Promise((resolve) => {
      webcamElement.onloadeddata = () => resolve();
      setTimeout(resolve, 1500);
    });

    await webcamElement.play();

    camCanvas = document.createElement("canvas");
    camCanvas.width = camWidth;
    camCanvas.height = camHeight;
    camCtx = camCanvas.getContext("2d", { willReadFrequently: true });

    if (!faceMesh && typeof ml5 !== "undefined" && typeof ml5.faceMesh === "function") {
      faceMesh = ml5.faceMesh(options);
    }
    if (faceMesh && faceMesh.ready) {
      try {
        await Promise.race([
          faceMesh.ready,
          new Promise((res) => setTimeout(res, 2500)),
        ]);
      } catch (e) {}
    }

    if (!isDetecting) {
      isDetecting = true;
      requestAnimationFrame(runCanvasDetectionLoop);
    }

    finishOnce();
  } catch (err) {
    console.warn("Camera permission denied or unavailable:", err);
    cameraActive = false;
    finishOnce();
  }
}

// Visual stim functions
// -----
function startFirstVideo() {
  if (isStartingExperience) return;
  isStartingExperience = true;

  userStartAudio();

  startFaceDetection(() => {
    isStartingExperience = false;
    fitCanvasToWindow();
    currentState = "startVideo";
    startVideo.play().catch(() => {
      videoEnded();
    });
  });
}

function windowResized() {
  clearTimeout(resizeTimeoutId);
  resizeTimeoutId = setTimeout(() => {
    fitCanvasToWindow();
  }, 150);
}

function clearImages() {
  for (let i = 0; i < images.length; i++) {
    if (images[i]) {
      if (images[i].canvas) {
        images[i].canvas.width = 0;
        images[i].canvas.height = 0;
      }
      images[i] = null;
    }
  }
  images = [];
  centroids = [];
}

function playEndVideo() {
  clear();
  endVideo.play().catch(() => {
    reset();
  });
}

function videoEnded() {
  clearTimeout(blankScreenTimeoutId);
  currentState = "blankScreen";
  blankScreenTimeoutId = setTimeout(function () {
    currentState = "mainLoop";
    mainLoopStartTime = millis();
    isAdvancing = false;
    playAllSounds();
  }, 2000);
}

// Helper functions
// -----
function shuffleArray(array) {
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const temp = array[i];
    array[i] = array[j];
    array[j] = temp;
  }
}

function reset() {
  isDetecting = false;
  try {
    if (faceMesh && typeof faceMesh.detectStop === "function") {
      faceMesh.detectStop();
    }
  } catch (e) {}
  try {
    if (webcamElement && webcamElement.srcObject) {
      webcamElement.srcObject.getTracks().forEach((track) => track.stop());
      webcamElement.remove();
    }
  } catch (e) {}
  clearSounds();
  clearImages();
  window.location.reload();
}
