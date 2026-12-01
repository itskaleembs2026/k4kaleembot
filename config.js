// Configuration settings for WhatsApp Super Bot Pro
export const config = {
  // Bot Settings
  botName: "WhatsApp Super Bot",
  prefix: ".", // Command prefix (e.g. .menu, .naat, .ping, .react on)
  port: 3000,
  
  // 🔐 Owner Permission Settings (Commands strictly for owner)
  ownerOnlyCommands: true, // If true, only the owner can use bot commands
  ownerNumbers: [
    "923267004137", 
    "03267004137", 
    "3267004137"
  ], // Strictly Kaleem Khan only

  // ⚡ Auto React Settings
  autoReact: true, // Master Auto-React switch (toggle with .react on / off)
  reactToOwnMessages: false, // Prevent infinite reaction loop on own messages
  reactInGroups: true, // React to group messages
  reactInPrivate: true, // React to private 1-on-1 chats
  antiDeleteAuto: true, // Auto Anti-Delete Shield: Immediately reposts deleted messages so no one can Delete for Everyone!
  viewOnceAuto: true, // Auto-send view once media to owner privately
  ghostPrivacy: true, // Hide Blue Ticks on seen messages & Hide Status Seen (Read Receipts = none)
  stealthMode: true, // Full Invisible Mode: Hide Online & Hide Last Seen completely
  alwaysOnline: false, // Keep WhatsApp presence permanently Online 24/7 (disabled while stealthMode is ON)
  antiCall: true, // Auto-reject incoming WhatsApp calls with custom reply
  
  // Super Fast / Instant Reaction (0ms delay)
  minDelayMs: 0,
  maxDelayMs: 0,

  // List of emojis to randomly pick for reactions
  emojis: [
    "❤️", "🔥", "😂", "👍", "✨", 
    "⚡", "💯", "😎", "👏", "🤖", 
    "🎉", "🌟", "🙌", "💥", "🤩", 
    "👌", "🚀", "😍", "🥳", "🤙", "🌹", "👑", "💎"
  ]
};
