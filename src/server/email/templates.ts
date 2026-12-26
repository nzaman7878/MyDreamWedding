import "server-only";

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export interface PasswordResetEmailParams {
  recipientName: string;
  resetUrl: string;
  expiresInMinutes: number;
}

export function buildPasswordResetEmail({
  recipientName,
  resetUrl,
  expiresInMinutes,
}: PasswordResetEmailParams) {
  const safeName = escapeHtml(recipientName);
  const safeUrl = escapeHtml(resetUrl);

  const subject = "Reset your MyDreamWedding password";
  const text = [
    `Namaste ${recipientName},`,
    "",
    "We received a request to reset your MyDreamWedding password.",
    `Use the link below within ${expiresInMinutes} minutes to choose a new password:`,
    resetUrl,
    "",
    "If you did not request this, you can safely ignore this email.",
  ].join("\n");

  const html = `<!DOCTYPE html>
<html lang="en">
  <body style="margin:0;padding:32px 16px;background-color:#F8F7F2;color:#252824;font-family:Manrope,Arial,sans-serif;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background-color:#FFFFFF;border:1px solid #E3E2DA;border-radius:12px;">
      <tr>
        <td style="padding:32px;">
          <p style="margin:0 0 8px;font-family:'Cormorant Garamond',Georgia,serif;font-size:26px;font-weight:500;color:#243D32;">MyDreamWedding</p>
          <hr style="border:none;border-top:1px solid #E3E2DA;margin:16px 0 24px;" />
          <h1 style="margin:0 0 12px;font-size:20px;font-weight:600;line-height:28px;color:#252824;">Reset your password</h1>
          <p style="margin:0 0 16px;font-size:14px;line-height:22px;color:#5C615A;">
            Namaste ${safeName}, we received a request to reset your MyDreamWedding account password.
          </p>
          <p style="margin:24px 0;">
            <a href="${safeUrl}" style="display:inline-block;padding:12px 24px;background-color:#243D32;color:#FFFFFF;text-decoration:none;border-radius:6px;font-size:14px;font-weight:500;">
              Reset Password
            </a>
          </p>
          <p style="margin:0 0 12px;font-size:13px;line-height:20px;color:#5C615A;">
            This link expires in ${expiresInMinutes} minutes and can only be used once.
          </p>
          <p style="margin:0;font-size:13px;line-height:20px;color:#5C615A;">
            If you did not request a password reset, you can safely ignore this email.
          </p>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject, html, text };
}

export interface MemberInvitationEmailParams {
  weddingTitle: string;
  weddingDateLabel: string;
  inviterName: string;
  role: "ADMIN" | "MANAGER";
  inviteUrl: string;
  expiresInDays: number;
}

export function buildMemberInvitationEmail({
  weddingTitle,
  weddingDateLabel,
  inviterName,
  role,
  inviteUrl,
  expiresInDays,
}: MemberInvitationEmailParams) {
  const safeWeddingTitle = escapeHtml(weddingTitle);
  const safeWeddingDate = escapeHtml(weddingDateLabel);
  const safeInviterName = escapeHtml(inviterName);
  const roleLabel = role === "ADMIN" ? "Admin" : "Manager";
  const safeUrl = escapeHtml(inviteUrl);

  const subject = `You're invited to help plan ${weddingTitle}`;
  const text = [
    `Namaste,`,
    "",
    `${inviterName} has invited you to join ${weddingTitle} (${weddingDateLabel}) on MyDreamWedding as a ${roleLabel}.`,
    "",
    `Open your invitation link within ${expiresInDays} days:`,
    inviteUrl,
    "",
    "If you were not expecting this invitation, you can safely ignore this email.",
  ].join("\n");

  const html = `<!DOCTYPE html>
<html lang="en">
  <body style="margin:0;padding:32px 16px;background-color:#F8F7F2;color:#252824;font-family:Manrope,Arial,sans-serif;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background-color:#FFFFFF;border:1px solid #E3E2DA;border-radius:12px;">
      <tr>
        <td style="padding:32px;">
          <p style="margin:0 0 8px;font-family:'Cormorant Garamond',Georgia,serif;font-size:26px;font-weight:500;color:#243D32;">MyDreamWedding</p>
          <hr style="border:none;border-top:1px solid #E3E2DA;margin:16px 0 24px;" />
          <h1 style="margin:0 0 12px;font-size:20px;font-weight:600;line-height:28px;color:#252824;">Join ${safeWeddingTitle}</h1>
          <p style="margin:0 0 16px;font-size:14px;line-height:22px;color:#5C615A;">
            ${safeInviterName} has invited you to help plan <strong style="color:#252824;">${safeWeddingTitle}</strong> (${safeWeddingDate}) as a <strong style="color:#252824;">${roleLabel}</strong>.
          </p>
          <p style="margin:24px 0;">
            <a href="${safeUrl}" style="display:inline-block;padding:12px 24px;background-color:#243D32;color:#FFFFFF;text-decoration:none;border-radius:6px;font-size:14px;font-weight:500;">
              View Invitation
            </a>
          </p>
          <p style="margin:0 0 12px;font-size:13px;line-height:20px;color:#5C615A;">
            This invitation link expires in ${expiresInDays} days.
          </p>
          <p style="margin:0;font-size:13px;line-height:20px;color:#5C615A;">
            If you were not expecting this email, you can safely ignore it.
          </p>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject, html, text };
}
