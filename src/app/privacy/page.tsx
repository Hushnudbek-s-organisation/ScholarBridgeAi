import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { defaultLocale, isLocale, LOCALE_COOKIE } from "@/i18n/config";
import { messagesFor, publicMessagesFor } from "@/i18n/messages.server";
import { LocaleProvider } from "@/i18n/LocaleProvider";
import { ruLegal } from "@/i18n/legal.ru";
import { uzLegal } from "@/i18n/legal.uz";
import { PublicCatalogHeader } from "@/components/PublicCatalogHeader";

const localized = {
  "en": {
    "title": "Privacy Policy",
    "description": "How ScholarBridgeAI collects, uses and protects your data.",
    "summary": ""
  },
  "uz": {
    "title": "Maxfiylik siyosati",
    "description": "Profil ma’lumotlaringiz qanday ishlatilishi va huquqlaringiz.",
    "summary": "ScholarBridgeAI hisob ma’lumotlari va siz kiritgan akademik profilni xizmatni ko‘rsatish, katalog bilan moslik va ariza rejasini tayyorlash uchun ishlatadi. Quyidagi to‘liq siyosatda saqlanadigan ma’lumotlar, ularni boshqarish va bog‘lanish tartibi tushuntirilgan."
  },
  "ru": {
    "title": "Политика конфиденциальности",
    "description": "Использование и защита данных в ScholarBridgeAI.",
    "summary": "ScholarBridgeAI использует данные аккаунта и указанные вами сведения об образовании для работы сервиса, подбора записей каталога и составления плана подачи. В полном тексте ниже описаны обработка данных, ваши права и способы связи."
  }
};

async function getLocale() {
  const stored = (await cookies()).get(LOCALE_COOKIE)?.value;
  return stored && isLocale(stored) ? stored : defaultLocale;
}

export async function generateMetadata(): Promise<Metadata> {
  const { title, description } = localized[await getLocale()];
  return { title, description };
}

export default async function PrivacyPage() {
  const locale = await getLocale();
  const copy = localized[locale];
  const text = locale === "uz" ? uzLegal.privacy : locale === "ru" ? ruLegal.privacy : undefined;
  const footer = messagesFor(locale).common.appFooter;
  return (
    <LocaleProvider initialLocale={locale} initialMessages={publicMessagesFor(locale)}>
      <PublicCatalogHeader />
      {copy.summary && <section className="mx-auto max-w-4xl px-4 pt-7 sm:px-6">
        <div className="rounded-overlay border border-blue-200 bg-blue-50 p-5 dark:border-blue-800 dark:bg-blue-950">
          <h1 className="mb-2 text-2xl font-bold">{copy.title}</h1>
          <p>{copy.summary}</p>
        </div>
      </section>}
      <div lang={locale} className="min-h-screen bg-slate-50 font-sans dark:bg-slate-950">
      <main className="max-w-4xl mx-auto [overflow-wrap:anywhere] px-4 sm:px-6 py-10">
        <div className="bg-white rounded-overlay border border-slate-200 shadow-sm p-6 sm:p-10">
          {locale === "en"
            ? <h1 className="text-2xl font-extrabold text-slate-900 sm:text-3xl">Privacy Policy</h1>
            : <h2 className="text-xl font-extrabold text-slate-900">{locale === "uz" ? "Maxfiylik siyosatining to‘liq matni" : "Полный текст политики конфиденциальности"}</h2>}
          <p className="mt-2 text-sm text-slate-500">{text?.lastUpdated ?? "Last updated:"} <time dateTime="2026-11-04">{text?.updatedDate ?? "November 4, 2026"}</time> {text?.privacyTagline ?? "• ScholarBridgeAI respects your privacy"}</p>

          <div className="mt-8 space-y-8 text-sm text-slate-700 leading-relaxed">
            <section>
              <h2 className="text-base font-extrabold text-slate-900">{text?.overviewTitle ?? "1. Overview"}</h2>
              <p className="mt-2">
                {text?.overview ?? "ScholarBridgeAI (\"we\", \"us\") helps students find universities and scholarships based on their academic profile. This Privacy Policy explains what personal data we collect, how we use it, and your rights."}
              </p>
            </section>

            <section>
              <h2 className="text-base font-extrabold text-slate-900">{text?.collectionTitle ?? "2. What Personal Data We Collect"}</h2>
              <p className="mt-2">{text?.collectionIntro ?? "When you create a profile or use Premium, we collect:"}</p>
              <ul className="mt-2 list-disc pl-5 space-y-1">
                <li><strong>{text?.identityLabel ?? "Identity & contact:"}</strong> {text?.identity ?? "Full name, email address."}</li>
                <li><strong>{text?.academicLabel ?? "Academic profile:"}</strong> {text?.academic ?? "Degree level, target major, GPA and GPA scale, IELTS / TOEFL / SAT / GRE scores, work experience years, research publications, extracurriculars."}</li>
                <li><strong>{text?.preferencesLabel ?? "Preferences & financial:"}</strong> {text?.preferences ?? "Budget annual USD, need-scholarship flag, preferred countries list."}</li>
                <li><strong>{text?.usageLabel ?? "Usage data:"}</strong> {text?.usage ?? "Saved universities/scholarships, application tasks, deadlines, documents, forum posts, course progress, AI chat history and SOP drafts."}</li>
                <li><strong>{text?.paymentLabel ?? "Payment info:"}</strong> {text?.payment ?? "Amount, currency, provider (Payme / Click), transaction status, and subscription period. We do not store full card numbers — payments are processed by Payme and Click."}</li>
                <li><strong>{text?.technicalLabel ?? "Technical:"}</strong> {text?.technical ?? "Preferred locale (en/uz/ru), referral code, device-linked profile IDs stored in localStorage as interface hints. Authentication uses a signed, HttpOnly session cookie, not those IDs."}</li>
              </ul>
              <p className="mt-2">
                {text?.sensitiveData ?? "We do not intentionally collect sensitive categories like ethnicity, health, or political views."}
              </p>
            </section>

            <section>
              <h2 className="text-base font-extrabold text-slate-900">{text?.dataUseTitle ?? "3. How We Use Your Data"}</h2>
              <ul className="mt-2 list-disc pl-5 space-y-1">
                <li><strong>{text?.matchingLabel ?? "Matching:"}</strong> {text?.matching ?? "GPA, test scores, budget, and preferred countries are used by our deterministic matching engine to compare available profile and catalogue fields for universities and scholarships. These comparisons do not estimate admission probability or guarantee eligibility."}</li>
                <li><strong>{text?.aiLabel ?? "AI features:"}</strong> {text?.ai ?? "Your profile data, SOP drafts, and chat messages are sent to our AI provider (via OpenRouter / configured models) to generate SOP drafts, evaluate your profile, review essays, and answer counselor questions. AI usage is logged for cost control (ai_usage table) but prompts are not sold."}</li>
                <li><strong>{text?.communicationLabel ?? "Communication:"}</strong> {text?.communication ?? "Email for account notifications, deadline reminders, scholarship openings, and support replies. You can manage in-app notification preferences."}</li>
                <li><strong>{text?.improvementLabel ?? "Product improvement:"}</strong> {text?.improvement ?? "Aggregated analytics (counts of profiles, saved items) to understand feature usage. No personal GPA or budget is shared publicly."}</li>
                <li><strong>{text?.referralLabel ?? "Referrals & gamification:"}</strong> {text?.referral ?? "Referral codes, points, and badges to reward community growth."}</li>
              </ul>
            </section>

            <section>
              <h2 className="text-base font-extrabold text-slate-900">{text?.prohibitionsTitle ?? "4. What We Do NOT Do With Your Data"}</h2>
              <p className="mt-2">
                <strong>{text?.prohibitionsEmphasis ?? "We do not sell your GPA, IELTS scores, budget, or any academic data to third parties."}</strong> {text?.prohibitions ?? "Those fields are used only for the matching algorithm and AI SOP features within ScholarBridgeAI. We do not sell your email list or provide it to advertisers. Payment data is handled by Payme / Click; we only store transaction status and amount."}
              </p>
            </section>

            <section>
              <h2 className="text-base font-extrabold text-slate-900">{text?.storageTitle ?? "5. Data Storage — Supabase & Render.com"}</h2>
              <p className="mt-2">
                {text?.storage ?? "Your data is stored in a Postgres database hosted via Supabase (the database provider), and the application itself is hosted on Render.com. Both providers maintain their own security measures, encryption at rest, and access controls. Backups are managed by Supabase per its retention policy."}
              </p>
              <p className="mt-2">
                {text?.credentials ?? "AI provider credentials (OpenRouter, OpenAI, Anthropic, Groq, Google Gemini, or a custom OpenAI-compatible endpoint) are stored encrypted (AES-256-GCM, \"enc:v1:\" prefix) server-side and never returned by any API."}
              </p>
            </section>

            <section>
              <h2 className="text-base font-extrabold text-slate-900">{text?.deletionTitle ?? "6. How to Request Data Deletion"}</h2>
              <p className="mt-2">
                {text?.deletionRights ?? "You have the right to access, correct, or delete your personal data:"}
              </p>
              <ul className="mt-2 list-disc pl-5 space-y-1">
                <li><strong>{text?.deletionAppLabel ?? "In-app:"}</strong> {text?.deletionApp ?? "Edit your profile via \"Edit Profile\" or remove saved universities/scholarships and tasks."}</li>
                <li><strong>{text?.deletionEmailLabel ?? "Email request:"}</strong> {text?.deletionEmailBefore ?? "Send an email to"} <strong>privacy@scholarbridgeai.com</strong> {text?.deletionEmailAfter ?? "from the email address associated with your profile with subject \"Data Deletion Request\" and include your profile ID or name. We will delete your student_profiles row and related saved data within 30 days, except where we must retain payment records for legal accounting purposes."}</li>
                <li><strong>{text?.deletionLocalLabel ?? "Local data:"}</strong> {text?.deletionLocal ?? "Clear your browser localStorage keys starting with \"scholarbridge_\" to remove device-linked profile IDs and referral storage."}</li>
              </ul>
            </section>

            <section>
              <h2 className="text-base font-extrabold text-slate-900">{text?.cookiesTitle ?? "7. Cookies & Analytics"}</h2>
              <p className="mt-2">
                {text?.cookiesIntro ?? "We use minimal cookies / localStorage:"}
              </p>
              <ul className="mt-2 list-disc pl-5 space-y-1">
                <li><strong>{text?.essentialLabel ?? "Essential:"}</strong> {text?.essentialStart ?? "The HttpOnly"} <code>sb_session</code> {text?.essentialSession ?? "cookie authenticates your session. LocalStorage keys such as"} <code>scholarbridge_active_profile</code> {text?.essentialAnd ?? "and"} <code>scholarbridge_device_profiles</code> {text?.essentialProfile ?? "help restore the interface; they do not authorize access. Referral attribution and"} <code>scholarbridge_locale</code> {text?.essentialLocale ?? "store referral and language preferences."}</li>
                <li><strong>{text?.analyticsLabel ?? "Analytics (first-party, pseudonymous):"}</strong> {text?.analyticsStart ?? "we count visits with our own"} <code>sb_vid</code> {text?.analyticsBody ?? "cookie (a random id, valid 1 year) so we can see how many people visited, which sections they opened and where they came from. We store the page/section name, a shortened referrer domain, the browser user-agent string (only to separate bots and mobile/desktop) and — if you are signed in — your profile id. The visit analytics table does not store your IP address. Security and rate-limit systems process connection information separately, we use no third-party advertising cookies, and the counters are only visible to site administrators in aggregated form. Blocking the"} <code>sb_vid</code> {text?.analyticsEnd ?? "cookie does not by itself disable analytics requests or individual visit counting."}</li>
              </ul>
              <p className="mt-2">
                {text?.cookiesSession ?? "The session cookie is required for authenticated features. Clearing localStorage removes local interface hints, not your account or server-side data; signing out clears the active session cookie."}
              </p>
            </section>

            <section>
              <h2 className="text-base font-extrabold text-slate-900">{text?.retentionTitle ?? "8. Data Retention"}</h2>
              <p className="mt-2">
                {text?.retention ?? "We retain your profile and usage data as long as your account exists or until you request deletion. AI evaluations and chat history are kept to improve your experience but can be deleted upon request. Payment records are retained for up to 5 years for accounting and dispute resolution as required by Uzbek law."}
              </p>
            </section>

            <section>
              <h2 className="text-base font-extrabold text-slate-900">{text?.childrenTitle ?? "9. Children's Privacy"}</h2>
              <p className="mt-2">
                {text?.children ?? "ScholarBridgeAI is not directed to children under 16. If you are under 16, please do not create a profile. If we learn that we have collected data from a child under 16, we will delete it promptly."}
              </p>
            </section>

            <section>
              <h2 className="text-base font-extrabold text-slate-900">{text?.contactTitle ?? "10. Contact for Privacy Requests"}</h2>
              <p className="mt-2">
                {text?.contactIntro ?? "For privacy questions, data access, or deletion requests, contact:"}
              </p>
              <p className="mt-2 font-semibold">
                {text?.contactPrivacy ?? "Email: privacy@scholarbridgeai.com"}<br />
                {text?.contactSupport ?? "Support: support@scholarbridgeai.com"}<br />
                {text?.contactLegal ?? "Legal: legal@scholarbridgeai.com"}
              </p>
              <p className="mt-2">
                {text?.termsLinkBefore ?? "Please also review our"} <Link href="/terms" className="text-indigo-600 hover:text-indigo-800 underline">{text?.termsLink ?? "Terms of Service"}</Link> {text?.termsLinkAfter ?? "for rules about Premium billing, refunds, and disclaimers."}
              </p>
            </section>

            <section className="pt-6 border-t border-slate-200">
              <p className="text-sm text-slate-500">
                {text?.changes ?? "This Privacy Policy may be updated as ScholarBridgeAI evolves from prototype to production. We will update the \"Last updated\" date and notify users via in-app notice for material changes. By using ScholarBridgeAI, you agree to this Privacy Policy and our Terms of Service."}
              </p>
            </section>
          </div>
        </div>
      </main>

      <footer className="border-t border-slate-200 bg-white py-6 mt-12 text-center text-xs text-slate-500">
        <div className="max-w-4xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-3">
          <p>© {new Date().getFullYear()} ScholarBridgeAI • {footer.mission}</p>
          <div className="flex items-center gap-3">
            <Link href="/terms" className="hover:text-slate-800 underline underline-offset-4">{footer.terms}</Link>
            <Link href="/privacy" className="font-bold text-slate-700 underline underline-offset-4">{footer.privacy}</Link>
          </div>
        </div>
      </footer>
      </div>
    </LocaleProvider>
  );
}
