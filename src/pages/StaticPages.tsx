import React, { useState } from 'react';
import { Mail, MapPin, MessageCircle, Phone, Send } from 'lucide-react';
import { Link } from '../lib/router.tsx';
import { useApp } from '../context/AppContext.tsx';
import { readJsonSafe, resolveApiUrl } from '../lib/assetUrl.ts';

export function ContactPage() {
  const { settings, notify } = useApp();
  const [form, setForm] = useState({
    name: '',
    email: '',
    mobile: '',
    subject: '',
    message: '',
  });
  const [submitting, setSubmitting] = useState(false);

  const digits = settings.whatsappNumber.replace(/\D/g, '') || '918908390970';
  const waNumber = digits.length === 10 ? `91${digits}` : digits;
  const waUrl = `https://wa.me/${waNumber}?text=${encodeURIComponent(
    `Hello ${settings.siteName}, I would like to get in touch regarding your services.`
  )}`;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      const res = await fetch(resolveApiUrl('/api/contact'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await readJsonSafe<{ error?: string }>(res);
      if (!res.ok) throw new Error(data.error || 'Failed to send message.');
      notify('Message sent successfully! We will contact you shortly.', 'success');
      setForm({ name: '', email: '', mobile: '', subject: '', message: '' });
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Unable to send message.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="max-w-2xl">
        <h1 className="font-display text-3xl font-bold text-[#172554] sm:text-4xl dark:text-white">
          Contact {settings.siteName}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600 sm:text-base dark:text-slate-300">
          Reach out for custom n8n automation architecture, website or application builds, or
          priority support on your active order.
        </p>
      </div>

      <div className="mt-10 grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <h2 className="font-display text-lg font-semibold text-[#172554] dark:text-white">
              Direct Channels
            </h2>
            <div className="mt-5 space-y-4 text-sm text-slate-700 dark:text-slate-300">
              <div className="flex items-start gap-3">
                <Phone className="mt-0.5 h-4 w-4 text-[#2563EB] dark:text-blue-400" />
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Phone & WhatsApp</div>
                  <div className="font-mono font-semibold text-[#172554] dark:text-white">
                    {settings.contactPhone}
                  </div>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Mail className="mt-0.5 h-4 w-4 text-[#2563EB] dark:text-blue-400" />
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Email</div>
                  <div className="font-medium text-[#172554] dark:text-white">
                    {settings.contactEmail}
                  </div>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <MapPin className="mt-0.5 h-4 w-4 text-[#2563EB] dark:text-blue-400" />
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Studio Location</div>
                  <div className="font-medium text-[#172554] dark:text-white">
                    {settings.contactAddress}
                  </div>
                </div>
              </div>
            </div>

            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-6 flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              <MessageCircle className="h-4 w-4" />
              <span>Chat on WhatsApp Now</span>
            </a>
          </div>
        </div>

        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900"
        >
          <h2 className="font-display text-lg font-semibold text-[#172554] dark:text-white">
            Send Us a Note
          </h2>
          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                Full Name *
              </label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                Email *
              </label>
              <input
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                Mobile Number
              </label>
              <input
                type="tel"
                value={form.mobile}
                onChange={(e) => setForm({ ...form, mobile: e.target.value })}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                Subject *
              </label>
              <input
                type="text"
                required
                value={form.subject}
                onChange={(e) => setForm({ ...form, subject: e.target.value })}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                Message *
              </label>
              <textarea
                rows={4}
                required
                value={form.message}
                onChange={(e) => setForm({ ...form, message: e.target.value })}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
          </div>
          <div className="mt-5">
            <button
              type="submit"
              disabled={submitting}
              className="btn-gradient inline-flex items-center gap-2 rounded-lg px-6 py-3 text-sm font-semibold disabled:opacity-60"
            >
              <Send className="h-4 w-4" />
              <span>{submitting ? 'Sending...' : 'Send Message'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function AboutPage() {
  const { settings } = useApp();
  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm sm:p-12 dark:border-slate-800 dark:bg-slate-900">
        <h1 className="font-display text-3xl font-bold text-[#172554] sm:text-4xl dark:text-white">
          About {settings.siteName}
        </h1>
        <p className="mt-4 text-base leading-relaxed text-slate-600 dark:text-slate-300">
          {settings.siteName} is a specialized digital products and software engineering studio
          helping founders, agencies, and growing enterprises eliminate manual operational work and
          ship modern digital experiences faster.
        </p>
        <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-[#F4F7FF] p-5 dark:border-slate-800 dark:bg-slate-950">
            <h2 className="font-display text-base font-semibold text-[#172554] dark:text-white">
              01. n8n Workflow Engineering
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              Modular, resilient automation blueprints for lead qualification, WhatsApp bots, CRM
              pipelines, and multi-channel publishing.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-[#F4F7FF] p-5 dark:border-slate-800 dark:bg-slate-950">
            <h2 className="font-display text-base font-semibold text-[#172554] dark:text-white">
              02. Websites & Applications
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              Production React, TypeScript, Node.js, and Android solutions built with clean
              relational databases and responsive UI systems.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-[#F4F7FF] p-5 sm:col-span-2 dark:border-slate-800 dark:bg-slate-950">
            <h2 className="font-display text-base font-semibold text-[#172554] dark:text-white">
              03. Executive Presentation Systems
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              Investor pitch decks, QBR templates, and proposal frameworks structured for clear
              financial storytelling and immediate client comprehension.
            </p>
          </div>
        </div>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link to="/products" className="btn-gradient rounded-lg px-6 py-2.5 text-sm font-semibold">
            Explore Our Catalog
          </Link>
          <Link
            to="/contact"
            className="rounded-lg border border-slate-300 bg-white px-6 py-2.5 text-sm font-semibold text-[#172554] hover:border-[#2563EB] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:border-blue-500"
          >
            Contact Our Team
          </Link>
        </div>
      </div>
    </div>
  );
}

export function PrivacyPolicyPage() {
  const { settings } = useApp();
  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-8 text-sm leading-relaxed text-slate-600 shadow-sm sm:p-12 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
        <h1 className="font-display text-3xl font-bold text-[#172554] dark:text-white">
          Privacy Policy
        </h1>
        <p>
          {settings.siteName} respects your privacy and collects only the contact, billing, and
          requirement details necessary to fulfill digital product orders and customer support.
        </p>
        <h2 className="font-display text-lg font-semibold text-[#172554] dark:text-white">
          1. Information We Collect
        </h2>
        <p>
          When you register or place an order, we store your name, mobile number, WhatsApp number,
          optional email address, billing address, and project requirements securely in our
          database.
        </p>
        <h2 className="font-display text-lg font-semibold text-[#172554] dark:text-white">
          2. How We Use Information
        </h2>
        <p>
          Your information is used strictly to generate unique Order IDs, coordinate digital asset
          delivery via WhatsApp or email, and display your personal order history inside your
          customer dashboard. We never sell or rent customer data to third parties.
        </p>
        <h2 className="font-display text-lg font-semibold text-[#172554] dark:text-white">
          3. Contact
        </h2>
        <p>
          For data updates or deletion requests, email {settings.contactEmail} or message{' '}
          {settings.contactPhone}.
        </p>
      </div>
    </div>
  );
}

export function TermsPage() {
  const { settings } = useApp();
  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-8 text-sm leading-relaxed text-slate-600 shadow-sm sm:p-12 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
        <h1 className="font-display text-3xl font-bold text-[#172554] dark:text-white">
          Terms and Conditions
        </h1>
        <p>
          By placing an order on {settings.siteName}, you agree to the following terms governing
          digital product licensing and custom software delivery.
        </p>
        <h2 className="font-display text-lg font-semibold text-[#172554] dark:text-white">
          1. Order Confirmation
        </h2>
        <p>
          Submitting the order form records your order in our system and opens a pre-filled
          WhatsApp message to the owner ({settings.contactPhone}). Orders move from Pending to
          Confirmed once details and payment terms are verified on WhatsApp.
        </p>
        <h2 className="font-display text-lg font-semibold text-[#172554] dark:text-white">
          2. Digital Product Licensing
        </h2>
        <p>
          Delivered n8n JSON blueprints, websites, applications, and PPT decks are licensed for
          your organization&apos;s internal or client deployment as specified in the product scope,
          and may not be resold as competing template packs.
        </p>
        <h2 className="font-display text-lg font-semibold text-[#172554] dark:text-white">
          3. Custom Revisions
        </h2>
        <p>
          Website and application packages include agreed scope revisions prior to final handover.
          Instant-download digital templates include setup documentation and WhatsApp assistance.
        </p>
      </div>
    </div>
  );
}
