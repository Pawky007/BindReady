# BindReady

BindReady is a small web page that writes the email asking a client for the documents needed to bind their insurance policy.

Copy a row from the Excel sheet (or many rows with the header row), press **Ctrl+V** on the page, check the preview, then click **Open in Gmail**. Gmail opens a new message with To, Cc and subject filled in, and the email is copied so you can paste it with the bold.

## What it does

- **One client or a whole list.** Paste many rows and work down the list. Each client is ticked when you open their email.
- **Learns your columns.** Copy the header row once ("Insured Name", "Client Email", "Policy #", "Docs Needed"…) and BindReady remembers which column is which. Without it, it guesses from what's in each cell.
- **Email types.** New policy, Reminder, Renewal, Endorsement and a Bangla version, all editable under Settings. You can add your own.
- **Reminders ask only for what's missing.** Click a document when the client has sent it, and it's left out of the next email.
- **Tips for the client.** Each document code can have a short tip ("Front and back, not expired") that appears under it in the email.
- **Checks before sending.** It warns about email typos, codes with no meaning, a missing signature, an email text without `{documents}`, unfilled placeholders, the example client, and an email already opened for that client today.
- **Today's log.** Every email you open is listed, with a button to copy the list as Excel rows for your sheet.
- **Share settings.** Save your codes, wording and CC to a file and send it to a coworker. Signatures are never in the file.
- **Other niceties.** Open in Outlook or another mail app, light and dark mode, keyboard shortcuts (Ctrl+Enter open in Gmail, Alt+↓/↑ next/previous client, Alt+N new client), works offline and can be installed as an app.

## Placeholders

`{name}` client name · `{policy}` policy number · `{type}` policy type · `{documents}` documents still needed · `{deadline}` reply-by date · `{date}` today · `{signature}` your signature

## Files

| File | What it is |
|---|---|
| `index.html` | The page |
| `style.css` | Colours and layout |
| `logic.js` | Reading Excel rows and building the emails (no page code, so it can be tested) |
| `app.js` | The page: buttons, settings, list, log |
| `sw.js`, `manifest.webmanifest`, `icons/` | Offline use and installing as an app |
| `fonts/` | Public Sans and IBM Plex Mono (SIL Open Font License), served from this site |
| `tests/` | Tests for `logic.js` |

## Changing the defaults

All in `logic.js`: `DEFAULT_CODES` (document codes and tips) and `DEFAULT_TEMPLATES` (email types and wording). The default CC is in `app.js`; search for `megainsurancenyc@gmail.com`.

Each person can change wording, codes, signature and CC under **Settings**. Those changes are saved in their own browser only.

**After changing any file**, bump `VERSION` at the top of `sw.js` (e.g. `bindready-v3`) so everyone gets the new copy.

## Tests

With Node.js 18 or newer: `npm test`

## Privacy

Nothing typed into the page is sent anywhere or saved online. Fonts are served from this site, not Google. Client details stay on the page until you click Open in Gmail or Open in mail app. The only client details kept in the browser are in **Emailed today** (kept for 7 days); use **Clear log** to remove them.

## Credit

Made by Abrar Rejwan Prince.
