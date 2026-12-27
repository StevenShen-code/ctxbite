# ctxbite

**哪条命令占了最多上下文？** 把 Codex 或 Claude Code 的一份会话日志拖进离线网页，按大小找到工具输出，检查重复内容，再试算每次少读一点能减少多少文字。

[English](README.md) · [MIT 许可证](LICENSE)

**[在线体验中文演示](https://stevenshen-code.github.io/ctxbite/?lang=zh)** · [下载离线网页](https://github.com/StevenShen-code/ctxbite/releases/download/v1.0.0/ctxbite.html) · [查看版本](https://github.com/StevenShen-code/ctxbite/releases/tag/v1.0.0)

[![合成示例，工具输出占已统计文本的 81%，最大项是 48 KiB 的 git diff](assets/demo.svg)](https://stevenshen-code.github.io/ctxbite/?lang=zh)

## 怎么用

打开[中文演示](https://stevenshen-code.github.io/ctxbite/?lang=zh)，把每条上限从 8 KiB 调到 16 KiB。示例中预计减少的文字量会从 80 KiB 变为 48 KiB。选择“完全重复”就能找到重复读文件的记录。整个过程无需提供自己的日志。

如需分析私密日志，可[下载离线网页](https://github.com/StevenShen-code/ctxbite/releases/download/v1.0.0/ctxbite.html)，断网打开后选择一份 UTF-8 编码的 `.jsonl`，展开某一行即可查看本地片段。在线版和离线版均在本机处理文件。

| 客户端 | 默认会话位置 |
| --- | --- |
| Codex | `~/.codex/sessions/年/月/日/rollout-*.jsonl` |
| Claude Code | `~/.claude/projects/<项目>/<会话>.jsonl` |

在 Windows 文件资源管理器中可以把 `~` 换成 `%USERPROFILE%`。如果改过配置，命令行会识别 `CODEX_HOME` 和 `CLAUDE_CONFIG_DIR`。

在源码目录使用 Node.js 20 或更新版本即可运行以下命令，无需安装第三方包。

```sh
node bin/ctxbite.cjs --demo
node bin/ctxbite.cjs --latest codex
node bin/ctxbite.cjs --latest claude --cap 16
node bin/ctxbite.cjs session.jsonl --svg > report.svg
node bin/ctxbite.cjs session.jsonl --json --fail-over 64
```

- `--demo` 只读取程序自带的虚构数据。`--latest` 才会到指定客户端的会话目录按修改时间找最新文件，跳过符号链接和 `subagents` 目录。也可以手动指定文件，或用 `-` 从标准输入读取。
- `--cap N` 模拟每条工具输出最多保留 N KiB，默认是 8。它不会修改文件。`--fail-over N` 在发现单条超过 N KiB 时返回退出码 2。阈值取 1 到 8192 的整数。参数错误、读取失败或无法完整检查时返回 1。
- `--json` 导出带行号的统计结果，`--svg` 生成分享卡片。重定向文件时请使用 UTF-8 编码。

## 读懂结果

示例里第 10 行 `git diff` 返回了 48 KiB，可以先让助手执行 `git diff --stat`，再限定文件。第 15 行和第 8 行出现相同的 12 KiB 内容，可先判断文件是否发生变化，再决定是否重读。把每次上限设为 8 KiB 后，有 5 条输出合计超出 80 KiB。截短可能丢失报错细节，实际使用应先检查对应行。

工具按 UTF-8 字节累计一份日志内可识别的消息、工具参数与返回文字，包含压缩前的历史，不计图片、隐藏推理和事件外层字段。一次日志可能包括多次压缩和多个分支。这项统计无法还原当前上下文窗口占比、单次调用 token 数或账单。工具输出里自带的耗时等文字也会参与比较。

重复检测按提取出的文字内容计算 SHA-256，空格或换行变化也会影响结果。浏览器缺少 Web Crypto 时会关闭这项统计。重复量可能与模拟截短量重叠，两者不能直接相加。Codex 使用最后一份累计 token 记录，Claude Code 先按助手消息 ID 取最后一次用量，再加总，输入含缓存。日志缺失信息时，用量也可能不完整。

## 隐私与开发

页面无外部资源或网络请求。解析时分块读取，超过 8 MiB 的单行会跳过并提示。每个本地预览字段最多显示 480 个字符，整份日志共用约 200 万字符的预览额度。点击“重置为示例”会清除页面上的当前报告。

**请勿公开原始日志。** 导出会省去文件名、命令参数和原文，但统计结果仍可能暴露工具类别、行号、用量等信息。反馈问题请用手写的虚构数据复现。

修改 `src/` 后依次运行 `npm run build` 和 `npm test`。提交时请一并更新生成的单文件网页和示例卡片。欢迎补充不同版本的合成样例。
