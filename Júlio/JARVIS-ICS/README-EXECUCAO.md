# JARVIS AI — ICS

## Backend
1. Entre em `backend/`.
2. Execute `npm install`.
3. Copie `.env.example` para `.env`.
4. Configure `GROQ_API_KEY` com uma chave NOVA (revogue qualquer chave que tenha sido publicada em conversas ou commits).
5. Execute `npm start`.
6. Teste `http://localhost:3000/api/health`.

## Frontend
Sirva a pasta raiz com uma extensão de servidor local (ex.: Live Server). A API assume `http://localhost:3000` quando aberta em localhost por outra porta.

## Voz
O seletor oferece até cinco vozes `pt-*` fornecidas pelo navegador/SO. A lista pode variar por dispositivo. Instale vozes adicionais de português nas configurações de voz do sistema se aparecerem menos opções. O reconhecimento por Web Speech API depende de suporte e permissão do navegador.

## Segurança
Não publique `.env`. Configure `CORS_ORIGIN` para os domínios reais antes de publicar. O histórico atual é temporário em memória e será perdido ao reiniciar o backend.
