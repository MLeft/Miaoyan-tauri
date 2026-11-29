#!/usr/bin/env node
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir, platform } from 'node:os';
import { basename, extname, join, resolve } from 'node:path';
import { spawn } from 'node:child_process';

function configPath() {
  if (process.env.MIAOYAN_CONFIG) return resolve(process.env.MIAOYAN_CONFIG);
  const home = homedir();
  if (platform() === 'win32') return join(process.env.APPDATA || join(home, 'AppData/Roaming'), 'miaoyan', 'config.json');
  if (platform() === 'darwin') return join(home, 'Library/Application Support/miaoyan/config.json');
  return join(process.env.XDG_CONFIG_HOME || join(home, '.config'), 'miaoyan', 'config.json');
}

function library() {
  const path = configPath();
  if (!existsSync(path)) throw new Error(`MiaoYan config not found: ${path}`);
  const config = JSON.parse(readFileSync(path, 'utf8'));
  if (!config.storage_path || !existsSync(config.storage_path)) throw new Error('MiaoYan library folder is not available');
  return config.storage_path;
}

const isNote = path => ['.md', '.markdown', '.txt'].includes(extname(path).toLowerCase());

function walk(root, output = []) {
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const path = join(root, entry.name);
    if (entry.isDirectory()) walk(path, output);
    else if (isNote(path)) output.push(path);
  }
  return output;
}

function notes() { return walk(library()); }

function findNote(query) {
  const direct = resolve(query);
  if (existsSync(direct) && isNote(direct)) return direct;
  const wanted = basename(query).replace(/\.(md|markdown|txt)$/i, '').toLowerCase();
  const all = notes();
  return all.find(path => basename(path, extname(path)).toLowerCase() === wanted)
    || all.find(path => basename(path).toLowerCase() === query.toLowerCase())
    || null;
}

function openPath(path) {
  const command = platform() === 'win32' ? ['cmd', ['/c', 'start', '', path]]
    : platform() === 'darwin' ? ['open', [path]] : ['xdg-open', [path]];
  spawn(command[0], command[1], { detached: true, stdio: 'ignore' }).unref();
}

function uniqueNote(dir, title) {
  const clean = title.replace(/[\\/:*?"<>|]/g, '-').trim() || 'Untitled';
  let target = join(dir, `${clean}.md`);
  for (let index = 2; existsSync(target); index++) target = join(dir, `${clean} (${index}).md`);
  return target;
}

const [command, ...args] = process.argv.slice(2);
try {
  if (!command || command === 'help' || command === '--help' || command === '-h') {
    console.log(`miao — MiaoYan CLI

Usage:
  miao list [folder]       List folders, or notes inside a folder
  miao search <query>      Search titles and note contents
  miao cat <title|path>    Print a note
  miao new <title> [text]  Create a note in the library root
  miao open <title|path>   Open a note with the system app`);
    process.exit(0);
  }
  if (command === 'list') {
    const root = library();
    const folder = args[0] ? resolve(root, args[0]) : root;
    const entries = readdirSync(folder, { withFileTypes: true }).filter(entry => !entry.name.startsWith('.'));
    for (const entry of entries) {
      if (entry.isDirectory()) console.log(`${entry.name}/`);
      else if (isNote(entry.name)) console.log(entry.name);
    }
  } else if (command === 'search') {
    const query = args.join(' ').trim().toLowerCase();
    if (!query) throw new Error('search needs a query');
    for (const path of notes()) {
      const text = readFileSync(path, 'utf8');
      if (basename(path).toLowerCase().includes(query) || text.toLowerCase().includes(query)) {
        console.log(`${basename(path, extname(path))}\t${path}`);
      }
    }
  } else if (command === 'cat') {
    const path = findNote(args.join(' '));
    if (!path) throw new Error('Note not found');
    process.stdout.write(readFileSync(path, 'utf8'));
  } else if (command === 'new') {
    const title = args[0];
    if (!title) throw new Error('new needs a title');
    const target = uniqueNote(library(), title);
    writeFileSync(target, args.slice(1).join(' ') || '', { flag: 'wx' });
    console.log(target);
  } else if (command === 'open') {
    const path = findNote(args.join(' '));
    if (!path) throw new Error('Note not found');
    openPath(path);
    console.log(path);
  } else {
    throw new Error(`Unknown command: ${command}`);
  }
} catch (error) {
  console.error(`miao: ${error.message}`);
  process.exit(1);
}