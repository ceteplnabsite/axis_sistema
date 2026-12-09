/*
  TESTE DO SENSOR DE DIGITAL (ESP32) — Áxis / CETEP
  Objetivo: provar que conseguimos TIRAR o modelo da digital do sensor e COLOCAR de volta.
  É isso que o Áxis vai fazer: guardar o modelo e devolvê-lo ao leitor na hora da lista.

  Ligações (sensor AS608 / R307 / R503 / FPM10A → ESP32):
    VCC  → 3,3 V de uma fonte à parte (DY50-2V1/AS608 é 3,3 V; pelo 3V3 do ESP32 o USB da placa travou)
    GND  → GND da fonte E GND do ESP32 (terra em comum)
    TX   → GPIO16 (RX2)   (fio verde ou amarelo, conforme o modelo)
    RX   → GPIO17 (TX2)
    (R503: o fio "Touch"/WAKEUP e o 3,3 V de toque podem ficar soltos neste teste)

  Bibliotecas (Arduino IDE → Gerenciar bibliotecas): "Adafruit Fingerprint Sensor Library".
  Placa: "ESP32 Dev Module". Monitor serial: 115200, "Nova linha".

  Comandos no Monitor Serial:
    i  informações do sensor (capacidade, tamanho de pacote, digitais gravadas)
    c  CAPTURAR: lê o dedo 2 vezes, gera o modelo e mostra em base64 (o que o Áxis vai guardar)
    l  LIMPAR: apaga todas as digitais gravadas DENTRO do sensor
    g  GRAVAR: envia de volta ao sensor o último modelo capturado (posição 1)
    b  BUSCAR: lê o dedo e diz se reconhece (e em qual posição)

  Teste completo: i → c → l → g → b (com o mesmo dedo).
  Se o "b" encontrar a posição 1, o caminho Sensor → Áxis → Sensor funciona.
*/
#include <Adafruit_Fingerprint.h>
#include <base64.h>
#include "sensor_raw.h"

HardwareSerial SerialSensor(2);
Adafruit_Fingerprint finger(&SerialSensor);

uint8_t modelo[4096];
uint16_t tamModelo = 0;
uint16_t tamPacote = 128;

bool esperaDedo(uint32_t timeoutMs) {
  uint32_t t0 = millis();
  while (millis() - t0 < timeoutMs) {
    uint8_t r = finger.getImage();
    if (r == FINGERPRINT_OK) return true;
    if (r != FINGERPRINT_NOFINGER) Serial.printf("  (leitura falhou, código %d)\n", r);
    delay(80);
  }
  return false;
}

void esperaTirar() {
  while (finger.getImage() != FINGERPRINT_NOFINGER) delay(80);
}

void info() {
  if (finger.getParameters() != FINGERPRINT_OK) { Serial.println("Não consegui ler os parâmetros"); return; }
  finger.getTemplateCount();
  tamPacote = finger.packet_len;
  Serial.printf("Capacidade: %d digitais | Segurança: %d | Pacote: %d bytes | Gravadas: %d\n",
                finger.capacity, finger.security_level, finger.packet_len, finger.templateCount);
}

void capturar() {
  Serial.println("Coloque o dedo...");
  if (!esperaDedo(180000)) { Serial.println("Tempo esgotado"); return; }
  if (finger.image2Tz(1) != FINGERPRINT_OK) { Serial.println("Imagem ruim, tente de novo"); return; }
  Serial.println("Ok. Tire o dedo.");
  esperaTirar();
  Serial.println("Coloque o MESMO dedo de novo...");
  if (!esperaDedo(20000)) { Serial.println("Tempo esgotado"); return; }
  if (finger.image2Tz(2) != FINGERPRINT_OK) { Serial.println("Imagem ruim, tente de novo"); return; }
  uint8_t r = finger.createModel();
  if (r == FINGERPRINT_ENROLLMISMATCH) { Serial.println("As duas leituras não bateram. Tente de novo."); return; }
  if (r != FINGERPRINT_OK) { Serial.printf("Erro ao gerar o modelo (%d)\n", r); return; }

  tamModelo = SensorRaw::baixaModelo(SerialSensor, 1, modelo, sizeof modelo);
  if (!tamModelo) { Serial.println("ERRO: não consegui copiar o modelo do sensor (UpChar)"); return; }
  String b64 = base64::encode(modelo, tamModelo);
  Serial.printf("Modelo copiado: %d bytes (%d caracteres em base64)\n", tamModelo, b64.length());
  Serial.println(b64);
}

void gravar() {
  if (!tamModelo) { Serial.println("Capture primeiro (c)"); return; }
  if (!SensorRaw::enviaModelo(SerialSensor, 1, modelo, tamModelo, tamPacote)) { Serial.println("ERRO no DownChar"); return; }
  uint8_t r = finger.storeModel(1);
  Serial.println(r == FINGERPRINT_OK ? "Modelo devolvido ao sensor na posição 1. Agora teste com 'b'." : "ERRO ao gravar na posição 1");
}

void buscar() {
  Serial.println("Coloque o dedo...");
  if (!esperaDedo(60000)) { Serial.println("Tempo esgotado"); return; }
  if (finger.image2Tz(1) != FINGERPRINT_OK) { Serial.println("Imagem ruim"); return; }
  uint8_t r = finger.fingerSearch();
  if (r == FINGERPRINT_OK) Serial.printf("RECONHECIDO: posição %d, confiança %d\n", finger.fingerID, finger.confidence);
  else if (r == FINGERPRINT_NOTFOUND) Serial.println("Não reconhecido");
  else Serial.printf("Erro na busca (%d)\n", r);
  esperaTirar();
}

void setup() {
  Serial.begin(115200);
  delay(300);
  SerialSensor.begin(57600, SERIAL_8N1, 16, 17);
  finger.begin(57600);
  delay(200);
  if (finger.verifyPassword()) { Serial.println("\nSensor encontrado!"); info(); }
  else Serial.println("\nSensor NÃO encontrado: confira TX/RX invertidos, alimentação e baud (57600).");
  Serial.println("Comandos: i  c  l  g  b");
}

void loop() {
  if (!Serial.available()) return;
  char c = Serial.read();
  switch (c) {
    case 'i': info(); break;
    case 'c': capturar(); break;
    case 'l': Serial.println(finger.emptyDatabase() == FINGERPRINT_OK ? "Sensor limpo" : "Erro ao limpar"); break;
    case 'g': gravar(); break;
    case 'b': buscar(); break;
  }
}
