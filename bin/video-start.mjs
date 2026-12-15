#!/usr/bin/env node
import { cpSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { video, usage } from '../plugins/video-start/skills/video-start/scripts/video.mjs';

const source = fileURLToPath(new URL('../plugins/video-start/skills/video-start/', import.meta.url));

function identical(a, b) {
  const entries = readdirSync(a, { withFileTypes: true });
  if (entries.length !== readdirSync(b).length) return false;
  return entries.every(entry => {
    const left = join(a, entry.name);
    const right = join(b, entry.name);
    const stat = lstatSync(right, { throwIfNoEntry: false });
    if (entry.isDirectory()) return stat?.isDirectory() && identical(left, right);
    return stat?.isFile() && readFileSync(left).equals(readFileSync(right));
  });
}

function install(args) {
  const { values } = parseArgs({ args, options: {
    global: { type: 'boolean', short: 'g' },
    agent: { type: 'string', default: 'both' },
    update: { type: 'boolean' }
  } });
  const agents = ['codex', 'claude'];
  const targets = values.agent === 'both' ? agents : [values.agent];
  const base = values.global ? homedir() : process.cwd();
  const changes = [];
  for (const target of targets) {
    if (!agents.includes(target)) throw Error('Use --agent codex|claude|both');
    const root = target === 'codex' ? '.agents' : '.claude';
    const parent = resolve(base, root, 'skills');
    const dest = join(parent, 'video-start');
    const stat = lstatSync(dest, { throwIfNoEntry: false });
    if (stat && !stat.isDirectory()) throw Error(`Expected a regular directory at ${dest}`);
    if (stat && identical(source, dest)) {
      console.log(`Already installed: ${dest}`);
      continue;
    }
    if (stat && !values.update) throw Error(`${dest} differs. Use --update to back up and replace it.`);
    changes.push({ parent, dest, replace: Boolean(stat) });
  }
  for (const { parent, dest, replace } of changes) {
    mkdirSync(parent, { recursive: true });
    const stage = mkdtempSync(join(parent, '..', '.video-start-'));
    const backup = join(stage, 'previous');
    try {
      cpSync(source, join(stage, 'next'), { recursive: true });
      if (replace) renameSync(dest, backup);
      try {
        renameSync(join(stage, 'next'), dest);
      } catch (error) {
        if (replace) renameSync(backup, dest);
        throw error;
      }
      console.log(`Installed: ${dest}`);
      if (replace) console.log(`Backup: ${backup}`);
    } finally {
      if (!lstatSync(backup, { throwIfNoEntry: false })) rmSync(stage, { recursive: true });
    }
  }
}

const [command, ...args] = process.argv.slice(2);
try {
  if (command === 'install') install(args);
  else if (!command || ['help', '--help', '-h'].includes(command)) {
    console.log('video-start install [--global] [--agent both|codex|claude] [--update]');
    console.log(usage);
  } else video([command, ...args]);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
