import { ArrowRight, Mic } from "lucide-react";
import { useLocale } from "next-intl";
import { Button } from "@/components/ui/Button";

const copy = {
  uz: ["Suhbat mashqlari", "IELTS, viza va boshqa suhbatlar", "Ochish"],
  en: ["Speaking practice", "IELTS, visa interviews and more", "Open"],
  ru: ["Разговорная практика", "IELTS, визовые интервью и другие беседы", "Открыть"],
};
const heights = [6, 11, 8, 16, 27, 15, 36, 21, 10, 17, 42, 28, 13, 24, 12, 7, 15, 9, 5];

function Wave() {
  return <span className="sb-speech-wave">{heights.map((height, i) =>
    <i key={i} style={{ height, animationDelay: -i * 0.124 + "s" }} />
  )}</span>;
}

export function SpeakingShortcut({ onOpen }: { onOpen: () => void }) {
  const locale = useLocale();
  const [title, description, open] = copy[locale === "ru" || locale === "en" ? locale : "uz"];
  return (
    <Button variant="unstyled" className="sb-speech-card" onClick={onOpen} data-testid="speaking-shortcut">
      <span className="sb-speech-label"><Mic size={22} aria-hidden />{locale === "uz" ? "Suhbat" : locale === "ru" ? "Устная речь" : "Speaking"}</span>
      <span className="sb-speech-art" aria-hidden><Wave /><span className="sb-speech-photo" /><Wave /></span>
      <span className="sb-speech-copy"><strong>{title}</strong><span>{description}</span></span>
      <span className="sb-speech-open">{open}<ArrowRight size={17} aria-hidden /></span>
    </Button>
  );
}
