# Tracebrief 中文使用指南

Tracebrief 把 Playwright 的测试记录整理成可分享的故障报告。在 GitHub 打开 [index.html](index.html)，点 **Download raw file** 下载，再用桌面 Chrome 打开该文件即可。原始 ZIP 在本机浏览器里处理，导出的 HTML 可以离线打开，Markdown 可以粘贴进 GitHub issue。

## 用示例走一遍

1. 点 **Try checkout demo**。示例里，用户在虚构商店提交订单，请求返回 503，测试随后等不到确认文案。
2. 左侧 **Actions** 是操作时间线。导入后会定位到一次失败。勾选 **Error message**，把错误信息加入报告。展开 **Page text**，选中页面显示的结账失败文案。
3. 切到 **Network**，点 `POST /api/orders`。分别勾选状态码和路径。每个已选字段都能在中间栏改写，例如把路径中的真实订单号改为占位符。
4. 如需截图，在操作详情里点 **Inspect recorded frame**，拖出要分享的矩形，或输入像素坐标。点 **Include this crop** 后，选区才会进入报告。
5. 在右栏写下预期结果，点 **Review export** 检查接收方看到的内容。**Offline HTML** 可携带截图；**GitHub Markdown** 适合粘贴文字。可下载 [示例报告](examples/report.html) 对照。

## 处理自己的 trace

用 **Open trace ZIP** 选择已有记录。也可以在 Playwright 项目里运行 `npx playwright test --trace on` 后，打开生成的 trace ZIP。初始报告为空。勾选某个操作会加入方法名和执行结果；额外字段独立选择，取消该操作会清除它的附加证据。重新打开文件或关闭页面会清空当前草稿。

工具会丢弃请求头、Cookie、查询参数、请求与响应正文、源码和调用栈。错误信息、URL 路径、页面文字及截图选区仍可能包含私人信息，以导出预览为准。工具为每张选区生成新图片，完整截图留在原始 trace 中。

## 已验证范围

已在桌面 Chrome 中用 Playwright 1.57.0 的两类真实记录验证：浏览器上下文录制，以及 Playwright Test 测试运行器生成的多数据流 ZIP。其他版本的兼容性尚待实测。截图取自同页、步骤结束前最近的一帧，界面会显示时间差。HTML 可供阅读，无法导回 Trace Viewer 进行交互式回放。

ZIP 上限为 128 MiB，单个事件流上限为 32 MiB。页面文字取自主框架快照。完整格式说明、构建和测试命令见 [英文 README](README.md)。
