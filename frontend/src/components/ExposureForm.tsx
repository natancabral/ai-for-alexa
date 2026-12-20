import { useT } from "../i18n";
import type { Entity } from "../types";
import { Check } from "./ui";

export const DOMAINS = ["light", "switch", "climate", "media_player", "fan", "cover", "scene", "script",
  "sensor", "binary_sensor", "lock", "alarm_control_panel"];

export interface Exposure {
  exposed_domains: string[];
  confirm_domains: string[];
  blocked_entities: string[];
}

const toggle = (list: string[], item: string, on: boolean) =>
  on ? [...new Set([...list, item])] : list.filter((x) => x !== item);

export default function ExposureForm({ entities, value, onChange }: {
  entities: Entity[];
  value: Exposure;
  onChange: (v: Exposure) => void;
}) {
  const t = useT();
  const areas = new Map<string, Entity[]>();
  for (const entity of entities) {
    const area = entity.area ?? t("home.noArea");
    areas.set(area, [...(areas.get(area) ?? []), entity]);
  }
  return (
    <div className="space-y-4">
      {(["exposed_domains", "confirm_domains"] as const).map((field) => (
        <fieldset key={field}>
          <legend className="mb-1 text-sm font-medium">{t(field === "exposed_domains" ? "exposure.domains" : "exposure.confirm")}</legend>
          <div className="grid grid-cols-2 gap-1 sm:grid-cols-3">
            {(field === "exposed_domains" ? DOMAINS : ["lock", "alarm_control_panel", "cover", "switch", "climate"]).map((d) => (
              <Check key={d} label={d} checked={value[field].includes(d)} onChange={(on) => onChange({ ...value, [field]: toggle(value[field], d, on) })} />
            ))}
          </div>
        </fieldset>
      ))}
      {entities.length > 0 && <p className="text-sm font-medium">{t("exposure.entities")}</p>}
      {[...areas].map(([area, list]) => (
        <fieldset key={area}>
          <legend className="text-sm text-muted">{area}</legend>
          <div className="grid gap-1 sm:grid-cols-2">
            {list.filter((e) => value.exposed_domains.includes(e.domain)).map((e) => (
              <Check key={e.entity_id} label={e.name} checked={!value.blocked_entities.includes(e.entity_id)}
                onChange={(on) => onChange({ ...value, blocked_entities: toggle(value.blocked_entities, e.entity_id, !on) })} />
            ))}
          </div>
        </fieldset>
      ))}
    </div>
  );
}
