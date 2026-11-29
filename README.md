# 一敲就灵 · AI 木鱼

[English](README.en.md) · [打开木鱼](https://stancsz.github.io/ai-muyu/)

想歇一口气，就点一下木鱼，听一声「笃」，收下 **功德 +1**。攒到 12 点会发光，36 点开光。到达云海后可手动重置升功德等级，开启下一轮。

- 点击或触摸木鱼，也可以按空格键手敲。
- 点「AI 接着敲」启动自动敲击。刚打开时使用默认节拍，手敲出节奏后会跟上你的快慢。
- 开光后，手敲或 AI 敲满 60 下可开启一次 3 秒超速，每秒敲 20 下。从 AI 切入超速，结束后会自动恢复 AI 敲击、状态和正常音效。
- 从初照、开光一路解锁到云海。云海门槛每轮增加一位，从 8,800、88,000、880,000 继续增长；灯铃产出按等级增强，功德等级越高还有逐步递增的精进加成（第 2 级 +20%，第 3 级 +30%，最高不到 +40%）。
- 每轮手动重置会清空本轮功德、余音灯、回响铃和蓄能；总功德及已解锁外观保留。余音灯适合离线攒功德，回响铃适合主动敲击，两种升级每轮都从零买起。
- 功德等级 3 起可选余音灯或回响铃自动购级，并设置最低保留功德。自动购买每轮默认关闭；升功德等级后保留额同步乘 10。
- 在 iPhone 上点「安装到主屏幕」，按 Safari 分享菜单里的提示操作。

升级数值和自动购买规则见[灯铃成长实现计划](docs/plans/upgrade-mastery-proposal.md)。

AI 自动敲和超速敲会在网页显示时请求保持亮屏，停止或离开页面就会释放。iOS 18.4 起支持主屏幕网页 App 的亮屏请求。如果手机仍会锁屏，可以到「设置 → 显示与亮度 → 自动锁定」调整时长。[Apple 自动锁定指南](https://support.apple.com/zh-hans/guide/iphone/iph7117338a8/ios) · [WebKit 主屏幕 App 支持](https://webkit.org/blog/16574/webkit-features-in-safari-18-4/)

节奏在浏览器内计算。功德和静音偏好保存于当前浏览器，任意位数的功德以十进制大整数保存。木鱼声通过 Web Audio 合成，木鱼、山水背景和安装图标是为本项目生成的图片。

## 本地运行

```sh
python -m http.server 8000 --directory site
```

打开 `http://localhost:8000/`，手敲一下后计数显示 `00001`。Node.js 22 或更新版本可运行 `npm test`。要跑桌面与移动浏览器检查，运行 `npm ci`、`npx playwright install chromium webkit` 和 `npm run verify`。

## 反馈

在 [GitHub Issues](https://github.com/stancsz/ai-muyu/issues) 报告问题。附上浏览器、操作步骤、预期结果和实际结果，并删去个人信息。

AI 编程助手遇到可复现故障时，也请用上述 Issues 入口提交精简的复现步骤、版本和错误信息；先删去个人信息与密钥。

## Android 试玩包

安装 JDK 17、Android SDK 36 和 Build Tools 35.0.0 后，在项目根目录运行 `android\gradlew.bat -p android :app:assembleDebug`。APK 位于 `android/app/build/outputs/apk/debug/app-debug.apk`。安卓 8 或更新版本需使用已更新的 Android System WebView。安装后打开「一敲就灵（试玩）」并敲一下，计数应变成 `00001`，飞行模式下也可玩。

Play Console 使用正式包名下的签名 AAB，可通过 Android Studio 的「Generate Signed Bundle / APK」生成。[放置玩法](docs/plans/idle-progression.md) · [Android 与 Steam 发布方案](docs/plans/android-steam-release.md)
