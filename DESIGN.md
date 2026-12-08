# Helpdesk AI: UI design

The plan for the web client in `client/`. It describes screens that are **not built yet**; today the client only shows the server's health status.

## Idea

Someone arrives with a problem, gets an answer and leaves. The feeling to aim for: **"Someone's here, and this will be quick."**

1. One thing at a time: one heading, one task, one main button.
2. Answers are the most solid thing on screen. Everything else stays quiet.
3. Be honest: say what is happening, what failed and what to do next.
4. Only show what the server can really do.

The inspiration is Hark's sign-in and chat. We borrow its layout and calm, never its name, logo, images, footage or lettering. Local screenshots live in `design-refs/`, which git ignores.

## Look

One light theme. Still backgrounds, no looping video, no dark mode yet.

| Token | Value | Use |
|---|---|---|
| `page` | gradient `#e6eef6` to `#f1f1ef`, top to bottom | Chat and form background |
| `brand` | gradient `#14204a` to `#46557a`, top to bottom | Sign-in side panel |
| `action` | `#14204a` | Main buttons, with white text |
| `ink` | `#0f172a` | Body text |
| `muted` | `#475569` | Secondary text, placeholders, status |
| `surface` | `#ffffff` | Answer bubbles, inputs |
| `user` | `#d5e4f0` | Your message bubbles |
| `error` | `#b42318` on `#fef3f2` | Error banners |

All text pairs above are at least 4.5:1 contrast. Keep it that way: no faint grey on tinted backgrounds.

- **Type:** system sans-serif. Body 15–16px, headings 24–30px. No web fonts.
- **Shape:** bubbles `rounded-3xl`, inputs and buttons `rounded-full`, no divider lines between messages.
- **Space:** generous. 12px between bubbles from the same side, 24px between turns.
- **Motion:** short fades only, and none when the user prefers reduced motion.

## Screens

No router: the app shows sign-in or chat depending on `GET /auth/me`.

### Sign in and create account

```
┌──────────────────┬──────────────────────────┐
│                  │       Helpdesk AI        │
│  brand panel     │                          │
│                  │  Welcome back.           │
│  "Ask us         │  ( Email               ) │
│   anything."     │  ( Password    👁   (→) ) │
│                  │  New here? Create one    │
└──────────────────┴──────────────────────────┘
```

- Form column about 380px wide. Below 768px the brand panel is hidden.
- Both screens share the layout. Create account uses the heading "Create your account."
- Email and password on the same screen (no email-first step).
- Password placeholder: "Password (8+ characters)". The server accepts 8–72 bytes.
- Eye button shows or hides the password. The arrow button is disabled until both fields are filled, and while sending.
- Errors appear in a banner above the fields.
- **No "Forgot password?" link.** There is no reset endpoint. If needed, show "Forgot your password? Contact support." with `support@northstar-demo.example`.

### Chat

- One centered column, at most 520px wide, full width on phones.
- Slim header: app name, "New chat", past conversations (the server lists the latest 20) and "Sign out".
- Answers: `surface` bubbles on the left. Your messages: `user` bubbles on the right.
- Replies are plain text with blank lines. Keep line breaks (`whitespace-pre-wrap`); never render HTML.
- Pill input fixed at the bottom, "Ask about your order, shipping or returns". Limit 2000 characters; show a counter near the limit.
- The send button turns `action` navy once there is text. Enter sends, Shift+Enter adds a line, and Enter is ignored while an input method is composing.

**Empty chat:** "Hi, how can we help?" with four starter questions that send on tap:

- What is the return window?
- How long does standard shipping take?
- Which payment methods do you accept?
- When is support open?

**While waiting:** your message appears at once, then a status pill, "Finding your answer…". There is no streaming. Disable sending until the reply arrives.

**If sending fails:** keep the message, show the reason under it and offer Retry.

## Error text

All user-facing error text comes from `describeError` in `client/src/utils/errors.ts`.

| Code | Text | Also |
|---|---|---|
| `NETWORK` | Can't reach the server. Check your connection and try again. | Retry |
| `TIMEOUT`, `AI_TIMEOUT` | The request took too long. Try again. | Retry |
| `UNAUTHORIZED` (sign-in form) | Invalid email or password. | |
| `UNAUTHORIZED` (anywhere else) | none | Return to sign-in |
| `EMAIL_TAKEN` | That email already has an account. | Offer sign-in |
| `VALIDATION_ERROR` | The server's message | |
| `RATE_LIMITED` | Too many attempts. Wait a few minutes. | |
| `BUSY` | We're busy right now. Try again in a minute. | Retry |
| `DAILY_LIMIT` | Today's message limit is used up. It resets at 00:00 UTC. | Disable input |
| `CONVERSATION_FULL` | This chat is full. Start a new one. | New chat button |
| `AI_NOT_CONFIGURED` | The assistant isn't available right now. | |
| anything else | Something went wrong. Please try again. | Retry |

## Accessibility

- Every input has a label, even if visually hidden. Icon buttons have an `aria-label`.
- Visible focus ring on everything clickable. Touch targets at least 44px.
- New replies and errors are announced (`aria-live="polite"`, `role="alert"`).
- Use `autocomplete="email"`, `current-password` and `new-password`.

## Before building

The current client needs these changes:

- `request()` only does GET. It needs a method and a JSON body.
- Its timeout is 10 seconds, but the server waits up to 30 for the AI. Chat send needs a longer one, such as 35 seconds.
- Each message needs a UUID `requestId`. **Retry must reuse the same one**, so a message is not saved or counted twice.

Keep the existing structure: components render, hooks hold logic, only hooks call `src/api`.

## Not doing

Password reset, attachments, voice, read receipts, widgets or a home screen, a projects tab, dark mode, and a count of messages left (the server has no endpoint for it).
