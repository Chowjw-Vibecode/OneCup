# OneCup 更新助手

适用于要求扩展管理授权的 Decaid 和带「复制配对公钥」的 OneCup。助手只安装 GitHub 的 Chowjw-Vibecode/OneCup 或 Gitee 的 chowjw/OneCup 正式皮肤包。第一次从 0.2.44 或更早版本升级到带配对功能的皮肤，需要先用 Decaid 原生皮肤管理安装新版。

## 一次配对

1. 在 Decaid 原生插件管理中选择「从 ZIP 安装」，选用本项目发行附件 `onecup-update-helper.reaplugin.zip`。核对插件名称和来源，在原生提示中批准管理皮肤与插件，打开「Auto-load on startup（启动时自动加载）」，再点「Load（加载）」。只点加载会让助手在本次运行期间生效。
2. 在平板的 OneCup 设置中打开「自动更新皮肤」，点「复制配对公钥」。
3. 回到 Decaid 原生插件管理，在「OneCup 更新助手」设置的「OneCup 配对公钥」中粘贴并保存。公钥可以公开。OneCup 使用的私钥只能在这台平板当前皮肤的浏览器存储中签名。
4. 返回 OneCup，可以点「检查更新」。已开启自动更新时，皮肤每小时检查。条件满足后会走所选镜像，在升级前再次检查机器状态、草稿和安装版本。更换平板或清除皮肤浏览器数据后需重新配对。

在 Decaid 关闭助手或清空配对公钥可以撤销授权。OneCup 的自动更新开关控制后续检查与安装。已被 Decaid 受理的安装可能继续完成。

## 构建与验证

需要 Node.js、npm 和 zip。从本目录运行：

```sh
npm ci
npm run build
DECAID_SOURCE=/本机/Decaid源码 npm test
```

安装文件生成于 `dist/onecup-update-helper.reaplugin.zip`。ZIP 根含 Decaid 的 `manifest.json` 和 `plugin.js`，公钥验证使用随包提供许可的 noble-curves 和 noble-hashes。源码里的管理操作仅涉及读取 OneCup 版本和按固定仓库地址安装新版。Decaid 的原生权限名为 `manage.extensions`，该权限本身覆盖所有插件与皮肤。只应为核对过来源的助手批准权限。
