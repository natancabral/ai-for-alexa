import { useT } from "../i18n";
import { Check, Select } from "./ui";

export interface Voice {
  voice_enabled: boolean;
  wakeword_model: string;
  audio_input_device: string;
  audio_output_device: string;
}

export interface Device { id: string; name: string }

export default function VoiceForm({ value, onChange, inputs = [], outputs = [] }: {
  value: Voice;
  onChange: (v: Partial<Voice>) => void;
  inputs?: Device[];
  outputs?: Device[];
}) {
  const t = useT();
  const devices = (label: string, current: string, list: Device[], set: (v: string) => void) => list.length > 0 && (
    <Select label={label} value={current} onChange={(e) => set(e.target.value)}>
      <option value="">{t("voice.default")}</option>
      {list.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
    </Select>
  );
  return (
    <div className="space-y-3">
      <Check label={t("voice.enable")} checked={value.voice_enabled} onChange={(voice_enabled) => onChange({ voice_enabled })} />
      <Select label={t("voice.wakeword")} value={value.wakeword_model} onChange={(e) => onChange({ wakeword_model: e.target.value })}>
        {["hey_jarvis", "alexa", "hey_mycroft", "hey_rhasspy"].map((w) => <option key={w} value={w}>{w.replace("_", " ")}</option>)}
      </Select>
      {devices(t("voice.input"), value.audio_input_device, inputs, (audio_input_device) => onChange({ audio_input_device }))}
      {devices(t("voice.output"), value.audio_output_device, outputs, (audio_output_device) => onChange({ audio_output_device }))}
    </div>
  );
}
