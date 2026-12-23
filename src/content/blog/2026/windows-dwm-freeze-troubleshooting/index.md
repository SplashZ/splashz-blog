---
title: Windows 电脑突然卡死但鼠标还能动？一次 DWM 假死的日志取证与排障实录
date: 2026-12-24 00:30:00
updated: 2026-12-24 00:30:00
categories:
  - 系统排障
tags:
  - Windows 11
  - DWM
  - 系统卡死
  - 事件查看器
  - AMD 核显
  - PowerShell
  - 排障实录
description: 笔记本突然画面定格，只有鼠标指针能平滑移动，点任何控件、按快捷键甚至呼出任务管理器都没反应，只能长按电源键硬重启。本文记录一次完整的 Windows 事件日志与 WER 诊断取证过程，拆解 DWM 桌面合成管线假死的底层原理，并整理可复用的 PowerShell 排障命令、急救快捷键与长期缓解方案。
toc: true
---

相信不少 Windows 用户都遇到过一种极其诡异的卡死：电脑屏幕突然定格在当前画面，**鼠标指针依然可以丝滑移动**，但点击任何窗口、任务栏都毫无反应，连 `Alt + Tab`、`Ctrl + Shift + Esc` 乃至 `Ctrl + Alt + Del` 全部失灵，最后只能长按电源键强制重启。

更让人抓狂的是，重启进系统后没有蓝屏画面，也没有弹窗报错——一切仿佛什么都没发生过。

其实 Windows 在你长按电源键的那几秒里，往往已经默默留下了破案线索。本文以一台运行 **Windows 11（26H2）+ AMD Ryzen AI 7 / Radeon 860M 核显** 的笔记本为例，完整复盘如何通过 **事件日志（Event Viewer）、Windows 错误报告（WER）与 PowerShell** 一步步定位元凶，并总结下次遇到时的急救快捷键与根治思路。

<!-- more -->

## 先看原理：为什么“只有鼠标能动”？

遇到这种假死，很多人第一反应是“CPU 死了”或者“硬盘掉盘了”。但只要鼠标光标还能流畅跟随移动，通常说明 **Windows 内核与输入中断其实还活着**，真正卡住的是**桌面画面合成层**。

```text
                            ┌────────────────────────────────────┐
鼠标移动 ---> 输入中断 ---> │ 硬件光标层 (Hardware Cursor Plane) │ ---> 屏幕光标照常移动
                            └────────────────────────────────────┘

点击 / 快捷键 / 界面重绘
           │
           v
┌─────────────────────┐     卡死 / 死锁      ┌────────────────────────────┐
│ 应用 / Win32k / GPU │ ─────────X─────────> │ DWM 桌面合成管线 (dwm.exe) │ ---> 画面停在最后一帧
└─────────────────────┘                      └────────────────────────────┘
```

Windows 桌面所有窗口的绘制、透明特效、切换动画以及 `Ctrl + Shift + Esc` 等界面的最终呈现，都由 **DWM（Desktop Window Manager，桌面窗口管理器，`dwm.exe`）** 协同显卡驱动完成合成输出；而鼠标指针走的是一条独立的**显卡硬件光标通道**。

因此，一旦 `dwm.exe` 或底层显卡显示管线发生死锁：
* 硬件光标层不受影响，鼠标依旧能动；
* 屏幕图像停留在死锁前的最后一帧，所有点击和快捷键的视觉反馈全部“消失”，甚至安全桌面也切不出来；
* 系统后台的网络、定时任务和内核日志可能还在照常运转。

---

## 一、第一步取证：锁定强制重启与长按电源键时间点

重启进入系统后，先别急着在事件查看器里大海捞针。打开 PowerShell，直接拉取 `System` 日志中的异常关机（`Event ID 41` / `6008`）与启动事件（`Event ID 12`）：

```powershell
Get-WinEvent -FilterHashtable @{
  LogName      = 'System'
  ProviderName = @('Microsoft-Windows-Kernel-General','Microsoft-Windows-Kernel-Power','EventLog')
  Id           = 12,41,6008
} -MaxEvents 10 |
  ForEach-Object {
    "--- $($_.TimeCreated) | ID:$($_.Id) | $($_.ProviderName) ---"
    $_.Message
    if ($_.Id -eq 41) { $_.ToXml() }
  }
```

这次排查中，关键的 `Event ID 41`（`Microsoft-Windows-Kernel-Power`）XML 里有几个极其有价值的字段：

```xml
<Data Name='BugcheckCode'>0</Data>
<Data Name='PowerButtonTimestamp'>134425153215871330</Data>
<Data Name='SystemSleepTransitionsToOn'>25</Data>
<Data Name='LongPowerButtonPressDetected'>true</Data>
<Data Name='WHEABootErrorCount'>0</Data>
```

逐项解读这些隐藏信息：
1. **`BugcheckCode = 0`**：排除了蓝屏（BSOD）和内核崩溃（通常也没有 `MEMORY.DMP` 或 `Minidump`）。
2. **`WHEABootErrorCount = 0`**：启动前后没有检测到 CPU、内存、PCIe 总线等硬件机器检查错误。
3. **`LongPowerButtonPressDetected = true` + `PowerButtonTimestamp`**：确认是长按电源键硬断电。把 `PowerButtonTimestamp` 的 Windows FILETIME 换算成本地时间，可以精确到秒：
   ```powershell
   [DateTime]::FromFileTime(134425153215871330)
   # 按本机时区（UTC+8）输出：2026年12月24日 0:02:01
   ```
4. **`SystemSleepTransitionsToOn = 25`**：配合上一条冷启动记录（`Event ID 12`），发现本次卡死前电脑已经连续 **9 天 15 小时** 没有真正重启过，期间经历了 **25 次**睡眠 / 休眠恢复（同条 XML 中现代待机进入计数 `CsEntryScenarioInstanceId` 更是达到 **72 次**）。

> **排障避坑：别被 Event 6008 的时间误导**  
> 本次日志中 `Event ID 6008` 显示“上一次系统的 `23:44:15` 上的关闭是意外的”，比实际长按电源键（`00:02:01`）早了近 18 分钟。这是因为 `6008` 依赖的是 Windows 定期刷写到注册表的心跳时间戳，并非卡死的精确时刻。精确窗口仍应结合 `PowerButtonTimestamp` 与其他操作日志来判断。

---

## 二、核心破案线索：`WindowsBlackScreenDiagnosticsV1`

接下来检查 `Application` 日志中重启后由 **Windows Error Reporting（事件 ID `1001`）** 补录的错误报告：

```powershell
Get-WinEvent -FilterHashtable @{LogName='Application'; Id=1000,1001,1002; StartTime=(Get-Date).AddHours(-6)} |
  ForEach-Object {
    "=== $($_.TimeCreated) | ID:$($_.Id) | $($_.ProviderName) ==="
    $_.Message
  }
```

在这里直接挖到了实锤（重启后 `00:04:20` 完成归档上传）：

```text
事件名称: WindowsBlackScreenDiagnosticsV1
问题签名:
P1: DWM
P2: Unknown
P3: CaptureBitsFailure
P4: LongPowerButtonHold
P5: 10.0.26100.9818

附加文件:
...\Critical_DWM_...\memory.hdmp
...\Critical_DWM_...\WPR_initiated_DiagTrackMiniLogger_..._inject.etl
```

### 这条日志背后的 Windows 黑屏/假死应急诊断机制（LPBH）

现代 Windows 10/11 内置了一套 **Long Power Button Hold（LPBH）诊断机制**：当你因为黑屏或画面卡死而长按笔记本电源键时，在硬件真正切断供电（通常 10~12 秒）之前的第 7~9 秒左右，只要系统内核还在响应，Windows 会争分夺秒执行一次应急取证：

1. 尝试向 `dwm.exe` 发起桌面画面抓取，判断屏幕究竟是黑屏还是无响应；
2. 本次抓帧直接失败，记为 **`P1: DWM` + `P3: CaptureBitsFailure`**；
3. 系统随即在 `00:02:10` 将 DWM 内存转储（`memory.hdmp`）和 WPR 系统性能追踪（`.etl`）抢写进硬盘（合计约 15.9 MB），等下次开机后再由 WER 服务整理归档到：
   ```text
   C:\ProgramData\Microsoft\Windows\WER\ReportArchive\Critical_DWM_...
   ```

这一条记录几乎一锤定音：**卡死发生时系统底层仍能正常落盘写日志，真正挂死的是 DWM 桌面合成器。**

---

## 三、交叉印证：还原卡死期间的“内核存活”与排除法

为了确认不是硬盘掉盘、内存耗尽或后台某个驱动把整机拖死，可以扫描卡死前半小时内**所有有写入记录的 Windows 事件通道**（建议将 `$t2` 设为本次开机前 1 秒，即上面查到的 `Event ID 12` 时间，避免混入重启开机后的大量日志）：

```powershell
# 示例：将时间范围调整为“卡死前 30 分钟 ~ 重启开机前 1 秒”
$t2 = Get-Date "2026-12-24 00:02:23"
$t1 = $t2.AddMinutes(-30)

Get-WinEvent -ListLog * -ErrorAction SilentlyContinue |
  Where-Object { $_.RecordCount -gt 0 -and $_.LastWriteTime -ge $t1 } |
  ForEach-Object {
    Get-WinEvent -FilterHashtable @{LogName=$_.LogName; StartTime=$t1; EndTime=$t2} -MaxEvents 50 -ErrorAction SilentlyContinue
  } |
  Sort-Object TimeCreated |
  ForEach-Object {
    "{0:HH:mm:ss.fff} | {1} | ID:{2} | {3}" -f $_.TimeCreated, $_.LogName, $_.Id, (($_.Message -replace '\r?\n',' ') -replace '\s+',' ')
  }
```

把本次卡死窗口（`23:44` ~ `00:02`）的跨通道事件拼在一起，得到一条非常清晰的时间线：

| 时间段 | 日志通道 | 观察到的现象 | 排障意义 |
| :--- | :--- | :--- | :--- |
| `23:44:08` | `Ntfs/Operational` (`ID 170`) | C/D 盘 1 小时 IO 摘要：高延迟 IO 为 `0`，中位延迟 `1 ms` | 排除 SSD 掉盘、IO 阻塞 |
| `23:58:06` – `23:58:46` | `Audio` / `Shell-Core` | 最后记录到的正常通知音频与桌面交互 | 锁定假死大约始于 `23:58:46` 之后 |
| `23:58:49` – `00:01:20` | `WMI-Activity` / `PushNotification` | WMI 定时任务正常拉起；`00:00:31` 网络推送心跳正常发出并在 `72 ms` 后收到服务器回包 | **实锤内核、调度器与网络全程存活** |
| `00:02:01` – `00:02:10` | `Kernel-Power` / `WER` | 长按电源键触发 LPBH，成功捕获 `Critical_DWM` 诊断包 | 确认卡死局限在 DWM / 图形显示管线 |
| 窗口内核查 | `System`（`Display` `ID 4101`） | 显卡驱动超时重置（TDR）事件为 `0` 条 | 说明 GPU/显示管线未能触发常规 TDR 自动恢复，直接卡死在合成层 |
| 长期记录 | `Resource-Exhaustion-Detector` / `Kernel-WHEA` | 无 OOM 内存耗尽告警，近 5 个月无 WHEA 硬件报错 | 排除内存爆满与 CPU/主板硬件故障 |

---

## 四、深挖历史前科：为什么偏偏是 DWM 卡死？

单看一次 `WindowsBlackScreenDiagnosticsV1`，只能知道“当时 DWM 挂了”。想要找到长期诱因，还需要拉长周期，去 Application 日志里检索历史上所有与 **DWM、显卡看门狗、LiveKernelEvent** 相关的 WER `1001` 事件：

```powershell
Get-WinEvent -FilterHashtable @{LogName='Application'; ProviderName='Windows Error Reporting'; Id=1001} |
  Where-Object { $_.Message -match 'LiveKernelEvent|BlackScreen|P1:\s*dwm|WATCHDOG' } |
  Select-Object -First 20 |
  ForEach-Object {
    "{0:yyyy-MM-dd HH:mm:ss} | {1}" -f $_.TimeCreated, (($_.Message -replace '\r?\n',' | ') -replace '\s+',' ')
  }
```

这一查，果然翻出了这台机器在图形子系统上的多次历史前科：

1. **4 次 `dwm.exe` 内存异常增长 / 疑似泄漏预警（`RADAR_PRE_LEAK_64`）**
   在过去半年中，系统 4 次对 `dwm.exe` 触发了启发式的内存疑似泄漏预警（`RADAR_PRE_LEAK_64`），另外 `explorer.exe` 也触发过 1 次。
2. **2 次显卡驱动看门狗超时（`LiveKernelEvent 0x193`）**
   日志中存在两次 `LKD_0x193_DxgkrnlLiveDump:80E__dxgkrnl!DxgCreateLiveDumpWithWdLogs2`（对应 `C:\Windows\LiveKernelReports\WATCHDOG\WATCHDOG-*.dmp`）。`0x193`（`VIDEO_DXGKRNL_LIVEDUMP`）代表 DirectX 图形内核看门狗检测到 GPU 或显卡驱动响应超时。
3. **2 次 `win32k.sys` 会话池泄漏（`LiveKernelEvent 0xAB`）**
   日志中还记录过 `LKD_LEAKED_SESSION_POOLTAG_DCbf` 的图形子系统内核实时转储。

把这些线索串联起来，完整诱因就很清楚了：
* **底层基础**：AMD Radeon 860M 核显驱动与 Windows 11 新版 DWM / DXGKrnl 合成管线之间本身存在偶发超时与资源累积前科；
* **放大器**：连续近 10 天仅靠合盖睡眠/休眠（25 次状态切换）而未冷重启，叠加浏览器与 Electron 类应用的 GPU 硬件加速窗口长期驻留，最终在某次界面重绘时触发 DWM 死锁。

---

## 五、下次遇到怎么急救？以及长期预防方案

### 5.1 应急必记：先按 `Win + Ctrl + Shift + B`，别急着长按电源

以后只要遇到**“鼠标能动但屏幕定格 / 黑屏 / 快捷键没反应”**，第一反应应该是按下 Windows 内置的图形子系统重启组合键：

> **`Win` + `Ctrl` + `Shift` + `B`**

按下后，系统会触发显卡驱动软重置与桌面显示表面重建——正常情况下屏幕会短暂黑屏并伴随一声短促的“滴”声，几秒后桌面恢复响应，**绝大多数普通桌面窗口和未保存文档都会保留**（仅极少数对 DXGI 设备重置不兼容的 3D 游戏或重度 GPU 应用可能退出）。只有等待 10~15 秒依然毫无反应时，再考虑长按电源键。

### 5.2 日常预防与优化建议

1. **更新核显驱动、芯片组驱动与 BIOS**
   优先检查笔记本品牌官网（如联想电脑管家 / Lenovo 官网）或 AMD 官网是否有更新的 **Radeon 核显驱动** 和芯片组驱动；如果刚升级完最新驱动反而开始频繁假死，则可用 **DDU（Display Driver Uninstaller）** 在安全模式下彻底清理后回退至上一个稳定版本。
2. **每周至少点一次真正的“重启”**
   Windows 默认开启“快速启动”时，点**关机再开机**本质上是内核休眠，并不会彻底清空 DWM / 驱动会话状态；只有点击开始菜单里的 **“重启（Restart）”**，才会真正重新初始化内核与图形子系统。对于 `dwm.exe` 有 `RADAR_PRE_LEAK_64` 记录的机器，定期重启非常有效。
3. **修复系统核心文件（可选）**
   如果怀疑系统更新后 `dwmcore.dll` 等核心文件受损，可用管理员终端依次运行：
   ```powershell
   DISM /Online /Cleanup-Image /RestoreHealth
   sfc /scannow
   ```

### 5.3 进阶排查：如果近期频繁复现怎么办？

#### 1. 用 WinDbg 深挖断电前抓到的转储文件
Windows 在长按电源键或显卡看门狗超时时，会在下面两个目录留下现场数据（均需要**管理员权限**访问）：
* 本次 DWM 诊断归档：`C:\ProgramData\Microsoft\Windows\WER\ReportArchive\Critical_DWM_*`（注意：WER 完成上传归档后，大体积的 `memory.hdmp` / `.etl` 通常会被从 `ReportQueue` 自动清理，归档目录往往只保留文本摘要 `Report.wer`；若在未上传/断网前查看 `ReportQueue`，则能拿到完整的 `memory.hdmp`）
* 历史显卡看门狗转储：`C:\Windows\LiveKernelReports\WATCHDOG\WATCHDOG-*.dmp`（一般会长期留在本地）

安装微软商店的 **WinDbg** 后，以管理员身份按转储类型分别分析：
* **内核态 `WATCHDOG-*.dmp`**：直接运行 `!analyze -v`，可查看具体超时的内核图形模块（如 `dxgkrnl.sys` 或 AMD 内核驱动 `amdkmdag.sys`）；
* **用户态 `memory.hdmp`**（如成功保留）：由于属于进程挂起转储而非异常崩溃，应运行 `!analyze -v -hang` 和 `~*k` 查看所有线程调用栈，定位 `dwm.exe` 阻塞在 `dwmcore.dll`、`d3d11.dll` 还是用户态显卡驱动（如 `amduw23g`）的哪一处等待调用。

#### 2. 排查 Windows 11 MPO（多平面叠加）兼容性
Windows 11 默认启用 **MPO（Multi-Plane Overlay）**，在 AMD / NVIDIA 核显或独显上与 Chrome、Edge、Electron 应用的视频/硬件加速叠加时，偶发画面冻结或黑屏。如果此类假死**频繁复现**，可尝试关闭 MPO 观察效果（以管理员身份运行 PowerShell）：

```powershell
# 关闭 MPO（设置后需重启生效）
New-ItemProperty -Path 'HKLM:\SOFTWARE\Microsoft\Windows\Dwm' -Name 'OverlayTestMode' -Value 5 -PropertyType DWord -Force
```

如果关闭后没有改善或希望恢复系统默认状态，删除该键值并重启即可：

```powershell
# 恢复系统默认（重新启用 MPO）
Remove-ItemProperty -Path 'HKLM:\SOFTWARE\Microsoft\Windows\Dwm' -Name 'OverlayTestMode' -ErrorAction SilentlyContinue
```

> **提示**：如果只是长达数月才偶发一次，优先更新驱动并保持定期重启习惯即可，不必急着修改注册表。

---

## 附：一键自查 PowerShell 只读取证脚本

如果你刚经历了一次类似的“鼠标能动但桌面卡死”，重启后可以直接在普通 PowerShell 中运行以下只读脚本，30 秒内完成核心线索体检：

```powershell
$ErrorActionPreference = 'SilentlyContinue'

Write-Host "=== 1. 最近异常关机与冷启动记录 ===" -ForegroundColor Cyan
Get-WinEvent -FilterHashtable @{
  LogName      = 'System'
  ProviderName = @('Microsoft-Windows-Kernel-General','Microsoft-Windows-Kernel-Power','EventLog')
  Id           = 12,41,6008
} -MaxEvents 8 |
  ForEach-Object {
    "{0:yyyy-MM-dd HH:mm:ss} | ID:{1,-4} | {2} | {3}" -f $_.TimeCreated, $_.Id, $_.ProviderName, (($_.Message -replace '\r?\n',' ') -replace '\s+',' ')
  }

Write-Host "`n=== 2. 检查最近 24 小时显卡 TDR (4101)、DWM 诊断与程序挂起 ===" -ForegroundColor Cyan
Get-WinEvent -FilterHashtable @{LogName='System'; ProviderName='Display'; Id=4101; StartTime=(Get-Date).AddHours(-24)} |
  ForEach-Object {
    "{0:yyyy-MM-dd HH:mm:ss} | ID:{1,-4} | Display | {2}" -f $_.TimeCreated, $_.Id, (($_.Message -replace '\r?\n',' ') -replace '\s+',' ')
  }
Get-WinEvent -FilterHashtable @{LogName='Application'; Id=1000,1001,1002; StartTime=(Get-Date).AddHours(-24)} |
  Where-Object { $_.Message -match 'BlackScreen|dwm|LiveKernel|AppHang' -or $_.Id -eq 1002 } |
  ForEach-Object {
    "{0:yyyy-MM-dd HH:mm:ss} | ID:{1,-4} | {2}" -f $_.TimeCreated, $_.Id, (($_.Message -replace '\r?\n',' | ') -replace '\s+',' ')
  }

Write-Host "`n=== 3. 历史显卡看门狗 (0x193/141) 与 DWM 疑似泄漏预警 ===" -ForegroundColor Cyan
Get-WinEvent -FilterHashtable @{LogName='Application'; ProviderName='Windows Error Reporting'; Id=1001} |
  Where-Object { $_.Message -match 'LiveKernelEvent|WindowsBlackScreen|P1:\s*dwm' } |
  Select-Object -First 15 |
  ForEach-Object {
    $m = ($_.Message -replace '\r?\n',' | ') -replace '\s+',' '
    if ($m.Length -gt 220) { $m = $m.Substring(0, 220) + '...' }
    "{0:yyyy-MM-dd HH:mm:ss} | {1}" -f $_.TimeCreated, $m
  }

Write-Host "`n=== 4. 显卡驱动与当前 MPO 注册表状态 ===" -ForegroundColor Cyan
Get-CimInstance Win32_VideoController | Select-Object Name, DriverVersion, DriverDate | Format-Table -AutoSize
Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\Dwm' | Select-Object OverlayTestMode | Format-List
```

---

## 总结

* **“只有鼠标能动”** 是最典型的 **DWM 桌面合成器 / 显卡显示管线死锁** 症状，往往并不意味着硬件损坏或蓝屏。
* 事后排查的核心突破口是 `Kernel-Power ID 41`（看 `BugcheckCode` 和 `PowerButtonTimestamp`）以及 `Windows Error Reporting ID 1001`（看是否触发 `WindowsBlackScreenDiagnosticsV1` 及历史 `LiveKernelEvent` / `RADAR_PRE_LEAK_64`）。
* 下次遇到时先按 **`Win + Ctrl + Shift + B`** 抢救画面；平时注意更新核显驱动，并养成定期真正“重启”的习惯。
