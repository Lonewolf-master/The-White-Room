#!/usr/bin/env node
'use strict';

// Stratagem Chess LAN bridge — built only with Node.js core modules.
// It provides Wi-Fi presence discovery and relays challenges/moves between
// copies of this app running on devices on the same local network.

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const dgram = require('node:dgram');
const net = require('node:net');
const crypto = require('node:crypto');
const dns = require('node:dns');
const { execFile } = require('node:child_process');

const PORT = Number(process.env.PORT || 4173);
const DISCOVERY_PORT = Number(process.env.DISCOVERY_PORT || 4174);
const ROOT = __dirname;
const SERVER_ID = crypto.randomUUID();
const HOSTNAME = os.hostname();
let displayName = '';
let displayCharacter = 'ayanokoji';
function safeCharacterId(value) { const id = String(value || 'ayanokoji').toLowerCase(); return /^[a-z0-9_-]{2,40}$/.test(id) ? id : 'ayanokoji'; }
const peers = new Map();
const incomingChallenges = new Map();
let nextEventId = 1;
const events = [];
const DATA_DIR = path.join(ROOT, 'data');
const ONLINE_FILE = path.join(DATA_DIR, 'online-rooms.json');
const BROWSER_MATCH_FILE = path.join(DATA_DIR, 'browser-matches.json');
function readStore(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return fallback; }
}
function writeStore(file, value) {
  try { fs.mkdirSync(DATA_DIR, { recursive: true }); fs.writeFileSync(file, JSON.stringify(value, null, 2)); }
  catch (error) { console.warn('[storage]', error.message); }
}
let onlineRooms = readStore(ONLINE_FILE, {});
let browserMatches = readStore(BROWSER_MATCH_FILE, {});
const browserPlayers = new Map();
const browserChallenges = new Map();
const BROWSER_TTL_MS = 30000;
const ONLINE_TTL_MS = 18 * 60 * 60 * 1000;
const FRONTEND_PUBLIC_URL = String(process.env.PUBLIC_BASE_URL || '').replace(/\/$/, '');
function persistOnline() { writeStore(ONLINE_FILE, onlineRooms); }
function persistBrowserMatches() { writeStore(BROWSER_MATCH_FILE, browserMatches); }
function publicBrowserPlayer(player) {
  return { ip: player.ip || '', id: player.id, name: player.name, device: player.device, characterId: player.characterId || 'ayanokoji', lastSeen: player.lastSeen, online: Date.now() - player.lastSeen < BROWSER_TTL_MS };
}
function validToken(token) { return /^[a-f0-9-]{20,80}$/i.test(String(token || '')); }
function onlineRoomByToken(token) { return Object.values(onlineRooms).find(room => room.token === token); }
function onlinePlayer(room, playerId) { return room?.players?.find(player => player.id === playerId); }
function onlinePublicRoom(room) {
  return {
    token: room.token, status: room.status, description: room.description,
    players: room.players.map(player => ({ id: player.id, name: player.name, color: player.color, characterId: player.characterId || 'ayanokoji', online: Date.now() - player.lastSeen < BROWSER_TTL_MS })),
    moves: room.moves || [], san: room.san || [], chat: (room.chat || []).slice(-120), result: room.result || '*',
    summary: room.summary || '', createdAt: room.createdAt, updatedAt: room.updatedAt
  };
}
function addOnlineEvent(room, type, data={}) {
  room.nextEventId = (room.nextEventId || 1);
  room.events = room.events || [];
  room.events.push({ id: room.nextEventId++, type, at: Date.now(), ...data });
  if (room.events.length > 400) room.events.splice(0, room.events.length - 400);
  room.updatedAt = new Date().toISOString();
}

// Router-based LAN discovery. We do not create or host a Wi-Fi network:
// each copy binds to the laptop's normal LAN interfaces and advertises itself
// on that existing network. UDP is the fast path; a bounded TCP subnet probe
// is the fallback for routers/APs that suppress broadcast packets.
const DISCOVERY_GROUP = '239.255.77.77';
const PEER_TTL_MS = 25000;
let scanRunning = false;
let lastScanAt = 0;
let lastScanSummary = 'Waiting for first LAN scan';

function ipv4ToNumber(ip) {
  return ip.split('.').reduce((n, part) => ((n * 256) + Number(part)) >>> 0, 0);
}
function numberToIpv4(n) {
  return [24, 16, 8, 0].map(shift => (n >>> shift) & 255).join('.');
}
function prefixFromMask(mask) {
  return mask.split('.').reduce((count, part) => count + Number(part).toString(2).replace(/0/g, '').length, 0);
}
function isPrivateIPv4(ip) {
  const [a,b] = ip.split('.').map(Number);
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127) || a === 127 || (a === 169 && b === 254);
}
function isVirtualInterface(name) {
  return /^(docker|br-|veth|virbr|vmnet|vbox|tailscale|zt|wg|tun|tap|podman|cni)/i.test(name);
}
function lanInterfaceInfo() {
  const items = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    if (isVirtualInterface(name)) continue;
    for (const item of list || []) {
      if ((item.family !== 'IPv4' && item.family !== 4) || item.internal || net.isIP(item.address) !== 4 || !isPrivateIPv4(item.address)) continue;
      const prefix = Number(item.cidr?.split('/')[1]) || prefixFromMask(item.netmask || '255.255.255.0');
      const ipNumber = ipv4ToNumber(item.address);
      const maskNumber = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
      const networkNumber = (ipNumber & maskNumber) >>> 0;
      const broadcastNumber = (networkNumber | (~maskNumber >>> 0)) >>> 0;
      items.push({
        name, address: item.address, netmask: item.netmask, prefix,
        cidr: `${item.address}/${prefix}`,
        broadcast: numberToIpv4(broadcastNumber),
        network: numberToIpv4(networkNumber)
      });
    }
  }
  // Prefer normal Wi-Fi/Ethernet interfaces over less common adapters.
  items.sort((a,b) => {
    const score = x => (/^(wlan|wlp|wlo|wlx|wi-?fi|en0|enp|eno|eth|ethernet)/i.test(x.name) ? 0 : 1);
    return score(a) - score(b);
  });
  return items;
}
function lanAddresses() { return lanInterfaceInfo().map(x => x.address); }
function primaryAddress() { return lanAddresses()[0] || '127.0.0.1'; }
function safeName() { return (displayName || ('Guest · ' + primaryAddress())).slice(0, 32); }
function selfCard() {
  return { id: SERVER_ID, name: safeName(), hostname: HOSTNAME, ip: primaryAddress(), port: PORT, characterId: displayCharacter };
}
function localAddressForRemote(remoteIp) {
  return new Promise(resolve => {
    const probe = dgram.createSocket('udp4');
    const finish = address => { try { probe.close(); } catch (_) {} resolve(net.isIP(address) === 4 ? address : primaryAddress()); };
    probe.once('error', () => finish(primaryAddress()));
    try { probe.connect(9, remoteIp, () => finish(probe.address().address)); }
    catch (_) { finish(primaryAddress()); }
  });
}
async function selfCardForRemote(remoteIp) {
  return { ...selfCard(), ip: await localAddressForRemote(remoteIp) };
}
function pushEvent(type, data) {
  events.push({ id: nextEventId++, type, at: Date.now(), ...data });
  if (events.length > 350) events.splice(0, events.length - 350);
}
function addPeer(id, details, ipOverride) {
  if (!id || id === SERVER_ID) return;
  const ip = ipOverride || details.ip;
  const port = Number(details.port);
  if (!ip || net.isIP(ip) !== 4 || !Number.isInteger(port) || port < 1 || port > 65535) return;
  peers.set(id, {
    id,
    name: String(details.name || details.hostname || 'Guest').slice(0, 32),
    hostname: String(details.hostname || 'device').slice(0, 64),
    characterId: safeCharacterId(details.characterId),
    ip,
    port,
    lastSeen: Date.now()
  });
}
function broadcastTargets() {
  return [...new Set(['255.255.255.255', ...lanInterfaceInfo().map(x => x.broadcast)])];
}
function broadcastPresence() {
  const packet = Buffer.from(JSON.stringify({
    type: 'stratagem-presence', id: SERVER_ID, name: safeName(),
    hostname: HOSTNAME, port: PORT, characterId: displayCharacter, sentAt: Date.now()
  }));
  for (const address of broadcastTargets()) {
    try { udp.send(packet, DISCOVERY_PORT, address, () => {}); } catch (_) {}
  }
  // Multicast is an additional route on networks that filter limited broadcast.
  try { udp.send(packet, DISCOVERY_PORT, DISCOVERY_GROUP, () => {}); } catch (_) {}
}

const udp = dgram.createSocket({ type: 'udp4', reuseAddr: true });
udp.on('error', (err) => console.warn('[LAN discovery]', err.message));
udp.on('message', (message, remote) => {
  try {
    const data = JSON.parse(message.toString());
    if (data.type !== 'stratagem-presence' || data.id === SERVER_ID) return;
    if (!data.id || !Number.isInteger(Number(data.port))) return;
    addPeer(data.id, {
      name: data.name, hostname: data.hostname, port: Number(data.port), characterId: data.characterId
    }, remote.address);
  } catch (_) {}
});
udp.bind(DISCOVERY_PORT, '0.0.0.0', () => {
  try { udp.setBroadcast(true); } catch (_) {}
  try { udp.setMulticastTTL(1); udp.setMulticastLoopback(true); } catch (_) {}
  for (const iface of lanInterfaceInfo()) {
    try { udp.addMembership(DISCOVERY_GROUP, iface.address); } catch (_) {}
  }
  broadcastPresence();
});

function subnetTargets() {
  const own = new Set(lanAddresses());
  const targets = new Set();
  for (const iface of lanInterfaceInfo()) {
    // Avoid huge campus/corporate scans. /22 or smaller networks are bounded
    // to 1,022 hosts, suitable for the automatic fallback probe.
    if (iface.prefix < 22 || iface.prefix > 30) continue;
    const ip = ipv4ToNumber(iface.address);
    const mask = (0xffffffff << (32 - iface.prefix)) >>> 0;
    const network = (ip & mask) >>> 0;
    const broadcast = (network | (~mask >>> 0)) >>> 0;
    for (let n = network + 1; n < broadcast; n++) {
      const host = numberToIpv4(n);
      if (!own.has(host)) targets.add(host);
    }
  }
  return [...targets];
}

// ---------------------------------------------------------------------------
// Device discovery
// A phone or tablet does not run this server, so it can never answer a
// /api/hello probe. To list *every* device on the Wi-Fi we (1) poke each host
// with a tiny UDP datagram so the OS resolves its MAC address, (2) read the
// operating system's neighbour/ARP table, (3) resolve host names and (4) probe
// any host that might also run Stratagem. Devices that are not running the
// app are listed with a ready-to-share join link instead.
// ---------------------------------------------------------------------------
const devices = new Map();
const DEVICE_TTL_MS = 5 * 60 * 1000;
function cleanIp(raw) { return String(raw || '').replace(/^::ffff:/, '').replace(/%.*$/, ''); }
function noteDevice(ip, patch = {}) {
  ip = cleanIp(ip);
  if (net.isIP(ip) !== 4 || !isPrivateIPv4(ip) || lanAddresses().includes(ip)) return null;
  const prev = devices.get(ip) || { ip, firstSeen: Date.now() };
  const next = { ...prev, ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined && v !== '')), lastSeen: Date.now() };
  devices.set(ip, next);
  return next;
}
function run(cmd, args, timeout = 2500) {
  return new Promise(resolve => {
    try { execFile(cmd, args, { timeout, windowsHide: true, maxBuffer: 1 << 20 }, (err, stdout) => resolve(err ? '' : String(stdout || ''))); }
    catch (_) { resolve(''); }
  });
}
function normMac(m) { return String(m || '').toLowerCase().replace(/-/g, ':').replace(/\b([0-9a-f])(?=:|$)/g, '0$1'); }
async function readNeighbourTable() {
  const found = [];
  const add = (ip, mac) => {
    mac = normMac(mac);
    if (net.isIP(ip) !== 4 || !/^([0-9a-f]{2}:){5}[0-9a-f]{2}$/.test(mac)) return;
    if (mac === '00:00:00:00:00:00' || mac === 'ff:ff:ff:ff:ff:ff' || /^01:00:5e/.test(mac)) return;
    found.push({ ip, mac });
  };
  try {
    const text = fs.readFileSync('/proc/net/arp', 'utf8');
    for (const line of text.split('\n').slice(1)) { const c = line.trim().split(/\s+/); if (c.length >= 4 && c[2] !== '0x0') add(c[0], c[3]); }
  } catch (_) {}
  if (!found.length) {
    const out = await run('ip', ['neigh', 'show']);
    for (const line of out.split('\n')) { const m = line.match(/^(\d+\.\d+\.\d+\.\d+)\s.*?lladdr\s+([0-9a-f:]{17})/i); if (m && !/FAILED/i.test(line)) add(m[1], m[2]); }
  }
  if (!found.length) {
    const out = await run('arp', ['-a']);   // macOS: ? (192.168.1.5) at aa:bb:.. ; Windows: 192.168.1.5   aa-bb-..  dynamic
    for (const line of out.split('\n')) {
      let m = line.match(/\((\d+\.\d+\.\d+\.\d+)\)\s+at\s+([0-9a-f:]{11,17})/i) || line.match(/^\s*(\d+\.\d+\.\d+\.\d+)\s+([0-9a-f]{2}(?:-[0-9a-f]{2}){5})\s+dynamic/i);
      if (m) add(m[1], m[2]);
    }
  }
  return found;
}
function pokeHosts(targets) {
  // Sending any datagram forces the kernel to ARP for the host. No reply is needed.
  return new Promise(resolve => {
    const sock = dgram.createSocket('udp4');
    const payload = Buffer.from('stratagem');
    let i = 0;
    const next = () => {
      if (i >= targets.length) { setTimeout(() => { try { sock.close(); } catch (_) {} resolve(); }, 700); return; }
      for (let n = 0; n < 40 && i < targets.length; n++) sock.send(payload, 9, targets[i++], () => {});
      setImmediate(next);
    };
    sock.on('error', () => { try { sock.close(); } catch (_) {} resolve(); });
    next();
  });
}
function reverseName(ip) {
  return new Promise(resolve => {
    const timer = setTimeout(() => resolve(''), 700);
    dns.reverse(ip, (err, names) => { clearTimeout(timer); resolve(!err && names && names[0] ? String(names[0]).replace(/\.local$|\.lan$|\.home$/i, '') : ''); });
  });
}
function vendorGuess(mac) {
  // A locally-administered (randomised) MAC is what modern phones use on Wi-Fi.
  const first = parseInt(String(mac).slice(0, 2), 16);
  return Number.isFinite(first) && (first & 2) ? 'Phone / tablet (private Wi-Fi address)' : '';
}
async function scanDevices(targets) {
  await pokeHosts(targets);
  const table = await readNeighbourTable();
  const own = new Set(lanAddresses());
  const gateways = new Set();
  for (const iface of lanInterfaceInfo()) { const parts = iface.network.split('.').map(Number); parts[3] += 1; gateways.add(parts.join('.')); }
  const fresh = [];
  for (const { ip, mac } of table) {
    if (own.has(ip) || !isPrivateIPv4(ip)) continue;
    const known = devices.get(ip);
    const device = noteDevice(ip, { mac, source: known?.source || 'arp', router: gateways.has(ip) ? true : undefined, kind: vendorGuess(mac) });
    if (device && !device.hostname) fresh.push(device);
  }
  await Promise.all(fresh.slice(0, 64).map(async d => { const name = await reverseName(d.ip); if (name) noteDevice(d.ip, { hostname: name }); }));
  return table.length;
}
function lanJoinUrls() { return lanAddresses().map(ip => `http://${ip}:${PORT}`); }
function publicDevice(d) {
  const peer = [...peers.values()].find(p => p.address === d.ip || p.ip === d.ip);
  const browser = [...browserPlayers.values()].find(b => b.ip === d.ip && Date.now() - b.lastSeen < BROWSER_TTL_MS * 3);
  return {
    ip: d.ip, mac: d.mac || '', name: browser?.name || peer?.name || d.hostname || '', kind: d.kind || '', router: !!d.router,
    stratagem: !!peer, joined: !!browser, browserId: browser?.id || '', peerId: peer?.id || '',
    lastSeen: d.lastSeen
  };
}
async function probeHost(ip) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 650);
  try {
    const response = await fetch(`http://${ip}:${PORT}/api/hello`, {
      signal: controller.signal, headers: { 'Accept': 'application/json' }, cache: 'no-store'
    });
    if (!response.ok) return false;
    const body = await response.json();
    if (!body?.self?.id || body.service !== 'stratagem-lan') return false;
    addPeer(body.self.id, body.self, ip);
    noteDevice(ip, { source: 'stratagem', hostname: body.self.name });
    return true;
  } catch (_) {
    return false;
  } finally { clearTimeout(timer); }
}
async function scanLocalNetworks() {
  if (scanRunning) return;
  scanRunning = true;
  const targets = subnetTargets();
  let cursor = 0, found = 0, seen = 0;
  try { seen = await scanDevices(targets); } catch (_) {}
  const probeList = [...new Set([...devices.keys(), ...targets])];
  targets.length = 0; targets.push(...probeList);
  // Probe known devices first (cheap), then everything else, so Stratagem peers surface quickly.
  const workers = Array.from({ length: Math.min(48, targets.length) }, async () => {
    while (cursor < targets.length) {
      const ip = targets[cursor++];
      if (await probeHost(ip)) found++;
    }
  });
  try { await Promise.all(workers); }
  finally {
    lastScanAt = Date.now();
    lastScanSummary = targets.length
      ? `Swept the subnet: ${devices.size} device(s) found on this Wi-Fi, ${found} running Stratagem.`
      : 'Automatic scan skipped: no small private IPv4 subnet detected. Use Connect by IP.';
    scanRunning = false;
  }
}
setTimeout(() => scanLocalNetworks().catch(() => {}), 900).unref();
setInterval(() => {
  broadcastPresence();
  const cutoff = Date.now() - PEER_TTL_MS;
  for (const [id, peer] of peers) if (peer.lastSeen < cutoff) peers.delete(id);
  for (const [id, player] of browserPlayers) if (player.lastSeen < Date.now() - BROWSER_TTL_MS * 3) browserPlayers.delete(id);
  for (const [ip, d] of devices) if (d.lastSeen < Date.now() - DEVICE_TTL_MS) devices.delete(ip);
  const now = Date.now();
  for (const room of Object.values(onlineRooms)) {
    if (room.status === 'active' && (room.players || []).length === 2 && room.players.every(player => now - Number(player.lastSeen || 0) > 15 * 60 * 1000)) {
      room.status = 'abandoned'; room.result = '*'; room.summary = 'Room closed after both players remained disconnected for 15 minutes.';
      addOnlineEvent(room, 'finish', { action: 'abandon', result: '*', summary: room.summary, by: 'STRATAGEM' }); persistOnline();
    }
  }
  const onlineCutoff = Date.now() - ONLINE_TTL_MS;
  for (const [token, room] of Object.entries(onlineRooms)) if (new Date(room.updatedAt || room.createdAt).getTime() < onlineCutoff && ['finished','aborted','abandoned'].includes(room.status)) delete onlineRooms[token];
}, 3000).unref();
setInterval(() => scanLocalNetworks().catch(() => {}), 18000).unref();

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 1024 * 1024) throw new Error('Request body too large');
    chunks.push(chunk);
  }
  return chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {};
}
function sendJson(res, code, data) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}
async function postToPeer(peer, route, payload) {
  const url = `http://${peer.ip}:${peer.port}${route}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1800);
  try {
    const response = await fetch(url, {
      method: 'POST', signal: controller.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    return response.ok;
  } catch (error) {
    return false;
  } finally { clearTimeout(timer); }
}


// ---------------------------------------------------------------------------
// Voice engine helpers
// ---------------------------------------------------------------------------
const VOICE_DIR = path.join(ROOT, 'voices');
const VOICE_CACHE = path.join(DATA_DIR, 'voice-cache');
const VOICE_ENGINE = String(process.env.VOICE_ENGINE || '').toLowerCase();
const VOICE_ENGINE_URL = String(process.env.VOICE_ENGINE_URL || '');
const VOICE_COMMAND = String(process.env.VOICE_COMMAND || '');
let VOICE_ARGS = [];
try { VOICE_ARGS = JSON.parse(process.env.VOICE_ARGS || '[]'); if (!Array.isArray(VOICE_ARGS)) VOICE_ARGS = []; } catch (_) { VOICE_ARGS = []; }
const VOICE_EXT = ['.mp3', '.wav', '.ogg', '.m4a'];
function voiceSample(id) {
  for (const ext of VOICE_EXT) { const f = path.join(VOICE_DIR, id + ext); if (fs.existsSync(f)) return f; }
  return '';
}
function voiceEngineReady() {
  if (VOICE_ENGINE === 'http') return !!VOICE_ENGINE_URL;
  if (VOICE_ENGINE === 'command') return !!VOICE_COMMAND;
  return VOICE_ENGINE === 'samples';
}
function voiceStatus() {
  let files = [];
  try { files = fs.readdirSync(VOICE_DIR).filter(f => VOICE_EXT.includes(path.extname(f).toLowerCase())).map(f => path.basename(f, path.extname(f)).toLowerCase()).filter(id => /^[a-z0-9_-]{2,40}$/.test(id)); } catch (_) {}
  const characters = {};
  for (const id of files) characters[id] = true;
  return { ok: true, engine: VOICE_ENGINE || 'none', ready: voiceEngineReady() && files.length > 0, engineConfigured: voiceEngineReady(), characters, count: files.length };
}
const voiceHits = new Map();
function voiceRateOk(ip) {
  const now = Date.now(), list = (voiceHits.get(ip) || []).filter(t => now - t < 10000);
  list.push(now); voiceHits.set(ip, list);
  if (voiceHits.size > 500) for (const [k, v] of voiceHits) if (!v.some(t => now - t < 10000)) voiceHits.delete(k);
  return list.length <= 12;
}
const voiceInflight = new Map();
function synthesizeVoice(characterId, text, emotion) {
  if (!voiceEngineReady()) return Promise.resolve(null);
  const sample = voiceSample(characterId);
  if (!sample) return Promise.resolve(null);
  const key = crypto.createHash('sha256').update([VOICE_ENGINE, characterId, emotion, text, String(fs.statSync(sample).mtimeMs)].join('\u0000')).digest('hex').slice(0, 40);
  if (voiceInflight.has(key)) return voiceInflight.get(key);
  const job = (async () => {
    fs.mkdirSync(VOICE_CACHE, { recursive: true });
    const cached = ['.mp3', '.wav', '.ogg'].map(e => path.join(VOICE_CACHE, key + e)).find(f => fs.existsSync(f));
    const typeOf = f => ({ '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4' }[path.extname(f).toLowerCase()] || 'application/octet-stream');
    if (cached) return { data: fs.readFileSync(cached), type: typeOf(cached) };
    if (VOICE_ENGINE === 'samples') return { data: fs.readFileSync(sample), type: typeOf(sample) };
    if (VOICE_ENGINE === 'http') {
      const transcriptFile = path.join(VOICE_DIR, characterId + '.txt');
      const referenceText = fs.existsSync(transcriptFile) ? fs.readFileSync(transcriptFile, 'utf8').slice(0, 1000) : '';
      const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), 45000);
      try {
        const response = await fetch(VOICE_ENGINE_URL, {
          method: 'POST', signal: controller.signal, headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ characterId, text, emotion, language: 'en', referenceAudioBase64: fs.readFileSync(sample).toString('base64'), referenceFormat: path.extname(sample).slice(1), referenceText })
        });
        if (!response.ok) throw new Error('engine HTTP ' + response.status);
        const type = (response.headers.get('content-type') || 'audio/mpeg').split(';')[0];
        if (!type.startsWith('audio/')) throw new Error('engine returned ' + type);
        const data = Buffer.from(await response.arrayBuffer());
        if (!data.length || data.length > 8 * 1024 * 1024) throw new Error('bad audio size');
        const ext = type.includes('wav') ? '.wav' : type.includes('ogg') ? '.ogg' : '.mp3';
        fs.writeFileSync(path.join(VOICE_CACHE, key + ext), data);
        return { data, type };
      } finally { clearTimeout(timer); }
    }
    // command engine: placeholders {ref} {text} {out} {emotion} {id}; the command must write {out}.
    const out = path.join(VOICE_CACHE, key + '.wav');
    const args = VOICE_ARGS.map(a => String(a).replace(/\{ref\}/g, sample).replace(/\{text\}/g, text).replace(/\{out\}/g, out).replace(/\{emotion\}/g, emotion).replace(/\{id\}/g, characterId));
    await new Promise((resolve, reject) => execFile(VOICE_COMMAND, args, { timeout: 60000, windowsHide: true }, err => err ? reject(err) : resolve()));
    if (!fs.existsSync(out)) throw new Error('command produced no file');
    return { data: fs.readFileSync(out), type: 'audio/wav' };
  })().finally(() => voiceInflight.delete(key));
  voiceInflight.set(key, job);
  return job;
}
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;
  try {
    if (req.method === 'GET' && pathname === '/api/state') {
      const since = Number(url.searchParams.get('since') || 0);
      const browserId = String(url.searchParams.get('browserId') || '');
      const browser = browserId ? browserPlayers.get(browserId) : null;
      if (browser) browser.lastSeen = Date.now();
      for (const match of Object.values(browserMatches)) {
        if (browserId) { const participant = (match.players || []).find(p => p.id === browserId); if (participant) participant.lastSeen = Date.now(); }
        else { const participant = (match.players || []).find(p => p.id === SERVER_ID); if (participant) participant.lastSeen = Date.now(); }
      }
      return sendJson(res, 200, {
        self: selfCard(), peers: [...peers.values()].map(({ lastSeen, ...p }) => p),
        browserPlayers: [...browserPlayers.values()].filter(p => p.id !== browserId).map(publicBrowserPlayer),
        browserMatches: Object.values(browserMatches).filter(match => match.status === 'active' && (match.players || []).some(p => browserId ? p.id === browserId : p.id === SERVER_ID)).map(match => ({ id: match.id, status: match.status, color: (match.players || []).find(p => p.id === (browserId || SERVER_ID))?.color || 'w', players: match.players, moves: match.moves || [], san: match.san || [], chat: match.chat || [], lastUpdated: match.updatedAt })),
        events: events.filter((event) => event.id > since && (!event.targetBrowserId || event.targetBrowserId === browserId) && !(event.targetServerOnly && browserId)), latestEventId: nextEventId - 1,
        lanReady: lanAddresses().length > 0,
        devices: [...devices.values()].map(publicDevice).sort((a, b) => (b.stratagem - a.stratagem) || (b.joined - a.joined) || a.ip.localeCompare(b.ip, undefined, { numeric: true })),
        joinUrls: lanJoinUrls(),
        interfaces: lanInterfaceInfo().map(({ name, address, cidr, broadcast }) => ({ name, address, cidr, broadcast })),
        discovery: { udp: true, subnetScan: true, arpSweep: true, scanning: scanRunning, lastScanAt, lastScanSummary }
      });
    }
    if (req.method === 'GET' && pathname === '/api/hello') {
      return sendJson(res, 200, { service: 'stratagem-lan', self: selfCard() });
    }
    if (req.method === 'POST' && pathname === '/api/refresh') {
      scanLocalNetworks().catch(() => {});
      broadcastPresence();
      return sendJson(res, 200, { ok: true, scanning: scanRunning, joinUrls: lanJoinUrls(), interfaces: lanInterfaceInfo().map(({ name, address, cidr }) => ({ name, address, cidr })) });
    }
    if (req.method === 'POST' && pathname === '/api/connect') {
      const body = await readJson(req);
      const ip = String(body.ip || '').trim();
      const port = Number(body.port || PORT);
      if (net.isIP(ip) !== 4 || !isPrivateIPv4(ip)) return sendJson(res, 400, { ok: false, error: 'Enter a private IPv4 address from the same local network, for example 192.168.1.24.' });
      if (!Number.isInteger(port) || port < 1 || port > 65535) return sendJson(res, 400, { ok: false, error: 'Enter a valid TCP port.' });
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2600);
      try {
        const response = await fetch(`http://${ip}:${port}/api/hello`, { signal: controller.signal, cache: 'no-store' });
        if (!response.ok) throw new Error('That address did not respond as a STRATAGEM device.');
        const body = await response.json();
        if (body.service !== 'stratagem-lan' || !body.self?.id) throw new Error('No STRATAGEM helper was found at that address.');
        addPeer(body.self.id, { ...body.self, port }, ip);
        const peer = peers.get(body.self.id);
        const { lastSeen, ...publicPeer } = peer;
        return sendJson(res, 200, { ok: true, peer: publicPeer });
      } catch (error) {
        return sendJson(res, 502, { ok: false, error: error.name === 'AbortError' ? 'Connection timed out. Check the IP, TCP port 4173, and the other laptop firewall.' : (error.message || 'Could not connect to that device.') });
      } finally { clearTimeout(timer); }
    }
    if (req.method === 'POST' && pathname === '/api/profile') {
      const body = await readJson(req);
      displayName = String(body.name || '').trim().slice(0, 32);
      if (body.characterId) displayCharacter = safeCharacterId(body.characterId);
      broadcastPresence();
      return sendJson(res, 200, { ok: true, self: selfCard() });
    }
    if (req.method === 'POST' && pathname === '/api/challenge') {
      const body = await readJson(req);
      const peer = peers.get(String(body.peerId || ''));
      if (!peer) return sendJson(res, 404, { ok: false, error: 'That player is no longer visible on the network.' });
      const challengeId = crypto.randomUUID();
      const from = await selfCardForRemote(peer.ip);
      const ok = await postToPeer(peer, '/api/incoming/challenge', {
        challengeId, from, description: String(body.description || 'A friendly chess challenge').slice(0, 180)
      });
      if (!ok) return sendJson(res, 502, { ok: false, error: 'Could not reach that device. Check that both devices are on the same private Wi-Fi, the other helper is running, and its TCP 4173 port is allowed through the firewall. Guest Wi-Fi client isolation can block device-to-device traffic.' });
      pushEvent('challenge-sent', { challengeId, peer });
      return sendJson(res, 200, { ok: true, challengeId });
    }
    if (req.method === 'POST' && pathname === '/api/incoming/challenge') {
      const body = await readJson(req);
      if (!body.challengeId || !body.from?.id || !body.from?.ip) return sendJson(res, 400, { ok: false });
      incomingChallenges.set(String(body.challengeId), { from: body.from, description: String(body.description || 'Chess challenge'), at: Date.now() });
      pushEvent('challenge', { challengeId: String(body.challengeId), from: body.from, description: String(body.description || 'Chess challenge') });
      return sendJson(res, 200, { ok: true });
    }
    if (req.method === 'POST' && pathname === '/api/respond') {
      const body = await readJson(req);
      const challenge = incomingChallenges.get(String(body.challengeId || ''));
      if (!challenge) return sendJson(res, 404, { ok: false, error: 'This challenge has expired.' });
      incomingChallenges.delete(String(body.challengeId));
      const accepted = body.accepted === true;
      const myCard = await selfCardForRemote(challenge.from.ip);
      const peer = { id: challenge.from.id, name: challenge.from.name, hostname: challenge.from.hostname, ip: challenge.from.ip, port: challenge.from.port, characterId: safeCharacterId(challenge.from.characterId) };
      const payload = { challengeId: String(body.challengeId), status: accepted ? 'accepted' : 'declined', peer: myCard };
      const delivered = await postToPeer(challenge.from, '/api/incoming/response', payload);
      if (!delivered) return sendJson(res, 502, { ok: false, error: 'Your response could not reach the challenger. Allow inbound TCP 4173 on both laptops and make sure the Wi-Fi router permits device-to-device connections.' });
      if (accepted) pushEvent('match-ready', { matchId: String(body.challengeId), peer, color: 'b' });
      else pushEvent('challenge-result', { challengeId: String(body.challengeId), status: 'declined', peer });
      return sendJson(res, 200, { ok: true, delivered: true });
    }
    if (req.method === 'POST' && pathname === '/api/incoming/response') {
      const body = await readJson(req);
      if (body.status === 'accepted') pushEvent('match-ready', { matchId: String(body.challengeId), peer: body.peer, color: 'w' });
      else pushEvent('challenge-result', { challengeId: String(body.challengeId), status: 'declined', peer: body.peer });
      return sendJson(res, 200, { ok: true });
    }
    if (req.method === 'POST' && pathname === '/api/match/move') {
      const body = await readJson(req);
      const peer = body.peer;
      if (!peer?.ip || !peer?.port || !body.matchId || !body.move) return sendJson(res, 400, { ok: false, error: 'Missing match details.' });
      const delivered = await postToPeer(peer, '/api/incoming/move', {
        matchId: body.matchId, move: body.move, by: await selfCardForRemote(peer.ip)
      });
      return sendJson(res, delivered ? 200 : 502, { ok: delivered, error: delivered ? undefined : 'Move could not be delivered. The other device may have disconnected.' });
    }
    if (req.method === 'POST' && pathname === '/api/incoming/move') {
      const body = await readJson(req);
      if (body.matchId && body.move) pushEvent('match-move', { matchId: body.matchId, move: body.move, by: body.by });
      return sendJson(res, 200, { ok: true });
    }
    if (req.method === 'POST' && pathname === '/api/match/finish') {
      const body = await readJson(req);
      if (body.peer?.ip && body.peer?.port) {
        await postToPeer(body.peer, '/api/incoming/finish', { matchId: body.matchId, result: body.result, action: body.action || 'finish', summary: body.summary || 'Match ended', by: await selfCardForRemote(body.peer.ip) });
      }
      return sendJson(res, 200, { ok: true });
    }
    if (req.method === 'POST' && pathname === '/api/incoming/finish') {
      const body = await readJson(req);
      pushEvent('match-finish', body);
      return sendJson(res, 200, { ok: true });
    }
    // Mobile browsers are first-class LAN participants. The phone opens the
    // STRATAGEM page served by a laptop, registers a stable browser id, and
    // receives invitations/moves through the same polling channel.
    if (req.method === 'POST' && pathname === '/api/browser/register') {
      const body = await readJson(req);
      const id = String(body.id || '').slice(0, 80);
      if (!/^[a-zA-Z0-9_-]{8,80}$/.test(id)) return sendJson(res, 400, { ok: false, error: 'Invalid browser player id.' });
      const player = { id, name: String(body.name || 'Mobile guest').trim().slice(0, 32) || 'Mobile guest', device: String(body.device || 'Mobile browser').slice(0, 60), characterId: safeCharacterId(body.characterId), ip: cleanIp(req.socket.remoteAddress), lastSeen: Date.now() };
      browserPlayers.set(id, player);
      if (player.ip) noteDevice(player.ip, { source: 'browser', browser: true, hostname: player.name });
      pushEvent('browser-player-joined', { player: publicBrowserPlayer(player) });
      return sendJson(res, 200, { ok: true, player: publicBrowserPlayer(player), host: selfCard() });
    }
    if (req.method === 'POST' && pathname === '/api/browser/heartbeat') {
      const body = await readJson(req); const player = browserPlayers.get(String(body.id || ''));
      if (player) player.lastSeen = Date.now();
      for (const match of Object.values(browserMatches)) { const participant = (match.players || []).find(p => p.id === String(body.id || '')); if (participant) participant.lastSeen = Date.now(); }
      return sendJson(res, 200, { ok: !!player, at: Date.now() });
    }
    if (req.method === 'POST' && pathname === '/api/browser/challenge') {
      const body = await readJson(req); const targetId = String(body.browserId || '');
      const target = browserPlayers.get(targetId);
      if (!target || Date.now() - target.lastSeen > BROWSER_TTL_MS) return sendJson(res, 404, { ok: false, error: 'That mobile player is no longer connected.' });
      const challengeId = crypto.randomUUID();
      browserChallenges.set(challengeId, { targetId, from: { id: SERVER_ID, name: safeName(), device: HOSTNAME, characterId: displayCharacter }, description: String(body.description || 'A chess challenge').slice(0, 180), createdAt: Date.now() });
      pushEvent('browser-challenge', { targetBrowserId: targetId, challengeId, from: { id: SERVER_ID, name: safeName(), device: HOSTNAME, characterId: displayCharacter }, description: String(body.description || 'A chess challenge').slice(0, 180) });
      return sendJson(res, 200, { ok: true, challengeId });
    }
    if (req.method === 'POST' && pathname === '/api/browser/respond') {
      const body = await readJson(req); const browserId = String(body.browserId || '');
      const challenge = browserChallenges.get(String(body.challengeId || ''));
      if (!challenge || challenge.targetId !== browserId) return sendJson(res, 404, { ok: false, error: 'This invitation has expired.' });
      browserChallenges.delete(String(body.challengeId));
      if (body.accepted !== true) { pushEvent('browser-challenge-result', { status: 'declined', targetServerOnly: true, browserId, challengeId: body.challengeId, player: publicBrowserPlayer(browserPlayers.get(browserId) || { id: browserId, name: 'Mobile player', device: 'Mobile browser', lastSeen: Date.now() }) }); return sendJson(res, 200, { ok: true }); }
      const id = String(body.challengeId);
      const player = browserPlayers.get(browserId);
      const match = { id, kind: 'browser-lan', status: 'active', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), players: [{ id: SERVER_ID, name: safeName(), color: 'w', characterId: displayCharacter, lastSeen: Date.now() }, { id: browserId, name: player?.name || 'Mobile player', color: 'b', characterId: player?.characterId || 'ayanokoji', lastSeen: Date.now() }], moves: [], san: [], chat: [], nextEventId: 1, events: [] };
      browserMatches[id] = match; persistBrowserMatches();
      pushEvent('browser-match-ready', { targetServerOnly: true, matchId: id, color: 'w', peer: { id: browserId, name: player?.name || 'Mobile player', device: player?.device || 'Mobile browser', characterId: player?.characterId || 'ayanokoji' } });
      pushEvent('browser-match-ready', { targetBrowserId: browserId, matchId: id, color: 'b', peer: { id: SERVER_ID, name: safeName(), device: HOSTNAME, characterId: displayCharacter } });
      return sendJson(res, 200, { ok: true, matchId: id });
    }
    if (req.method === 'POST' && pathname === '/api/browser/challenge-desktop') {
      const body = await readJson(req); const browserId = String(body.browserId || '');
      const player = browserPlayers.get(browserId);
      if (!player) return sendJson(res, 404, { ok: false, error: 'Register this browser before challenging.' });
      const challengeId = crypto.randomUUID();
      browserChallenges.set(challengeId, { targetId: SERVER_ID, initiatorId: browserId, from: { id: browserId, name: player.name, device: player.device, characterId: player.characterId || 'ayanokoji' }, description: String(body.description || 'A mobile chess challenge').slice(0, 180), createdAt: Date.now() });
      pushEvent('browser-incoming-desktop-challenge', { targetServerOnly: true, challengeId, from: { id: browserId, name: player.name, device: player.device, characterId: player.characterId || 'ayanokoji' }, description: String(body.description || 'A mobile chess challenge').slice(0, 180) });
      pushEvent('browser-challenge-sent', { targetBrowserId: browserId, challengeId });
      return sendJson(res, 200, { ok: true, challengeId });
    }
    if (req.method === 'POST' && pathname === '/api/browser/desktop-respond') {
      const body = await readJson(req); const challengeId = String(body.challengeId || '');
      const challenge = browserChallenges.get(challengeId);
      if (!challenge || challenge.targetId !== SERVER_ID) return sendJson(res, 404, { ok: false, error: 'This mobile challenge has expired.' });
      browserChallenges.delete(challengeId);
      if (body.accepted !== true) {
        pushEvent('browser-challenge-result', { targetBrowserId: challenge.initiatorId, challengeId, status: 'declined' });
        return sendJson(res, 200, { ok: true });
      }
      const id = challengeId; const player = browserPlayers.get(challenge.initiatorId);
      const match = { id, kind: 'browser-lan', status: 'active', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), players: [{ id: challenge.initiatorId, name: player?.name || challenge.from.name, color: 'w', characterId: player?.characterId || challenge.from.characterId || 'ayanokoji', lastSeen: Date.now() }, { id: SERVER_ID, name: safeName(), color: 'b', characterId: displayCharacter, lastSeen: Date.now() }], moves: [], san: [], chat: [], nextEventId: 1, events: [] };
      browserMatches[id] = match; persistBrowserMatches();
      pushEvent('browser-match-ready', { targetServerOnly: true, matchId: id, color: 'b', peer: { id: challenge.initiatorId, name: player?.name || challenge.from.name, device: player?.device || 'Mobile browser', characterId: player?.characterId || 'ayanokoji' } });
      pushEvent('browser-match-ready', { targetBrowserId: challenge.initiatorId, matchId: id, color: 'w', peer: { id: SERVER_ID, name: safeName(), device: HOSTNAME, characterId: displayCharacter } });
      return sendJson(res, 200, { ok: true, matchId: id });
    }
    if (req.method === 'POST' && pathname === '/api/browser/move') {
      const body = await readJson(req); const match = browserMatches[String(body.matchId || '')];
      if (!match || match.status !== 'active') return sendJson(res, 404, { ok: false, error: 'This match is no longer active.' });
      const player = (match.players || []).find(p => p.id === String(body.browserId || ''));
      if (!player) return sendJson(res, 403, { ok: false, error: 'This browser is not a participant in this match.' });
      const move = body.move || {}; const ply = (match.moves || []).length + 1;
      if (player.color !== (ply % 2 ? 'w' : 'b')) return sendJson(res, 409, { ok: false, error: 'It is the other player’s turn.' });
      if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/i.test(String(move.uci || ''))) return sendJson(res, 400, { ok: false, error: 'Invalid move notation.' });
      match.moves.push(String(move.uci)); match.san.push(String(move.san || move.uci).slice(0, 20)); match.updatedAt = new Date().toISOString();
      const recipient = match.players.find(p => p.id !== player.id);
      if (recipient.id === SERVER_ID) pushEvent('browser-match-move', { targetServerOnly: true, matchId: match.id, move: { uci: move.uci, san: move.san }, history: match.moves, sanHistory: match.san });
      else pushEvent('browser-match-move', { targetBrowserId: recipient.id, matchId: match.id, move: { uci: move.uci, san: move.san }, history: match.moves, sanHistory: match.san });
      persistBrowserMatches(); return sendJson(res, 200, { ok: true, moves: match.moves.length });
    }
    if (req.method === 'POST' && pathname === '/api/match/browser-move') {
      const body = await readJson(req); const match = browserMatches[String(body.matchId || '')];
      if (!match || match.status !== 'active' || !match.players.some(p => p.id === SERVER_ID)) return sendJson(res, 404, { ok: false, error: 'Browser match unavailable.' });
      const player = match.players.find(p => p.id === SERVER_ID); const move = body.move || {}; const ply = (match.moves || []).length + 1;
      if (player.color !== (ply % 2 ? 'w' : 'b')) return sendJson(res, 409, { ok: false, error: 'It is the other player’s turn.' });
      if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/i.test(String(move.uci || ''))) return sendJson(res, 400, { ok: false, error: 'Invalid move notation.' });
      match.moves.push(String(move.uci)); match.san.push(String(move.san || move.uci).slice(0, 20)); match.updatedAt = new Date().toISOString();
      const recipient = match.players.find(p => p.id !== SERVER_ID);
      pushEvent('browser-match-move', { targetBrowserId: recipient.id, matchId: match.id, move: { uci: move.uci, san: move.san }, history: match.moves, sanHistory: match.san });
      persistBrowserMatches(); return sendJson(res, 200, { ok: true });
    }
    if (req.method === 'POST' && pathname === '/api/browser/chat') {
      const body = await readJson(req); const match = browserMatches[String(body.matchId || '')];
      if (!match || match.status !== 'active') return sendJson(res, 404, { ok: false, error: 'The game chat has closed.' });
      const player = match.players.find(p => p.id === String(body.browserId || ''));
      if (!player) return sendJson(res, 403, { ok: false, error: 'Not a participant.' });
      const message = { id: crypto.randomUUID(), name: player.name, color: player.color, characterId: player.characterId || 'ayanokoji', text: String(body.text || '').trim().slice(0, 500), at: Date.now() };
      if (!message.text) return sendJson(res, 400, { ok: false, error: 'Write a message first.' });
      match.chat.push(message); if (match.chat.length > 120) match.chat.shift();
      const other = match.players.find(p => p.id !== player.id);
      if (other.id === SERVER_ID) pushEvent('browser-chat', { targetServerOnly: true, matchId: match.id, message });
      else pushEvent('browser-chat', { targetBrowserId: other.id, matchId: match.id, message });
      persistBrowserMatches(); return sendJson(res, 200, { ok: true, message });
    }
    if (req.method === 'POST' && pathname === '/api/match/browser-chat') {
      const body = await readJson(req); const match = browserMatches[String(body.matchId || '')];
      if (!match || match.status !== 'active' || !match.players.some(p => p.id === SERVER_ID)) return sendJson(res, 404, { ok: false, error: 'The game chat has closed.' });
      const player = match.players.find(p => p.id === SERVER_ID); const text = String(body.text || '').trim().slice(0, 500);
      if (!text) return sendJson(res, 400, { ok: false, error: 'Write a message first.' });
      const message = { id: crypto.randomUUID(), name: player.name, color: player.color, characterId: player.characterId || 'ayanokoji', text, at: Date.now() };
      match.chat.push(message); if (match.chat.length > 120) match.chat.shift();
      const other = match.players.find(p => p.id !== SERVER_ID);
      pushEvent('browser-chat', { targetBrowserId: other.id, matchId: match.id, message });
      persistBrowserMatches(); return sendJson(res, 200, { ok: true, message });
    }
    if (req.method === 'POST' && pathname === '/api/browser/finish') {
      const body = await readJson(req); const match = browserMatches[String(body.matchId || '')];
      if (!match || !match.players.some(p => p.id === String(body.browserId || ''))) return sendJson(res, 404, { ok: false, error: 'Match not found.' });
      match.status = body.action === 'abort' ? 'aborted' : body.action === 'abandon' ? 'abandoned' : 'finished';
      match.result = String(body.result || '*'); match.summary = String(body.summary || body.action || 'Match ended'); match.updatedAt = new Date().toISOString();
      pushEvent('browser-match-finish', { targetServerOnly: true, matchId: match.id, status: match.status, result: match.result, summary: match.summary, action: body.action || 'finish' });
      persistBrowserMatches(); return sendJson(res, 200, { ok: true });
    }
    if (req.method === 'POST' && pathname === '/api/match/browser-finish') {
      const body = await readJson(req); const match = browserMatches[String(body.matchId || '')];
      if (!match || !match.players.some(p => p.id === SERVER_ID)) return sendJson(res, 404, { ok: false, error: 'Match not found.' });
      match.status = body.action === 'abort' ? 'aborted' : body.action === 'abandon' ? 'abandoned' : 'finished';
      match.result = String(body.result || '*'); match.summary = String(body.summary || body.action || 'Match ended'); match.updatedAt = new Date().toISOString();
      const other = match.players.find(p => p.id !== SERVER_ID);
      pushEvent('browser-match-finish', { targetBrowserId: other.id, matchId: match.id, status: match.status, result: match.result, summary: match.summary, action: body.action || 'finish' });
      persistBrowserMatches(); return sendJson(res, 200, { ok: true });
    }

    // Public internet matches. Deploy this same Node service behind HTTPS and
    // set PUBLIC_BASE_URL to make these invite links reachable from anywhere.
    if (req.method === 'POST' && pathname === '/api/online/create') {
      const body = await readJson(req); const playerId = String(body.playerId || '').slice(0, 80);
      if (!/^[a-zA-Z0-9_-]{8,80}$/.test(playerId)) return sendJson(res, 400, { ok: false, error: 'A browser player id is required.' });
      const token = crypto.randomBytes(18).toString('hex');
      const room = { token, status: 'waiting', description: String(body.description || 'Chess match invitation').slice(0, 180), createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), players: [{ id: playerId, name: String(body.name || 'Guest player').slice(0, 32), color: 'w', characterId: safeCharacterId(body.characterId || displayCharacter), lastSeen: Date.now() }], moves: [], san: [], chat: [], events: [], nextEventId: 1, result: '*', summary: '' };
      onlineRooms[token] = room; persistOnline();
      const base = FRONTEND_PUBLIC_URL || `${req.headers['x-forwarded-proto'] || 'http'}://${req.headers.host || `localhost:${PORT}`}`;
      const inviteUrl = `${base}/join/${token}`;
      return sendJson(res, 200, { ok: true, token, inviteUrl, publicReady: !!FRONTEND_PUBLIC_URL, room: onlinePublicRoom(room) });
    }
    if (req.method === 'POST' && pathname === '/api/online/join') {
      const body = await readJson(req); const token = String(body.token || ''); const playerId = String(body.playerId || '').slice(0, 80);
      if (!validToken(token) || !/^[a-zA-Z0-9_-]{8,80}$/.test(playerId)) return sendJson(res, 400, { ok: false, error: 'Invalid invite or player identity.' });
      const room = onlineRoomByToken(token); if (!room) return sendJson(res, 404, { ok: false, error: 'This invite link has expired or does not exist.' });
      if (['finished','aborted','abandoned'].includes(room.status)) return sendJson(res, 410, { ok: false, error: 'This match has already ended.' });
      let player = onlinePlayer(room, playerId);
      if (!player) {
        if (room.players.length >= 2) return sendJson(res, 409, { ok: false, error: 'Both player seats are already occupied.' });
        player = { id: playerId, name: String(body.name || 'Guest player').slice(0, 32), color: 'b', characterId: safeCharacterId(body.characterId), lastSeen: Date.now() };
        room.players.push(player); room.status = 'active'; addOnlineEvent(room, 'player-joined', { player: { id: player.id, name: player.name, color: player.color, characterId: player.characterId || 'ayanokoji' } });
      } else { player.name = String(body.name || player.name).slice(0, 32); if (body.characterId) player.characterId = safeCharacterId(body.characterId); player.lastSeen = Date.now(); }
      room.updatedAt = new Date().toISOString(); persistOnline();
      return sendJson(res, 200, { ok: true, color: player.color, room: onlinePublicRoom(room), playerId });
    }
    if (req.method === 'GET' && pathname === '/api/online/state') {
      const token = String(url.searchParams.get('token') || ''); const playerId = String(url.searchParams.get('playerId') || ''); const since = Number(url.searchParams.get('since') || 0);
      const room = onlineRoomByToken(token); if (!room) return sendJson(res, 404, { ok: false, error: 'Match room not found.' });
      const player = onlinePlayer(room, playerId); if (!player) return sendJson(res, 403, { ok: false, error: 'You are not a player in this match.' });
      player.lastSeen = Date.now(); room.updatedAt = new Date().toISOString();
      const snapshot = onlinePublicRoom(room);
      return sendJson(res, 200, { ok: true, room: snapshot, events: (room.events || []).filter(event => event.id > since), latestEventId: (room.nextEventId || 1) - 1, connected: room.players.map(p => ({ id: p.id, name: p.name, online: Date.now() - p.lastSeen < BROWSER_TTL_MS })) });
    }
    if (req.method === 'POST' && pathname === '/api/online/move') {
      const body = await readJson(req); const room = onlineRoomByToken(String(body.token || ''));
      if (!room || room.status !== 'active') return sendJson(res, 404, { ok: false, error: 'The online match is not active.' });
      const player = onlinePlayer(room, String(body.playerId || '')); if (!player) return sendJson(res, 403, { ok: false, error: 'Not a player in this match.' });
      const move = body.move || {}; const ply = (room.moves || []).length + 1;
      if (player.color !== (ply % 2 ? 'w' : 'b')) return sendJson(res, 409, { ok: false, error: 'It is the other player’s turn.' });
      if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/i.test(String(move.uci || ''))) return sendJson(res, 400, { ok: false, error: 'Invalid move notation.' });
      room.moves.push(String(move.uci)); room.san.push(String(move.san || move.uci).slice(0, 20));
      addOnlineEvent(room, 'move', { playerId: player.id, move: { uci: move.uci, san: move.san }, ply });
      persistOnline(); return sendJson(res, 200, { ok: true, ply });
    }
    if (req.method === 'POST' && pathname === '/api/online/sync') {
      const body = await readJson(req); const room = onlineRoomByToken(String(body.token || ''));
      if (!room || room.status !== 'active') return sendJson(res, 404, { ok: false, error: 'The online match is not active.' });
      const player = onlinePlayer(room, String(body.playerId || '')); if (!player) return sendJson(res, 403, { ok: false, error: 'Not a player in this match.' });
      const incoming = Array.isArray(body.moves) ? body.moves.slice(0, 600) : [];
      const common = room.moves.every((move, index) => incoming[index] === move);
      const incomingPrefix = incoming.every((move, index) => room.moves[index] === move);
      if (common && incoming.length > room.moves.length && incoming.length - room.moves.length <= 1 && player.color === (room.moves.length % 2 ? 'b' : 'w')) {
        room.moves = incoming; room.san = Array.isArray(body.san) ? body.san.slice(0, incoming.length) : room.san;
        addOnlineEvent(room, 'sync', { playerId: player.id, moves: room.moves.length }); persistOnline();
      }
      return sendJson(res, 200, { ok: true, room: onlinePublicRoom(room), synchronized: incomingPrefix });
    }
    if (req.method === 'POST' && pathname === '/api/online/chat') {
      const body = await readJson(req); const room = onlineRoomByToken(String(body.token || ''));
      if (!room || room.status !== 'active') return sendJson(res, 404, { ok: false, error: 'The game chat is closed.' });
      const player = onlinePlayer(room, String(body.playerId || '')); if (!player) return sendJson(res, 403, { ok: false, error: 'Not a player in this match.' });
      const text = String(body.text || '').trim().slice(0, 500); if (!text) return sendJson(res, 400, { ok: false, error: 'Write a message first.' });
      const message = { id: crypto.randomUUID(), playerId: player.id, name: player.name, color: player.color, characterId: player.characterId || 'ayanokoji', text, at: Date.now() };
      room.chat.push(message); if (room.chat.length > 120) room.chat.shift(); addOnlineEvent(room, 'chat', { message }); persistOnline();
      return sendJson(res, 200, { ok: true, message });
    }
    if (req.method === 'POST' && pathname === '/api/online/finish') {
      const body = await readJson(req); const room = onlineRoomByToken(String(body.token || ''));
      if (!room) return sendJson(res, 404, { ok: false, error: 'Match room not found.' });
      const player = onlinePlayer(room, String(body.playerId || '')); if (!player) return sendJson(res, 403, { ok: false, error: 'Not a player in this match.' });
      const action = ['resign','abort','abandon','finish'].includes(body.action) ? body.action : 'finish';
      room.status = action === 'abort' ? 'aborted' : action === 'abandon' ? 'abandoned' : 'finished';
      room.result = String(body.result || '*'); room.summary = String(body.summary || action); addOnlineEvent(room, 'finish', { action, result: room.result, summary: room.summary, by: player.name }); persistOnline();
      return sendJson(res, 200, { ok: true, room: onlinePublicRoom(room) });
    }

    if (req.method === 'POST' && pathname === '/api/match/chat') {
      const body = await readJson(req); if (!body.peer?.ip || !body.matchId) return sendJson(res, 400, { ok: false, error: 'Missing match details.' });
      const text = String(body.text || '').trim().slice(0, 500); if (!text) return sendJson(res, 400, { ok: false, error: 'Write a message first.' });
      const message = { id: crypto.randomUUID(), name: safeName(), characterId: displayCharacter, text, at: Date.now() };
      const delivered = await postToPeer(body.peer, '/api/incoming/chat', { matchId: body.matchId, message });
      return sendJson(res, delivered ? 200 : 502, { ok: delivered, message, error: delivered ? undefined : 'The other player is disconnected. The message will not be delivered until reconnected.' });
    }
    if (req.method === 'POST' && pathname === '/api/incoming/chat') {
      const body = await readJson(req); if (body.matchId && body.message) pushEvent('match-chat', body); return sendJson(res, 200, { ok: true });
    }
    if (req.method === 'POST' && pathname === '/api/match/sync') {
      const body = await readJson(req); if (!body.peer?.ip || !body.matchId) return sendJson(res, 400, { ok: false, error: 'Missing match details.' });
      const delivered = await postToPeer(body.peer, '/api/incoming/sync', { matchId: body.matchId, history: body.history || [], san: body.san || [], ratings: body.ratings || [], players: body.players || {} });
      return sendJson(res, delivered ? 200 : 502, { ok: delivered, error: delivered ? undefined : 'Opponent is not reachable yet.' });
    }
    if (req.method === 'POST' && pathname === '/api/incoming/sync') {
      const body = await readJson(req); if (body.matchId && Array.isArray(body.history)) pushEvent('match-sync', body); return sendJson(res, 200, { ok: true });
    }
    if (req.method === 'POST' && pathname === '/api/match/heartbeat') {
      const body = await readJson(req); if (!body.peer?.ip || !body.matchId) return sendJson(res, 400, { ok: false });
      const delivered = await postToPeer(body.peer, '/api/incoming/heartbeat', { matchId: body.matchId, at: Date.now() });
      return sendJson(res, delivered ? 200 : 503, { ok: delivered });
    }
    if (req.method === 'POST' && pathname === '/api/incoming/heartbeat') {
      const body = await readJson(req); if (body.matchId) pushEvent('match-presence', { matchId: body.matchId, online: true, at: Date.now() }); return sendJson(res, 200, { ok: true });
    }


    // ---- Character voice engine -------------------------------------------
    // Drop reference recordings in ./voices as <characterId>.mp3 (see VOICE_FILES.md).
    // Configure ONE engine with environment variables:
    //   VOICE_ENGINE=http     VOICE_ENGINE_URL=http://127.0.0.1:8020/tts      (POST JSON, returns audio)
    //   VOICE_ENGINE=command  VOICE_COMMAND=/path/to/tts  VOICE_ARGS='["--ref","{ref}","--text","{text}","--out","{out}"]'
    //   VOICE_ENGINE=samples  (no cloning: plays <characterId>.mp3 as is)
    if (req.method === 'GET' && pathname === '/api/voice/status') {
      return sendJson(res, 200, voiceStatus());
    }
    if (req.method === 'POST' && pathname === '/api/voice/speak') {
      if (!voiceRateOk(req.socket.remoteAddress)) return sendJson(res, 429, { ok: false, error: 'Too many voice requests.' });
      const body = await readJson(req);
      const characterId = String(body.characterId || '').toLowerCase();
      if (!/^[a-z0-9_-]{2,40}$/.test(characterId)) return sendJson(res, 400, { ok: false, error: 'Invalid character id.' });
      const text = String(body.text || '').replace(/\s+/g, ' ').trim().slice(0, 460);
      if (!text) return sendJson(res, 400, { ok: false, error: 'No text.' });
      const emotion = String(body.emotion || 'neutral').toLowerCase().replace(/[^a-z_]/g, '').slice(0, 24) || 'neutral';
      try {
        const audio = await synthesizeVoice(characterId, text, emotion);
        if (!audio) return sendJson(res, 404, { ok: false, error: 'No voice available for this character.' });
        res.writeHead(200, { 'Content-Type': audio.type, 'Content-Length': audio.data.length, 'Cache-Control': 'private, max-age=3600' });
        return res.end(audio.data);
      } catch (error) {
        console.error('[voice]', error.message);
        return sendJson(res, 502, { ok: false, error: 'Voice engine failed.' });
      }
    }

    if (req.method === 'GET' && pathname === '/api/health') return sendJson(res, 200, { ok: true, name: safeName(), onlineInvites: true, publicBaseUrlConfigured: !!FRONTEND_PUBLIC_URL });

    // Static app — the playable client is intentionally a single self-contained HTML file.
    const requested = pathname === '/' || /^\/join\/[a-f0-9-]{20,80}$/i.test(pathname) ? '/index.html' : decodeURIComponent(pathname);
    const filePath = path.resolve(ROOT, `.${requested}`);
    const relative = path.relative(ROOT, filePath).split(path.sep);
    // Never serve the server source, runtime data (room tokens), voice samples or dotfiles.
    if (relative.some(part => part.startsWith('.')) || ['data', 'voices', 'node_modules'].includes(relative[0]) || /^server\.js$/i.test(relative.join('/')) || /\.(json|mp3|wav|ogg|txt|md|log)$/i.test(filePath) && !relative[0].startsWith('assets'))
      return sendJson(res, 404, { error: 'Not found' });
    if (!filePath.startsWith(ROOT + path.sep) && filePath !== path.join(ROOT, 'index.html')) return sendJson(res, 403, { error: 'Forbidden' });
    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) return sendJson(res, 404, { error: 'Not found' });
    const ext = path.extname(filePath).toLowerCase();
    const types = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.woff2': 'font/woff2', '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml' };
    res.writeHead(200, { 'Content-Type': types[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(filePath).pipe(res);
  } catch (error) {
    console.error('[request]', error.message);
    if (!res.headersSent) sendJson(res, 400, { ok: false, error: error.message || 'Request failed' });
    else res.end();
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log('\n  STRATAGEM CHESS · LAN bridge ready');
  console.log('  -----------------------------------');
  console.log(`  This laptop:  http://localhost:${PORT}`);
  for (const ip of lanAddresses()) console.log(`  Same Wi-Fi:   http://${ip}:${PORT}`);
  { const v = voiceStatus(); console.log(`  Voices:       ${v.count} sample(s) in ./voices · engine: ${v.engine}${v.engineConfigured ? '' : ' (set VOICE_ENGINE to enable; browser voices are the fallback)'}`); }
  console.log(`  Discovery:    UDP ${DISCOVERY_PORT} + multicast + TCP subnet fallback`);
  console.log('  Mobile browsers can join via this laptop LAN URL.');
  console.log(`  Internet invite base: ${FRONTEND_PUBLIC_URL || 'not configured (set PUBLIC_BASE_URL on a public HTTPS host)'}`);
  console.log('  Both laptops should join the same existing router Wi-Fi; this app does not create a hotspot.');
  console.log('  Keep this terminal open while playing.\n');
});

function shutdown() {
  try { udp.close(); } catch (_) {}
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 800).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
