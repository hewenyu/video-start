# video-start

给 AI 一句创意、参考片或已有素材，让它负责内容、镜头、资产选择、场景建模、渲染、声音和审看返工。Claude Code 和 Codex 共用一份 [Video Start Skill](plugins/video-start/skills/video-start/SKILL.md)。其他能读取 Markdown 的助手可加载整个 `plugins/video-start/skills/video-start/` 目录，从 `SKILL.md` 开始按需读取相对路径。实际制作使用宿主可调用的素材、绘制、剪辑、渲染和视听检查工具。

例如，输入“做一条走进旧书店的短片，结尾停在一张泛黄的票根上”。AI 需要推导拍摄路径、玻璃反射、书架侧面和票面精度，再检查手持运动、门内外声场和最后一帧可读性。换成会议短剪时，重点转为原声选段、上下文、竖屏构图和字幕复核。

## 用 npm 安装

需要 Node.js 20+、npm 和 Git。安装器只依赖 Node.js 标准库。一条命令从 GitHub 将 Skill 装入 Claude Code 和 Codex 的个人技能目录。

```sh
npx --yes github:hewenyu/video-start install --global
```

如果还要在终端长期使用 `video-start` 命令，可以全局安装 CLI。

```sh
npm install -g github:hewenyu/video-start
video-start install --global
```

本地开发可在仓库根目录运行 `npm install -g .`，离线分发可用 `npm pack` 生成独立安装包。

若只给当前项目使用，进入项目目录运行 `video-start install`。加 `--agent codex` 或 `--agent claude` 可单独安装。默认复制到 `.agents/skills/video-start` 和 `.claude/skills/video-start`，`--global` 使用个人主目录。相同版本可重复执行。更新 CLI 后重跑安装命令，内容有差异时加 `--update` 备份旧目录后替换，终端会打印备份路径。移除时删除对应的 `video-start` 技能副本，CLI 可用 `npm uninstall -g @hewenyu/video-start` 移除。

新开会话，在 Codex 输入 `$video-start`，在 Claude Code 输入 `/video-start`，后面直接描述作品。例如：

> 制作 8 秒 9:16 香水广告。开场从玻璃上的凝露移焦到瓶身刻字，镜头拉远，暖色轮廓光扫过瓶盖。配轻柔环境音和一声水滴，交付 MP4 和可重渲的工程。

## 原生插件市场

也可选用客户端原生市场。本地开发时可把市场来源 `hewenyu/video-start` 改为仓库路径。市场安装与 npm 复制技能二选一，避免同名入口重复。

```sh
claude plugin marketplace add hewenyu/video-start
claude plugin install video-start@video-start-market
```

Claude Code 插件中的技能名为 `/video-start:video-start`。

```sh
codex plugin marketplace add hewenyu/video-start
codex plugin add video-start@video-start-market
```

## 跑通第一条有声短片

预览与编码需 `ffmpeg`、`ffprobe`（libx264、AAC）。默认 C++ 模板需要支持 C++17 的 `c++`，可用 `CXX` 指定。可以直接在仓库根目录使用 `node bin/video-start.mjs` 代替已安装的 `video-start`。

```sh
video-start init rain --engine cpp
video-start preview rain
video-start preview rain --at 5,28-32,80
video-start render rain
video-start verify rain
```

`rain/scene.cpp` 是可编辑的深蓝漆面水珠镜头。`rain/video.json` 默认 960×540、24 fps、96 帧。`preview` 生成首中尾三张 PNG，`render` 输出 `rain/final.mp4`，`verify` 重新检查成片参数。音轨 `audio` 可填 `synth`、`mute` 或工程中的混音文件路径。内置模板每次渲染后清理临时帧，校验成功后替换同名成片。

| 入口 | 用法 |
| --- | --- |
| `init dial --engine cycles` | 编辑 `dial/scene.py`。目标为 Blender 4.2+，使用 `BLENDER_BIN` 指定可执行程序，`VIDEO_SAMPLES` 指定采样数。 |
| `init edit --engine frames` | 将任意渲染器输出的帧放在 `edit/frames/`，从 `000000.png` 连续编号。按实际文件设置 `extension`、`width`、`height`、`fps` 和 `frames`，运行 `video-start render edit`。 |

接入 Angelo 时先确认实际版本的后台命令、Python API 和 Cycles 支持。可先导出 PNG 序列走 `frames`。参见[接入说明](plugins/video-start/skills/video-start/references/engines.md)。

## 维护与验证

共享入口在 [SKILL.md](plugins/video-start/skills/video-start/SKILL.md)。插件源位于 `plugins/video-start/`，两个市场清单分别在 `.agents/plugins/` 和 `.claude-plugin/`。发布新版本时同步更新 `package.json` 和两个插件清单的版本。运行 `npm test` 检查安装和编码，`npm pack --dry-run` 检查打包内容。
