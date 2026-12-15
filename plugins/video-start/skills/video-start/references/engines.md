# 引擎接入

`video.json` 控制整数 `fps`、正整数 `frames`、偶数 `width` 和 `height`、`audio`。时长为 `frames / fps`，最后一帧索引是 `frames - 1`。例如 15 秒竖版用 1080×1920、24 fps、360 帧。样例默认 960×540、24 fps、96 帧，先用小尺寸和低采样排查镜头。

## C++

`init spot --engine cpp` 复制 `assets/scene.cpp`。使用 C++17，`CXX` 可指定 clang++ 或 g++ 路径。`paint` 决定底材和嵌线，`rain` 固定散布，`bead` 近似球冠光学，`render` 控制镜头位移、灯光和焦平面。这是二维解析表面，适合材质镜头。需要绕拍时改用真三维几何。

独立渲染器的入口是 `scene WIDTH HEIGHT FPS TOTAL_FRAMES FIRST LAST OUTPUT_DIR`，向目录写二进制 RGB8 P6，文件名 `000000.ppm` 起，区间两端包含。动画用绝对帧 `i/fps` 求值；需首尾到达设计端点时用 `i/max(1,frames-1)`。处理有历史依赖的模拟先烘焙或从最近检查点预热。若依赖 Embree 等链接库，沿用项目构建系统并走 `frames`。

## Blender、Cycles 与衍生应用

`init spot --engine cycles` 复制 `assets/scene.py`，以 Blender 4.2+ 的 Python API 为目标。模板从空场景生成表盘，用真实水珠几何、透射材质、面积灯和景深。编辑 `dial`、`dew`、`render` 替换主体和镜头。脚本含清空场景操作，只在独立后台进程中运行。修改已有 .blend 时使用工程副本，移除新建场景步骤，保留已有对象和色彩管理。

默认调用 `blender`，`BLENDER_BIN` 为实际可执行文件路径，`VIDEO_SAMPLES` 为每帧采样数。先用候选程序的 `--help` 和版本信息确认后台模式、脚本参数、`bpy`、Cycles 和渲染设备。Angelo 等衍生版本需用一帧实测兼容性，确认生成的 PNG 能正常解码后再批量渲染。

```sh
"$BLENDER_BIN" -b --factory-startup --python-exit-code 1 --python spot/scene.py -- 320 180 24 96 0 0 spot/check
```

对已有工程，原生界面、脚本或可用连接器都可用于制作和导出。无法使用上述命令行参数时走外部帧序列。缺少指定应用时，如实说明替代方案能交付哪些文件、哪些原生能力仍待验证。

## 任意外部渲染器

`init spot --engine frames` 创建 `spot/frames/`。可接 Angelo、Three.js、Houdini、Python、其他 C++ 工程，或在同一时间线上组合多个后端。按绝对帧设置场景时间，等纹理、字体和模拟就绪后写帧。设置 `extension` 为 `png`、`jpg` 或 `ppm`。准备等尺寸、等色彩空间的扁平 SDR 序列，连续命名 `000000.png` 至 `000095.png`（以实际总帧数为准）。从 1 起的序列可在独立输出目录重编号。EXR 先用工程的显示变换合成，再转成显示用 RGB。

多镜头分别渲染，先将时间轴划分为互不重复的半开区间 `[start,end)`，拼接时用 `global=start+local`。叠化会消耗重叠帧，先按最终帧数分配素材把手。长片建议原生分批缓存再用 `frames`，工具内置 C++ 和 Cycles 模式每次全量重算，临时帧结束即清理。PPM 磁盘占用约 `宽 × 高 × 3 × 帧数` 字节。
