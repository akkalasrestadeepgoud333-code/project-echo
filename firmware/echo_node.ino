/*
  ECHO Node firmware v1.0 — slope and ground-movement sensor node
  Board : ESP32 DevKit (any ESP32 with Arduino core 2.x or 3.x)
  Sensors:
    - MPU6050 accelerometer/gyro (I2C: SDA=21, SCL=22)  -> tilt in two axes, vibration
    - Tipping-bucket rain gauge, reed switch to GPIO 27 and GND (0.2794 mm per tip)
    - Capacitive soil-moisture sensor v1.2, analog out to GPIO 34
  Output:
    - One JSON line per second on USB serial at 115200 baud. ECHO Decide (Live > USB) reads this
      directly in Chrome or Edge ("Connect ECHO Node (USB)").
    - Optional: publish the same JSON over Wi-Fi to an MQTT broker (set USE_MQTT 1).
  Example line:
    {"node":"N1","ms":123456,"tilt_x":0.42,"tilt_y":-0.11,"vib":0.02,"rain_mm":0.28,"rain_rate":3.4,"soil":38}
  Install the "PubSubClient" library only if USE_MQTT is 1. Nothing else is needed.
*/
#include <Wire.h>
#include <math.h>

#define USE_MQTT 0
#if USE_MQTT
  #include <WiFi.h>
  #include <PubSubClient.h>
  const char* WIFI_SSID = "your-wifi";
  const char* WIFI_PASS = "your-password";
  const char* MQTT_HOST = "broker.hivemq.com";    // free public TEST broker (demo only; use your own broker on a real site)
  const int   MQTT_PORT = 1883;
  WiFiClient net; PubSubClient mqtt(net);
#endif

const char* NODE_ID   = "N1";
const int   PIN_RAIN  = 27;
const int   PIN_SOIL  = 34;
const int   SOIL_DRY  = 3200;   // raw ADC reading in dry air  (calibrate yours)
const int   SOIL_WET  = 1400;   // raw ADC reading in water    (calibrate yours)
const float MM_PER_TIP = 0.2794;
const uint8_t MPU = 0x68;

volatile uint32_t tips = 0; volatile uint32_t lastTipUs = 0;
void IRAM_ATTR onTip() { uint32_t now = micros(); if (now - lastTipUs > 150000) { tips++; lastTipUs = now; } }  // 150 ms debounce

float tiltX0 = 0, tiltY0 = 0, gPrev = 1.0f, vibEma = 0;
uint32_t tipsPrev = 0, lastRateMs = 0; float rainRate = 0;

void mpuWrite(uint8_t reg, uint8_t val) { Wire.beginTransmission(MPU); Wire.write(reg); Wire.write(val); Wire.endTransmission(); }
bool mpuRead(float &ax, float &ay, float &az) {
  Wire.beginTransmission(MPU); Wire.write(0x3B); if (Wire.endTransmission(false) != 0) return false;
  if (Wire.requestFrom((int)MPU, 6) != 6) return false;
  int16_t x = (Wire.read() << 8) | Wire.read(), y = (Wire.read() << 8) | Wire.read(), z = (Wire.read() << 8) | Wire.read();
  ax = x / 16384.0f; ay = y / 16384.0f; az = z / 16384.0f; return true;   // ±2 g range
}
void tiltNow(float &tx, float &ty) {
  float sx = 0, sy = 0, ax, ay, az; int n = 0;
  for (int i = 0; i < 20; i++) { if (mpuRead(ax, ay, az)) { sx += atan2f(ax, sqrtf(ay * ay + az * az)); sy += atan2f(ay, sqrtf(ax * ax + az * az)); n++; } delay(2); }
  tx = n ? sx / n * 57.2958f : 0; ty = n ? sy / n * 57.2958f : 0;
}

void setup() {
  Serial.begin(115200);
  Wire.begin(21, 22); Wire.setClock(400000);
  mpuWrite(0x6B, 0x00);   // wake
  mpuWrite(0x1A, 0x03);   // 44 Hz low-pass filter
  mpuWrite(0x1C, 0x00);   // ±2 g
  pinMode(PIN_RAIN, INPUT_PULLUP); attachInterrupt(digitalPinToInterrupt(PIN_RAIN), onTip, FALLING);
  analogReadResolution(12);
  delay(500); tiltNow(tiltX0, tiltY0);   // zero the tilt at installation
#if USE_MQTT
  WiFi.begin(WIFI_SSID, WIFI_PASS); mqtt.setServer(MQTT_HOST, MQTT_PORT);
#endif
  Serial.println("{\"node\":\"N1\",\"status\":\"ready\"}");
}

void loop() {
  static uint32_t last = 0; uint32_t now = millis();
  // vibration: deviation of total acceleration from 1 g, smoothed (a proxy; use a geophone for true PPV)
  float ax, ay, az; if (mpuRead(ax, ay, az)) { float g = sqrtf(ax * ax + ay * ay + az * az); vibEma = 0.9f * vibEma + 0.1f * fabsf(g - gPrev); gPrev = g; }
  if (now - last < 1000) { delay(5); return; }
  last = now;
  float tx, ty; tiltNow(tx, ty);
  uint32_t t = tips;
  if (now - lastRateMs >= 60000) { rainRate = (t - tipsPrev) * MM_PER_TIP * 60.0f; tipsPrev = t; lastRateMs = now; }   // mm/h over the last minute
  int raw = analogRead(PIN_SOIL); int soil = constrain(map(raw, SOIL_DRY, SOIL_WET, 0, 100), 0, 100);
  char out[200];
  snprintf(out, sizeof(out), "{\"node\":\"%s\",\"ms\":%lu,\"tilt_x\":%.3f,\"tilt_y\":%.3f,\"vib\":%.3f,\"rain_mm\":%.2f,\"rain_rate\":%.1f,\"soil\":%d}",
           NODE_ID, (unsigned long)now, tx - tiltX0, ty - tiltY0, vibEma, t * MM_PER_TIP, rainRate, soil);
  Serial.println(out);
#if USE_MQTT
  if (WiFi.status() == WL_CONNECTED) { if (!mqtt.connected()) mqtt.connect(NODE_ID); mqtt.loop(); char topic[48]; snprintf(topic, sizeof(topic), "echo/%s/telemetry", NODE_ID); mqtt.publish(topic, out); }
#endif
}
