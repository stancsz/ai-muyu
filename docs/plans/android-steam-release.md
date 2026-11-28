# 一敲就灵 Android 与 Steam 发布方案

## 第一版做什么

第一版采用放置循环。手敲、AI 跟敲、短时超速和可升级的余音灯共同攒功德。里程碑解锁开光、光效和音高，记录保存在本机。[放置玩法与验收](idle-progression.md)

先找 5 位试玩者，记录他们是否能找到第一盏灯并能说出下一个目标，以及离开后是否愿意回来领取收益。根据结果调奖励间隔，再投入商店素材和 Steam 打包。把 30 秒稳拍挑战留作之后独立试验。

## Android 试玩包

基线是现有网页版的三条敲击路径。让 Android WebView 从 APK 加载同一份 `site/`，保留音效、静音和本地功德。自动模式使用 Android 窗口亮屏能力，停止或切后台时释放。试玩 APK 包名为 `ca.stanchen.aimuyu.preview`，用 Android 调试证书签名。将正式包名 `ca.stanchen.aimuyu` 用于后续 Android App Bundle。试玩记录与正式安装分别存储。

验收用 Android 16 模拟器在飞行模式下安装并启动，验证页面资源、手敲、AI 跟敲、超速、播放和静音、亮屏、后台暂停和重启后恢复记录。核对 APK 签名、SDK 和嵌入资源，再生成用于验证打包链路的 Release AAB。

0.1.0 试玩包已通过 Android 16 飞行模式验收。模拟器验证了三种敲击、音频信号、静音、Android 窗口亮屏、后台暂停和退到后台后重启续存。敲完立即强制结束进程，在测试中曾丢失最后一次更新，WebView 会异步将本地存储写入磁盘。APK 与 Release AAB 都核对了 11 个嵌入资源，APK 调试签名通过校验。Release AAB 已构建，提交 Play 时使用上传密钥签名。

## 发布顺序

| 平台 | 发布步骤 |
|---|---|
| Android | 试玩 APK 先给熟人。打磨放置循环后，以 API 36 或以上构建签名 AAB，在 Play Console 填中文商店页、内容分级、数据安全和隐私政策，再走测试轨道和生产审核。新个人账号适用 12 位测试者连续加入封闭测试 14 天的门槛。 |
| Steam | 先做 Windows 版。用 WebView2 加载与 Android 共用的本地页面，产出独立启动的 EXE 和资源目录。验收鼠标、空格、音量、本地存档、窗口缩放和离线启动。SteamPipe 上传到私有测试分支，配置 Windows 启动项，录制实机视频和截图，再提交商店页、内容问卷和构建审核。 |
| iPhone | 分享 HTTPS 网页，用户可以加到主屏幕。 |

Google Play 开发者账号一次性 US$25。Steam Direct 每个产品 US$100。Valve 当前的入驻说明对首次几款产品列出付费后至少 21 天，且预告页公开至少两周。现有木鱼、山水和图标由生成式工具制作，提交 Steam 时按预生成内容披露。敲击节奏由本地计算。

如需新的 iPhone 网页地址、隐私政策或正式 APK 下载页，将静态文件发到 Cloudflare Pages。单文件超过 25 MiB 时用 Cloudflare R2。Android 和 Steam 游戏本身从安装包加载资源。

## 发布官方资料

- Google Play [账号](https://support.google.com/googleplay/android-developer/answer/6112435) · [目标 API](https://support.google.com/googleplay/android-developer/answer/11926878) · [封闭测试](https://support.google.com/googleplay/android-developer/answer/14151465) · [AAB](https://support.google.com/googleplay/android-developer/answer/9844679) · [数据安全](https://support.google.com/googleplay/android-developer/answer/10787469)
- Valve [Steamworks 入驻](https://partner.steamgames.com/doc/gettingstarted/onboarding) · [SteamPipe](https://partner.steamgames.com/doc/sdk/uploading) · [内容问卷](https://partner.steamgames.com/doc/gettingstarted/contentsurvey)
- Microsoft [WebView2 本地内容](https://learn.microsoft.com/microsoft-edge/webview2/concepts/working-with-local-content)
- Cloudflare [Pages 文件限制](https://developers.cloudflare.com/pages/platform/limits/)
