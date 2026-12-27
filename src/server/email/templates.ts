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

export interface GuestEmailEventItem {
  name: string;
  dateTimeLabel: string;
  venueLabel: string | null;
}

export interface GuestInvitationEmailParams {
  guestName: string;
  coupleTitle: string;
  weddingDateLabel: string;
  locationLabel: string | null;
  maxGuests: number;
  invitationUrl: string;
  events: GuestEmailEventItem[];
}

export function buildGuestInvitationEmail({
  guestName,
  coupleTitle,
  weddingDateLabel,
  locationLabel,
  maxGuests,
  invitationUrl,
  events,
}: GuestInvitationEmailParams) {
  const safeGuestName = escapeHtml(guestName);
  const safeCoupleTitle = escapeHtml(coupleTitle);
  const safeWeddingDate = escapeHtml(weddingDateLabel);
  const safeLocation = locationLabel ? escapeHtml(locationLabel) : null;
  const safeUrl = escapeHtml(invitationUrl);
  const capacityLabel =
    maxGuests === 1 ? "Reserved for 1 guest" : `Reserved for up to ${maxGuests} guests`;

  const subject = `You're invited to the wedding of ${coupleTitle}`;
  const eventTextLines =
    events.length > 0
      ? [
          "",
          "Your invited celebrations:",
          ...events.map((ev) =>
            ev.venueLabel
              ? `- ${ev.name}: ${ev.dateTimeLabel} (${ev.venueLabel})`
              : `- ${ev.name}: ${ev.dateTimeLabel}`,
          ),
        ]
      : [];

  const text = [
    `Namaste ${guestName},`,
    "",
    `You are warmly invited to the wedding celebrations of ${coupleTitle} on ${weddingDateLabel}${
      locationLabel ? ` in ${locationLabel}` : ""
    }.`,
    capacityLabel,
    ...eventTextLines,
    "",
    "View your private invitation and confirm your RSVP:",
    invitationUrl,
    "",
    "This link is private to your household and requires no login.",
  ].join("\n");

  const eventsHtml =
    events.length > 0
      ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:20px 0;border:1px solid #E3E2DA;border-radius:8px;background-color:#F8F7F2;">
          <tr>
            <td style="padding:16px 20px;">
              <p style="margin:0 0 10px;font-size:12px;font-weight:600;letter-spacing:0.12em;text-transform:uppercase;color:#5C615A;">Your Celebrations</p>
              ${events
                .map(
                  (ev) => `<p style="margin:0 0 10px;font-size:14px;line-height:20px;color:#252824;">
                    <strong>${escapeHtml(ev.name)}</strong><br />
                    <span style="color:#243D32;">${escapeHtml(ev.dateTimeLabel)}</span>${
                      ev.venueLabel
                        ? `<br /><span style="color:#5C615A;">${escapeHtml(ev.venueLabel)}</span>`
                        : ""
                    }
                  </p>`,
                )
                .join("")}
            </td>
          </tr>
        </table>`
      : "";

  const html = `<!DOCTYPE html>
<html lang="en">
  <body style="margin:0;padding:32px 16px;background-color:#F8F7F2;color:#252824;font-family:Manrope,Arial,sans-serif;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background-color:#FFFFFF;border:1px solid #E3E2DA;border-radius:12px;">
      <tr>
        <td style="padding:32px;">
          <p style="margin:0 0 6px;font-size:11px;font-weight:600;letter-spacing:0.18em;text-transform:uppercase;color:#B39A68;">You Are Invited</p>
          <p style="margin:0;font-family:'Cormorant Garamond',Georgia,serif;font-size:32px;font-weight:500;line-height:38px;color:#243D32;">${safeCoupleTitle}</p>
          <p style="margin:6px 0 0;font-size:14px;color:#5C615A;">${safeWeddingDate}${
            safeLocation ? ` &middot; ${safeLocation}` : ""
          }</p>
          <hr style="border:none;border-top:1px solid #E3E2DA;margin:20px 0;" />
          <p style="margin:0 0 12px;font-size:15px;line-height:24px;color:#252824;">
            Namaste <strong>${safeGuestName}</strong>,
          </p>
          <p style="margin:0 0 8px;font-size:14px;line-height:22px;color:#5C615A;">
            We would be honoured to have you celebrate with us. ${escapeHtml(capacityLabel)}.
          </p>
          ${eventsHtml}
          <p style="margin:24px 0;">
            <a href="${safeUrl}" style="display:inline-block;padding:12px 24px;background-color:#243D32;color:#FFFFFF;text-decoration:none;border-radius:6px;font-size:14px;font-weight:500;">
              View Invitation &amp; RSVP
            </a>
          </p>
          <p style="margin:0;font-size:12px;line-height:18px;color:#5C615A;">
            This private link is unique to your household and requires no login.
          </p>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject, html, text };
}

export interface RsvpReminderEmailParams {
  guestName: string;
  coupleTitle: string;
  weddingDateLabel: string;
  maxGuests: number;
  invitationUrl: string;
}

export function buildRsvpReminderEmail({
  guestName,
  coupleTitle,
  weddingDateLabel,
  maxGuests,
  invitationUrl,
}: RsvpReminderEmailParams) {
  const safeGuestName = escapeHtml(guestName);
  const safeCoupleTitle = escapeHtml(coupleTitle);
  const safeWeddingDate = escapeHtml(weddingDateLabel);
  const safeUrl = escapeHtml(invitationUrl);
  const capacityLabel =
    maxGuests === 1 ? "1 seat reserved" : `up to ${maxGuests} seats reserved`;

  const subject = `Gentle reminder: RSVP for ${coupleTitle}`;
  const text = [
    `Namaste ${guestName},`,
    "",
    `We are looking forward to celebrating the wedding of ${coupleTitle} on ${weddingDateLabel} and noticed we have not yet received your RSVP (${capacityLabel}).`,
    "",
    "Please confirm your attendance using your private invitation link:",
    invitationUrl,
    "",
    "This link is private to your household and requires no login.",
  ].join("\n");

  const html = `<!DOCTYPE html>
<html lang="en">
  <body style="margin:0;padding:32px 16px;background-color:#F8F7F2;color:#252824;font-family:Manrope,Arial,sans-serif;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background-color:#FFFFFF;border:1px solid #E3E2DA;border-radius:12px;">
      <tr>
        <td style="padding:32px;">
          <p style="margin:0 0 6px;font-size:11px;font-weight:600;letter-spacing:0.18em;text-transform:uppercase;color:#B39A68;">RSVP Reminder</p>
          <p style="margin:0;font-family:'Cormorant Garamond',Georgia,serif;font-size:32px;font-weight:500;line-height:38px;color:#243D32;">${safeCoupleTitle}</p>
          <p style="margin:6px 0 0;font-size:14px;color:#5C615A;">${safeWeddingDate}</p>
          <hr style="border:none;border-top:1px solid #E3E2DA;margin:20px 0;" />
          <p style="margin:0 0 12px;font-size:15px;line-height:24px;color:#252824;">
            Namaste <strong>${safeGuestName}</strong>,
          </p>
          <p style="margin:0 0 16px;font-size:14px;line-height:22px;color:#5C615A;">
            We would love to know if you can join us for the celebrations (${escapeHtml(capacityLabel)}). Please confirm your attendance below.
          </p>
          <p style="margin:24px 0;">
            <a href="${safeUrl}" style="display:inline-block;padding:12px 24px;background-color:#243D32;color:#FFFFFF;text-decoration:none;border-radius:6px;font-size:14px;font-weight:500;">
              Confirm RSVP
            </a>
          </p>
          <p style="margin:0;font-size:12px;line-height:18px;color:#5C615A;">
            This private link is unique to your household and requires no login.
          </p>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject, html, text };
}
