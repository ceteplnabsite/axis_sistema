// Configuração de rede do leitor, sem precisar regravar o programa.
//  - Guarda até 5 redes Wi-Fi (e o endereço/código do Áxis) na memória do ESP32.
//  - Conecta sozinho na rede conhecida de melhor sinal (WiFiMulti).
//  - Modo configuração: se não achar nenhuma rede conhecida ao ligar, ou se o botão BOOT ficar apertado 3 s,
//    o leitor cria a rede "Leitor-Axis-XXXX" (senha PORTAL_SENHA do segredos.h). Conecte o celular nela:
//    a página abre sozinha (ou acesse http://192.168.4.1). O LED azul pisca rápido enquanto isso.
#pragma once
#include <WiFi.h>
#include <WiFiMulti.h>
#include <WebServer.h>
#include <DNSServer.h>
#include <Preferences.h>
#include "segredos.h"

#ifndef PORTAL_SENHA
#error "Defina PORTAL_SENHA (8 caracteres ou mais) no segredos.h: é a senha da rede de configuração do leitor"
#endif

namespace Rede {

const int MAX_REDES = 5;
const int PINO_BOOT = 0;

struct Config { String ssid[MAX_REDES], senha[MAX_REDES]; int n = 0; String url, token; };
Config cfg;
Preferences prefs;
WiFiMulti multi;

inline void salva() {
  prefs.begin("axis", false);
  prefs.putInt("n", cfg.n);
  for (int i = 0; i < MAX_REDES; i++) {
    prefs.putString(("s" + String(i)).c_str(), i < cfg.n ? cfg.ssid[i] : "");
    prefs.putString(("p" + String(i)).c_str(), i < cfg.n ? cfg.senha[i] : "");
  }
  prefs.putString("url", cfg.url);
  prefs.putString("token", cfg.token);
  prefs.end();
}

inline void carrega() {
  prefs.begin("axis", true);
  bool tem = prefs.isKey("n");
  cfg.n = prefs.getInt("n", 0);
  for (int i = 0; i < cfg.n && i < MAX_REDES; i++) {
    cfg.ssid[i] = prefs.getString(("s" + String(i)).c_str(), "");
    cfg.senha[i] = prefs.getString(("p" + String(i)).c_str(), "");
  }
  cfg.url = prefs.getString("url", "");
  cfg.token = prefs.getString("token", "");
  prefs.end();
  if (!tem) {                                  // primeira vez: usa o que veio no segredos.h
#if defined(WIFI_SSID) && defined(WIFI_SENHA)
    if (strlen(WIFI_SSID)) { cfg.ssid[0] = WIFI_SSID; cfg.senha[0] = WIFI_SENHA; cfg.n = 1; }
#endif
#ifdef AXIS_URL
    cfg.url = AXIS_URL;
#endif
#ifdef AXIS_TOKEN
    cfg.token = AXIS_TOKEN;
#endif
    salva();
  }
}

// Põe a rede no começo da lista (a mais recente); se já existia, só atualiza a senha.
inline void adicionaRede(const String &ssid, const String &senha) {
  int achou = -1;
  for (int i = 0; i < cfg.n; i++) if (cfg.ssid[i] == ssid) achou = i;
  int ate = achou >= 0 ? achou : min(cfg.n, MAX_REDES - 1);
  for (int i = ate; i > 0; i--) { cfg.ssid[i] = cfg.ssid[i - 1]; cfg.senha[i] = cfg.senha[i - 1]; }
  cfg.ssid[0] = ssid; cfg.senha[0] = senha;
  if (achou < 0 && cfg.n < MAX_REDES) cfg.n++;
  salva();
}

inline void apagaRede(int k) {
  if (k < 0 || k >= cfg.n) return;
  for (int i = k; i < cfg.n - 1; i++) { cfg.ssid[i] = cfg.ssid[i + 1]; cfg.senha[i] = cfg.senha[i + 1]; }
  cfg.n--;
  salva();
}

// Tenta conectar em alguma rede conhecida (a de melhor sinal). true = conectado.
inline bool conecta(uint32_t esperaMs = 15000) {
  if (WiFi.status() == WL_CONNECTED) return true;
  if (!cfg.n) return false;
  WiFi.mode(WIFI_STA);
  multi = WiFiMulti();
  for (int i = 0; i < cfg.n; i++) multi.addAP(cfg.ssid[i].c_str(), cfg.senha[i].c_str());
  return multi.run(esperaMs) == WL_CONNECTED;
}

// Botão BOOT apertado por 3 s?
inline bool pediuConfiguracao() {
  if (digitalRead(PINO_BOOT) != LOW) return false;
  uint32_t t0 = millis();
  while (digitalRead(PINO_BOOT) == LOW) { if (millis() - t0 > 3000) return true; delay(20); }
  return false;
}

inline String esc(const String &s) {
  String r; r.reserve(s.length());
  for (char c : s) {
    if (c == '<') r += "&lt;"; else if (c == '>') r += "&gt;"; else if (c == '&') r += "&amp;";
    else if (c == '"') r += "&quot;"; else if (c == '\'') r += "&#39;"; else r += c;
  }
  return r;
}

// ---------- modo configuração ----------
inline void portal(void (*tela)(const String &, const String &), int pinoLed) {
  uint8_t mac[6]; WiFi.macAddress(mac);
  char nome[24]; snprintf(nome, sizeof nome, "Leitor-Axis-%02X%02X", mac[4], mac[5]);
  WiFi.disconnect(true);
  WiFi.mode(WIFI_AP_STA);
  WiFi.softAP(nome, PORTAL_SENHA);
  DNSServer dns; dns.start(53, "*", WiFi.softAPIP());
  WebServer srv(80);
  tela(String("CONFIGURACAO: rede ") + nome, "abra http://192.168.4.1 no celular");

  String aviso;
  auto pagina = [&]() {
    int n = WiFi.scanNetworks();
    String h = F("<!doctype html><html lang=pt-br><meta charset=utf-8><meta name=viewport content='width=device-width,initial-scale=1'>"
      "<title>Leitor Áxis</title><style>body{font-family:system-ui;margin:16px;max-width:520px;color:#1e293b}"
      "h1{font-size:20px}h2{font-size:16px;margin-top:24px}input,select,button{font-size:16px;padding:10px;width:100%;box-sizing:border-box;margin:4px 0;border-radius:10px;border:1px solid #cbd5e1}"
      "button{background:#4f46e5;color:#fff;border:0}.b2{background:#e2e8f0;color:#1e293b}.av{background:#ecfdf5;border:1px solid #a7f3d0;padding:10px;border-radius:10px}"
      "li{margin:6px 0}small{color:#64748b}</style><h1>Leitor biométrico do Áxis</h1>");
    if (aviso.length()) h += "<p class=av>" + esc(aviso) + "</p>";
    h += F("<h2>Adicionar rede Wi-Fi</h2><form method=post action=/rede><select name=s>");
    for (int i = 0; i < n; i++) {
      String s = WiFi.SSID(i); if (!s.length()) continue;
      h += "<option value=\"" + esc(s) + "\">" + esc(s) + " (sinal " + String(constrain(2 * (WiFi.RSSI(i) + 100), 0, 100)) + "%)</option>";
    }
    h += F("</select><small>Rede escondida? Digite o nome:</small><input name=o placeholder='nome da rede (opcional)'>"
      "<input name=p type=password placeholder='senha da rede'><button>Salvar rede</button></form>");
    h += F("<h2>Redes guardadas</h2><small>O leitor usa a de melhor sinal.</small><ul>");
    for (int i = 0; i < cfg.n; i++)
      h += "<li>" + esc(cfg.ssid[i]) + " <a href='/apagar?i=" + String(i) + "' onclick=\"return confirm('Apagar esta rede?')\">apagar</a></li>";
    if (!cfg.n) h += F("<li>nenhuma</li>");
    h += F("</ul><h2>Áxis</h2><form method=post action=/axis><small>Endereço</small><input name=u value=\"");
    h += esc(cfg.url) + F("\"><small>Código de acesso do leitor ");
    h += cfg.token.length() > 8 ? "(atual termina em …" + esc(cfg.token.substring(cfg.token.length() - 4)) + "; deixe em branco para manter)" : String("(não configurado)");
    h += F("</small><input name=t type=password placeholder='axl_...'><button>Salvar Áxis</button></form>"
      "<h2>Terminar</h2><form method=post action=/sair><button class=b2>Sair da configuração e ligar o leitor</button></form></html>");
    WiFi.scanDelete();
    srv.send(200, "text/html; charset=utf-8", h);
  };
  srv.on("/", HTTP_GET, pagina);
  srv.on("/rede", HTTP_POST, [&]() {
    String s = srv.arg("o"); s.trim(); if (!s.length()) s = srv.arg("s");
    if (s.length()) {
      adicionaRede(s, srv.arg("p"));
      WiFi.begin(s.c_str(), srv.arg("p").c_str());
      uint32_t t0 = millis(); while (WiFi.status() != WL_CONNECTED && millis() - t0 < 12000) delay(200);
      aviso = WiFi.status() == WL_CONNECTED ? "Rede \"" + s + "\" salva e testada: conectou!" : "Rede \"" + s + "\" salva, mas NAO conectou agora (senha errada ou fora de alcance?).";
    }
    pagina();
  });
  srv.on("/apagar", HTTP_GET, [&]() { apagaRede(srv.arg("i").toInt()); aviso = "Rede apagada."; pagina(); });
  srv.on("/axis", HTTP_POST, [&]() {
    String u = srv.arg("u"); u.trim(); while (u.endsWith("/")) u.remove(u.length() - 1);
    if (u.startsWith("http")) cfg.url = u;
    String t = srv.arg("t"); t.trim(); if (t.length()) cfg.token = t;
    salva(); aviso = "Dados do Áxis salvos."; pagina();
  });
  bool sair = false;
  srv.on("/sair", HTTP_POST, [&]() { srv.send(200, "text/html; charset=utf-8", F("<meta charset=utf-8><p style='font-family:system-ui'>Pronto. O leitor vai reiniciar e conectar.</p>")); sair = true; });
  srv.onNotFound([&]() { srv.sendHeader("Location", "http://192.168.4.1/"); srv.send(302); });   // abre a página sozinha no celular
  srv.begin();

  uint32_t t0 = millis(), pisca = 0;
  while (!sair && millis() - t0 < 10UL * 60 * 1000) {        // 10 minutos sem terminar: reinicia e tenta as redes
    dns.processNextRequest(); srv.handleClient();
    if (millis() - pisca > 150) { pisca = millis(); digitalWrite(pinoLed, !digitalRead(pinoLed)); }
    delay(2);
  }
  delay(500);
  ESP.restart();
}

} // namespace Rede
