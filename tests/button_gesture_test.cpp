#include "../hardware/sketch_oct12a/button_gesture.h"
#include <cassert>
#include <cstdio>

int main() {
  ButtonGesture button(35, 2000);
  button.reset(false, 0);
  assert(button.update(true, 100) == ButtonEvent::None);
  assert(button.update(false, 110) == ButtonEvent::None); // 接触抖动不是拍照。
  assert(button.update(false, 150) == ButtonEvent::None);
  assert(button.update(true, 200) == ButtonEvent::None);
  assert(button.update(true, 235) == ButtonEvent::None); // 按下不立即拍，等待区分长按。
  assert(button.update(false, 500) == ButtonEvent::None);
  assert(button.update(false, 535) == ButtonEvent::ShortPress);
  assert(button.update(false, 600) == ButtonEvent::None);

  button.update(true, 1000);
  button.update(true, 1035);
  assert(button.update(true, 2999) == ButtonEvent::None);
  assert(button.update(true, 3000) == ButtonEvent::LongPress);
  assert(button.update(true, 5000) == ButtonEvent::None); // 按住只报一次。
  button.update(false, 5100);
  assert(button.update(false, 5135) == ButtonEvent::None); // 长按松手不补拍。

  button.reset(false, 0);
  button.update(true, 100);
  button.update(true, 135);
  button.update(false, 2099);
  assert(button.update(false, 2134) == ButtonEvent::ShortPress); // 松手消抖不延长按住时间。

  button.reset(false, 0);
  button.update(true, 100);
  button.update(true, 135);
  button.update(false, 2600); // 模拟获取相机帧导致较长采样间隔。
  assert(button.update(false, 2635) == ButtonEvent::LongPress);
  assert(button.update(false, 2700) == ButtonEvent::None);

  button.reset(false, 0);
  button.update(true, 100);
  button.update(true, 135);
  button.update(false, 500);
  button.update(true, 510); // 松手抖动不能产生第二次按压。
  assert(button.update(true, 545) == ButtonEvent::None);
  button.update(false, 800);
  assert(button.update(false, 835) == ButtonEvent::ShortPress);

  button.reset(true, 0); // 唤醒确认：短按退出，长按才启动，松手没有拍照。
  assert(button.update(true, 2000) == ButtonEvent::LongPress);
  button.update(false, 2100);
  assert(button.update(false, 2135) == ButtonEvent::None);
  assert(!button.isPressed());
  button.reset(true, 0);
  button.update(false, 300);
  assert(button.update(false, 335) == ButtonEvent::ShortPress);
  assert(!button.isPressed());

  const uint32_t nearWrap = UINT32_MAX - 100;
  button.reset(false, nearWrap);
  button.update(true, nearWrap + 10);
  button.update(true, nearWrap + 45);
  assert(button.update(true, nearWrap + 2010) == ButtonEvent::LongPress);
  button.update(false, nearWrap + 2100);
  assert(button.update(false, nearWrap + 2135) == ButtonEvent::None);
  std::puts("Button gesture tests passed.");
}
