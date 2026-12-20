import { useT } from "../i18n";

/** Sem o Skill ID salvo, o servidor recusa todos os pedidos da Alexa. */
export default function SkillIdHelp({ value }: { value: string }) {
  const t = useT();
  return (<>
    <a className="block text-sm text-brand underline" href="https://developer.amazon.com/alexa/console/ask" target="_blank" rel="noreferrer">
      {t("alexa.skillIdLink")} ↗
    </a>
    <p className="text-sm text-muted">{t("alexa.skillIdHelp")}</p>
    {!value.trim() && <p role="alert" className="text-sm text-amber-600">{t("alexa.skillIdMissing")}</p>}
  </>);
}
