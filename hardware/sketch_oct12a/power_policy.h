#pragma once
#include <stdint.h>

enum class SleepMode : uint8_t { Manual, Automatic };
enum class WakeAction { SleepAgain, Awake, Photo };

inline WakeAction decideWakeAction(SleepMode mode, bool longPress) {
  if (mode == SleepMode::Automatic) {
    // 自动休眠时短按拍照，长按则转为手动休眠，避免长按误拍。
    return longPress ? WakeAction::SleepAgain : WakeAction::Photo;
  }
  return longPress ? WakeAction::Awake : WakeAction::SleepAgain;
}

// 只在 Arduino loop/setup 中使用；GPIO/BLE 回调只发送原子请求。
class PowerPolicy {
 public:
  PowerPolicy(uint32_t idleMs, uint32_t connectionTimeoutMs)
      : idleMs_(idleMs), connectionTimeoutMs_(connectionTimeoutMs) {}

  bool requestPhoto(uint32_t now) {
    if (pendingPhoto_) return false; // 重复短按不延长连接截止时间，也不重复拍照。
    pendingPhoto_ = true;
    pendingSince_ = now;
    return true;
  }

  void photoFinished(uint32_t now) {
    pendingPhoto_ = false;
    idleArmed_ = true;
    idleSince_ = now; // 拍摄/发送结束之后才开始十秒计时，失败/超时也会返回省电。
  }

  void cancelPhoto() { pendingPhoto_ = false; }
  void noteActivity(uint32_t now) { if (idleArmed_) idleSince_ = now; }
  bool hasPendingPhoto() const { return pendingPhoto_; }
  bool connectionTimedOut(uint32_t now) const {
    return pendingPhoto_ && now - pendingSince_ >= connectionTimeoutMs_;
  }
  bool shouldAutoSleep(uint32_t now, bool keepConnected = false) const {
    return !keepConnected && idleArmed_ && !pendingPhoto_ && now - idleSince_ >= idleMs_;
  }

 private:
  uint32_t idleMs_, connectionTimeoutMs_;
  uint32_t pendingSince_ = 0, idleSince_ = 0;
  bool pendingPhoto_ = false, idleArmed_ = false;
};
