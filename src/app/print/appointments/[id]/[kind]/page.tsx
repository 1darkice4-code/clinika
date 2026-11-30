import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { permissions } from "@/config/permissions";
import { getCurrentUser } from "@/domain/auth/auth.service";
import { hasPermission } from "@/domain/auth/rbac";
import { loadDocumentContext } from "@/domain/legal/medical-document.service";
import {
  BLANK,
  fillTemplate,
  isMedicalDocumentKind,
  MEDICAL_DOCUMENT_TEMPLATES,
  MEDICAL_DOCUMENT_VERSION
} from "@/domain/legal/medical-documents";
import { PrintButton } from "./print-button";
import styles from "./print.module.css";

export const metadata: Metadata = {
  title: "Документ для печати",
  robots: { index: false, follow: false }
};
export const dynamic = "force-dynamic";

/** Договор или согласие по записи — лист A4 с подставленными данными, для печати и подписи. */
export default async function PrintDocumentPage({
  params
}: {
  params: Promise<{ id: string; kind: string }>;
}) {
  const { id, kind } = await params;
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!hasPermission(user, permissions.appointmentsRead) || !isMedicalDocumentKind(kind))
    notFound();

  const { context, missingDetails } = await loadDocumentContext(id);
  const template = MEDICAL_DOCUMENT_TEMPLATES[kind];
  const fill = (text: string) => fillTemplate(text, context);
  const value = (text: string) => (text.trim() ? text : BLANK);

  return (
    <div className={styles.page}>
      <div className={styles.toolbar}>
        <PrintButton />
        <Link href={`/admin/appointments/${id}`}>К записи</Link>
        <p className={styles.note}>
          Шаблон {MEDICAL_DOCUMENT_VERSION}: перед использованием тексты проверяют юрист и главный
          врач клиники. Пустые поля — линии для заполнения от руки.
        </p>
        {missingDetails.length > 0 && (
          <p className={styles.warning}>
            Не заполнены реквизиты: {missingDetails.join(", ")} — «Настройки» → «Реквизиты для
            договоров».
          </p>
        )}
      </div>

      <article className={styles.sheet}>
        <h1>{fill(template.title)}</h1>
        {template.subtitle && <p className={styles.subtitle}>{fill(template.subtitle)}</p>}
        <p>{fill(template.intro)}</p>
        {template.sections.map((section, index) => (
          <section key={section.title ?? index}>
            {section.title && <h2>{section.title}</h2>}
            {section.paragraphs?.map((paragraph) => (
              <p key={paragraph}>{fill(paragraph)}</p>
            ))}
            {section.items &&
              (template.signatures === "contract" ? (
                section.items.map((item) => <p key={item}>{fill(item)}</p>)
              ) : (
                <ul>
                  {section.items.map((item) => (
                    <li key={item}>{fill(item)}</li>
                  ))}
                </ul>
              ))}
          </section>
        ))}

        {template.signatures === "contract" ? (
          <div className={styles.signatures}>
            <div>
              <p>
                <strong>Исполнитель</strong>
              </p>
              <p>{value(context.legalName)}</p>
              <p>{value(context.signatoryPosition)}</p>
              <p>
                {BLANK} / {value(context.signatoryName)} /
              </p>
              <p>М. П.</p>
            </div>
            <div>
              <p>
                <strong>Потребитель</strong>
              </p>
              <p>{value(context.patientName)}</p>
              <p>Паспорт: серия ______ № __________, выдан {BLANK}</p>
              <p>Адрес: {BLANK}</p>
              <p>Телефон: {value(context.patientPhone)}</p>
              <p>
                {BLANK} / {value(context.patientName)} /
              </p>
            </div>
          </div>
        ) : (
          <div className={styles.consentSignatures}>
            <p>
              Пациент: {BLANK} / {value(context.patientName)} / Дата: {context.documentDate}
            </p>
            <p>
              Медицинский работник: {BLANK} / {value(context.performer)} /
            </p>
          </div>
        )}
        <p className={styles.version}>Форма {MEDICAL_DOCUMENT_VERSION}</p>
      </article>
    </div>
  );
}
