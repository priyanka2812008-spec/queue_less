const env = require('../config/env');

let resendClient = null;
if (env.resendApiKey) {
  try {
    const { Resend } = require('resend');
    resendClient = new Resend(env.resendApiKey);
  } catch (err) {
    console.warn('[Email] Resend SDK init warning:', err.message);
  }
}

async function sendEmail({ to, subject, html, text }) {
  if (!to) {
    return { status: 'skipped', reason: 'Missing recipient' };
  }

  if (!resendClient) {
    console.log(
      `[Email Mock] To: ${to} | Subject: "${subject}" | Preview: ${(text || '').slice(0, 120)}`
    );
    return { status: 'mocked', provider: 'local-logger' };
  }

  try {
    const response = await resendClient.emails.send({
      from: env.emailFrom,
      to,
      subject,
      html: html || `<p>${text}</p>`,
      text,
    });
    return { status: 'sent', provider: 'resend', id: response?.data?.id };
  } catch (err) {
    console.error('[Email Error]', err.message);
    return { status: 'failed', error: err.message };
  }
}

module.exports = {
  sendEmail,
};
