const $ = (id) => document.getElementById(id);
const audio = $('audio');
const canvas = $('canvas');
const ctx = canvas.getContext('2d');
const horAlign = $('hor_align');
const vertAlign = $('vert_align');

const MIN_HZ = 40;
const MAX_HZ = 14000;
const HIDE_AFTER = 2500; // ms without input before the controls fade

let context;
let analyser;
let levels;
let songUrl;
let frame = 0;

/* Audio */

// An audio element can only be connected once, so every song shares this setup.
function setUpAudio() {
  if (context) return;
  context = new AudioContext();
  analyser = context.createAnalyser();
  analyser.fftSize = 4096;
  levels = new Uint8Array(analyser.frequencyBinCount);
  context.createMediaElementSource(audio).connect(analyser);
  analyser.connect(context.destination);
}

async function playSong(file) {
  if (!file) return;
  setUpAudio();
  if (songUrl) URL.revokeObjectURL(songUrl);
  songUrl = URL.createObjectURL(file);
  audio.src = songUrl;
  $('message').textContent = file.name;
  try {
    await audio.play();
  } catch (error) {
    // AbortError only means another song was chosen before this one started
    if (error.name === 'NotSupportedError') {
      $('message').textContent = `Your browser can't play ${file.name}.`;
    } else if (error.name === 'NotAllowedError') {
      $('message').textContent = `${file.name} is ready. Press play.`;
    }
  }
}

// Loudest level (0 to 1) between two frequencies, so narrow peaks are never skipped
function levelBetween(fromHz, toHz) {
  const from = (fromHz * analyser.fftSize) / context.sampleRate;
  const to = (toHz * analyser.fftSize) / context.sampleRate;
  // Bass bars are narrower than one reading, so blend between the nearest two
  const i = Math.floor(from);
  const low = levels[i] || 0;
  let peak = low + ((levels[i + 1] || 0) - low) * (from - i);
  for (let n = Math.ceil(from); n < to; n++) peak = Math.max(peak, levels[n] || 0);
  return peak / 255;
}

/* Drawing */

const hzAt = (t) => MIN_HZ * (MAX_HZ / MIN_HZ) ** t;

function draw() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  ctx.clearRect(0, 0, width, height);
  if (!analyser) return false;

  analyser.getByteFrequencyData(levels);
  const mirrored = horAlign.value === 'middle';
  const span = mirrored ? width / 2 : width;
  const count = Math.max(24, Math.min(128, Math.floor(span / 7)));
  const step = span / count;
  const barWidth = Math.max(1, step - 1);
  const maxHeight = height * (vertAlign.value === 'middle' ? 0.8 : 0.7);
  let moving = false;

  for (let i = 0; i < count; i++) {
    const t = i / count;
    // Equal steps in pitch, so bass and treble get a fair share of the bars
    const level = levelBetween(hzAt(t), hzAt(t + 1 / count));
    if (level === 0) continue;
    moving = true;

    const barHeight = level ** 1.5 * maxHeight;
    let y = 0;
    if (vertAlign.value === 'middle') y = (height - barHeight) / 2;
    if (vertAlign.value === 'bottom') y = height - barHeight;

    ctx.fillStyle = `rgb(${level * 255 + 25 * t}, ${250 * t}, 50)`;
    const offset = i * step;
    if (mirrored) {
      ctx.fillRect(span + offset, y, barWidth, barHeight);
      ctx.fillRect(span - offset - step, y, barWidth, barHeight);
    } else {
      ctx.fillRect(horAlign.value === 'left' ? offset : width - offset - step, y, barWidth, barHeight);
    }
  }
  return moving;
}

// Runs while there is something to show, then stops until the next play
function animate() {
  const moving = draw();
  frame = moving || !audio.paused ? requestAnimationFrame(animate) : 0;
}

function start() {
  if (!frame) frame = requestAnimationFrame(animate);
}

function resize() {
  const scale = window.devicePixelRatio || 1;
  canvas.width = Math.round(window.innerWidth * scale);
  canvas.height = Math.round(window.innerHeight * scale);
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  draw();
}

/* Controls */

let hideTimer;
function showControls() {
  document.body.classList.remove('idle');
  clearTimeout(hideTimer);
  if (!audio.paused) hideTimer = setTimeout(() => document.body.classList.add('idle'), HIDE_AFTER);
}

$('audio_file').addEventListener('change', (event) => {
  playSong(event.target.files[0]);
  event.target.value = ''; // so the same song can be chosen again
});

window.addEventListener('dragover', (event) => {
  event.preventDefault();
  document.body.classList.add('dropping');
});
window.addEventListener('dragleave', (event) => {
  if (!event.relatedTarget) document.body.classList.remove('dropping');
});
window.addEventListener('drop', (event) => {
  event.preventDefault();
  document.body.classList.remove('dropping');
  playSong(event.dataTransfer.files[0]);
});

window.addEventListener('keydown', (event) => {
  showControls();
  // Leave the space bar alone when it is operating a control
  if (event.code !== 'Space' || event.target !== document.body || !audio.src) return;
  event.preventDefault();
  if (audio.paused) audio.play().catch(() => {});
  else audio.pause();
});

audio.addEventListener('play', () => {
  context?.resume();
  start();
  showControls();
});
audio.addEventListener('pause', showControls);
for (const type of ['pointermove', 'pointerdown', 'focusin']) window.addEventListener(type, showControls);
for (const select of [horAlign, vertAlign]) select.addEventListener('change', draw);

if (document.fullscreenEnabled) {
  $('fullscreen').addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen();
  });
} else {
  $('fullscreen').hidden = true;
}

window.addEventListener('resize', resize);
resize();
