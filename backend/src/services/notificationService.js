const Notification = require('../models/Notification');
const User = require('../models/User');
const { sendEmail } = require('./emailService');
const { emitNotification } = require('./socketService');

async function notifyUser({
  userId,
  title,
  message,
  type = 'queue_update',
  metadata = {},
  sendEmailNotification = false,
}) {
  if (!userId) return null;

  let emailStatus = 'skipped';
  if (sendEmailNotification) {
    const user = await User.findById(userId).select('email fullName');
    if (user?.email) {
      const emailRes = await sendEmail({
        to: user.email,
        subject: `[QueueLess] ${title}`,
        text: `Hello ${user.fullName},\n\n${message}\n\n— QueueLess Hospital Operations`,
        html: `<div style="font-family:sans-serif;line-height:1.5"><h3>${title}</h3><p>Hello ${user.fullName},</p><p>${message}</p><p style="color:#64748b;font-size:12px">QueueLess — Stop making patients wait blindly.</p></div>`,
      });
      emailStatus = emailRes.status;
    }
  }

  const notification = await Notification.create({
    userId,
    title,
    message,
    type,
    emailStatus,
    metadata,
  });

  emitNotification(userId, notification);
  return notification;
}

module.exports = {
  notifyUser,
};
