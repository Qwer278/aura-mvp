# Supabase Email Templates

Dark-mode, inline-CSS email templates for Aura's transactional emails.

## How to use

These files are **not** deployed with the app — Supabase stores email templates
in its dashboard. Copy/paste each template into the matching editor:

1. Go to **Supabase Dashboard → Your project → Authentication → Email Templates**.
2. For each template, paste the HTML into the **Message body** box and set the
   **Subject** field.
3. Save.

| File | Template name | Suggested subject |
| --- | --- | --- |
| `confirm-signup.html` | Confirm signup | `Confirm your email — Aura` |
| `magic-link.html` | Magic Link | `Your magic link — Aura` |
| `reset-password.html` | Reset Password | `Reset your password — Aura` |

> Supabase renders these as Go templates. The `{{ .ConfirmationURL }}`,
> `{{ .Token }}`, `{{ .Email }}`, and `{{ .SiteURL }}` variables are substituted
> automatically. Do not rename or remove them.

## Customizing

- **Colors / fonts**: all styling is inline, so edit the `style="..."` attributes
  directly. The brand gradient is violet `#8b5cf6` → fuchsia `#d946ef`.
- **`{{ .RedirectTo }}`**: if you set a custom `emailRedirectTo` on auth calls,
  it is included in the confirmation URL automatically — no template change needed.
- **`{{ .Data }}`**: any custom metadata passed to `signUp({ options: { data } })`
  is available (e.g. `{{ .Data.full_name }}`).

## Sending these emails

Email sending is disabled by default on a fresh Supabase project. To go live:

1. **Authentication → Providers → Email** — confirm "Enable Email provider".
2. **Authentication → Settings → SMTP** — connect your SMTP provider (Resend,
   Postmark, Mailgun, SendGrid, SES…). Until SMTP is configured, emails appear
   in the dashboard under **Authentication → Users** instead of being delivered.
