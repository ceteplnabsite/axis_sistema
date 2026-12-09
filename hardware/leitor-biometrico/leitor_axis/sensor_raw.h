// Protocolo "cru" dos sensores AS608 / R307 / R503 / FPM10A, para o que a biblioteca da Adafruit não faz:
// copiar o modelo da digital do sensor para o ESP32 (UpChar) e do ESP32 para o sensor (DownChar).
#pragma once
#include <Arduino.h>

namespace SensorRaw {

static const uint8_t PID_COMANDO = 0x01, PID_DADOS = 0x02, PID_RESPOSTA = 0x07, PID_FIM = 0x08;

inline void limpa(Stream &s) { while (s.available()) s.read(); }

inline void enviaPacote(Stream &s, uint8_t pid, const uint8_t *dados, uint16_t n) {
  uint16_t len = n + 2;
  uint8_t cab[9] = {0xEF, 0x01, 0xFF, 0xFF, 0xFF, 0xFF, pid, (uint8_t)(len >> 8), (uint8_t)(len & 0xFF)};
  s.write(cab, 9);
  uint16_t soma = pid + (len >> 8) + (len & 0xFF);
  for (uint16_t i = 0; i < n; i++) { s.write(dados[i]); soma += dados[i]; }
  s.write((uint8_t)(soma >> 8)); s.write((uint8_t)(soma & 0xFF));
}

// Lê um pacote. Devolve o PID (ou -1 se deu tempo esgotado / checksum errado). n = bytes de dados lidos.
inline int lePacote(Stream &s, uint8_t *buf, uint16_t max, uint16_t &n, uint32_t timeoutMs = 1500) {
  uint32_t t0 = millis();
  auto le = [&](uint8_t &b) -> bool {
    while (!s.available()) { if (millis() - t0 > timeoutMs) return false; delay(1); }
    b = s.read(); return true;
  };
  uint8_t b, ant = 0;
  while (true) { if (!le(b)) return -1; if (ant == 0xEF && b == 0x01) break; ant = b; }
  uint8_t h[7];
  for (int i = 0; i < 7; i++) if (!le(h[i])) return -1;          // 4 endereço + pid + 2 tamanho
  uint8_t pid = h[4];
  uint16_t len = (h[5] << 8) | h[6];
  if (len < 2) return -1;
  uint16_t soma = pid + h[5] + h[6];
  n = 0;
  for (uint16_t i = 0; i < len - 2; i++) {
    if (!le(b)) return -1;
    soma += b;
    if (n < max) buf[n++] = b;
  }
  uint8_t c1, c2;
  if (!le(c1) || !le(c2)) return -1;
  if (((c1 << 8) | c2) != soma) return -1;
  return pid;
}

// Copia o modelo do CharBuffer (1 ou 2) do sensor para 'saida'. Devolve o tamanho (0 = falhou).
inline uint16_t baixaModelo(Stream &s, uint8_t buffer, uint8_t *saida, uint16_t max) {
  limpa(s);
  uint8_t cmd[2] = {0x08, buffer};                                    // UpChar
  enviaPacote(s, PID_COMANDO, cmd, 2);
  uint8_t resp[16]; uint16_t n;
  if (lePacote(s, resp, sizeof resp, n) != PID_RESPOSTA || n < 1 || resp[0] != 0x00) return 0;
  uint16_t total = 0;
  while (true) {
    uint16_t m;
    int pid = lePacote(s, saida + total, max - total, m);
    if (pid < 0) return 0;
    total += m;
    if (pid == PID_FIM) return total;
    if (pid != PID_DADOS || total >= max) return 0;
  }
}

// Envia um modelo para o CharBuffer (1 ou 2) do sensor. tamPacote = 32/64/128/256 (do getParameters).
inline bool enviaModelo(Stream &s, uint8_t buffer, const uint8_t *dados, uint16_t tam, uint16_t tamPacote) {
  limpa(s);
  uint8_t cmd[2] = {0x09, buffer};                                    // DownChar
  enviaPacote(s, PID_COMANDO, cmd, 2);
  uint8_t resp[16]; uint16_t n;
  if (lePacote(s, resp, sizeof resp, n) != PID_RESPOSTA || n < 1 || resp[0] != 0x00) return false;
  for (uint16_t off = 0; off < tam; off += tamPacote) {
    uint16_t pedaco = min<uint16_t>(tamPacote, tam - off);
    enviaPacote(s, off + pedaco >= tam ? PID_FIM : PID_DADOS, dados + off, pedaco);
  }
  delay(50);
  return true;
}

// Compara o modelo do CharBuffer1 com o do CharBuffer2 (comando Match, 0x03).
// Devolve 1 = mesma digital, 0 = diferentes, -1 = falha de comunicação. 'pontuacao' = semelhança dada pelo sensor.
inline int comparaBuffers(Stream &s, uint16_t &pontuacao) {
  limpa(s);
  uint8_t cmd[1] = {0x03};
  enviaPacote(s, PID_COMANDO, cmd, 1);
  uint8_t resp[8]; uint16_t n;
  if (lePacote(s, resp, sizeof resp, n) != PID_RESPOSTA || n < 1) return -1;
  pontuacao = n >= 3 ? (resp[1] << 8) | resp[2] : 0;
  if (resp[0] == 0x00) return 1;
  if (resp[0] == 0x08) return 0;
  return -1;
}

} // namespace SensorRaw
