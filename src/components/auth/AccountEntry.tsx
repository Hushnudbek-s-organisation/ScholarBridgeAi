"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { ProfilePicker } from "@/components/ProfilePicker";
import type { GoogleSignup } from "@/lib/google/config";

const Signup = dynamic(() => import("@/components/OnboardingWizard").then(m => m.OnboardingWizard));
const home = () => window.location.replace("/");

export default function AccountEntry({ mode, googleEnabled }: { mode: "login" | "signup"; googleEnabled: boolean }) {
  const [screen, setScreen] = useState(mode);
  const [email, setEmail] = useState("");
  const [identity, setIdentity] = useState<GoogleSignup | null>(null);

  function switchTo(next: "login" | "signup", address = "", verified?: GoogleSignup) {
    // Carry across the address in memory only, never in URLs or storage.
    setEmail(address);
    setIdentity(verified ?? null);
    window.history.replaceState(null, "", "/" + next);
    setScreen(next);
  }

  if (screen === "signup") {
    return <Signup profile={null} quickSignup initialEmail={email} initialGoogle={identity}
      onSignIn={address => switchTo("login", address)} onDismiss={home} googleEnabled={googleEnabled}
      onAuthenticated={home} onComplete={home} />;
  }
  return <ProfilePicker open initialEmail={email} deviceProfiles={[]} currentId={null}
    onClose={home} onSelect={home} googleEnabled={googleEnabled} onAuthenticated={home}
    onGoogleSignup={verified => switchTo("signup", verified.email, verified)}
    onAddNew={address => switchTo("signup", address)} />;
}
