import { useSettings } from '../../context/Settings';
import { ButtonLink } from '../../components/ui';
import { PageHeader } from '../../components/site/SiteLayout';
import { Seo } from '../../components/site/Seo';

export function Privacy() {
  const { settings } = useSettings();
  const name = settings?.general.name ?? 'The Gilded Hour';
  const email = settings?.contact.email ?? '';
  const sections: [string, string][] = [
    ['What we collect', 'When you reserve a table, enquire about an event or contact us, we collect your name, email address, phone number and any details you choose to share (such as special requests). We do not collect payment details on this website.'],
    ['How we use it', 'We use your information only to manage your reservation or enquiry, contact you about it, and — if you opt in — to send occasional news about events. We keep a history of your visits so our team can look after you better.'],
    ['Storage on your device', 'We store your age confirmation and cookie choice in your browser so we do not ask again. Staff who sign in to our admin panel receive a secure, HTTP-only session cookie. We do not use advertising or cross-site tracking cookies.'],
    ['Sharing', 'We do not sell your data. We use trusted providers to host this site, store images and deliver email; they process data on our behalf only.'],
    ['Your rights', `Under the Philippine Data Privacy Act of 2012 you may request access to, correction of, or deletion of your personal data. Email ${email} and we will respond within a reasonable period.`],
    ['Age policy', `Our website and venue are for guests of legal drinking age (${settings?.general.legalDrinkingAge ?? 18}+). Please drink responsibly.`],
  ];
  return (
    <>
      <Seo title="Privacy Policy" />
      <PageHeader eyebrow="Legal" title="Privacy policy" intro={`How ${name} handles your information.`} />
      <div className="mx-auto max-w-3xl space-y-10 px-5 py-16 sm:px-8">
        {sections.map(([h, b]) => (
          <section key={h}>
            <h2 className="display text-3xl">{h}</h2>
            <p className="mt-3 leading-relaxed text-muted">{b}</p>
          </section>
        ))}
      </div>
    </>
  );
}

export function NotFound() {
  return (
    <>
      <Seo title="Page not found" noindex />
      <div className="mx-auto flex min-h-[70vh] max-w-2xl flex-col items-center justify-center px-5 text-center">
        <p className="font-display text-[8rem] leading-none text-line">404</p>
        <h1 className="display -mt-6 text-5xl">Last call for this page</h1>
        <p className="mt-4 text-muted">The page you're looking for has moved or never existed.</p>
        <div className="mt-8 flex gap-3">
          <ButtonLink to="/">Back home</ButtonLink>
          <ButtonLink to="/menu" variant="outline">See the menu</ButtonLink>
        </div>
      </div>
    </>
  );
}
