# 从电脑批量保存草稿

在网页里选好公众号、知乎，检查各自的标题和正文，导出分发包。电脑上保留一份本项目源码。在项目根目录打开终端，将示例文件名替换为实际下载路径。建议使用 Node.js 22 或更新版本。

## 先在本机检查

```sh
node tools/sync.mjs "稿件.json"
```

这一步只读本地 JSON，不需要安装依赖或登录。它会检查目标、重复项、标题、正文和部分长度限制。通过后仍需在平台确认排版及发布要求。

| 平台 | 本地文字检查 | 命令行直存 |
| --- | --- | --- |
| 微信公众号 | 标题最多 64 字 | 支持草稿 |
| 知乎 | 标题最多 100 字 | 支持草稿 |
| 小红书 | 长文标题最多 20 字，正文最多 10,000 字 | 从网页复制到编辑器 |
| 今日头条、什么值得买 | 标题和正文必填 | 从网页复制到编辑器 |

五个平台可以一起预检。直存仅接入能从源码核对草稿路径的[微信公众号](https://github.com/wechatsync/Wechatsync/blob/v2/packages/core/src/adapters/platforms/weixin.ts)和[知乎](https://github.com/wechatsync/Wechatsync/blob/v2/packages/core/src/adapters/platforms/zhihu.ts)。另三个平台的适配器未在该版本的[公开目录](https://github.com/wechatsync/Wechatsync/blob/v2/packages/core/src/adapters/platforms/index.ts)中提供。混选这些平台时，直存会在提交前拦下整批。请单独导出需要直存的平台。

## 首次配对

1. 在电脑的 Chrome 或 Edge 安装[文章同步助手扩展](https://www.wechatsync.com/#install)，阅读所需权限。建议单独使用创作专用浏览器配置文件。
2. 在项目根目录执行下列命令，使用指定版本的[官方 CLI](https://github.com/wechatsync/Wechatsync/blob/v2/packages/cli/src/index.ts)。运行 `pair` 时，在本机浏览器确认配对。

```sh
npm install --prefix . --no-save --no-package-lock --ignore-scripts @wechatsync/cli@1.2.0
node node_modules/@wechatsync/cli/dist/index.js pair
```

如果 Windows PowerShell 禁用了 npm 脚本，可将第一行的 `npm` 换成 `npm.cmd`。无需配置远程桥接。上游 CLI 运行期间会临时监听端口，默认使用 9527 和 9528。请在可信设备上运行，保持防火墙开启，无需允许外部入站连接。不要把配对令牌、草稿链接或分发包提交到 GitHub。

## 确认后送入草稿箱

打开配对的浏览器，核对每个平台当前登录的是目标账号。确认这批文字稿可以发给所选平台后运行一次。

```sh
node tools/sync.mjs "稿件.json" --send-drafts
```

工具先逐个平台检查登录，再按分发包顺序分别调用同步助手。仅传标题和文字正文，保留段落、换行。Markdown 和 HTML 作为文字处理，不加载文件、封面或外部图片。请到平台后台补齐图片、封面、分类，检查后自行决定是否公开发布。

每个平台必须返回对应标题、平台、成功标记、草稿标记和草稿编号，才会显示草稿回执。回执来自扩展，仍请在平台后台核对。**中断或失败时不要直接重发整批。** 可能已有部分草稿保存成功。检查各平台后，只重新导出确认缺少的稿件。工具不自动重试，也不跨次去重。

## 分发包示例

```json
{
  "title": "为什么会越开越长",
  "body": "第一段。\n\n第二段。",
  "targets": [
    { "id": "weixin" },
    { "id": "zhihu", "title": "工作会议为什么经常超时？", "body": "知乎版正文。" }
  ]
}
```

省略平台标题或正文时沿用全局内容，显式空白会被拦截。文件使用 UTF-8，大小上限 8 MiB。可用 `node --test tests/sync.test.mjs` 运行离线测试，测试只模拟回执。
