## 2026-10-22：紧急修复扩裁混入电脑/墙面及幕布外框误识别

- 用户14:02截图显示课件连同电脑/周围区域被增强并变形。昨天新增的三边支持后无条件扩到照片边缘规则存在回归，已撤掉；同时撤掉评分相近时自动优先更大包围框的全局偏好。不能把此前通过的合成测试当成真实图像验收。
- 保留14:04:36完整原片和旧输出至output/verification/scan-regression-2026-10-22，确认旧版长线评分把物理幕布边框当投影页面：旧四角约(805,672),(1754,665),(1737,1377),(694,1137)，包含两侧空边和右下前景。实际投影四角约(890,671),(1594,666),(1552,1334),(783,1158)。
- refine_page_corners对每条候选线采样内外各24点的亮度中位数，要求内侧更亮至少4级，结合长度/方向及持续内侧亮度评分，避免仅按最长物理边框选线。扩大本地搜索带至短边55%，经四边证据后允许位移≤短边75%、IoU≥0.60；另限制最小角25°、对边长度比≤2.5。现在要求四边均有证据才自动变换；三边及以下保留完整未增强原图，不再补照片边缘。真实页面角点略超出画面时仍保留已有≤15%有限外推/留白。
- 增加tests/fixtures/projected-page-with-screen-frame.jpg（135KB原始真实样片）和全流程回归：实际四角误差<8px、正文/页脚包含、物理幕布侧边/前景排除。三边测试改为禁止强制扩裁、保存原图像素一致且无enhanced。46项Python、30项Node和typecheck通过；最后只移除已不可达的旧三边扩裁提示并更新文档。
- 新版已重新处理并发布当时最新14:08:55照片，结果f963b8e5，四边支持、731×627。published-enhanced.png已目视核对只包含当前投影页，不再包含电脑/墙面；原片模糊仍有，不能宣称恢复清晰细节。真实14:04修正预览after-preview.png也保留，原图/旧结果未覆盖。未来扫描子进程直接读取新脚本，无需重启BLE或重装Safari扩展。

## 2026-10-21：清晰度与暗部漏裁，改为保守保留

- 用户提供15:08 DAG构造和15:27四元式截图，反馈仍不清晰且暗部被裁。对照稳定保存的15:49真实原图，确认PPT区域约一千像素宽且原片已偏糊；上一版共同三通道增益又显著放大彩色块。不能把测试通过等同于视觉清晰达标。
- enhance_color保留连续弱笔画处理，分离亮度/色差；只对亮度做sigma0.9、0.4强度且归一化幅度±0.012的受限锐化；色彩增益最多1.15，并渐进压低近中性弱色差，明显减少彩色块，浅色内容饱和度可能降低。没有AI补字或宣称恢复失焦细节。固件未改、未刷机；源码仍为OV3660/QXGA2048×1536/JPEG6，无AF控制，曝光常量当前磁盘是int=-2.5（可能用户改动，本轮未碰）。
- detect_pages在评分相近（差≤0.10）、包围度≥97%、面积增幅≤1.8倍时优先较完整的外框，避免只选亮区。refine_page_corners三边支持时将未确认边扩到照片边缘（geometry.conservative_crop=true），而不是保留内侧候选线；扩裁不通过有限交点/面积校验或原本不足三边时，scan_file发布完整original.png、not_found/preview=original、明确warnings，不再自动紧裁。人工四角保持用户选择。
- 新增近中性彩色压缩块不放大、暗半页表格完整覆盖测试；三边测试增加原候选外侧暗红标记必须保留，右边期望改为照片边缘；两边证据不足增加完整原图像素一致的集成验证。综合44项Python通过后增加1项暗半页测试，扫描21项再次全过；合计45项Python覆盖，30项Node及typecheck通过。
- output/verification/scan-quality-2026-10-21保存15:49原片、旧结果、固定相同裁切的quality-comparison.png（左上一版，右本轮，仅比较增强）、独立crop-after结果及notes.txt；不是对用户两张截图的重建。实图彩色块明显减少，远处字仍模糊，后续优先核对远距离对焦/稳定性/PPT画面占比。官方Seeed当前提供OV5640 AF升级模块，但本工程严格检查OV3660 PID且待机专用，若升级必须适配固件，不能承诺直接更换即用。
- 重处理当时最新16:52:26照片，结果后缀16d6b3ea，三边支持/right未确认/保守扩裁，已发布received/scanned供现有面板自动加载。期间照片持续接收并正常轮换，未将旧15:49验证片发布为最新。无需重启BLE或重新安装扩展。

## 2026-10-21：修复摆正后 PPT 仍倾斜

- 用户指出14:43样片仍斜。实际候选将内部阴影交界当下边框，选定右下角约(1758,1487)，真实边缘交点约(1871,1666)，后者在1536高照片之外。单纯把错误四角映到矩形不能证明正文摆正。
- scan_ppt.refine_page_corners用最多1200px分析图的LSD长边缘重新拟合候选四边：方向差最多15°，线段至少边长20%且≥30px，候选带宽为短边25%；至少三边支持才尝试替换，最终限制角点位移≤短边50%、四边形IoU≥0.72、外推不超过照片对应边长15%。只有三边时第四边沿用候选裁切线，geometry.unverified_edges和warnings明确不完整；两边及以下或校验失败保持原候选并提示。
- 自动外推通过rectify allow_partial白色填充未拍到的区域并警告；默认人工四角仍严格在照片内。手动选择不自动调整。result保存geometry实际支持数和partial，detection橙色绘制实际使用的四角，绿色保留候选。
- 合成回归覆盖：粗角点偏差纠正到<2px，独立正文横线中位倾角<0.5°；照片底角截断、留白和警告、人工越界拒绝；右边完全未拍到的三边支持与第四边不伪造；两边证据不足不强制变换。43项Python、30项Node及typecheck通过。
- 真实14:43前后对比在output/verification/scan-geometry-2026-10-21/comparison.png（左旧右新），原图与两版保留；右下空白是未拍到的区域。其后又收到了多张新图，按原有接收清理策略轮换，未将旧14:43图强行发布为最新。另保存15:16新图测试三边校正的稳定快照latest-capture。最终重处理当前15:37:51照片到67b237e7目录，geometry=edge_refit/supported_edges=3/unverified_edges=[right]，1039×635；快照在published-latest。扫描子进程会读取新代码，无需重启BLE或重装扩展。不能宣称任意照片均完全水平，未知页面比例及未拍全边框仍需核对。

## 2026-10-21：修复 enhance 将浅灰文字抹白

- 用户截图显示增强后的页面几乎全白。对照14:35原图、rectified与enhanced，确认旧内容置信度遮罩削弱低对比度笔画；局部光照修正前clip到1也会提前丢掉亮区文字。原始拍摄本身仍有失焦。
- scripts/scan_ppt.py保留原有背景颜色/分块估计，局部光照校正后才clip；用按页面尺寸变化的15～81px闭运算估计宽模糊笔画后的背景，仅平滑光照场。删除内容置信度抹白，改用连续且近白处斜率为3的曲线，共用通道增益并向黑色滚降。背景噪点可能更明显，未做AI补字。
- tests/test_scan_ppt.py增加1/2/3/5/8/12/20灰阶差的连续保留测试，以及模糊字、蓝色偏色、非均匀光照/亮中心下弱边缘与字芯分别保留的测试。38项Python、30项Node、typecheck全部通过。Python HTTP测试首次受沙箱回环监听限制，获准在沙箱外重跑后全通过。
- 工作期间14:43:15收到新照片，正常接收流程已用新脚本自动生成a5242cf0结果，并按既有保留策略移除了14:35旧图。随后重处理同一14:43照片，新增0eeb1603结果（未伪造拍摄时间）；原图保留。两个新版结果解码像素完全一致，证明自动接收已生效，无需重启BLE或重装扩展。
- output/verification/scan-enhance-2026-10-21保存14:43原图、相同rectified输入、自动新版、新版after.png、复现旧算法的before.png及左右对比comparison.png；notes.txt说明对比来源。这里before为同一输入上的旧算法复现，并非14:35截图。真实画面仍失焦，不能宣称文字完全清晰或可恢复缺失信息。

## 2026-10-20 21:30：手动PPT/普通模式，扩展1.2.0已安装并验证

- 用户要求软件增加PPT/普通模式：PPT保持现在行为，普通模式在同一预览位置直接显示拍摄照片。已在侧边栏标题下增加“显示模式”select；默认ppt，普通normal直接显示原始JPEG、隐藏PPT OCR区，手动画框/下载/拖动保留。切换清空框选并重新按解码图片真实尺寸建坐标。
- scripts/slide_bridge.py新增POST /v1/display-mode，只接受{mode:ppt|normal}、原有鉴权/Host/Origin保护；原子0600保存received/.display-mode.json，所有页面通过feed.display_mode同步，服务重启/刷新保留。普通模式枚举received顶层完整JPEG（首尾标记检查，排除正在写的半张），raw-文件名作为ID，按照片mtime过滤当前BLE会话；无需等扫描结果。PPT feed与OCR行为保留，normal feed不排OCR新任务。
- image接口增加original变体，raw ID只映射received目录允许图片后缀文件；处理结果original只读取同目录受限source。阻止路径穿越及越界symlink，不返回任意路径。返回原始文件字节与正确image/jpeg MIME；background仅新增固定模式路由与original白名单，校验图片MIME后转data URL，不新增权限、不向网页暴露token。
- panel.loadSlide支持JPEG/PNG/WebP解码；viewRevision与pollRevision使模式切换立即废弃旧显示请求，迟到的旧PPT请求不会覆盖普通原图，也不新增重复轮询。mode更改时中止旧视图busy，切换后立即刷新；已有消息/解码超时恢复保留。
- tests增加设置鉴权/字段校验/重启持久化、普通模式在扫描前可取原图且字节一致、半张JPEG排除、PPT裁剪与原图尺寸区分、离线/重连过滤、原图路径保护、后台路由/MIME，以及前端normal启动、PPT→normal→PPT和旧请求迟到竞态。30项Node与typecheck通过；33项相关Python测试通过（32项综合运行后追加1项真实裁剪/原图对照，相关HTTP10项再次通过）。没有修改固件/蓝牙接收进程。
- npm run build:safari -- --team L898632ZMK --install成功，日志/private/tmp/workglass-safari-modes-build.log；备份/var/folders/fv/ddh67q4d24x7sgdpqj1l9m480000gn/T/workglass-safari-backup-2gr3xm_v/WorkGlass.zip。只重启local.workglass.bridge，正常蓝牙会话保持。
- 用户回复“还在充电，不方便拍”，已告知不用现在拍，不继续催。当前服务connected=true但旧照片早于新connectedAt，feed无图；保持旧会话隐藏规则，没有伪造连接状态或把旧图强行搬到新会话。尚未验收新的D1实拍。
- 隔离QA /private/tmp/workglass_modes_qa.py，temp根/private/tmp/workglass-modes-qa、端口57104，不使用用户密钥/OCR，创建1000×750原图和599×399手动处理结果。Safari真实操作select验证普通完整图、刷新记忆、再切PPT处理图，AX及截图已确认。临时QA页已关闭，测试服务随后停止。然后在新标签打开只读https://nova.yuque.com/dashboard，已确认安装扩展显示“显示模式 / PPT模式”；未刷新编辑页或写入笔记。用户原起始页和固定标签保留。

## 2026-10-20 19:39：无四边形照片被面板遗漏，1.1.3完整原图兜底已显示

- 用户再次拍照反馈“收不到”。保留进程现场发现19:32:38已完整保存140098字节原图`received/2026-10-20T11-32-38-647Z-0be9ebad-53fe-4da0-9fa4-87782194d18a.jpg`，但scan_ppt结果not_found、candidates=[]，只生成detection.jpg/result.json，SlideStore因无enhanced.png过滤新图，接口只返回19:21的旧图。这次是图像处理/发布遗漏，不是BLE丢失或再次证明Safari消息挂起。USB已拔掉，未请求重拍也未重刷板子。
- scan_ppt无四边形时生成独立original.png（JPEG解码后无损PNG），result保留not_found/corners=null，增加preview=original、size、regions=[]。不生成假的rectified/enhanced文件；有效原图兜底算CLI成功。成功拉正路径不变。
- slide_ocr新增slide_image选择enhanced.png否则original.png且限制路径仍在课件文件夹中，state和worker共用，原图也可OCR；slide_bridge的列表与enhanced HTTP预览入口选同一张图，rectified入口不伪装。面板按not_found标“原图 · 未自动拉正”，图片alt说明完整原图；画框坐标使用原始2048×1536。
- 新增/扩展回归：均匀无边框照片的真实CLI BLE包输入→扫描original.png，HTTP新原图替换旧课件、像素一致、rectified404和离线隐藏；原图OCR只执行一次；面板无边框图显示与标签。27项Node、typecheck、22项scan_ppt/slide_ocr及8项HTTP/scan_review通过。
- 已构建安装1.1.3（/private/tmp/workglass-safari-original-fallback-build.log），备份/var/folders/fv/ddh67q4d24x7sgdpqj1l9m480000gn/T/workglass-safari-backup-7gdaw4h7/WorkGlass.zip。只kickstart local.workglass.bridge，BLE接收器未重启；Node接收代码本轮无需改动，未来扫描子进程直接读取新脚本。
- 用新扫描脚本重新处理用户刚才原图，新增结果目录后缀cbcc22ac，未删除原图或上张成功处理图。真实接口返回connected=true、该目录、2048×1536、not_found，PNG1858525字节；刷新只读NOVA工作台后CUA AX和截图确认“2048×1536 · 原图 · 未自动拉正”、整张照片、手动画框、OCR完成。显示时间19:37:14是重新处理时间，不是新拍摄时间。原19:32的not_found诊断目录b8a9722f也保留。未修改/提交语雀笔记。

## 2026-10-20 19:30：再次“收不到”是Safari旧页面取图挂起，1.1.2已实际显示

- 用户问还有什么缩短时间的方法，并反馈再次收不到。未重启接收器而保留现场，USB串口观察用户D1短按：116717字节，取帧1043ms、ready1136ms、传输1942ms、板端总3080ms；Mac原图3127.8ms、处理3960.7ms。本机/v1/slides connected=true且1张488×561课件。用户明确回答“侧边栏打开但没有新照片”。
- CUA读取Safari只读nova.yuque.com/dashboard，面板等待照片。网页检查器选择WorkGlass内容脚本上下文，runtime.getManifest().version实际1.1.0，而磁盘/PlugInKit已1.1.1；runtime.sendMessage({type:'slides'})长期pending无返回。不能把这次故障又断言成BLE丢图；安装登记验证不足以证明旧页面升级生效。
- 新增extension/panel-async.js的within边界；panel.js每个sendMessage10秒超时、Image.decode8秒超时并检查PNG格式。异常最终释放busy且继续poll；旧请求迟到不继续执行loadSlide。manifest1.1.2，build_safari打包新文件，demo与demo静态路由同步。
- 新增tests/panel_recovery.test.ts：执行真实panel脚本模拟列表请求、图片请求、解码分别永久pending；定时器超时后下一次轮询成功显示新课件并保留下一轮。26项Node测试和typecheck通过；7项本机HTTP/scan_review测试通过。
- npm run build:safari -- --team L898632ZMK --install成功（/private/tmp/workglass-safari-recovery-build.log）；备份/var/folders/fv/ddh67q4d24x7sgdpqj1l9m480000gn/T/workglass-safari-backup-klwx1at1/WorkGlass.zip。仅刷新明确只读的NOVA工作台，没有改笔记或刷新编辑页。AX已显示19:21:21、488×561课件、手动画框、OCR区域；再在控制台核实当前页runtime1.1.2、WorkGlassAsync.within为function、slides请求立即返回true/1。不需要切换Safari扩展开关。
- 本轮没有修改/刷写固件或再次重启BLE接收器；用户优先省电与2048×1536/JPEG6选择继续有效。提速方案可讨论原图先显示再替换处理版（本次差约0.83秒，只改善显示等待，不加速BLE）、后续Wi-Fi传图（需连接/功耗实测）；不要未经用户选择改JPEG质量/常开相机。临时串口监测复用旧final-manual-check脚本，记录追加在同名jsonl中，已自然退出。

## 2026-10-20：Mac睡眠后假连接修复、按需拍摄与BLE提速，已安装实测

- 用户要求修复收不到照片、场景延迟及争取3秒回传。已明确选择：**优先省电，不保持相机常开；保持2048×1536，接受复杂照片偶尔超过3秒**。JPEG quality仍为6。不要后续擅自降分辨率或承诺按下瞬间曝光。
- 根因已实机复现：只睡板子两轮均正常；Mac睡11秒再唤醒后，138315字节照片693个通知包全部到达bluetoothd并派给Python旧会话，但Python无新回调。系统对该会话发送Off→On，普通断线回调漏发，旧程序一直等待。Node每2秒自行写心跳导致界面假在线。原始系统、串口、回调记录保存在output/diagnostics/2026-10-20-ble（不含凭据）。
- 新增src/workglass/ble_process.ts：用Python活动租期与时钟暂停检测监督子进程；原生连接失效、桥接心跳超时、Mac唤醒后重建整个BLE进程，SIGTERM后1秒强制终止兜底，清掉CoreBluetooth旧会话。保留已选设备UUID，让重连扫描发现即返回。receive_ble.ts连接状态依赖Python活动，过期不继续报connected=true；支持最大244字节通知。ble_bridge.py每秒发heartbeat并检查原生is_connected，连接失效即触发重连；每轮队列/断线回调绑定自己的会话，避免旧回调影响新连接。
- capture_image.ts不再每包用数组展开复制整张照片，改为小包暂存、结束后一次性合并；同一168225字节实拍数据从约1923ms到约0.44ms，字节一致及连续照片隔离测试通过。
- 固件版本2026-10-20-fast-capture-1：先取帧到PSRAM后再等连接，不把重连时间变成延迟拍摄；用帧timestamp拒绝请求以前的图；移除300ms固定等待，曝光预热从4帧到3帧。保留相机软件待机/销毁、CPU降频、D1长按休眠修复。当前省电选择仍有约1.04秒启动至取帧延迟。
- BLE在MTU247下242字节payload，请求DLE251、2M PHY；拍摄请求15ms连接间隔，传后恢复30ms。测试Mac拒绝7.5ms（status59），最终代码不再请求7.5。NimBLE直接读取ble_gatts_notify_custom同步入队结果，ENOMEM/EBUSY退让重试；不依赖也会异步上报旧包的onStatus判断重试，不重复已接受的小包。成功包不固定等待，队列满才退让。Bludroid保留原库兼容路径。没有新增保存ACK/CRC，不承诺无线拥塞时3秒上限。
- 已使用标准ESP32 Arduino3.3.12、XIAO_ESP32S3:PSRAM=opi,CDCOnBoot=default编译并通过/dev/cu.usbmodem1101上传。该实机原本就是PM unavailable的标准SDK配置，本次没有换成自编译省电SDK。最终产物/private/tmp/workglass-fast-build。
- Safari1.1.1轮询连接时250ms，未连接1000ms、后台页面4000ms；已签名构建并--install安装，备份位置见/private/tmp/workglass-safari-fast-build.log。没有刷新/改写用户正在编辑的Safari笔记；用户保存后刷新网页载入新内容脚本。
- 最终实机验证：用户让Mac睡眠再唤醒，后台打印「蓝牙会话已失效但没有断线回调，正在重新订阅」，自动恢复并收到D1照片。138226字节，原图3.49秒、CV处理4.12秒；取帧1.04秒、传输2.285秒。约100KB照片原图2.8–3.1秒。不能称稳定3秒，也未实测刷新后Safari图像呈现总延迟或OCR耗时。final-manual-check.jsonl保存了最终验收数据。
- 23个Node测试（新增静默子进程/漏断线回调/系统睡眠时钟跳变回归，18/200/242包兼容）、typecheck通过；30个Python测试通过（7个HTTP测试需在允许本机端口时运行），3组C++策略测试含ASan/UBSan通过。源码层面未创建提交或推送；git根目录意外在用户主目录，切勿操作无关项目变更。

## 2026-10-16 15:19：Safari仍用旧界面的根因已修复，真实面板已显示OCR

- 用户截图仍有「恢复自动框」且没有OCR；文件中的安装版manifest/panel虽已是1.1.0，但`pluginkit -m -A -D -vvv -i local.workglass.slides.Extension`显示安装路径仍登记为1.0.8，另外Xcode derived路径登记1.1.0。仅ditto更新文件没刷新Safari注册，之前让用户刷新网页不足以生效。
- 对安装路径appex执行`pluginkit -a`后记录变1.1.0。scripts/build_safari.py增加--install和install_app：备份旧应用、严格签名校验、ditto安装、显式重新注册安装版、移除derived目录的重复注册。已实际调用install_app验证，PlugInKit现在仅一条~/Applications/WorkGlass.app的1.1.0记录。README安装指令同步加--install。
- 用户明确授权暂停Safari操作，已通过CUA打开设置→扩展，看到WorkGlass1.1.0，关闭后重新启用；已确认checkbox=1。还通过已安装WorkGlass应用「打开Safari扩展设置」刷新关联。不要误称卸载或更换权限；未新增外网权限，未关闭Safari，也未写入笔记。
- 用户已保存并切到「集合与字典」阅读页，有「编辑」按钮。只刷新此只读页面，现AX和截图均确认：15:10:53、803×620最新课件；「清空框选」；「识别文字」区域真实显示「集合基本概念」及188字正文；「复制文字与LaTeX」按钮存在。真实HTTP也返回同图ocr=ready、188字符、BLE连接正常。至此已验收用户下一张新实拍的自动OCR到Safari面板显示全流程。
- 实际Safari截图`output/verification/safari-ocr-visible-1.1.0.png`。停留在用户「集合与字典」只读页，文字区已显示；其他编辑标签没有刷新或改动。

## 2026-10-16：1.1.0 豆包OCR、公式排版与复制LaTeX，已安装

- 用户请求接火山方舟Responses API，明确模型`doubao-seed-2-0-lite-260428`：识别拍摄PPT文字，放扩展面板图片下方；公式排版显示，复制保留LaTeX。用户随后在聊天提供密钥，已保存到`received/.ark-config.json`（0600、received已忽略），勿在回复/日志/源码/交接中抄写密钥。
- 新增`scripts/slide_ocr.py`：标准库urllib直接调用固定方舟HTTPS端点，输入enhanced.png的Base64+仅转录指令；store=false、thinking disabled、8192 tokens。仅采用assistant output_text，拒绝未完成/拒答/空结果，错误信息不回显外部响应体或凭据。Mac的Python无默认CA，使用`/etc/ssl/cert.pem`且保留证书/主机名校验，未降低TLS验证。
- OcrService一个工作线程+一个可替换的最新待处理请求；轮询不重复计费，显式失败重试，ready结果写对应文件夹ocr.json缓存。旧文件夹被清理后不重建、不将旧答案放到新图；启停/改密钥不会重复执行在途请求。slide_bridge有独立每秒新图监视器，无需面板打开；仍严格按BLE连接租期/connectedAt筛选新会话图片。
- `slide_bridge.py`feed最新图动态附ocr状态，附无密钥的ocr_settings；新增鉴权GET/POST /v1/ocr/config、POST /v1/ocr/{id}/retry，仅当前会话最新图允许重试。设置页`/setup#本机桥接token`开后立即清除URL片段；页面不回显密钥，只本机保存，可禁用自动识别。background只转发固定请求，设置页直接由background打开，API key不进语雀DOM。
- `extension/ocr-text.js`纯文本分词，仅公式调用打包KaTeX0.19.0，output=mathml、trust=false、有限宏展开和尺寸，无远程字体/脚本。复制整段使用原始字符串；单公式保留分隔符；预览copy监听把选择中的MathML替换为原LaTeX，支持closed shadow的getComposedRanges。面板含重试、识别设置、展开原文。manifest1.1.0增加clipboardWrite，未增加外网权限。
- scripts/bundle_panel.py从node_modules复制生成extension/vendor（忽略），build_safari打包vendor和ocr-text.js；完整KaTeX许可随包。README和第三方说明更新。固件本轮未改动，先前深睡修正版仍待用户USB烧录与日志验收。
- 已用最新可用真实PPT调用用户指定模型，成功识别205字符，包含公式，结果写该图ocr.json。20项Node测试通过；修复KaTeX类型引用DOM库导致的类型检查问题后typecheck与3项公式测试再次通过；22项OCR/CV/BLE Python测试及6项HTTP测试通过。测试涵盖密钥不回传、TLS开启、接口格式、失败重试、去重、缓存、队列取最新、旧图删除/迟到结果、禁用、Markdown公式分隔与安全渲染。
- Chrome隔离本机测试页已实测分式/求和/矩阵排版，复制整段和单公式粘到本机textarea得到确切LaTeX原码；三击选取混合文字后复制同样保留原码。截图`output/verification/ocr-latex-1.1.0.png`。没有往真实语雀笔记插入内容，没有刷新用户编辑页面。
- `npm run build:safari -- --team L898632ZMK`成功签名构建，安装至~/Applications/WorkGlass.app，沙箱外严格签名校验通过。旧1.0.9备份/private/tmp/WorkGlass-before-ocr-1.1.0.zip。只重启bridge，未重启BLE接收器。已核实安装版1.1.0、panel与源码一致、math runtime存在、真实API key不在源码/应用包。真实服务configured=true、BLE connected=true，但当前新BLE会话没有新课件，feed slides=[]；保留原先不显示旧会话照片规则，最终提示保存刷新语雀后再拍新PPT。不要宣称本轮已验收下一张新实拍的全流程。

## 2026-10-16：用户反馈长按亮灯但松手后蓝牙仍连接，待USB日志验收

- 用户确认按的是焊在D1/GND的外接按钮，按住约3秒有亮灯提示，但松手后蓝牙仍连接。可判断已识别长按，不能仅凭描述断言具体休眠阻塞点。已异步请用户接USB读取日志；目前CLI未检测到板子USB串口，只有debug-console及Bluetooth-Incoming-Port，不可使用后两者上传。
- 排查发现旧代码长按会等整张照片发完（发送超时90秒）；现改为sleepRequested阻止后续BLE包、相机稳定等待/预热帧中检查取消；当前阻塞驱动调用返回后清理frame/PSRAM/PM锁，进入休眠流程。未发送完整结束包的照片会在断线后被电脑清理。
- 手动休眠不再要求B电平为高（只要求D1松开），自动休眠仍检查两个按钮。休眠收尾取PM锁避免自动轻睡交错，NimBLE不再通过Arduino删除活跃GATT对象，而是直接nimble_port_stop后nimble_port_deinit；标准Bluedroid路径保留BLEDevice::deinit。增加RTC配置、广告关闭、断线、host停止、deinit及deep-sleep入口日志。API调用可能阻塞，仍需USB日志判定用户实际卡点，不能宣称已实机解决。
- 固件版本标识`2026-10-16-sleep-fix-1`，启动打印wake cause和D1/B电平。用户先前已烧录的是旧版，这份修正尚未上传。三组C++测试含ASan/UBSan通过；自编译省电SDK编译通过，标准SDK兼容编译结果待下一条补充。没有修改SDK/Arduino库或Safari接收程序。
- 最终省电SDK编译通过（675658字节程序/40156字节全局变量），标准SDK编译通过（661586/39400）。最后一次CLI仍无USB板子端口，待用户接好USB后读取日志并烧录/验证；本轮不能宣称故障已实机修复。

## 2026-10-16：1.0.9 取消自动框选，只用手动框选

- 用户确认省电固件已自行烧录；本轮明确要求删去自动框选，以后只手动框选。
- 删除`scripts/slide_layout.py`自动内容分区算法，`scan_ppt.py`新结果写`regions=[]`；`slide_bridge.py`对旧结果也始终返回空分区，不重写或删除用户照片。页面自动透视拉正、白底保色、最新照片替换保持原有行为。
- `extension/panel.js`每张新图初始`regions=[]`，忽略旧服务的自动框；移除恢复自动框及相关校验函数，改为「清空框选」，无选区时禁用。手动画框、所选下载/删除和同页拖入流程保留。版本升为1.0.9，README同步更新。
- 16项Node测试、TypeScript检查通过；11项扫描/接收测试、2项BLE测试通过；4项HTTP测试在允许本机端口后通过，包括旧自动框不再显示且原元数据不被改写。
- `npm run build:safari -- --team L898632ZMK`已成功签名构建，安装到`~/Applications/WorkGlass.app`；沙箱外签名校验通过，已核实安装版manifest=1.0.9且panel.js与源码一致。旧安装备份在`/private/tmp/WorkGlass-before-manual-selection.zip`。只重启local.workglass.bridge，未中断蓝牙接收器。真实HTTP读回connected=true、1张图、regions=[]。
- 隔离本机测试页已目视验证初始无自动框、手动画框成功、清空后无框；Chrome原生自动化拖动没有取得最终图片交接回执，不宣称本轮真实语雀上传已验收（原有拖动单元测试通过）。截图`output/verification/manual-selection-1.0.9.png`。
- Safari用户正在编辑「树与二叉树」，旧页面仍显示旧内容脚本和自动框；用户操作保护触发后未操作或刷新该页面。告知用户保存后刷新载入新版；若仍见「恢复自动框」，需退出重开Safari后再载入，勿擅自打断编辑或改动笔记。

## 2026-10-16：焊接完成后的按键/保持连接省电固件（优先于下方固件状态）

- 用户明确要求焊接后修正代码，已确认外接按钮为D1(GPIO2)↔GND。用户说明SDK在用户名目录下；实际找到`/Users/xingzhenerdemac/workglass lib builder/lib-builder/out/tools/esp32-arduino-libs/esp32s3`，不是旧Desktop路径。
- 默认`KEEP_BLE_CONNECTED=true`，空闲不再执行十秒自动deep-sleep；短按松手拍照、长按两秒松手手动deep-sleep、再长按亮灯松手唤醒且不补拍。保持原有相机软件待机、画质设置和BLE协议。原自动deep-sleep仍可通过将此常量设为false恢复。
- 新增`activity_power.h`：通过`esp_pm_configure`设置80-240MHz自动调频，SDK配置齐全且`esp_bt_sleep_enable`成功时允许自动light-sleep。拍摄和整个BLE发送阶段取NO_LIGHT_SLEEP与CPU_FREQ_MAX锁，全部结束后释放，PM生效时不再手动setCpuFrequencyMhz；标准库不支持PM时明确打印fallback到相机待机+手动80MHz。
- 新增`scripts/build_firmware.sh`，默认指定移动后的SDK，支持带空格路径；无参数只编译，`--upload 实际串口`才执行上传。不覆盖Arduino15库。新SDK直接编译已通过（675842字节程序，40156字节全局变量），暂未上传。
- 新增`tests/activity_power_test.cpp`及最小ESP PM stub，验证获取顺序、锁复用/禁止重复获取、配置失败回退、第二把锁失败清理、释放错误后可重试。三组C++测试及ASan/UBSan通过，电源策略测试增加保持连接模式不进入十秒深睡的断言。README顶部更新接线、构建/上传、启动日志和实机验收；自动轻睡实际进入率、BLE稳定性和功耗仍需实测。
- 标准Arduino SDK兼容编译也已通过（661762字节程序，39400字节全局变量）。串口扫描仅见debug-console和Bluetooth-Incoming-Port，未发现板子的USB串口，因此没有上传；不要将这两个系统串口用于烧录。

## 2026-10-13 修正用户要求：1.0.8 离线禁止打开面板

- 用户澄清：不连蓝牙时面板本来就不应打开，只要静默，不要显示缓存/默认课件。此前将上次课件展示给离线用户是误解。
- BLE start_notify 成功后发送结构化 connection 事件；Node 向 received/.ble-state.json 原子写连接状态并每 2 秒心跳，断开/退出立即标 false。桥接以 6 秒租期校验状态，离线返回 connected=false,slides=[]；重连仅返回 created>=connectedAt 的处理结果。
- panel 初始隐藏且不改变语雀布局；离线按钮无动作、无提示、清空图片/URL；新连接才自动展开，避免异步旧图在断开后重新显示。
- 1.0.8 已签名构建并安装，两个 LaunchAgent 已重启。真实 HTTP 已验证未连接返回零图；16 Node 测试、typecheck、6 Python BLE/HTTP 测试通过（含断线与心跳过期空列表、重连过滤历史图）。
- background_service.py 安装升级改为相同配置直接 kickstart -k，避免 bootout/bootstrap 移除异步导致错误 5；配置变更 bootstrap 有有限重试。

## 2026-10-13：自编译省电SDK产物核验

- 用户在另一构建目录`/Users/xingzhenerdemac/Desktop/workglass-power-build/lib-builder`重编ESP32S3库，之前ComponentManager拉取`espressif/esp32-camera`超时。已提供单次HTTP/1.1 fetch，以及source ESP-IDF export后`build.sh -s -t esp32s3 -b idf-libs qio 80m opi_ram`重试命令。
- 用户贴出3152/3152生成idf_libs日志。已检查产物位于`out/tools/esp32-arduino-libs/esp32s3`，qio_opi sdkconfig已启用PM_ENABLE、FREERTOS_USE_TICKLESS_IDLE、BT_CTRL_MODEM_SLEEP/MODE_1、LPCLK_MAIN_XTAL、MAIN_XTAL_PU_DURING_LIGHT_SLEEP、SPIRAM_MODE_OCT/BOOT_INIT。Arduino组件3.3.12、ESP-IDF v5.5.5，和本机安装版本一致。日志`HEAD is not a symbolic ref`来自固定提交的版本查询，不阻止后续库复制生成。
- 已用Arduino CLI通过`--build-property compiler.sdk.path=/Users/xingzhenerdemac/Desktop/workglass-power-build/lib-builder/out/tools/esp32-arduino-libs/esp32s3`指定新库，编译当前固件成功（673478字节程序、40148字节全局变量），构建目录`/private/tmp/workglass-custom-power-sdk-check`。没有覆盖Arduino15安装库，没有上传板子。
- 当前拍照源码仍是下方自动deep-sleep版本，没有调用esp_pm_configure来启用保持BLE连接的自动light-sleep；新库能编译不代表已实现/验收该运行模式。需区分库构建、应用启用、实机功耗测试三步。

## 2026-10-13：自动休眠（优先于下方固件状态）

- 用户授权增加自动休眠：一次拍摄/发送完成后空闲10秒进入deep-sleep。自动休眠时短按D1松手唤醒并排队拍一张；主动长按休眠仍须长按唤醒，不补拍。自动休眠时长按转为手动休眠，避免长按误拍。休眠原因由`RTC_DATA_ATTR SleepMode savedSleepMode`保存，断电按冷启动处理。
- 新增`hardware/sketch_oct12a/power_policy.h`：等待连接/订阅的单张请求独立保留，连接回调不会清除；最多等待30秒，重复短按不延长截止时间。已连接立即拍照；连接超时/拍摄失败后也启动10秒空闲计时。长按手动休眠优先取消等待请求。初次上电或手动唤醒后，首次拍照请求之前不自动休眠，以便调试。
- 独立按键任务通知活动/所有按钮松手状态，空闲计时在传输结束后起算，忙碌、等待连接和按住按钮不进入自动休眠。暂停按键任务后复查操作，避免休眠判断与按键发生竞争。B仅清醒时拍照，自动休眠后不能用B唤醒；无外接D1按钮时可用R重启。
- 原摄像头软件待机、CPU降频、单帧PSRAM复制、协议/画质设置均保留。新增`tests/power_policy_test.cpp`验证四种唤醒决策、待连接不会提前睡、请求不丢失/不重复、30秒连接超时、从发送结束起算、活动延时、手动取消和毫秒计时溢出；按键/电源策略测试及ASan/UBSan通过。最终编译与实机状态以下一条更新为准；尚未上传。
- 最终自动休眠固件用ESP32 Arduino 3.3.12、`esp32:esp32:XIAO_ESP32S3:PSRAM=opi,CDCOnBoot=default`编译通过（661002字节程序，39392字节全局变量）。两组C++测试/ASan/UBSan通过。尚未上传或实机验收；README已更新两种休眠、短按自动唤醒拍照、连接超时和验收步骤。
- 用户在实现期间询问保持BLE连接省电的方式；已解释Modem-sleep/自动light-sleep可保留连接，但本机预编译Arduino sdkconfig没有开启PM/tickless/modem-sleep相关配置，需要进一步验证并重构建底层。该模式未实施，当前版本仍按已授权的自动deep-sleep方案完成。

## 2026-10-13：固件省电与单按钮休眠/唤醒

- 用户授权修改固件：不拍照时省电，短按拍照、长按休眠/唤醒。主按钮改为外接 D1(GPIO2)↔GND，常开自复位；主板 B(GPIO0)保留短按松手拍照，不作睡眠唤醒，避免启动模式问题。用户尚未确认外接按钮、电池已安装。没有自动上传。
- `hardware/sketch_oct12a/button_gesture.h` 提供消抖和短/长按识别；短按在松手后拍照，长按约2秒不误拍、只报告一次。`tests/button_gesture_test.cpp` 原生C++测试覆盖接触抖动、短/长按边界、漏采样后的长按松手、唤醒确认和32位毫秒计时溢出。
- 相机仅拍照时初始化，单缓冲/WHEN_EMPTY，等待300ms并丢弃4帧，再复制JPEG到独立PSRAM、归还相机缓冲。对OV3660寄存器0x3008 bit6写软件待机，然后deinit并将XCLK GPIO10切回普通低电平；发送期间相机也已待机。空闲CPU80MHz，拍照发送240MHz；BLE空闲保持连接，不手动light-sleep。传感器型号限定为当前OV3660，质量/方向/分辨率/曝光配置保留。
- 长按D1后亮灯提示松手，释放后才deep-sleep，避免同一次按压立即唤醒。独立RTOS任务采样按键，避免相机取帧阻塞时漏掉长按；长按先完成本张再休眠，短按忙碌时不排队。进入休眠前暂停按键任务、停相机、停止BLE并配置RTC GPIO2低电平EXT0唤醒。唤醒从程序启动起确认长按约2秒，亮灯后松手才启动相机检查和BLE；短按唤醒不启动BLE并立即回睡，唤醒不补拍。
- README顶部已增加接线、重新上传、验收和功耗限制。本轮不承诺续航或实机省电幅度；必须验证相机反复init/deinit、待机寄存器写入、自动曝光、BLE重连及电池下休眠电流。深度休眠不是电池断电。
- 最终固件已用本机Arduino CLI/ESP32 3.3.12、`esp32:esp32:XIAO_ESP32S3:PSRAM=opi,CDCOnBoot=default`编译通过（660006字节程序，39368字节全局变量）。按键C++测试及ASan/UBSan通过。尚未上传或实机验收。

## 2026-10-13 早间：安装版 1.0.7 与后台自动接收

- 用户要求去除命令启动提示、自动连接蓝牙、解释供电。1.0.7 已签名构建并安装到 ~/Applications/WorkGlass.app，Safari 新标签页 NOVA 工作台已实测显示正常样式、最新图和框选，无 npm 提示。用户原 NOVA 编辑标签页未刷新，以保护正在输入的内容，需保存后刷新加载新内容脚本。
- 根因有两个：终端接收进程在重启后不在；nova.yuque.com 不在 background.js 允许列表，Safari 内容脚本出现后请求被拒绝，连 CSS 都加载不了。manifest+background 现明确支持 nova.yuque.com（非任意子域）。bundle_panel.py 生成 panel-style.js，同步加载 CSS，不依赖后台就绪。
- scripts/background_service.py 已 install 两个用户 LaunchAgent：local.workglass.bridge 与 local.workglass.receiver。前者独立跑 slide_bridge，后者 node receive_ble.ts --no-panel；RunAtLoad/KeepAlive/ThrottleInterval15。日志 ~/Library/Logs/WorkGlass/。启动路径仍依赖当前 Desktop/workglass 与 .venv。移除后台服务可运行 python3 scripts/background_service.py remove。无额外 Codex 自动化。
- 已对 bridge 发 SIGTERM 验证 launchd 自动恢复（runs=2，健康接口成功）。ble_bridge.py 增加本机用户 fcntl 单实例锁，重复运行已实测快速拒绝；仅一个 BLE 接收器。当前后台正常扫描但未发现板子，本轮未做新实拍拍照验收。
- 16 Node 测试、typecheck、5 Python BLE/HTTP 测试通过；HTTP 测试需沙箱外本机端口权限。证书仍用 team L898632ZMK，build:safari 必须带 --team 避免退回临时签名。
- 板子 XIAO ESP32-S3 Sense / OV3660，USB 是供电/烧录，照片走 BLE。固件无等待串口，可改接 USB 充电宝；彻底无线需适配电池，官方支持 3.7V 可充电锂电池按 BAT+/BAT− 极性接线，尚未装电池。电脑需已登录、唤醒、蓝牙开启；并非板子能唤醒关机电脑。

# WorkGlass 开发交接与对话迁移摘要

## Safari 1.0.4 最新照片替换与清理（最新）

- 用户明确要求下一张立即自动处理、页面切换，并删除上一张原图和全部处理结果及目录。已在 `receive_ble.ts` 成功 CV 分支调用 `latest_capture.ts`：每次收到照片时快照此前接收器生成的 JPG 名称，成功生成 enhanced.png 后递归删除这些原图对应的 scanned/子目录，再删除原图。快照确保不会删后续已接收但排队中的照片。失败时不清理，保留上一成功结果；下次成功会清理此前失败原图。普通手动导入名称、凭据、符号链接和不相关目录不清理；--no-scan 不清理。现有真实照片尚未删除，要等下一张成功处理。
- panel.js 移除历史照片下拉和跟随复选框，始终加载 slides[0]，显示「最新课件」。约 1 秒检测，拖动/画框期间暂缓切换；新图载入后清理旧预览 blob URLs。已构建并签名校验 1.0.4，Safari 临时扩展重新载入，确认用户文档显示「已保存」后刷新，已显示「22:56:26 · 391×450 · 最新课件」。
- 15 项 Node 测试、11 项 CV/接收集成测试、类型检查通过。覆盖最新成功只留 1 JPG/1 结果目录、失败保留上一张、后到排队照片保留、无关文件和符号链接防护。
- 停止旧接收器 PID4517/4518 后启用新版 `npm run receive`，exec 会话 66481。服务复用现有 bridge。最新状态未搜到眼镜，持续重试；不能称下一次真实拍照已验证。面板 bridge 当前 PID15761（上一轮会话7758，--demo）。

## Safari 1.0.3 拖动与大纲修复（最新）

- 用户录屏证明 1.0.2 原生拖放未进入语雀。新增 `extension/drop.js`，改为 Pointer Events 同页拖动、指针捕获、5px 阈值和 PNG 浮动预览；松手命中 `.ne-engine[contenteditable="true"]` 才定位光标，派发含原始 PNG File 的 ClipboardEvent 给语雀自身上传流程。不接管外部拖动，不改剪贴板，不调用私有上传 API；Esc、失焦、取消及非正文松手不插入。跨窗口拖动已不支持，可下载所选后拖文件。
- 已从 Safari 检查器读取真实 DOM。面板开启时隐藏 `.ne-doc-major-editor .ne-toc-sidebar`，纠正 viewport 宽 `.main-wrapper` 和正文 wrap 宽度及大纲预留变量。收起移除独立样式，恢复大纲。实际打开原 2023 文档（只查看未修改）确认完整标题、公式、正文不再遮挡。
- 用户明确授权新建「WorkGlass 拖拽测试」并上传一张现有课件裁切图。已在默认知识库创建 https://www.yuque.com/xingzhener/gc9cgp/ew6dnzp00tkcxieh/edit 。第 13 区拖入成功，看到图像、已保存，刷新后仍有图像。测试文档保留，原笔记未修改。Safari 当前留在测试文档，原 2022 文档标签仍可能运行旧脚本，需要保存后刷新；用于检查 2023 的新标签已关闭。
- 已构建 dist/WorkGlass.app 和 ZIP，codesign 验证、类型检查及 4 项扩展测试通过（新增原始文件交接一次、单击/取消/非正文不插入）。临时扩展已重新载入 1.0.3 最新实现，测试页刷新应用成功。早期本轮尝试原生 drop→paste 未解决，最终代码为 pointer→paste。

## Safari 1.0.2 直接拖动（最新）

- 用户不想要下方整页和分区卡片，要直接从标框的课件预览里拖图片。已移除卡片列表，在每个框的原位置覆盖同尺寸裁切 PNG img，采用 Safari 原生图片拖拽；SVG 框线／编号不拦截鼠标。较小重叠框置于较大框上方。
- 手动画框后立即生成同样的可拖动图片；单击框后显示下载所选／删除所选框，保留恢复自动框。本机验收页已验证自动框的 dragstart 携带 1 个 File、手动画框生成第 17 区和删除框正常。CUA 自动化拖放未取得最终 drop 文件回执，不应宣称此版本的最终语雀上传已实测通过；沿用之前成功的原生 PNG 拖放机制。
- 应用和 ZIP 已重建并通过 codesign 校验。已在 Safari 临时扩展设置点击重新载入，界面显示 1.0.2。用户同时持续编辑语雀；刷新被 CUA 的用户操作保护阻止，当前语雀页仍可能运行 1.0.1 脚本，告知用户保存后刷新即可。不要反复打断用户编辑。

## Safari 1.0.1 遮挡修复（最新）

- 用户已自行启用临时扩展和未签名扩展设置。实际启用项为 Safari 设置 → 扩展 → 临时 → WorkGlass，支持“重新载入”；安装应用的两个副本均未启用，不要误操作这些副本。
- 修复面板遮挡语雀顶部按钮：以独立样式将 body 设为左侧固定滚动区域，通过 transform 创建固定定位包含块，面板宽度自适应；收起移除样式，恢复原始布局。原先 margin-right 无法约束语雀固定工具栏。
- 已重建 dist 应用与 zip，Safari 临时扩展点击“重新载入”后显示 1.0.1，已刷新真实语雀页面验收。阅读模式的分享／编辑和编辑模式的分享／更新按钮均完整显示；收起面板恢复正常宽度。未修改文档内容。结束时留在编辑模式，面板已收起，右边“课件助手”可重新展开。
- 普通页面刷新不会重新加载 Safari 缓存的 content script；以后更新 JS 需在临时扩展设置点击“重新载入”，再刷新已保存的页面。CSS 由后台读取，可能更早生效，不能仅凭面板宽度判断 JS 已更新。

## 2026-10-12 23:05 Safari 扩展（最新）

- 用户明确使用 Safari；要求拍照后自动 CV、语雀右侧展示课件并自动框选文字／图画，拖入当前文档。
- 已实现 `extension/` 的 Safari MV3 扩展、`scripts/slide_layout.py` 几何版面框选、`scripts/slide_bridge.py` 配对鉴权的 loopback 只读服务。`scan_ppt.py` 输出 regions；`receive_ble.ts` 真实接收时默认启动／复用面板服务，`--stdin` 不启动。
- `npm run build:safari` 用 Xcode 打包；最新 `dist/WorkGlass.app`、`dist/WorkGlass-Safari.zip` 已构建成功并通过 codesign 验证（ad-hoc 本地签名，不是分发签名）。没有有效 Apple Developer 签名身份。构建脚本修正 Apple 模板主程序 bundle ID 与扩展不匹配问题。
- 已打开 WorkGlass.app；尚未启用 Safari 扩展，尚未确认语雀上传。用户同时在 Safari 编辑原有文档，多次切回编辑窗口；不要反复打断或擅自把测试图片插入真实文档。若要打开“允许未签名扩展”，需依据 CUA 安全规则取得用户行动时确认，不可通过 CLI 绕过。
- Safari 26.2 本机验收页 `http://127.0.0.1:57103/demo` 自动显示新处理课件，并实际显示收到 1 个 image/png（6678 字节）的分区图片。Safari 原生图片拖放比 generic div 携带 File 稳定；面板从图片本身拖动，预先生成 PNG/File，清除 URI/HTML 仅保留文件和自定义类型，防止插入 blob 地址。真实语雀端尚待启用后验收。
- 最近测试：Node 11 项、Python 17 项、TypeScript 检查通过；布局参数微调后对应布局测试再次通过。构建日志 `/private/tmp/workglass-safari-build.log`。README 最后一节为完整运行/安装说明和边界。
- 最后看到接收器 PID 4517，BLE PID 4518 已运行，不要重复启动蓝牙。面板服务 PID 6054 / exec 会话 77066（--demo）在运行，启动于 identity/reuse 功能修改之前；下次需要重启以加载最新代码。重新处理了现存 12:21 原图，输出 `received/scanned/原名-16a5c5b1`；其余旧扫描文件在本轮开始时已不存在，不要宣称旧目录仍在。
- 扩展 config.js 和安装包包含本机配对凭据，已忽略，不打印、不公共发布。正常权限仅 www.yuque.com、yuque.com 与 127.0.0.1。无 OCR、无手机上传、无企业独立域名支持；低清晰度和复杂场景仍可能误框，可以手动补框、删框或拖整页。

## 2026-10-12 本轮新增（优先于下方历史状态）

- 中断后重新检查，接收器已停止；现已恢复 `npm run receive`（exec 会话 98044），并实际看到“已连接并订阅照片”，连接设备为 WorkGlass。默认自动处理已开启，下一张完整照片收到后会触发处理。下方“尚未找到板子”的状态已更新为连接成功；新实拍自动处理仍需下一张照片验收。

- 用户要求每拍一张传到电脑就立即自动处理。`receive_ble.ts` 的扫描改为默认开启（`npm run receive` 即可）；`--no-scan` 关闭，原 `--scan` 兼容。原图保存后立即加入非阻塞处理队列，自动裁切/拉正/白底保色，完成时打印 `enhanced.png` 路径；排队时上一张完成后继续。默认比例仍为 auto，已知原课件比例可用 `--aspect 4:3`/`16:9`。新增保持输入流打开的集成测试，验证无需结束接收就产出增强图片且进程继续监听；扫描 Python 11 项、Node 9 项测试及类型检查通过。已停止改动前启动的旧接收器，并启动默认自动处理的新版接收器（本轮 exec 会话 36404）；程序正在扫描，但截至本轮尚未重新找到板子，不能声称新版本的实拍自动处理已验收。刚收到的 `received/2026-10-12T12-21-07-038Z-41cb6ff5-7e15-474c-b48d-6ecc1fcc636d.jpg` 已单独补处理，结果在 `received/scanned/同名-354e307e/`。用户可保持板子供电、必要时短按 R 重连，看到订阅成功后按 B 验证。

- 用户报告编辑器链接打不开；服务虽监听，但 HTTP 请求超时，存在浏览器预连接占用单线程 HTTPServer 的问题。已切换 `ThreadingHTTPServer`，每个连接设置 30 秒读超时，避免空闲连接堵住页面/图片/处理请求。新增真实本机 HTTP 回归测试：保留空闲连接时页面仍可加载、白底处理与 PNG 返回成功；Python 共 13 项测试通过。当前本机地址为 http://127.0.0.1:57102/，以后重启可用 README 的 `npm run scan -- 照片路径 --review`。

- 用户明确“彩色增强”要尽量白底并保留内容颜色。`enhance_color()` 已替换为分块估计背景颜色/光照、背景归一化、柔和内容掩膜与文字笔画保护；不再用 CLAHE 做整幅对比度增强。`enhanced.png` 与编辑器“白底彩色”预览为新效果，原色 `rectified.png` 保留。主要适合浅色底课件，极浅色内容与背景仍可能混淆。新增合成偏色/阴影样片测试，核对白底亮度、灰色细线、淡色线条及大面积红蓝绿图形保色；全套 Python 测试现为 12 项通过。

- 新增课件扫描：`scripts/scan_ppt.py` 用 OpenCV 检测候选四边形、透视拉正、轻度彩色增强和自适应文字二值化；`scripts/scan_review.py` + `scan_review.html` 提供本机浏览器四角编辑器（单图、拖动、比例/翻转/旋转、预览和保存）。`.venv` 已安装 opencv-python-headless 4.14.0.94 和 NumPy 2.5.4；pyproject 的可选 `scan` 依赖已声明。`npm run scan -- received` 可批处理现有照片；`npm run receive -- --scan --aspect 4:3` 对新照片先保存原图，再排队后台扫描，不阻塞 BLE 通知。原 JPG 和旧结果均不覆盖；扫描失败保留原图并继续接收。
- 两张课堂样片 `received/2026-10-12T11-41-37-418Z-1e6d1c27-bfbe-46ba-827b-75b24d424122.jpg` 与 `received/2026-10-12T11-43-52-597Z-fa6eaed5-5605-41c9-bcb8-aa23e16120fe.jpg` 都可自动检出右侧课件屏幕；自动评分约 0.46/0.37，仍提示核对。以 4:3 演示拉正分别约 347×261、361×271（原课件比例未独立确认）。屏幕占画面过小且拍摄模糊，处理后标题较清楚、正文仍糊，不能声称文字已恢复。新收到的笔记本/书页照片也有几何候选，但不能证明选中 PPT 或实现曲面展平。当前不是 OCR 或可编辑 PPTX 重建。
- 扫描的单元/接收集成测试加原 BLE 桥接共 10 项 Python 测试通过，原 9 项 Node 测试与类型检查通过。测试验证四角排列、几何还原与颜色方向、自动检测合成梯形、空图/损坏输入、原图哈希不变、独立输出，以及接收有效/损坏/有效 JPEG 时继续保存并完成有效照片后台扫描。浏览器手动确认及三种预览保存已实际验证。使用步骤与限制见 README 顶部；下文“尚无图片处理模块”已由本项取代。

- 用户请求降低曝光：当前 `EXPOSURE_LEVEL` 已从 -1 改成 -2（自动曝光目标，不是固定毫秒快门）。用户问为何 BLE 仍需接 USB；已解释 USB 用于供电/烧录/调试，照片本来就走 BLE。上传后可换接 USB 充电宝，Mac 接收端自动重连；独立电池装配还没有实现。

- 已检查第二张实机照片 `received/2026-10-12T06-43-02-467Z-f6637a65-e5f3-44d3-8be4-f0963924e049.jpg`：2048×1536、102961 字节，确认高分辨率设置生效。用户反馈仍不清晰、左右镜像；用户确认镜头保护膜已撕掉。OV3660 原生上限已到，不能靠软件再增加真实像素。最新修改去掉相对默认方向的左右镜像，保留上下修正，改为两个独立方向开关 `FLIP_VERTICAL=true`/`MIRROR_HORIZONTAL=false`；JPEG 参数由 10 改为 6 以减少压缩。新设置需要重新上传实拍验证，后续重点排查屏幕在画面中的占比、固定拍摄、曝光和焦距，而不是继续增大输出尺寸。

- 第一张实机照片已通过 BLE 保存到 `received/2026-10-12T06-36-20-066Z-37a92dde-9772-4932-ae8f-1162c3257357.jpg`，确认为 640×480、约 13 KiB。用户指出模糊和倒置；照片中屏幕还有过曝，不能仅归因于 JPEG 压缩或分辨率。已把当前固件调整为 OV3660 QXGA 2048×1536、JPEG 参数 10、相对默认方向旋转 180°、自动曝光目标 -1、按键后等待 300ms。这批画质设置仍需用户重新上传并验证实拍；未改写已有照片。

- 用户已经找到主板 B/BOOT 和 R/RESET 按钮，并表示 USB 已连接；截图确认 Espressif ESP32 3.3.12 已安装。提供过 Blink 与关灯程序，但没有独立核验板上当前固件。
- 新照片中天线已装在插座上，配套黑色带鳍片的零件确认为散热片，已指导贴在主板背面方形散热焊盘处；不能仅凭照片确认粘接质量。
- 用户明确要求编写“按按钮拍照并即时通过 BLE 传到电脑”的程序。本轮已实现 `hardware/sketch_oct12a/sketch_oct12a.ino`：B 按钮消抖、JPEG 获取、按 MTU 分包、发送状态检查、断线后重新广播。最初为 VGA/质量 12，当前画质设置以上一条更新为准；保留原 OpenGlass 数据和控制 UUID，FF 控制命令支持单拍，不支持自动定时拍摄。
- 新增 `scripts/ble_bridge.py` 作为 Bleak BLE 连接桥接；`src/workglass/receive_ble.ts` 启动它，把包交给原 TypeScript 接收器并保存到 `received/`。这是调试用本地命令行入口，不代表已决定最终 App 框架。
- 原 `capture_image.ts` 未改。新增 `live_photo_receiver.ts` 在外围提供最大长度、包间与整张超时、断线清理、新 0 号包恢复和 JPEG 首尾标记检查。无 CRC/总长度/重传/完整 JPEG 解码，不能声称严格完整性保证。
- 已用本机 Arduino CLI 和 ESP32 3.3.12、`PSRAM=opi,CDCOnBoot=default` 编译通过。当前包默认底层为 NimBLE，固件也条件兼容 Bluedroid；实际编译只验证当前默认配置。
- TypeScript 类型检查和 9 项测试通过，其中新 CLI 测试把模拟的 18/200 字节照片小包写成两张与原始 JPEG 字节相同的文件。这仍不是实机验收。
- 2 项 Python 桥接测试通过，验证假 BLE 通知转交、断线清理和多设备选择。项目 `.venv` 已安装 Bleak 3.0.2 及 PyObjC 依赖；安装时 Python 默认 CA 缺失，改用 `--cert /etc/ssl/cert.pem` 后成功，未关闭证书验证。
- 初次编写时 Arduino CLI 未检测到板子的 USB 端口，没有自动上传；用户随后成功接收一张实机照片，基本单拍链路已打通。后续画质修改从 README 顶部的重新上传和 `npm run receive` 步骤继续；清晰度、高分辨率延迟、异常链路仍待验证。

下方是本轮之前的完整交接历史，其中“板子未连接”“天线扣不上”“没有 BLE 接收入口”等状态已被以上更新取代。

更新时间：2026-10-12。本文根据此前对话整理，并在当天重新读取项目代码、运行类型检查和测试。历史设想不代表已经实现；当前文件与测试状态优先于旧对话或 README。

## 1. 给新对话的说明

请先阅读本文，再查看实际源码。用户正在学习开发，希望理解自己写的代码，而不是让助手一次性替他搭完整系统。

- 使用中文，按初学者能理解的方式讲解，说明数据从哪里来、函数返回什么、谁调用谁。
- 用户多次要求“最小修改”。只改当前明确要求的部分，保留他的注释和无关改动。
- 用户问“怎么做／哪里有问题／讲一下”时，先解释，不默认授权修改代码。
- 用户明确要求修改时再编辑，并做相应检查。不要未经请求扩成整套 App。
- 避免混淆浏览器、Node、本地 App、Python 和板端程序，也不要把模拟测试说成真实蓝牙验收。
- 用户明确要本地 App 控制和处理照片，不要再默认改回网页应用。
- 当前没有确定最终桌面 App 框架，也没有确定最终原生 BLE 接入方案。
- 本文是上下文交接，不是用户授权新对话自动实施全部待办。

## 2. 产品目标与实际约束

用户想制作上课助手眼镜，主要拍摄课堂 PPT，把照片传到 Mac 上，随后自动截取 PPT、拉正透视、OCR 识别和提取整理内容。

目标流程：眼镜拍照 → BLE 分包发送 JPEG → Mac 接收并拼接 → 保存或直接处理图片 → PPT 区域检测和透视校正 → OCR → 后续内容整理。

已明确的取舍：

- 最初考虑摄像头、录音和显示屏，后来放弃显示屏，当前优先做拍照。录音只是后续可能需求。
- 希望使用蓝牙，避免让 Mac 切换到眼镜的 Wi-Fi 热点而失去原上网连接。此顾虑针对热点连接方式；并非所有 Wi-Fi 架构都会导致断网，但当前选择仍是 BLE。
- 需要的是单张 PPT 照片及时传输，不是已经实现的实时视频。实际照片传输时间需要硬件测试，不能承诺固定秒数。
- 用户在宿舍，不具备焊接和 3D 打印条件，手头有 Mac、数据线，计划使用现成眼镜架固定板子。
- 摄像头对准、距离、抖动、曝光和照片分辨率会影响 OCR；透视校正不能恢复原本没拍清的文字。

## 3. 硬件与当前天线问题

板子：Seeed Studio XIAO ESP32-S3 Sense。板子已经到手，不再是“等待到货”。用户照片中摄像头排线标有 OV3660。

这是一个小型开发板套件：下层主板负责程序运行、USB 和无线通信，上层 Sense 扩展板带摄像头、麦克风和 SD 卡相关硬件。摄像头已装在板上，不需要为基础拍照再买一个摄像头。

- ESP32-S3 支持 BLE，不支持 Bluetooth Classic。不能只通过换库就让这块板子支持经典蓝牙。
- 配套两条排针用于连接外部器件；当前使用板载摄像头、麦克风，无需焊排针。
- 配套黑色细线、扁平天线片和金属扣头是外置 Wi-Fi／蓝牙天线，不是 USB 线。
- USB-C 线需要支持数据传输，用于供电、烧录和调试。
- 电池供电、无焊便携供电方案以及最终眼镜固定方式尚未完成。
- SD 卡不是当前 BLE 传照片到 Mac 的必需品；尚未购买或验证 SD 存储方案。

### 当前机械安装阻碍

用户无法把配套天线扣头扣到主板插座上，已多次发近照。

位置已确认：在用户拍的侧面照片中，是下层主板靠边的金色圆形插座，位于上层白色长条连接器下方、银色金属罩旁边。不是上层白色长条接口。方向描述只适用于这些照片，板子旋转后左右会变化。

从照片不能确认接口是否变形、中心触点是否损坏或附件是否型号不匹配，不能断言用户操作错误，也不能断言硬件损坏。上层板很靠近插座，可能妨碍扣头或手指操作，但这只是可能原因。

此前已经给出的建议：

- 断开 USB 后安装，托稳主板，不压摄像头。
- 天线扣头凹面朝插座，线向板子外侧伸出，避免夹在两层板之间。
- Seeed 官方说明为一侧先就位，再轻压另一侧；不要硬推、旋拧、用钳子夹或螺丝刀强压。
- 若对准仍扣不上，停止加力，让卖家核对配套接口并提供安装帮助。

最终 BLE 使用应接好天线；不接时即使偶尔近距离连接也不能视为可靠。当前可先做 USB 烧录、串口调试和摄像头测试，不必被天线安装卡住。不要把“不需要天线做 USB 测试”理解为“不需要天线做正式蓝牙传输”。

硬件参考：[Seeed 官方入门与天线安装](https://wiki.seeedstudio.com/xiao_esp32s3_getting_started/#installation-of-antenna)。

### 拍照触发设想

初版考虑利用板子自带 BOOT 按键，程序识别短按后拍照；可加延时让手部动作结束、画面稳定。不是眼镜架本身自带按钮，也不是已经实现敲眼镜识别。敲击识别方案尚未实现。

也可由 Mac 写入 BLE 拍照命令触发。两种方式均须板端固件配合，目前没有经过实际验证。

## 4. Arduino 开发准备的历史状态

用户安装过 Arduino IDE，截图版本为 2.3.10；曾遇到 Arduino Account 登录 `access_denied` 和开发板包下载超时。

- 本地 IDE 写程序、通过 USB 烧录不要求登录 Arduino 账号。
- Mac 设置入口曾解释为菜单 Arduino IDE → Settings／Preferences，快捷键 Command + 逗号。
- 所需平台包是 `esp32 by Espressif Systems`，不是只面向 Arduino Nano ESP32 等板子的 `Arduino ESP32 Boards by Arduino`。
- 曾给出 Espressif 官方索引与中国镜像下载方案；不代表现在已经安装成功。
- 板型计划选择 `XIAO_ESP32S3`，摄像头需要适当启用 PSRAM，常见选项为 OPI PSRAM；具体选项应结合实际安装版本和官方样例确认。
- 先跑 Blink／串口测试，再跑摄像头样例，再接 BLE。
- BOOT 进入下载模式和程序运行时短按 BOOT 触发拍照是两回事。
- 用户尚未在本对话确认成功烧录、摄像头拍照或 BLE 连接。

参考：[Espressif Arduino ESP32 安装](https://docs.espressif.com/projects/arduino-esp32/en/latest/installing.html)、[Seeed 摄像头使用](https://wiki.seeedstudio.com/xiao_esp32s3_camera_usage/)。

## 5. 本地项目路径、环境和文件

项目根目录：`/Users/xingzhenerdemac/Desktop/workglass`

关键文件：

- `/Users/xingzhenerdemac/Desktop/workglass/src/workglass/capture_image.ts`：本地照片小包解析、拼接和 JPG 写入模块。
- `/Users/xingzhenerdemac/Desktop/workglass/tests/capture_image.test.ts`：模拟分包和保存测试。
- `/Users/xingzhenerdemac/Desktop/workglass/package.json`：Node 依赖和测试命令。
- `/Users/xingzhenerdemac/Desktop/workglass/tsconfig.json`：TypeScript 编译检查配置。
- `/Users/xingzhenerdemac/Desktop/workglass/README.md`：早期说明，部分文字已经过时。
- `/Users/xingzhenerdemac/Desktop/workglass/THIRD_PARTY_NOTICES.md`：OpenGlass MIT 许可及版权声明。
- `/Users/xingzhenerdemac/Desktop/workglass/pyproject.toml`：早期 Python 项目骨架配置，不是当前主接收程序。
- `/Users/xingzhenerdemac/Desktop/workglass/WORKGLASS_HANDOFF.md`：本文。

2026-10-12 本机实际 Node 版本：v24.15.0。项目设为 ES Modules（`type: module`），TypeScript 使用 NodeNext、ES2022、strict、noEmit，并包含源码和测试。当前 Node 可直接运行这些只涉及可擦除类型语法的 TypeScript 测试；不能推论所有旧 Node 都能这样运行。

package.json 当前保留 React、React 类型和 Web Bluetooth 类型依赖，但照片模块已经不依赖 React 或浏览器。保留这些是此前最小修改的结果，不代表已经有 React App。Python 配置列出 Pillow 和 Bleak 可选依赖，也不代表已实现 Python 接收层。

此前 npm 安装使用项目内 `.npm-cache`，避免全局缓存的权限问题。若再次安装，按需使用项目缓存，不要默认 sudo 或修改整个用户目录权限。

Git 注意：本次 `git rev-parse --show-toplevel` 返回 `/Users/xingzhenerdemac`，不是 workglass。当前目录没有独立项目仓库，Git 会继承上级的大范围仓库；不要对上级执行 `git add .`、提交、清理或回退。尚未创建独立仓库或 PR。

## 6. OpenGlass 调研及具体复用

上游仓库：[BasedHardware/OpenGlass](https://github.com/BasedHardware/OpenGlass)。此前调研中发现该项目不再持续支持，并提示转向 Omi；未来需要最新状态时重新核查。当前兼容目标是旧 OpenGlass 的照片协议，不是默认改用 Omi 协议。

来源代码：

- [sources/app/DeviceView.tsx](https://github.com/BasedHardware/OpenGlass/blob/main/sources/app/DeviceView.tsx)：`usePhotos`、内部 `onChunk` 和照片通知解析。此前核查位置约第 9–71 行；main 分支行号会变化，优先按函数名查找。
- [sources/modules/useDevice.ts](https://github.com/BasedHardware/OpenGlass/blob/main/sources/modules/useDevice.ts)：浏览器 Web Bluetooth 扫描连接，未直接作为本地 Mac 蓝牙层复用。
- [firmware/firmware.ino](https://github.com/BasedHardware/OpenGlass/blob/main/firmware/firmware.ino)：搜索 `Push photo data to BLE`、`handlePhotoControl`，查看 JPEG 发送与控制命令。

实际复用并改编的是：两字节序号解析、等待 0 号首包、连续编号检查、追加 JPEG 字节、独立结束包触发完成，以及 Base64 帮助函数的用途。已将网页/React 环境改成普通 Node / TypeScript 接收器。

没有复用或没有实现的是：完整 React 页面、浏览器设备选择、Web Bluetooth 订阅、原网页照片状态更新和显示、自动旋转图片、真实 Mac 蓝牙连接、完整上游固件烧录。项目中没有完整 OpenGlass 本地副本；引用的是上面的远程仓库，不能虚构本地克隆路径。

OpenGlass 使用 MIT 许可，项目已经有 THIRD_PARTY_NOTICES.md，后续保留声明。

## 7. 当前兼容的 BLE 照片协议

这是应用层约定，不是蓝牙自动提供的 JPG 文件传输。BLE 系统负责通信和事件，应用仍需定义包格式、组装照片并保存。

- 主服务 UUID：`19b10000-e8f2-537e-4f6c-d104768a1214`
- 照片数据特征 UUID：`19b10005-e8f2-537e-4f6c-d104768a1214`
- 拍照控制特征 UUID：`19b10006-e8f2-537e-4f6c-d104768a1214`
- 普通包：前 2 字节是小端序编号，从 0 开始，后面是 JPEG 原始字节。
- 原固件每个普通包最多放 200 字节照片内容，加上包头最多 202 字节。真实使用需要有效协商相应传输大小，不能假定任意 BLE 链路默认都能发送这么大的通知。
- 独立的两个字节 `FF FF` 为结束包。它不是 JPG 文件内部的结束标记；JPEG 文件本身的结尾通常是 `FF D9`。
- 单拍控制值：`FF`，原固件以有符号 -1 解释。
- 停止自动拍摄：`00`。
- 原网页写入 `05` 是每 5 秒拍摄，不是单拍命令。

原协议没有总长度、照片 ID、CRC 或应用层重传。此前“先发送照片大小、编号、分块总数”的表述是可能的扩展设想，不是原版已有机制。

没有统一保证的照片传输秒数。分辨率、JPEG 压缩、包长、连接参数、发送间隔、信号和是否同时传音频都会影响速度。原固件有发送间隔，课堂 PPT 所需清晰度和延迟必须实测后调整。

## 8. 当前 capture_image.ts 的实际行为

当前为 `.ts`，不是 Python，也不是含 JSX 的 `.tsx`。用户最初把 TypeScript 放进 Python 文件引发语言和 import 报错，之后改正后缀并完成本地化。不要再把 TS 源码贴入 Python 模块。

实际导出三个函数：

### toBase64(src)

接收 Uint8Array，用 Node Buffer 转成 Base64 字符串。它不写文件，且保存 JPG 不需要先 Base64。

旧 README 仍说“两个 Base64 帮助函数继续保留”，但当前源码已经没有 `toBase64Image`。新对话以源码为准；本次交接未修改 README 或用户源码。

### createPhotoReceiver()

创建一次接收状态，返回 `{ receivePacket, reset }` 这个对象。返回的是两个可调用方法，不是照片数组，也不会自行连接蓝牙。

内部状态：`previousChunk` 初值 -1，表示等待首包；`buffer` 是当前照片已经收到的 JPEG 字节。

- `receivePacket(packet)` 接收包含包头的一个 Uint8Array。
- 包长度小于 2，或非结束包仅有编号没有载荷：清空状态，返回 null。
- 等待首包时只接受编号 0，忽略其他编号和空闲时的结束包。
- 接收中要求下一编号为前一编号加 1，否则放弃当前照片并 reset。
- 普通包去掉两字节包头后追加到 buffer，返回 null。
- 收到独立 `FF FF` 后保留当前 buffer，清空接收状态，返回这一张照片的 Uint8Array。
- `reset()` 由外部在断线、取消等情况调用，清除未完成照片。

必须为同一照片流持续使用同一个接收器；不能每收到一个包都重新创建，否则会丢失拼接状态。多设备应隔离接收状态。

`Uint8Array` 是字节数组；JPEG 是这些字节所采用的图片编码。把正确 JPEG 原始字节保存即可，不需要额外“转成 JPEG”。`Uint8Array[]` 则是多个字节数组组成的列表，不能只凭这个类型认定每个元素是完整照片；本项目当前完成输出是单张 Uint8Array。

### saveJpeg(path, photo)

通过 Node `writeFile` 把字节写到调用者给出的文件路径，返回 Promise<void>；等待成功表示写入完成，不返回照片内容。

- 使用 `flag: 'wx'`，文件已存在则 EEXIST，不覆盖。
- 父目录必须已经存在，函数不会自动创建目录。
- 接收器不自动调用它，当前也没有自动命名或固定保存目录。
- 收到完整字节后，可以直接送给图片处理模块，也可以保存后按路径处理。
- 当前使用 Node 文件 API，不能直接在浏览器或纯 Swift 环境运行；未来若换技术栈，要明确桥接或移植边界。

## 9. 已完成的验收和仍有的限制

2026-10-12 在项目目录重新运行：

```sh
npm run typecheck
npm test
```

结果：类型检查通过；5 项测试全部通过，0 失败。

测试文件使用一张真实编码的 8×8 JPEG fixture，模拟每 200 字节分包，并验证：

1. 还原后写入本地 JPG，原始字节及 SHA-256 与输入一致；重复保存同名文件被拒绝。
2. 连续两张照片独立，后一张不会清空或改写前一张。
3. 跳过中间包引起编号不连续时，丢弃当前照片，下一张可正常接收。该测试名称提到乱序，但具体用例主要覆盖缺包造成的序号跳跃，尚未独立覆盖所有乱序／重复组合。
4. 短包、空载荷和显式 reset 后不输出未完成照片，并能接收下一张。
5. Base64 转换保留原始字节。

测试照片保存于临时目录并在测试结束后清理，不是已经采集到的板端照片。此前 fixture 已用 Pillow 确认可解码；当前模块本身没有 JPEG 解码校验。小图片模拟成功也不等于高分辨率照片性能达标。

尚未实现或不能保证的部分：

- 真实 BLE 扫描、连接、订阅、写拍照命令、蓝牙权限、重连和断线事件处理。
- 完整 Mac App、UI、App 打包以及蓝牙与接收函数之间的接线代码。
- 自动超时计时器；现在只是提供 reset 给未来外部调用。
- 最大照片长度限制、自动保存队列和存储管理。
- JPEG 解码校验、总长度、CRC、确认与重传。
- 最后一个数据包丢失但结束包仍到达时，当前序号检查可能发现不了，会输出截断内容。不要把收到结束包视为严格完整性保证。
- 当前每次拼接都会复制整个累计数组，高分辨率／大量包时存在反复分配开销；未来可收集分块、最后一次性合并，但尚未修改。
- 接收中出现新 0 号包，会因序号不连续 reset，同时丢掉这个 0 号包；不会自动将它当作新照片首包。需要外部 reset 后再从新首包接收，或以后专门改恢复规则。
- 没有实际固件上传、BLE 照片实测、PPT OCR 或录音验收。

## 10. 未来本地 App 的蓝牙接入边界

`photoCharacteristic` 在旧代码中表示 BLE 照片数据“特征”对象，相当于通过服务发现拿到的照片通信入口，不是照片或文件本身。它订阅通知后，每个通知带来一个字节小包。

未来蓝牙层应负责：扫描对应设备 → 连接 → 发现服务与数据/控制特征 → 订阅照片通知 → 转成 Uint8Array 交给同一个 receiver → 返回非 null 时处理/保存照片 → 断线或取消时 reset。

不是等待 macOS 蓝牙自动把 JPG 放进下载目录，也不是监听 Finder 自动出现的文件。我们的应用必须订阅自定义 BLE 特征，并按协议自己组装。

技术方案还没定：

- 继续 Node／TypeScript：需选可用的本地 BLE 接入层及未来 App 宿主；现有模块可以保留。
- Swift 原生 Mac App：可用 CoreBluetooth，但现有 Node 模块不能不加桥接直接调用，需要移植接收逻辑或单独进程通信。
- Python Bleak：曾规划作为本地 BLE 接收路线，但尚未实现。采用它要明确与当前 TypeScript 模块如何集成，避免重复实现造成两套状态源。

参考：[BleakClient 官方文档](https://bleak.readthedocs.io/en/latest/api/client.html)。这些只是选择，不是已确认的新架构。

## 11. PPT 自动框选、扫描与拉直的想法

还没有编写或验证图片处理模块，也没有安装状态已确认的 OpenCV 方案。

计划：保留原照片 → 检测候选四边形 → 选择投影/PPT 区域 → 按一致顺序排列四角 → 透视变换 → 输出裁切拉正图 → 另做适合 OCR 的轻度增强 → OCR。

- 不能简单只挑最大矩形，教室里黑板、窗户、屏幕边框可能误识别。
- 需要人工选四个角的兜底；建议先完成手选四角的拉直，再加自动框选。
- PPT 可能为 16:9、4:3 或其他比例，不要一律强制 16:9；侧拍得到的四边形表观比例也不等于原图比例。
- 保留彩色校正图，OCR 增强版单独生成；不要直接强二值化破坏彩色图表。
- 缺失、遮挡、过曝和模糊的信息不能靠透视变换凭空恢复。
- 曾建议独立 Python OpenCV 处理模块由 TypeScript 调用，但这仍是建议，不是用户已确定的最终语言架构。
- 也提到 Mac 原生 Vision 的矩形检测作为另一条路线，未实施。

可参考的官方代码：

- [OpenCV samples/python/squares.py](https://github.com/opencv/opencv/blob/4.x/samples/python/squares.py)：`find_squares`、`angle_cos`，包含模糊、通道/阈值遍历、Canny、轮廓、approxPolyDP、凸四边形筛选。
- 该样例用近 90° 角度筛选方形，严格照搬会拒绝侧拍梯形；做 PPT 检测应调整条件并增加候选评分，而不是只改文件后缀。
- [OpenCV 透视变换教程](https://docs.opencv.org/4.x/da/d6e/tutorial_py_geometric_transformations.html)：`getPerspectiveTransform` 与 `warpPerspective`。示例写死的坐标和输出尺寸要替换为实际四角和目标尺寸，并保持点的对应顺序。
- [OpenCV 轮廓特征教程](https://docs.opencv.org/4.x/dd/d49/tutorial_py_contour_features.html)。

上述样例是 Python，不应直接粘贴到 TypeScript 文件。当前尚无 `scan_ppt.py` 或对应图片处理源码。

## 12. 录音与实时性

Sense 板有麦克风，硬件可支持音频采集；但没有录音固件、音频分包协议、Mac 音频接收或转写代码。照片和音频同时传输会竞争无线带宽和板端资源，要在照片链路稳定后单独设计和实测。

不能把“有麦克风”当成“当前程序已经支持录音”，也不要把单拍 BLE 方案描述成已实现实时视频。

## 13. 推荐下一步顺序（尚未执行）

1. 确认 Arduino 的 Espressif 板包、板型和 USB 端口，先成功烧录 Blink／串口测试。
2. 用 USB 调试摄像头，验证真实 JPEG 能拍出且清晰度够用；此阶段不依赖天线或 BLE。
3. 天线问题由卖家确认并解决，不强行安装。
4. 决定 Mac 本地 BLE 与 App 技术方案；在保留已有拼接逻辑的前提下接入通知事件。
5. 板端提供与第 7 节一致的 BLE 照片协议，先打通单拍和一张真实 JPG，再测连续拍照、缺包、断线和延迟。
6. 依据真实 PPT 分辨率和性能需求，逐步补超时、大小限制、效率优化与协议完整性校验；修改协议需两端同步。
7. 在获得真实课堂样片后，完成手动四角校正，再自动 PPT 检测、OCR 和内容整理。
8. 最后考虑电池、固定到眼镜架、录音和更完整 App 界面。

当前一句话状态：**板子已到，天线暂时扣不上；本地 TypeScript 模拟小包拼接与 JPG 保存已完成且 5 项测试通过，真实蓝牙、板端拍照链路和 PPT 处理尚未完成。**

## 14. 可直接发给新对话的开场

> 请先读取 `/Users/xingzhenerdemac/Desktop/workglass/WORKGLASS_HANDOFF.md` 和现有代码，按当前文件而非旧描述继续。我要做 BLE 拍 PPT 并由 Mac 本地 App 处理的眼镜。我是初学者，偏好逐步解释与最小修改，不要未经要求重构、换架构或自动实施全部待办。目前板子已到，但天线扣不上；小包还原 JPG 的本地模拟测试已通过，接下来我会指定具体想做的步骤。
