# Player stats finder

Pick your Google Sheets, type a player, and get that player's row from every sheet plus a combined total.

- Reads sheets with this header: `NO | PLAYER | GOALS | ASSISTS | G:A | GAMES | G/A PER GAME | HATTRICK | MOTM`
- You choose which sheets to search from a list of your own Google Drive sheets.
- Read-only. The app can never change your sheets.
- Limit what is read with a cell range (`A1:I40`), a list of tabs, or "first table only" (skips a per 90 table).
- Runs in any browser and installs on Android as an app (see `docs/APK.md`).

No server and no build step. It is plain HTML and JavaScript hosted free on GitHub Pages.

## Set it up (about 15 minutes, once)

### 1. Put the code on GitHub
1. Create a new repository on GitHub, for example `player-stats`.
2. Upload everything in this folder, or run:
   ```
   git init && git add . && git commit -m "Player stats finder"
   git branch -M main
   git remote add origin https://github.com/YOUR-NAME/player-stats.git
   git push -u origin main
   ```
3. In the repository go to **Settings → Pages** and set **Source** to **GitHub Actions**.
4. Open the **Actions** tab. The "Test and deploy" run publishes the site.
   Your address is `https://YOUR-NAME.github.io/player-stats/`.

### 2. Create the Google login (Client ID)
1. Go to https://console.cloud.google.com and create a project (any name).
2. **APIs & Services → Library**: enable **Google Sheets API** and **Google Drive API**.
3. **APIs & Services → OAuth consent screen** (called Google Auth Platform in newer consoles):
   - User type **External**, fill in the app name and your email.
   - Add the scopes `.../auth/spreadsheets.readonly` and `.../auth/drive.metadata.readonly`.
   - Leave the app in **Testing** and add your own Google account under **Test users**. No Google review is needed for personal use.
4. **Credentials → Create credentials → OAuth client ID**:
   - Application type **Web application**.
   - **Authorized JavaScript origins**: `https://YOUR-NAME.github.io` (no path, no trailing slash).
   - Copy the **Client ID**.

### 3. Paste the Client ID
1. Open `public/js/config.js` in your repository and replace the placeholder with your Client ID.
2. Commit. The site republishes in about a minute.

A Client ID is not a secret, so it is safe in a public repository.

### 4. Use it
1. Open your site address and press **Sign in with Google**.
2. Press **Choose sheets**, tick the sheets to search, press **Done**.
3. Type a name and press **Search all sheets**.

Google shows an "unverified app" warning because the app is in Testing mode. Press **Continue**. With Testing mode, Google ends the sign-in after 7 days, so you sign in again about once a week.

## Run it on your own computer
```
npm start        # serves public/ at http://localhost:8080
npm test         # runs the parsing tests
```
For local use, also add `http://localhost:8080` to **Authorized JavaScript origins**.

## Install as an Android app
Open the site in Chrome on your phone and choose **Install app** from the menu. To get a real `.apk` file, see `docs/APK.md`.

## How it reads the sheets
- Finds the header row on each tab, even with title rows above it.
- Matches names ignoring case and accents. `olmo` finds `Dani Olmo`.
- Shows each sheet's row with its tab and row number, then a total. GA per game is goals plus assists divided by games, worked out from the totals.
- Warns when a sheet has no matching row, no readable header, the same player twice, two different names matching, or a G:A value that disagrees with goals plus assists.
