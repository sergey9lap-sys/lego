document.documentElement.classList.add('js');

const canvas = document.querySelector('#build-canvas');
const ctx = canvas.getContext('2d', { alpha: false });
const build = document.querySelector('.build');
const chapters = [...document.querySelectorAll('.chapter')];
const progressBar = document.querySelector('.progress-track i');
const progressValue = document.querySelector('.progress-value');
const frameCount = 121;
const frames = new Array(frameCount);
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let currentFrame = 0;
let targetFrame = 0;
let loadedCount = 0;
let raf = 0;

function framePath(index) {
  return `/animation/${String(index).padStart(3, '0')}.avif`;
}

function loadFrame(index) {
  if (frames[index]) return;
  const image = new Image();
  image.decoding = 'async';
  image.src = framePath(index);
  image.onload = () => {
    frames[index] = image;
    loadedCount += 1;
    if (index === 0 || (reduceMotion && index === frameCount - 1)) drawFrame(index);
  };
}

function preloadFrames() {
  if (reduceMotion) {
    loadFrame(frameCount - 1);
    return;
  }
  loadFrame(0);
  loadFrame(frameCount - 1);
  for (let i = 12; i < frameCount - 1; i += 12) loadFrame(i);
}

function warmFrameWindow(center) {
  if (reduceMotion) return;
  for (let gap = 0; gap <= 7; gap += 1) {
    const before = center - gap;
    const after = center + gap;
    if (before >= 0) loadFrame(before);
    if (after < frameCount) loadFrame(after);
  }
}

function resizeCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(innerWidth * dpr);
  canvas.height = Math.round(innerHeight * dpr);
  canvas.style.width = `${innerWidth}px`;
  canvas.style.height = `${innerHeight}px`;
  drawFrame(currentFrame);
}

function nearestLoaded(index) {
  if (frames[index]) return index;
  for (let gap = 1; gap < frameCount; gap += 1) {
    if (frames[index - gap]) return index - gap;
    if (frames[index + gap]) return index + gap;
  }
  return 0;
}

function drawFrame(index) {
  const resolved = nearestLoaded(index);
  const image = frames[resolved];
  if (!image) return;
  currentFrame = resolved;
  const scale = Math.max(canvas.width / image.naturalWidth, canvas.height / image.naturalHeight);
  const width = image.naturalWidth * scale;
  const height = image.naturalHeight * scale;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
}

function updateBuild() {
  if (reduceMotion) {
    drawFrame(frameCount - 1);
    return;
  }
  const rect = build.getBoundingClientRect();
  const distance = build.offsetHeight - innerHeight;
  const progress = Math.max(0, Math.min(1, -rect.top / distance));
  targetFrame = Math.round(progress * (frameCount - 1));
  warmFrameWindow(targetFrame);
  drawFrame(targetFrame);
  progressBar.style.transform = `scaleY(${progress})`;
  progressValue.textContent = String(Math.round(progress * 100)).padStart(2, '0');
  const activeChapter = Math.min(chapters.length - 1, Math.floor(progress * chapters.length));
  chapters.forEach((chapter, index) => chapter.classList.toggle('is-active', index === activeChapter));
  raf = 0;
}

function requestBuildUpdate() {
  if (!raf) raf = requestAnimationFrame(updateBuild);
}

const revealObserver = new IntersectionObserver((entries) => {
  entries.forEach((entry) => {
    if (entry.isIntersecting) entry.target.classList.add('is-visible');
  });
}, { threshold: 0.18 });

document.querySelectorAll('.reveal').forEach((el) => revealObserver.observe(el));

const scenes = [...document.querySelectorAll('.scene')];
function updateParallax() {
  if (reduceMotion) return;
  scenes.forEach((scene) => {
    const rect = scene.getBoundingClientRect();
    const ratio = (rect.top + rect.height / 2 - innerHeight / 2) / innerHeight;
    const image = scene.querySelector('img');
    image.style.transform = `translate3d(0, ${ratio * -5}%, 0) scale(1.03)`;
  });
}

let audioContext;

function getAudioContext() {
  if (!audioContext) {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return null;
    audioContext = new AudioContext();
  }
  if (audioContext.state === 'suspended') audioContext.resume();
  return audioContext;
}

function tone(context, { frequency, destination, start = 0, duration = 1, type = 'sine', volume = .12, endFrequency }) {
  const now = context.currentTime + start;
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, now);
  if (endFrequency) oscillator.frequency.exponentialRampToValueAtTime(endFrequency, now + duration);
  gain.gain.setValueAtTime(.0001, now);
  gain.gain.exponentialRampToValueAtTime(volume, now + Math.min(.06, duration / 5));
  gain.gain.exponentialRampToValueAtTime(.0001, now + duration);
  oscillator.connect(gain).connect(destination);
  oscillator.start(now);
  oscillator.stop(now + duration + .05);
}

function noise(context, { destination, start = 0, duration = 1, frequency = 500, volume = .08 }) {
  const sampleCount = Math.ceil(context.sampleRate * duration);
  const buffer = context.createBuffer(1, sampleCount, context.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < sampleCount; i += 1) samples[i] = Math.random() * 2 - 1;
  const source = context.createBufferSource();
  const filter = context.createBiquadFilter();
  const gain = context.createGain();
  const now = context.currentTime + start;
  source.buffer = buffer;
  filter.type = 'bandpass';
  filter.frequency.value = frequency;
  filter.Q.value = 1.1;
  gain.gain.setValueAtTime(.0001, now);
  gain.gain.exponentialRampToValueAtTime(volume, now + .08);
  gain.gain.exponentialRampToValueAtTime(.0001, now + duration);
  source.connect(filter).connect(gain).connect(destination);
  source.start(now);
}

function audioBus(context, volume = .7) {
  const compressor = context.createDynamicsCompressor();
  const gain = context.createGain();
  gain.gain.value = volume;
  compressor.threshold.value = -18;
  compressor.ratio.value = 5;
  compressor.connect(gain).connect(context.destination);
  return compressor;
}

function playFoundation(context) {
  const bus = audioBus(context, .78);
  tone(context, { frequency: 78, endFrequency: 43, destination: bus, duration: 1.25, type: 'sine', volume: .34 });
  tone(context, { frequency: 156, endFrequency: 82, destination: bus, duration: .55, type: 'triangle', volume: .1 });
  noise(context, { destination: bus, duration: .75, frequency: 115, volume: .18 });
}

function playChoir(context) {
  const bus = audioBus(context, .58);
  [220, 277.18, 329.63, 440].forEach((frequency, index) => {
    tone(context, { frequency, destination: bus, start: index * .12, duration: 2.3 - index * .08, type: index % 2 ? 'sine' : 'triangle', volume: .09 });
  });
  noise(context, { destination: bus, duration: 1.8, frequency: 880, volume: .035 });
}

function playBell(context) {
  const bus = audioBus(context, .52);
  [0, .18, .36].forEach((delay, index) => {
    const root = [659.25, 783.99, 987.77][index];
    tone(context, { frequency: root, destination: bus, start: delay, duration: 2.4, type: 'sine', volume: .13 });
    tone(context, { frequency: root * 2.42, destination: bus, start: delay, duration: 1.45, type: 'sine', volume: .045 });
    tone(context, { frequency: root * 3.01, destination: bus, start: delay, duration: .9, type: 'triangle', volume: .025 });
  });
}

function playCathedralLight(context) {
  const bus = audioBus(context, .68);
  const chord = [146.83, 220, 293.66, 369.99, 440, 587.33];
  chord.forEach((frequency, index) => {
    tone(context, { frequency, destination: bus, start: index * .13, duration: 3.1 - index * .08, type: index < 2 ? 'triangle' : 'sine', volume: index < 2 ? .12 : .075 });
  });
  noise(context, { destination: bus, start: .1, duration: 2.2, frequency: 1250, volume: .025 });
}

const soundPlayers = {
  foundation: playFoundation,
  choir: playChoir,
  bell: playBell,
};

document.querySelectorAll('.echo button').forEach((button) => {
  button.addEventListener('click', () => {
    const echo = button.closest('.echo');
    const state = echo.querySelector('.sound-state');
    const context = getAudioContext();
    if (context) soundPlayers[button.dataset.sound](context);
    echo.classList.add('is-ringing');
    button.querySelector('span').textContent = '◉';
    state.textContent = 'звучит сейчас';
    if (navigator.vibrate) navigator.vibrate([20, 40, 35]);
    setTimeout(() => {
      echo.classList.remove('is-ringing');
      button.querySelector('span').textContent = '◎';
      state.textContent = 'можно повторить';
    }, button.dataset.sound === 'foundation' ? 1250 : 2400);
  });
});

const lightButton = document.querySelector('.light-button');
const finale = document.querySelector('.finale');
const lightStatus = document.querySelector('.finale-status strong');
lightButton.addEventListener('click', () => {
  const lit = lightButton.classList.toggle('is-lit');
  finale.classList.toggle('is-lit', lit);
  if (lit) {
    const context = getAudioContext();
    if (context) playCathedralLight(context);
  }
  lightButton.querySelector('span').textContent = lit ? 'Собор сияет — погасить' : 'Зажечь весь собор';
  lightStatus.textContent = lit ? '1001' : '1000';
  if (lit && navigator.vibrate) navigator.vibrate([15, 35, 15, 70, 30]);
});

window.addEventListener('scroll', () => {
  requestBuildUpdate();
  requestAnimationFrame(updateParallax);
}, { passive: true });
window.addEventListener('resize', resizeCanvas);

preloadFrames();
resizeCanvas();
updateBuild();
updateParallax();
