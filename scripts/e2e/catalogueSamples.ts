// One deterministic set of public translations for the entire disposable run.
// Seeding before the server starts keeps the in-process dictionary independent
// of which browser test or locale runs first.
export const catalogueSamples = [
  ['Phase12 E2E Unverified Scholarship','Phase12 E2E tasdiqlanmagan grant','Неподтверждённая стипендия Phase12 E2E'],
  ['Disposable unverified scholarship fixture.','Grantning sinov tavsifi.','Описание тестовой стипендии.'],
  ['E2E fixture only.','Faqat E2E sinovi uchun.','Только для теста E2E.'],
  ['Disposable browser-test university record.','Universitetning sinov tavsifi.','Тестовая запись университета.'],
  ['FICTIONAL browser Computer Science programme','Informatika bo‘yicha sinov dasturi','Тестовая программа по информатике'],
  ['FICTIONAL Coastal Engineering','Sohil muhandisligi','Береговая инженерия'],
] as const;
