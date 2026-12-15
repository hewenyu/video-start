---
name: video-start
description: 制作或迭代视频成片、3D 动画、产品广告、程序化动效和微距水珠特效。根据任务选择 C++、Blender/Cycles、兼容的 Angelo 或其他渲染器，完成分镜、建模、材质灯光、运镜、逐帧渲染、配乐音效、剪辑编码及验收。Use for end-to-end video production and rendering, including custom frame sequences.
---

# Video Start

根据用户要求交付成片、工程，或限定的制作环节。完整制片任务应实际执行到可播放文件，修正预览中发现的问题。沿用用户现有素材、代码、工具链和输出规格。仅当用户要演示时直接使用样片内容，其他任务按主题重写场景和声音。

## 制作决策

1. 从需求提取主体、受众、片长、画幅、视觉参考、动作、字幕、音轨和交付格式。缺省按用途选可改的参数。用秒和整数帧编号列出镜头起止、焦点、动作、声画同步点；短片可以在工作上下文内完成这一步。
2. 先确认能用的工具和素材。优先使用用户指定的渲染器。需要真实几何、遮挡、透明透射或多视角时用三维场景；适合数学描述的特写、图形或自定义渲染可用 C++；现有工程或其他引擎沿用原生流程。详见 [引擎接入](references/engines.md)。
3. 确定轮廓、比例、镜头，再为可见区域增加接缝、材质、反射与微观细节。按 [镜头与质感](references/lookdev.md) 处理模型、灯光、雨滴、运动和后期。用用户主体替换示例，避免把样例中的道具、颜色和天气带入无关场景。
4. 渲染低成本预览，实际查看构图、动作转折和最难的材质。检查连续帧中的闪烁、穿插与速度，修正并复验后再全量渲染。长片按镜头缓存或分段，保留能重跑指定帧的工程。
5. 按 [剪辑、声音与验收](references/delivery.md) 合成画面与声音。核对技术参数和实际画面，交付文件路径、复现方式、关键假设和未验证项。用户只要求成片时避免附带临时帧和缓存。

## 随附工具

下文 `$SKILL_DIR` 代表**当前这份 SKILL.md 所在目录的绝对路径**，从加载位置取得并代入命令。可在 Claude 插件、Codex 插件、项目或个人安装目录中使用。脚本自包含，工作文件写入用户工程。在终端里已安装 `video-start` 时可用它替代 `node "$SKILL_DIR/scripts/video.mjs"`。

```sh
node "$SKILL_DIR/scripts/video.mjs" init spot --engine cpp
# 编辑 spot/video.json、场景与音轨，再预览
node "$SKILL_DIR/scripts/video.mjs" preview spot
node "$SKILL_DIR/scripts/video.mjs" render spot
node "$SKILL_DIR/scripts/video.mjs" verify spot
```

工具需要 Node.js 20+、FFmpeg（libx264、AAC）和 ffprobe。`init` 使用新目录，`--engine` 支持 `cpp`、`cycles`、`frames`。已有工程直接使用其渲染命令或导入帧。若用户要求透明背景、EXR、特殊帧率、HDR 母版等，保留原始数据并按交付规格另行编码。
