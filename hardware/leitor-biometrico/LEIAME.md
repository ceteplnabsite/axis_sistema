# Leitor biométrico do Áxis (ESP32)

Dois sketches para a Arduino IDE (placa **ESP32 Dev Module**):

| Pasta | Para quê |
|---|---|
| `teste_sensor/` | Testar o sensor sozinho, pelo Monitor Serial. Prova que o modelo da digital sai do sensor e volta para ele. |
| `leitor_axis/` | O leitor de verdade: conecta no Áxis e cadastra as digitais pedidas na tela **Biometria**. |

## Ligações (sensor → ESP32)

| Sensor | Liga em |
|---|---|
| 3V3 / VCC | Fonte de **3,3 V** à parte (ex.: pino 3.3V de um Arduino). Confira na plaquinha: o **DY50-2V1 (chip AS608) é 3,3 V**, não 5 V |
| GND | GND da fonte **e** GND do ESP32 (terra em comum, obrigatório) |
| TX | GPIO16 (RX2) do ESP32 |
| RX | GPIO17 (TX2) do ESP32 |
| T-OUT, T-3V3 | soltos |

Testado em 09/12/2026 com DY50-2V1: alimentar o sensor pelo 3V3 ou VIN do próprio ESP32 derrubou o USB da placa;
com fonte separada de 3,3 V e terra em comum funcionou (modelo de 1.536 bytes, reconhecimento com confiança 449).

Bibliotecas: **Adafruit Fingerprint Sensor Library** e **ArduinoJson** (v7).

## Passo a passo

1. Grave o `teste_sensor`, abra o Monitor Serial (115200) e rode: `i`, `c`, `l`, `g`, `b`.
   Se o `b` reconhecer a posição 1, está tudo certo.
2. No Áxis: **Biometria → Criar leitor**. Copie o código que aparece (só aparece uma vez).
3. Em `leitor_axis/`, copie `segredos.exemplo.h` para `segredos.h` e preencha Wi-Fi, endereço do Áxis e o código.
4. Grave o `leitor_axis`. No Monitor Serial deve aparecer "Axis ok", e na tela Biometria o leitor fica "conectado".
5. Na tela Biometria, escolha o leitor e a turma, clique em **Cadastrar** num estudante e siga o leitor.
