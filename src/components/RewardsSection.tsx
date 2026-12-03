"use client";

import React, { useEffect, useState, useCallback } from "react";
import { useTranslations } from "next-intl";
import { Gift } from "lucide-react";
import { StudentProfile } from "./Navbar";
import { PointsBadge } from "./PointsBadge";
import { LevelProgressBar } from "./LevelProgressBar";
import { BadgeShowcase, UserBadge } from "./BadgeShowcase";
import { ReferralShareCard } from "./ReferralShareCard";
import { ReferralProgramCard } from "./ReferralProgramCard";
import { Leaderboard, LeaderboardEntry } from "./Leaderboard";
import { DailyStreakCard, type StreakView } from "./DailyStreakCard";
import { PanelSkeleton } from "@/components/ui/hubs";

interface RewardsSectionProps {
  activeProfile: StudentProfile | null;
}

interface GamificationData {
  totalPoints: number;
  level: { id: number; name: string; minPoints: number; iconUrl: string };
  nextLevel: { id: number; name: string; minPoints: number; iconUrl: string } | null;
  pointsIntoLevel: number;
  pointsForLevel: number;
  badges: UserBadge[];
  profileCompleteness: number;
  streak: StreakView;
}

export function RewardsSection({ activeProfile }: RewardsSectionProps) {
  const t = useTranslations("rewards");
  const profileId = activeProfile?.id;
  const [gamification, setGamification] = useState<GamificationData | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [referral, setReferral] = useState<{ code: string; link: string } | null>(null);
  const [loading, setLoading] = useState(true);

  const loadAll = useCallback(async () => {
    if (!profileId) return;
    setLoading(true);
    try {
      const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
      const [gamRes, lbRes, refRes] = await Promise.all([
        fetch(`/api/gamification?profileId=${profileId}&timeZone=${encodeURIComponent(timeZone)}`),
        fetch("/api/gamification/leaderboard"),
        fetch(`/api/referrals?profileId=${profileId}`),
      ]);
      const gam = await gamRes.json();
      const lb = await lbRes.json();
      const ref = await refRes.json();
      setGamification(gam);
      if (lb.leaderboard) setLeaderboard(lb.leaderboard);
      if (ref.code) setReferral({ code: ref.code, link: ref.link });
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [profileId]);

  useEffect(() => {
    void Promise.resolve().then(loadAll);
  }, [loadAll]);

  const handleApplyCode = async (code: string): Promise<boolean> => {
    if (!activeProfile) return false;
    try {
      const res = await fetch("/api/referrals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profileId: activeProfile.id, referralCode: code }),
      });
      if (res.ok) {
        loadAll();
        return true;
      }
      return false;
    } catch (err) {
      console.error(err);
      return false;
    }
  };

  if (!activeProfile) {
    return (
      <div className="bg-white rounded-overlay border border-slate-200 shadow-xs p-8 text-center">
        <p className="text-sm text-slate-500">{t("noBadges")}</p>
      </div>
    );
  }

  if (loading || !gamification) {
    return <PanelSkeleton rows={4} />;
  }

  return (
    <div className="space-y-6">
      <div className="sb-journey-hero relative overflow-hidden rounded-overlay border p-6 shadow-sm">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-surface bg-amber-500/15 ring-1 ring-amber-500/30 flex items-center justify-center">
              <Gift className="h-6 w-6 text-amber-600 dark:text-amber-300" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">{t("title")}</h1>
              <p className="text-sm text-slate-600 dark:text-slate-300 mt-0.5">{t("subtitle")}</p>
            </div>
          </div>
          <PointsBadge points={gamification.totalPoints} levelName={gamification.level.name} levelIcon={gamification.level.iconUrl} />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-1 space-y-6">
          <DailyStreakCard streak={gamification.streak} />
          <LevelProgressBar
            levelName={gamification.level.name}
            levelIcon={gamification.level.iconUrl}
            totalPoints={gamification.totalPoints}
            pointsIntoLevel={gamification.pointsIntoLevel}
            pointsForLevel={gamification.pointsForLevel}
            nextLevelName={gamification.nextLevel?.name}
          />

        </div>

        <div className="lg:col-span-2 space-y-6">
          {/* Referral program v2: link, points, progress bar, premium badge,
              referred users list */}
          {referral && (
            <ReferralShareCard code={referral.code} link={referral.link} onApplyCode={handleApplyCode} />
          )}
          <ReferralProgramCard activeProfile={activeProfile} shareCardLink={referral?.link} />
          <BadgeShowcase badges={gamification.badges} />
          <Leaderboard entries={leaderboard} />
        </div>
      </div>
    </div>
  );
}
