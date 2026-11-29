# One Knock · AI Wooden Fish

[简体中文](README.md) · [Play](https://stancsz.github.io/ai-muyu/)

Need a breather? Tap the wooden fish for a hollow knock and **功德 +1**. It begins to glow at 12 merit and lights up with a golden seal at 36. Reach Cloud Sea to manually reset and raise your merit level for another round.

- **Manual**. Click or tap the fish, or press Space.
- **Auto**. Select 「AI 接着敲」 to use the tempo from your recent taps. The game has a default tempo for a fresh session.
- **Turbo**. After the first blessing, charge 60 ordinary knocks for a three-second burst at 20 knocks per second. When started from Auto, the AI resumes with normal sound and status after the burst.
- **Prestige**. Each confirmed reset clears this round's score, Echo Lamp, Echo Bell and turbo charge. Lifetime merit and unlocked looks stay. Cloud Sea needs 8,800, 88,000, 880,000 and ten times more each round.
- **Upgrades**. Buy Echo Lamp ranks for offline income, or Echo Bell ranks for more merit on ordinary knocks. Both reset to rank zero; each merit level adds a shared mastery bonus on top of the tenfold base scale (+20% at level 2, +30% at level 3, approaching but never reaching +40%).
- **Auto-buy**. Merit level 3 unlocks an optional Lamp or Bell target and a reserve amount. It buys at most one rank at a time, stops before spending below the reserve, and turns off after each prestige. The target persists and the reserve scales ×10 with the next level.
- **iPhone**. Select 「安装到主屏幕」 for the steps in Safari’s Share menu.

Auto and turbo request to keep the screen on while the page is visible. Stopping or leaving the page releases the request. Home Screen web apps support this on iOS 18.4 and later. If your phone still locks, adjust the time under Settings → Display & Brightness → Auto-Lock. [Apple Auto-Lock guide](https://support.apple.com/guide/iphone/iph7117338a8/ios) · [WebKit Home Screen support](https://webkit.org/blog/16574/webkit-features-in-safari-18-4/)

Tempo estimation runs in your browser, which also saves your progress and mute preference. Arbitrary-width merit values use decimal big integers. The game synthesizes its sound with Web Audio. The wooden fish, mountain background and app icon were generated for this game.

## Run locally

```sh
python -m http.server 8000 --directory site
```

Open `http://localhost:8000/` and tap the fish to see `00001`. Node.js 22 or newer can run `npm test`. For the desktop and mobile browser checks, run `npm ci`, `npx playwright install chromium webkit`, and `npm run verify`.

## Feedback

Report problems in [GitHub Issues](https://github.com/stancsz/ai-muyu/issues). Include your browser, steps to reproduce, and the expected and observed results. Remove personal information before posting.

AI coding agents that encounter a reproducible failure should use the same Issues link with concise reproduction steps, version and error details. Remove personal information and secrets first.

## Android preview

With JDK 17, Android SDK 36, and Build Tools 35.0.0 installed, run `android\gradlew.bat -p android :app:assembleDebug` from the project root. The APK is at `android/app/build/outputs/apk/debug/app-debug.apk`. Use Android 8 or newer with an up-to-date Android System WebView. Install and open 「一敲就灵（试玩）」. The first tap should show `00001`, including in airplane mode.

For Play Console, use Android Studio’s Generate Signed Bundle / APK command to produce a signed AAB under the production application ID. [Idle progression design in Chinese](docs/plans/idle-progression.md) · [Android and Steam release plan in Chinese](docs/plans/android-steam-release.md)
