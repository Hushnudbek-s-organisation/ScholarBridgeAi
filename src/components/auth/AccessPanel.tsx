"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { ArrowLeft, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import "./access.css";

interface Props {
  mode: "login" | "signup";
  title: string;
  titleId: string;
  onClose?: () => void;
  onBack?: () => void;
  backLabel?: string;
  children: ReactNode;
}

function Mark() {
  return <span className="sb-access-mark"><i aria-hidden />ScholarBridge<span>AI</span></span>;
}

export function AccessPanel({ mode, title, titleId, onClose, onBack, backLabel, children }: Props) {
  const t = useTranslations("picker");
  const joining = mode === "signup";
  return (
    <div className="sb-access" data-screen={mode}>
      <div className="sb-access-panel">
        <div className="sb-access-form">
          <div className="sb-access-top">
            {onBack && <Button variant="unstyled" className="sb-access-back" onClick={onBack}>
              <ArrowLeft size={16} aria-hidden />{backLabel}
            </Button>}
            <Mark />
            {onClose && <Button variant="unstyled" onClick={onClose} aria-label={t("close")} className="sb-access-close">
              <X size={19} aria-hidden />
            </Button>}
          </div>
          <div className="sb-access-inner">
            <h2 id={titleId}>{title}</h2>
            {children}
          </div>
        </div>
        <div className="sb-access-scene" aria-hidden>
          <Mark />
          <div className="sb-access-copy">
            <strong>{joining ? t("journeyTitle") : t("welcomeBack")}</strong>
            <p>{joining ? t("journeyText") : t("welcomeText")}</p>
          </div>
          <span className="sb-access-landscape" />
        </div>
      </div>
    </div>
  );
}
