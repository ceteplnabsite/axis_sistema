/*
  LEITOR BIOMÉTRICO DO ÁXIS (ESP32) — versão 1: CADASTRO DE DIGITAIS
  1. Conecta no Wi-Fi e no Áxis (com o código de acesso do leitor).
  2. A cada 2 s pergunta ao Áxis se há pedido ("cadastrar a digital de Fulano").
  3. Lê o dedo duas vezes, gera o modelo e copia do sensor.
  4. Confere se essa digital já está cadastrada para outra pessoa: o Áxis manda as digitais em páginas e o
     sensor compara uma a uma (comando Match). Se achar igual, avisa o Áxis e NÃO salva.
  5. Envia o modelo ao Áxis (que guarda criptografado).
  Nada fica gravado no sensor: ele é só o "olho". (Na fase das listas, o Áxis devolve os modelos da turma.)

  Rede: não precisa regravar o programa para trocar de Wi-Fi. Segure o botão BOOT por 3 s (ou ligue sem rede
  configurada): o leitor cria a rede "Leitor-Axis-XXXX" (senha PORTAL_SENHA); conecte o celular e escolha a rede.
  Guarda até 5 redes e usa a de melhor sinal. Detalhes em config_rede.h.

  Ligações: iguais às do teste_sensor (TX→GPIO16, RX→GPIO17). LED azul da placa = ocupado.
  Bibliotecas: "Adafruit Fingerprint Sensor Library" e "ArduinoJson" (v7).
  Antes de compilar: copie segredos.exemplo.h para segredos.h e defina ao menos PORTAL_SENHA.
*/
#include <WiFi.h>
#include <HTTPClient.h>
#include <WiFiClientSecure.h>
#include <ArduinoJson.h>
#include <Adafruit_Fingerprint.h>
#include <base64.h>
#include <mbedtls/base64.h>
#include "sensor_raw.h"
#include "segredos.h"
#include "config_rede.h"

#ifndef LED_BUILTIN
#define LED_BUILTIN 2
#endif

HardwareSerial SerialSensor(2);
Adafruit_Fingerprint finger(&SerialSensor);
uint8_t modelo[4096];      // a digital nova
uint8_t outra[4096];       // a digital cadastrada que está sendo comparada
uint16_t tamPacote = 128;  // tamanho do pacote de dados do sensor (lido no início)

// ---------- tela (por enquanto o Monitor Serial; depois um OLED) ----------
void tela(const String &l1, const String &l2 = "") {
  Serial.println("[TELA] " + l1 + (l2.length() ? " | " + l2 : ""));
}

// ---------- HTTP ----------
// As conexões são globais: o HTTPClient não pode sobreviver à conexão que ele usa (isso derrubava o ESP32).
WiFiClient clientePlano;
WiFiClientSecure clienteSeguro;

int http(const char *metodo, const String &caminho, const String &corpo, String &resposta) {
  String url = Rede::cfg.url + caminho;
  bool https = url.startsWith("https");
  if (https) clienteSeguro.setInsecure();   // TODO produção: fixar o certificado
  int code;
  {
    HTTPClient h;
    h.setReuse(false);
    if (https) h.begin(clienteSeguro, url); else h.begin(clientePlano, url);
    h.setTimeout(8000);
    h.addHeader("Authorization", String("Bearer ") + Rede::cfg.token);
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

// Compara a digital nova (que está no CharBuffer1) com todas as já cadastradas.
// Devolve true se pode salvar. Se achou igual ou deu erro, já avisou o Áxis e devolve false.
bool conferirRepetida(const String &id) {
  tela("Conferindo se a digital", "ja existe...");
  int total = -1, conferidas = 0;
  for (int pagina = 0; pagina < 1000; pagina++) {
    String resp;
    int code = http("GET", "/api/leitor/comando/" + id + "/conferir?pagina=" + String(pagina), "", resp);
    if (code != 200) { respondeErro(id, "Falha ao buscar as digitais para conferir (" + String(code) + ")"); return false; }
    JsonDocument d;
    if (deserializeJson(d, resp)) { respondeErro(id, "Resposta invalida ao conferir"); return false; }
    resp = "";                                   // libera a memória antes de comparar
    total = d["total"] | 0;
    for (JsonObject it : d["itens"].as<JsonArray>()) {
      const char *b64 = it["t"] | "";
      size_t tam = 0;
      if (mbedtls_base64_decode(outra, sizeof outra, &tam, (const uint8_t *)b64, strlen(b64)) != 0 || !tam) continue;
      if (!SensorRaw::enviaModelo(SerialSensor, 2, outra, tam, tamPacote)) { respondeErro(id, "Erro ao carregar digital no sensor"); return false; }
      uint16_t pontos = 0;
      int r = SensorRaw::comparaBuffers(SerialSensor, pontos);
      if (r < 0) { respondeErro(id, "Erro do sensor ao comparar"); return false; }
      conferidas++;
      if (r == 1) {
        String c, x; JsonDocument e; e["ok"] = false; e["duplicada"] = it["id"].as<const char *>(); e["pontuacao"] = pontos;
        serializeJson(e, c);
        http("POST", "/api/leitor/comando/" + id, c, x);
        tela("DIGITAL JA CADASTRADA", "para outra pessoa - nao salva");
        return false;
      }
    }
    if (d["fim"] | true) break;
  }
  tela("Conferida: nenhuma igual", String(conferidas) + " de " + String(total));
  return true;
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
  if (!conferirRepetida(id)) { esperaTirar(); return; }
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
  if (Rede::conecta()) tela("Wi-Fi ok: " + WiFi.SSID() + " " + WiFi.localIP().toString());
  else tela("Sem Wi-Fi (tentando de novo)", "segure o BOOT 3 s para configurar a rede");
}

void setup() {
  Serial.begin(115200);
  pinMode(LED_BUILTIN, OUTPUT);
  pinMode(Rede::PINO_BOOT, INPUT_PULLUP);
  Rede::carrega();
  SerialSensor.begin(57600, SERIAL_8N1, 16, 17);
  finger.begin(57600);
  delay(200);
  if (!finger.verifyPassword()) { tela("Sensor NAO encontrado", "confira as ligacoes"); while (true) delay(1000); }
  if (finger.getParameters() == FINGERPRINT_OK && finger.packet_len) tamPacote = finger.packet_len;
  finger.emptyDatabase();   // nada fica guardado no sensor: as digitais ficam (criptografadas) no Áxis
  tela("Sensor ok");
  // nunca configurado (sem rede ou sem código do Áxis): abre o modo configuração.
  // Se só não achou a rede agora (ex.: roteador ainda ligando depois de faltar luz), segue tentando; BOOT 3 s abre a configuração.
  if (!Rede::cfg.n || !Rede::cfg.token.length() || !Rede::cfg.url.length()) Rede::portal(tela, LED_BUILTIN);
  conectaWifi();
  String r;
  int code = http("GET", "/api/leitor/ping", "", r);
  tela(code == 200 ? "Axis ok" : "Axis recusou (" + String(code) + ")", r);
}

uint32_t ultimo = 0;
void loop() {
  if (Rede::pediuConfiguracao()) Rede::portal(tela, LED_BUILTIN);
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
