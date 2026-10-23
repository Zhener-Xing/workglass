// XIAO ESP32S3 Sense：D1短按拍照，空闲保持BLE连接并省电。
// D1长按手动休眠，手动休眠须长按唤醒；B仅支持清醒时短按拍照。
// 板型 XIAO_ESP32S3；PSRAM 选 OPI PSRAM；USB CDC On Boot 选 Enabled。
#include "esp_camera.h"
#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLE2902.h>
#include <atomic>
#include "esp_sleep.h"
#include "esp_heap_caps.h"
#include "esp_timer.h"
#include "driver/rtc_io.h"
#include "esp_rom_gpio.h"
#include "soc/gpio_sig_map.h"
#include "button_gesture.h"
#include "power_policy.h"
#include "activity_power.h"
#include "esp_bt.h"
#if defined(CONFIG_NIMBLE_ENABLED)
#include "nimble/nimble_port.h"
#include "host/ble_hs_mbuf.h"
#endif

constexpr char FIRMWARE_VERSION[] = "2026-10-20-fast-capture-1";

constexpr char SERVICE_UUID[] = "19b10000-e8f2-537e-4f6c-d104768a1214";
constexpr char PHOTO_UUID[] = "19b10005-e8f2-537e-4f6c-d104768a1214";
constexpr char CONTROL_UUID[] = "19b10006-e8f2-537e-4f6c-d104768a1214";
constexpr uint8_t BUTTON_PIN = D1; // 外接常开自复位按钮：一端 D1(GPIO2)，另一端 GND。
constexpr uint8_t BOOT_BUTTON_PIN = 0; // B 是 GPIO0；只作短按拍照，避免唤醒时进入下载模式。
constexpr uint32_t DEBOUNCE_MS = 35;
constexpr uint32_t LONG_PRESS_MS = 2000;
constexpr uint32_t AUTO_SLEEP_MS = 10000;
constexpr bool KEEP_BLE_CONNECTED = true; // false 可恢复原来的空闲10秒深度休眠。
constexpr uint32_t CONNECT_TIMEOUT_MS = 30000;
constexpr uint32_t IDLE_CPU_MHZ = 80;
constexpr uint32_t ACTIVE_CPU_MHZ = 240;
constexpr uint8_t CAMERA_XCLK_PIN = 10;
constexpr int OV3660_SYSTEM_CTRL0 = 0x3008;
constexpr int OV3660_POWER_DOWN = 0x40; // 数据手册：SYSTEM_CTRL0 bit6 是软件待机。
constexpr uint8_t CAMERA_WARMUP_FRAMES = 3; // 用新帧稳定曝光，不再额外固定等待300ms。
constexpr bool FLIP_VERTICAL = true;       // 相对驱动默认方向修正上下倒置。
constexpr bool MIRROR_HORIZONTAL = false;  // 保留默认左右方向，避免文字被镜像。
constexpr int JPEG_QUALITY = 6;            // 比原来的 10 少压缩；照片大小和传输时间会增加。
constexpr int EXPOSURE_LEVEL = -2.5;         // 进一步降低自动曝光目标，减少明亮屏幕过曝。
constexpr uint32_t PACKET_INTERVAL_MS = 0; // 只在队列满时等待；成功入队后让出任务，不固定限速。
constexpr uint32_t SEND_TIMEOUT_MS = 90000;
constexpr size_t MAX_PHOTO_BYTES = 512 * 1024;

BLEServer* bleServer = nullptr;
BLECharacteristic* photoCharacteristic = nullptr;
#if defined(CONFIG_BLUEDROID_ENABLED)
BLE2902* photoSubscription = nullptr;
#endif
std::atomic<bool> subscribed{false};
std::atomic<bool> connected{false};
std::atomic<bool> restartAdvertising{false};
std::atomic<bool> captureRequested{false};
std::atomic<bool> busy{false};
std::atomic<bool> notificationAccepted{false};
std::atomic<int> notificationStatus{0};
std::atomic<uint32_t> notificationCode{0};
std::atomic<int64_t> captureRequestedAtUs{0};
std::atomic<uint16_t> connectionId{0};
std::atomic<uint32_t> connectionGeneration{0};
bool cameraReady = false;
bool systemReady = false;
bool bluetoothReady = false;
std::atomic<bool> sleepRequested{false};
std::atomic<bool> photoButtonReleased{true};
std::atomic<bool> allButtonsReleased{true};
std::atomic<bool> buttonActivity{false};
RTC_DATA_ATTR SleepMode savedSleepMode = SleepMode::Manual;
PowerPolicy powerPolicy(AUTO_SLEEP_MS, CONNECT_TIMEOUT_MS);
TaskHandle_t buttonTaskHandle = nullptr;
ButtonGesture photoButton(DEBOUNCE_MS, LONG_PRESS_MS);
ButtonGesture bootButton(DEBOUNCE_MS, LONG_PRESS_MS);
ActivityPower activityPower;

void pollButtons(bool allowCapture);
void enterDeepSleep(SleepMode mode);

void buttonTask(void*) {
  // 独立于相机取帧/蓝牙发送，避免阻塞几秒时漏掉长按；此任务不访问相机。
  for (;;) {
    pollButtons(!busy.load());
    vTaskDelay(pdMS_TO_TICKS(10));
  }
}

void setCpuSpeed(uint32_t mhz) {
  if (!setCpuFrequencyMhz(mhz)) Serial.printf("CPU frequency change to %u MHz failed.\n", mhz);
}

void configureIdlePower() {
  bool allowLightSleep = false;
#if CONFIG_PM_ENABLE && CONFIG_FREERTOS_USE_TICKLESS_IDLE && CONFIG_BT_CTRL_MODEM_SLEEP && CONFIG_BT_CTRL_MAIN_XTAL_PU_DURING_LIGHT_SLEEP
  // 必须使用带这些配置的SDK；不能用普通 esp_light_sleep_start() 保持BLE连接。
  esp_err_t radioError = esp_bt_sleep_enable();
  allowLightSleep = radioError == ESP_OK;
  if (radioError != ESP_OK) Serial.printf("BLE modem sleep unavailable: %s\n", esp_err_to_name(radioError));
#endif
  esp_err_t error = activityPower.begin(allowLightSleep);
  if (error == ESP_OK) {
    Serial.println(allowLightSleep
                       ? "Idle power: automatic light sleep + BLE modem sleep enabled; BLE stays connected."
                       : "Idle power: dynamic CPU scaling enabled; automatic light sleep unavailable.");
  } else {
    Serial.printf("Idle power: PM unavailable (%s); using camera standby + 80MHz CPU.\n", esp_err_to_name(error));
    setCpuSpeed(IDLE_CPU_MHZ);
  }
}

bool beginActivePower() {
  if (!activityPower.enabled()) {
    setCpuSpeed(ACTIVE_CPU_MHZ);
    return true;
  }
  esp_err_t error = activityPower.acquire();
  if (error == ESP_OK) return true;
  // 获取第二把锁失败时也尝试清理，不能让下一次拍照一直锁住。
  activityPower.release();
  Serial.printf("Cannot protect camera from automatic sleep: %s\n", esp_err_to_name(error));
  return false;
}

void endActivePower() {
  if (activityPower.enabled()) {
    esp_err_t error = activityPower.release();
    if (error != ESP_OK) Serial.printf("Power lock release failed: %s\n", esp_err_to_name(error));
  } else {
    setCpuSpeed(IDLE_CPU_MHZ);
  }
}

void stopCamera() {
  if (cameraReady) {
    sensor_t* sensor = esp_camera_sensor_get();
    // 先让传感器待机，再销毁驱动；只 deinit 不等于让摄像头停止耗电。
    if (!sensor || sensor->id.PID != OV3660_PID ||
        sensor->set_reg(sensor, OV3660_SYSTEM_CTRL0, OV3660_POWER_DOWN,
                        OV3660_POWER_DOWN) != 0) {
      Serial.println("Camera standby failed; power saving is not guaranteed.");
    }
    esp_err_t error = esp_camera_deinit();
    if (error != ESP_OK) Serial.printf("Camera deinit failed: 0x%x\n", error);
    cameraReady = false;
  }
  // ESP32-S3 的 XCLK 由 LCD_CAM 输出，deinit 后把 GPIO10 切回普通输出低电平。
  esp_rom_gpio_connect_out_signal(CAMERA_XCLK_PIN, SIG_GPIO_OUT_IDX, false, false);
  pinMode(CAMERA_XCLK_PIN, OUTPUT);
  digitalWrite(CAMERA_XCLK_PIN, LOW);
}

// 回调由蓝牙任务调用：只更新状态，拍照和发送在 loop 中完成。
class ConnectionCallbacks : public BLEServerCallbacks {
#if defined(CONFIG_BLUEDROID_ENABLED)
  void onConnect(BLEServer* server, esp_ble_gatts_cb_param_t* param) override {
    connectionId.store(param->connect.conn_id);
    server->updateConnParams(param->connect.remote_bda, 24, 24, 0, 400);
#else
  void onConnect(BLEServer* server, ble_gap_conn_desc* desc) override {
    connectionId.store(desc->conn_handle);
    server->updateConnParams(desc->conn_handle, 24, 24, 0, 400); // 空闲用30ms间隔省电。
    int dataError = ble_gap_set_data_len(desc->conn_handle, 251, 2120);
    int phyError = ble_gap_set_prefered_le_phy(desc->conn_handle, BLE_GAP_LE_PHY_2M_MASK,
                                              BLE_GAP_LE_PHY_2M_MASK, 0);
    Serial.printf("BLE fast link requests: DLE=%d, PHY2M=%d\n", dataError, phyError);
#endif
    connectionGeneration.fetch_add(1);
    // 保留按键/唤醒请求，交给主循环等待订阅；连接事件不取消拍照。
    subscribed.store(false);
#if defined(CONFIG_BLUEDROID_ENABLED)
    photoSubscription->setNotifications(false);
#endif
    connected.store(true);
  }
  void onDisconnect(BLEServer*) override {
    connected.store(false);
    connectionGeneration.fetch_add(1);
    subscribed.store(false);
#if defined(CONFIG_BLUEDROID_ENABLED)
    photoSubscription->setNotifications(false);
#endif
    restartAdvertising.store(true);
  }
#if defined(CONFIG_NIMBLE_ENABLED)
  void onConnParamsUpdate(uint16_t handle, uint16_t interval, uint16_t latency,
                          uint16_t timeout, uint8_t status) override {
    Serial.printf("BLE interval updated: %u x1.25ms, status=%u\n", interval, status);
  }
#endif
};

class PhotoCallbacks : public BLECharacteristicCallbacks {
#if defined(CONFIG_NIMBLE_ENABLED)
  void onSubscribe(BLECharacteristic*, ble_gap_conn_desc* desc, uint16_t value) override {
    if (desc->conn_handle == connectionId.load()) subscribed.store((value & 1) != 0);
  }
#endif
  void onStatus(BLECharacteristic*, Status status, uint32_t code) override {
    // 只表示本地蓝牙栈接受了小包，不是电脑保存确认。
    notificationAccepted.store(status == SUCCESS_NOTIFY);
    notificationStatus.store(status);
    notificationCode.store(code);
  }
};

class ControlCallbacks : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic* characteristic) override {
    String value = characteristic->getValue();
    if (value.length() == 1 && static_cast<uint8_t>(value[0]) == 0xff &&
        connected.load() && !busy.load()) {
      captureRequestedAtUs.store(esp_timer_get_time());
      captureRequested.store(true); // 兼容 Mac 发来的单拍命令 FF。
    }
  }
};

bool initCamera() {
  if (!psramFound()) {
    Serial.println("PSRAM not found. Select Tools > PSRAM > OPI PSRAM.");
    return false;
  }
  camera_config_t config = {};
  // XIAO ESP32S3 Sense 的固定接线，适用于配套 OV3660 摄像头。
  config.pin_pwdn = -1;
  config.pin_reset = -1;
  config.pin_xclk = CAMERA_XCLK_PIN;
  config.pin_sccb_sda = 40;
  config.pin_sccb_scl = 39;
  config.pin_d0 = 15;
  config.pin_d1 = 17;
  config.pin_d2 = 18;
  config.pin_d3 = 16;
  config.pin_d4 = 14;
  config.pin_d5 = 12;
  config.pin_d6 = 11;
  config.pin_d7 = 48;
  config.pin_vsync = 38;
  config.pin_href = 47;
  config.pin_pclk = 13;
  config.xclk_freq_hz = 20000000;
  config.ledc_timer = LEDC_TIMER_0;
  config.ledc_channel = LEDC_CHANNEL_0;
  config.pixel_format = PIXFORMAT_JPEG;
  config.frame_size = FRAMESIZE_QXGA; // OV3660：2048×1536，拍文字比测试用 VGA 保留更多细节。
  config.jpeg_quality = JPEG_QUALITY; // 数值越小质量越高，文件通常也越大。
  config.fb_location = CAMERA_FB_IN_PSRAM;
  config.fb_count = 1; // 只在拍照期间采集，避免双缓冲持续采集。
  config.grab_mode = CAMERA_GRAB_WHEN_EMPTY;
  esp_err_t error = esp_camera_init(&config);
  if (error != ESP_OK) {
    Serial.printf("Camera init failed: 0x%x. Check camera connector.\n", error);
    return false;
  }
  sensor_t* sensor = esp_camera_sensor_get();
  if (!sensor) {
    Serial.println("Camera sensor unavailable.");
    esp_camera_deinit();
    return false;
  }
  cameraReady = true;
  if (sensor->id.PID != OV3660_PID) {
    Serial.println("This standby implementation requires the fitted OV3660 camera.");
    stopCamera();
    return false;
  }
  // 两个方向分别控制。实拍确认：需要上下反转，但不需要再左右镜像。
  int vertical = sensor->status.vflip ^ static_cast<int>(FLIP_VERTICAL);
  int horizontal = sensor->status.hmirror ^ static_cast<int>(MIRROR_HORIZONTAL);
  if (sensor->set_vflip(sensor, vertical) != 0 ||
      sensor->set_hmirror(sensor, horizontal) != 0) {
    Serial.println("Camera orientation settings failed.");
    stopCamera();
    return false;
  }
  if (sensor->set_ae_level(sensor, EXPOSURE_LEVEL) != 0) {
    Serial.println("Camera exposure settings failed.");
    stopCamera();
    return false;
  }
  Serial.printf("Camera configured: 2048x1536, JPEG quality %d, flipV=%d, mirrorH=%d, exposure=%d\n",
                JPEG_QUALITY, FLIP_VERTICAL, MIRROR_HORIZONTAL, EXPOSURE_LEVEL);
  return true;
}

void initBluetooth() {
  BLEDevice::init("WorkGlass");
  BLEDevice::setMTU(247); // 本地上限；发送时仍读取实际协商的 MTU。
  bleServer = BLEDevice::createServer();
  bleServer->setCallbacks(new ConnectionCallbacks());
  BLEService* service = bleServer->createService(SERVICE_UUID);
  photoCharacteristic = service->createCharacteristic(
    PHOTO_UUID, BLECharacteristic::PROPERTY_NOTIFY);
#if defined(CONFIG_BLUEDROID_ENABLED)
  photoSubscription = new BLE2902();
  photoCharacteristic->addDescriptor(photoSubscription);
#endif // NimBLE 自动提供通知订阅描述符。
  photoCharacteristic->setCallbacks(new PhotoCallbacks());
  BLECharacteristic* control = service->createCharacteristic(
    CONTROL_UUID, BLECharacteristic::PROPERTY_WRITE);
  control->setCallbacks(new ControlCallbacks());
  service->start();
  BLEAdvertising* advertising = BLEDevice::getAdvertising();
  advertising->addServiceUUID(SERVICE_UUID);
  advertising->setScanResponse(true);
  advertising->start();
  bluetoothReady = true;
}

bool canSend(uint32_t generation) {
  if (sleepRequested.load()) return false;
#if defined(CONFIG_BLUEDROID_ENABLED)
  subscribed.store(photoSubscription->getNotifications());
#endif
  return connected.load() && connectionGeneration.load() == generation &&
         subscribed.load();
}

bool sendPacket(const uint8_t* packet, size_t length, uint32_t generation) {
  uint32_t started = millis();
  while (canSend(generation)) {
#if defined(CONFIG_NIMBLE_ENABLED)
    // Read the synchronous enqueue result. onStatus also reports asynchronous
    // completions of older packets, so it cannot safely decide whether to retry.
    os_mbuf* buffer = ble_hs_mbuf_from_flat(packet, length);
    int error = buffer ? ble_gatts_notify_custom(connectionId.load(),
                                                 photoCharacteristic->getHandle(), buffer)
                       : BLE_HS_ENOMEM;
    if (error == 0) {
      delay(PACKET_INTERVAL_MS);
      return canSend(generation);
    }
    if ((error != BLE_HS_ENOMEM && error != BLE_HS_EBUSY) || millis() - started >= 250) {
      Serial.printf("Notify enqueue failed: %d\n", error);
      return false;
    }
#else
    photoCharacteristic->setValue(packet, length);
    notificationAccepted.store(false);
    notificationStatus.store(-1);
    photoCharacteristic->notify();
    if (notificationAccepted.load()) {
      delay(PACKET_INTERVAL_MS);
      return canSend(generation);
    }
    // 本地栈明确拒绝的小包尚未入队，才能重试；已接受的小包绝不重复发。
    if (notificationStatus.load() != BLECharacteristicCallbacks::ERROR_GATT ||
        millis() - started >= 250) {
      Serial.printf("Notify failed: status=%d, code=%lu\n", notificationStatus.load(),
                    (unsigned long)notificationCode.load());
      return false;
    }
#endif
    delay(2);
  }
  return false;
}

bool sendPhoto(const uint8_t* photo, size_t length, uint32_t generation) {
  uint16_t mtu = bleServer->getPeerMTU(connectionId.load());
  if (mtu < 23 || !canSend(generation)) return false;
  // ATT 通知占 3 字节，本项目的编号占 2 字节。
  size_t payloadSize = min(static_cast<size_t>(242), static_cast<size_t>(mtu - 5));
  uint32_t packetCount = (length + payloadSize - 1) / payloadSize;
  if (packetCount > 65535) return false; // FFFF 留给结束包。
  Serial.printf("Sending %u bytes, MTU %u, payload %u\n",
                (unsigned)length, mtu, (unsigned)payloadSize);
#if defined(CONFIG_NIMBLE_ENABLED)
  uint8_t txPhy = 0, rxPhy = 0;
  ble_gap_read_le_phy(connectionId.load(), &txPhy, &rxPhy);
  ble_gap_conn_desc description = {};
  ble_gap_conn_find(connectionId.load(), &description);
  Serial.printf("BLE link: interval=%u x1.25ms, txPHY=%u, rxPHY=%u\n",
                description.conn_itvl, txPhy, rxPhy);
#endif
  uint8_t packet[244];
  uint16_t packetId = 0;
  uint32_t started = millis();
  for (size_t offset = 0; offset < length; offset += payloadSize) {
    if (millis() - started > SEND_TIMEOUT_MS) return false;
    size_t count = min(payloadSize, length - offset);
    packet[0] = packetId & 0xff;
    packet[1] = packetId >> 8;
    memcpy(packet + 2, photo + offset, count);
    if (!sendPacket(packet, count + 2, generation)) return false;
    ++packetId;
  }
  const uint8_t endPacket[] = {0xff, 0xff};
  return sendPacket(endPacket, sizeof(endPacket), generation);
}

void takeAndSendPhoto() {
  if (!systemReady || sleepRequested || busy.exchange(true)) return;
  uint32_t generation = connectionGeneration.load();
  if (!beginActivePower()) {
    busy.store(false);
    powerPolicy.photoFinished(millis());
    return;
  }
  digitalWrite(LED_BUILTIN, LOW); // 点亮表示正在拍摄/发送。
#if defined(CONFIG_NIMBLE_ENABLED)
  if (connected.load()) bleServer->updateConnParams(connectionId.load(), 12, 12, 0, 400);
#endif
  uint32_t started = millis();
  int64_t requestedUs = captureRequestedAtUs.load();
  if (requestedUs == 0) requestedUs = esp_timer_get_time();
  uint8_t* photo = nullptr;
  size_t photoLength = 0;
  bool success = false;
  if (!sleepRequested.load() && initCamera()) {
    // 先拍下当前场景，再等蓝牙；重连不会把按键时的照片换成数秒后的场景。
    bool warmedUp = !sleepRequested.load();
    for (uint8_t i = 0; i < CAMERA_WARMUP_FRAMES; ++i) {
      if (sleepRequested.load()) { warmedUp = false; break; }
      camera_fb_t* oldFrame = esp_camera_fb_get();
      if (!oldFrame) { warmedUp = false; break; }
      esp_camera_fb_return(oldFrame);
    }
    camera_fb_t* frame = warmedUp && !sleepRequested.load() ? esp_camera_fb_get() : nullptr;
    int64_t frameUs = frame ? static_cast<int64_t>(frame->timestamp.tv_sec) * 1000000 +
                                 frame->timestamp.tv_usec : 0;
    if (!sleepRequested.load() && frame && frame->format == PIXFORMAT_JPEG && frame->len > 0 &&
        frame->len <= MAX_PHOTO_BYTES && frameUs >= requestedUs) {
      // 复制到独立 PSRAM，归还相机缓冲后即可待机，BLE 发送期间不再采集。
      photo = static_cast<uint8_t*>(heap_caps_malloc(frame->len, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT));
      if (photo) {
        photoLength = frame->len;
        memcpy(photo, frame->buf, photoLength);
        Serial.printf("Captured %ux%u, %u bytes\n", (unsigned)frame->width,
                      (unsigned)frame->height, (unsigned)frame->len);
        Serial.printf("Capture timing: request_to_frame=%lu ms, ready=%lu ms\n",
                      (unsigned long)((frameUs - requestedUs) / 1000),
                      (unsigned long)(millis() - started));
      } else {
        Serial.println("Not enough PSRAM for photo copy.");
      }
    } else if (!sleepRequested.load()) {
      Serial.println("Capture failed, wrong format, or photo too large.");
    }
    if (frame) esp_camera_fb_return(frame); // 必须在销毁驱动之前归还。
  } else if (!sleepRequested.load()) {
    Serial.println("Camera restart failed; try again or reset the board.");
  }
  stopCamera();
  endActivePower(); // 等待重连时相机已待机，CPU也返回省电状态。
  bool sendingPower = false;
  if (photo) {
    uint32_t waitStarted = millis();
    while (!sleepRequested.load()) {
      generation = connectionGeneration.load();
      if (canSend(generation)) break;
      if (millis() - waitStarted >= CONNECT_TIMEOUT_MS) break;
      delay(10);
    }
    if (canSend(generation) && beginActivePower()) {
      sendingPower = true;
      uint32_t sendStarted = millis();
      success = sendPhoto(photo, photoLength, generation);
      Serial.printf("Transport timing: %lu ms\n", (unsigned long)(millis() - sendStarted));
    }
  }
  heap_caps_free(photo);
  if (sleepRequested.load()) {
    Serial.println("Photo interrupted by sleep request; stopping BLE next.");
  } else if (success) {
    Serial.printf("Photo queued to BLE in %lu ms. Check Mac for save result.\n",
                  (unsigned long)(millis() - started));
  } else {
    Serial.println("Photo aborted. Reconnecting so Mac discards partial data.");
    // 不发结束包；断开连接让电脑清理半张照片。
    if (connected.load() && connectionGeneration.load() == generation) {
      bleServer->disconnect(connectionId.load());
    }
  }
  digitalWrite(LED_BUILTIN, HIGH);
  captureRequested.store(false);
  busy.store(false);
#if defined(CONFIG_NIMBLE_ENABLED)
  if (connected.load()) bleServer->updateConnParams(connectionId.load(), 24, 24, 0, 400);
#endif
  if (sendingPower) endActivePower();
  powerPolicy.photoFinished(millis());
}

void setup() {
  Serial.begin(115200); // 不等待串口窗口，普通 USB 电源供电也能运行。
  pinMode(LED_BUILTIN, OUTPUT);
  digitalWrite(LED_BUILTIN, HIGH);
  rtc_gpio_deinit(static_cast<gpio_num_t>(BUTTON_PIN)); // 深度休眠唤醒后恢复普通 GPIO。
  pinMode(BUTTON_PIN, INPUT_PULLUP);
  pinMode(BOOT_BUTTON_PIN, INPUT_PULLUP);
  Serial.printf("WorkGlass firmware %s; wake=%d; D1(GPIO%u)=%d, B=%d\n",
                FIRMWARE_VERSION, (int)esp_sleep_get_wakeup_cause(), BUTTON_PIN,
                digitalRead(BUTTON_PIN), digitalRead(BOOT_BUTTON_PIN));
  stopCamera();
  bool wakePhoto = false;
  if (esp_sleep_get_wakeup_cause() == ESP_SLEEP_WAKEUP_EXT0) {
    // GPIO 先唤醒芯片，再根据RTC保留的休眠模式判断短/长按。
    // 很短的有效按压可能在启动前已松开，自动休眠仍保留这次拍照请求。
    ButtonGesture wakeButton(DEBOUNCE_MS, LONG_PRESS_MS);
    wakeButton.reset(digitalRead(BUTTON_PIN) == LOW, millis());
    bool confirmed = false;
    while (wakeButton.isPressed()) {
      ButtonEvent event = wakeButton.update(digitalRead(BUTTON_PIN) == LOW, millis());
      if (event == ButtonEvent::LongPress) {
        confirmed = true;
        digitalWrite(LED_BUILTIN, LOW); // 长按确认，松手后执行对应动作。
      }
      delay(5);
    }
    digitalWrite(LED_BUILTIN, HIGH);
    WakeAction action = decideWakeAction(savedSleepMode, confirmed);
    if (action == WakeAction::SleepAgain) {
      Serial.println("Staying in manual sleep. Hold D1 for 2s to wake.");
      enterDeepSleep(SleepMode::Manual);
    }
    wakePhoto = action == WakeAction::Photo;
  }
  photoButton.reset(digitalRead(BUTTON_PIN) == LOW, millis());
  bootButton.reset(digitalRead(BOOT_BUTTON_PIN) == LOW, millis());
  delay(1000);
  systemReady = initCamera();
  stopCamera();
  if (systemReady) {
    initBluetooth();
    configureIdlePower();
    Serial.println(KEEP_BLE_CONNECTED
                       ? "WorkGlass ready: short press D1 = photo, hold 2s then release = deep sleep. Idle BLE stays connected."
                       : "WorkGlass ready: short press D1 = photo, hold 2s then release = deep sleep. Auto deep sleep after 10s idle.");
    if (wakePhoto) {
      captureRequestedAtUs.store(esp_timer_get_time());
      powerPolicy.requestPhoto(millis());
      Serial.println("Auto-wake photo queued; waiting up to 30s for BLE connection and subscription.");
    }
  } else if (wakePhoto) {
    powerPolicy.photoFinished(millis()); // 相机失败也不会无限保持清醒。
  }
  if (!bluetoothReady) setCpuSpeed(IDLE_CPU_MHZ);
  if (xTaskCreate(buttonTask, "WorkGlassButton", 4096, nullptr, 1, &buttonTaskHandle) != pdPASS) {
    Serial.println("Button task could not start; reset the board.");
    systemReady = false;
    powerPolicy.photoFinished(millis());
  }
}

void pollButtons(bool allowCapture) {
  static bool ignorePhotoShort = false;
  static bool ignoreBootShort = false;
  bool photoPressed = digitalRead(BUTTON_PIN) == LOW;
  bool bootPressed = digitalRead(BOOT_BUTTON_PIN) == LOW;
  ButtonEvent photoEvent = photoButton.update(photoPressed, millis());
  ButtonEvent bootEvent = bootButton.update(bootPressed, millis());
  if (photoPressed || bootPressed || photoButton.isPressed() || bootButton.isPressed() ||
      photoEvent != ButtonEvent::None || bootEvent != ButtonEvent::None) {
    buttonActivity.store(true);
  }
  if (!allowCapture) {
    if (photoPressed || photoButton.isPressed()) ignorePhotoShort = true;
    if (bootPressed || bootButton.isPressed()) ignoreBootShort = true;
  }
  if (photoEvent == ButtonEvent::LongPress) {
    sleepRequested = true;
    captureRequested.store(false);
  } else if (allowCapture && !sleepRequested &&
             ((photoEvent == ButtonEvent::ShortPress && !ignorePhotoShort) ||
              (bootEvent == ButtonEvent::ShortPress && !ignoreBootShort))) {
    captureRequestedAtUs.store(esp_timer_get_time());
    captureRequested.store(true);
  }
  if (!photoPressed && !photoButton.isPressed()) ignorePhotoShort = false;
  if (!bootPressed && !bootButton.isPressed()) ignoreBootShort = false;
  photoButtonReleased.store(!photoPressed && !photoButton.isPressed());
  allButtonsReleased.store(!photoPressed && !photoButton.isPressed() &&
                           !bootPressed && !bootButton.isPressed());
}

void enterDeepSleep(SleepMode mode) {
  // 松手以后才调用，避免刚睡下就被同一个低电平立即唤醒。
  if (buttonTaskHandle) vTaskSuspend(buttonTaskHandle);
  if (sleepRequested.load()) mode = SleepMode::Manual;
  if (mode == SleepMode::Automatic &&
      (captureRequested.load() || buttonActivity.load() || !allButtonsReleased.load())) {
    if (buttonTaskHandle) vTaskResume(buttonTaskHandle);
    return;
  }
  // 防止自动休眠决定后、暂停检测任务之前恰好有人按下按钮。
  if (digitalRead(BUTTON_PIN) == LOW ||
      (mode == SleepMode::Automatic && digitalRead(BOOT_BUTTON_PIN) == LOW)) {
    if (buttonTaskHandle) vTaskResume(buttonTaskHandle);
    return;
  }
  Serial.println("Deep sleep: D1 released; preparing wake pin.");
  // 关闭蓝牙期间保持运行，避免自动轻睡与关闭驱动交错。
  bool sleepPowerHeld = activityPower.enabled() && activityPower.acquire() == ESP_OK;
  gpio_num_t wakePin = static_cast<gpio_num_t>(BUTTON_PIN);
  esp_sleep_disable_wakeup_source(ESP_SLEEP_WAKEUP_ALL);
  esp_err_t error = rtc_gpio_init(wakePin);
  if (error == ESP_OK) error = rtc_gpio_set_direction(wakePin, RTC_GPIO_MODE_INPUT_ONLY);
  if (error == ESP_OK) error = rtc_gpio_pullup_en(wakePin);
  if (error == ESP_OK) error = rtc_gpio_pulldown_dis(wakePin);
  if (error == ESP_OK) error = esp_sleep_enable_ext0_wakeup(wakePin, 0);
  if (error != ESP_OK) {
    Serial.printf("Wake pin configuration failed: 0x%x; staying awake.\n", error);
    rtc_gpio_deinit(wakePin);
    pinMode(BUTTON_PIN, INPUT_PULLUP);
    if (sleepPowerHeld) activityPower.release();
    sleepRequested = false;
    if (buttonTaskHandle) vTaskResume(buttonTaskHandle);
    return;
  }
  captureRequested.store(false);
  Serial.println("Deep sleep: wake pin ready; stopping camera.");
  stopCamera();
  if (bluetoothReady) {
    Serial.println("Deep sleep: stopping BLE advertising.");
    BLEDevice::getAdvertising()->stop();
    if (connected.load()) {
      Serial.println("Deep sleep: disconnecting BLE peer.");
      bleServer->disconnect(connectionId.load());
      uint32_t disconnectStarted = millis();
      while (connected.load() && millis() - disconnectStarted < 500) delay(10);
    }
#if defined(CONFIG_NIMBLE_ENABLED)
    // 深睡后会重启，不必删除Arduino的GATT对象。先停host，避免先删对象后
    // 仍有蓝牙回调访问它们；直接按ESP-IDF顺序关闭host/controller。
    Serial.println("Deep sleep: stopping NimBLE host.");
    int hostError = nimble_port_stop();
    Serial.printf("Deep sleep: NimBLE host stop result=%d.\n", hostError);
    if (hostError != 0) {
      Serial.println("Deep sleep failed: BLE host did not stop; reset the board.");
      rtc_gpio_deinit(wakePin);
      pinMode(BUTTON_PIN, INPUT_PULLUP);
      if (sleepPowerHeld) activityPower.release();
      sleepRequested = false;
      if (buttonTaskHandle) vTaskResume(buttonTaskHandle);
      return;
    }
    Serial.println("Deep sleep: deinitializing NimBLE and controller.");
    esp_err_t radioError = nimble_port_deinit();
    Serial.printf("Deep sleep: NimBLE deinit result=%s.\n", esp_err_to_name(radioError));
#else
    Serial.println("Deep sleep: deinitializing BLE.");
    BLEDevice::deinit(false);
#endif
    bluetoothReady = false;
  }
  connected.store(false);
  subscribed.store(false);
  restartAdvertising.store(false);
  digitalWrite(LED_BUILTIN, HIGH);
  savedSleepMode = mode;
  Serial.println(mode == SleepMode::Automatic
                     ? "Auto sleeping. Short press D1 to wake and take one photo."
                     : "Manual sleeping. Hold D1 about 2s until LED lights, then release to wake.");
  Serial.println("Deep sleep: entering esp_deep_sleep_start now.");
  Serial.flush();
  esp_deep_sleep_start();
}

void loop() {
  if (buttonActivity.exchange(false)) powerPolicy.noteActivity(millis());
  static bool sleepNoticeShown = false;
  if (sleepRequested.load() && !sleepNoticeShown) {
    Serial.println("Sleep requested. Cancelling photo; release D1 to enter deep sleep.");
    sleepNoticeShown = true;
  }
  if (sleepRequested && !busy.load()) {
    powerPolicy.cancelPhoto(); // 手动长按优先，取消尚未开始的拍照请求。
    digitalWrite(LED_BUILTIN, LOW); // 长按确认后亮灯，松手即休眠。
    if (photoButtonReleased.load() && digitalRead(BUTTON_PIN) == HIGH) {
      enterDeepSleep(SleepMode::Manual);
    }
  } else {
    sleepNoticeShown = false;
    if (bluetoothReady && restartAdvertising.exchange(false)) {
      if (!connected.load()) BLEDevice::startAdvertising();
    }
    if (captureRequested.exchange(false)) {
      if (systemReady) {
        if (powerPolicy.requestPhoto(millis())) {
          Serial.println("Photo queued; capturing now, then waiting up to 30s for BLE if needed.");
        }
      } else {
        Serial.println("Camera unavailable; reset the board after checking the camera.");
        powerPolicy.photoFinished(millis());
      }
    }
    if (powerPolicy.hasPendingPhoto() && !sleepRequested.load()) {
      // 等到电脑真的订阅后才消费请求；连接回调不会清掉PowerPolicy中的请求。
      if (powerPolicy.connectionTimedOut(millis())) {
        Serial.println("BLE connection/subscription timed out; photo cancelled. Short press to retry.");
        powerPolicy.photoFinished(millis());
      } else if (bluetoothReady) {
        takeAndSendPhoto(); // 先取帧并保存到PSRAM，不等重连后再拍摄。
      }
    }
    if (!sleepRequested.load() && !busy.load() && allButtonsReleased.load() &&
        !captureRequested.load() && !buttonActivity.load() &&
        powerPolicy.shouldAutoSleep(millis(), KEEP_BLE_CONNECTED)) {
      enterDeepSleep(SleepMode::Automatic);
      powerPolicy.noteActivity(millis()); // 若未进入睡眠，避免配置失败时每10ms重试。
    }
  }
  delay(10); // 允许RTOS在连接间隙自动轻睡；不手动调用light-sleep切断BLE。
}
