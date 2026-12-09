# Leitor biométrico do Áxis (ESP32)

Dois sketches para a Arduino IDE (placa **ESP32 Dev Module**):

| Pasta | Para quê |
|---|---|
| `teste_sensor/` | Testar o sensor sozinho, pelo Monitor Serial. Prova que o modelo da digital sai do sensor e volta para ele. |
| `leitor_axis/` | O leitor de verdade: conecta no Áxis e cadastra as digitais pedidas na tela **Biometria**. |

## Ligações (sensor → ESP32)

| Sensor | ESP32 |
|---|---|
| VCC | 3V3 (AS608, R503) ou VIN/5V (R307, FPM10A); veja a etiqueta do seu modelo |
| GND | GND |
| TX | GPIO16 |
| RX | GPIO17 |

Bibliotecas: **Adafruit Fingerprint Sensor Library** e **ArduinoJson** (v7).

## Passo a passo

1. Grave o `teste_sensor`, abra o Monitor Serial (115200) e rode: `i`, `c`, `l`, `g`, `b`.
   Se o `b` reconhecer a posição 1, está tudo certo.
2. No Áxis: **Biometria → Criar leitor**. Copie o código que aparece (só aparece uma vez).
3. Em `leitor_axis/`, copie `segredos.exemplo.h` para `segredos.h` e preencha Wi-Fi, endereço do Áxis e o código.
4. Grave o `leitor_axis`. No Monitor Serial deve aparecer "Axis ok", e na tela Biometria o leitor fica "conectado".
5. Na tela Biometria, escolha o leitor e a turma, clique em **Cadastrar** num estudante e siga o leitor.
