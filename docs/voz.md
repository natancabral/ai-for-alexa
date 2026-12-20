# Voz

**Local** (microfone do servidor): palavra de ativação → Whisper → agente → Piper. Exige Linux com `/dev/snd`. Ative no assistente ou em Configurações; os modelos são baixados para `/data/models` no primeiro uso.

**Navegador**: segure o botão do microfone. O navegador só libera o microfone em HTTPS ou `localhost` (use Tailscale Serve, por exemplo). A resposta em áudio exige que a voz do Piper já tenha sido baixada ("Baixar modelos").

Em CPU fraca use o Whisper `base` (padrão) ou `tiny`. Palavras disponíveis: hey jarvis, alexa, hey mycroft, hey rhasspy.

Licenças: Piper é GPL-3.0; os modelos do openWakeWord são CC BY-NC-SA 4.0.
