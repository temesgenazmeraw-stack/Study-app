# Study Smarter — Grade 7–8 Study Desk

An installable Grade 7–8 study app based on the supplied Ethiopian textbooks. The study materials open directly without an account. Progress is saved in this browser on this device. A phone-share QR code and offline caching support are included.

## Choose the interface language

Use the language selector in the top bar to switch between English and Amharic. The choice is saved in this browser on this device. The interface, progress labels, QR/install guidance, practice controls and results are localized; textbook subject and unit names, summaries, questions, answers and explanations remain unchanged in their source language.

## Run locally

From the extracted `study-app` folder, open PowerShell and run:

```powershell
py -m http.server 8000
```

Keep the terminal open and visit `http://localhost:8000/`. If `py` is unavailable, use `python -m http.server 8000`. Serving over localhost is necessary for the service worker and install features; opening `index.html` directly does not provide PWA offline caching.

## Install on a phone and share by QR

- Host the complete folder at a phone-reachable **HTTPS** address. The home-page QR code and copy/open link buttons are enabled only on HTTPS hosts outside localhost/loopback; the QR generator runs locally and encodes the app's current hosted URL exactly, without calling a QR service. When testing at `http://localhost:8000/`, QR and phone links stay disabled. The app cannot determine whether a hosted URL is reachable from a particular phone or network.
- **Android:** scan the QR code to open the hosted app, then tap **Install app** if offered or use the browser menu's **Install app** / **Add to Home screen** action.
- **iPhone/iPad:** scan the QR code in Camera or open the HTTPS link in Safari, tap **Share**, then **Add to Home Screen**.
- This is a PWA home-screen installation, not an APK or native app download. HTTPS is required for phone installation and service workers.

On the first successful online visit, the service worker caches the app shell, textbook question bank, icons and local QR library. Afterwards, study content and locally saved progress can be used offline on that device. The worker caches only allowlisted static app files.

When publishing an update to cached files, increment `CACHE_NAME` in `service-worker.js` so installed copies receive the new shell.

## Included curriculum

The app maps seven subjects for each grade: Mathematics, English, General Science, Social Studies, Citizenship Education, Amharic, and Afaan Oromo. The Afaan Oromo units follow the contents pages of the supplied Grade 7 and Grade 8 Afaan Oromoo student textbooks. The app contains 115 units and 130 original multiple-choice questions in total; every unit has at least one question, and 15 units have a second question. Grade 7 has 66 questions and Grade 8 has 64. Each question includes an explanation of why the correct answer fits the prompt and unit focus.

Subject practice and timed model exams include the full question bank for that subject; unit practice includes every question for the selected unit.

Questions are original revision exercises grounded in the textbook topics; they are not copied from the textbooks or reference site, and they are not official examination questions.

## Files

- `index.html` — responsive app shell and PWA metadata
- `manifest.webmanifest` — install name, scope, colors and icons
- `service-worker.js` — allowlisted static-shell/offline cache
- `styles.css` — responsive layout and styling
- `i18n.js` — English and Amharic interface labels and messages
- `data.js` — textbook unit map, short summaries and original question bank
- `app.js` — direct study access, QR/share, practice and local progress
- `assets/educ_logo.png` — supplied app logo
- `assets/pwa-icon-192.png`, `assets/pwa-icon-512.png`, `assets/apple-touch-icon.png` — install icons generated from the supplied logo
- `assets/qrcode-generator.js` — local QR library
- `assets/third-party-notices.txt` — bundled library licenses
