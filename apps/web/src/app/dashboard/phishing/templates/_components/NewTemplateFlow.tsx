'use client';

import Link from 'next/link';
import { ArrowLeft } from '@/components/icons';
import { buttonClasses } from '@/components/ui/Button';
import PageHeader from '@/components/ui/PageHeader';
import type { TemplateDraft } from '@/lib/phishing-types';
import { draftAsTemplate } from './GenerateTemplateFlow';
import TemplateEditor from './TemplateEditor';
import { NEW_TEMPLATE_BREADCRUMBS, NEW_TEMPLATE_SUBTITLE } from './templates-url';

/**
 * Szkic startowy pustego szablonu: treść od razu z jedynym dozwolonym linkiem (`{{trackingLink}}` - bez niego zapis jest odrzucany)
 * i z zalążkiem lekcji; nazwę, temat i nadawcę wpisuje administrator.
 */
export const BLANK_TEMPLATE_DRAFT: TemplateDraft = {
  name: '',
  subject: '',
  senderName: '',
  senderLocalPart: '',
  bodyHtml: '<p>Dzień dobry,</p>\n<p>tutaj wpisz treść wiadomości.</p>\n<p><a href="{{trackingLink}}">Tekst linku</a></p>',
  lessonHtml: '<p>To była symulacja phishingu.</p>\n<ul>\n<li>Tutaj wypisz sygnały, po których można było ją rozpoznać.</li>\n</ul>',
};

/**
 * Nowy szablon od zera (D-354, przycisk „Nowy szablon” z makiety): ten sam edytor co szkic ze zrzutu maila (tryb `create` - nic nie jest
 * zapisane, dopóki administrator nie kliknie „Zapisz jako szablon”; ta sama sanityzacja i limit własnych szablonów po stronie API).
 */
export default function NewTemplateFlow({ senderDomain }: { senderDomain: string | null }) {
  return (
    <div>
      <PageHeader
        title="Nowy szablon"
        breadcrumbs={NEW_TEMPLATE_BREADCRUMBS}
        subtitle={NEW_TEMPLATE_SUBTITLE}
        actions={
          <Link
            href="/dashboard/phishing/templates"
            className={buttonClasses('secondary')}
            onClick={(event) => {
              // Przejście w aplikacji nie wywołuje `beforeunload`, a szkic żyje tylko w pamięci tej strony.
              if (!window.confirm('Szablon nie jest zapisany i po wyjściu przepadnie. Wyjść?')) event.preventDefault();
            }}
          >
            <ArrowLeft size={16} aria-hidden="true" />
            Powrót do szablonów
          </Link>
        }
      />
      <TemplateEditor template={draftAsTemplate(BLANK_TEMPLATE_DRAFT, senderDomain)} edits={[]} mode="create" />
    </div>
  );
}
