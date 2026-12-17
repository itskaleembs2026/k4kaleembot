/**
 * 👑 WHATSAPP SUPER BOT PRO - ULTRA SLIM & FAST EDITION
 * 👤 Owner: Kaleem Khan (923267004137)
 * ⚡ 0ms Latency | Instant Response | Strict Owner Security
 * 🗑️ Recovery & Media: .deleterecovery, .view
 * ⚙️ System: .react, .ping, .menu
 */

import makeWASocket, {
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  fetchLatestWaWebVersion,
  downloadContentFromMessage,
  downloadMediaMessage
} from '@whiskeysockets/baileys';
import pino from 'pino';
import QRCode from 'qrcode';
import qrcodeTerminal from 'qrcode-terminal';
import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { config } from './config.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ---------------- 🔒 SINGLE-INSTANCE PROCESS GUARD ----------------
const LOCK_FILE = path.resolve(__dirname, 'bot.lock');
function enforceSingleInstance() {
  try {
    if (fs.existsSync(LOCK_FILE)) {
      const prevPid = parseInt(fs.readFileSync(LOCK_FILE, 'utf8').trim(), 10);
      if (prevPid && prevPid !== process.pid) {
        try {
          process.kill(prevPid, 'SIGKILL');
          console.log(`🔒 Terminated previous orphaned bot process (PID: ${prevPid})`);
        } catch (e) {}
      }
    }
    fs.writeFileSync(LOCK_FILE, String(process.pid), 'utf8');
  } catch (err) {}
}
enforceSingleInstance();

process.on('SIGTERM', () => {
  console.log('🛑 [SIGTERM] Closing WhatsApp connection gracefully...');
  try { sock?.ws?.close(); } catch (e) {}
  process.exit(0);
});
process.on('SIGINT', () => {
  console.log('🛑 [SIGINT] Closing WhatsApp connection gracefully...');
  try { sock?.ws?.close(); } catch (e) {}
  process.exit(0);
});
process.on('exit', () => {
  try { if (fs.existsSync(LOCK_FILE)) fs.unlinkSync(LOCK_FILE); } catch (e) {}
});

process.on('uncaughtException', (err) => {
  console.error('⚠️ [PROCESS ERROR] Uncaught Exception:', err?.message || err);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('⚠️ [PROCESS ERROR] Unhandled Rejection:', reason?.message || reason);
});

// ---------------- GLOBAL SETTINGS & PERSISTENCE ----------------
const SETTINGS_FILE = path.resolve(__dirname, 'settings.json');

function loadPersistentSettings() {
  try {
    if (fs.existsSync(SETTINGS_FILE)) {
      const data = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'));
      if (typeof data.autoReact === 'boolean') config.autoReact = data.autoReact;
      if (typeof data.reactInGroups === 'boolean') config.reactInGroups = data.reactInGroups;
      if (typeof data.reactInPrivate === 'boolean') config.reactInPrivate = data.reactInPrivate;
      if (typeof data.reactToOwnMessages === 'boolean') config.reactToOwnMessages = data.reactToOwnMessages;
      if (typeof data.antiDeleteAuto === 'boolean') config.antiDeleteAuto = data.antiDeleteAuto;
      if (typeof data.antiEdit === 'boolean') config.antiEdit = data.antiEdit;
      if (typeof data.viewOnceAuto === 'boolean') config.viewOnceAuto = data.viewOnceAuto;
      if (typeof data.ghostPrivacy === 'boolean') config.ghostPrivacy = data.ghostPrivacy;
      if (typeof data.stealthMode === 'boolean') config.stealthMode = data.stealthMode;
      if (typeof data.alwaysOnline === 'boolean') config.alwaysOnline = data.alwaysOnline;
      if (typeof data.antiCall === 'boolean') config.antiCall = data.antiCall;
      if (typeof data.triggersEnabled === 'boolean') config.triggersEnabled = data.triggersEnabled;
      if (typeof data.ownerOnlyCommands === 'boolean') config.ownerOnlyCommands = data.ownerOnlyCommands;
      console.log('💾 Loaded saved settings from settings.json (React:', config.autoReact, '| Anti-Delete Auto:', config.antiDeleteAuto, '| View-Once Auto:', config.viewOnceAuto, ')');
    }
  } catch (err) {
    console.error('Error loading settings.json:', err.message);
  }
}

function savePersistentSettings() {
  try {
    const toSave = {
      autoReact: config.autoReact,
      reactInGroups: config.reactInGroups ?? true,
      reactInPrivate: config.reactInPrivate ?? true,
      reactToOwnMessages: config.reactToOwnMessages ?? false,
      antiDeleteAuto: config.antiDeleteAuto ?? false,
      antiEdit: config.antiEdit ?? true,
      viewOnceAuto: config.viewOnceAuto ?? true,
      ghostPrivacy: config.ghostPrivacy ?? true,
      stealthMode: config.stealthMode ?? false,
      alwaysOnline: config.alwaysOnline ?? true,
      antiCall: config.antiCall ?? true,
      triggersEnabled: config.triggersEnabled ?? true,
      ownerOnlyCommands: config.ownerOnlyCommands
    };
    fs.writeFileSync(SETTINGS_FILE, JSON.stringify(toSave, null, 2), 'utf8');
  } catch (err) {
    console.error('Error saving settings.json:', err.message);
  }
}

loadPersistentSettings();

// ---------------- ⚠️ UNAUTHORIZED USER WARNING & AUTO-BLOCK STORE ----------------
const WARNINGS_FILE = path.resolve(__dirname, 'user_warnings.json');
const userWarningCounts = new Map(); // Key: senderDigits -> count

function loadUserWarnings() {
  try {
    if (fs.existsSync(WARNINGS_FILE)) {
      const data = JSON.parse(fs.readFileSync(WARNINGS_FILE, 'utf8'));
      for (const [k, v] of Object.entries(data)) {
        userWarningCounts.set(k, v);
      }
    }
  } catch (e) {}
}

function saveUserWarnings() {
  try {
    const obj = {};
    for (const [k, v] of userWarningCounts.entries()) {
      obj[k] = v;
    }
    fs.writeFileSync(WARNINGS_FILE, JSON.stringify(obj, null, 2), 'utf8');
  } catch (e) {}
}

loadUserWarnings();

const app = express();
const PORT = process.env.PORT || config.port || 3000;

app.enable('trust proxy');
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

let sock = null;
let currentQrDataUrl = null;
let currentQrRaw = null;
let connectionStatus = 'Starting bot...';
let connectedUser = null;
const botStartTime = Date.now();

// ---------------- 👁️ VIEW-ONCE STORAGE & AUTO-REVEAL SYSTEM ----------------
const MEDIA_CACHE_DIR = path.resolve(__dirname, 'media_cache');
if (!fs.existsSync(MEDIA_CACHE_DIR)) {
  fs.mkdirSync(MEDIA_CACHE_DIR, { recursive: true });
}
const VO_STORE_FILE = path.join(MEDIA_CACHE_DIR, 'view_once_store.json');

const lastViewOnceMap = new Map(); // Legacy compatibility & instant lookup: JID/ID -> latest VO entry
const viewOnceByChat = new Map();  // JID/cleanChat -> Array of VO entries (up to 50)
const viewOnceHistory = [];        // Global array of VO entries (up to 100)

function persistViewOnceToDisk() {
  try {
    const list = viewOnceHistory.slice(0, 100).map(e => ({
      id: e.id,
      remoteJid: e.remoteJid,
      participant: e.participant,
      cleanPart: e.cleanPart,
      cleanChat: e.cleanChat,
      pushName: e.pushName,
      timestamp: e.timestamp,
      text: e.text,
      mediaType: e.mediaType,
      mimetype: e.mimetype,
      caption: e.caption,
      fileName: e.fileName,
      ptt: e.ptt,
      isViewOnce: true,
      bufferFile: e.bufferFile || null
    }));
    fs.writeFileSync(VO_STORE_FILE, JSON.stringify(list, null, 2), 'utf8');
  } catch (err) {
    console.error('Error saving view_once_store.json:', err.message);
  }
}

function loadViewOnceFromDisk() {
  try {
    if (!fs.existsSync(VO_STORE_FILE)) return;
    const raw = fs.readFileSync(VO_STORE_FILE, 'utf8');
    const items = JSON.parse(raw);
    if (!Array.isArray(items)) return;

    for (const item of items.reverse()) {
      if (!item.mediaType) continue;
      if (item.bufferFile && fs.existsSync(item.bufferFile)) {
        try {
          item.mediaBuffer = fs.readFileSync(item.bufferFile);
        } catch (e) {}
      } else {
        const altFiles = [
          path.join(MEDIA_CACHE_DIR, `${item.id}.jpg`),
          path.join(MEDIA_CACHE_DIR, `${item.id}.mp4`),
          path.join(MEDIA_CACHE_DIR, `${item.id}.mp3`),
          path.join(MEDIA_CACHE_DIR, `${item.id}.bin`)
        ];
        for (const alt of altFiles) {
          if (fs.existsSync(alt)) {
            try {
              item.mediaBuffer = fs.readFileSync(alt);
              item.bufferFile = alt;
              break;
            } catch (e) {}
          }
        }
      }
      saveToViewOnceStore(item, false);
      const storeKey = `${item.remoteJid}:${item.id}`;
      liveMessageStore.set(storeKey, item);
      liveMessageStore.set(item.id, item);
      if (item.cleanChat) liveMessageStore.set(`${item.cleanChat}:${item.id}`, item);
    }
    console.log(`💾 [VIEW-ONCE RESTORED] Loaded ${items.filter(i => i.mediaType).length} cached View-Once records from disk!`);
  } catch (err) {
    console.error('Error loading view_once_store.json:', err.message);
  }
}

function saveToViewOnceStore(entry, shouldPersist = true) {
  if (!entry || !entry.id || !entry.mediaType) return;
  if (entry.text && (entry.text.startsWith('.') || entry.text.startsWith('!') || entry.text.startsWith('/'))) return;
  const remoteJid = entry.remoteJid;
  const cleanChat = extractCleanNumber(remoteJid);
  const cleanPart = extractCleanNumber(entry.participant);

  // 1. Direct key lookups
  lastViewOnceMap.set(entry.id, entry);
  lastViewOnceMap.set(`${remoteJid}:${entry.id}`, entry);
  if (remoteJid) lastViewOnceMap.set(remoteJid, entry);
  if (cleanChat) lastViewOnceMap.set(cleanChat, entry);
  if (cleanPart) lastViewOnceMap.set(cleanPart, entry);

  // 2. Chat history (both raw JID and clean numbers for LID safety)
  const chatKeys = [remoteJid, cleanChat].filter(Boolean);
  for (const k of chatKeys) {
    if (!viewOnceByChat.has(k)) viewOnceByChat.set(k, []);
    const list = viewOnceByChat.get(k);
    const idx = list.findIndex(e => e.id === entry.id);
    if (idx >= 0) {
      list[idx] = entry;
    } else {
      list.unshift(entry);
      if (list.length > 50) list.pop();
    }
  }

  // 3. Global history
  const gIdx = viewOnceHistory.findIndex(e => e.id === entry.id);
  if (gIdx >= 0) {
    viewOnceHistory[gIdx] = entry;
  } else {
    viewOnceHistory.unshift(entry);
    if (viewOnceHistory.length > 100) viewOnceHistory.pop();
  }

  // 4. Persist to disk
  if (shouldPersist) {
    persistViewOnceToDisk();
  }
}

const forwardedViewOnceIds = new Set();

async function sendAutoViewOnceToOwner(entry) {
  try {
    if (!entry) return;
    if (entry.id && forwardedViewOnceIds.has(entry.id)) return;

    // 1. Resolve media buffer if not already loaded into memory
    if (!entry.mediaBuffer && entry.bufferFile && fs.existsSync(entry.bufferFile)) {
      try { entry.mediaBuffer = fs.readFileSync(entry.bufferFile); } catch (e) {}
    }
    if (!entry.mediaBuffer && entry.id) {
      const possibleFiles = [
        path.join(MEDIA_CACHE_DIR, `${entry.id}.jpg`),
        path.join(MEDIA_CACHE_DIR, `${entry.id}.mp4`),
        path.join(MEDIA_CACHE_DIR, `${entry.id}.mp3`),
        path.join(MEDIA_CACHE_DIR, `${entry.id}.bin`)
      ];
      for (const pf of possibleFiles) {
        if (fs.existsSync(pf)) {
          try { entry.mediaBuffer = fs.readFileSync(pf); break; } catch (e) {}
        }
      }
    }
    if (!entry.mediaBuffer && entry.mediaMessage && entry.mediaType) {
      try { entry.mediaBuffer = await downloadMedia(entry.mediaMessage, entry.mediaType); } catch (e) {}
    }

    if (!entry.mediaBuffer) {
      console.log(`⚠️ [AUTO VIEW-ONCE] Media buffer not available yet for ${entry.id}`);
      return;
    }

    let ownerTarget = '923267004137@s.whatsapp.net';
    if (sock?.user?.id) {
      const selfNum = sock.user.id.split(':')[0].replace(/\D/g, '');
      if (selfNum) ownerTarget = `${selfNum}@s.whatsapp.net`;
    }

    const cleanSender = entry.cleanPart || extractCleanNumber(entry.participant);
    const senderName = entry.pushName || (cleanSender ? `@${cleanSender}` : 'User');
    const timeStr = new Date(entry.timestamp || Date.now()).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
    const isGroup = entry.remoteJid && entry.remoteJid.endsWith('@g.us');
    const chatLabel = isGroup ? `Group (${entry.remoteJid})` : `Private Chat (@${cleanSender || extractCleanNumber(entry.remoteJid)})`;

    const header = `╔════════════════════════╗\n` +
                   `   🔓 *AUTO VIEW-ONCE UNLOCKED* 🔓\n` +
                   `╚════════════════════════╝\n\n` +
                   `👤 *From:* ${senderName} (${cleanSender ? `@${cleanSender}` : ''})\n` +
                   `📍 *Chat:* ${chatLabel}\n` +
                   `🕒 *Time:* ${timeStr}\n` +
                   (entry.caption ? `📝 *Caption:* ${entry.caption}\n\n` : '\n') +
                   `👑 *Permanently saved for Kaleem*`;

    const mentions = entry.participant ? [entry.participant] : (cleanSender ? [`${cleanSender}@s.whatsapp.net`] : []);

    if (entry.id) forwardedViewOnceIds.add(entry.id);
    entry.forwardedToOwner = true;

    if (entry.mediaType === 'image') {
      await sock.sendMessage(ownerTarget, {
        image: entry.mediaBuffer,
        caption: header,
        mimetype: entry.mimetype || 'image/jpeg',
        mentions
      });
    } else if (entry.mediaType === 'video') {
      await sock.sendMessage(ownerTarget, {
        video: entry.mediaBuffer,
        caption: header,
        mimetype: entry.mimetype || 'video/mp4',
        mentions
      });
    } else if (entry.mediaType === 'audio') {
      await sock.sendMessage(ownerTarget, { text: header, mentions }).catch(() => {});
      await sock.sendMessage(ownerTarget, {
        audio: entry.mediaBuffer,
        mimetype: entry.mimetype || 'audio/mp4',
        ptt: entry.ptt ?? true
      });
    } else if (entry.mediaType === 'document') {
      await sock.sendMessage(ownerTarget, {
        document: entry.mediaBuffer,
        mimetype: entry.mimetype || 'application/octet-stream',
        fileName: entry.fileName || 'unlocked_file',
        caption: header,
        mentions
      });
    }
    console.log(`🔓 [AUTO VIEW-ONCE] Forwarded unlocked ${entry.mediaType} permanently to owner (${ownerTarget})`);
  } catch (err) {
    if (entry?.id) forwardedViewOnceIds.delete(entry.id);
    console.error('Error in sendAutoViewOnceToOwner:', err.message);
  }
}

// ---------------- ⚡ REACTED MESSAGES DEDUPLICATION CACHE ----------------
const reactedMessageIds = new Set();

// ---------------- ⚡ CUSTOM KEYWORD TRIGGERS (.trigger) ----------------
const TRIGGERS_FILE = path.resolve(__dirname, 'triggers.json');
const customTriggersMap = new Map(); // lowercase keyword -> reply text

function loadCustomTriggers() {
  try {
    if (fs.existsSync(TRIGGERS_FILE)) {
      const data = JSON.parse(fs.readFileSync(TRIGGERS_FILE, 'utf8'));
      customTriggersMap.clear();
      for (const [k, v] of Object.entries(data || {})) {
        if (k && typeof v === 'string') customTriggersMap.set(k.toLowerCase().trim(), v);
      }
      console.log(`⚡ [TRIGGERS] Loaded ${customTriggersMap.size} custom keyword triggers`);
    }
  } catch (e) {}
}

function saveCustomTriggers() {
  try {
    const obj = {};
    for (const [k, v] of customTriggersMap.entries()) obj[k] = v;
    fs.writeFileSync(TRIGGERS_FILE, JSON.stringify(obj, null, 2), 'utf8');
  } catch (e) {}
}
loadCustomTriggers();

// ---------------- ✅ PERSONAL WHATSAPP TO-DO LIST (.todo) ----------------
const TODOS_FILE = path.resolve(__dirname, 'todos.json');
let todoList = []; // Array of { text, done, createdAt }

function loadTodos() {
  try {
    if (fs.existsSync(TODOS_FILE)) {
      const data = JSON.parse(fs.readFileSync(TODOS_FILE, 'utf8'));
      if (Array.isArray(data)) todoList = data;
      console.log(`✅ [TODO] Loaded ${todoList.length} tasks`);
    }
  } catch (e) {}
}

function saveTodos() {
  try {
    fs.writeFileSync(TODOS_FILE, JSON.stringify(todoList, null, 2), 'utf8');
  } catch (e) {}
}
loadTodos();

// ---------------- 📥 SILENT STATUS CACHE & ANTI-CALL DEDUP ----------------
const statusHistoryList = []; // Latest 40 statuses (newest first)
const statusBySender = new Map(); // senderJid / cleanNumber -> latest status array
const recentCallRejectMap = new Map(); // callerJid -> timestamp
const activeLoopsMap = new Map(); // loopId -> { cancelled: boolean }

function cacheIncomingStatus(msg) {
  try {
    if (!msg?.message || !msg?.key?.id) return;
    const participant = msg.key.participant || msg.key.participantAlt || msg.participant || '';
    if (!participant) return;
    const cleanPart = extractCleanNumber(participant);
    const extracted = extractAnyMedia(msg.message);
    const text = extractText(msg.message).trim();
    if (!extracted && !text) return;

    const statusEntry = {
      id: msg.key.id,
      participant,
      cleanPart,
      pushName: msg.pushName || (cleanPart ? `+${cleanPart}` : 'Contact'),
      timestamp: msg.messageTimestamp ? Number(msg.messageTimestamp) * 1000 : Date.now(),
      mediaType: extracted?.type || null,
      mediaMessage: extracted?.media || null,
      rawMessage: msg.message,
      caption: extracted?.caption || text || '',
      mimetype: extracted?.mimetype || null,
      fileName: extracted?.fileName || null,
      text: text || extracted?.caption || ''
    };

    if (!statusHistoryList.some(s => s.id === statusEntry.id)) {
      statusHistoryList.unshift(statusEntry);
      if (statusHistoryList.length > 40) statusHistoryList.pop();
    }

    for (const k of [participant, cleanPart].filter(Boolean)) {
      if (!statusBySender.has(k)) statusBySender.set(k, []);
      const list = statusBySender.get(k);
      if (!list.some(s => s.id === statusEntry.id)) {
        list.unshift(statusEntry);
        if (list.length > 15) list.pop();
      }
    }
    console.log(`📥 [SILENT STATUS CACHED] From: ${statusEntry.pushName} (${cleanPart || participant}) | Type: ${statusEntry.mediaType || 'text'}`);
  } catch (e) {}
}

// ---------------- 🗑️ DELETED MESSAGE & MEDIA RECOVERY SYSTEM ----------------
const liveMessageStore = new Map(); // Key: `${remoteJid}:${msgId}`, `${msgId}`, `${cleanChat}:${msgId}` -> message info + buffer
const deletedHistoryMap = new Map(); // Key: `${remoteJid}`, cleanChat, `_global_` -> array of deleted message objects

function cleanOldMessageStore() {
  if (liveMessageStore.size > 5000) {
    const keys = Array.from(liveMessageStore.keys()).slice(0, 1000);
    for (const k of keys) {
      liveMessageStore.delete(k);
    }
  }
}
setInterval(cleanOldMessageStore, 120000);

async function sendAntiDeleteAlert(chatKey, cached) {
  try {
    if (!cached || !sock) return;

    // Send exclusively to Owner's personal chat (923267004137@s.whatsapp.net) - Zero noise in the original chat
    const ownerJid = '923267004137@s.whatsapp.net';
    const cleanPart = extractCleanNumber(cached.participant);
    const cleanChat = extractCleanNumber(chatKey);
    const senderTag = cleanPart ? `@${cleanPart}` : (cached.participant ? `@${cached.participant.split('@')[0]}` : 'User');
    const senderName = cached.pushName || senderTag;
    const isGroup = chatKey && chatKey.endsWith('@g.us');
    const chatLabel = isGroup ? `Group (${chatKey})` : `DM (${cleanChat || chatKey})`;
    const timeStr = cached.timestamp ? new Date(cached.timestamp).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true }) : '';

    const header = `🗑️ *[DELETED MESSAGE RECOVERED]*\n` +
                   `👤 *From:* ${senderName} (${senderTag})\n` +
                   `📍 *Chat:* ${chatLabel}\n` +
                   (timeStr ? `🕒 *Sent Time:* ${timeStr}\n` : '');

    const mentions = cached.participant ? [cached.participant] : (cleanPart ? [`${cleanPart}@s.whatsapp.net`] : []);

    if (cached.mediaType === 'image' && cached.mediaBuffer) {
      await sock.sendMessage(ownerJid, {
        image: cached.mediaBuffer,
        caption: `${header}${cached.caption ? `\n📝 *Caption:* ${cached.caption}` : ''}`,
        mimetype: cached.mimetype || 'image/jpeg',
        mentions
      }).catch(() => {});
    } else if (cached.mediaType === 'video' && cached.mediaBuffer) {
      await sock.sendMessage(ownerJid, {
        video: cached.mediaBuffer,
        caption: `${header}${cached.caption ? `\n📝 *Caption:* ${cached.caption}` : ''}`,
        mimetype: cached.mimetype || 'video/mp4',
        mentions
      }).catch(() => {});
    } else if (cached.mediaType === 'audio' && cached.mediaBuffer) {
      await sock.sendMessage(ownerJid, {
        text: header,
        mentions
      }).catch(() => {});
      await sock.sendMessage(ownerJid, {
        audio: cached.mediaBuffer,
        mimetype: cached.mimetype || 'audio/mp4',
        ptt: cached.ptt ?? true
      }).catch(() => {});
    } else if (cached.mediaType === 'sticker' && cached.mediaBuffer) {
      await sock.sendMessage(ownerJid, { text: `${header}\n*Sticker:*`, mentions }).catch(() => {});
      await sock.sendMessage(ownerJid, { sticker: cached.mediaBuffer }).catch(() => {});
    } else if (cached.mediaType === 'document' && cached.mediaBuffer) {
      await sock.sendMessage(ownerJid, {
        document: cached.mediaBuffer,
        mimetype: cached.mimetype || 'application/octet-stream',
        fileName: cached.fileName || 'document',
        caption: `${header}${cached.caption ? `\n📝 *Caption:* ${cached.caption}` : ''}`,
        mentions
      }).catch(() => {});
    } else if (cached.text) {
      await sock.sendMessage(ownerJid, {
        text: `${header}\n💬 *Deleted Content:*\n"${cached.text}"`,
        mentions
      }).catch(() => {});
    }

    console.log(`🛡️ [GHOST ANTI-DELETE] Recovered deleted message from ${senderName} in ${chatLabel} sent exclusively to Owner DM`);
  } catch (e) {
    console.error('Error in sendAntiDeleteAlert:', e.message);
  }
}

const recentEditAlertSet = new Set();

async function handleEditedMessage(origId, targetJid, senderJid, newText, pushName = '') {
  try {
    if (!origId || !newText) return;
    const dedupKey = `${origId}:${newText}`;
    if (recentEditAlertSet.has(dedupKey)) return;
    recentEditAlertSet.add(dedupKey);
    if (recentEditAlertSet.size > 500) {
      const first = recentEditAlertSet.values().next().value;
      recentEditAlertSet.delete(first);
    }

    let cached = null;
    if (targetJid && liveMessageStore.has(`${targetJid}:${origId}`)) {
      cached = liveMessageStore.get(`${targetJid}:${origId}`);
    } else if (liveMessageStore.has(origId)) {
      cached = liveMessageStore.get(origId);
    } else {
      for (const [k, v] of liveMessageStore.entries()) {
        if (v.id === origId || k.endsWith(`:${origId}`)) {
          cached = v;
          break;
        }
      }
    }

    const oldText = cached?.text || '(Original message bot connect hone se pehle ka tha)';
    if (cached) cached.text = newText;

    const isSenderOwner = cached?.fromMe || (senderJid && senderJid.includes('923267004137'));
    if (!config.antiEdit || isSenderOwner) return;
    if (oldText.trim() === newText.trim()) return;

    const ownerJid = sock?.user?.id ? `${sock.user.id.split(':')[0].replace(/\D/g, '')}@s.whatsapp.net` : '923267004137@s.whatsapp.net';
    const partJid = cached?.participant || senderJid || targetJid;
    const cleanPart = extractCleanNumber(partJid);
    const cleanChat = extractCleanNumber(targetJid);
    const senderName = cached?.pushName || pushName || (cleanPart ? `@${cleanPart}` : 'User');
    const isGroup = targetJid && targetJid.endsWith('@g.us');
    const chatLabel = isGroup ? `Group (${targetJid})` : `DM (${cleanChat || targetJid})`;
    const timeStr = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
    const mentions = partJid ? [partJid] : [];

    await sock.sendMessage(ownerJid, {
      text: `✏️ *[GHOST ANTI-EDIT CAPTURED]*\n` +
            `👤 *From:* ${senderName} (${cleanPart ? `@${cleanPart}` : ''})\n` +
            `📍 *Chat:* ${chatLabel}\n` +
            `🕒 *Edited At:* ${timeStr}\n\n` +
            `📜 *Original Message:*\n"${oldText}"\n\n` +
            `✏️ *Edited To:*\n"${newText}"`,
      mentions
    }).catch(() => {});
    console.log(`✏️ [GHOST ANTI-EDIT] Captured edit from ${senderName} in ${chatLabel}`);
  } catch (e) {
    console.error('Error in handleEditedMessage:', e?.message || e);
  }
}

function handleRevokedMessage(deletedId, targetJid = '', senderJid = '') {
  if (!deletedId) return null;

  let cached = null;
  if (targetJid && liveMessageStore.has(`${targetJid}:${deletedId}`)) {
    cached = liveMessageStore.get(`${targetJid}:${deletedId}`);
  } else if (liveMessageStore.has(deletedId)) {
    cached = liveMessageStore.get(deletedId);
  } else {
    for (const [k, v] of liveMessageStore.entries()) {
      if (v.id === deletedId || k.endsWith(`:${deletedId}`)) {
        cached = v;
        break;
      }
    }
  }

  if (cached) {
    cached.isDeleted = true;
    cached.deletedAt = Date.now();
    const chatKey = (targetJid && targetJid !== '_global_') ? targetJid : (cached.remoteJid || '_global_');
    const cleanChat = extractCleanNumber(chatKey);

    const allChatKeys = Array.from(new Set([
      chatKey,
      cleanChat,
      cached.remoteJid,
      cached.cleanChat,
      cached.remoteJidAlt,
      cached.cleanChatAlt
    ].filter(Boolean)));

    for (const k of allChatKeys) {
      if (!deletedHistoryMap.has(k)) {
        deletedHistoryMap.set(k, []);
      }
      const list = deletedHistoryMap.get(k);
      if (!list.some(item => item.id === cached.id)) {
        list.unshift(cached);
        if (list.length > 50) list.pop();
      }
    }

    if (!deletedHistoryMap.has('_global_')) {
      deletedHistoryMap.set('_global_', []);
    }
    const gList = deletedHistoryMap.get('_global_');
    if (!gList.some(item => item.id === cached.id)) {
      gList.unshift(cached);
      if (gList.length > 100) gList.pop();
    }

    console.log(`🗑️ [DELETED MSG CAPTURED] ID: ${deletedId} from ${cached.participant || senderJid} in ${chatKey} (Type: ${cached.mediaType || 'Text'})`);

    // Anti-Delete Shield: if auto-antidelete is enabled, immediately repost the deleted message!
    // (Ignore if owner intentionally deleted his own message)
    const isSenderOwner = cached.participant?.includes('923267004137') || cached.fromMe;
    if (config.antiDeleteAuto && !isSenderOwner) {
      sendAntiDeleteAlert(chatKey, cached).catch(() => {});
    }

    return cached;
  } else {
    console.log(`⚠️ [UNCACHED REVOKE] ID: ${deletedId} was deleted (not found in live cache).`);
  }
  return null;
}

function cacheMessageEntry(remoteJid, msg, trimmedText, unwrapped) {
  if (!msg?.key?.id) return null;
  const msgId = msg.key.id;
  const storeKey = `${remoteJid}:${msgId}`;
  const participant = msg.key.participant || msg.key.participantAlt || remoteJid;
  const cleanPart = extractCleanNumber(participant);
  const cleanChat = extractCleanNumber(remoteJid);
  const remoteJidAlt = msg.key.remoteJidAlt || null;
  const cleanChatAlt = extractCleanNumber(remoteJidAlt || '');

  const extracted = extractAnyMedia(msg.message);
  const hasMedia = Boolean(extracted && extracted.media && extracted.type);
  const isVO = Boolean(hasMedia && (msg.key?.isViewOnce || isViewOnceMessage(msg.message) || unwrapped?.imageMessage?.viewOnce || unwrapped?.videoMessage?.viewOnce || unwrapped?.audioMessage?.viewOnce || extracted?.isViewOnce));

  const entry = {
    id: msgId,
    remoteJid,
    remoteJidAlt,
    participant,
    cleanPart,
    cleanChat,
    cleanChatAlt,
    fromMe: Boolean(msg.key.fromMe),
    pushName: msg.pushName || 'Friend',
    timestamp: msg.messageTimestamp ? (Number(msg.messageTimestamp) * 1000) : Date.now(),
    text: trimmedText || extracted?.caption || '',
    mediaType: extracted?.type || null,
    mediaBuffer: null,
    bufferFile: null,
    mediaMessage: extracted?.media || null,
    rawMessage: msg.message,
    mimetype: extracted?.mimetype || null,
    caption: extracted?.caption || null,
    fileName: extracted?.fileName || null,
    ptt: Boolean(extracted?.ptt),
    isViewOnce: isVO,
    isDeleted: false
  };

  // Multiple indices for instant O(1) lookup (LID + PN safe)
  liveMessageStore.set(storeKey, entry);
  liveMessageStore.set(msgId, entry);
  if (cleanChat) liveMessageStore.set(`${cleanChat}:${msgId}`, entry);
  if (remoteJidAlt) liveMessageStore.set(`${remoteJidAlt}:${msgId}`, entry);
  if (cleanChatAlt) liveMessageStore.set(`${cleanChatAlt}:${msgId}`, entry);

  if (entry.isViewOnce) {
    saveToViewOnceStore(entry);
  }

  // Pre-download media buffer immediately so it's ready when requested or deleted
  if (extracted && extracted.media && extracted.type) {
    downloadMedia(extracted.media, extracted.type)
      .then(buf => {
        if (buf && buf.length > 0) {
          entry.mediaBuffer = buf;
          const ext = extracted.type === 'image' ? 'jpg' :
                      extracted.type === 'video' ? 'mp4' :
                      extracted.type === 'audio' ? 'mp3' : 'bin';
          const bufferPath = path.join(MEDIA_CACHE_DIR, `${msgId}.${ext}`);
          try {
            fs.writeFileSync(bufferPath, buf);
            entry.bufferFile = bufferPath;
          } catch (e) {}

          if (entry.isViewOnce) {
            saveToViewOnceStore(entry);
            console.log(`👁️ [VIEW-ONCE ${extracted.type.toUpperCase()} BUFFERED & SAVED] ID: ${msgId} from ${entry.pushName} (${participant})`);
            if (config.viewOnceAuto) {
              sendAutoViewOnceToOwner(entry).catch((e) => {
                console.error('Failed to auto-send view once to owner:', e.message);
              });
            }
          }
        }
      })
      .catch(err => {
        console.error(`⚠️ [PRE-DOWNLOAD FAILED] ID: ${msgId} (${extracted.type}):`, err?.message || err);
      });
  }

  return entry;
}

// ---------------- MESSAGE UNWRAPPER (EPHEMERAL, VIEW ONCE, BUTTONS) ----------------
function unwrapMessage(rawMessage) {
  if (!rawMessage) return null;
  let m = rawMessage;
  while (
    m?.deviceSentMessage?.message ||
    m?.ephemeralMessage?.message ||
    m?.viewOnceMessage?.message ||
    m?.viewOnceMessageV2?.message ||
    m?.viewOnceMessageV2Extension?.message ||
    m?.documentWithCaptionMessage?.message ||
    m?.editedMessage?.message?.protocolMessage?.editedMessage
  ) {
    m =
      m.deviceSentMessage?.message ||
      m.ephemeralMessage?.message ||
      m.viewOnceMessage?.message ||
      m.viewOnceMessageV2?.message ||
      m.viewOnceMessageV2Extension?.message ||
      m.documentWithCaptionMessage?.message ||
      m.editedMessage?.message?.protocolMessage?.editedMessage;
  }
  return m;
}

// ---------------- 🔢 PHONE NUMBER & JID DIGIT EXTRACTOR ----------------
function extractCleanNumber(str) {
  if (!str) return '';
  let clean = str.toString().replace(/@.*$/, '').replace(/:.*$/, '').replace(/\D/g, '');
  if (clean.startsWith('03') && clean.length === 11) {
    clean = '92' + clean.slice(1);
  }
  return clean;
}

// ---------------- OWNER NUMBER & PERMISSION VALIDATOR ----------------
function isUserOwner(msg, remoteJid) {
  // 1. If sent from the connected WhatsApp account (fromMe), it's ALWAYS the owner
  if (msg?.key?.fromMe) return true;

  const isGroup = remoteJid && remoteJid.endsWith('@g.us');
  // In groups, NEVER use remoteJid as sender. Use exact participant JID only!
  const senderJid = msg?.key?.participant || msg?.participant || (!isGroup ? remoteJid : '') || '';

  if (!senderJid) return false;

  const senderClean = senderJid.replace(/@.*$/, '').replace(/:.*$/, '').replace(/\D/g, '');
  if (!senderClean || senderClean.length < 5) return false;

  // Exact owner phone numbers for Kaleem Khan ONLY
  const allowedOwners = [
    '923267004137',
    '03267004137',
    '3267004137',
    ...(config.ownerNumbers || []).map(n => n.replace(/\D/g, ''))
  ].filter(Boolean);

  if (allowedOwners.includes(senderClean)) {
    return true;
  }

  // If sender matches the connected bot phone number
  if (sock?.user?.id) {
    const myId = sock.user.id.replace(/@.*$/, '').replace(/:.*$/, '').replace(/\D/g, '');
    if (myId && (senderClean === myId || senderClean.endsWith(myId) || myId.endsWith(senderClean))) {
      return true;
    }
  }

  // If sender matches the connected bot session LID
  if (sock?.user?.lid) {
    const myLid = sock.user.lid.replace(/@.*$/, '').replace(/:.*$/, '').replace(/\D/g, '');
    if (myLid && senderClean === myLid) {
      return true;
    }
  }

  return false;
}

// ---------------- 👥 GROUP ADMIN & OWNER PERMISSION CHECKER ----------------
const groupMetaCache = new Map();
async function getGroupMetadataCached(groupJid) {
  if (!groupJid || !groupJid.endsWith('@g.us')) return null;
  const cached = groupMetaCache.get(groupJid);
  if (cached && (Date.now() - cached.timestamp) < 120000) {
    return cached.data;
  }
  try {
    const meta = await sock.groupMetadata(groupJid);
    if (meta) {
      groupMetaCache.set(groupJid, { data: meta, timestamp: Date.now() });
    }
    return meta;
  } catch (e) {
    return null;
  }
}

async function isUserAdminOrOwner(msg, remoteJid) {
  // 1. Owner always has full command access everywhere
  if (isUserOwner(msg, remoteJid)) return true;

  // 2. In groups, check if sender is an admin / superadmin
  const isGroup = remoteJid && remoteJid.endsWith('@g.us');
  if (isGroup) {
    const senderJid = msg?.key?.participant || msg?.participant || '';
    if (!senderJid) return false;
    const senderClean = senderJid.replace(/@.*$/, '').replace(/:.*$/, '');
    try {
      const meta = await getGroupMetadataCached(remoteJid);
      if (meta && Array.isArray(meta.participants)) {
        const participant = meta.participants.find(p => {
          const pClean = p.id ? p.id.replace(/@.*$/, '').replace(/:.*$/, '') : '';
          return pClean === senderClean || p.id === senderJid;
        });
        if (participant && (participant.admin === 'admin' || participant.admin === 'superadmin')) {
          return true;
        }
      }
    } catch (e) {}
  }

  // Private chats with non-owners, or non-admin group members: return false
  return false;
}

// ---------------- EMOJI REACTION HELPER ----------------
const EMOJIS = ['❤️', '🔥', '⚡', '👑', '✨', '💯', '👌', '🌟', '🚀', '😍', '🌹', '💎', '😎', '🤙'];
function getRandomEmoji() {
  return EMOJIS[Math.floor(Math.random() * EMOJIS.length)];
}

function isViewOnceMessage(rawMessage) {
  if (!rawMessage) return false;
  // If the top-level message is plain text or extended text command, it is NEVER a view-once media message
  if (rawMessage.conversation || (rawMessage.extendedTextMessage && !rawMessage.viewOnceMessage && !rawMessage.viewOnceMessageV2)) {
    return false;
  }

  if (
    rawMessage.viewOnceMessage ||
    rawMessage.viewOnceMessageV2 ||
    rawMessage.viewOnceMessageV2Extension ||
    rawMessage.ephemeralMessage?.message?.viewOnceMessage ||
    rawMessage.ephemeralMessage?.message?.viewOnceMessageV2 ||
    rawMessage.ephemeralMessage?.message?.viewOnceMessageV2Extension ||
    rawMessage.documentWithCaptionMessage?.message?.viewOnceMessage ||
    rawMessage.documentWithCaptionMessage?.message?.viewOnceMessageV2
  ) {
    const inner = unwrapMessage(rawMessage);
    if (inner?.imageMessage || inner?.videoMessage || inner?.audioMessage || inner?.documentMessage) {
      return true;
    }
  }

  const unwrapped = unwrapMessage(rawMessage);
  if (
    unwrapped?.imageMessage?.viewOnce ||
    unwrapped?.videoMessage?.viewOnce ||
    unwrapped?.audioMessage?.viewOnce ||
    unwrapped?.documentMessage?.viewOnce
  ) return true;

  return false;
}

function deepFindMedia(obj, depth = 0, seenViewOnce = false) {
  if (!obj || typeof obj !== 'object' || depth > 8) return null;
  const isVoHere = seenViewOnce || Boolean(
    obj.viewOnceMessage || obj.viewOnceMessageV2 || obj.viewOnceMessageV2Extension || obj.viewOnce
  );

  if (obj.imageMessage) {
    return {
      type: 'image',
      media: obj.imageMessage,
      caption: obj.imageMessage.caption || '',
      mimetype: obj.imageMessage.mimetype || 'image/jpeg',
      fileName: 'viewonce_photo.jpg',
      isViewOnce: Boolean(isVoHere || obj.imageMessage.viewOnce)
    };
  }
  if (obj.videoMessage) {
    return {
      type: 'video',
      media: obj.videoMessage,
      caption: obj.videoMessage.caption || '',
      mimetype: obj.videoMessage.mimetype || 'video/mp4',
      fileName: 'viewonce_video.mp4',
      isViewOnce: Boolean(isVoHere || obj.videoMessage.viewOnce)
    };
  }
  if (obj.audioMessage) {
    return {
      type: 'audio',
      media: obj.audioMessage,
      mimetype: obj.audioMessage.mimetype || 'audio/mp4',
      ptt: Boolean(obj.audioMessage.ptt),
      fileName: obj.audioMessage.ptt ? 'voice_note.mp4' : 'audio.mp3',
      isViewOnce: Boolean(isVoHere || obj.audioMessage.viewOnce)
    };
  }
  if (obj.stickerMessage) {
    return {
      type: 'sticker',
      media: obj.stickerMessage,
      mimetype: obj.stickerMessage.mimetype || 'image/webp',
      fileName: 'sticker.webp',
      isViewOnce: false
    };
  }
  if (obj.documentMessage) {
    return {
      type: 'document',
      media: obj.documentMessage,
      mimetype: obj.documentMessage.mimetype || 'application/octet-stream',
      fileName: obj.documentMessage.fileName || 'document',
      caption: obj.documentMessage.caption || '',
      isViewOnce: Boolean(isVoHere || obj.documentMessage.viewOnce)
    };
  }

  for (const key of Object.keys(obj)) {
    if (key === 'contextInfo' || key === 'quotedMessage' || key === 'messageContextInfo') continue;
    const val = obj[key];
    if (val && typeof val === 'object' && !Buffer.isBuffer(val) && !Array.isArray(val)) {
      const nextVo = isVoHere || key.toLowerCase().includes('viewonce');
      const found = deepFindMedia(val, depth + 1, nextVo);
      if (found) return found;
    }
  }
  return null;
}

function extractAnyMedia(rawMessage) {
  if (!rawMessage) return null;
  const unwrapped = unwrapMessage(rawMessage) || rawMessage;
  const found = deepFindMedia(unwrapped, 0, isViewOnceMessage(rawMessage));
  if (found) return found;
  return deepFindMedia(rawMessage, 0, isViewOnceMessage(rawMessage));
}

function getContextInfo(rawMessage) {
  if (!rawMessage) return null;
  const unwrapped = unwrapMessage(rawMessage) || rawMessage;
  return (
    unwrapped.extendedTextMessage?.contextInfo ||
    unwrapped.imageMessage?.contextInfo ||
    unwrapped.videoMessage?.contextInfo ||
    unwrapped.audioMessage?.contextInfo ||
    unwrapped.documentMessage?.contextInfo ||
    unwrapped.stickerMessage?.contextInfo ||
    rawMessage.extendedTextMessage?.contextInfo ||
    rawMessage.imageMessage?.contextInfo ||
    rawMessage.videoMessage?.contextInfo ||
    null
  );
}

function extractText(rawMessage) {
  const message = unwrapMessage(rawMessage);
  if (!message) return '';
  return (
    message.conversation ||
    message.extendedTextMessage?.text ||
    message.imageMessage?.caption ||
    message.videoMessage?.caption ||
    message.documentMessage?.caption ||
    message.templateButtonReplyMessage?.selectedId ||
    message.buttonsResponseMessage?.selectedButtonId ||
    message.listResponseMessage?.selectedRowId ||
    ''
  );
}

async function downloadMedia(mediaMessage, type) {
  if (!mediaMessage) return null;
  if (Buffer.isBuffer(mediaMessage)) return mediaMessage;

  // 1. Unwrap nested message structures if a full WAMessage or viewOnce wrapper was passed
  let target = mediaMessage;
  if (target.message) target = target.message;
  target = unwrapMessage(target) || target;

  if (target.imageMessage) { target = target.imageMessage; type = type || 'image'; }
  else if (target.videoMessage) { target = target.videoMessage; type = type || 'video'; }
  else if (target.audioMessage) { target = target.audioMessage; type = type || 'audio'; }
  else if (target.documentMessage) { target = target.documentMessage; type = type || 'document'; }
  else if (target.stickerMessage) { target = target.stickerMessage; type = type || 'sticker'; }

  if (type === 'ptt') type = 'audio';
  if (!type) {
    if (target.mimetype?.startsWith('image/')) type = 'image';
    else if (target.mimetype?.startsWith('video/')) type = 'video';
    else if (target.mimetype?.startsWith('audio/')) type = 'audio';
    else type = 'image';
  }

  // Normalize mediaKey if serialized as plain object/array
  if (target && target.mediaKey && !Buffer.isBuffer(target.mediaKey) && !(target.mediaKey instanceof Uint8Array)) {
    try {
      target = { ...target, mediaKey: Buffer.from(Object.values(target.mediaKey)) };
    } catch (e) {}
  }

  // Attempt 1: Direct stream download via downloadContentFromMessage
  try {
    const stream = await downloadContentFromMessage(target, type);
    const chunks = [];
    for await (const chunk of stream) {
      chunks.push(chunk);
    }
    const buf = Buffer.concat(chunks);
    if (buf && buf.length > 0) return buf;
  } catch (err1) {
    console.error(`⚠️ [downloadMedia Attempt 1 failed] type=${type} hasUrl=${Boolean(target?.url)} hasDirectPath=${Boolean(target?.directPath)} hasMediaKey=${Boolean(target?.mediaKey)} err=${err1?.message}`);
    // Attempt 2: Fallback via downloadMediaMessage with Baileys reupload context
    try {
      const typeKey = type === 'audio' ? 'audioMessage' :
                      type === 'video' ? 'videoMessage' :
                      type === 'sticker' ? 'stickerMessage' :
                      type === 'document' ? 'documentMessage' : 'imageMessage';
      const ctx = sock ? { reuploadRequest: (m) => sock.updateMediaMessage(m) } : undefined;
      const buf = await downloadMediaMessage({ message: { [typeKey]: target } }, 'buffer', {}, ctx);
      if (buf && buf.length > 0) return buf;
    } catch (err2) {
      console.error(`⚠️ [downloadMedia Attempt 2 failed] err=${err2?.message}`);
      // Attempt 3: If direct download fails but jpegThumbnail exists (e.g. quoted message preview)
      if (target?.jpegThumbnail && Buffer.isBuffer(target.jpegThumbnail)) {
        return target.jpegThumbnail;
      }
    }
  }

  // Fallback: check for thumbnail
  if (target?.jpegThumbnail && Buffer.isBuffer(target.jpegThumbnail)) {
    return target.jpegThumbnail;
  }

  return null;
}

// ---------------- 🌐 PRODUCTION MASTER WEB DASHBOARD ----------------
app.get(['/', '/qr', '/pair'], (req, res) => {
  const publicHtml = path.join(__dirname, 'public', 'index.html');
  if (fs.existsSync(publicHtml)) {
    return res.sendFile(publicHtml);
  }
  res.send(`<!DOCTYPE html><html><head><title>WhatsApp Super Bot Pro</title></head><body style="background:#111b21;color:#fff;font-family:sans-serif;text-align:center;padding:50px;"><h1>👑 WhatsApp Super Bot Pro</h1><p>Status: ${connectionStatus}</p><p>Owner: Kaleem Khan (923267004137)</p></body></html>`);
});

// ---------------- 🔍 DOMAIN & CLOUD HEALTH CHECK (/health) ----------------
app.get('/health', (req, res) => {
  const uptime = Math.floor((Date.now() - botStartTime) / 1000);
  res.json({
    status: 'online',
    bot: config.botName || 'WhatsApp Super Bot Pro',
    owner: 'Kaleem Khan (923267004137)',
    uptime,
    connected: Boolean(connectedUser),
    user: connectedUser ? (connectedUser.id ? connectedUser.id.split(':')[0] : 'Owner') : null,
    memory: {
      heapUsedMb: (process.memoryUsage().heapUsed / 1024 / 1024).toFixed(2),
      rssMb: (process.memoryUsage().rss / 1024 / 1024).toFixed(2)
    },
    features: {
      ghostAntiDelete: config.antiDeleteAuto,
      antiEdit: config.antiEdit,
      viewOnce: config.viewOnceAuto,
      ghostPrivacy: config.ghostPrivacy,
      stealthMode: config.stealthMode,
      alwaysOnline: config.alwaysOnline,
      antiCall: config.antiCall,
      triggersEnabled: config.triggersEnabled,
      autoReact: config.autoReact,
      strictOwner: config.ownerOnlyCommands
    },
    timestamp: new Date().toISOString()
  });
});

// ---------------- 🔢 API: REQUEST PAIRING CODE ----------------
app.get('/pair-code', async (req, res) => {
  const phone = req.query.phone || req.query.number;
  if (!phone) {
    return res.status(400).json({ success: false, error: 'Phone number darj karein (e.g. 923267004137)' });
  }

  const cleanPhone = phone.toString().replace(/\D/g, '');
  if (cleanPhone.length < 10) {
    return res.status(400).json({ success: false, error: 'Sahi WhatsApp number country code ke sath likhein (e.g. 923267004137)' });
  }

  if (sock?.authState?.creds?.registered) {
    return res.json({ success: false, message: 'WhatsApp pehle se connected hai!' });
  }

  try {
    if (!sock) {
      return res.status(503).json({ success: false, error: 'Bot connect ho raha hai, 2 second baad dobara try karein.' });
    }

    console.log(`📱 [PAIRING CODE REQUESTED] For phone number: ${cleanPhone}`);
    const code = await sock.requestPairingCode(cleanPhone);
    let formattedCode = code;
    if (code && code.length === 8 && !code.includes('-')) {
      formattedCode = code.slice(0, 4) + '-' + code.slice(4);
    }
    console.log(`🔑 [PAIRING CODE GENERATED]: ${formattedCode}`);

    return res.json({
      success: true,
      code: formattedCode,
      rawCode: code,
      phone: cleanPhone
    });
  } catch (err) {
    console.error('Pairing code error:', err.message);
    return res.status(500).json({
      success: false,
      error: 'Pairing code generate nahi ho saka: ' + (err.message || err)
    });
  }
});

// Direct QR PNG Stream Route
app.get('/qr.png', async (req, res) => {
  try {
    if (currentQrRaw) {
      const pngBuf = await QRCode.toBuffer(currentQrRaw, { width: 400, margin: 2 });
      res.setHeader('Content-Type', 'image/png');
      return res.send(pngBuf);
    } else if (currentQrDataUrl) {
      const base64Data = currentQrDataUrl.replace(/^data:image\/png;base64,/, '');
      const pngBuf = Buffer.from(base64Data, 'base64');
      res.setHeader('Content-Type', 'image/png');
      return res.send(pngBuf);
    }
    res.status(404).send('QR code not ready yet.');
  } catch (e) {
    res.status(500).send('Error generating QR image');
  }
});

// Session Reset API
app.get('/reset-auth', async (req, res) => {
  try {
    console.log('🔄 [AUTH RESET] Purging session files for new QR login...');
    if (sock) {
      try { sock.ev.removeAllListeners(); } catch (e) {}
      try { sock.ws?.close(); } catch (e) {}
    }
    const authDir = path.resolve(__dirname, 'auth_info_baileys');
    if (fs.existsSync(authDir)) {
      fs.rmSync(authDir, { recursive: true, force: true });
    }
    connectedUser = null;
    currentQrDataUrl = null;
    currentQrRaw = null;
    connectionStatus = 'Generating fresh QR Code...';
    isStartingBot = false;
    setTimeout(() => {
      startBot();
    }, 1000);
    res.json({ success: true, message: 'Session reset. Fresh QR code is generating.' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/status', (req, res) => {
  const uptime = Math.floor((Date.now() - botStartTime) / 1000);
  res.json({
    status: connectionStatus,
    qr: currentQrDataUrl,
    user: connectedUser,
    uptime,
    antiDelete: config.antiDeleteAuto,
    viewOnce: config.viewOnceAuto
  });
});

// ---------------- 🔑 PERMANENT CLOUD SESSION EXPORTER (/api/session) ----------------
app.get(['/api/session', '/session.json'], (req, res) => {
  const authDir = path.resolve(__dirname, 'auth_info_baileys');
  const credsFile = path.join(authDir, 'creds.json');
  if (!fs.existsSync(credsFile)) {
    return res.json({ success: false, message: 'WhatsApp is not connected yet.' });
  }
  try {
    const credsContent = fs.readFileSync(credsFile, 'utf8');
    const base64Session = Buffer.from(credsContent).toString('base64');
    return res.json({ success: true, session: base64Session });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// ---------------- 🔑 PERMANENT CLOUD SESSION EXPORTER (/session) ----------------
app.get('/session', (req, res) => {
  const authDir = path.resolve(__dirname, 'auth_info_baileys');
  const credsFile = path.join(authDir, 'creds.json');

  if (!fs.existsSync(credsFile)) {
    return res.send(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>WhatsApp Bot - Session Generator</title>
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <style>
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #111b21; color: #e9edef; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 20px; box-sizing: border-box; text-align: center; }
          .card { background: #202c33; padding: 30px; border-radius: 14px; max-width: 480px; width: 100%; border: 1px solid #2a3942; }
          a { display: inline-block; margin-top: 15px; color: #00a884; font-weight: bold; text-decoration: none; padding: 10px 20px; background: #182229; border-radius: 8px; }
        </style>
      </head>
      <body>
        <div class="card">
          <h2>⚠️ Bot Abhi Connected Nahi Hai</h2>
          <p style="color: #8696a0;">Pehle WhatsApp se QR Code scan karein taake login credentials generate ho sakein.</p>
          <a href="/qr">👉 Scan QR Code Here</a>
        </div>
      </body>
      </html>
    `);
  }

  try {
    const credsContent = fs.readFileSync(credsFile, 'utf8');
    const base64Session = Buffer.from(credsContent).toString('base64');

    res.send(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Render Permanent Session Key</title>
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <style>
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #111b21; color: #e9edef; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 15px; box-sizing: border-box; }
          .card { background: #202c33; padding: 25px; border-radius: 16px; max-width: 580px; width: 100%; border: 1px solid #2a3942; box-shadow: 0 10px 30px rgba(0,0,0,0.5); text-align: center; }
          h2 { color: #00a884; margin-top: 0; margin-bottom: 8px; }
          textarea { width: 100%; height: 110px; background: #111b21; color: #25d366; border: 1px solid #2a3942; border-radius: 8px; padding: 10px; font-family: monospace; font-size: 12px; box-sizing: border-box; resize: none; word-break: break-all; }
          .btn { background: #00a884; color: #fff; border: none; padding: 12px 24px; border-radius: 8px; font-size: 15px; font-weight: bold; cursor: pointer; margin-top: 15px; transition: 0.2s; }
          .btn:hover { background: #028e70; }
          .step-box { background: #182229; border-radius: 8px; padding: 15px; margin-top: 18px; text-align: left; font-size: 13px; line-height: 1.6; color: #8696a0; border: 1px solid #2a3942; }
          .step-box b { color: #e9edef; }
          code { background: #111b21; padding: 2px 6px; border-radius: 4px; color: #00a884; }
        </style>
      </head>
      <body>
        <div class="card">
          <h2>🔑 Permanent Render Session Key</h2>
          <p style="color:#8696a0; font-size:14px; margin-top:0;">Is key ko Render ke Environment Variables mein add karein taake dobara kabhi QR scan na karna paray!</p>
          <textarea id="sessionKey" readonly>${base64Session}</textarea><br>
          <button class="btn" onclick="copySession()">📋 Copy Session Key</button>

          <div class="step-box">
            <b>🚀 Render Par Add Karne Ka Tareeqa (1-Time Setup):</b><br>
            1. <b>Render.com Dashboard</b> par apni Web Service open karein.<br>
            2. Left menu mein <b>Environment</b> tab par click karein.<br>
            3. <b>Add Environment Variable</b> par click karein:<br>
            &nbsp;&nbsp;• <b>Key:</b> <code>SESSION_DATA</code><br>
            &nbsp;&nbsp;• <b>Value:</b> (Upar wali copy ki hui session key paste karein)<br>
            4. <b>Save Changes</b> par click karein!<br><br>
            🎉 <i>Mubarak ho! Is ke baad Render kitni baar bhi restart ya sleep ho, bot khud-ba-khud login rahega aur kabhi QR nahi maangega!</i>
          </div>
        </div>

        <script>
          function copySession() {
            const ta = document.getElementById('sessionKey');
            ta.select();
            navigator.clipboard.writeText(ta.value).then(() => {
              alert('✅ Session Key Copy Ho Gayi! Ab Render -> Environment mein SESSION_DATA ke tor par paste kar dein.');
            }).catch(() => {
              document.execCommand('copy');
              alert('✅ Session Key Copy Ho Gayi!');
            });
          }
        </script>
      </body>
      </html>
    `);
  } catch (e) {
    res.status(500).send('Error generating session string: ' + e.message);
  }
});

// ---------------- 🔄 RESTORE SESSION FROM CLOUD ENVIRONMENT VARIABLE ----------------
let ignoreEnvSession = false;

function restoreSessionFromEnv() {
  if (ignoreEnvSession) return;
  const sessionData = process.env.SESSION_DATA || process.env.SESSION_ID;
  if (!sessionData || !sessionData.trim()) return;

  const authDir = path.resolve(__dirname, 'auth_info_baileys');
  const credsFile = path.join(authDir, 'creds.json');

  if (fs.existsSync(credsFile)) return; // Already exists on disk

  try {
    if (!fs.existsSync(authDir)) {
      fs.mkdirSync(authDir, { recursive: true });
    }

    let parsedContent = null;
    const raw = sessionData.trim();
    if (raw.startsWith('{')) {
      parsedContent = raw;
    } else {
      parsedContent = Buffer.from(raw, 'base64').toString('utf8');
    }

    // Verify it parses as valid JSON
    JSON.parse(parsedContent);
    fs.writeFileSync(credsFile, parsedContent, 'utf8');
    console.log('🎉 [PERMANENT SESSION RESTORED] Loaded credentials from SESSION_DATA env! No QR scan needed.');
  } catch (err) {
    console.error('❌ [SESSION RESTORE ERROR]: Invalid SESSION_DATA format:', err.message);
  }
}

// ---------------- ⚡ 24/7 DOMAIN & CLOUD KEEP-ALIVE AUTO-PINGER ----------------
const keepAliveUrl = process.env.APP_URL || process.env.DOMAIN_URL || process.env.HOST_URL || process.env.RENDER_EXTERNAL_URL;
if (keepAliveUrl) {
  const targetPingUrl = keepAliveUrl.replace(/\/$/, '') + '/health';
  console.log(`⚡ [24/7 DOMAIN KEEP-ALIVE] Auto-pinger active for: ${targetPingUrl}`);
  setInterval(async () => {
    try {
      await fetch(targetPingUrl, { signal: AbortSignal.timeout(10000) });
      console.log(`💓 [DOMAIN KEEP-ALIVE] Pinged ${targetPingUrl} successfully`);
    } catch (e) {}
  }, 5 * 60 * 1000); // Ping every 5 minutes to prevent sleep
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`🌐 Web Dashboard & QR Scanner available on port ${PORT}`);
});

// ---------------- 🤖 BAILEYS WHATSAPP CLIENT INITIALIZATION ----------------
let isStartingBot = false;

async function startBot() {
  if (isStartingBot) return;
  isStartingBot = true;

  try {
    if (sock) {
      try { sock.ev.removeAllListeners(); } catch (e) {}
      try { sock.ws?.close(); } catch (e) {}
    }

    // 1. Restore credentials from SESSION_DATA if running on cloud container
    restoreSessionFromEnv();

    const { state, saveCreds } = await useMultiFileAuthState(path.resolve(__dirname, 'auth_info_baileys'));
    let version = [2, 3000, 1057620564];
    let isLatest = false;
    try {
      const waInfo = await fetchLatestWaWebVersion();
      if (waInfo?.version && waInfo.isLatest) {
        version = waInfo.version;
        isLatest = true;
      } else {
        const bInfo = await fetchLatestBaileysVersion();
        if (bInfo?.version && bInfo.isLatest) {
          version = bInfo.version;
          isLatest = true;
        }
      }
    } catch (e) {}
    console.log(`⚡ Using WA v${version.join('.')}, isLatest: ${isLatest}`);

    sock = makeWASocket({
      version,
      logger: pino({ level: 'silent' }),
      auth: state,
      printQRInTerminal: false,
      markOnlineOnConnect: Boolean(!config.stealthMode && config.alwaysOnline),
      browser: ['Ubuntu', 'Chrome', '20.0.04'],
      syncFullHistory: false,
      generateHighQualityLinkPreview: false,
      keepAliveIntervalMs: 25000,
      connectTimeoutMs: 60000,
      defaultQueryTimeoutMs: 60000,
      retryRequestDelayMs: 300,
      maxMsgRetryCount: 5,
      getMessage: async (key) => {
        const storeKey = `${key.remoteJid}:${key.id}`;
        const cached = liveMessageStore.get(storeKey) || liveMessageStore.get(key.id);
        if (cached?.rawMessage) return cached.rawMessage;
        if (cached?.mediaType === 'image') return { imageMessage: { caption: cached.caption || '' } };
        if (cached?.mediaType === 'video') return { videoMessage: { caption: cached.caption || '' } };
        if (cached?.mediaType === 'audio') return { audioMessage: { ptt: cached.ptt } };
        if (cached?.text) return { conversation: cached.text };
        return { conversation: '' };
      }
    });

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', async (update) => {
      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        currentQrRaw = qr;
        try {
          currentQrDataUrl = await QRCode.toDataURL(qr);
        } catch (e) {
          currentQrDataUrl = null;
        }
        connectionStatus = 'Scan QR Code to Connect';
        console.log('\n📱 --- SCAN QR CODE BELOW OR OPEN http://localhost:' + PORT + ' ---');
        qrcodeTerminal.generate(qr, { small: true });
      }

      if (connection === 'close') {
        isStartingBot = false;
        const statusCode = lastDisconnect?.error?.output?.statusCode;
        const isLoggedOut = statusCode === DisconnectReason.loggedOut || statusCode === 401;
        connectionStatus = isLoggedOut ? 'Session Expired. Generating fresh QR...' : `Disconnected (${statusCode || 'Unknown'}). Reconnecting...`;
        connectedUser = null;
        currentQrDataUrl = null;
        console.log(`❌ Connection closed. Reason: ${statusCode}.`);

        if (isLoggedOut) {
          ignoreEnvSession = true;
          console.log('🔄 [401 LOGGED OUT] Purging invalid session & disabling expired env SESSION_DATA to generate fresh QR...');
          try {
            const authDir = path.resolve(__dirname, 'auth_info_baileys');
            if (fs.existsSync(authDir)) {
              fs.rmSync(authDir, { recursive: true, force: true });
            }
          } catch (e) {}
          setTimeout(() => {
            startBot();
          }, 1500);
        } else {
          setTimeout(() => {
            startBot();
          }, 3000);
        }
      } else if (connection === 'open') {
        isStartingBot = false;
        connectionStatus = '🟢 Connected & Active!';
        connectedUser = sock.user;
        currentQrDataUrl = null;
        console.log('✅ WhatsApp Super Bot Pro Connected Successfully!');
        console.log(`👑 Connected Account: ${sock.user?.id?.split(':')[0] || 'User'}`);
        loadViewOnceFromDisk();
        if (config.stealthMode) {
          config.alwaysOnline = false;
          sock.sendPresenceUpdate('unavailable').catch(() => {});
          sock.updateLastSeenPrivacy('none').catch(() => {});
          sock.updateOnlinePrivacy('match_last_seen').catch(() => {});
          sock.updateReadReceiptsPrivacy('none').catch(() => {});
          console.log('🥷 [STEALTH MODE ACTIVE] Online = HIDDEN | Last Seen = Nobody | Read Receipts = None');
        } else if (config.ghostPrivacy) {
          sock.updateReadReceiptsPrivacy('none')
            .then(() => console.log('👻 [GHOST PRIVACY ACTIVE] Read Receipts = none (No Blue Ticks & Hidden Status Seen)'))
            .catch((e) => console.error('⚠️ Could not set ghostPrivacy:', e?.message || e));
        }
        if (global.alwaysOnlineTimer) clearInterval(global.alwaysOnlineTimer);
        if (!config.stealthMode && config.alwaysOnline) {
          sock.sendPresenceUpdate('available').catch(() => {});
          console.log('🟢 [ALWAYS ONLINE 24/7 ACTIVE] Presence heartbeat started (every 20s)');
        }
        global.alwaysOnlineTimer = setInterval(() => {
          if (!config.stealthMode && config.alwaysOnline && connectedUser && sock) {
            sock.sendPresenceUpdate('available').catch(() => {});
          }
        }, 20000);
      }
    });

    // ---------------- 📩 MESSAGE UPDATE HANDLER (BAILEYS REVOKES) ----------------
    sock.ev.on('messages.update', async (updates) => {
      try {
        for (const update of updates) {
          if (update.update?.message === null || update.update?.protocolMessage) {
            const deletedId = update.key?.id;
            const targetJid = update.key?.remoteJid;
            if (deletedId) {
              handleRevokedMessage(deletedId, targetJid, update.key?.participant);
            }
          }
        }
      } catch (err) {}
    });

    // ---------------- 📵 AUTO CALL REJECT + CUSTOM REPLY ----------------
    sock.ev.on('call', async (calls) => {
      try {
        if (!config.antiCall) return;
        for (const call of calls) {
          if (call.status !== 'offer') continue;
          const callerJid = call.from || call.chatId;
          if (!callerJid) continue;
          try {
            await sock.rejectCall(call.id, callerJid);
            console.log(`📵 [ANTI-CALL] Auto-rejected call (${call.isVideo ? 'Video' : 'Voice'}) from ${callerJid}`);
          } catch (rErr) {
            console.error('⚠️ [ANTI-CALL] rejectCall error:', rErr?.message || rErr);
          }

          // Deduplicate strictly per unique call.id so every new call gets rejected + replied
          if (recentCallRejectMap.has(call.id)) continue;
          recentCallRejectMap.set(call.id, Date.now());
          if (recentCallRejectMap.size > 500) {
            const firstKey = recentCallRejectMap.keys().next().value;
            recentCallRejectMap.delete(firstKey);
          }

          await sock.sendMessage(callerJid, {
            text: `Please leave a text. I'll reply soon.`
          }).catch(() => {});
        }
      } catch (e) {}
    });

    // ---------------- 👁️ VIEW-ONCE OPENED RECEIPT LISTENER ----------------
    sock.ev.on('message-receipt.update', async (receipts) => {
      try {
        for (const rec of receipts) {
          const msgId = rec.key?.id;
          if (!msgId) continue;
          const cached = liveMessageStore.get(msgId) || lastViewOnceMap.get(msgId);
          if (cached && cached.isViewOnce && !cached.forwardedToOwner && config.viewOnceAuto) {
            console.log(`👁️ [VIEW-ONCE OPENED] Forwarding ${msgId} permanently to owner DM...`);
            sendAutoViewOnceToOwner(cached).catch(() => {});
          }
        }
      } catch (e) {}
    });

    // ---------------- 📩 MESSAGE HANDLER (MESSAGES.UPSERT) ----------------
    sock.ev.on('messages.upsert', async ({ messages, type }) => {
      try {
        if (type !== 'notify' && type !== 'append') return;

        for (const msg of messages) {
          if (!msg.message) {
            if (msg.messageStubType || msg.key?.id) {
              console.log(`⚠️ [STUB/EMPTY MSG] From: ${msg.key?.remoteJid} | stubType: ${msg.messageStubType} | id: ${msg.key?.id}`);
            }
            continue;
          }

          const remoteJid = msg.key.remoteJid;
          if (remoteJid === 'status@broadcast') {
            // Silently cache status without sending any read receipt!
            cacheIncomingStatus(msg);
            continue;
          }
          if (
            !remoteJid ||
            remoteJid.endsWith('@broadcast') ||
            remoteJid.endsWith('@newsletter')
          ) {
            continue;
          }

          const rawKeys = Object.keys(msg.message).filter(k => k !== 'messageContextInfo');
          if (rawKeys.length > 0 && !rawKeys.includes('conversation') && !rawKeys.includes('extendedTextMessage')) {
            console.log(`📨 [PACKET] From: ${remoteJid} | fromMe: ${Boolean(msg.key.fromMe)} | Keys: ${rawKeys.join(', ')}`);
          }

          const isGroup = remoteJid.endsWith('@g.us');
          const isFromMe = Boolean(msg.key.fromMe);
          const senderJid = msg.key.participant || msg.participant || (!isGroup ? remoteJid : '') || remoteJid;

          const unwrapped = unwrapMessage(msg.message) || {};
          const text = extractText(msg.message);
          const trimmedText = text.trim();

          // ---------------- ✏️ 0. DETECT EDITED MESSAGES (GHOST ANTI-EDIT) ----------------
          const editedProto =
            msg.message?.editedMessage?.message?.protocolMessage ||
            msg.message?.ephemeralMessage?.message?.editedMessage?.message?.protocolMessage ||
            (msg.message?.protocolMessage?.editedMessage ? msg.message.protocolMessage : null);

          if (editedProto && editedProto.editedMessage && editedProto.key?.id) {
            const origId = editedProto.key.id;
            const targetJid = editedProto.key.remoteJid || remoteJid;
            const newEditedText = extractText(editedProto.editedMessage).trim();
            if (!isFromMe && newEditedText) {
              handleEditedMessage(origId, targetJid, editedProto.key.participant || senderJid, newEditedText, msg.pushName || '').catch(() => {});
            }
            continue;
          }

          // ---------------- 🗑️ 1. DETECT REVOKED / DELETED MESSAGES (PRIORITY #1) ----------------
          const protocolMsg =
            msg.message?.protocolMessage ||
            unwrapped?.protocolMessage ||
            msg.message?.ephemeralMessage?.message?.protocolMessage ||
            msg.message?.viewOnceMessage?.message?.protocolMessage;

          if (protocolMsg && protocolMsg.key?.id) {
            const deletedId = protocolMsg.key.id;
            const targetJid = protocolMsg.key.remoteJid || remoteJid;
            handleRevokedMessage(deletedId, targetJid, protocolMsg.key.participant || msg.key.participant || senderJid);
            continue;
          }

          if (protocolMsg) continue;

          // Ignore pure reaction / poll / key-distribution packets ONLY if they contain NO media and NO text
          const hasAnyMediaInPacket = Boolean(extractAnyMedia(msg.message));
          if (
            !hasAnyMediaInPacket &&
            !trimmedText &&
            (
              unwrapped.reactionMessage ||
              msg.message?.reactionMessage ||
              unwrapped.pollUpdateMessage ||
              msg.message?.pollUpdateMessage ||
              unwrapped.senderKeyDistributionMessage ||
              msg.message?.senderKeyDistributionMessage
            )
          ) {
            continue;
          }

          // ---------------- 💾 2. CACHE INCOMING MESSAGE & MEDIA BUFFER ----------------
          const cachedEntry = cacheMessageEntry(remoteJid, msg, trimmedText, unwrapped);
          if (cachedEntry?.mediaType) {
            console.log(`📦 [MEDIA CACHED] Type: ${cachedEntry.mediaType} | ViewOnce: ${cachedEntry.isViewOnce} | From: ${remoteJid} | ID: ${cachedEntry.id}`);
          }

          // Ignore synced historical messages older than 3 minutes (180s)
          const msgTime = Number(msg.messageTimestamp || 0);
          if (msgTime > 0) {
            const nowSec = Math.floor(Date.now() / 1000);
            if ((nowSec - msgTime) > 180) continue;
          }

          const isOwner = isUserOwner(msg, remoteJid);
          const hasCommandAccess = await isUserAdminOrOwner(msg, remoteJid);

          if (trimmedText) {
            console.log(`📩 [MSG] From: ${msg.key.participant || remoteJid} | fromMe: ${isFromMe} | isOwner: ${isOwner} | hasAccess: ${hasCommandAccess} | Text: "${trimmedText}"`);
          }

        // ---------------- 🎮 3. COMMAND HANDLING (ADMINS & OWNER ONLY) ----------------
        const validPrefixes = ['.', '!', '/', '#', config.prefix].filter(Boolean);
        let usedPrefix = null;
        for (const p of validPrefixes) {
          if (trimmedText.startsWith(p)) {
            usedPrefix = p;
            break;
          }
        }

        if (usedPrefix) {
          const rawCommand = trimmedText.slice(usedPrefix.length).trim();
          let args = rawCommand.split(/\s+/);
          let command = args[0]?.toLowerCase();
          let param = args[1]?.toLowerCase();
          let query = rawCommand.slice(command?.length || 0).trim();

          // Support .ai@user or .ai@923... syntax directly
          if (command && command.startsWith('ai@')) {
            const afterAt = command.slice(2); // '@...'
            command = 'ai';
            param = afterAt.toLowerCase();
            query = `${afterAt} ${query}`.trim();
          }

          // 🔒 STRICT ADMINS & OWNER ONLY (SILENT GHOST MODE):
          // Non-owners / Non-admins receive ZERO response (Ghost Mode - bot remains 100% silent so no one knows a bot exists)
          if (!hasCommandAccess) {
            console.log(`🔇 [SILENT GHOST IGNORE] Command ignored from unauthorized user: ${msg.key.participant || remoteJid} | Command: "${trimmedText}"`);
            continue;
          }

          // ==========================================
          // 🎨 1. MEDIA & RECOVERY TOOLS
          // ==========================================

          // ==========================================
          // 🎨 1. MEDIA & RECOVERY TOOLS
          // ==========================================

          // .deleterecovery / .deletedrecovery / .antidelete / .deleted / .recovery (Recover Deleted Text, Photos, Videos & Audio)
          if (
            command === 'deleterecovery' ||
            command === 'deletedrecovery' ||
            command === 'antidelete' ||
            command === 'deleted' ||
            command === 'recovery' ||
            command === 'deletedmsg' ||
            command === 'revoked'
          ) {
            // Check for auto-mode toggle: .antidelete on / off or .antidelete auto on / off
            if (param === 'on' || param === '1' || (param === 'auto' && (args[2]?.toLowerCase() === 'on' || !args[2]))) {
              config.antiDeleteAuto = true;
              savePersistentSettings();
              await sock.sendMessage(
                remoteJid,
                {
                  text: `╔════════════════════════════╗\n` +
                        `   🗑️ *AUTO ANTI-DELETE ON* 🗑️\n` +
                        `╚════════════════════════════╝\n\n` +
                        `⚡ *Status:* 🟢 Active\n\n` +
                        `Jab bhi koi chat ya group mein message delete karega, bot usay foran recover kar ke chat mein post kar dega! 👑`
                },
                isFromMe ? undefined : { quoted: msg }
              ).catch(() => {});
              continue;
            } else if (param === 'off' || param === '0' || (param === 'auto' && args[2]?.toLowerCase() === 'off')) {
              config.antiDeleteAuto = false;
              savePersistentSettings();
              await sock.sendMessage(
                remoteJid,
                {
                  text: `🔴 *Auto Anti-Delete is now OFF!*\n\n(Aap abhi bhi \`${config.prefix}deleterecovery\` se manually koi bhi deleted msg recover kar sakte hain).`
                },
                isFromMe ? undefined : { quoted: msg }
              ).catch(() => {});
              continue;
            }

            try {
              const ctx = getContextInfo(msg.message);
              const quotedStanzaId = ctx?.stanzaId;
              let targetDeleted = null;
              const cleanChat = extractCleanNumber(remoteJid);

              // Priority 1: Check if user quoted a specific message / deleted bubble
              if (quotedStanzaId) {
                targetDeleted =
                  liveMessageStore.get(`${remoteJid}:${quotedStanzaId}`) ||
                  (cleanChat ? liveMessageStore.get(`${cleanChat}:${quotedStanzaId}`) : null) ||
                  liveMessageStore.get(quotedStanzaId);

                if (!targetDeleted) {
                  for (const [k, v] of liveMessageStore.entries()) {
                    if (v.id === quotedStanzaId || k.endsWith(`:${quotedStanzaId}`)) {
                      targetDeleted = v;
                      break;
                    }
                  }
                }
                if (!targetDeleted) {
                  const allDeleted = [
                    ...(deletedHistoryMap.get(remoteJid) || []),
                    ...(cleanChat && deletedHistoryMap.has(cleanChat) ? deletedHistoryMap.get(cleanChat) : []),
                    ...(deletedHistoryMap.get('_global_') || [])
                  ];
                  targetDeleted = allDeleted.find(item => item.id === quotedStanzaId);
                }
              }

              // Priority 2: Check deletedHistoryMap for this chat
              if (!targetDeleted) {
                const chatList = deletedHistoryMap.get(remoteJid) || (cleanChat && deletedHistoryMap.has(cleanChat) ? deletedHistoryMap.get(cleanChat) : null);
                if (chatList && chatList.length > 0) {
                  const indexChoice = parseInt(query.trim(), 10);
                  if (!isNaN(indexChoice) && indexChoice > 0 && indexChoice <= chatList.length) {
                    targetDeleted = chatList[indexChoice - 1];
                  } else {
                    targetDeleted = chatList[0]; // Most recent deleted
                  }
                }
              }

              // Priority 3: Scan liveMessageStore for any message marked isDeleted in this chat
              if (!targetDeleted) {
                const chatDeleted = Array.from(liveMessageStore.values())
                  .filter(e => (e.remoteJid === remoteJid || e.cleanChat === cleanChat) && e.isDeleted)
                  .reverse();
                if (chatDeleted.length > 0) {
                  targetDeleted = chatDeleted[0];
                }
              }

              // Priority 4: Check global deleted history
              if (!targetDeleted && deletedHistoryMap.has('_global_') && deletedHistoryMap.get('_global_').length > 0) {
                targetDeleted = deletedHistoryMap.get('_global_')[0];
              }

              // Priority 5: Fallback to the latest message received from other participant in this chat
              if (!targetDeleted) {
                const recentMsgs = Array.from(liveMessageStore.values())
                  .filter(e => (e.remoteJid === remoteJid || e.cleanChat === cleanChat) && e.id !== msg.key.id)
                  .reverse();
                if (recentMsgs.length > 0) {
                  targetDeleted = recentMsgs[0];
                }
              }

              if (!targetDeleted) {
                await sock.sendMessage(
                  remoteJid,
                  {
                    text: `⚠️ *Is chat mein koi deleted message nahi mila!*\n\n` +
                          `👉 *Tips:*\n` +
                          `1. Jo message delete hua ho usko reply (quote) kar ke \`${config.prefix}deleterecovery\` likhein.\n` +
                          `2. Ya kisi ke msg delete karte hi foran \`${config.prefix}deleterecovery\` send karein.\n` +
                          `3. Auto-recover ke liye: \`${config.prefix}antidelete on\` activate karein.`
                  },
                  isFromMe ? undefined : { quoted: msg }
                ).catch(() => {});
                continue;
              }

              const timeStr = new Date(targetDeleted.timestamp || Date.now()).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
              const senderTag = targetDeleted.participant ? `@${extractCleanNumber(targetDeleted.participant)}` : 'User';
              const mentions = targetDeleted.participant ? [targetDeleted.participant] : [];

              // If deleted message was a Photo/Image
              if (targetDeleted.mediaType === 'image') {
                let imgBuf = targetDeleted.mediaBuffer;
                if (!imgBuf && targetDeleted.mediaMessage) {
                  imgBuf = await downloadMedia(targetDeleted.mediaMessage, 'image').catch(() => null);
                }
                if (imgBuf) {
                  await sock.sendMessage(
                    remoteJid,
                    {
                      image: imgBuf,
                      caption: `╔════════════════════════╗\n   🗑️ *DELETED PHOTO RECOVERED* 🗑️\n╚════════════════════════╝\n\n` +
                               `👤 *Sender:* ${senderTag} (${targetDeleted.pushName})\n` +
                               `🕒 *Sent Time:* ${timeStr}\n` +
                               (targetDeleted.caption ? `📝 *Caption:* ${targetDeleted.caption}\n\n` : '\n') +
                               `👑 *Recovered by WhatsApp Super Bot Pro*`,
                      mimetype: targetDeleted.mimetype || 'image/jpeg',
                      mentions
                    },
                    isFromMe ? undefined : { quoted: msg }
                  ).catch(() => {});
                  console.log(`🗑️ Sent recovered deleted image to ${remoteJid}`);
                  continue;
                }
              }

              // If deleted message was a Video
              if (targetDeleted.mediaType === 'video') {
                let vidBuf = targetDeleted.mediaBuffer;
                if (!vidBuf && targetDeleted.mediaMessage) {
                  vidBuf = await downloadMedia(targetDeleted.mediaMessage, 'video').catch(() => null);
                }
                if (vidBuf) {
                  await sock.sendMessage(
                    remoteJid,
                    {
                      video: vidBuf,
                      caption: `╔════════════════════════╗\n   🗑️ *DELETED VIDEO RECOVERED* 🗑️\n╚════════════════════════╝\n\n` +
                               `👤 *Sender:* ${senderTag} (${targetDeleted.pushName})\n` +
                               `🕒 *Sent Time:* ${timeStr}\n` +
                               (targetDeleted.caption ? `📝 *Caption:* ${targetDeleted.caption}\n\n` : '\n') +
                               `👑 *Recovered by WhatsApp Super Bot Pro*`,
                      mimetype: targetDeleted.mimetype || 'video/mp4',
                      mentions
                    },
                    isFromMe ? undefined : { quoted: msg }
                  ).catch(() => {});
                  console.log(`🗑️ Sent recovered deleted video to ${remoteJid}`);
                  continue;
                }
              }

              // If deleted message was an Audio / Voice Note
              if (targetDeleted.mediaType === 'audio') {
                let audBuf = targetDeleted.mediaBuffer;
                if (!audBuf && targetDeleted.mediaMessage) {
                  audBuf = await downloadMedia(targetDeleted.mediaMessage, 'audio').catch(() => null);
                }
                if (audBuf) {
                  await sock.sendMessage(
                    remoteJid,
                    {
                      text: `╔════════════════════════╗\n   🗑️ *DELETED AUDIO RECOVERED* 🗑️\n╚════════════════════════╝\n\n` +
                            `👤 *Sender:* ${senderTag} (${targetDeleted.pushName})\n` +
                            `🕒 *Sent Time:* ${timeStr}\n` +
                            `⏳ *Playing recovered voice note below...*`,
                      mentions
                    },
                    isFromMe ? undefined : { quoted: msg }
                  ).catch(() => {});
                  await sock.sendMessage(
                    remoteJid,
                    {
                      audio: audBuf,
                      mimetype: targetDeleted.mimetype || 'audio/mp4',
                      ptt: targetDeleted.ptt ?? true
                    },
                    isFromMe ? undefined : { quoted: msg }
                  ).catch(() => {});
                  continue;
                }
              }

              // If deleted message was a Sticker
              if (targetDeleted.mediaType === 'sticker') {
                let stkBuf = targetDeleted.mediaBuffer;
                if (!stkBuf && targetDeleted.mediaMessage) {
                  stkBuf = await downloadMedia(targetDeleted.mediaMessage, 'sticker').catch(() => null);
                }
                if (stkBuf) {
                  await sock.sendMessage(
                    remoteJid,
                    {
                      text: `🗑️ *Deleted Sticker from ${senderTag} (${timeStr}):*`,
                      mentions
                    },
                    isFromMe ? undefined : { quoted: msg }
                  ).catch(() => {});
                  await sock.sendMessage(remoteJid, { sticker: stkBuf }, isFromMe ? undefined : { quoted: msg }).catch(() => {});
                  continue;
                }
              }

              // If deleted message was a Document
              if (targetDeleted.mediaType === 'document') {
                let docBuf = targetDeleted.mediaBuffer;
                if (!docBuf && targetDeleted.mediaMessage) {
                  docBuf = await downloadMedia(targetDeleted.mediaMessage, 'document').catch(() => null);
                }
                if (docBuf) {
                  await sock.sendMessage(
                    remoteJid,
                    {
                      document: docBuf,
                      mimetype: targetDeleted.mimetype || 'application/octet-stream',
                      fileName: targetDeleted.fileName || 'recovered_file',
                      caption: `🗑️ *Deleted Document from ${senderTag} (${timeStr})*`,
                      mentions
                    },
                    isFromMe ? undefined : { quoted: msg }
                  ).catch(() => {});
                  continue;
                }
              }

              // If deleted message was Text
              const deletedText = targetDeleted.text || '(No text content)';
              await sock.sendMessage(
                remoteJid,
                {
                  text: deletedText,
                  mentions
                },
                isFromMe ? undefined : { quoted: msg }
              ).catch(() => {});
              console.log(`🗑️ Sent recovered deleted text to ${remoteJid}`);
            } catch (err) {
              console.error('Delete recovery error:', err);
              await sock.sendMessage(remoteJid, { text: `❌ Message recover karne mein masla aya: ${err.message}` }).catch(() => {});
            }
            continue;
          }

          // .view / .viewonce / .vv / .vo / .rvo / .antivo / .reveal / .open (Unlock View Once Media)
          if (
            command === 'view' ||
            command === 'viewonce' ||
            command === 'vv' ||
            command === 'vo' ||
            command === 'rvo' ||
            command === 'antivo' ||
            command === 'reveal' ||
            command === 'open' ||
            command === 'unlock'
          ) {
            // Check for auto-mode toggle: .viewonce auto on / off
            if (param === 'auto' || param === 'on' || param === 'off') {
              const isTurnOn = param === 'on' || (param === 'auto' && (args[2]?.toLowerCase() === 'on' || !args[2]));
              const isTurnOff = param === 'off' || (param === 'auto' && args[2]?.toLowerCase() === 'off');

              if (isTurnOn) {
                config.viewOnceAuto = true;
                savePersistentSettings();
                await sock.sendMessage(
                  remoteJid,
                  {
                    text: `╔════════════════════════════╗\n` +
                          `   🔓 *AUTO VIEW-ONCE ON* 🔓\n` +
                          `╚════════════════════════════╝\n\n` +
                          `⚡ *Status:* 🟢 Active\n\n` +
                          `Jab bhi kisi chat ya group mein koi View Once photo/video send karega, bot usay automatically unmask kar ke Owner ke DM mein bhej dega! 👑`
                  },
                  isFromMe ? undefined : { quoted: msg }
                ).catch(() => {});
                continue;
              } else if (isTurnOff) {
                config.viewOnceAuto = false;
                savePersistentSettings();
                await sock.sendMessage(
                  remoteJid,
                  {
                    text: `🔴 *Auto View-Once is now OFF!*\n\n(Aap abhi bhi \`${config.prefix}view\` ya \`${config.prefix}vo\` se manually View Once photos/videos unlock kar sakte hain).`
                  },
                  isFromMe ? undefined : { quoted: msg }
                ).catch(() => {});
                continue;
              }
            }

            try {
              const ctx = getContextInfo(msg.message);
              const quotedStanzaId = ctx?.stanzaId;
              const quotedMsg = ctx?.quotedMessage;
              const cleanChat = extractCleanNumber(remoteJid);

              let targetVo = null;

              // STEP 1: If user replied/quoted a specific message, check it first
              if (quotedMsg) {
                const extracted = extractAnyMedia(quotedMsg);
                if (extracted && extracted.media && extracted.type) {
                  targetVo = {
                    id: quotedStanzaId || `quoted_${Date.now()}`,
                    remoteJid,
                    participant: ctx?.participant || remoteJid,
                    mediaType: extracted.type,
                    mediaMessage: extracted.media,
                    caption: extracted.caption || '',
                    mimetype: extracted.mimetype,
                    fileName: extracted.fileName,
                    ptt: extracted.ptt,
                    isViewOnce: true
                  };
                }
              }

              if (!targetVo && quotedStanzaId) {
                const directFile = [
                  path.join(MEDIA_CACHE_DIR, `${quotedStanzaId}.jpg`),
                  path.join(MEDIA_CACHE_DIR, `${quotedStanzaId}.mp4`),
                  path.join(MEDIA_CACHE_DIR, `${quotedStanzaId}.mp3`),
                  path.join(MEDIA_CACHE_DIR, `${quotedStanzaId}.bin`)
                ].find(f => fs.existsSync(f));

                if (directFile) {
                  const ext = path.extname(directFile).toLowerCase();
                  const mType = (ext === '.jpg' || ext === '.jpeg') ? 'image' : (ext === '.mp4') ? 'video' : 'audio';
                  targetVo = {
                    id: quotedStanzaId,
                    remoteJid,
                    mediaType: mType,
                    mediaBuffer: fs.readFileSync(directFile),
                    bufferFile: directFile
                  };
                }
              }

              if (!targetVo && quotedStanzaId) {
                const candidate =
                  liveMessageStore.get(`${remoteJid}:${quotedStanzaId}`) ||
                  (cleanChat ? liveMessageStore.get(`${cleanChat}:${quotedStanzaId}`) : null) ||
                  liveMessageStore.get(quotedStanzaId) ||
                  (viewOnceByChat.has(remoteJid) ? viewOnceByChat.get(remoteJid).find(e => e.id === quotedStanzaId && e.mediaType) : null) ||
                  (cleanChat && viewOnceByChat.has(cleanChat) ? viewOnceByChat.get(cleanChat).find(e => e.id === quotedStanzaId && e.mediaType) : null) ||
                  lastViewOnceMap.get(quotedStanzaId);

                if (candidate && candidate.mediaType) {
                  targetVo = candidate;
                }

                if (!targetVo) {
                  for (const [k, v] of liveMessageStore.entries()) {
                    if ((v.id === quotedStanzaId || k.endsWith(`:${quotedStanzaId}`)) && v.mediaType) {
                      targetVo = v;
                      break;
                    }
                  }
                }
              }

              // STEP 2: Unquoted .view — search STRICTLY within THIS chat (LID + PN safe, media + deleted text)
              if (!targetVo) {
                const remoteJidAlt = msg.key.remoteJidAlt || null;
                const cleanChatAlt = extractCleanNumber(remoteJidAlt || '');
                const chatKeys = Array.from(new Set([remoteJid, cleanChat, remoteJidAlt, cleanChatAlt].filter(Boolean)));
                const chatKeySet = new Set(chatKeys);

                const matchesThisChat = (entry) => {
                  if (!entry) return false;
                  return (
                    (entry.remoteJid && chatKeySet.has(entry.remoteJid)) ||
                    (entry.cleanChat && chatKeySet.has(entry.cleanChat)) ||
                    (entry.remoteJidAlt && chatKeySet.has(entry.remoteJidAlt)) ||
                    (entry.cleanChatAlt && chatKeySet.has(entry.cleanChatAlt))
                  );
                };

                const chatCandidates = [];
                const seenIds = new Set();

                const addCandidate = (item) => {
                  if (!item || !item.id) return;
                  if (!item.mediaType && !(item.isDeleted && item.text)) return;
                  if (seenIds.has(item.id)) return;
                  seenIds.add(item.id);
                  chatCandidates.push(item);
                };

                // 2A. Deleted messages (media + text) in THIS chat
                for (const k of chatKeys) {
                  for (const d of (deletedHistoryMap.get(k) || [])) {
                    addCandidate(d);
                  }
                }

                // 2B. View-Once media in THIS chat
                for (const k of chatKeys) {
                  for (const v of (viewOnceByChat.get(k) || [])) {
                    if (v && v.mediaType) addCandidate(v);
                  }
                }

                // 2C. Recent liveMessageStore entries strictly in THIS chat
                for (const entry of liveMessageStore.values()) {
                  if (
                    matchesThisChat(entry) &&
                    ((entry.mediaType && (entry.mediaBuffer || entry.bufferFile || entry.mediaMessage || entry.isViewOnce || entry.isDeleted)) ||
                     (entry.isDeleted && entry.text))
                  ) {
                    addCandidate(entry);
                  }
                }

                // 2D. Sort strictly newest first (deletedAt or timestamp)
                chatCandidates.sort((a, b) => {
                  const tA = Number(a.deletedAt || a.timestamp || 0);
                  const tB = Number(b.deletedAt || b.timestamp || 0);
                  return tB - tA;
                });

                if (chatCandidates.length > 0) {
                  const latestSpecial = chatCandidates.find(c => c.isDeleted || c.isViewOnce);
                  targetVo = latestSpecial || chatCandidates[0];
                }
              }

              // NO GLOBAL FALLBACK: never leak media from other chats
              if (!targetVo) {
                await sock.sendMessage(
                  remoteJid,
                  {
                    text: `⚠️ *Is chat mein koi View-Once ya deleted message/media nahi mila!*\n\n` +
                          `👉 *Tareeqay:*\n` +
                          `1. Kisi bhi View-Once photo/video ko reply (quote) kar ke \`${config.prefix}view\` likhein.\n` +
                          `2. Ya is chat mein koi msg/media delete ya view-once hone ke baad foran \`${config.prefix}view\` bhej dein.\n` +
                          `3. Auto View-Once ON hai — har View-Once automatically Kaleem ke personal number par save ho rahi hai! 👑`
                  },
                  isFromMe ? undefined : { quoted: msg }
                ).catch(() => {});
                continue;
              }

              // If the recovered item is a deleted text message (no mediaType), show it directly!
              if (!targetVo.mediaType && targetVo.text) {
                const targetSender = targetVo.pushName ? `${targetVo.pushName} (@${extractCleanNumber(targetVo.participant)})` : (targetVo.participant ? `@${extractCleanNumber(targetVo.participant)}` : 'User');
                const mentions = targetVo.participant ? [targetVo.participant] : [];
                await sock.sendMessage(
                  remoteJid,
                  {
                    text: `🗑️ *Deleted Message Recovered*\n👤 *From:* ${targetSender}\n\n💬 *Message:*\n"${targetVo.text}"`,
                    mentions
                  },
                  isFromMe ? undefined : { quoted: msg }
                ).catch(() => {});
                continue;
              }

              let mediaBuffer = targetVo.mediaBuffer;
              if (!mediaBuffer && targetVo.bufferFile && fs.existsSync(targetVo.bufferFile)) {
                try { mediaBuffer = fs.readFileSync(targetVo.bufferFile); } catch (e) {}
              }

              if (!mediaBuffer && targetVo.id) {
                const possibleFiles = [
                  path.join(MEDIA_CACHE_DIR, `${targetVo.id}.jpg`),
                  path.join(MEDIA_CACHE_DIR, `${targetVo.id}.mp4`),
                  path.join(MEDIA_CACHE_DIR, `${targetVo.id}.mp3`),
                  path.join(MEDIA_CACHE_DIR, `${targetVo.id}.bin`)
                ];
                for (const pf of possibleFiles) {
                  if (fs.existsSync(pf)) {
                    try { mediaBuffer = fs.readFileSync(pf); break; } catch (e) {}
                  }
                }
              }

              if (!mediaBuffer && targetVo.mediaMessage && targetVo.mediaType) {
                mediaBuffer = await downloadMedia(targetVo.mediaMessage, targetVo.mediaType).catch(() => null);
              }

              if (!mediaBuffer && targetVo.rawMessage) {
                mediaBuffer = await downloadMedia(targetVo.rawMessage, targetVo.mediaType).catch(() => null);
              }

              if (!mediaBuffer && quotedMsg) {
                mediaBuffer = await downloadMedia(quotedMsg, targetVo.mediaType).catch(() => null);
              }

              const targetSender = targetVo.pushName ? `${targetVo.pushName} (@${extractCleanNumber(targetVo.participant)})` : (targetVo.participant ? `@${extractCleanNumber(targetVo.participant)}` : 'User');
              const mentions = targetVo.participant ? [targetVo.participant] : [];

              if (!mediaBuffer) {
                // Check if a low-res thumbnail is available to rescue the user
                const fallbackThumb = targetVo.mediaMessage?.jpegThumbnail ||
                                      quotedMsg?.imageMessage?.jpegThumbnail ||
                                      quotedMsg?.videoMessage?.jpegThumbnail;
                if (fallbackThumb && Buffer.isBuffer(fallbackThumb)) {
                  await sock.sendMessage(
                    remoteJid,
                    {
                      image: fallbackThumb,
                      caption: `🔓 *View Once (Recovered Preview)*\n👤 *From:* ${targetSender}\n\n⚠️ Full HD file WhatsApp server par expire ho chuki hai, lekin Bot ne iski preview image recover kar li hai!`,
                      mentions
                    },
                    isFromMe ? undefined : { quoted: msg }
                  ).catch(() => {});
                  continue;
                }

                await sock.sendMessage(
                  remoteJid,
                  { text: '❌ *Media download nahi ho saka!*\n\nYeh message bot ke connect hone se pehle ka hai jis ki decryption key WhatsApp server se expire ho chuki hai. A ainda aane walay tamam View Once photos aur videos bot foran capture kar ke unlock kar dega!' },
                  isFromMe ? undefined : { quoted: msg }
                ).catch(() => {});
                continue;
              }

              const headerText = `🔓 *View Once Unlocked*\n👤 *From:* ${targetSender}${targetVo.caption ? `\n📝 ${targetVo.caption}` : ''}`;

              if (targetVo.mediaType === 'image') {
                await sock.sendMessage(
                  remoteJid,
                  {
                    image: mediaBuffer,
                    caption: headerText,
                    mimetype: targetVo.mimetype || 'image/jpeg',
                    mentions
                  },
                  isFromMe ? undefined : { quoted: msg }
                );
                console.log(`🔓 [VIEW ONCE SENT] Unlocked Image sent to ${remoteJid}`);
              } else if (targetVo.mediaType === 'video') {
                await sock.sendMessage(
                  remoteJid,
                  {
                    video: mediaBuffer,
                    caption: headerText,
                    mimetype: targetVo.mimetype || 'video/mp4',
                    mentions
                  },
                  isFromMe ? undefined : { quoted: msg }
                );
                console.log(`🔓 [VIEW ONCE SENT] Unlocked Video sent to ${remoteJid}`);
              } else if (targetVo.mediaType === 'audio') {
                await sock.sendMessage(
                  remoteJid,
                  {
                    text: headerText,
                    mentions
                  },
                  isFromMe ? undefined : { quoted: msg }
                );
                await sock.sendMessage(
                  remoteJid,
                  {
                    audio: mediaBuffer,
                    mimetype: targetVo.mimetype || 'audio/mp4',
                    ptt: targetVo.ptt ?? true
                  },
                  isFromMe ? undefined : { quoted: msg }
                );
                console.log(`🔓 [VIEW ONCE SENT] Unlocked Audio sent to ${remoteJid}`);
              } else if (targetVo.mediaType === 'document') {
                await sock.sendMessage(
                  remoteJid,
                  {
                    document: mediaBuffer,
                    mimetype: targetVo.mimetype || 'application/octet-stream',
                    fileName: targetVo.fileName || 'unlocked_file',
                    caption: headerText,
                    mentions
                  },
                  isFromMe ? undefined : { quoted: msg }
                );
              } else if (targetVo.mediaType === 'sticker') {
                await sock.sendMessage(
                  remoteJid,
                  { sticker: mediaBuffer },
                  isFromMe ? undefined : { quoted: msg }
                );
              }
            } catch (voErr) {
              console.error('View Once unlock error:', voErr);
              await sock.sendMessage(
                remoteJid,
                { text: `❌ View Once download karne mein masla aya: ${voErr.message}` },
                isFromMe ? undefined : { quoted: msg }
              ).catch(() => {});
            }
            continue;
          }

          // ==========================================
          // ⚙️ 2. BOT SETTINGS & SYSTEM COMMANDS
          // ==========================================

          // .react on / off / status / group / private / own
          if (command === 'react' || command === 'autoreact') {
            if (param === 'on' || param === '1') {
              config.autoReact = true;
              config.reactInGroups = true;
              config.reactInPrivate = true;
              savePersistentSettings();
              await sock.sendMessage(
                remoteJid,
                {
                  text: `╔════════════════════════════╗\n` +
                        `   ⚡ *AUTO-REACT ACTIVATED* ⚡\n` +
                        `╚════════════════════════════╝\n\n` +
                        `• *Master Status:* 🟢 Active (Instant 0ms Latency)\n` +
                        `• *Private Chats:* 🟢 Enabled\n` +
                        `• *Group Chats:* 🟢 Enabled\n\n` +
                        `Bot ab har naye message par random emojis se reaction dega! 😍🔥✨\n\n` +
                        `💡 _Tip: Apne messages par bhi reaction ke liye: \`${config.prefix}react own on\`_`
                },
                isFromMe ? undefined : { quoted: msg }
              ).catch(() => {});
              continue;
            } else if (param === 'off' || param === '0') {
              config.autoReact = false;
              savePersistentSettings();
              await sock.sendMessage(
                remoteJid,
                { text: '🔴 *Auto-React is now OFF!*\n\nBot ab messages par reaction nahi dega.' },
                isFromMe ? undefined : { quoted: msg }
              ).catch(() => {});
              continue;
            } else if (param === 'own') {
              const sub = args[2]?.toLowerCase();
              config.reactToOwnMessages = sub === 'on' || sub === '1' || (sub ? false : !config.reactToOwnMessages);
              savePersistentSettings();
              await sock.sendMessage(
                remoteJid,
                { text: `⚡ *React to Own Messages:* ${config.reactToOwnMessages ? '🟢 ON' : '🔴 OFF'}` },
                isFromMe ? undefined : { quoted: msg }
              ).catch(() => {});
              continue;
            } else if (param === 'group' || param === 'groups') {
              const sub = args[2]?.toLowerCase();
              config.reactInGroups = sub === 'on' || sub === '1' || (sub ? false : !config.reactInGroups);
              savePersistentSettings();
              await sock.sendMessage(
                remoteJid,
                { text: `⚡ *Auto-React in Groups:* ${config.reactInGroups ? '🟢 ON' : '🔴 OFF'}` },
                isFromMe ? undefined : { quoted: msg }
              ).catch(() => {});
              continue;
            } else if (param === 'private' || param === 'dm') {
              const sub = args[2]?.toLowerCase();
              config.reactInPrivate = sub === 'on' || sub === '1' || (sub ? false : !config.reactInPrivate);
              savePersistentSettings();
              await sock.sendMessage(
                remoteJid,
                { text: `⚡ *Auto-React in Private Chats:* ${config.reactInPrivate ? '🟢 ON' : '🔴 OFF'}` },
                isFromMe ? undefined : { quoted: msg }
              ).catch(() => {});
              continue;
            } else {
              // Status display
              await sock.sendMessage(
                remoteJid,
                {
                  text: `╔════════════════════════════╗\n` +
                        `   ⚡ *AUTO-REACT SETTINGS* ⚡\n` +
                        `╚════════════════════════════╝\n\n` +
                        `• *Master Status:* ${config.autoReact ? '🟢 Active' : '🔴 Disabled'}\n` +
                        `• *Private Chats:* ${config.reactInPrivate ? '🟢 Active' : '🔴 Disabled'}\n` +
                        `• *Group Chats:* ${config.reactInGroups ? '🟢 Active' : '🔴 Disabled'}\n` +
                        `• *React to Own Messages:* ${config.reactToOwnMessages ? '🟢 Active' : '🔴 Disabled'}\n\n` +
                        `👉 *Commands:*\n` +
                        `• \`${config.prefix}react on\` ➔ Turn ON everywhere\n` +
                        `• \`${config.prefix}react off\` ➔ Turn OFF\n` +
                        `• \`${config.prefix}react own on/off\` ➔ React to own messages\n` +
                        `• \`${config.prefix}react group on/off\` ➔ Groups toggle\n` +
                        `• \`${config.prefix}react private on/off\` ➔ Private chats toggle`
                },
                isFromMe ? undefined : { quoted: msg }
              ).catch(() => {});
              continue;
            }
          }

          // 📵 .anticall on / off (Auto Call Reject + Custom Reply)
          if (command === 'anticall' || command === 'callblock') {
            if (param === 'on' || param === '1') {
              config.antiCall = true;
              savePersistentSettings();
              await sock.sendMessage(
                remoteJid,
                { text: '📵 *Auto Call Reject is now ON!*\n\nAb koi bhi WhatsApp Voice/Video call karega to bot automatically reject kar ke custom message bhej dega.' },
                isFromMe ? undefined : { quoted: msg }
              ).catch(() => {});
              continue;
            } else if (param === 'off' || param === '0') {
              config.antiCall = false;
              savePersistentSettings();
              await sock.sendMessage(
                remoteJid,
                { text: '📞 *Auto Call Reject is now OFF!*\n\nAb calls normal receive hongi.' },
                isFromMe ? undefined : { quoted: msg }
              ).catch(() => {});
              continue;
            } else {
              await sock.sendMessage(
                remoteJid,
                { text: `📵 *Auto Call Reject Status:* ${config.antiCall ? '🟢 ON' : '🔴 OFF'}\n\n👉 \`${config.prefix}anticall on\` ➔ Enable Auto-Reject\n👉 \`${config.prefix}anticall off\` ➔ Disable Auto-Reject` },
                isFromMe ? undefined : { quoted: msg }
              ).catch(() => {});
              continue;
            }
          }

          // 🖼️ .dp / .getdp / .pp (Instant HD Profile Picture Viewer)
          if (command === 'dp' || command === 'getdp' || command === 'pp' || command === 'profilepic') {
            try {
              const ctx = getContextInfo(msg.message);
              const mentioned = ctx?.mentionedJid?.[0];
              const quotedParticipant = ctx?.participant;
              const typedDigits = query.replace(/\D/g, '');

              let targetJid = remoteJid;
              if (typedDigits.length >= 10) {
                targetJid = `${typedDigits}@s.whatsapp.net`;
              } else if (mentioned) {
                targetJid = mentioned;
              } else if (quotedParticipant) {
                targetJid = quotedParticipant;
              }

              let ppUrl = null;
              try {
                ppUrl = await sock.profilePictureUrl(targetJid, 'image');
              } catch (e1) {
                try {
                  ppUrl = await sock.profilePictureUrl(targetJid);
                } catch (e2) {}
              }

              if (!ppUrl) {
                await sock.sendMessage(
                  remoteJid,
                  { text: '🔒 *HD DP nahi mili!*\n\nIs user ki Profile Picture private hai ya set nahi ki hui.' },
                  isFromMe ? undefined : { quoted: msg }
                ).catch(() => {});
                continue;
              }

              const cleanTarget = extractCleanNumber(targetJid);
              await sock.sendMessage(
                remoteJid,
                {
                  image: { url: ppUrl },
                  caption: `🖼️ *HD Profile Picture*\n👤 *Target:* ${cleanTarget ? `@${cleanTarget}` : targetJid}\n👑 *Fetched by Kaleem Bot*`,
                  mentions: targetJid.endsWith('@s.whatsapp.net') || targetJid.endsWith('@lid') ? [targetJid] : []
                },
                isFromMe ? undefined : { quoted: msg }
              );
              console.log(`🖼️ [HD DP SENT] Target: ${targetJid}`);
            } catch (dpErr) {
              await sock.sendMessage(
                remoteJid,
                { text: `❌ DP fetch karne mein error: ${dpErr?.message || 'Unknown error'}` },
                isFromMe ? undefined : { quoted: msg }
              ).catch(() => {});
            }
            continue;
          }

          // 📥 .status / .save / .savestatus (Silent Status Saver - Zero Seen Receipt!)
          if (command === 'status' || command === 'save' || command === 'savestatus') {
            try {
              const ctx = getContextInfo(msg.message);
              const quotedMsg = ctx?.quotedMessage;
              const ownerTarget = sock?.user?.id ? `${sock.user.id.split(':')[0].replace(/\D/g, '')}@s.whatsapp.net` : '923267004137@s.whatsapp.net';

              // Mode 1: List recent silently cached statuses (.status list)
              if (param === 'list' || param === 'all') {
                if (statusHistoryList.length === 0) {
                  await sock.sendMessage(
                    remoteJid,
                    { text: '📥 *Abhi koi recent Status cache nahi hua!*\n\nJaise hi koi contact naya Status lagayega, bot usay silently capture kar lega (bina seen show kiye). Phir `.status 1` ya `.save` se download kar lein!' },
                    isFromMe ? undefined : { quoted: msg }
                  ).catch(() => {});
                  continue;
                }
                const lines = statusHistoryList.slice(0, 12).map((s, idx) => {
                  const t = new Date(s.timestamp).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
                  const icon = s.mediaType === 'image' ? '🖼️' : s.mediaType === 'video' ? '🎬' : '📝';
                  return `*${idx + 1}.* ${icon} *${s.pushName}* (${t})`;
                });
                await sock.sendMessage(
                  remoteJid,
                  {
                    text: `📥 *RECENT SILENT STATUSES* (Zero Seen 👻)\n\n${lines.join('\n')}\n\n👉 Download karne ke liye likhein: \`${config.prefix}status 1\` (ya koi bhi number)`
                  },
                  isFromMe ? undefined : { quoted: msg }
                ).catch(() => {});
                continue;
              }

              let targetStatus = null;

              // Mode 2: User replied directly to a Status message
              if (quotedMsg) {
                const ext = extractAnyMedia(quotedMsg);
                const qText = extractText(quotedMsg).trim();
                if (ext && ext.media && ext.type) {
                  targetStatus = {
                    pushName: ctx?.participant ? `@${extractCleanNumber(ctx.participant)}` : 'Status',
                    participant: ctx?.participant || remoteJid,
                    mediaType: ext.type,
                    mediaMessage: ext.media,
                    rawMessage: quotedMsg,
                    caption: ext.caption || qText || '',
                    mimetype: ext.mimetype,
                    text: qText
                  };
                } else if (qText) {
                  targetStatus = {
                    pushName: ctx?.participant ? `@${extractCleanNumber(ctx.participant)}` : 'Status',
                    participant: ctx?.participant || remoteJid,
                    mediaType: null,
                    text: qText
                  };
                }
              }

              // Mode 3: User passed an index (.status 1, .status 2)
              if (!targetStatus && /^\d+$/.test(param)) {
                const idx = parseInt(param, 10) - 1;
                if (idx >= 0 && idx < statusHistoryList.length) {
                  targetStatus = statusHistoryList[idx];
                }
              }

              // Mode 4: In a private chat, grab that specific friend's latest status; otherwise grab global latest
              if (!targetStatus) {
                const cleanChat = extractCleanNumber(remoteJid);
                const altClean = extractCleanNumber(msg.key.remoteJidAlt || '');
                const senderStatuses =
                  statusBySender.get(remoteJid) ||
                  (cleanChat ? statusBySender.get(cleanChat) : null) ||
                  (msg.key.remoteJidAlt ? statusBySender.get(msg.key.remoteJidAlt) : null) ||
                  (altClean ? statusBySender.get(altClean) : null);

                if (senderStatuses && senderStatuses.length > 0) {
                  targetStatus = senderStatuses[0];
                } else if (statusHistoryList.length > 0) {
                  targetStatus = statusHistoryList[0];
                }
              }

              if (!targetStatus) {
                await sock.sendMessage(
                  remoteJid,
                  { text: `⚠️ *Koi Status nahi mila!*\n\n👉 *Tareeqay:*\n1. Kisi bhi Status par reply kar ke \`${config.prefix}save\` likhein.\n2. \`${config.prefix}status list\` se recent statuses ki list dekhein aur \`${config.prefix}status 1\` se download karein.\n3. Kisi dost ki chat mein \`${config.prefix}status\` likhein.` },
                  isFromMe ? undefined : { quoted: msg }
                ).catch(() => {});
                continue;
              }

              const destJid = (command === 'save' || command === 'savestatus') ? ownerTarget : remoteJid;
              const header = `📥 *SILENT STATUS SAVED* 👻\n👤 *From:* ${targetStatus.pushName}${targetStatus.caption ? `\n📝 *Caption:* ${targetStatus.caption}` : ''}`;

              if (targetStatus.mediaType && (targetStatus.mediaMessage || targetStatus.rawMessage)) {
                const buf = await downloadMedia(targetStatus.mediaMessage || targetStatus.rawMessage, targetStatus.mediaType);
                if (!buf) {
                  await sock.sendMessage(remoteJid, { text: '❌ Status media download nahi ho saka (expire ho chuka ho sakta hai).' }, isFromMe ? undefined : { quoted: msg }).catch(() => {});
                  continue;
                }
                if (targetStatus.mediaType === 'image') {
                  await sock.sendMessage(destJid, { image: buf, caption: header, mimetype: targetStatus.mimetype || 'image/jpeg' });
                } else if (targetStatus.mediaType === 'video') {
                  await sock.sendMessage(destJid, { video: buf, caption: header, mimetype: targetStatus.mimetype || 'video/mp4' });
                } else if (targetStatus.mediaType === 'audio') {
                  await sock.sendMessage(destJid, { text: header }).catch(() => {});
                  await sock.sendMessage(destJid, { audio: buf, mimetype: targetStatus.mimetype || 'audio/mp4', ptt: true });
                }
                if (destJid !== remoteJid) {
                  await sock.sendMessage(remoteJid, { text: '✅ Status silently aapke personal DM mein save kar diya gaya hai! 👻' }, isFromMe ? undefined : { quoted: msg }).catch(() => {});
                }
                console.log(`📥 [STATUS SAVED] From: ${targetStatus.pushName} -> ${destJid}`);
              } else if (targetStatus.text) {
                await sock.sendMessage(destJid, { text: `${header}\n\n💬 *Text:*\n"${targetStatus.text}"` });
              }
            } catch (stErr) {
              await sock.sendMessage(remoteJid, { text: `❌ Status save error: ${stErr?.message || 'Unknown error'}` }, isFromMe ? undefined : { quoted: msg }).catch(() => {});
            }
            continue;
          }

          // ✅ .todo (Personal WhatsApp To-Do List: add | list | done | undone | del | clear)
          if (command === 'todo' || command === 'todos' || command === 'task' || command === 'tasks') {
            const sub = (args[1] || '').toLowerCase();
            const rest = rawCommand.slice(command.length).trim().slice(sub.length).trim();

            if (sub === 'add' || sub === 'new') {
              if (!rest) {
                await sock.sendMessage(remoteJid, { text: `⚠️ Task likhein! Example: \`${config.prefix}todo add Math quiz\`` }, isFromMe ? undefined : { quoted: msg }).catch(() => {});
                continue;
              }
              todoList.push({ text: rest, done: false, createdAt: Date.now() });
              saveTodos();
              await sock.sendMessage(
                remoteJid,
                { text: `✅ *Task Added (#${todoList.length}):*\n⬜ ${rest}\n\n👉 List dekhne ke liye: \`${config.prefix}todo list\`` },
                isFromMe ? undefined : { quoted: msg }
              ).catch(() => {});
              continue;
            }

            if (sub === 'done' || sub === 'complete' || sub === 'tick') {
              const idx = parseInt(rest, 10) - 1;
              if (isNaN(idx) || idx < 0 || idx >= todoList.length) {
                await sock.sendMessage(remoteJid, { text: `⚠️ Sahi task number likhein! Example: \`${config.prefix}todo done 1\`` }, isFromMe ? undefined : { quoted: msg }).catch(() => {});
                continue;
              }
              todoList[idx].done = true;
              saveTodos();
              await sock.sendMessage(
                remoteJid,
                { text: `🎉 *Task #${idx + 1} Completed!*\n✅ ~${todoList[idx].text}~` },
                isFromMe ? undefined : { quoted: msg }
              ).catch(() => {});
              continue;
            }

            if (sub === 'undone' || sub === 'undo') {
              const idx = parseInt(rest, 10) - 1;
              if (isNaN(idx) || idx < 0 || idx >= todoList.length) {
                await sock.sendMessage(remoteJid, { text: `⚠️ Sahi task number likhein! Example: \`${config.prefix}todo undone 1\`` }, isFromMe ? undefined : { quoted: msg }).catch(() => {});
                continue;
              }
              todoList[idx].done = false;
              saveTodos();
              await sock.sendMessage(
                remoteJid,
                { text: `🔄 *Task #${idx + 1} marked pending:*\n⬜ ${todoList[idx].text}` },
                isFromMe ? undefined : { quoted: msg }
              ).catch(() => {});
              continue;
            }

            if (sub === 'del' || sub === 'delete' || sub === 'remove' || sub === 'rm') {
              const idx = parseInt(rest, 10) - 1;
              if (isNaN(idx) || idx < 0 || idx >= todoList.length) {
                await sock.sendMessage(remoteJid, { text: `⚠️ Sahi task number likhein! Example: \`${config.prefix}todo del 1\`` }, isFromMe ? undefined : { quoted: msg }).catch(() => {});
                continue;
              }
              const removed = todoList.splice(idx, 1)[0];
              saveTodos();
              await sock.sendMessage(
                remoteJid,
                { text: `🗑️ *Task Deleted:* ${removed.text}` },
                isFromMe ? undefined : { quoted: msg }
              ).catch(() => {});
              continue;
            }

            if (sub === 'clear') {
              if (rest.toLowerCase() === 'all') {
                todoList = [];
                saveTodos();
                await sock.sendMessage(remoteJid, { text: '🗑️ Poori To-Do list clear kar di gayi hai.' }, isFromMe ? undefined : { quoted: msg }).catch(() => {});
              } else {
                const before = todoList.length;
                todoList = todoList.filter(t => !t.done);
                saveTodos();
                const cleared = before - todoList.length;
                await sock.sendMessage(
                  remoteJid,
                  { text: cleared > 0 ? `🧹 ${cleared} completed tasks remove kar diye gaye hain.` : `ℹ️ Koi completed task nahi tha. Poori list delete karne ke liye \`${config.prefix}todo clear all\` likhein.` },
                  isFromMe ? undefined : { quoted: msg }
                ).catch(() => {});
              }
              continue;
            }

            // Default: .todo or .todo list
            if (todoList.length === 0) {
              await sock.sendMessage(
                remoteJid,
                {
                  text: `✅ *PERSONAL TO-DO LIST*\n\nAbhi koi task saved nahi hai.\n\n👉 *Commands:*\n• \`${config.prefix}todo add Math quiz\`\n• \`${config.prefix}todo list\`\n• \`${config.prefix}todo done 1\`\n• \`${config.prefix}todo del 1\`\n• \`${config.prefix}todo clear\` / \`clear all\``
                },
                isFromMe ? undefined : { quoted: msg }
              ).catch(() => {});
              continue;
            }

            const doneCount = todoList.filter(t => t.done).length;
            const lines = todoList.map((t, i) => `*${i + 1}.* ${t.done ? `✅ ~${t.text}~` : `⬜ ${t.text}`}`);
            await sock.sendMessage(
              remoteJid,
              {
                text: `✅ *PERSONAL TO-DO LIST* (${doneCount}/${todoList.length} Done)\n\n${lines.join('\n')}\n\n👉 Done: \`${config.prefix}todo done 1\` | Del: \`${config.prefix}todo del 1\` | Add: \`${config.prefix}todo add ...\``
              },
              isFromMe ? undefined : { quoted: msg }
            ).catch(() => {});
            continue;
          }

          // 🔁 .loop (Repeat Message with 1s Delay | Safe Max 20 | .loop stop)
          if (command === 'loop' || command === 'repeat') {
            const restRaw = rawCommand.slice(command.length).trim();
            if (param === 'stop' || param === 'cancel' || param === 'off') {
              let stopped = 0;
              for (const state of activeLoopsMap.values()) {
                state.cancelled = true;
                stopped++;
              }
              activeLoopsMap.clear();
              await sock.sendMessage(
                remoteJid,
                { text: stopped > 0 ? `🛑 *Loop Stopped!* (${stopped} active loop cancelled)` : 'ℹ️ Abhi koi loop chal nahi raha.' }
              ).catch((e) => console.error('Loop stop send err:', e?.message));
              continue;
            }

            if (!restRaw) {
              await sock.sendMessage(
                remoteJid,
                {
                  text: `🔁 *LOOP COMMAND USAGE*\n\n` +
                        `1. Isi chat mein:\n   \`${config.prefix}loop "How are You?" 10\`\n` +
                        `2. Kisi number par (03xx ya 923xx):\n   \`${config.prefix}loop 03261985790 "How are You?" 10\`\n` +
                        `3. Kisi @mention par:\n   \`${config.prefix}loop @user "How are You?" 10\`\n` +
                        `4. Loop rokne ke liye:\n   \`${config.prefix}loop stop\`\n\n` +
                        `_(Limit: Max 50 messages | 0.5 sec delay)_`
                }
              ).catch((e) => console.error('Loop usage send err:', e?.message));
              continue;
            }

            try {
              const ctx = getContextInfo(msg.message);
              const mentionedJid = ctx?.mentionedJid?.[0] || null;
              let working = restRaw.replace(/^@\s+/, '@'); // allow ".loop @ 923..."
              let targetJid = remoteJid;
              let mentionTarget = null;

              // Check if first token is a @mention or phone number (+92..., 92..., 03...)
              const firstTokenMatch = working.match(/^([@+]?\d[\d-]{9,16})\s+([\s\S]+)$/);
              if (firstTokenMatch) {
                let digits = firstTokenMatch[1].replace(/\D/g, '');
                if (digits.startsWith('0') && digits.length === 11) {
                  digits = '92' + digits.slice(1); // Auto-convert 03xxxxxxxxx -> 923xxxxxxxxx
                }
                if (mentionedJid && !isGroup) {
                  targetJid = mentionedJid;
                } else if (mentionedJid && isGroup) {
                  targetJid = remoteJid;
                  mentionTarget = mentionedJid;
                } else {
                  targetJid = `${digits}@s.whatsapp.net`;
                }
                working = firstTokenMatch[2].trim();
              } else if (mentionedJid) {
                if (isGroup) {
                  targetJid = remoteJid;
                  mentionTarget = mentionedJid;
                } else {
                  targetJid = mentionedJid;
                }
                working = working.replace(/@\S+\s*/, '').trim();
              }

              // Parse message & count: supports `"msg" 10`, `10 msg`, or `msg 10`
              let loopMsg = '';
              let count = 0;

              const quotedEnd = working.match(/^["'“”]([\s\S]+?)["'“”]\s+(\d+)$/);
              const numStart = working.match(/^(\d+)\s+["'“”]?([\s\S]+?)["'“”]?$/);
              const numEnd = working.match(/^([\s\S]+?)\s+(\d+)$/);

              if (quotedEnd) {
                loopMsg = quotedEnd[1].trim();
                count = parseInt(quotedEnd[2], 10);
              } else if (numStart) {
                count = parseInt(numStart[1], 10);
                loopMsg = numStart[2].trim();
              } else if (numEnd) {
                loopMsg = numEnd[1].replace(/^["'“”]|["'“”]$/g, '').trim();
                count = parseInt(numEnd[2], 10);
              }

              if (!loopMsg || !count || count < 1) {
                await sock.sendMessage(
                  remoteJid,
                  { text: `⚠️ Format sahi likhein!\nExample: \`${config.prefix}loop "How are You?" 10\` ya \`${config.prefix}loop 03261985790 "How are You?" 10\`` }
                ).catch((e) => console.error('Loop format err:', e?.message));
                continue;
              }

              const MAX_LOOP = 50;
              if (count > MAX_LOOP) count = MAX_LOOP;

              const loopId = `${remoteJid}_${Date.now()}`;
              const loopState = { cancelled: false };
              activeLoopsMap.set(loopId, loopState);

              const sendText = mentionTarget
                ? `@${extractCleanNumber(mentionTarget)} ${loopMsg}`
                : loopMsg;
              const mentions = mentionTarget ? [mentionTarget] : [];

              if (targetJid !== remoteJid) {
                await sock.sendMessage(remoteJid, {
                  text: `🔁 *Loop Started!* Sending *${count}x* to *${extractCleanNumber(targetJid) || targetJid}* (0.5s delay)...`
                }).catch(() => {});
              }

              (async () => {
                try {
                  for (let i = 0; i < count; i++) {
                    if (loopState.cancelled || !sock) break;
                    await sock.sendMessage(targetJid, { text: sendText, mentions })
                      .catch((e) => console.error(`⚠️ [LOOP SEND ERR #${i + 1}]:`, e?.message || e));
                    if (i < count - 1 && !loopState.cancelled) {
                      await new Promise(r => setTimeout(r, 500));
                    }
                  }
                } finally {
                  activeLoopsMap.delete(loopId);
                }
              })();
              console.log(`🔁 [LOOP STARTED] ${count}x "${loopMsg}" -> ${targetJid} (0.5s delay)`);
            } catch (loopErr) {
              console.error('Loop handler error:', loopErr?.message || loopErr);
              await sock.sendMessage(remoteJid, { text: `❌ Loop error: ${loopErr?.message || 'Unknown'}` }).catch(() => {});
            }
            continue;
          }

          // ✏️ .antiedit on / off (Ghost Anti-Edit Shield)
          if (command === 'antiedit' || command === 'editrecovery') {
            if (param === 'on' || param === '1') {
              config.antiEdit = true;
              savePersistentSettings();
              await sock.sendMessage(
                remoteJid,
                { text: '✏️ *Ghost Anti-Edit is now ON!*\n\nAb koi bhi message bhej kar Edit karega to uska **Original** aur **New Edited** message dono chupke se aapke personal DM mein aa jayenge! 👑' },
                isFromMe ? undefined : { quoted: msg }
              ).catch(() => {});
              continue;
            } else if (param === 'off' || param === '0') {
              config.antiEdit = false;
              savePersistentSettings();
              await sock.sendMessage(
                remoteJid,
                { text: '🔴 *Ghost Anti-Edit is now OFF!*' },
                isFromMe ? undefined : { quoted: msg }
              ).catch(() => {});
              continue;
            } else {
              await sock.sendMessage(
                remoteJid,
                { text: `✏️ *Ghost Anti-Edit Status:* ${config.antiEdit ? '🟢 ON' : '🔴 OFF'}\n\n👉 \`${config.prefix}antiedit on\` ➔ Enable\n👉 \`${config.prefix}antiedit off\` ➔ Disable` },
                isFromMe ? undefined : { quoted: msg }
              ).catch(() => {});
              continue;
            }
          }

          // ⚡ .trigger (Custom Keyword Auto-Replies: add | del | list | on | off | clear)
          if (command === 'trigger' || command === 'triggers' || command === 'autoreply') {
            const sub = (args[1] || '').toLowerCase();
            const rest = rawCommand.slice(command.length).trim().slice(sub.length).trim();

            if (sub === 'on' || sub === '1') {
              config.triggersEnabled = true;
              savePersistentSettings();
              await sock.sendMessage(remoteJid, { text: '⚡ *Custom Triggers are now ON!*\n\nSaved keywords par bot foran aapka exact reply bhejega.' }, isFromMe ? undefined : { quoted: msg }).catch(() => {});
              continue;
            }
            if (sub === 'off' || sub === '0') {
              config.triggersEnabled = false;
              savePersistentSettings();
              await sock.sendMessage(remoteJid, { text: '🔴 *Custom Triggers are now OFF!*' }, isFromMe ? undefined : { quoted: msg }).catch(() => {});
              continue;
            }
            if (sub === 'add' || sub === 'set') {
              const pipeIdx = rest.indexOf('|');
              if (pipeIdx === -1) {
                await sock.sendMessage(
                  remoteJid,
                  { text: `⚠️ *Format ghalat hai!*\n\n👉 Sahi tareeqa:\n\`${config.prefix}trigger add salam | Walaikum Assalam bhai!\`\n\`${config.prefix}trigger add easypaisa | 03267004137 (Kaleem)\`` },
                  isFromMe ? undefined : { quoted: msg }
                ).catch(() => {});
                continue;
              }
              const kw = rest.slice(0, pipeIdx).trim().toLowerCase();
              const rep = rest.slice(pipeIdx + 1).trim();
              if (!kw || !rep) {
                await sock.sendMessage(remoteJid, { text: '⚠️ Keyword aur reply dono likhna zaroori hai!' }, isFromMe ? undefined : { quoted: msg }).catch(() => {});
                continue;
              }
              customTriggersMap.set(kw, rep);
              saveCustomTriggers();
              await sock.sendMessage(
                remoteJid,
                { text: `✅ *Trigger Saved!*\n\n🔑 *Keyword:* \`${kw}\`\n💬 *Auto-Reply:* ${rep}\n📊 *Total Triggers:* ${customTriggersMap.size}` },
                isFromMe ? undefined : { quoted: msg }
              ).catch(() => {});
              continue;
            }
            if (sub === 'del' || sub === 'delete' || sub === 'remove' || sub === 'rm') {
              const kw = rest.trim().toLowerCase();
              if (!kw || !customTriggersMap.has(kw)) {
                await sock.sendMessage(remoteJid, { text: `⚠️ Keyword \`${kw || '?'}\` nahi mila! \`.trigger list\` se check karein.` }, isFromMe ? undefined : { quoted: msg }).catch(() => {});
                continue;
              }
              customTriggersMap.delete(kw);
              saveCustomTriggers();
              await sock.sendMessage(remoteJid, { text: `🗑️ Trigger \`${kw}\` delete kar diya gaya hai.` }, isFromMe ? undefined : { quoted: msg }).catch(() => {});
              continue;
            }
            if (sub === 'clear') {
              customTriggersMap.clear();
              saveCustomTriggers();
              await sock.sendMessage(remoteJid, { text: '🗑️ Tamam custom triggers clear kar diye gaye hain.' }, isFromMe ? undefined : { quoted: msg }).catch(() => {});
              continue;
            }
            if (sub === 'list' || !sub) {
              if (customTriggersMap.size === 0) {
                await sock.sendMessage(
                  remoteJid,
                  { text: `⚡ *Custom Triggers (${config.triggersEnabled ? '🟢 ON' : '🔴 OFF'})*\n\nAbhi koi trigger saved nahi hai.\n\n👉 *Add karne ke liye:*\n\`${config.prefix}trigger add salam | Walaikum Assalam!\`\n\`${config.prefix}trigger del salam\`\n\`${config.prefix}trigger on / off\`` },
                  isFromMe ? undefined : { quoted: msg }
                ).catch(() => {});
                continue;
              }
              const items = Array.from(customTriggersMap.entries()).map(([k, v], i) => `*${i + 1}.* \`${k}\` ➔ ${v.length > 50 ? v.slice(0, 50) + '...' : v}`);
              await sock.sendMessage(
                remoteJid,
                { text: `⚡ *SAVED TRIGGERS* (${config.triggersEnabled ? '🟢 ON' : '🔴 OFF'})\n\n${items.join('\n')}\n\n👉 Add: \`${config.prefix}trigger add word | reply\`\n👉 Delete: \`${config.prefix}trigger del word\`` },
                isFromMe ? undefined : { quoted: msg }
              ).catch(() => {});
              continue;
            }
          }

          // 🥷 .stealth on / off (Full Invisible Mode: Hide Online + Hide Last Seen + No Blue Ticks)
          if (command === 'stealth' || command === 'invisible' || command === 'hidelastseen') {
            if (param === 'on' || param === '1') {
              config.stealthMode = true;
              config.alwaysOnline = false;
              config.ghostPrivacy = true;
              savePersistentSettings();
              try {
                await sock.sendPresenceUpdate('unavailable');
                await sock.updateLastSeenPrivacy('none');
                await sock.updateOnlinePrivacy('match_last_seen');
                await sock.updateReadReceiptsPrivacy('none');
              } catch (e) {}
              await sock.sendMessage(
                remoteJid,
                { text: '🥷 *Full Stealth Mode is now ON!*\n\n✅ Aapka *Online* kisi ko show nahi hoga\n✅ Aapka *Last Seen* sab se hidden hai (`Nobody`)\n✅ *Blue Ticks* & *Status Seen* bhi hidden hain' },
                isFromMe ? undefined : { quoted: msg }
              ).catch(() => {});
              continue;
            } else if (param === 'off' || param === '0') {
              config.stealthMode = false;
              savePersistentSettings();
              try {
                await sock.updateLastSeenPrivacy('contacts');
                await sock.updateOnlinePrivacy('all');
              } catch (e) {}
              await sock.sendMessage(
                remoteJid,
                { text: '🔓 *Stealth Mode is now OFF!*\n\nAb aapka Last Seen (`Contacts`) aur Online normal ho gaya hai.' },
                isFromMe ? undefined : { quoted: msg }
              ).catch(() => {});
              continue;
            } else {
              await sock.sendMessage(
                remoteJid,
                { text: `🥷 *Stealth Mode Status:* ${config.stealthMode ? '🟢 ON (100% Invisible)' : '🔴 OFF (Normal)'}\n\n👉 \`${config.prefix}stealth on\` ➔ Hide Online + Last Seen + Blue Ticks\n👉 \`${config.prefix}stealth off\` ➔ Restore Normal Privacy` },
                isFromMe ? undefined : { quoted: msg }
              ).catch(() => {});
              continue;
            }
          }

          // .online on / off (Always Online 24/7 Presence Toggle)
          if (command === 'online' || command === 'alwaysonline') {
            if (param === 'on' || param === '1') {
              config.alwaysOnline = true;
              config.stealthMode = false;
              savePersistentSettings();
              try { await sock.sendPresenceUpdate('available'); } catch (e) {}
              await sock.sendMessage(
                remoteJid,
                { text: '🟢 *Always Online 24/7 is now ON!*\n\nAb aapka WhatsApp hamesha *Online* show karega (har 20s heartbeat active).' },
                isFromMe ? undefined : { quoted: msg }
              ).catch(() => {});
              continue;
            } else if (param === 'off' || param === '0') {
              config.alwaysOnline = false;
              savePersistentSettings();
              try { await sock.sendPresenceUpdate('unavailable'); } catch (e) {}
              await sock.sendMessage(
                remoteJid,
                { text: '⚪ *Always Online 24/7 is now OFF!*\n\nAb normal Last Seen show hoga.' },
                isFromMe ? undefined : { quoted: msg }
              ).catch(() => {});
              continue;
            } else {
              await sock.sendMessage(
                remoteJid,
                { text: `🟢 *Always Online 24/7 Status:* ${config.alwaysOnline ? '🟢 ON (Always Online)' : '🔴 OFF (Normal)'}\n\n👉 \`${config.prefix}online on\` ➔ Stay Online 24/7\n👉 \`${config.prefix}online off\` ➔ Turn OFF` },
                isFromMe ? undefined : { quoted: msg }
              ).catch(() => {});
              continue;
            }
          }

          // .ghost on / off or .bluetick off / on (Hide Blue Ticks + Hide Status Seen)
          if (command === 'ghost' || command === 'bluetick' || command === 'privacy') {
            const turnHideOn =
              (command === 'bluetick' && (param === 'off' || param === '0')) ||
              (command !== 'bluetick' && (param === 'on' || param === '1'));
            const turnHideOff =
              (command === 'bluetick' && (param === 'on' || param === '1')) ||
              (command !== 'bluetick' && (param === 'off' || param === '0'));

            if (turnHideOn) {
              config.ghostPrivacy = true;
              savePersistentSettings();
              try {
                await sock.updateReadReceiptsPrivacy('none');
              } catch (e) {}
              await sock.sendMessage(
                remoteJid,
                { text: '👻 *Ghost Privacy Mode is now ON!*\n\n✅ Kisi ka message seen karne par **Blue Tick nahi lagega**.\n✅ Kisi ka **Status** dekhne par saamne wale ko pata nahi chalega.' },
                isFromMe ? undefined : { quoted: msg }
              ).catch(() => {});
              continue;
            } else if (turnHideOff) {
              config.ghostPrivacy = false;
              savePersistentSettings();
              try {
                await sock.updateReadReceiptsPrivacy('all');
              } catch (e) {}
              await sock.sendMessage(
                remoteJid,
                { text: '🔵 *Ghost Privacy Mode is now OFF!*\n\nAb normal Blue Ticks aur Status Seen wapis ON ho gaye hain.' },
                isFromMe ? undefined : { quoted: msg }
              ).catch(() => {});
              continue;
            } else {
              await sock.sendMessage(
                remoteJid,
                { text: `👻 *Ghost Privacy Status:* ${config.ghostPrivacy ? '🟢 ON (No Blue Ticks & Hidden Status Seen)' : '🔴 OFF (Normal)'}\n\n👉 \`${config.prefix}ghost on\` ➔ Hide Blue Ticks & Status Seen\n👉 \`${config.prefix}ghost off\` ➔ Restore Normal Blue Ticks` },
                isFromMe ? undefined : { quoted: msg }
              ).catch(() => {});
              continue;
            }
          }

          // .owner on / off or .private on / off (Strict Owner Security Toggle)
          if (command === 'owner' || command === 'private' || command === 'ownersonly') {
            if (param === 'on' || param === '1') {
              config.ownerOnlyCommands = true;
              savePersistentSettings();
              await sock.sendMessage(remoteJid, { text: '🔒 *Strict Owner-Only Mode is now ON!*\n\nTamam bot commands sirf Bot Owner (Kaleem Khan) use kar sakta hai. 👑' }, isFromMe ? undefined : { quoted: msg }).catch(() => {});
              continue;
            } else if (param === 'off' || param === '0') {
              config.ownerOnlyCommands = false;
              savePersistentSettings();
              await sock.sendMessage(remoteJid, { text: '🔓 *Owner-Only Mode is now OFF!*\n\nAb sab users commands use kar sakte hain.' }, isFromMe ? undefined : { quoted: msg }).catch(() => {});
              continue;
            }
          }

          // .unwarn / .clearwarnings (Owner tool to reset user warnings)
          if (command === 'unwarn' || command === 'clearwarnings' || command === 'resetwarnings') {
            const targetNum = query.replace(/\D/g, '');
            if (targetNum) {
              userWarningCounts.delete(targetNum);
              saveUserWarnings();
              await sock.sendMessage(remoteJid, { text: `✅ User *${targetNum}* ki warnings reset kar di gayi hain.` }, isFromMe ? undefined : { quoted: msg });
            } else {
              userWarningCounts.clear();
              saveUserWarnings();
              await sock.sendMessage(remoteJid, { text: `✅ Tamam users ki warnings reset kar di gayi hain.` }, isFromMe ? undefined : { quoted: msg });
            }
            continue;
          }

          // .unblock (Owner tool to unblock a user)
          if (command === 'unblock') {
            const targetNum = query.replace(/\D/g, '');
            if (targetNum) {
              const targetJid = targetNum + '@s.whatsapp.net';
              try {
                await sock.updateBlockStatus(targetJid, 'unblock');
                userWarningCounts.delete(targetNum);
                saveUserWarnings();
                await sock.sendMessage(remoteJid, { text: `✅ User *${targetNum}* ko unblock kar diya gaya hai.` }, isFromMe ? undefined : { quoted: msg });
              } catch (e) {
                await sock.sendMessage(remoteJid, { text: `❌ Unblock karne mein error: ${e.message}` }, isFromMe ? undefined : { quoted: msg });
              }
            } else {
              await sock.sendMessage(remoteJid, { text: `👉 Format: \`${config.prefix}unblock 923xxxxxxxxx\`` }, isFromMe ? undefined : { quoted: msg });
            }
            continue;
          }

          // .ping (Speed & Stats)
          if (command === 'ping' || command === 'speed' || command === 'stats') {
            const uptime = Math.floor((Date.now() - botStartTime) / 1000);
            const hours = Math.floor(uptime / 3600);
            const minutes = Math.floor((uptime % 3600) / 60);
            const seconds = uptime % 60;
            const memory = (process.memoryUsage().heapUsed / 1024 / 1024).toFixed(2);

            const pingText = `🏓 *PONG! WhatsApp Super Bot Pro*\n\n` +
              `⚡ *Speed:* Super Fast 0ms Latency\n` +
              `⏱️ *Uptime:* ${hours}h ${minutes}m ${seconds}s\n` +
              `💾 *RAM Usage:* ${memory} MB\n` +
              `📱 *Owner:* 923267004137\n` +
              `🌐 *Server:* Active & Running 24/7`;
            try {
              await sock.sendMessage(remoteJid, { text: pingText }, isFromMe ? undefined : { quoted: msg });
            } catch (pErr) {
              await sock.sendMessage(remoteJid, { text: pingText }).catch(() => {});
            }
            continue;
          }

          // 📜 .menu / .help / .dashboard (Ultra Stylish Organized Master Menu)
          if (command === 'help' || command === 'menu' || command === 'commands' || command === 'dashboard') {
            const p = config.prefix;
            const menuText = `╔════════════════════════════╗
   👑 *KALEEM SUPER BOT PRO* 👑
╚════════════════════════════╝

👋 *Assalam o Alaikum, ${msg.pushName || 'Friend'}!*
👤 *Owner:* Kaleem (923267004137)
🔑 *Prefix:* [ \`${p}\` ]  •  ⚡ *0ms Latency*

┌── 👻 *GHOST & PRIVACY FLEX* ────
│ • \`${p}stealth on / off\` ➔ Hide Online & Last Seen 🥷
│ • \`${p}ghost on / off\` ➔ No Blue Tick & Hidden Status
│ • \`${p}online on / off\` ➔ Always Online 24/7 🟢
│ • \`${p}anticall on / off\` ➔ Auto Call Reject + Reply 📵
└──────────────────────────────

┌── 📥 *STATUS & MEDIA TOOLS* ────
│ • \`${p}status list\` ➔ List Recent Silent Statuses
│ • \`${p}status 1\` / \`${p}save\` ➔ Save HD Status Silently
│ • \`${p}dp\` ➔ Instant HD Profile Picture 🖼️
│ • \`${p}view\` / \`${p}vo\` ➔ Recover Chat Media / View-Once
│ • \`${p}viewonce auto on / off\` ➔ Auto View-Once to DM
└──────────────────────────────

┌── 🗑️ *ANTI-DELETE & EDIT* ──────
│ • \`${p}deleterecovery\` ➔ Recover Deleted Msg & Media
│ • \`${p}antidelete on / off\` ➔ Ghost Anti-Delete Shield
│ • \`${p}antiedit on / off\` ➔ Ghost Anti-Edit Shield ✏️
└──────────────────────────────

┌── ⚙️ *REACTIONS & SYSTEM* ──────
│ • \`${p}todo add / list / done / del\` ➔ To-Do List ✅
│ • \`${p}loop "msg" 50\` / \`${p}loop stop\` ➔ Repeat (0.5s) 🔁
│ • \`${p}trigger add word | reply\` ➔ Auto-Reply Shortcut ⚡
│ • \`${p}trigger list / del / on / off\`
│ • \`${p}react on / off\` ➔ Master Auto-React
│ • \`${p}react own / group / private on / off\`
│ • \`${p}owner on / off\` ➔ Strict Owner Lock 🔒
│ • \`${p}unwarn\` / \`${p}unblock <num>\`
│ • \`${p}ping\` ➔ Speed, Uptime & RAM Stats
└──────────────────────────────

📊 *LIVE STATUS:*
• 🥷 Stealth (Hide Online): ${config.stealthMode ? '🟢 ON' : '🔴 OFF'}
• 👻 Ghost Privacy: ${config.ghostPrivacy ? '🟢 ON' : '🔴 OFF'}
• 🟢 Always Online: ${config.alwaysOnline ? '🟢 ON' : '🔴 OFF'}
• 📵 Auto Call Reject: ${config.antiCall ? '🟢 ON' : '🔴 OFF'}
• ⚡ Custom Triggers: ${config.triggersEnabled ? `🟢 ON (${customTriggersMap.size})` : '🔴 OFF'}
• 🗑️ Anti-Delete: ${config.antiDeleteAuto ? '🟢 ON' : '🔴 OFF'}
• ✏️ Anti-Edit: ${config.antiEdit ? '🟢 ON' : '🔴 OFF'}
• 🔓 Auto View-Once: ${config.viewOnceAuto ? '🟢 ON' : '🔴 OFF'}
• ⚡ Auto-React: ${config.autoReact ? '🟢 ON' : '🔴 OFF'}`;

            try {
              await sock.sendMessage(remoteJid, { text: menuText }, isFromMe ? undefined : { quoted: msg });
            } catch (mErr) {
              await sock.sendMessage(remoteJid, { text: menuText }).catch(() => {});
            }
            continue;
          }

        }

        // ---------------- ⚡ SUPER FAST AUTO REACT LOGIC ----------------
        if (config.autoReact && !reactedMessageIds.has(msg.key.id)) {
          const shouldReactSender = !isFromMe || (config.reactToOwnMessages && !usedPrefix);
          const shouldReactChat = (isGroup && config.reactInGroups !== false) || (!isGroup && config.reactInPrivate !== false);

          if (shouldReactSender && shouldReactChat) {
            reactedMessageIds.add(msg.key.id);
            if (reactedMessageIds.size > 2000) {
              const firstKey = reactedMessageIds.values().next().value;
              reactedMessageIds.delete(firstKey);
            }
            const emoji = getRandomEmoji();
            sock.sendMessage(remoteJid, {
              react: {
                text: emoji,
                key: msg.key
              }
            }).then(() => {
              console.log(`⚡ [REACT] [${emoji}] in ${isGroup ? 'Group' : 'Private'} (${remoteJid})`);
            }).catch((e) => {
              console.error('Reaction error:', e?.message || e);
            });
          }
        }

        // ---------------- ⚡ 4. CUSTOM KEYWORD AUTO-TRIGGERS (0ms EXACT REPLY) ----------------
        if (!isFromMe && !usedPrefix && trimmedText && config.triggersEnabled && customTriggersMap.size > 0) {
          const lowerMsg = trimmedText.toLowerCase();
          for (const [kw, replyText] of customTriggersMap.entries()) {
            const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const matched = lowerMsg === kw || new RegExp(`(^|\\s)${escaped}(\\s|[?!.,]|$)`, 'i').test(lowerMsg);
            if (matched) {
              await sock.sendMessage(remoteJid, { text: replyText }, { quoted: msg }).catch(() => {});
              console.log(`⚡ [TRIGGER FIRED] "${kw}" -> ${remoteJid}`);
              break;
            }
          }
        }
      }
    } catch (err) {
      console.error('Message upsert error:', err?.message || err);
    }
  });
  } catch (err) {
    isStartingBot = false;
    console.error('Error in startBot:', err);
  }
}

startBot().catch((err) => {
  console.error('Failed to start WhatsApp bot:', err);
});