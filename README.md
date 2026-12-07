<p align="center"><img src="docs/assets/icon.webp" width="88" height="88" alt="技能坞图标"></p>

<h1 align="center">技能坞 · Skill Dock</h1>
<p align="center">在 Windows 搜索、收藏和管理 Agent Skills，支持本地安装和桌面应用导入。</p>
<p align="center">
  <a href="https://mwmshuai666-commits.github.io/skill-dock/">产品介绍</a> ·
  <a href="https://mwmshuai666-commits.github.io/skill-dock/guide.html">使用指南</a> ·
  <a href="https://github.com/mwmshuai666-commits/skill-dock/releases/latest">下载安装</a> ·
  <a href="https://github.com/mwmshuai666-commits/skill-dock/issues">反馈问题</a>
</p>

![技能坞发现页，展示用途分类、数据来源筛选、收藏和技能卡片](docs/assets/discover.webp)

## 功能概览

| 日常任务 | 在技能坞里怎么做 |
| --- | --- |
| 按手头的任务找技能 | 在「发现技能」组合使用中文分类、关键词、来源和智能体筛选。分类优先使用来源标签，信息不足时根据名称和简介匹配。 |
| 继续浏览网上的技能 | skills.sh、ClawHub、腾讯 SkillHub 等按来源分页加载。「热度榜」按平台提供的安装量、下载量或 Star 排序。 |
| 回头看刚找到的技能 | 点击卡片右上角的书签加入「收藏」。打开过的目录条目会出现在「最近查看」，最多保留 30 条。 |
| 准备在其他项目再用 | 在独立技能详情选择「保存到我的技能」，将已预览的包存为本地副本。也可导入 SKILL.md、文件夹或 ZIP，查看版本及导出 ZIP。 |
| 下载后直接安装 | 点卡片的下载图标并选择应用，技能坞会识别目录并写入完整技能包。记住默认应用后，兼容的技能可直接下载安装。 |
| 给多个智能体装同一个技能 | 从技能详情勾选多个目标，为每个目标选择预设或自定义目录。安装前可查看完整路径。 |
| 把技能带进 ChatGPT 或 Claude | 在「桌面应用导入」导出包含技能文件夹的上传用 ZIP，再打开目标平台的技能页完成上传。 |
| 导入 Marvis（马维斯） | 在「桌面应用导入」导出技能文件夹，打开 Marvis 的「技能 → 导入文件夹」并选择它。 |
| 清理和维护现有安装 | 在「已安装」搜索名称、路径或版本，再按智能体、安装来源和状态筛选。可快速找出可更新、目录缺失或本地已修改的条目，也可复制路径。 |
| 取用团队维护的技能 | 连接 GitHub、GitLab 等私有仓库或本机 Git 仓库，按分支和子目录拉取。「已连接 Git」可搜索团队技能。 |
| 更新技能坞 | 在「设置 → 关于与更新」检查 GitHub 上的正式版，下载校验后确认重启安装。 |

## 下载和安装

| 系统 | 安装文件 |
| --- | --- |
| Windows x64 | [前往 GitHub Releases](https://github.com/mwmshuai666-commits/skill-dock/releases) 并选择 `SkillDock-<版本>-Windows-x64.exe`。版本页也提供 SHA-256 校验文件。 |

运行安装包后，选择「仅为我安装」或「为所有用户安装」，再在「选定安装位置」输入完整路径或点击「浏览」。例如，可将程序装进 `D:\工具\技能坞`。请选择新目录、空目录或技能坞现有的安装目录。安装向导使用填写的目录作为程序目录。

在应用里安装技能时，选择的是智能体的技能根目录。例如为 Codex 选择 `D:\AI\skills` 后，名为 `pdf` 的技能会放在 `D:\AI\skills\pdf`。选择自定义目录后，目标智能体还需能读取这个位置。

## 快速开始

1. **发现技能。** 按用途浏览，或在搜索框跨来源查找技能名、作者和关键词。可继续加载后续结果，也可粘贴受支持的 GitHub、skills.sh、ClawHub、腾讯 SkillHub 或 Claude Marketplace 链接。
2. **检查内容。** 打开详情查看 SKILL.md、来源和文件清单。合适的条目可先收藏，准备跨项目复用时则保存到本地库。
3. **直接下载安装。** 从技能卡片选应用并确认安装。要安装到多个位置时，打开详情勾选目标或切换到「桌面应用导入」。Claude Marketplace 插件提供原平台的安装入口。
4. **维护已有安装。** 在「已安装」按状态筛选。由技能坞管理的条目可检查更新和按目标卸载。更新会使用原安装位置。

## 支持的目标与来源

| 本地目标 | 安装范围 | 路径示例 |
| --- | --- | --- |
| Codex | 用户级、项目级、自定义目录 | `%USERPROFILE%\.agents\skills`、`<项目>\.agents\skills` |
| Claude Code | 用户级、项目级、自定义目录 | `%USERPROFILE%\.claude\skills`、`<项目>\.claude\skills` |
| OpenClaw | 共享级、工作区、自定义目录 | `%USERPROFILE%\.openclaw\skills`、`<工作区>\skills` |
| Antigravity（反重力） | 全局、项目级、自定义目录 | `%USERPROFILE%\.gemini\config\skills`、`<项目>\.agents\skills` |

项目根目录、OpenClaw 工作区、默认下载安装应用和各预设范围可在「设置 → 智能体与工作区」配置。检测到 Marvis 的本机自定义技能目录时，可选择写入该目录。Marvis 内也提供从文件夹导入的入口。

Codex 与 Antigravity 选择同一项目的 `.agents\skills` 时共用一个目录。在「已安装」可按这两个智能体分别筛选到同一条共享记录。

## 桌面应用导入

- **ChatGPT 桌面版**可通过「设置 → 导入」迁移 Claude Code、Cowork 或 Cursor 的技能。支持上传技能的工作区可从「插件 → Skills → 添加」上传 ZIP。 [OpenAI 导入说明](https://learn.chatgpt.com/docs/import) · [工作区技能说明](https://help.openai.com/en/articles/20001066-skills-in-chatgpt)
- **Claude 桌面版**启用代码执行与文件创建后，可从「Customize → Skills → ＋ → Create skill」上传 ZIP。 [Claude 技能说明](https://support.claude.com/en/articles/12512180-use-skills-in-claude)
- **Marvis（马维斯）**选择「导出技能文件夹 → 打开 Marvis」，在 Marvis 的「技能」页点击「导入文件夹」，选择与技能同名的目录。

在技能坞的「桌面应用导入」导出的 ZIP 包内含 `技能名/SKILL.md`。技能页会显示上传结果，技能坞在导出后显示「待上传」。

## 搜索来源

| 数据来源 | 可查询内容与热度 |
| --- | --- |
| [skills.sh](https://skills.sh/) | 站内搜索、安装量榜单和原生分页。可从原仓库或受支持的发布者下载技能包。 |
| [ClawHub](https://clawhub.ai/) | 搜索、分类、下载量和 Star，目录跟随平台游标翻页。可下载安装兼容的 OpenClaw 技能。 |
| [腾讯 SkillHub](https://www.skillhub.cn/) | 中文简介、分类、分页搜索和下载量，可直接下载技能包。 |
| [SkillsMP](https://skillsmp.com/search) | 关键词搜索和对应分类筛选，查询可继续翻页。下载从原 GitHub 仓库取文件。 |
| [Claude 官方技能库](https://github.com/anthropics/skills) | Anthropic 公开技能目录、文件及所在仓库的 Star。 |
| [GitHub](https://github.com/topics/agent-skills) | 公开仓库搜索、分页与仓库 Star。可打开仓库中的具体 SKILL.md。 |
| Claude Marketplace | 有技能的 Claude Code 插件与插件安装量。 |
| 已连接 Git | GitHub、GitLab、其他 HTTPS 或 SSH Git 服务及本地仓库，榜单使用技能坞本机新增安装次数。 |

热度榜按所选指标排序。各项数据沿用来源平台的统计方式。继续加载的范围随来源接口而定，SkillsMP 需输入关键词或选择可查询的分类。

## 使用私有 Git 仓库

安装 Git for Windows，并确认 `git --version` 可运行。在「设置 → Git 仓库」填入克隆地址，选择 HTTPS、SSH 或本机已克隆的仓库。HTTPS 可提供只有读取权限的令牌，GitLab 可使用 `read_repository`。SSH 使用本机 Git 的密钥和已知主机配置。技能坞通过 Windows 凭据加密保护保存的令牌。

分支留空时使用默认分支。技能子目录可限制索引范围。本机仓库索引已经提交的文件，变更提交后可用「拉取更新」同步。私有 Git 的本机排行会记录成功写入新目标的次数。

## 本地数据与更新

- 在「设置 → 关于与更新」检查软件正式版。下载校验成功后点击「重启并安装」并确认。升级沿用已安装的软件目录。使用 v0.2.6 或更早版本的用户，先从发布页运行新版安装包覆盖安装一次。
- 收藏与最近查看记录存储在当前 Windows 用户的技能坞数据中。收藏保留来源条目，保存到「我的技能」会保留可离线打开的完整技能包。
- 技能坞安装时会检查包内容并复制到确认的目录。包中的脚本随文件保存，由智能体按其运行机制处理。
- 已安装页会提示同名冲突和本地修改。通过应用卸载受管技能时，程序将该技能移入系统回收站。
- 关闭或最小化窗口会收起到 Windows 通知区域。点击托盘图标恢复窗口，右键可退出。

## 本地开发

使用 Node.js 22.12 或更新版本。在项目根目录执行。

```powershell
npm ci
npm run dev
npm run dist:win
```

桌面端由 Vue 3、Vite、Electron 和 SQLite 构建。Windows 安装包输出到 `release\` 目录。介绍页及指南位于 `docs\`，可直接打开 [index.html](docs/index.html)，同一个目录也用于 GitHub Pages。

## 发布软件更新

提高 `package.json` 中的版本号并同步锁文件。在 Windows 运行 `npm run dist:win`，将同一次构建产出的安装包、`.exe.blockmap` 和 `latest.yml` 上传到对应版本号的 GitHub Release。填好更新记录并发布为正式版后，应用即可查到它。升级依赖原软件的应用标识和安装范围。

## 反馈和依赖声明

反馈时可附应用版本、智能体名称、来源和脱敏后的复现步骤。[GitHub Issues](https://github.com/mwmshuai666-commits/skill-dock/issues)

发行变化见 [更新记录](CHANGELOG.md)。第三方组件及许可见 [第三方声明](THIRD-PARTY-NOTICES.md)。
