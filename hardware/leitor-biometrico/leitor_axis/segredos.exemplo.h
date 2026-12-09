// Copie este arquivo para "segredos.h" (na mesma pasta) e preencha. O segredos.h NÃO vai para o GitHub.
#pragma once
// Senha da rede de configuração que o leitor cria (segure o BOOT 3 s). Obrigatória, 8 caracteres ou mais.
// Quem tiver essa senha pode trocar a rede e o endereço do Áxis do leitor: guarde com a Direção.
#define PORTAL_SENHA "troque-esta-senha"
// Opcional: rede e Áxis iniciais. Depois de gravado, tudo isso pode ser trocado pelo celular (modo configuração).
#define WIFI_SSID   "nome-da-rede"
#define WIFI_SENHA  "senha-da-rede"
// Teste local: o endereço do computador que roda o Áxis (npm run dev), ex.: "http://192.168.0.15:3123"
// Produção: o endereço do Áxis com https
#define AXIS_URL    "http://192.168.0.15:3123"
// Código de acesso que o Áxis mostra ao criar o leitor (Biometria → Criar leitor)
#define AXIS_TOKEN  "axl_cole_aqui_o_codigo"
