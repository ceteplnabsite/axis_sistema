/*
  LEITOR BIOMÉTRICO DO ÁXIS (ESP32) — versão 1: CADASTRO DE DIGITAIS
  1. Conecta no Wi-Fi e no Áxis (com o código de acesso do leitor).
  2. A cada 2 s pergunta ao Áxis se há pedido ("cadastrar a digital de Fulano").
  3. Lê o dedo duas vezes, gera o modelo, copia do sensor e envia ao Áxis (que guarda criptografado).
  Nada fica gravado no sensor: ele é só o "olho". (Na fase das listas, o Áxis devolve os modelos da turma.)

  Ligações: iguais às do teste_sensor (TX→GPIO16, RX→GPIO17). LED azul da placa = ocupado.
  Bibliotecas: "Adafruit Fingerprint Sensor Library" e "ArduinoJson" (v7).
  Antes de compilar: copie segredos.exemplo.h para segredos.h e preencha.
*/
#include <WiFi.h>
#include <HTTPClient.h>
#include <WiFiClientSecure.h>
#include <ArduinoJson.h>
#include <Adafruit_Fingerprint.h>
#include <base64.h>
#include "sensor_raw.h"
#include "segredos.h"

#ifndef LED_BUILTIN
#define LED_BUILTIN 2
#endif

HardwareSerial SerialSensor(2);
Adafruit_Fingerprint finger(&SerialSensor);
uint8_t modelo[4096];

// ---------- tela (por enquanto o Monitor Serial; depois um OLED) ----------
void tela(const String &l1, const String &l2 = "") {
  Serial.println("[TELA] " + l1 + (l2.length() ? " | " + l2 : ""));
}

// ---------- HTTP ----------
// As conexões são globais: o HTTPClient não pode sobreviver à conexão que ele usa (isso derrubava o ESP32).
WiFiClient clientePlano;
WiFiClientSecure clienteSeguro;

int http(const char *metodo, const String &caminho, const String &corpo, String &resposta) {
  String url = String(AXIS_URL) + caminho;
  bool https = url.startsWith("https");
  if (https) clienteSeguro.setInsecure();   // TODO produção: fixar o certificado
  int code;
  {
    HTTPClient h;
    h.setReuse(false);
    if (https) h.begin(clienteSeguro, url); else h.begin(clientePlano, url);
    h.setTimeout(8000);
    h.addHeader("Authorization", String("Bearer ") + AXIS_TOKEN);
    if (corpo.length()) h.addHeader("Content-Type", "application/json");
    code = strcmp(metodo, "POST") == 0 ? h.POST(corpo) : h.GET();
    resposta = code > 0 ? h.getString() : "";
    h.end();
  }
  return code;
}

void avisaEtapa(const String &id, const String &etapa) {
  String r; JsonDocument d; d["etapa"] = etapa; String c; serializeJson(d, c);
  http("POST", "/api/leitor/comando/" + id, c, r);
}

void respondeErro(const String &id, const String &erro) {
  String r; JsonDocument d; d["ok"] = false; d["erro"] = erro; String c; serializeJson(d, c);
  http("POST", "/api/leitor/comando/" + id, c, r);
  tela("Nao deu certo", erro);
}

// ---------- sensor ----------
bool esperaDedo(uint32_t timeoutMs) {
  uint32_t t0 = millis();
  while (millis() - t0 < timeoutMs) {
    if (finger.getImage() == FINGERPRINT_OK) return true;
    delay(80);
  }
  return false;
}
void esperaTirar(uint32_t timeoutMs = 10000) {
  uint32_t t0 = millis();
  while (finger.getImage() != FINGERPRINT_NOFINGER && millis() - t0 < timeoutMs) delay(80);
}

void cadastrar(const String &id, const String &nome, const String &dedo) {
  digitalWrite(LED_BUILTIN, HIGH);
  tela(nome, "Coloque o " + dedo);
  avisaEtapa(id, "Coloque o dedo no leitor (1a leitura)");
  if (!esperaDedo(30000)) { respondeErro(id, "Tempo esgotado: o dedo nao foi colocado"); return; }
  if (finger.image2Tz(1) != FINGERPRINT_OK) { respondeErro(id, "Imagem ruim na 1a leitura (limpe o dedo e o sensor)"); return; }
  tela("Retire o dedo");
  avisaEtapa(id, "Retire o dedo");
  esperaTirar();
  delay(400);
  tela(nome, "Coloque o MESMO dedo de novo");
  avisaEtapa(id, "Coloque o mesmo dedo de novo (2a leitura)");
  if (!esperaDedo(30000)) { respondeErro(id, "Tempo esgotado na 2a leitura"); return; }
  if (finger.image2Tz(2) != FINGERPRINT_OK) { respondeErro(id, "Imagem ruim na 2a leitura"); return; }
  uint8_t r = finger.createModel();
  if (r == FINGERPRINT_ENROLLMISMATCH) { respondeErro(id, "As duas leituras nao bateram (foi o mesmo dedo?)"); return; }
  if (r != FINGERPRINT_OK) { respondeErro(id, "Erro ao gerar o modelo no sensor"); return; }

  uint16_t tam = SensorRaw::baixaModelo(SerialSensor, 1, modelo, sizeof modelo);
  if (!tam) { respondeErro(id, "Nao consegui copiar o modelo do sensor"); return; }
  tela("Enviando ao Axis...");
  avisaEtapa(id, "Enviando ao Axis");
  JsonDocument d; d["ok"] = true; d["template"] = base64::encode(modelo, tam);
  String c, resp; serializeJson(d, c);
  int code = http("POST", "/api/leitor/comando/" + id, c, resp);
  if (code == 200) tela("Digital cadastrada!", nome);
  else tela("Falha ao enviar", String(code) + " " + resp);
  esperaTirar();
}

// ---------- principal ----------
void conectaWifi() {
  if (WiFi.status() == WL_CONNECTED) return;
  tela("Conectando ao Wi-Fi...");
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_SENHA);
  for (int i = 0; i < 40 && WiFi.status() != WL_CONNECTED; i++) delay(500);
  tela(WiFi.status() == WL_CONNECTED ? "Wi-Fi ok: " + WiFi.localIP().toString() : "Sem Wi-Fi (tentando de novo)");
}

void setup() {
  Serial.begin(115200);
  pinMode(LED_BUILTIN, OUTPUT);
  SerialSensor.begin(57600, SERIAL_8N1, 16, 17);
  finger.begin(57600);
  delay(200);
  if (!finger.verifyPassword()) { tela("Sensor NAO encontrado", "confira as ligacoes"); while (true) delay(1000); }
  tela("Sensor ok");
  conectaWifi();
  String r;
  int code = http("GET", "/api/leitor/ping", "", r);
  tela(code == 200 ? "Axis ok" : "Axis recusou (" + String(code) + ")", r);
}

uint32_t ultimo = 0;
void loop() {
  if (millis() - ultimo < 2000) return;
  ultimo = millis();
  conectaWifi();
  if (WiFi.status() != WL_CONNECTED) return;
  digitalWrite(LED_BUILTIN, LOW);

  String resp;
  int code = http("GET", "/api/leitor/comando", "", resp);
  if (code == 204) return;                       // nada a fazer
  if (code == 401) { tela("Codigo de acesso invalido", "gere um novo no Axis"); delay(10000); return; }
  if (code != 200) { tela("Axis indisponivel", String(code)); return; }

  JsonDocument d;
  if (deserializeJson(d, resp)) return;
  String id = d["id"] | "", tipo = d["tipo"] | "", nome = d["nome"] | "", dedo = d["dedoTexto"] | "";
  if (tipo == "CADASTRAR") cadastrar(id, nome, dedo);
  else respondeErro(id, "Pedido desconhecido: " + tipo);
  digitalWrite(LED_BUILTIN, LOW);
}
