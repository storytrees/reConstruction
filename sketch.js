let debug = false; // Set to true for debugging, false for normal operation

// Timing
let puzzleTimeSeconds = debug ? 2 : 120;
let puzzleTransitionTimeSeconds = debug ? 2 : 6;
let audioFadeInSeconds = 3;

// Puzzle Logic
let currentState = "loading";
let startVideo;
let endVideo;
let mainLoopStartTime = 0;
let puzzleNumber = 1;
let puzzleOrder = [1, 2, 3, 4, 5, 6, 7, 8];
shuffleArray(puzzleOrder);
console.log("puzzle order", puzzleOrder);

let transitionTimeoutId = null;
let blankScreenTimeoutId = null;
let isAdvancing = false;
let isStartingExperience = false;
let resizeTimer = null;

// Visual Stimuli
let iconWidth = 100;
let targetIconWidth = 100;
let iconImage;
let images = [];
let centroids = [];
let imageScaleFactor = 1;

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

// Face Tracking (Lightweight 320x240 capture for cross-browser speed)
let faceMesh;
let webcamElement = null;
let camWidth = 320;
let camHeight = 240;
let faces = [];
let faceX = 0;
let faceY = 0;
let targetFaceX = 0;
let targetFaceY = 0;
let faceSmoothing = 0.22;
let faceProximityRatio = 0.5;
let isDetecting = false;
let options = { maxFaces: 1, refineLandmarks: false, flipHorizontal: false };

// Viewport & Retina DPI Helpers
function getViewportDimensions() {
  const vw =
    document.documentElement.clientWidth ||
    window.innerWidth ||
    windowWidth;
  const vh =
    document.documentElement.clientHeight ||
    window.innerHeight ||
    windowHeight;
  return { vw, vh };
}

function getOptimalCanvasSize(scaleFactor = 0.95) {
  const { vw, vh } = getViewportDimensions();
  const maxW = 1280;
  let cssW = Math.floor(vw * scaleFactor);
  let cssH = Math.floor(vh * scaleFactor);
  let internalW = cssW;
  let internalH = cssH;

  if (internalW > maxW) {
    const ratio = maxW / internalW;
    internalW = maxW;
    internalH = Math.floor(internalH * ratio);
  }
  return { internalW, internalH, cssW, cssH };
}

function applyCanvasLayout(canvasEl) {
  if (!canvasEl) return;
  document.documentElement.style.overflow = "hidden";
  document.documentElement.style.margin = "0";
  document.documentElement.style.padding = "0";
  document.documentElement.style.backgroundColor = "#ffffff";

  document.body.style.overflow = "hidden";
  document.body.style.margin = "0";
  document.body.style.padding = "0";
  document.body.style.backgroundColor = "#ffffff";

  canvasEl.style.position = "fixed";
  canvasEl.style.top = "50%";
  canvasEl.style.left = "50%";
  canvasEl.style.transform = "translate(-50%, -50%)";
  canvasEl.style.maxWidth = "100vw";
  canvasEl.style.maxHeight = "100vh";
  canvasEl.style.display = "block";
}

function updateImageScaleAndCentroids() {
  if (!images || images.length === 0) return;
  let validImg = images.find((img) => img && img.width > 0 && img.height > 0);
  if (validImg) {
    imageScaleFactor = min(width / validImg.width, height / validImg.height);
  } else {
    imageScaleFactor = 1;
  }
  centroids = images.map((img) => (img ? calculateCentroid(img) : null));
}

function fitCanvasToWindow(scaleFactor = 0.95) {
  const size = getOptimalCanvasSize(scaleFactor);
  pixelDensity(1);
  resizeCanvas(size.internalW, size.internalH);

  const cnv = document.querySelector("canvas");
  if (cnv) {
    applyCanvasLayout(cnv);
    cnv.style.width = size.cssW + "px";
    cnv.style.height = size.cssH + "px";
  }

  updateImageScaleAndCentroids();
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

  let envelope = new p5.Envelope();
  envelope.setADSR(
    audioAttackTime,
    audioDecayTime,
    audioSustainLevel,
    audioReleaseTime
  );
  envelope.setRange(1.0, 0);

  if (typeof ml5 !== "undefined" && ml5.setBackend) {
    try {
      ml5.setBackend("webgl");
    } catch (e) {}
  }
  faceMesh = ml5.faceMesh(options);
}

function setup() {
  const size = getOptimalCanvasSize(0.95);
  let cnv = createCanvas(size.internalW, size.internalH);
  pixelDensity(1);
  applyCanvasLayout(cnv.elt);
  fitCanvasToWindow(0.95);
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
    image(splashScreenImage, 0, 0, width, height);
    if (isStartingExperience) {
      fill(0, 160);
      rect(0, 0, width, height);
      fill(255);
      textAlign(CENTER, CENTER);
      textSize(20);
      text("Please allow camera access to begin...", width / 2, height / 2);
    }
  } else if (currentState === "startVideo") {
    image(startVideo, 0, 0, width, height);
  } else if (currentState === "blankScreen") {
    image(blankScreenImage, 0, 0, width, height);
  } else if (currentState === "transition") {
    if (transitionImages[puzzleNumber + 1]) {
      image(transitionImages[puzzleNumber + 1], 0, 0, width, height);
    }
  } else if (currentState === "endVideo") {
    image(endVideo, 0, 0, width, height);
  } else if (currentState === "mainLoop") {
    background(255);

    let face = faces[0];
    if (face) {
      let cx, cy, faceW, faceH;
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
        targetFaceX = map(cx, 0, camWidth, width, 0, true);
        targetFaceY = map(cy, 0, camHeight, 0, height, true);

        let areaFraction = (faceW * faceH) / (camWidth * camHeight);
        let linearProx = constrain(
          map(areaFraction, 0.025, 0.16, 0, 1),
          0,
          1
        );
        let curvedProx = pow(linearProx, 0.8);
        faceProximityRatio = lerp(faceProximityRatio, curvedProx, 0.18);
        targetIconWidth = map(faceProximityRatio, 0, 1, 35, 115);
      }
    }

    faceX = lerp(faceX, targetFaceX, faceSmoothing);
    faceY = lerp(faceY, targetFaceY, faceSmoothing);
    iconWidth = lerp(iconWidth, targetIconWidth, faceSmoothing);

    let isFadingIn = alphaValue < 255;
    if (isFadingIn) {
      drawingContext.globalAlpha = alphaValue / 255;
    }

    let normOffsetX = map(faceX, 0, width, -0.5, 0.5) * 200;
    let rotation = map(faceY, 0, height, -PI, PI);
    let tscale = map(faceY, 0, height, 0.5, 1.5);

    imageMode(CENTER);
    for (let i = 0; i < images.length; i++) {
      if (centroids[i] && images[i]) {
        push();
        let displacementX = normOffsetX * (random() - 0.5);
        let displacementY = normOffsetX * (random() - 0.5);

        translate(centroids[i].x, centroids[i].y);
        rotate(rotation);
        scale(tscale);
        translate(-centroids[i].x, -centroids[i].y);
        translate(displacementX, displacementY);

        image(
          images[i],
          width / 2,
          height / 2,
          images[i].width * imageScaleFactor,
          images[i].height * imageScaleFactor
        );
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
      image(
        iconImage,
        faceX - iconWidth / 2,
        faceY - iconWidth / 2,
        iconWidth,
        iconWidth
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

// User Interactions
// -----
function keyPressed() {
  if (currentState === "splashScreen" && !isStartingExperience) {
    startFirstVideo();
  } else if (currentState === "mainLoop" && !isAdvancing) {
    advancePuzzle();
  }
}

function mouseClicked() {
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

// Advance puzzle functions
// -----
function advancePuzzle() {
  if (isAdvancing) return;
  isAdvancing = true;

  clearTimeout(transitionTimeoutId);
  clearTimeout(blankScreenTimeoutId);

  console.log("AdvancePuzzle called, puzzle number:", puzzleNumber);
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
    console.log("New puzzle Number:", puzzleNumber);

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

// Asset Loading (Promise-wrapped + 3D Binaural HRTF Panners)
// -----
function loadSoundAsync(path) {
  return new Promise((resolve) => {
    loadSound(
      path,
      (snd) => resolve(snd),
      (err) => {
        console.error("Failed to load sound:", path, err);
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
        console.error("Failed to load image:", path, err);
        resolve(null);
      }
    );
  });
}

function calculateCentroid(img) {
  if (!img || !img.width || !img.height) {
    return { x: width / 2, y: height / 2 };
  }
  img.loadPixels();
  let sumX = 0;
  let sumY = 0;
  let count = 0;
  const step = 4;

  for (let y = 0; y < img.height; y += step) {
    for (let x = 0; x < img.width; x += step) {
      const idx = (y * img.width + x) * 4;
      const alpha = img.pixels[idx + 3];
      if (alpha > 20) {
        sumX += x;
        sumY += y;
        count++;
      }
    }
  }

  if (count === 0) {
    return { x: width / 2, y: height / 2 };
  }

  const drawnW = img.width * imageScaleFactor;
  const drawnH = img.height * imageScaleFactor;
  const offsetX = width / 2 - drawnW / 2;
  const offsetY = height / 2 - drawnH / 2;

  return {
    x: (sumX / count) * imageScaleFactor + offsetX,
    y: (sumY / count) * imageScaleFactor + offsetY,
  };
}

async function loadPuzzleAssets(pNum) {
  const noteKeys = Object.keys(soundsPerNote);
  const baseAngles = [-0.9, -0.45, 0, 0.45, 0.9];

  const soundPromises = noteKeys.map((note, i) => {
    const range = soundsPerNote[note];
    const sndNum =
      range.min + Math.round(Math.random() * (range.max - range.min));
    const file = "sounds/" + (i + 1) + "_" + note + "_mp3/" + sndNum + ".mp3";
    return loadSoundAsync(file).then((snd) => {
      if (snd) {
        try {
          let panner = new p5.Panner3D();
          panner.panner.panningModel = "HRTF";
          panner.panner.distanceModel = "inverse";
          panner.panner.refDistance = 1;
          panner.panner.maxDistance = 100;
          panner.panner.rolloffFactor = 0.5;
          panner.set(
            sin(baseAngles[i]) * 3.5,
            0,
            -cos(baseAngles[i]) * 3.5
          );
          snd.disconnect();
          panner.process(snd);
          panners[i] = panner;
        } catch (e) {
          console.warn("Binaural panner fallback to stereo:", e);
          panners[i] = null;
        }
      }
      return snd;
    });
  });

  const bgNum = Math.floor(Math.random() * 11) + 90;
  const bgFile = "sounds/6_wildcard_ambience/" + bgNum + "_WC.mp3";
  const bgPromise = loadSoundAsync(bgFile);

  const basePath =
    "puzzles/curvilinear" +
    puzzleOrder[pNum - 1] +
    "_SILOUHETTEEXTRACTIONS";
  const imagePromises = [];
  for (let i = 1; i <= 5; i++) {
    imagePromises.push(loadImageAsync(basePath + "/" + i + ".png"));
  }

  const results = await Promise.all([
    Promise.all(soundPromises),
    bgPromise,
    Promise.all(imagePromises),
  ]);

  sounds = results[0];
  backgroundSound = results[1];
  images = results[2];
  updateImageScaleAndCentroids();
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
      let d = dist(faceX, faceY, centroids[i].x, centroids[i].y);

      let w = 1 / pow(d + 90, focusSharpness);
      rawWeights[i] = w;
      weightSum += w;

      if (panners[i]) {
        let shapeOffset = map(centroids[i].x, 0, width, -0.35, 0.35, true);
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

// Face Tracker Functions (Firefox + Windows + Safari compatible)
// ----
function gotFaces(results) {
  faces = results || [];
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

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: {
        width: { ideal: camWidth },
        height: { ideal: camHeight },
      },
      audio: false,
    });

    webcamElement = document.createElement("video");
    webcamElement.width = camWidth;
    webcamElement.height = camHeight;
    webcamElement.autoplay = true;
    webcamElement.muted = true;
    webcamElement.playsInline = true;
    webcamElement.setAttribute("playsinline", "");
    webcamElement.setAttribute("webkit-playsinline", "");
    webcamElement.setAttribute("muted", "");

    webcamElement.style.position = "fixed";
    webcamElement.style.top = "0";
    webcamElement.style.left = "0";
    webcamElement.style.width = "1px";
    webcamElement.style.height = "1px";
    webcamElement.style.opacity = "0";
    webcamElement.style.pointerEvents = "none";
    document.body.appendChild(webcamElement);

    webcamElement.srcObject = stream;
    await webcamElement.play();

    const startTime = performance.now();
    const waitForDimensions = () => {
      if (webcamElement.videoWidth > 0 && webcamElement.videoHeight > 0) {
        if (!isDetecting) {
          isDetecting = true;
          try {
            faceMesh.detectStart(webcamElement, gotFaces);
          } catch (err) {
            console.error("FaceMesh detectStart error:", err);
          }
        }
        finishOnce();
      } else if (performance.now() - startTime < 2000) {
        requestAnimationFrame(waitForDimensions);
      } else {
        console.warn("Webcam dimensions timeout, proceeding anyway.");
        finishOnce();
      }
    };

    waitForDimensions();
  } catch (err) {
    console.error("Camera permission or stream error:", err);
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
    try {
      if (!fullscreen()) {
        fullscreen(true);
      }
    } catch (e) {}

    setTimeout(() => {
      fitCanvasToWindow(0.95);
      currentState = "startVideo";
      startVideo.play();
    }, 200);
  });
}

function windowResized() {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    fitCanvasToWindow(0.95);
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
  endVideo.play();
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
    if (faceMesh && faceMesh.detectStop) {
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
