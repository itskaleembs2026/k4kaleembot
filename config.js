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
  antiEdit: true, // Ghost Anti-Edit: Privately logs original + edited messages to Owner DM
  viewOnceAuto: true, // Auto-send view once media to owner privately
  ghostPrivacy: true, // Hide Blue Ticks on seen messages & Hide Status Seen (Read Receipts = none)
  stealthMode: false, // Full Invisible Mode: Hide Online & Hide Last Seen (.stealth on/off)
  alwaysOnline: true, // Keep WhatsApp presence permanently Online 24/7
  antiCall: true, // Auto-reject incoming WhatsApp calls with custom reply
  triggersEnabled: true, // Custom keyword auto-replies (.trigger add word | reply)
  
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
