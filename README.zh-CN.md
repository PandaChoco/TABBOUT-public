# TABBOUT

[English](README.md) | [中文](README.zh-CN.md)

**TABBOUT** 是一个本地优先的 Chrome 新标签页扩展，适合那些经常开着一堆标签页工作、研究、阅读和做项目的人。

它会把原本空白的新标签页换成一个安静的工作台：当前打开的 tabs 会按域名自动分组，你想留下的链接可以保存到基于 Chrome 书签的收藏区里。

没有服务器。没有账号。没有分析追踪。你的 tab 数据留在 Chrome 里。

![TABBOUT 预览](docs/assets/tabbout-preview.png)

## 项目来源

TABBOUT fork 自 [zarazhangrui/tab-out](https://github.com/zarazhangrui/tab-out)。

感谢 Zara 做出了最初的 Tab Out，并且把这个想法真实地发布出来。看到她把这件事做出来，给了我很大的动力，让我快速 vibecode 了一个更贴近自己日常 tab 清理习惯的版本。

## 它能做什么

- 把当前打开的 tabs 按域名分组展示。
- 把常见首页放进 **Homepages** 分组。
- 点击任意 tab 标题，直接跳转到真实的 Chrome tab。
- 把 tab 保存到基于书签的 **Captured** collection。
- 保存整个 tab group 或当前窗口。
- 标记重复打开的 tabs。
- 关闭 tab 时带有动效、声音和小 confetti。
- 可以把卡片从 Open Tabs 拖到保存区，也可以在不同 collection 之间拖动。
- 删除单个卡片时直接删除；删除整个 group 或 collection 时才会确认。
- 支持从 `JSON`、`TXT`、浏览器书签导出的 `HTML` 导入链接库。

## 为什么会需要它

Chrome 的 tab 栏在 tabs 很少时够用，但当一次研究、购物比较、写代码、看资料的过程变成几十个 tabs 后，它就只剩下一排 favicon 了。

TABBOUT 给这种混乱状态一个可见的结构：

- 做产品、论文、文档或设计参考研究时，可以快速看清每个域名下打开了什么。
- 想关闭 tabs 但又不想丢掉几个重要页面时，可以先保存再清理。
- 已经打开过的页面可以直接跳回去，不需要在浏览器窗口之间找。
- 重复 tabs 可以被识别出来并快速清理。
- 保存下来的页面可以像移动卡片一样，在不同盒子里重新分类。
- 全部数据都保存在本地 Chrome 环境，不需要把浏览状态交给一个网页服务。

## 安装

TABBOUT 只是一个 Chrome 扩展文件夹。不需要懂 Git，不需要 npm，不需要 Node.js，也不需要编译。

### 方式 A：Download ZIP

如果你只是想安装使用，推荐这个方式。

1. 打开这个 GitHub 仓库页面。
2. 点击绿色的 **Code** 按钮。
3. 点击 **Download ZIP**。

![从 GitHub 下载 ZIP](docs/assets/download-zip-guide.svg)

4. 解压下载好的 ZIP 文件。
5. 打开解压后的文件夹，里面会有一个 `extension/` 文件夹。

等一下要让 Chrome 选择的是这个文件夹：

```text
TABBOUT-public-main/
└── extension/
    ├── manifest.json
    ├── index.html
    └── app.js
```

### 方式 B：用 Git 克隆

如果你本来就会用 Git，也可以用这个方式。

1. 克隆仓库：

```bash
git clone https://github.com/PandaChoco/TABBOUT-public.git
cd TABBOUT-public
```

等一下要让 Chrome 选择的是：

```text
TABBOUT-public/extension/
```

### 在 Chrome 里加载扩展

下载 ZIP 或 Git 克隆完成后：

1. 打开 Chrome 扩展管理页面：

```text
chrome://extensions
```

2. 打开右上角的 **Developer mode / 开发者模式**。

3. 点击 **Load unpacked / 加载已解压的扩展程序**。

4. 选择 `extension/` 文件夹。不要选择整个项目文件夹。

![在 Chrome 里加载 extension 文件夹](docs/assets/load-unpacked-guide.svg)

5. 打开一个新标签页。

如果 Chrome 提示找不到 manifest，说明选错文件夹了。请选择那个直接包含 `manifest.json` 的 `extension/` 文件夹。

## 数据存在哪里

TABBOUT 使用 Chrome 原生能力保存数据：

- 当前打开的 tabs 来自 `chrome.tabs`。
- 保存的 links 和 collections 存在 Chrome 书签里。
- 少量界面偏好存在 Chrome extension storage 里。
- 可选的本地分组规则写在 `extension/config.local.js`。

扩展没有后端服务，也不会把浏览数据发送到外部服务。

## 本地自定义

如果你想按自己的工作习惯调整分组规则，可以编辑 `extension/config.local.js`。

例如：把几个工作域名合并成一个组，或者把某个路径也视为首页。

## 开发

这是一个纯 Chrome 扩展。没有 bundler，也没有安装步骤。

常用检查命令：

```bash
for f in extension/*.js; do node --check "$f" || exit 1; done
node -e "JSON.parse(require('fs').readFileSync('extension/manifest.json','utf8'));"
git diff --check
```

## License

MIT. See [LICENSE](LICENSE).
