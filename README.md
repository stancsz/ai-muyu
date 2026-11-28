# 一敲就灵 · AI 木鱼

[English](README.en.md) · [打开木鱼](https://stancsz.github.io/ai-muyu/)

想歇一口气，就点一下木鱼，听一声「笃」，收下 **功德 +1**。手敲四下，AI 可以按你刚才的节奏接着敲，也可以开超速档，每秒敲 20 下。

- 点击或触摸木鱼，也可以按空格键手敲。
- 点「AI 接着敲」启动自动敲击。刚打开时使用默认节拍，手敲出节奏后会跟上你的快慢。
- 点「超速敲」每秒敲 20 下，再按一次停止。
- 在 iPhone 上点「安装到主屏幕」，按 Safari 分享菜单里的提示操作。

节奏在浏览器内计算。功德和静音偏好保存于当前浏览器。木鱼声通过 Web Audio 合成，木鱼、山水背景和安装图标是为本项目生成的图片。

## 本地运行

```sh
python -m http.server 8000 --directory site
```

打开 `http://localhost:8000/`，手敲一下后计数显示 `00001`。Node.js 22 或更新版本可运行 `npm test`。要跑桌面与移动浏览器检查，运行 `npm ci`、`npx playwright install chromium webkit` 和 `npm run verify`。

## 反馈

在 [GitHub Issues](https://github.com/stancsz/ai-muyu/issues) 报告问题。附上浏览器、操作步骤、预期结果和实际结果，并删去个人信息。
