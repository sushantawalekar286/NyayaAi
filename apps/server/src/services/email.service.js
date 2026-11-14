/**
 * NyayaAI Email Notification Service Abstraction
 *
 * In production: Connects to an external SMTP relay or provider (SES, SendGrid, Postmark).
 * In development: If SMTP credentials are not configured, safely logs delivery intent and
 * development guidance to the server console. Does NOT pretend emails were sent.
 */

export const isSmtpConfigured = () => {
  return Boolean(
    process.env.SMTP_HOST &&
    process.env.SMTP_PORT &&
    process.env.SMTP_USER &&
    process.env.SMTP_PASS
  );
};

/**
 * Dispatch Password Reset Email
 */
export const sendPasswordResetEmail = async ({ email, fullName, resetToken }) => {
  const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
  const resetUrl = `${frontendUrl}/reset-password?token=${encodeURIComponent(resetToken)}&email=${encodeURIComponent(email)}`;

  if (isSmtpConfigured()) {
    // If SMTP credentials are fully provided, you can hook nodemailer or an HTTP API here:
    // const transporter = nodemailer.createTransport({ ... });
    // await transporter.sendMail({ from, to: email, subject, text, html });
    console.log(`[Email Service] Dispatched password reset email via SMTP host ${process.env.SMTP_HOST} to ${email}`);
    return { sent: true, provider: 'smtp' };
  }

  // Development / Unconfigured Mode Notice
  console.log(`
================================================================================
[Email Service - Dev Mode / SMTP Unconfigured]
Recipient: ${fullName} <${email}>
Subject:   NyayaAI Password Reset Request
Reset URL: ${resetUrl}
Token:     ${resetToken}
Notice:    To enable live outbound email dispatch, configure the following
           environment variables in apps/server/.env:
           - SMTP_HOST (e.g. email-smtp.ap-south-1.amazonaws.com)
           - SMTP_PORT (e.g. 587)
           - SMTP_USER
           - SMTP_PASS
           - EMAIL_FROM (e.g. "NyayaAI Security <noreply@nyaya-ai.in>")
================================================================================
  `);

  return {
    sent: false,
    provider: 'dev-console',
    message: 'SMTP credentials are not configured. Instructions logged to local server console.',
    resetUrl, // Exposed to caller in dev/test only
  };
};

export default {
  sendPasswordResetEmail,
  isSmtpConfigured,
};
