/* =========================================================
   Discord Ticket System - Full Single File (Part 1/4)
   Node.js v18+ | discord.js v14
========================================================= */

/* =======================
   الإعدادات (عدّلها)
======================= */

const CONFIG = {
 

  GUILD_ID: "1330218291062374410",

  CATEGORIES: {
    OPEN: "1396836065884504237",
    CLOSED: "1462103280959361175"
  },

  CHANNELS: {
    LOG: "1396836182339489872"
  },

  ROLES: {
    SUPPORT: "1397136180021166133",
    INQUIRY: "1397136180021166133",
    MAP: "1397136180021166133",
    MONITORING: "1397136854423179416",
    OWNER: "1330624317926670336"
  },

  AUTO_CLOSE_MS: 5 * 60 * 1000
};

/* =======================
   الاستيراد
======================= */

const {
  Client,
  GatewayIntentBits,
  Partials,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  PermissionsBitField,
  ChannelType,
  Collection
} = require("discord.js");

const fs = require("fs");
const path = require("path");

/* =======================
   العميل
======================= */

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent
  ],
  partials: [Partials.Channel]
});

/* =======================
   تخزين داخلي
======================= */

const tickets = new Map();          // channelId => ticket object
const autoCloseTimers = new Map();  // channelId => timeout
let ticketCounter = 1;

/* =======================
   جاهزية
======================= */

client.once("ready", () => {
  console.log(`[READY] Logged in as ${client.user.tag}`);
});

/* =======================
   أدوات مساعدة
======================= */

function hasRole(member, roleId) {
  return member.roles.cache.has(roleId);
}

function now() {
  return `<t:${Math.floor(Date.now() / 1000)}:F>`;
}

function clearAutoClose(channelId) {
  if (autoCloseTimers.has(channelId)) {
    clearTimeout(autoCloseTimers.get(channelId));
    autoCloseTimers.delete(channelId);
  }
}
/* =========================================================
   لوحة فتح التذاكر
========================================================= */

client.on("messageCreate", async (message) => {
  if (message.author.bot) return;
  if (message.content !== "دعم") return;

  const embed = new EmbedBuilder()
 .setTitle("الدعم الفني  فور لايف سم")
    .setDescription(
      "اختار نوع تذاكر الي تبيها يامال الغنيمه"
    )
    .setColor(0x2f3136);

  const menu = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId("ticket_select")
      .setPlaceholder("اختر نوع التذكرة")
      .addOptions(
        {
          label: "دعم فني",
          value: "SUPPORT",
          emoji: "🛠️"
        },
        {
          label: "استفسار",
          value: "INQUIRY",
          emoji: "❓"
        },
        {
          label: "مشكلة ماب",
          value: "MAP",
          emoji: "🗺️"
        },
        {
          label: "رقابة",
          value: "MONITORING",
          emoji: "🛡️"
        }
      )
  );

  await message.channel.send({
    embeds: [embed],
    components: [menu]
  });
});

/* =========================================================
   اختيار النوع → مودال السبب
========================================================= */

client.on("interactionCreate", async (interaction) => {
  if (!interaction.isStringSelectMenu()) return;
  if (interaction.customId !== "ticket_select") return;

  const type = interaction.values[0];

  const modal = new ModalBuilder()
    .setCustomId(`ticket_reason_${type}`)
    .setTitle("سبب فتح التذكرة");

  const input = new TextInputBuilder()
    .setCustomId("reason")
    .setLabel("اكتب سبب التذكرة")
    .setStyle(TextInputStyle.Paragraph)
    .setRequired(true);

  modal.addComponents(
    new ActionRowBuilder().addComponents(input)
  );

  await interaction.showModal(modal);
});

/* =========================================================
   إنشاء التذكرة
========================================================= */

client.on("interactionCreate", async (interaction) => {
  if (!interaction.isModalSubmit()) return;
  if (!interaction.customId.startsWith("ticket_reason_")) return;

  const typeKey = interaction.customId.replace("ticket_reason_", "");
  const reason = interaction.fields.getTextInputValue("reason");

  const ticketNumber = ticketCounter++;
  const channelName = `🎫-تكت-${ticketNumber}`;

  const roleId = CONFIG.ROLES[typeKey];

  const channel = await interaction.guild.channels.create({
    name: channelName,
    type: ChannelType.GuildText,
    parent: CONFIG.CATEGORIES.OPEN,
    permissionOverwrites: [
      {
        id: interaction.guild.roles.everyone.id,
        deny: [PermissionsBitField.Flags.ViewChannel]
      },
      {
        id: interaction.user.id,
        allow: [
          PermissionsBitField.Flags.ViewChannel,
          PermissionsBitField.Flags.SendMessages
        ]
      },
      {
        id: roleId,
        allow: [
          PermissionsBitField.Flags.ViewChannel,
          PermissionsBitField.Flags.SendMessages
        ]
      }
    ]
  });

  tickets.set(channel.id, {
    id: channel.id,
    number: ticketNumber,
    owner: interaction.user.id,
    type: typeKey,
    reason: reason,
    claimedBy: null,
    ownerRequests: [],
    messages: [],
    createdAt: Date.now()
  });

  /* قوانين التذكرة */
  const rulesEmbed = new EmbedBuilder()
    .setTitle("📜 قوانين التذكرة")
    .setDescription(
`**عدم استهبال**

• ممنوع اهانه الاداري وسبه
• ممنوع تمنشن كثيرر
• يمنع  طلب اونر اكثر من مره 
• يمنع منشن الاونرز
• يمنع استلام اكثر من مره
 يمنع قفل تكت والي فاتح تكت ما خلص مشكلته`
    )
    .setColor(0xffcc00);

  const buttons = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("ticket_claim")
      .setLabel("استلام")
      .setStyle(ButtonStyle.Success),

    new ButtonBuilder()
      .setCustomId("ticket_owner")
      .setLabel("طلب أونر")
      .setStyle(ButtonStyle.Primary),

    new ButtonBuilder()
      .setCustomId("ticket_close")
      .setLabel("إغلاق التذكرة")
      .setStyle(ButtonStyle.Danger)
  );

  await channel.send({
    content: `<@${interaction.user.id}> <@&${roleId}>`,
    embeds: [rulesEmbed],
    components: [buttons]
  });

  /* رسالة خاصة */
  await interaction.reply({
    content: `✅ تم فتح تذكرتك بنجاح ${channel}`,
    ephemeral: true
  });

  /* مؤقت الإغلاق التلقائي */
  const timer = setTimeout(() => {
    closeTicket(channel, "AUTO");
  }, CONFIG.AUTO_CLOSE_MS);

  autoCloseTimers.set(channel.id, timer);
});
/* =========================================================
   تتبع رسائل التذكرة (لحفظ السجل)
========================================================= */

client.on("messageCreate", (message) => {
  if (message.author.bot) return;
  if (!tickets.has(message.channel.id)) return;

  const ticket = tickets.get(message.channel.id);

  ticket.messages.push({
    author: message.author.tag,
    authorId: message.author.id,
    content: message.content,
    time: Date.now()
  });

  clearAutoClose(message.channel.id);

  const timer = setTimeout(() => {
    closeTicket(message.channel, "AUTO");
  }, CONFIG.AUTO_CLOSE_MS);

  autoCloseTimers.set(message.channel.id, timer);
});

/* =========================================================
   الأزرار
========================================================= */

client.on("interactionCreate", async (interaction) => {
  if (!interaction.isButton()) return;
  if (!tickets.has(interaction.channel.id)) return;

  const ticket = tickets.get(interaction.channel.id);
  const member = interaction.member;

  /* استلام */
  if (interaction.customId === "ticket_claim") {
    if (!hasRole(member, CONFIG.ROLES[ticket.type])) {
      return interaction.reply({
        content: "❌ لا تملك صلاحية استلام هذه التذكرة",
        ephemeral: true
      });
    }

    ticket.claimedBy = member.id;

    await interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setTitle("✅ تم استلام التذكرة")
          .setDescription(`تم الاستلام بواسطة <@${member.id}>`)
          .setColor(0x00ff00)
      ]
    });
  }

  /* طلب أونر */
  if (interaction.customId === "ticket_owner") {
    ticket.ownerRequests.push(member.id);

    const embed = new EmbedBuilder()
      .setTitle("🚨 طلب أونر")
      .addFields(
        { name: "الطالب", value: `<@${member.id}>`, inline: true },
        { name: "رقم التذكرة", value: `#${ticket.number}`, inline: true }
      )
      .setColor(0xff0000);

    await interaction.channel.send({
      content: `<@&${CONFIG.ROLES.OWNER}>`,
      embeds: [embed]
    });

    const log = interaction.guild.channels.cache.get(CONFIG.CHANNELS.LOG);
    if (log) log.send({ embeds: [embed] });

    await interaction.reply({
      content: "📨 تم طلب الأونر",
      ephemeral: true
    });
  }

  /* إغلاق */
 if (interaction.customId === "ticket_close") {
  if (
    interaction.user.id !== ticket.owner &&
    !hasRole(member, CONFIG.ROLES[ticket.type])
  ) {
    return interaction.reply({
      content: "❌ لا تملك صلاحية إغلاق التذكرة",
      ephemeral: true
    });
  }

  // نرد قبل الحذف
  await interaction.reply({
    content: "🔒 جاري إغلاق التذكرة...",
    ephemeral: true
  });

  await closeTicket(interaction.channel, interaction.user.id);
}
});
/* =========================================================
   إغلاق التذكرة + الأرشفة
========================================================= */

async function closeTicket(channel, closedBy) {
  if (!tickets.has(channel.id)) return;

  clearAutoClose(channel.id);

  const ticket = tickets.get(channel.id);
  const guild = channel.guild;

  /* إنشاء روم في التكتات المغلقة */
  const archiveChannel = await guild.channels.create({
    name: `📁-تكت-${ticket.number}`,
    type: ChannelType.GuildText,
    parent: CONFIG.CATEGORIES.CLOSED,
    permissionOverwrites: [
      {
        id: guild.roles.everyone.id,
        deny: [PermissionsBitField.Flags.ViewChannel]
      },
      {
        id: CONFIG.ROLES.OWNER,
        allow: [PermissionsBitField.Flags.ViewChannel]
      }
    ]
  });

  /* Embed التذكرة المغلقة */
  const closeEmbed = new EmbedBuilder()
    .setTitle("📁 تذكرة مغلقة")
    .setColor(0x555555)
    .addFields(
      { name: "رقم التذكرة", value: `#${ticket.number}`, inline: true },
      { name: "النوع", value: ticket.type, inline: true },
      { name: "فتح بواسطة", value: `<@${ticket.owner}>`, inline: true },
      {
        name: "استلم بواسطة",
        value: ticket.claimedBy ? `<@${ticket.claimedBy}>` : "لم يتم",
        inline: true
      },
      {
        name: "أغلق بواسطة",
        value: closedBy === "AUTO" ? "إغلاق تلقائي" : `<@${closedBy}>`,
        inline: true
      }
    )
    .setTimestamp();

  await archiveChannel.send({ embeds: [closeEmbed] });

  /* سجل المحادثة */
  if (ticket.messages.length > 0) {
    const logs = ticket.messages
      .map(
        (m) =>
          `[${new Date(m.time).toLocaleString()}] ${m.author}: ${m.content}`
      )
      .join("\n");

    await archiveChannel.send({
      content: "```" + logs.slice(0, 1900) + "```"
    });
  } else {
    await archiveChannel.send("لا توجد رسائل داخل التذكرة");
  }

  /* إرسال اللوق */
  const logChannel = guild.channels.cache.get(CONFIG.CHANNELS.LOG);
  if (logChannel) {
    await logChannel.send({ embeds: [closeEmbed] });
  }

  tickets.delete(channel.id);

  /* حذف روم التذكرة */
  await channel.delete();
}

/* =========================================================
   تسجيل الدخول
========================================================= */

client.login(process.env.TOKEN);