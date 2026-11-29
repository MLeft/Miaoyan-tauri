#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { homedir, platform } from 'node:os';
import { join } from 'node:path';

function configDir() {
  if (process.env.MIAOYAN_CONFIG_DIR) return process.env.MIAOYAN_CONFIG_DIR;
  const home = homedir();
  if (platform() === 'win32') return join(process.env.APPDATA || join(home, 'AppData/Roaming'), 'miaoyan');
  if (platform() === 'darwin') return join(home, 'Library/Application Support/miaoyan');
  return join(process.env.XDG_CONFIG_HOME || join(home, '.config'), 'miaoyan');
}

const token = readFileSync(join(configDir(), 'mcp-token'), 'utf8').trim();
const endpoint = process.env.MCP_ENDPOINT || 'http://127.0.0.1:27123/mcp';
const headers = {
  Authorization: `Bearer ${token}`,
  'Content-Type': 'application/json',
  Accept: 'application/json, text/event-stream',
};
let session = null;
let id = 0;

async function rpc(method, params = {}) {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: session ? { ...headers, 'Mcp-Session-Id': session } : headers,
    body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }),
  });
  session = response.headers.get('mcp-session-id') || session;
  if (!response.ok) throw new Error(`${method} -> HTTP ${response.status}: ${await response.text()}`);
  const text = await response.text();
  const payload = text.startsWith('event:') || text.startsWith('data:')
    ? text.split('\n').filter(line => line.startsWith('data:')).map(line => line.slice(5).trim()).filter(Boolean).pop()
    : text;
  const message = JSON.parse(payload);
  if (message.error) throw new Error(`${method} -> ${JSON.stringify(message.error)}`);
  return message.result;
}

const initialized = await rpc('initialize', {
  protocolVersion: '2025-06-18',
  capabilities: {},
  clientInfo: { name: 'miao-smoke', version: '1' },
});
console.log('server:', initialized.serverInfo);
await fetch(endpoint, {
  method: 'POST',
  headers: session ? { ...headers, 'Mcp-Session-Id': session } : headers,
  body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
});
const tools = await rpc('tools/list');
console.log('tools:', tools.tools.map(tool => tool.name).join(', '));
const info = await rpc('tools/call', { name: 'library_info', arguments: {} });
console.log('library:', info.content?.[0]?.text);