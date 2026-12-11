# Getting an APK

Google blocks sign-in inside an ordinary app WebView, so a plain "website in an app" wrapper cannot log in. The route below opens your site through Chrome itself (a Trusted Web Activity), where Google sign-in works.

You need your site live on GitHub Pages first (see the README).

## Option A: install from Chrome (no file, 1 minute)
1. Open your site in Chrome on Android.
2. Menu (three dots) → **Install app** (or **Add to Home screen**).

Chrome builds a real installable app from the site. It has its own icon and opens without the browser bar.

## Option B: a downloadable .apk file with PWABuilder
1. Go to https://www.pwabuilder.com and enter your site address.
2. When the checks finish, press **Package for stores → Android**.
3. Choose **Other Android devices** to get an `.apk` you can install directly (the **Google Play** option gives an `.aab` for the Play Store).
4. Download the zip. It contains the signed `.apk` and a **signing key file**. Keep the key file and its password. You need the same key for every future update.
5. Copy the `.apk` to your phone, open it, and allow "install from unknown sources" when asked.

### Remove the address bar (one extra step)
A Trusted Web Activity shows the browser address bar until the site proves it belongs to the app:
1. Open `assetlinks.json` from the PWABuilder zip.
2. Create a file `public/.well-known/assetlinks.json` in the repository with that content.
3. Commit. After the site republishes, the app opens full screen.

Do **not** commit the signing key (`*.keystore`, `*.jks`). The `.gitignore` already excludes them.

## Option C: build it in GitHub Actions
Not set up. If you want a repository workflow that builds the APK on every push, ask for it. It needs the signing key stored as a GitHub secret.
