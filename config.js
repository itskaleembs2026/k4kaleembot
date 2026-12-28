// Configuration settings for WhatsApp Super Bot Pro
export const config = {
  // Bot Settings
  botName: "WhatsApp Super Bot",
  prefix: ".", // Command prefix (e.g. .menu, .view, .dp, .status)
  port: 3000,

  // 🔐 Owner Permission Settings (Commands strictly for owner)
  ownerOnlyCommands: true, // Strictly Kaleem only
  ownerNumbers: [
    "923267004137",
    "03267004137",
    "3267004137"
  ],

  // 🗑️ Recovery & Privacy Settings
  antiDeleteAuto: true, // Auto Anti-Delete Shield: Privately recovers deleted messages to Owner DM
  antiEdit: true, // Ghost Anti-Edit: Privately logs original + edited messages to Owner DM
  viewOnceAuto: true, // Auto-send view once media to owner privately
  ghostPrivacy: false, // Hide Blue Ticks & Status Seen (.ghost on/off)
  stealthMode: false, // Hide Online & Last Seen (.stealth on/off)
  antiCall: false // Auto-reject incoming WhatsApp calls (.anticall on/off)
};
