/*
  ECHO Response Node v0.2: sense the slope, then act on it
  Board : ESP32 DevKit (Arduino core 2.x or 3.x)

  It reads tilt and vibration from an MPU6050 and decides an alert level on the board
  from two rules, like a real trigger-action plan (TARP), taking whichever is higher:
    amount  how far the ground has tilted since start (damage already done)
    speed   how fast it is tilting right now (a slope speeding up is the warning sign)
  Strong shaking alone raises Watch. Then it drives the response hardware:
    Level 0  Normal     green lamp, road barrier open
    Level 1  Watch      amber lamp, one short beep
    Level 2  Prepare    amber lamp, drain pump ON, road barrier CLOSED, beep every 3 s
    Level 3  Clear now  red lamp, drain pump ON, road barrier CLOSED, continuous siren
                        (Level 3 stays on until someone resets it: send "R" or press EN)

  Wiring (see hardware.html):
    MPU6050 + OLED (SSD1306 128x64, I2C 0x3C)  SDA=21  SCL=22  VCC=3V3  GND
    Buzzer +                                  GPIO 25
    SG90 servo signal (barrier)               GPIO 13  (servo power 5V / VIN, GND)
    Relay IN1 green lamp                      GPIO 16
    Relay IN2 amber lamp                      GPIO 17
    Relay IN3 red lamp / siren beacon         GPIO 26
    Relay IN4 drain pump                      GPIO 33  (relay VCC = 5V / VIN, GND)

  Libraries (Arduino Library Manager): "Adafruit SSD1306", "Adafruit GFX Library", "ESP32Servo".

  Serial (115200 baud), one JSON line per second, read by the ECHO Sensor page:
    {"node":"R1","ms":12345,"tilt_x":0.42,"tilt_y":-0.11,"rate":0.8,"vib":0.02,"lvl":2,"by":"SPEED","forced":0,"road":"closed","pump":1}
  Commands you can type in the serial monitor:
    R   reset: clear the alert and re-zero the tilt
    Z   re-zero the tilt only
    L0..L3  force a level (to test the wiring)     A  back to automatic

  The thresholds below are for a table-top demo (tilt the board by hand).
  Real thresholds must be set by a geotechnical engineer for each slope.
*/
#include <Wire.h>
#include <math.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <ESP32Servo.h>

// ---- settings ----
const char* NODE_ID = "R1";
const float L1_DEG = 10.0, L2_DEG = 20.0, L3_DEG = 35.0;   // AMOUNT: tilt change from zero, degrees (tabletop demo values, easy to show by hand)
const float L1_DPS = 10.0, L2_DPS = 25.0, L3_DPS = 50.0;   // SPEED: tilt change over the last second, degrees per second
const float VIB_ALERT = 0.15;                              // vibration proxy that alone raises Watch
const uint32_t HOLD_MS = 10000;                            // a level must stay quiet this long before it drops
const bool RELAY_ACTIVE_LOW = true;                        // most blue 4-channel modules switch ON when IN is LOW
const bool BUZZER_PASSIVE = false;                         // true if your buzzer only clicks with a steady signal
const int BARRIER_OPEN = 0, BARRIER_CLOSED = 90;           // servo angles, degrees

// ---- pins ----
const int PIN_BUZZ = 25, PIN_SERVO = 13;
const int PIN_GREEN = 16, PIN_AMBER = 17, PIN_RED = 26, PIN_PUMP = 33;
const uint8_t MPU = 0x68;

Adafruit_SSD1306 oled(128, 64, &Wire, -1);
Servo barrier;
bool oledOk = false;

float tiltX0 = 0, tiltY0 = 0, tx = 0, ty = 0, gPrev = 1.0f, vibEma = 0, rate = 0;
const int HIST = 6;                                        // tilt samples 200 ms apart: 1 s of history for the speed
float hx[HIST], hy[HIST]; int hi = 0, hn = 0;
const char* by = "";                                       // which rule set the current level: tilt, speed or shake
int level = 0, forced = -1;
uint32_t levelSince = 0, quietSince = 0;
bool buzzOn = false;
String cmd;

// ---- MPU6050 ----
void mpuWrite(uint8_t reg, uint8_t val) { Wire.beginTransmission(MPU); Wire.write(reg); Wire.write(val); Wire.endTransmission(); }
bool mpuRead(float &ax, float &ay, float &az) {
  Wire.beginTransmission(MPU); Wire.write(0x3B); if (Wire.endTransmission(false) != 0) return false;
  if (Wire.requestFrom((int)MPU, 6) != 6) return false;
  int16_t x = (Wire.read() << 8) | Wire.read(), y = (Wire.read() << 8) | Wire.read(), z = (Wire.read() << 8) | Wire.read();
  ax = x / 16384.0f; ay = y / 16384.0f; az = z / 16384.0f; return true;   // ±2 g range
}
void tiltNow(float &x, float &y) {
  float sx = 0, sy = 0, ax, ay, az; int n = 0;
  for (int i = 0; i < 20; i++) { if (mpuRead(ax, ay, az)) { sx += atan2f(ax, sqrtf(ay * ay + az * az)); sy += atan2f(ay, sqrtf(ax * ax + az * az)); n++; } delay(2); }
  x = n ? sx / n * 57.2958f : 0; y = n ? sy / n * 57.2958f : 0;
}

// ---- outputs ----
void relay(int pin, bool on) { digitalWrite(pin, (on != RELAY_ACTIVE_LOW) ? HIGH : LOW); }
void buzzer(bool on) {
  if (on == buzzOn) return;
  buzzOn = on;
  if (BUZZER_PASSIVE) { if (on) tone(PIN_BUZZ, 2700); else noTone(PIN_BUZZ); }
  else digitalWrite(PIN_BUZZ, on ? HIGH : LOW);
}
void applyLevel(int l) {
  relay(PIN_GREEN, l == 0);
  relay(PIN_AMBER, l == 1 || l == 2);
  relay(PIN_RED, l == 3);
  relay(PIN_PUMP, l >= 2);
  barrier.write(l >= 2 ? BARRIER_CLOSED : BARRIER_OPEN);
}
void setLevel(int l, uint32_t now) {
  if (l == level) return;
  level = l; levelSince = now; quietSince = now; applyLevel(l);
}
void updateBuzzer(uint32_t now) {
  uint32_t t = now - levelSince;
  bool on = false;
  if (level == 1) on = t < 150;                  // one short beep
  else if (level == 2) on = (t % 3000) < 1000;   // 1 s every 3 s
  else if (level == 3) on = (t / 250) % 2 == 0;  // continuous siren
  buzzer(on);
}

const char* LEVEL_NAME[] = { "NORMAL", "WATCH", "PREPARE", "CLEAR NOW" };
void drawOled() {
  if (!oledOk) return;
  oled.clearDisplay(); oled.setTextColor(SSD1306_WHITE);
  oled.setTextSize(1); oled.setCursor(0, 0);
  if (forced >= 0) oled.print("TEST (forced level)");
  else if (level == 0) oled.print("ECHO  monitoring");
  else { oled.print("by "); oled.print(by); if (level == 3) oled.print("  reset: EN"); }
  oled.setTextSize(2); oled.setCursor(0, 14); oled.print(LEVEL_NAME[level]);
  float mag = sqrtf((tx - tiltX0) * (tx - tiltX0) + (ty - tiltY0) * (ty - tiltY0));
  oled.setTextSize(1);
  oled.setCursor(0, 36); oled.print("Tilt  "); oled.print(mag, 1); oled.print(" deg");
  oled.setCursor(0, 46); oled.print("Speed "); oled.print(rate, 1); oled.print(" deg/s");
  oled.setCursor(0, 56); oled.print("Road "); oled.print(level >= 2 ? "CLOSED" : "open"); oled.print("  Pump "); oled.print(level >= 2 ? "ON" : "off");
  oled.display();
}

void handleSerial(uint32_t now) {
  while (Serial.available()) {
    char c = Serial.read();
    if (c != '\n' && c != '\r') { if (cmd.length() < 8) cmd += c; continue; }
    cmd.trim(); cmd.toUpperCase();
    if (cmd == "R") { forced = -1; tiltNow(tiltX0, tiltY0); tx = tiltX0; ty = tiltY0; hn = 0; rate = 0; by = ""; level = -1; setLevel(0, now); }
    else if (cmd == "Z") { tiltNow(tiltX0, tiltY0); tx = tiltX0; ty = tiltY0; hn = 0; rate = 0; }
    else if (cmd == "A") { forced = -1; }
    else if (cmd.length() == 2 && cmd[0] == 'L' && cmd[1] >= '0' && cmd[1] <= '3') { forced = cmd[1] - '0'; setLevel(forced, now); }
    cmd = "";
  }
}

void setup() {
  Serial.begin(115200);
  // relays OFF straight away (GPIO 16/17 are free on ESP32-WROOM DevKits; on WROVER boards move them)
  const int relayPins[] = { PIN_GREEN, PIN_AMBER, PIN_RED, PIN_PUMP };
  for (int p : relayPins) { pinMode(p, OUTPUT); relay(p, false); }
  pinMode(PIN_BUZZ, OUTPUT); digitalWrite(PIN_BUZZ, LOW);
  barrier.setPeriodHertz(50); barrier.attach(PIN_SERVO, 500, 2400);

  Wire.begin(21, 22); Wire.setClock(400000);
  mpuWrite(0x6B, 0x00);   // wake
  mpuWrite(0x1A, 0x03);   // 44 Hz low-pass filter
  mpuWrite(0x1C, 0x00);   // ±2 g
  oledOk = oled.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  if (oledOk) { oled.clearDisplay(); oled.setTextColor(SSD1306_WHITE); oled.setTextSize(2); oled.setCursor(0, 20); oled.print("ECHO"); oled.display(); }

  delay(800); tiltNow(tiltX0, tiltY0);   // zero the tilt where the board sits now
  tx = tiltX0; ty = tiltY0;
  level = -1; setLevel(0, millis());
  Serial.print("{\"node\":\""); Serial.print(NODE_ID); Serial.print("\",\"status\":\"ready\",\"oled\":"); Serial.print(oledOk ? 1 : 0); Serial.println("}");
}

void loop() {
  static uint32_t lastTilt = 0, lastOut = 0, lastDraw = 0;
  uint32_t now = millis();
  handleSerial(now);

  // vibration proxy: change in total acceleration, smoothed
  float ax, ay, az; if (mpuRead(ax, ay, az)) { float g = sqrtf(ax * ax + ay * ay + az * az); vibEma = 0.9f * vibEma + 0.1f * fabsf(g - gPrev); gPrev = g; }

  if (now - lastTilt >= 200) {
    lastTilt = now; tiltNow(tx, ty);
    // speed: how far the tilt moved over about the last second (vs the oldest of the last HIST samples)
    if (hn == HIST) { int o = hi; float sx = tx - hx[o], sy = ty - hy[o]; rate = sqrtf(sx * sx + sy * sy) / ((HIST * 200) / 1000.0f); }
    hx[hi] = tx; hy[hi] = ty; hi = (hi + 1) % HIST; if (hn < HIST) hn++;
    if (forced < 0) {
      float dx = tx - tiltX0, dy = ty - tiltY0, mag = sqrtf(dx * dx + dy * dy);
      int byTilt = mag >= L3_DEG ? 3 : mag >= L2_DEG ? 2 : mag >= L1_DEG ? 1 : 0;
      int bySpeed = rate >= L3_DPS ? 3 : rate >= L2_DPS ? 2 : rate >= L1_DPS ? 1 : 0;
      int raw = max(byTilt, bySpeed); const char* why = bySpeed > byTilt ? "SPEED" : "TILT";
      if (vibEma >= VIB_ALERT && raw < 1) { raw = 1; why = "SHAKE"; }
      if (raw > level) { setLevel(raw, now); by = why; }           // rise at once
      else if (raw == level) quietSince = now;
      else if (level < 3 && now - quietSince >= HOLD_MS) { setLevel(raw, now); by = why; }   // fall only after a quiet spell; Level 3 latches
    }
  }
  updateBuzzer(now);
  if (now - lastDraw >= 250) { lastDraw = now; drawOled(); }

  if (now - lastOut >= 1000) {
    lastOut = now;
    char out[240];
    snprintf(out, sizeof(out), "{\"node\":\"%s\",\"ms\":%lu,\"tilt_x\":%.3f,\"tilt_y\":%.3f,\"rate\":%.2f,\"vib\":%.3f,\"lvl\":%d,\"by\":\"%s\",\"forced\":%d,\"road\":\"%s\",\"pump\":%d}",
             NODE_ID, (unsigned long)now, tx - tiltX0, ty - tiltY0, rate, vibEma, level, level ? by : "", forced >= 0 ? 1 : 0, level >= 2 ? "closed" : "open", level >= 2 ? 1 : 0);
    Serial.println(out);
  }
  delay(5);
}
