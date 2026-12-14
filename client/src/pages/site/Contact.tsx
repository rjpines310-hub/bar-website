import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { CircleCheck, Clock, Mail, MapPin, Phone } from 'lucide-react';
import { api, errorMessage, fieldErrors } from '../../lib/api';
import { hoursSummary } from '../../lib/format';
import { useSettings } from '../../context/Settings';
import { Button, ButtonLink, Input, PageLoader, Select, Textarea } from '../../components/ui';
import { PageHeader } from '../../components/site/SiteLayout';
import { SocialIcons } from '../../components/site/SocialIcons';
import { Seo } from '../../components/site/Seo';

const SUBJECTS = ['General enquiry', 'Private hire & events', 'Large group booking', 'Press & partnerships', 'Lost & found', 'Feedback'];

export default function Contact() {
  const { settings } = useSettings();
  const [form, setForm] = useState({ name: '', email: '', phone: '', subject: SUBJECTS[0], message: '', website: '' });
  const [sent, setSent] = useState(false);
  const m = useMutation({ mutationFn: () => api.post('/public/contact', form), onSuccess: () => setSent(true) });
  const errs = fieldErrors(m.error);
  if (!settings) return <PageLoader />;
  const { contact, hours, social } = settings;

  return (
    <>
      <Seo title="Contact & Location" description={`Find ${settings.general.name} at ${contact.addressLine}, ${contact.city}. Opening hours, directions and enquiries.`} />
      <PageHeader eyebrow="Visit & Contact" title="Come find us" intro={contact.directions} />

      <div className="mx-auto grid max-w-7xl gap-14 px-5 py-14 sm:px-8 sm:py-20 lg:grid-cols-12">
        <div className="space-y-10 lg:col-span-5">
          <ul className="space-y-6">
            <li className="flex gap-4"><MapPin className="mt-1 size-5 shrink-0 text-gold" /><div><p className="font-display text-2xl text-cream">{contact.addressLine}</p><p className="text-muted">{contact.city}</p><a className="mt-1 inline-block text-xs uppercase tracking-[0.16em] text-gold hover:text-gold-light" target="_blank" rel="noopener noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(contact.mapQuery)}`}>Get directions →</a></div></li>
            <li className="flex gap-4"><Phone className="mt-1 size-5 shrink-0 text-gold" /><a href={`tel:${contact.phone.replace(/\s/g, '')}`} className="font-display text-2xl text-cream hover:text-gold-light">{contact.phone}</a></li>
            <li className="flex gap-4"><Mail className="mt-1 size-5 shrink-0 text-gold" /><a href={`mailto:${contact.email}`} className="break-all font-display text-2xl text-cream hover:text-gold-light">{contact.email}</a></li>
          </ul>
          <div>
            <p className="eyebrow mb-4 flex items-center gap-2"><Clock className="size-3.5" /> Opening hours</p>
            <ul className="space-y-2 text-sm">
              {hoursSummary(hours.days).map((r) => (
                <li key={r.label} className="flex justify-between border-b border-line/60 pb-2"><span className="text-muted">{r.label}</span><span className={r.value === 'Closed' ? 'text-dim' : 'text-parchment'}>{r.value}</span></li>
              ))}
            </ul>
            {hours.note && <p className="mt-3 text-xs text-dim">{hours.note}</p>}
          </div>
          <div className="-ml-2"><SocialIcons social={social} className="size-5" /></div>
        </div>

        <div className="lg:col-span-7">
          <div className="border border-line bg-coal p-6 sm:p-10">
            {sent ? (
              <div className="py-10 text-center">
                <CircleCheck className="mx-auto size-10 text-gold" />
                <p className="display mt-5 text-4xl">Thank you</p>
                <p className="mt-3 text-muted">We've received your message and will reply within one business day.</p>
                <div className="mt-8 flex justify-center gap-3">
                  <Button variant="outline" onClick={() => { setSent(false); setForm({ ...form, message: '' }); }}>Send another</Button>
                  <ButtonLink to="/reservations">Reserve a table</ButtonLink>
                </div>
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  m.mutate();
                }}
                className="space-y-5"
              >
                <h2 className="display text-3xl">Send us a note</h2>
                <div className="grid gap-5 sm:grid-cols-2">
                  <Input label="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required error={errs.name} autoComplete="name" />
                  <Input label="Email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required error={errs.email} autoComplete="email" />
                  <Input label="Phone" type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} error={errs.phone} autoComplete="tel" />
                  <Select label="Subject" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} error={errs.subject}>
                    {SUBJECTS.map((s) => <option key={s}>{s}</option>)}
                  </Select>
                </div>
                <Textarea label="Message" rows={6} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} required minLength={10} error={errs.message} />
                {/* Honeypot: hidden from people, tempting for bots */}
                <input type="text" name="website" value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />
                {m.isError && !Object.keys(errs).length && <p className="text-sm text-danger" role="alert">{errorMessage(m.error)}</p>}
                <Button type="submit" size="lg" loading={m.isPending}>Send message</Button>
              </form>
            )}
          </div>
        </div>
      </div>

      <div className="h-[420px] border-t border-line">
        <iframe
          title="Map"
          src={`https://www.google.com/maps?q=${encodeURIComponent(contact.mapQuery)}&output=embed`}
          className="size-full grayscale-[0.85] invert-[0.92] hue-rotate-180 contrast-[0.9]"
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
        />
      </div>
    </>
  );
}
