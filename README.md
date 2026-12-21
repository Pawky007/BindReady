# BindReady

BindReady is a small web page that writes the email asking a client for the documents needed to bind their insurance policy.

Copy a row from the Excel sheet (or many rows with the header row), press **Ctrl+V** on the page, check the preview, then click **Open in Gmail**. Gmail opens a new message with To, Cc and subject filled in, and the email is copied so you can paste it with the bold.

## What it does

- **One client or a whole list.** Paste many rows and work down the list. Each client is ticked when you open their email.
- **Columns in any order.** BindReady works out which column is which from what's in it: emails, policy numbers, document codes, names. A header row helps but isn't needed, and unusual header names are fine. It fills everything in by itself and learns your sheet's layout. If it had to guess between two look-alike columns it says which one it picked; open **Check columns** to change it. Your fix is remembered (only the choice, never the client data).
- **Email types.** New policy, Reminder, Renewal, Endorsement and a Bangla version, all editable under Settings. You can add your own.
- **Reminders ask only for what's missing.** Click a document when the client has sent it, and it's left out of the next email.
- **Tips for the client.** Each document code can have a short tip ("Front and back, not expired") that appears under it in the email.
- **Checks before sending.** It warns about email typos, codes with no meaning, a missing signature, an email text without `{documents}`, unfilled placeholders and the example client.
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
| `app.js` | The page: buttons, settings, client list |
| `sw.js`, `manifest.webmanifest`, `icons/` | Offline use and installing as an app |
| `fonts/` | Libre Franklin and IBM Plex Mono (SIL Open Font License), served from this site |
| `tests/` | Tests for `logic.js` |

## Changing the defaults

All in `logic.js`: `DEFAULT_CODES` (document codes and tips) and `DEFAULT_TEMPLATES` (email types and wording). The default CC is in `app.js`; search for `megainsurancenyc@gmail.com`.

Each person can change wording, codes, signature and CC under **Settings**. Those changes are saved in their own browser only.

**After changing any file**, bump `VERSION` at the top of `sw.js` (e.g. `bindready-v3`) so everyone gets the new copy.

## Tests

With Node.js 18 or newer: `npm test`

## Privacy

BindReady never saves client details, in the browser or online. They stay on the page only until the next paste, New client, or closing the page. The only things saved in the browser are your own settings: signature, CC, wording, document codes and your column corrections. Fonts are served from this site, not Google, so nothing is sent anywhere until you open the email in Gmail or your mail app.

## Credit

Made by Abrar Rejwan Prince.
