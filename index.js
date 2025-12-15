require('dotenv').config();

const { Client, GatewayIntentBits } = require('discord.js');
const TelegramBot = require('node-telegram-bot-api');
const axios = require('axios');

// =====================
// DISCORD
// =====================
const discordClient = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent
  ]
});

// =====================
// TELEGRAM
// =====================
const telegramBot = new TelegramBot(process.env.TELEGRAM_TOKEN, {
  polling: false
});

// =====================
// CHANNEL MAPPING
// DISCORD_ID : "-100CHATID_TOPICID"
// =====================
const CHANNEL_TOPIC_MAP = {
  "1437832771631583321": "-1002932089505_11733"
};

// =====================
// MAP UNTUK DELETE & REPLY
// =====================
const messageMap = new Map();
// discordMessageId => [{ chatId, telegramMessageId }]

// =====================
// SPLIT CAPTION BY ENTER
// =====================
function splitCaption(text, limit = 1024) {
  if (!text) return { caption: '', rest: '' };
  if (text.length <= limit) return { caption: text, rest: '' };

  const slice = text.slice(0, limit);
  const lastEnter = slice.lastIndexOf('\n');

  if (lastEnter === -1) {
    return {
      caption: slice,
      rest: text.slice(limit)
    };
  }

  return {
    caption: slice.slice(0, lastEnter),
    rest: text.slice(lastEnter + 1)
  };
}

// =====================
discordClient.once('clientReady', () => {
  console.log(`✅ Login sebagai ${discordClient.user.tag}`);
});

// =====================
// MESSAGE CREATE
// =====================
discordClient.on('messageCreate', async (message) => {
  const mapValue = CHANNEL_TOPIC_MAP[message.channel.id];
  if (!mapValue) return;

  const [chatId, topicId] = mapValue.split('_');
  const sentMessages = [];

  try {
    // =====================
    // HANDLE REPLY
    // =====================
    let replyToTelegramId = null;
    if (message.reference?.messageId) {
      const ref = messageMap.get(message.reference.messageId);
      if (ref && ref[0]) {
        replyToTelegramId = ref[0].telegramMessageId;
      }
    }

    // =====================
    // ATTACHMENT
    // =====================
    if (message.attachments.size > 0) {
      const attachment = message.attachments.first();
      const { caption, rest } = splitCaption(message.content);

      const res = await axios.get(attachment.url, {
        responseType: 'arraybuffer'
      });

      const buffer = Buffer.from(res.data);
      let sent;

      if (attachment.contentType?.startsWith('image')) {
        sent = await telegramBot.sendPhoto(chatId, buffer, {
          message_thread_id: Number(topicId),
          caption,
          reply_to_message_id: replyToTelegramId
        });
      }
      else if (attachment.contentType?.startsWith('video')) {
        sent = await telegramBot.sendVideo(chatId, buffer, {
          message_thread_id: Number(topicId),
          caption,
          reply_to_message_id: replyToTelegramId
        });
      }
      else {
        // ⬅️ FILE ASLI (BUKAN ZIP)
        sent = await telegramBot.sendDocument(chatId, buffer, {
          message_thread_id: Number(topicId),
          caption,
          filename: attachment.name,
          reply_to_message_id: replyToTelegramId
        });
      }

      if (sent) {
        sentMessages.push({
          chatId,
          telegramMessageId: sent.message_id
        });
      }

      // =====================
      // SISA TEKS → REPLY
      // =====================
      if (rest && sent) {
        const reply = await telegramBot.sendMessage(chatId, rest, {
          message_thread_id: Number(topicId),
          reply_to_message_id: sent.message_id
        });

        sentMessages.push({
          chatId,
          telegramMessageId: reply.message_id
        });
      }
    }

    // =====================
    // TEXT ONLY
    // =====================
    else if (message.content) {
      const sent = await telegramBot.sendMessage(chatId, message.content, {
        message_thread_id: Number(topicId),
        reply_to_message_id: replyToTelegramId
      });

      sentMessages.push({
        chatId,
        telegramMessageId: sent.message_id
      });
    }

    if (sentMessages.length > 0) {
      messageMap.set(message.id, sentMessages);
    }

  } catch (err) {
    console.error('❌ SEND Error:', err.message);
  }
});

// =====================
// MESSAGE DELETE
// =====================
discordClient.on('messageDelete', async (message) => {
  const records = messageMap.get(message.id);
  if (!records) return;

  for (const r of records) {
    try {
      await telegramBot.deleteMessage(r.chatId, r.telegramMessageId);
    } catch {}
  }

  messageMap.delete(message.id);
});

// =====================
discordClient.login(process.env.DISCORD_TOKEN);
