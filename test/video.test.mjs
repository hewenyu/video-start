import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../bin/video-start.mjs', import.meta.url));

function workspace(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'video start '));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  return cwd;
}

function invoke(cwd, ...args) {
  const result = spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8' });
  if (result.status !== 0) throw Error(result.stderr);
  return result.stdout;
}

test('install is repeatable and preserves edited skills on update', t => {
  const dir = workspace(t);
  invoke(dir, 'install');
  invoke(dir, 'install');
  const installed = join(dir, '.claude/skills/video-start/SKILL.md');
  const other = join(dir, '.agents/skills/video-start/SKILL.md');
  assert.deepEqual(readFileSync(installed), readFileSync(other));
  writeFileSync(installed, 'local');
  assert.throws(() => invoke(dir, 'install'), /--update/);
  assert.equal(readFileSync(installed, 'utf8'), 'local');
  invoke(dir, 'install', '--update');
  const backup = readdirSync(join(dir, '.claude')).find(f => f.startsWith('.video-start-'));
  assert.equal(readFileSync(join(dir, '.claude', backup, 'previous/SKILL.md'), 'utf8'), 'local');
  assert.deepEqual(readFileSync(installed), readFileSync(other));
});

test('external frames encode with sound, missing input leaves the last video intact', t => {
  const dir = workspace(t);
  invoke(dir, 'init', 'cut', '--engine', 'frames');
  const settings = { engine: 'frames', extension: 'ppm', width: 64, height: 48, fps: 24, frames: 3, audio: 'synth' };
  writeFileSync(join(dir, 'cut/video.json'), JSON.stringify(settings));
  for (const i of [0, 1, 2]) {
    const image = Buffer.concat([Buffer.from('P6\n64 48\n255\n'), Buffer.alloc(64 * 48 * 3, i * 100)]);
    writeFileSync(join(dir, `cut/frames/00000${i}.ppm`), image);
  }
  invoke(dir, 'render', 'cut');
  invoke(dir, 'preview', 'cut', '--at', '2,1-2');
  const names = readdirSync(join(dir, 'cut')).filter(name => name.startsWith('preview-'));
  assert.deepEqual(names.sort(), ['preview-1.png', 'preview-2.png']);
  assert.throws(() => invoke(dir, 'preview', 'cut', '--at', '0,3'), /0\.\.2/);
  assert.throws(() => invoke(dir, 'preview', 'cut', '--at', '2-1'), /0\.\.2/);
  const mp4 = join(dir, 'cut/final.mp4');
  const original = readFileSync(mp4);
  rmSync(join(dir, 'cut/frames/000001.ppm'));
  assert.throws(() => invoke(dir, 'render', 'cut'), /000001.ppm/);
  assert.deepEqual(readFileSync(mp4), original);
});
