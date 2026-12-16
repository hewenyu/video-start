import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

export const usage = `video-start init DIR [--engine cpp|cycles|frames]
video-start preview DIR [--at 0,12-18,40]
video-start render DIR
video-start verify DIR`;

function run(command, args, capture = false) {
  const proc = spawnSync(command, args.map(String), {
    encoding: 'utf8', stdio: ['ignore', capture ? 'pipe' : 'inherit', 'inherit']
  });
  if (proc.error) throw proc.error;
  if (proc.status !== 0) throw Error(`${command} failed (${proc.signal || proc.status})`);
  return proc.stdout;
}

const formats = new Map([['cpp', 'ppm'], ['cycles', 'png'], ['frames', 'png']]);

function init(dir, engine) {
  if (!formats.has(engine)) throw Error(usage);
  const settings = { engine, width: 960, height: 540, fps: 24, frames: 96, audio: 'synth' };
  mkdirSync(dir);
  if (engine === 'frames') {
    settings.extension = 'png';
    mkdirSync(join(dir, 'frames'));
  } else {
    const scene = engine === 'cpp' ? 'scene.cpp' : 'scene.py';
    copyFileSync(new URL(`../assets/${scene}`, import.meta.url), join(dir, scene));
  }
  writeFileSync(join(dir, 'video.json'), JSON.stringify(settings, null, 2) + '\n');
  console.log(`Created ${dir} (${engine})`);
}

function load(dir) {
  const c = JSON.parse(readFileSync(join(dir, 'video.json'), 'utf8'));
  if (!formats.has(c.engine)) throw Error('Unknown engine');
  for (const name of ['width', 'height', 'fps', 'frames']) {
    if (!Number.isSafeInteger(c[name]) || c[name] < 1) throw Error(`Invalid ${name}`);
  }
  if (c.width % 2 || c.height % 2) throw Error('H.264 requires even width and height');
  if (c.engine !== 'frames') c.extension = formats.get(c.engine);
  if (!['png', 'ppm', 'jpg'].includes(c.extension)) throw Error('Expected png, ppm or jpg');
  if (typeof c.audio !== 'string' || !c.audio) throw Error('Set audio to synth, mute or a file path');
  return c;
}

function generate(dir, temp, c, ranges) {
  if (c.engine === 'frames') return join(dir, 'frames');
  let command, args;
  if (c.engine === 'cpp') {
    command = join(temp, process.platform === 'win32' ? 'scene.exe' : 'scene');
    run(process.env.CXX || 'c++', ['-O3', '-std=c++17', join(dir, 'scene.cpp'), '-o', command]);
    args = [];
  } else {
    command = process.env.BLENDER_BIN || 'blender';
    args = ['-b', '--factory-startup', '--python-exit-code', 1, '--python', join(dir, 'scene.py'), '--'];
  }
  for (const [first, last] of ranges) {
    run(command, [...args, c.width, c.height, c.fps, c.frames, first, last, temp]);
  }
  return temp;
}

function framePath(dir, c, index) {
  const file = join(dir, `${String(index).padStart(6, '0')}.${c.extension}`);
  if (!statSync(file, { throwIfNoEntry: false })?.size) throw Error(`Missing or empty frame: ${file}`);
  return file;
}

function ffmpeg(...args) {
  run('ffmpeg', ['-nostdin', '-v', 'error', '-xerror', ...args]);
}

function soundtrack(dir, c) {
  if (c.audio === 'mute') return [];
  if (c.audio !== 'synth') return ['-i', resolve(dir, c.audio)];
  // Soft fifth, two decaying bell tones and a swell timed to the focus pull.
  const duration = c.frames / c.fps;
  const phase = `(t/${duration})`;
  const bell = (hz, at) => {
    const dt = `(t-${duration * at})`;
    return `if(gt(${dt},0),0.12*sin(2*PI*${hz}*${dt})*exp(-4*${dt})*(1-exp(-120*${dt})),0)`;
  };
  const pad = `0.08*sin(PI*${phase})*(sin(2*PI*110*t)+0.6*sin(2*PI*165*t)+0.4*sin(2*PI*220.4*t))`;
  const music = `${pad}+${bell(660, 0.13)}+${bell(880, 0.62)}`;
  return ['-f', 'lavfi', '-i', `aevalsrc='${music}':s=48000:d=${duration}`];
}

function encode(dir, frames, c, output) {
  const sound = soundtrack(dir, c);
  const duration = c.frames / c.fps;
  const audio = sound.length ? ['-map', '1:a:0', '-af', `apad,atrim=duration=${duration}`,
    '-ar', 48000, '-ac', 2, '-c:a', 'aac', '-b:a', '192k'] : ['-an'];
  const pattern = join(frames.replaceAll('%', '%%'), `%06d.${c.extension}`);
  ffmpeg('-framerate', c.fps, '-start_number', 0, '-t', duration, '-i', pattern,
    ...sound, '-map', '0:v:0', ...audio, '-t', duration,
    '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p',
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
    '-c:v', 'libx264', '-crf', 15, '-movflags', '+faststart', output);
}

function verify(file, c) {
  const { streams } = JSON.parse(run('ffprobe', ['-v', 'error', '-count_frames', '-show_streams', '-of', 'json', file], true));
  const video = streams.find(s => s.codec_type === 'video');
  const audio = streams.find(s => s.codec_type === 'audio');
  const duration = c.frames / c.fps;
  const [rate, base] = video?.avg_frame_rate?.split('/').map(Number) ?? [];
  if (!video || rate / base !== c.fps || video.codec_name !== 'h264' || video.width !== c.width || video.height !== c.height ||
      Number(video.nb_read_frames) !== c.frames || !(Math.abs(Number(video.duration) - duration) < 0.001)) {
    throw Error(`Video mismatch: expected ${c.frames} frames at ${c.width}x${c.height} ${c.fps}fps`);
  }
  const validAudio = audio?.codec_name === 'aac' && audio.sample_rate === '48000' && audio.channels === 2 &&
    Number(audio.nb_read_frames) > 0 && Math.abs(Number(audio.duration) - duration) < 0.05;
  if (c.audio === 'mute' ? audio : !validAudio) throw Error('Audio stream or duration mismatch');
  console.log(`Verified ${video.width}x${video.height}, ${c.frames} frames, ${duration}s, ${audio ? 'AAC stereo' : 'mute'}`);
}

function previewRanges(selection, count) {
  const requested = selection ?? `0,${Math.floor(count / 2)},${count - 1}`;
  const intervals = requested.split(',').map(part => {
    const match = /^(\d+)(?:-(\d+))?$/.exec(part.trim());
    if (!match) throw Error(`Invalid --at selection: ${part}`);
    const first = Number(match[1]);
    const last = Number(match[2] ?? match[1]);
    if (first > last || last >= count) throw Error(`Expected frames in 0..${count - 1}: ${part}`);
    return [first, last];
  });
  const ranges = [];
  for (const [first, last] of intervals.sort((a, b) => a[0] - b[0])) {
    const previous = ranges.at(-1);
    if (previous && first <= previous[1] + 1) previous[1] = Math.max(last, previous[1]);
    else ranges.push([first, last]);
  }
  return ranges;
}

function produce(dir, c, preview, selection) {
  const ranges = preview ? previewRanges(selection, c.frames) : [[0, c.frames - 1]];
  const temp = mkdtempSync(join(dir, '.render-'));
  try {
    const frames = generate(dir, temp, c, ranges);
    if (preview) {
      const previews = [];
      for (const [first, last] of ranges) {
        for (let i = first; i <= last; i++) {
          const filename = `preview-${i}.png`;
          ffmpeg('-i', framePath(frames, c, i), '-frames:v', 1, join(temp, filename));
          previews.push(filename);
        }
      }
      for (const filename of previews) renameSync(join(temp, filename), join(dir, filename));
      console.log(`Preview frames ${ranges.map(range => range.join('-')).join(', ')} in ${dir}`);
    } else {
      for (let i = 0; i < c.frames; i++) framePath(frames, c, i);
      const file = join(temp, 'final.mp4');
      encode(dir, frames, c, file);
      verify(file, c);
      renameSync(file, join(dir, 'final.mp4'));
      console.log(join(dir, 'final.mp4'));
    }
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

export function video(argv) {
  const [action, ...args] = argv;
  const options = {};
  if (action === 'init') options.engine = { type: 'string', default: 'cpp' };
  if (action === 'preview') options.at = { type: 'string' };
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options });
  if (positionals.length !== 1 || !['init', 'preview', 'render', 'verify'].includes(action)) throw Error(usage);
  const dir = resolve(positionals[0]);
  if (action === 'init') return init(dir, values.engine);
  const c = load(dir);
  if (action === 'verify') return verify(join(dir, 'final.mp4'), c);
  produce(dir, c, action === 'preview', values.at);
}

if (process.argv[1] && existsSync(process.argv[1]) && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { video(process.argv.slice(2)); }
  catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
