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

  // 🗑️ Recovery & Media Settings
  antiDeleteAuto: true, // Auto Anti-Delete Shield: Privately recovers deleted messages to Owner DM
  antiEdit: true, // Ghost Anti-Edit: Privately logs original + edited messages to Owner DM
  viewOnceAuto: true, // Auto-send view once media to owner privately

  // 🧠 DeepSeek Heavy-Task AI (Adaption Labs Gateway - .ai on/off & .ds <task>)
  adaptionApiKey: process.env.ADAPTION_API_KEY || "",
  adaptionBaseUrl: process.env.ADAPTION_BASE_URL || "https://api.prod.adaptionlabs.ai/api/v1",
  adaptionModel: process.env.ADAPTION_MODEL || "deepseek-v4.1-flash-1017",
  aiAutoReply: false // Toggle with .ai on / .ai off (auto-replies to all private chats)
};
