# How our emails look

> **Status: implemented 2026-12-28.** The looks are in
> `Services/Email/EmailTemplates.cs`, the words of each email in `Services/Email/Emails.cs`. How they are sent and how to
> check they arrive: [`email-verification.md`](email-verification.md).

One frame — pale page, white card, lifted blue button — in three moods. Which one an email gets
depends on what it tells the reader:

| Template | For | Emails |
|---|---|---|
| `Question` | The signup confirmation only | "Kastriot, is this your email?" — answer A is the button; answer B, "I never signed up", is words, because there is nothing to press |
| `Tiles` | An ordinary action the reader asked for | Password reset (● ● ● ?), confirm a new address (A → B ✓), the admin's test (3 2 1 GO) |
| `Action`, `Message` | Bad or worrying news, and replies | Account about to be deleted, address changed (it may not have been them), copyright outcomes |

**A new email starts from the last row** unless it is plainly good or routine news. A joke over
"your account is about to be deleted" reads as mockery.

## Rules the markup keeps

- **Everything passed in is HTML-encoded.** Usernames are chosen by users; the class comment has the
  attack this stops.
- **No images.** Many clients block them until asked. The tiles are table cells with text in them.
- **DynaPuff is a bonus.** Apple Mail loads it (from Google Fonts, as the site does); Gmail and
  Outlook.com don't, and show Arial Rounded or Trebuchet MS. A design has to work in those.
  Outlook on Windows is kept from the web font by a conditional comment, or it may fall back to
  Times New Roman.
- **Fits a phone by being fluid, with no media queries** — Gmail's apps ignore those for non-Google
  accounts. Checked at 375 and 320 px.
- **The plain-text part says the same**, the link unencoded.
- Older Outlook on Windows squares the corners. Nothing depends on them.

To see them: **System checks → Email** previews every one and sends it. A new email is a method in
`Emails` and a sample in `EmailSamples`.
