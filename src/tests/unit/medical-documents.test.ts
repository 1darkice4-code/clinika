import { describe, expect, it } from "vitest";
import {
  BLANK,
  fillTemplate,
  MEDICAL_DOCUMENT_KINDS,
  MEDICAL_DOCUMENT_TEMPLATES,
  medicalDocumentLabels,
  suggestedConsentKind,
  type MedicalDocumentContext,
  type MedicalDocumentTemplate
} from "@/domain/legal/medical-documents";

const context: MedicalDocumentContext = {
  documentNumber: "A-TEST0001",
  documentDate: "30.11.2026",
  legalName: "ООО «Сияние»",
  clinicName: "Сияние",
  taxId: "7500000000",
  ogrn: "1027500000000",
  address: "Чита, ул. Суглинная, 2Б",
  phone: "+7 999 000-00-00",
  email: "hello@siyanie.test",
  license: "Л041-00000-75/00000000 от 01.01.2026",
  signatoryName: "Иванова И. И.",
  signatoryPosition: "директора",
  signatoryBasis: "Устава",
  patientName: "Петрова Анна",
  patientBirthDate: "01.02.1990",
  patientPhone: "+7 914 000-00-01",
  serviceName: "Лазерная эпиляция — Подмышечные впадины",
  price: "1 490 ₽",
  visitDate: "02.12.2026, 15:00",
  performer: "Нина Коротова"
};

function allText(template: MedicalDocumentTemplate) {
  return [
    template.title,
    template.subtitle ?? "",
    template.intro,
    ...template.sections.flatMap((section) => [
      section.title ?? "",
      ...(section.paragraphs ?? []),
      ...(section.items ?? [])
    ])
  ].join("\n");
}

describe("medical document templates", () => {
  it("fills every field and leaves a line for missing values", () => {
    expect(fillTemplate("Пациент {{patientName}}, ОГРН {{ogrn}}", context)).toBe(
      "Пациент Петрова Анна, ОГРН 1027500000000"
    );
    expect(fillTemplate("ОГРН {{ogrn}}, {{unknown}}", { ogrn: " " })).toBe(
      `ОГРН ${BLANK}, ${BLANK}`
    );
    for (const kind of MEDICAL_DOCUMENT_KINDS) {
      expect(fillTemplate(allText(MEDICAL_DOCUMENT_TEMPLATES[kind]), context), kind).not.toMatch(
        /\{\{|____/
      );
      expect(medicalDocumentLabels[kind]).toBeTruthy();
    }
  });

  it("puts the details required by the paid services rules into the contract", () => {
    const text = allText(MEDICAL_DOCUMENT_TEMPLATES.contract);
    for (const field of [
      "{{legalName}}",
      "{{taxId}}",
      "{{ogrn}}",
      "{{license}}",
      "{{address}}",
      "{{patientName}}",
      "{{serviceName}}",
      "{{price}}",
      "{{signatoryName}}",
      "{{signatoryBasis}}"
    ]) {
      expect(text, field).toContain(field);
    }
    expect(text).toContain("Медицинские документы");
    expect(text).toContain("программы государственных гарантий");
    expect(text).toContain("Изменение и расторжение");
  });

  it("names the procedure, its risks and the right to refuse in every consent", () => {
    for (const kind of ["consent-laser", "consent-injection", "consent-general"] as const) {
      const text = allText(MEDICAL_DOCUMENT_TEMPLATES[kind]);
      expect(text, kind).toContain("{{patientName}}");
      expect(text, kind).toContain("{{serviceName}}");
      expect(text, kind).toContain("{{performer}}");
      expect(text, kind).toContain("статьёй 20");
      expect(text, kind).toContain("отказаться");
    }
  });

  it("suggests the consent that fits the service", () => {
    expect(suggestedConsentKind({ slug: "laser-underarms", requiresResourceId: "r1" })).toBe(
      "consent-laser"
    );
    expect(
      suggestedConsentKind({ slug: "botulinum-wrinkles", categorySlug: "botulinum-therapy" })
    ).toBe("consent-injection");
    expect(
      suggestedConsentKind({ slug: "contour-lips-1ml", categorySlug: "contour-plastic" })
    ).toBe("consent-injection");
    expect(
      suggestedConsentKind({
        slug: "cosmetologist-consultation",
        categorySlug: "cosmetology-consultations"
      })
    ).toBe("consent-general");
  });
});
