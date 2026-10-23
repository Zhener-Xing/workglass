#pragma once
#include <stdint.h>

enum class ButtonEvent { None, ShortPress, LongPress };

// 低电平按下由调用者转换成 pressed；消抖后，短按只在松手时触发。
class ButtonGesture {
 public:
  ButtonGesture(uint32_t debounceMs, uint32_t longPressMs)
      : debounceMs_(debounceMs), longPressMs_(longPressMs) {}

  void reset(bool pressed, uint32_t now) {
    rawPressed_ = stablePressed_ = pressed;
    changedAt_ = pressedAt_ = now;
    longReported_ = false;
  }

  ButtonEvent update(bool pressed, uint32_t now) {
    if (pressed != rawPressed_) {
      rawPressed_ = pressed;
      changedAt_ = now;
    }
    if (rawPressed_ != stablePressed_ && now - changedAt_ >= debounceMs_) {
      stablePressed_ = rawPressed_;
      if (stablePressed_) {
        pressedAt_ = changedAt_;
        longReported_ = false;
      } else if (!longReported_) {
        // 即使拍照期间采样间隔较长，也不能把已长按的松手当成短按。
        return changedAt_ - pressedAt_ >= longPressMs_
                   ? ButtonEvent::LongPress : ButtonEvent::ShortPress;
      }
    }
    if (stablePressed_ && rawPressed_ && !longReported_ &&
        now - pressedAt_ >= longPressMs_) {
      longReported_ = true;
      return ButtonEvent::LongPress;
    }
    return ButtonEvent::None;
  }

  bool isPressed() const { return stablePressed_; }

 private:
  uint32_t debounceMs_, longPressMs_;
  uint32_t changedAt_ = 0, pressedAt_ = 0;
  bool rawPressed_ = false, stablePressed_ = false, longReported_ = false;
};
