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
    "title": "Terms of Service",
    "description": "Terms of use for ScholarBridgeAI.",
    "summary": ""
  },
  "uz": {
    "title": "Foydalanish shartlari",
    "description": "ScholarBridgeAI xizmatidan foydalanish qoidalari.",
    "summary": "Katalog va AI yordamchisi arizaga tayyorlanishga yordam beradi. Qabul yoki grant bo‘yicha qarorni tegishli tashkilot qabul qiladi. Xizmat, obuna va foydalanuvchi majburiyatlari quyidagi to‘liq matnda bayon qilingan."
  },
  "ru": {
    "title": "Условия использования",
    "description": "Правила использования ScholarBridgeAI.",
    "summary": "Каталог и ИИ-помощник помогают подготовить заявку. Решения о поступлении или стипендии принимает соответствующая организация. Полный текст ниже описывает сервис, подписку и обязанности пользователя."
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

export default async function TermsPage() {
  const locale = await getLocale();
  const copy = localized[locale];
  const text = locale === "uz" ? uzLegal.terms : locale === "ru" ? ruLegal.terms : undefined;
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
            ? <h1 className="text-2xl font-extrabold text-slate-900 sm:text-3xl">Terms of Service</h1>
            : <h2 className="text-xl font-extrabold text-slate-900">{locale === "uz" ? "Foydalanish shartlarining to‘liq matni" : "Полный текст условий использования"}</h2>}
          <p className="mt-2 text-sm text-slate-500">{text?.lastUpdated ?? "Last updated:"} <time dateTime="2026-11-04">{text?.updatedDate ?? "November 4, 2026"}</time> {text?.effective ?? "• Effective for all users of ScholarBridgeAI"}</p>

          <div className="mt-8 space-y-8 text-sm text-slate-700 leading-relaxed">
            <section>
              <h2 className="text-base font-extrabold text-slate-900">{text?.serviceTitle ?? "1. Description of Service"}</h2>
              <p className="mt-2">
                {text?.serviceIntro ?? "ScholarBridgeAI is an AI-powered study-abroad platform that helps international students discover universities and scholarships matching their academic profile. The service includes:"}
              </p>
              <ul className="mt-2 list-disc pl-5 space-y-1">
                <li>{text?.serviceUniversities ?? "University matching based on GPA, IELTS/TOEFL, SAT/GRE, budget, and preferred countries."}</li>
                <li>{text?.serviceScholarships ?? "Scholarship discovery and eligibility scoring (DAAD, Chevening, Erasmus Mundus, Fulbright, etc.)."}</li>
                <li>{text?.serviceApplications ?? "Application tracking, deadline center, document checklist, and personalized roadmap."}</li>
                <li>{text?.serviceWriting ?? "AI tools for Statement of Purpose (SOP) drafting, review, and profile evaluation."}</li>
                <li>{text?.serviceCommunity ?? "Community forum, video courses, referral rewards, and consulting requests."}</li>
              </ul>
              <p className="mt-2">
                {text?.serviceChanges ?? "Features and availability may change as we improve the product."}
              </p>
            </section>

            <section>
              <h2 className="text-base font-extrabold text-slate-900">{text?.tiersTitle ?? "2. Free vs Pro Tiers"}</h2>
              <p className="mt-2">
                <strong>{text?.freeTier ?? "Free tier:"}</strong> {text?.freeFeatures ?? "Profile, university/scholarship search and match scores, saving up to 10 universities and 10 scholarships, study plan and basic roadmap, basic deadline reminders (Telegram), test planner and document checklist, AI helper (daily quota), forum reading, course intro lessons, and 1 application workspace. No credit card is required to start."}
              </p>
              <p className="mt-2">
                <strong>{text?.proTier ?? "Pro tier:"}</strong> {text?.proFeatures ?? "SOP/essay AI (draft, review, versions), deep profile audit, unlimited saves and workspaces, extended deadline reminders (3/7/14 days), unlimited visa practice, unlimited AI helper, recommendation vault, document file uploads, parent dashboard, forum writing, and full courses with certificates. Pro is offered as monthly, application-season (≈3 months), or yearly packages, and may also be granted temporarily via referral rewards."}
              </p>
              <p className="mt-2">
                {text?.tiersPricing ?? "Prices and entitlements are shown at checkout and in the app's Payments section. We may adjust packages over time; the in-app list is the source of truth."}
              </p>
            </section>

            <section>
              <h2 className="text-base font-extrabold text-slate-900">{text?.billingTitle ?? "3. Subscription Billing via Payme / Click"}</h2>
              <p className="mt-2">
                {text?.billingIntro ?? "Premium subscriptions are billed through supported payment providers in Uzbekistan, including Payme and Click. By purchasing Premium, you agree to:"}
              </p>
              <ul className="mt-2 list-disc pl-5 space-y-1">
                <li>{text?.billingAuthorization ?? "Provide accurate payment information and authorize charges for the selected plan."}</li>
                <li>{text?.billingCurrency ?? "Pay in UZS (Uzbekistani Som) unless otherwise displayed; currency conversion may apply via your provider."}</li>
                <li>{text?.billingRenewal ?? "Automatic renewal if you choose a recurring plan — you will be notified before renewal where required by the payment provider."}</li>
              </ul>
              <p className="mt-2">
                {text?.billingReceipts ?? "Payment processing is handled by Payme and Click; ScholarBridgeAI does not store full card numbers. Receipts are available in Payment History."}
              </p>
            </section>

            <section>
              <h2 className="text-base font-extrabold text-slate-900">{text?.refundTitle ?? "4. Refund Policy"}</h2>
              <p className="mt-2">
                {text?.refundIntro ?? "Premium subscriptions can be canceled anytime from the app or by contacting support. Our refund policy is:"}
              </p>
              <ul className="mt-2 list-disc pl-5 space-y-1">
                <li><strong>{text?.refundMonthlyLabel ?? "Monthly plans:"}</strong> {text?.refundMonthly ?? "Unused days are not refunded after the subscription period has started. If you cancel, you retain Premium access until the end of the current billing period."}</li>
                <li><strong>{text?.refundReferralLabel ?? "Referral-granted Premium:"}</strong> {text?.refundReferral ?? "Free Premium earned via referrals is non-refundable and non-transferable."}</li>
                <li><strong>{text?.refundErrorsLabel ?? "Duplicate or failed charges:"}</strong> {text?.refundErrors ?? "If you were charged twice or a payment failed but was debited, contact us at support@scholarbridgeai.com within 14 days with your payment ID for review."}</li>
              </ul>
              <p className="mt-2">
                {text?.refundReview ?? "As a small early-stage team, we aim to be fair — if you believe a charge was made in error, please reach out and we will review case by case."}
              </p>
            </section>

            <section>
              <h2 className="text-base font-extrabold text-slate-900">{text?.dutiesTitle ?? "5. User Responsibilities"}</h2>
              <ul className="mt-2 list-disc pl-5 space-y-1">
                <li>{text?.dutiesAccuracy ?? "You are responsible for the accuracy of all data you enter, including name, email, GPA, GPA scale, IELTS/TOEFL/SAT/GRE scores, budget, preferred countries, work experience, and publications."}</li>
                <li>{text?.dutiesCredentials ?? "Intentionally providing false academic credentials to inflate match scores is prohibited and may result in suspension."}</li>
                <li>{text?.dutiesUse ?? "You must not use the platform to scrape, copy, or redistribute university/scholarship data at scale, nor to harass other users in the forum."}</li>
                <li>{text?.dutiesAge ?? "You must be at least 16 years old to create an account."}</li>
              </ul>
            </section>

            <section>
              <h2 className="text-base font-extrabold text-slate-900">{text?.disclaimerTitle ?? "6. Disclaimer — No Guarantee of Admission"}</h2>
              <p className="mt-2">
                {text?.disclaimerScope ?? "Profile-to-catalogue fit scores, eligibility indicators, and AI-drafted SOP content are"} <strong>{text?.disclaimerEmphasis ?? "guidance only"}</strong>{text?.disclaimerDecision ?? ". They are not admission probabilities, guarantees, or official decisions. Admissions decisions are made solely by universities and scholarship committees based on their own criteria, which can change at any time."}
              </p>
              <p className="mt-2">
                {text?.sourcesIntro ?? "We source university and scholarship information from official pages where possible and link each result to its origin via our"} <em>{locale === "ru" ? "источников" : locale === "uz" ? "manbalar" : "sources"}</em>{locale === "ru" ? "" : " "}{text?.sourcesVerification ?? "tables, showing a \"Source\" link and \"Last verified\" date on each card. If no verified source is linked yet, we display \"Source: pending verification\". Always confirm critical details (deadlines, tuition, requirements) on the official university or scholarship website before applying."}
              </p>
            </section>

            <section>
              <h2 className="text-base font-extrabold text-slate-900">{text?.liabilityTitle ?? "7. Limitation of Liability"}</h2>
              <p className="mt-2">
                {text?.liabilityText ?? "To the maximum extent permitted by law, ScholarBridgeAI is provided \"as is\" without warranties of any kind. We do not warrant that the service will be uninterrupted, error-free, or that all data is complete or up to date. In no event shall ScholarBridgeAI, its founders, or affiliates be liable for indirect, incidental, consequential, or punitive damages, or loss of data, opportunity, or admission, arising from your use of the service. Our total liability for any claim shall not exceed the amount you paid for Premium in the 3 months preceding the claim, or $50 if you are on the Free tier."}
              </p>
            </section>

            <section>
              <h2 className="text-base font-extrabold text-slate-900">{text?.lawTitle ?? "8. Governing Law"}</h2>
              <p className="mt-2">
                {text?.lawText ?? "These Terms are governed by the laws of the Republic of Uzbekistan. Any disputes arising out of or related to these Terms or the service shall be resolved in the courts of Tashkent, Uzbekistan, unless otherwise required by mandatory local law. We will attempt to resolve disputes informally via email before formal proceedings."}
              </p>
            </section>

            <section>
              <h2 className="text-base font-extrabold text-slate-900">{text?.contactTitle ?? "9. Contact"}</h2>
              <p className="mt-2">
                {text?.contactIntro ?? "For questions about these Terms, billing, or general support, contact us at:"}
              </p>
              <p className="mt-2 font-semibold">
                {text?.contactSupport ?? "Email: support@scholarbridgeai.com"}<br />
                {text?.contactLegal ?? "Legal inquiries: legal@scholarbridgeai.com"}
              </p>
              <p className="mt-2">
                {text?.privacyLinkBefore ?? "We also provide links to our"} <Link href="/privacy" className="text-indigo-600 hover:text-indigo-800 underline">{text?.privacyLink ?? "Privacy Policy"}</Link> {text?.privacyLinkAfter ?? "in the footer and during signup."}
              </p>
            </section>

            <section className="pt-6 border-t border-slate-200">
              <p className="text-sm text-slate-500">
                {text?.acceptance ?? "By continuing to use ScholarBridgeAI, creating a profile, or clicking \"Start for free\", you agree to these Terms and our Privacy Policy. If you do not agree, please do not use the service."}
              </p>
            </section>
          </div>
        </div>
      </main>

      <footer className="border-t border-slate-200 bg-white py-6 mt-12 text-center text-xs text-slate-500">
        <div className="max-w-4xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-3">
          <p>© {new Date().getFullYear()} ScholarBridgeAI • {footer.mission}</p>
          <div className="flex items-center gap-3">
            <Link href="/terms" className="font-bold text-slate-700 underline underline-offset-4">{footer.terms}</Link>
            <Link href="/privacy" className="hover:text-slate-800 underline underline-offset-4">{footer.privacy}</Link>
          </div>
        </div>
      </footer>
      </div>
    </LocaleProvider>
  );
}
