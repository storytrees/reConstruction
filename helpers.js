function loadSounds(onAllLoaded) {
  sounds = [];
  images = new Array(5).fill(null);
  centroids = new Array(5).fill(null);

  let totalAssets = 11;
  let loadedCount = 0;

  function assetLoaded() {
    loadedCount++;
    if (loadedCount >= totalAssets && typeof onAllLoaded === "function") {
      onAllLoaded();
    }
  }

  let notes = Object.keys(soundsPerNote);
  for (let i = 0; i < 5; i++) {
    let note = notes[i];
    let range = soundsPerNote[note];
    soundNumber = range[0] + Math.round(Math.random() * (range[1] - range[0]));
    let currentSoundFile = "sounds/" + (i + 1) + "_" + note + `_mp3/${soundNumber}.mp3`;

    let sound = loadSound(currentSoundFile, assetLoaded, assetLoaded);
    if (i === 0) sound.pan(-1);
    else if (i === 1) sound.pan(-0.5);
    else if (i === 2) sound.pan(0);
    else if (i === 3) sound.pan(0.5);
    else if (i === 4) sound.pan(1);

    sounds.push(sound);
  }

  let backgroundSoundNumber = Math.floor(Math.random() * 11) + 90;
  let backgroundSoundFile = `sounds/6_wildcard_ambience/${backgroundSoundNumber}_WC.mp3`;
  backgroundSound = loadSound(backgroundSoundFile, assetLoaded, assetLoaded);

  const basePath = `puzzles/curvilinear${puzzleOrder[puzzleNumber - 1]}_SILOUHETTEEXTRACTIONS`;

  for (let i = 0; i < 5; i++) {
    loadImage(
      `${basePath}/${i + 1}.png`,
      (img) => {
        images[i] = img;
        centroids[i] = calculateCentroid(img);
        assetLoaded();
      },
      assetLoaded
    );
  }
}

function calculateCentroid(img) {
  img.loadPixels();
  let sumX = 0;
  let sumY = 0;
  let count = 0;

  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      let idx = (y * img.width + x) * 4;
      if (img.pixels[idx + 3] > 10) {
        sumX += x;
        sumY += y;
        count++;
      }
    }
  }

  if (count === 0) return createVector(width / 2, height / 2);

  let offsetX = sumX / count - img.width / 2;
  let offsetY = sumY / count - img.height / 2;
  return createVector(width / 2 + offsetX, height / 2 + offsetY);
}

function playAllSounds() {
  if (backgroundSound && backgroundSound.isLoaded()) {
    backgroundSound.setVolume(volumeBackground);
    backgroundSound.loop();
  }
  Object.keys(soundsPerNote).forEach((note, index) => {
    let sound = sounds[index];
    if (sound && sound.isLoaded()) {
      sound.setVolume(volumeSettings[note]);
      sound.loop();
    }
  });
}

function fadeOutAllSounds() {
  if (backgroundSound && backgroundSound.isPlaying()) {
    backgroundSound.fade(0, puzzleTransitionTimeSeconds);
  }
  for (let sound of sounds) {
    if (sound && sound.isPlaying()) {
      sound.fade(0, puzzleTransitionTimeSeconds);
    }
  }
}

function clearSounds() {
  if (backgroundSound) {
    backgroundSound.stop();
    backgroundSound = null;
  }
  for (let i = 0; i < sounds.length; i++) {
    if (sounds[i]) {
      sounds[i].stop();
      sounds[i] = null;
    }
  }
}

function updateVolumesBasedOnDistance() {
  for (let i = 0; i < centroids.length; i++) {
    if (centroids[i] && sounds[i] && sounds[i].isLoaded()) {
      let distance = dist(faceX, faceY, centroids[i].x, centroids[i].y);
      let volume = map(distance, 0, 600, 0.8, 0.0, true);
      sounds[i].setVolume(constrain(volume, 0, 1));
    }
  }
  if (backgroundSound && backgroundSound.isLoaded()) {
    let currentBackgroundVolume = volumeBackground + map(iconWidth, 20, 120, -0.2, 0.2);
    backgroundSound.setVolume(constrain(currentBackgroundVolume, 0, 1));
  }
}

function gotFaces(results) {
  faces = results;
}

function startFaceDetection() {
  faceX = width / 2;
  faceY = height / 2;
  webcamVideo = createCapture(VIDEO);
  webcamVideo.size(width / videoDownsampleFactor, height / videoDownsampleFactor);
  webcamVideo.hide();
  faceMesh.detectStart(webcamVideo, gotFaces);
}

function startFirstVideo() {
  let fs = fullscreen();
  fullscreen(!fs);
  resizeCanvas(displayWidth * 0.9, displayHeight * 0.9);
  startFaceDetection();
  currentState = "startVideo";
  startVideo.play();
}

function clearImages() {
  for (let i = 0; i < images.length; i++) {
    images[i] = null;
  }
}

function playEndVideo() {
  clear();
  endVideo.play();
}

function videoEnded() {
  currentState = "blankScreen";
  setTimeout(function () {
    currentState = "mainLoop";
    mainLoopStartTime = millis();
  }, 2000);
}

function shuffleArray(array) {
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }
}

function reset() {
  window.location.reload();
}
