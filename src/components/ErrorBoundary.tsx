"use client";

import React, { Component, ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/Button";

interface ErrorBoundaryProps {
  children: ReactNode;
  fallback?: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

/**
 * Catches render errors in children so a failing tab/component cannot crash
 * the whole Admin Panel (or page). Shows a graceful fallback instead.
 */
function SectionError({ onRetry }: { onRetry: () => void }) {
  const t = useTranslations("common.sectionError");
  return (
    <div className="rounded-overlay border border-amber-200 bg-amber-50 p-6 text-center">
      <p className="text-sm font-bold text-amber-800">{t("title")}</p>
      <Button variant="unstyled"
        onClick={onRetry}
        className="mt-3 rounded-control bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
      >
        {t("retry")}
      </Button>
    </div>
  );
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(err: Error, info: React.ErrorInfo) {
    console.error("[ErrorBoundary] caught:", err, info);
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback ?? <SectionError onRetry={() => this.setState({ hasError: false })} />;
    }
    return this.props.children;
  }
}
