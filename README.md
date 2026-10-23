# WorkGlass

## 2026-10-20：PPT / 普通模式（扩展 1.2.0）

侧边栏顶部“显示模式”可以手动切换：

- **PPT 模式**：保持自动拉正、提白、文字与公式识别；没找到边框时显示完整原图并提示未自动拉正。
- **普通模式**：在同一位置显示完整拍摄原图，直接读取收到的原始 JPEG，不等待课件处理完成；不显示 PPT 文字识别区。仍可手动画框、下载所选、拖入语雀。

默认PPT模式；选择保存在本机`received/.display-mode.json`，刷新页面与重启服务后保留，所有面板同步。切换模式会清空当前框选，以免裁剪图与原图坐标混用。离线静默及只显示当前蓝牙连接中新照片的规则保持不变。

1.2.0已签名安装；Safari隔离测试页已验证两种图片的实际切换与刷新记忆，真实NOVA工作台已显示下拉框。30项Node测试、类型检查及33项相关Python测试通过。用户当前不方便拍照，本轮未做新的D1实拍验收。原有语雀页面需保存后刷新，或重新打开以加载新版。

## 2026-10-20：没找到课件边框时显示完整原图（扩展 1.1.3）

- 自动检测不到四边形时，以前只保存原图与检测结果，没有生成面板图片，导致已收到的新照片不显示。现在单独生成`original.png`，保留`status=not_found`与`corners=null`，不伪造拉正或提白结果。
- 面板显示完整分辨率原图，标明“原图 · 未自动拉正”；手动画框和OCR仍可使用。成功拉正的照片保持原有处理流程；离线及旧连接照片的过滤规则保留。
- 已用刚才140098字节的实拍恢复显示，Safari实际显示2048×1536完整图。扩展1.1.3已安装；当前只读工作台已刷新。27项Node测试、类型检查及30项相关Python测试通过，覆盖无边框照片从BLE接收、面板HTTP取图到原图OCR。

## 2026-10-20：侧边栏空白修复（扩展 1.1.2）

- 再次反馈“收不到”时，实拍116717字节原图3.13秒落盘、处理3.96秒完成，本机接口有新课件；Safari当前页却仍运行1.1.0，向后台发送的取图消息长期不返回，阻塞了轮询。磁盘安装版本和PlugInKit记录不能代表已打开页面的实际运行版本。
- 扩展1.1.2为后台消息设置10秒超时、图片解码设置8秒超时；失败后释放加载状态、继续轮询，避免单次挂起永久停止更新。保留离线静默规则。已安装并在只读NOVA工作台刷新，控制台核实当前页为1.1.2且接口立即返回1张课件；侧边栏已实际显示照片。
- 升级后应保存笔记再刷新页面。26项Node测试与类型检查通过，覆盖取列表、取图片、解码三种挂起后的恢复。

## 2026-10-20：睡眠恢复修复与传图提速（已刷入实测）

- 用户选择优先省电：仍按需启动相机、拍后软件待机；短按松手拍照、长按休眠。保持 **2048×1536 / JPEG quality 6**，用户接受复杂照片偶尔超过3秒，不通过降低分辨率达到指标。
- 固件版本 `2026-10-20-fast-capture-1`。先拍摄并复制到PSRAM，再等待BLE连接，避免重连结束才拍到数秒后的场景；拒绝时间戳早于拍照请求的帧。取消固定300ms等待，保留3帧曝光稳定。省电模式的相机初始化仍有延迟，实测请求到帧约1.04秒，不能宣称按下瞬间曝光。
- BLE按实际MTU发送，MTU247时每包242字节照片数据（另有2字节序号）；请求251字节DLE与2M PHY，拍摄期间请求15ms连接间隔，完成后恢复30ms省电间隔。由本地入队结果做背压，队列满时退让；不再给每包固定加8ms等待。原18/200字节包仍兼容。序号和FFFF结束包协议不变，没有增加应用层保存ACK。
- 照片拼接改为分包暂存、完成后一次合并；168225字节实拍数据在本机从约1923ms降为约0.44ms。不同场景、无线情况与电脑负载会影响实际耗时。
- Mac睡眠会使CoreBluetooth会话失效而漏掉正常断线回调。Python每秒报告真实进程/连接心跳；Node在失联、原生连接失效或系统睡眠时间跳变后销毁旧BLE进程并重新连接订阅。界面连接租期依赖Python活动，不再由Node自行永续。已选设备重连收到广播即连接，不再每次固定扫描6秒。
- 实机最终验收：Mac睡眠唤醒后自动恢复，D1课件138226字节，原图保存 **3.49秒**，课件处理完成 **4.12秒**；其他约100KB照片原图约2.8–3.1秒。**不是所有照片均在3秒内**，OCR与面板图片加载另计。原始记录位于 `output/diagnostics/2026-10-20-ble/`。
- Safari **1.1.1** 已构建、签名、安装并刷新注册；连接时轮询从1000ms降为250ms。请在保存笔记后刷新语雀页面加载新内容脚本，不会自动刷新正在编辑的页面。


## 2026-10-16：PPT 文字识别与 LaTeX 复制（扩展 1.1.0）

接收器完成照片拉正、提白后，本机图片服务自动调用火山方舟 `doubao-seed-2-0-lite-260428`，识别PPT文字与公式。文字显示在扩展面板的课件图片和手动画框工具下方：

- 普通文字按段落显示；行内 `$...$`、独立 `$$...$$` 以及 `\(...\)`、`\[...\]` 公式由随扩展打包的KaTeX排版，使用浏览器原生MathML，不加载远程公式脚本或字体。
- 点击「复制文字与 LaTeX」复制完整识别原文；点击单个公式只复制该公式（保留分隔符），直接选择预览中的文字复制也会将公式替换为LaTeX原码。可展开「查看原文 / LaTeX」核对或手动复制。
- 识别失败只影响文字区，不影响课件预览和手动画框，可点「重新识别」。公式或文字不清楚时可能识别有误，请对照照片核对。
- 只识别当前连接的新课件，保持原先的离线隐藏和不显示旧会话照片规则。一个请求执行中只保留最新待识别照片；重复查看不重复调用模型。结果缓存在该课件目录的`ocr.json`，旧照片清理时一并删除；迟到结果不会放到新照片下面。

模型请求直接从本机Python服务发往`https://ark.cn-beijing.volces.com/api/v3/responses`，发送提白后的PPT图片Base64及转录指令，设置`store=false`、关闭深度思考。本机CV处理仍不上传；启用文字识别会把PPT图片发送给火山方舟并产生相应API费用。

密钥保存在已忽略的`received/.ark-config.json`（权限0600），不会写入扩展源码、安装包、接口响应或日志；也支持服务进程的`ARK_API_KEY`环境变量作为无本机配置时的后备。点击文字区右上角「识别设置」打开仅本机的配置页，可更新密钥或关闭自动识别。设置页不会回显密钥，留空保存可保留原密钥。复制需要用户点击或使用复制快捷键，不读取用户剪贴板。

本机已安装并签名验证1.1.0，已用现有真实PPT验证豆包接口成功返回文字与公式，并在隔离浏览器测试页确认分式/求和/矩阵排版、整段复制、单公式复制及直接选取复制保留LaTeX。当前语雀标签需先保存再刷新；重连后需要拍一张新PPT，不会强行显示旧连接中的课件。此次无需修改或烧录开发板固件。

## 2026-10-16：已焊 D1 按钮，空闲保持蓝牙连接

用户已确认外接常开自复位按钮焊在 **D1(GPIO2) 与 GND**。当前固件默认 `KEEP_BLE_CONNECTED=true`：短按松手拍照，空闲保持 BLE 连接，相机软件待机；长按约2秒、灯亮后松手进入深度休眠，再长按到灯亮并松手唤醒，唤醒后不补拍。主板B仍可在清醒时短按拍照。原十秒自动深度休眠保留为可选模式，只有将该常量改为false才启用。

`2026-10-16-sleep-fix-1` 修正版：用户反馈外接D1长按有亮灯，但松手后蓝牙仍连接。长按现优先中止拍摄/发送，在当前相机驱动调用返回后收尾，不再等待整张照片传完；不发送后续照片包，深睡断线使电脑丢弃未完成照片。手动休眠只要求D1松开，不再被B的电平阻止。NimBLE按先停止host、再关闭host/controller的顺序收尾，期间持有防止自动轻睡的电源锁。串口逐步打印`Deep sleep:`日志，并在启动时打印版本及唤醒原因，用来区分版本错误、松手检测、RTC配置和蓝牙关闭阻塞。原来已刷入的版本不含此修正，需重新上传；本次现象的实际阻塞点仍需USB日志确认，编译通过不代表实机已修复。

固件调用 `esp_bt_sleep_enable()` 和 `esp_pm_configure()`，配置CPU在80-240MHz之间自动调整，满足SDK条件时允许RTOS自动light-sleep。相机初始化/取帧/复制和整张BLE发送期间获取 `NO_LIGHT_SLEEP` 与 `CPU_FREQ_MAX` 锁，结束后释放。PM模式下不再手动切CPU频率。使用不支持PM的标准库时，串口会明确提示回退为相机待机和80MHz CPU，不宣称自动light-sleep已启用。自动light-sleep只是允许进入，实际能否睡眠及省电幅度受蓝牙、USB和其他驱动锁影响，需电池供电和电流表实测。

自编译SDK已移到 `/Users/xingzhenerdemac/workglass lib builder/lib-builder/out/tools/esp32-arduino-libs/esp32s3`。建议通过脚本构建，避免Arduino IDE默认使用原来的标准库。脚本仅指定该SDK，不修改Arduino15安装目录：

```sh
cd /Users/xingzhenerdemac/Desktop/workglass
bash scripts/build_firmware.sh
```

连接板子的USB后，查看实际端口，再明确指定端口编译并上传：

```sh
"/Applications/Arduino IDE.app/Contents/Resources/app/lib/backend/resources/arduino-cli" board list
bash scripts/build_firmware.sh --upload /dev/cu.usbmodem实际端口
```

可用环境变量 `WORKGLASS_ESP32_SDK` 指定新SDK位置，`WORKGLASS_FIRMWARE_BUILD` 指定构建输出目录，`WORKGLASS_ARDUINO_CLI` 指定CLI路径。默认输出 `/private/tmp/workglass-welded-power-build`。草图目录中的三个头文件均需保留。启动串口应显示 `automatic light sleep + BLE modem sleep enabled`；如果显示 `PM unavailable` 则没有启用此模式。

验收：连续短按拍几张，空闲超过10秒确认BLE仍连接且下一张正常；长按休眠确认Mac断开，短按应继续休眠，长按亮灯松手应重连且不补拍；传图中长按应取消本张并转入休眠。串口应在收尾后打印`Deep sleep: entering esp_deep_sleep_start now.`，若重启需同时查看后续启动日志中的唤醒原因。当前源码、构建与逻辑测试通过不代表板上已上传或实际电流已验收。

## 2026-10-13：拍照待机省电与按钮休眠

最新固件在 `hardware/sketch_oct12a/sketch_oct12a.ino`，同目录的 `button_gesture.h` 和 `power_policy.h` 必须一起保留。修改后的源码需重新上传到板子才能生效；本轮未上传，也未做实机省电和唤醒验收。

最新自动休眠版已用 ESP32 Arduino 3.3.12、`XIAO_ESP32S3:PSRAM=opi,CDCOnBoot=default` 编译通过；按键与电源策略 C++ 测试及 AddressSanitizer/UndefinedBehaviorSanitizer 检查通过。这些验证不替代实机拍照、睡眠唤醒或电流测量。

- 外接常开、自复位轻触按钮的两根线分别接 **D1（GPIO2）与 GND**，不接电池正极。它不分正负极，板子端需可靠焊接。
- 开机时短按并松手：请求拍一张照片。按下不立刻拍，避免长按误触发；程序等待 Mac 接收器连接并订阅，最多等 30 秒。等待期间重复短按不会排队或延长截止时间；长按可取消请求并转为手动休眠。电脑接收器需持续运行。
- 一次拍摄/发送结束后，**10 秒没有操作自动深度休眠**。拍照、等待连接或按住按钮时不会自动休眠；按钮活动会重置空闲计时。拍摄/连接失败也会在结束/超时后进入十秒计时，避免无限耗电。冷启动和手动长按唤醒后，在第一次拍照请求之前保持清醒，便于连接和调试。
- **自动休眠时短按 D1 并松手：唤醒、等待连接和订阅，然后拍一张照片。**唤醒拍照请求独立保留，不会被连接回调清除。自动休眠时长按到灯亮再松手会转为手动休眠，不会拍照。
- 长按外接按钮约 **2 秒**，橙灯亮后松手：进入深度休眠。独立 RTOS 任务检测按键，避免相机取帧阻塞时漏掉长按。正在拍摄或发送时会先完成当前照片，再休眠；忙碌期间的短按不会排队。
- **手动休眠时**长按同一个外接按钮，直到橙灯亮起再松手：重新启动并连接 Mac，且不补拍。芯片按下时先被唤醒，程序从开始运行起确认持续按住约 2 秒；过短的按压会返回手动休眠。休眠原因保存在 RTC 内存中，唤醒后区分自动/手动；断电会回到普通冷启动。
- 主板 **B** 仍支持清醒时短按松手拍照，只作拍照/烧录按键；不支持休眠唤醒。不要把 `BUTTON_PIN` 改成 GPIO0 来做睡眠唤醒，B 是启动模式引脚。没有装好外接按钮时，可先用 B 验证一次拍照，但之后自动休眠只能用 R 重新启动，建议装好 D1 按钮再验收自动休眠。

省电方式：仅拍照时初始化 OV3660，使用单帧缓冲；等待 300ms 并丢弃 4 帧以便曝光/白平衡稳定。照片复制到独立 PSRAM 并归还相机缓冲后，向 OV3660 的 `0x3008` bit6 写软件待机，再销毁相机驱动并停止 XCLK 输出；BLE 传输期间也不持续采集。空闲时 CPU 降至 80MHz，拍照/发送时恢复 240MHz。保持 BLE 连接时不主动进入 light-sleep，以免破坏传图。分辨率、画面方向、JPEG 质量、协议 UUID 和分包格式继续沿用现有配置。

这不是切断电池供电。摄像头仍有硬件供电，软件待机和 CPU 降频的实际电流、连续重启相机的稳定性、唤醒后的 BLE 重连与曝光清晰度均需实测；不能据此承诺续航。串口出现 `Camera standby failed` 表示相机待机没有确认成功；先处理该错误再评估省电。上电时会先初始化并检查相机，然后立即待机；初始化失败时不会启动 BLE，但仍可通过外接按钮进入休眠。

验收建议：先用 USB 上传并启动接收器，连拍 3 张检查图片和方向；发送结束后等待十秒确认自动休眠和 Mac 断线，短按 D1 应重连并只拍一张，连续验证几轮；主动长按休眠后短按应保持休眠，长按亮灯并松手后恢复连接且不补拍；传图期间长按应在发送结束后转入手动休眠。关闭电脑接收器后短按自动唤醒，确认三十秒超时并再过十秒休眠；重开接收器后下一次短按应成功恢复。最后用电流表比较拍照、空闲、休眠三种状态，并测试电池供电。USB 在深度休眠时会断开，唤醒后串口可能需要重新选择端口；上传遇到问题时用 B+R 进入下载模式。

按键逻辑本地验证：

```sh
clang++ -std=c++11 -Wall -Wextra -Werror tests/button_gesture_test.cpp -o /private/tmp/workglass-button-gesture-test
/private/tmp/workglass-button-gesture-test
clang++ -std=c++11 -Wall -Wextra -Werror tests/power_policy_test.cpp -o /private/tmp/workglass-power-policy-test
/private/tmp/workglass-power-policy-test
```

参考：[OV3660 软件待机寄存器](https://github.com/espressif/esp32-camera/blob/master/sensors/private_include/ov3660_regs.h)、[ESP32-S3 深度休眠与 GPIO 唤醒](https://docs.espressif.com/projects/esp-idf/en/latest/esp32s3/api-reference/system/sleep_modes.html)。

## 课件照片扫描（OpenCV）

本地课件处理：自动寻找候选四边形 → 用可见长边缘重新拟合四角 → 提取投影页面 → 透视拉正 → 彩色增强；另存文字黑白版。2026-10-22 撤回缺边时扩到照片边缘及优先较大外框的规则：这些规则可能把墙面、幕布空边和电脑拉进课件。现在要求四边都有直线及内外亮度差证据，结合持续的内侧亮度区分投影页面和幕布外框；同时校验交点、角度、位移、面积及对边比例。边界证据不足时显示完整未增强原图供手动确认，不将照片边缘伪装成页面边界。识别仍是几何与画面启发式，不保证任意照片均自动正确。

本机 `.venv` 已安装 OpenCV。新机器安装扫描依赖：

```sh
.venv/bin/python -m pip install --cert /etc/ssl/cert.pem 'opencv-python-headless>=4.10,<5'
```

处理 `received/` 中已有照片（只读取顶层，结果不再次作为输入）：

```sh
npm run scan -- received
```

已知课件是 4:3 时，可指定比例；宽屏课件用 `16:9`。默认 `auto` 只估算照片中的边长，不能从单张侧拍准确恢复原课件比例：

```sh
npm run scan -- received --aspect 4:3
```

在浏览器中手动确认、拖动四角，再点“拉正并保存”（单张照片）：

```sh
npm run scan -- received/2026-10-12T11-41-37-418Z-1e6d1c27-bfbe-46ba-827b-75b24d424122.jpg --review --aspect 4:3
```

编辑器仅监听本机，自动打开浏览器；结束时在该终端 Ctrl+C。页面支持比例选择、左右翻转、90° 旋转、三种结果预览和下载。四角坐标都以解码后的原图像素为准，不能填缩略图坐标。也可不用编辑器：

```sh
npm run scan -- /绝对路径/照片.jpg --corners '100,80;800,100;780,600;90,570' --aspect 4:3
```

接收新照片默认自动在后台处理（如接收程序已启动，先 Ctrl+C，再运行新命令）：

```sh
npm run receive
```

完整照片传到电脑并保存后立即启动处理，不需要手动点击编辑器。自动处理不阻塞 BLE 小包接收，原 JPG 先保存，扫描顺序执行。终端显示“白底彩色课件已生成”及 `enhanced.png` 路径表示处理完成。图片损坏、未检测到页面或处理失败不会删除原图或停止接收。退出接收时会等待已排队的扫描，每张处理最长 60 秒。`WORKGLASS_PYTHON` 同时用于蓝牙桥接与扫描，需要对应 Python 环境装有 Bleak 和 OpenCV。`--no-scan` 可关闭自动处理，只保存原图；原来的 `--scan` 参数仍兼容。已知课件比例时使用 `npm run receive -- --aspect 4:3` 或 `--aspect 16:9`。

默认输出在 `received/scanned/原文件名-唯一编号/`，每次运行创建新目录，不覆盖原图或旧结果：

- `detection.jpg`：绿色为候选区域编号，橙色为边缘拟合后的实际四角或人工四角；选其他区域可用 `--candidate 2` 等编号重新运行。
- `rectified.png`：裁切、透视校正后的彩色页面。
- `enhanced.png`：白底彩色版，估计并校正底色与光照，将浅色背景尽量变白，保留彩色文字、图片和图表，并增强文字对比度。
- `text.png`：文字黑白版，仅用于阅读或后续 OCR 准备，彩色图表建议看彩色版。
- `result.json`：源文件、实际四角、候选评分、`geometry` 校正方式/四边支持数/是否超出照片范围、页面比例、输出尺寸和核对提示。

未检测到四边形或边缘校验不通过时，生成 `original.png`、`detection.jpg` 和 `result.json`，以 `not_found` / `preview=original` 显示完整原图；有效原图兜底时退出码为0。自动裁切结果标为 `needs_review`，人工选四角结果标为 `manual`，这不代表文字已验收。批量处理遇到一张失败会继续下一张。`--output` 可另选结果根目录。

当前处理平面屏幕的透视变形与倾斜，不包含书页曲面展平、摄像头镜头标定、OCR、可编辑 `.pptx` 重建或 AI 补字。模糊、过曝和遮挡造成的信息缺失无法恢复。两张样片中页面只有约 350 像素宽，因此文字仍然模糊；让课件在拍摄画面里占更大面积、稳定拍摄，才能增加可恢复的文字细节。

四边均有可见直线支持、但交点略超出照片时，自动校正允许有限外推（不超过对应照片边长的15%），未拍到的部分留白并明确警告；不会凭空将缺失的一边延长到整张照片边缘。人工四角仍必须在照片内部。页面比例仍按拍摄边长估计，已知课件比例时应指定；自动结果仍需核对。

白底彩色处理主要适合浅色底课件：使用背景颜色相近的亮像素估计底色，再按页面尺寸估计局部光照。2026-10-21 修复浅色文字被抹白的问题：在局部光照校正完成后才裁剪高光，去掉按内容置信度抹白的遮罩，使用连续对比度曲线保留浅灰字和模糊笔画边缘。随后分离亮度与色差，只对亮度做幅度受限的轻度锐化，限制色彩增益并减弱接近中性的彩色噪块，避免文字对比度增强同时将 JPEG 彩色块放大；浅色内容的饱和度可能有所降低。深色底课件或铺满照片的页面建议同时核对 `rectified.png`，该原色拉正版继续保留；原片已经失焦或过曝丢失的文字仍无法恢复。当前摄像头配置已为2048×1536、JPEG质量6，课堂样片的PPT区域约一千像素宽，远处小字的清晰度还取决于远距离对焦、拍摄稳定性和PPT在画面中的占比。

代码：`scripts/scan_ppt.py`、`scripts/scan_review.py`、`scripts/scan_review.html`。参考 [OpenCV 透视变换教程](https://docs.opencv.org/4.x/da/d6e/tutorial_py_geometric_transformations.html) 和 [轮廓特征教程](https://docs.opencv.org/4.x/dd/d49/tutorial_py_contour_features.html)。`npm run typecheck`、`npm test`、`.venv/bin/python -m unittest discover -s tests -p 'test_*.py'` 验证接收、几何还原、异常输入及后台扫描。

Mac 课堂拍照眼镜接收程序。2026-10-12 新增 XIAO ESP32S3 Sense 按键拍照 BLE 固件，以及 Mac 命令行接收入口。固件已在本机 ESP32 3.3.12 上编译通过，模拟接收和保存测试通过；尚未上传或验收真实摄像头/BLE 照片。

## 按 B 拍照并传到 Mac

1. 断电时装好 Sense 摄像头扩展板和天线。连接 USB 供电。
2. 在 Arduino IDE 打开 `hardware/sketch_oct12a/sketch_oct12a.ino`。如果原文件已经开着，重新打开以加载磁盘上的新内容。
3. 选择 `XIAO_ESP32S3`、板子的 USB 端口；工具菜单中 PSRAM 选择 **OPI PSRAM**，USB CDC On Boot 选择 **Enabled**。本次编译使用 `esp32 by Espressif Systems 3.3.12`。
4. 点击上传。打开 115200 波特率串口监视器；如果进入了下载模式，上传结束后短按 **R**。应看到 `WorkGlass ready`。摄像头初始化失败时不启动 BLE，先检查 PSRAM 和摄像头连接。
5. 在 macOS 的“终端”进入项目目录，运行下面的 Mac 接收程序。首次运行按系统提示允许终端使用蓝牙。
6. 等到终端显示“已连接并订阅照片”，短按 **B**。橙灯在拍摄/发送期间亮起，完成后熄灭；终端出现“已保存”才表示 Mac 写入成功。
7. 照片保存在项目的 `received/`，Ctrl+C 停止电脑接收。断开 USB 则板子停机。照片通过 BLE 传输，USB 此时负责供电/调试。

上传完成后，可以把板子的 USB 线从 Mac 换接到 USB 充电宝，主板重启后接收端会重新连接；照片仍通过 BLE 传到 Mac，不需要板子与 Mac 之间的 USB 线。Mac 蓝牙和接收程序需要继续运行。蓝牙只负责通信，板子仍需供电。后续贴在镜架上的电池方案要另行处理安全的电池连接、充电和固定，当前没有实施。

本机项目 `.venv` 已装好 Bleak 3.0.2，可以直接执行下方“日常启动”。在新机器首次准备 Mac 接收依赖（本项目使用 Node 24 和 Python 3.11+）：

```sh
cd /Users/xingzhenerdemac/Desktop/workglass
python3 -m venv .venv
.venv/bin/python -m pip install 'bleak>=3,<4' 'opencv-python-headless>=4.10,<5'
```

日常启动：

```sh
cd /Users/xingzhenerdemac/Desktop/workglass
npm run receive
```

如果安装依赖报 Python CA 证书缺失，可尝试保持证书验证、显式使用系统 CA：

```sh
.venv/bin/python -m pip install --cert /etc/ssl/cert.pem 'bleak>=3,<4' 'opencv-python-headless>=4.10,<5'
```

`npm run receive -- --output /绝对路径/照片目录` 可改变保存位置。若检测到多块板子，程序会列出设备 UUID，使用 `--device 设备UUID` 指定一块，避免自动连错。`WORKGLASS_PYTHON` 环境变量可指定其他装有 Bleak 和 OpenCV 的 Python。

### 代码怎么配合

- `hardware/sketch_oct12a/sketch_oct12a.ino`：`initCamera()` 配置摄像头，`initBluetooth()` 开始 BLE 广播，`loop()` 给 B 按钮消抖，`takeAndSendPhoto()` 获取/归还照片缓冲区，`sendPhoto()` 按实际 MTU 分包。支持控制通道的单字节 `FF` 单拍；没有自动拍摄模式。
- `scripts/ble_bridge.py`：用 Bleak 扫描、连接、订阅通知，转发逐行 JSON 小包；断线后自动重新扫描。这是临时命令行连接层，不是已确定的桌面 App 框架。
- `src/workglass/receive_ble.ts`：启动桥接进程，把每个包交给接收器，使用唯一文件名保存 JPG。
- `src/workglass/live_photo_receiver.ts`：在原接收器外加超时、大小限制、断线清理、新首包恢复和 JPEG 首尾标记检查。
- `src/workglass/capture_image.ts`：你原来的 TypeScript 拼接与保存函数，继续复用。

板端当前针对 OV3660 使用 QXGA 2048×1536（传感器原生上限）、JPEG 质量参数 6、通知间隔 8ms。高分辨率实拍已经确认成功收到 2048×1536、约 101 KiB 的 JPEG；仍有模糊/过曝和左右镜像。最新固件将压缩参数从 10 降至 6，方向分别设为 `FLIP_VERTICAL=true`、`MIRROR_HORIZONTAL=false`：相对驱动默认方向只修正上下倒置，保留默认左右方向。这批设置尚需重新上传验收。改变摄像头安装方向时，可分别调整这两个开关。

`EXPOSURE_LEVEL=-2` 在此前 -1 的基础上进一步降低自动曝光目标以减少屏幕过曝，暗场景可改回 -1 或 0；它不能保证任意屏幕都不过曝，也不是以毫秒指定快门，不能保证足够短的曝光来消除晃动。按 B 后等待 300ms 并丢弃缓存旧帧，再获取照片，以减少按键动作的抖动。用户确认镜头保护膜已撕掉，后续用固定板子的近处文字和课堂 PPT 对比排查焦距/抖动/曝光；不能直接断定镜头损坏。高分辨率不能恢复失焦、运动模糊或过曝造成的文字缺失，实际清晰度仍需实拍验证。

根据实际协商 MTU，每个通知包含最多 200 字节照片数据及 2 字节序号。发送期间不接收另一张照片请求；未连接/未订阅时按 B 会在串口提示。总大小上限 512 KiB，板端发送超时 90 秒；Mac 包间超时 5 秒、整张超时 100 秒。照片超过上限会拒绝发送，需降低质量/分辨率或同步调整两端上限。不要在上电或复位时按住 B，否则会进入下载模式。

原协议没有长度/CRC/照片 ID/重传。首尾标记检查不是 JPEG 解码或完整性保证，仍可能漏掉某些损坏。板端本地通知成功不等于 Mac 收到或保存成功。两端目前没有配对加密或身份验证；调试时只运行自己的接收端。实际传输耗时、画面新鲜度、OV3660 方向与课堂文字清晰度尚待硬件验收。

### 本地检查

```sh
npm run typecheck
npm test
.venv/bin/python -m unittest discover -s tests -p 'test_*.py'
```

Arduino CLI 编译（只编译，不上传）：

```sh
"/Applications/Arduino IDE.app/Contents/Resources/app/lib/backend/resources/arduino-cli" compile \
  --fqbn esp32:esp32:XIAO_ESP32S3:PSRAM=opi,CDCOnBoot=default \
  --build-path /private/tmp/workglass-arduino-build hardware/sketch_oct12a
```

参考：[Seeed 摄像头与引脚](https://wiki.seeedstudio.com/xiao_esp32s3_camera_usage/)、[Espressif BLE 示例](https://docs.espressif.com/projects/arduino-esp32/en/latest/api/ble.html)、[Bleak 通知接口](https://bleak.readthedocs.io/en/latest/api/client.html)。以下保留早期模块说明；状态与上面的新入口说明不一致时，以上述内容为准。

## 当前 TypeScript 文件

`src/workglass/capture_image.ts` 已用普通函数 `createPhotoReceiver()` 替代 React Hook `usePhotos()`。创建一次接收器后，每收到一个蓝牙通知小包，就调用 `receiver.receivePacket(packet)`。普通包返回 `null`；收到结束包后，返回一张照片的 `Uint8Array`，可交给图片处理或保存函数。断线、超时或取消时，App 调用 `receiver.reset()`，避免继续使用半张照片。

`saveJpeg(path, photo)` 把照片原始字节保存到指定本地路径；父目录需要已存在，同名文件已存在时会报错，不覆盖。`toBase64` 使用 Node 的 Buffer，本地保存不需要先转换 Base64。

照片处理模块沿用两字节包编号、连续编号检查、字节追加以及结束标记，不再依赖 React、DOM 或 Web Bluetooth。新增的独立 BLE 桥接层负责扫描、连接、订阅并把小包交给接收器；`capture_image.ts` 本身不会直接连接眼镜。

在项目目录运行 `npm run typecheck` 检查类型，运行 `npm test` 验证模拟小包还原与本地保存。测试使用 Node 自带测试工具；当前机器 Node 24 可直接执行这些 TypeScript 测试。现有 `pyproject.toml` 是之前的 Python 骨架配置，不参与本地 TypeScript 编译；此前安装的 React 依赖未删除。

当前尚缺：App 界面、JPEG 解码校验、总长度/CRC 和重传。BLE 连接层和外部超时处理已添加，但模拟还原成功不能替代真实硬件验收，也不能证明任意输入都是有效 JPEG。

本次目标：接收照片小包，组合出 JPEG 并保存。板子未到时，用本地 JPEG 模拟同样的数据包。暂不包含 OCR、录音或图形界面。

## 可以复用的 OpenGlass 代码

来源：[BasedHardware/OpenGlass](https://github.com/BasedHardware/OpenGlass)。核查日期：2026-10-10。以下链接指向 main 分支，后续可能变动。

- [sources/app/DeviceView.tsx，第 9–71 行的 usePhotos](https://github.com/BasedHardware/OpenGlass/blob/main/sources/app/DeviceView.tsx#L9)：完整照片订阅和拼接入口。
- [同文件第 18–49 行的 onChunk](https://github.com/BasedHardware/OpenGlass/blob/main/sources/app/DeviceView.tsx#L18)：检查首包、检查连续编号、追加照片数据、接收结束标记。
- [同文件第 51–64 行](https://github.com/BasedHardware/OpenGlass/blob/main/sources/app/DeviceView.tsx#L51)：订阅照片通知，解析包头并送入 onChunk。
- [sources/modules/useDevice.ts](https://github.com/BasedHardware/OpenGlass/blob/main/sources/modules/useDevice.ts)：通过浏览器扫描并连接 OpenGlass。
- [firmware/firmware.ino](https://github.com/BasedHardware/OpenGlass/blob/main/firmware/firmware.ino)：搜索 `Push photo data to BLE`，查看与接收器配套的分包发送逻辑；搜索 `handlePhotoControl` 查看拍照命令。

上游代码是 TypeScript / React / Web Bluetooth。当前保留并改编其分包解析和拼接算法，已移除浏览器订阅与界面状态部分，使其可由本地 App 的处理层调用。

## 第一版兼容格式

- 主服务：`19b10000-e8f2-537e-4f6c-d104768a1214`
- 照片通知通道：`19b10005-e8f2-537e-4f6c-d104768a1214`
- 拍照控制通道：`19b10006-e8f2-537e-4f6c-d104768a1214`
- 普通小包前两个字节为小端序编号，从 0 开始；其余字节是 JPEG 原始数据。原固件每包最多 200 字节照片数据。
- 仅两个字节 `FF FF` 表示照片结束。注意这是一个独立结束包，不是 JPEG 内容中的标记。
- 单拍命令为 `FF`（固件按有符号值 -1 解释）；停止自动拍摄为 `00`。原网页写入 `05` 是每五秒拍摄，不是单拍。
- 原协议没有总字节数、照片 ID 或 CRC；不要把之前讨论的扩展协议当成原版已有功能。

## 之前规划的 Python 移植路线

计划模块（下面的功能尚待编写）：

1. `protocol.py`：保存 UUID、解析两字节包头和结束包。
2. `assembler.py`：独立于蓝牙，接收小包，使用 bytearray 追加数据；检查连续编号，在结束时返回 JPEG 字节。
3. `storage.py`：检查 JPEG 可解码，以唯一文件名保存；保留原始照片，不照搬网页自动旋转 270 度的处理。
4. `simulate.py`：把本地 JPEG 按协议切包，经同一个 assembler 还原；比对输入输出的 SHA-256。
5. `ble_receiver.py`：Bleak 扫描、连接、订阅照片通知；通知回调只交付数据，保存工作放在回调之外。

接收器需增加：短包检查、最大照片大小、超时和断线清理、连续两张照片隔离、异常后遇到新的 0 号包恢复。原代码连续复制整个数组，可以改成 bytearray 避免重复分配。

兼容协议能发现中间缺包，却无法保证发现所有损坏：例如最后一个数据包丢失后仍收到结束包，单靠连续编号不能确认完整性。JPEG 解码检查也不等于完整性校验。模拟时能与原文件哈希比对；真实硬件要获得可靠完整性保证，需要后续同时升级固件和接收端，加入总长度及 CRC。

## 今天的验收标准

- 一张真实 JPEG 被拆包后，可还原并保存为可打开的 JPG，且输入输出哈希一致。
- 连续两张照片不会拼接在一起。
- 中间缺包、编号乱序、短包或主动 reset 后不会输出当前照片；下一张照片可恢复接收。自动超时和真实断线事件需由未来蓝牙连接层接入。
- 对原协议不能检测的尾包丢失明确记录限制，不宣称已实现重传或完整性保证。
- 板子到达后再验收真实 BLE 通知、发送大小和传输速度；模拟成功不能证明无线传输成功。

原 Python 项目使用 src 布局。其图片库与 BLE 库列在 pyproject.toml 的可选依赖中，Python 依赖尚未安装。

## 复用许可

OpenGlass 使用 [MIT 许可](https://github.com/BasedHardware/OpenGlass/blob/main/LICENSE)。当前 TypeScript 接收函数从该项目改编，版权和许可声明保存在 `THIRD_PARTY_NOTICES.md`。

Bleak 接收接口参考：[BleakClient 官方文档](https://bleak.readthedocs.io/en/latest/api/client.html)。
## Safari 课件助手（2026-10-12）

1.1.0 增加豆包PPT文字识别，文字位于图片下方，公式排版显示且复制保留LaTeX。详见README顶部配置和使用说明。

1.0.9 按用户要求取消内容自动框选：每张课件初始没有选框，点击「＋ 手动画框」自行选择，再拖入语雀。支持删除所选框和「清空框选」；旧处理结果的自动框也不显示。自动透视拉正、背景提白、保留彩色及最新照片替换继续运行。

1.0.4 默认只保留最新成功处理的拍照结果：新照片接收完整后立即加入处理队列，成功生成白底彩色图后，清理此前由接收器保存的 JPG 及其 `scanned/` 处理子目录（包括目录内的全部结果）。面板自动切换到最新课件，不再提供历史选择或暂停跟随；正在拖动／画框时会等待操作结束。若新图处理失败，保留上一张可用课件及失败原图，直到下一次成功处理。手动导入的其他名称文件、连接凭据和后续排队的新照片不会被清理；`--no-scan` 不执行清理。

1.0.3 修复 Safari 拖入无反应及大纲覆盖正文：使用页面内拖动，在正文松手时将裁切 PNG 交给语雀图片粘贴上传流程。展开面板时暂时隐藏大纲并调整正文宽度，收起后恢复原布局。若使用 Safari 的临时扩展安装方式，修改后在「设置 → 扩展 → 临时 → WorkGlass → 重新载入」，然后刷新已保存的语雀页面；仅刷新网页可能继续使用旧脚本。

已增加 Safari Web Extension：访问 `www.yuque.com`、`yuque.com` 或 `nova.yuque.com` 时，在页面右侧显示本机处理后的课件。收到照片后，接收器自动透视拉正、背景提白并保留彩色内容。点击「＋ 手动画框」选择所需区域，可删除所选框或清空所有框，再将框内图片直接拖到语雀正文。

### 本机安装与运行

1. 安装版位于 `~/Applications/WorkGlass.app`，已用此 Mac 的 Apple Development 证书签名，无需允许未签名扩展。构建并安装命令：`npm run build:safari -- --team L898632ZMK --install`。安装会备份旧版、校验签名、复制应用并刷新PlugInKit注册，移除Xcode构建目录的重复注册。当前证书到期时间为北京时间 2027-10-13 00:18，届时需要续证重新签名。
2. 在 Safari 的「扩展」中勾选 WorkGlass，允许语雀与 `127.0.0.1` 的访问，刷新已保存的语雀页面。
3. 已安装 macOS 用户后台服务：登录后自动启动，异常退出自动恢复；板子通电进入范围后自动连接，断开后重连。无需打开终端或手动运行 npm。管理命令：`python3 scripts/background_service.py status|install|remove`。后台日志在 `~/Library/Logs/WorkGlass/`。服务分别负责蓝牙接收/CV 和本机图片接口；不要移动项目或删除 `.venv`。电脑关机或睡眠时不接收，恢复使用后重新连接。BLE 进程带单实例锁，避免同时抢连板子。
4. 拍照，等待传输和处理完成。面板约每秒检查新结果并自动切到新课件；正在画框或拖拽时会等操作结束后再切换。此前接收的原图及处理目录在新结果成功生成后自动删除。
5. 在语雀**编辑模式**，先点击「＋ 手动画框」，在课件预览上拖出矩形；再按住**框内图片**拖到当前页面正文，移动到正文后松手，等待语雀上传并保存。按 Esc 取消画框或拖动；单击框可删除或「下载所选」，「清空框选」移除全部框。直接拖动仅在同页正文有效，跨窗口使用「下载所选」。

首次构建或修改扩展后运行上述带 `--team` 和 `--install` 的签名构建安装命令（需要 Xcode）。只复制app文件可能让Safari继续保留旧扩展注册记录；若更新后仍出现「恢复自动框」或没有文字识别区，在Safari扩展设置确认版本，关闭再开启WorkGlass，然后刷新已保存的语雀页面。脚本使用本机配对凭据生成 Safari 应用。生成的 `extension/config.js`、`build/`、`dist/` 和 `received/` 已忽略，不应将含配对凭据的本机安装包作为公共发行版分享。换电脑时重新构建；开发源码位于 `extension/` 和 `scripts/`。

### 范围与验证

- 图片 CV 使用本机 OpenCV；启用文字识别时，本机服务把处理后的PPT图片发送至火山方舟。扩展只访问 `127.0.0.1:57103` 的固定接口（查询、重新识别及本机识别设置），不读取语雀文档内容，也不调用语雀私有上传接口；拖入后由语雀编辑器上传。
- 自动选页仍是几何算法，侧拍严重、背景复杂或低分辨率时可能误选页面。内容分区完全由用户手动画框；OCR无法保证恢复拍糊的文字或公式。手动分区当前仅保留在本页会话中，新照片载入或刷新页面后清空。
- 扩展支持当前电脑的 Safari。支持个人语雀和 NOVA 语雀；iPhone Safari、其他企业独立域名、手机直接传图尚未接入；当前照片来源是已配置的眼镜蓝牙接收器，也可通过 `npm run scan -- 照片路径` 处理已有照片。
- 1.0.3 已在本机 Safari 26.2 的真实语雀编辑器验证：从预览第 13 区直接拖入独立测试文档，图片显示、自动保存，刷新后仍存在。原「2023期中往年卷错题整理」标题、公式、正文均不再被大纲覆盖，收起面板后大纲恢复。测试未改动原笔记。
- 测试：`npm test`、`npm run typecheck`、`.venv/bin/python -m unittest discover -s tests -p 'test_*.py'`。测试覆盖连续照片、自动处理、白底保色、旧自动框忽略、本机 HTTP 凭据／来源／路径校验、闲置连接、新课件到达和扩展请求边界。
- 可选本机验收：`npm run bridge -- --demo`，用 Safari 打开 `http://127.0.0.1:57103/demo`。正常运行无需 `--demo`。本机服务占用端口时，先关闭对应验收服务再启动，或让接收器复用同目录服务。


### 供电和蓝牙

板子是 XIAO ESP32-S3 Sense。USB 用于供电、烧录和串口调试，照片数据使用 BLE 传输。固件不等待电脑串口，所以可将 USB 改接独立 USB 电源（例如充电宝）；Mac 保持蓝牙开启，后台服务会自行扫描、连接并订阅图片通知。短按 B 拍照后，JPEG 被拆包发给 Mac，再拼接、CV 处理、显示到语雀面板。不是由 macOS 的普通蓝牙配对自动接收文件，也不必先在系统蓝牙设置中配对。

彻底不接供电线，需要为板子接合适的电池。官方支持 3.7V 可充电锂电池接电池焊盘，按板上 BAT+/BAT− 核对极性；电池与穿戴装配尚未完成。参考 https://wiki.seeedstudio.com/xiao_esp32s3_getting_started/ 。

1.0.7 将面板 CSS 随内容脚本同步加载，不依赖 Safari 后台进程先响应；移除命令行启动提示和空白页的说明段落，后台连接状态由蓝牙接收器发布。

1.0.8：未连接蓝牙时面板关闭，点击不展开也不提示；连接后仅展示本次连接期间新处理的照片。断开或心跳过期时自动收起并清掉页面中的旧图，磁盘保留策略不变。
