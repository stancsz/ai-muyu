# One Knock · AI Wooden Fish

[简体中文](README.md) · [Play](https://stancsz.github.io/ai-muyu/)

Need a breather? Tap the wooden fish for a hollow knock and **功德 +1**. Tap four times and let the game pick up your tempo, or switch on turbo for 20 knocks a second.

- **Manual**. Click or tap the fish, or press Space.
- **Auto**. Select 「AI 接着敲」 to use the tempo from your recent taps. The game has a default tempo for a fresh session.
- **Turbo**. Select 「超速敲」 for 20 knocks per second. Press it again to stop.
- **iPhone**. Select 「安装到主屏幕」 for the steps in Safari’s Share menu.

Auto and turbo request to keep the screen on while the page is visible. Stopping or leaving the page releases the request. Home Screen web apps support this on iOS 18.4 and later. If your phone still locks, adjust the time under Settings → Display & Brightness → Auto-Lock. [Apple Auto-Lock guide](https://support.apple.com/guide/iphone/iph7117338a8/ios) · [WebKit Home Screen support](https://webkit.org/blog/16574/webkit-features-in-safari-18-4/)

Tempo estimation runs in your browser, which also saves your score and mute preference. The game synthesizes its sound with Web Audio. The wooden fish, mountain background and app icon were generated for this game.

## Run locally

```sh
python -m http.server 8000 --directory site
```

Open `http://localhost:8000/` and tap the fish to see `00001`. Node.js 22 or newer can run `npm test`. For the desktop and mobile browser checks, run `npm ci`, `npx playwright install chromium webkit`, and `npm run verify`.

## Feedback

Report problems in [GitHub Issues](https://github.com/stancsz/ai-muyu/issues). Include your browser, steps to reproduce, and the expected and observed results. Remove personal information before posting.
