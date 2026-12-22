/** Shared by SMTP and the allowlist for the send-only Apps Script. */
export function codeMessage(code: string, locale: unknown) {
  const [subject, intro, expiry, safety] = locale === "uz"
    ? ["ScholarBridgeAI tasdiqlash kodi", "Tasdiqlash kodingiz", "Kod 10 daqiqa amal qiladi.", "Kodni hech kimga bermang. Kodni siz so‘ramagan bo‘lsangiz, xabarni eʼtiborsiz qoldiring."]
    : locale === "ru"
      ? ["Код подтверждения ScholarBridgeAI", "Ваш код подтверждения", "Код действует 10 минут.", "Никому не сообщайте код. Если вы его не запрашивали, проигнорируйте это письмо."]
      : ["Your ScholarBridgeAI verification code", "Your verification code", "This code expires in 10 minutes.", "Do not share it with anyone. If you didn’t request it, you can ignore this email."];
  return { subject, text: `${intro}\n\n${code}\n\n${expiry}\n${safety}\n\nScholarBridgeAI` };
}
