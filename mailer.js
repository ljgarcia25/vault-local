const nodemailer = require('nodemailer');

async function sendResetEmail(config, toEmail, resetLink) {
  const transport = nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: config.smtp.gmailAddress,
      pass: config.smtp.gmailAppPassword,
    }
  });

  await transport.sendMail({
    from: `"Vault Local" <${config.smtp.gmailAddress}>`,
    to: toEmail,
    subject: 'Vault — password reset link',
    text: `Click the link below to reset your Vault password. It expires in 1 hour.\n\n${resetLink}\n\nIf you didn't request this, you can safely ignore this email.`,
    html: `<p>Click the link below to reset your Vault password. It expires in <strong>1 hour</strong>.</p>
<p><a href="${resetLink}">${resetLink}</a></p>
<p style="color:#888;font-size:13px;">If you didn't request this, you can safely ignore this email.</p>`
  });
}

module.exports = { sendResetEmail };
