import React, { useState } from 'react';
import { CheckCircle2, MessageCircle, Plus, X } from 'lucide-react';
import { readJsonSafe, resolveApiUrl } from '../lib/assetUrl.ts';

type CustomCategory =
  | 'n8n Workflow'
  | 'Website Development'
  | 'Apps Development'
  | 'Presentation / PPT';

interface CustomOrderFormState {
  projectRequirements: string;
  budget: string;
  neededFeatures: string;
  companyName: string;
  email: string;
  mobileNumber: string;
  whatsappNumber: string;
}

interface CustomOrderConfirmation {
  orderNumber: string;
  category: string;
  whatsappUrl: string;
  whatsappMessage: string;
}

const CUSTOM_ORDER_CATEGORIES: CustomCategory[] = [
  'n8n Workflow',
  'Website Development',
  'Apps Development',
  'Presentation / PPT',
];

const EMPTY_FORM: CustomOrderFormState = {
  projectRequirements: '',
  budget: '',
  neededFeatures: '',
  companyName: '',
  email: '',
  mobileNumber: '',
  whatsappNumber: '',
};

const TARGET_WHATSAPP_NUMBER = '918908390970';

function buildClientWhatsAppUrl(params: {
  orderNumber: string;
  category: string;
  form: CustomOrderFormState;
}) {
  const message = [
    'NEW CUSTOM SERVICE ENQUIRY - AUTONEX AI',
    `Order ID: ${params.orderNumber}`,
    `Service Category: ${params.category}`,
    `Company Name: ${params.form.companyName.trim()}`,
    `Your Query: ${params.form.projectRequirements.trim()}`,
    `Required Features: ${params.form.neededFeatures.trim()}`,
    `Your Budget: ${params.form.budget.trim()}`,
    `Email ID: ${params.form.email.trim()}`,
    `Mobile Number: ${params.form.mobileNumber.trim()}`,
    `WhatsApp Number: ${params.form.whatsappNumber.trim()}`,
  ].join('\n');
  return {
    whatsappMessage: message,
    whatsappUrl: `https://wa.me/${TARGET_WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`,
  };
}

export function CustomOrderSection() {
  const [openForms, setOpenForms] = useState<Record<CustomCategory, boolean>>({
    'n8n Workflow': false,
    'Website Development': false,
    'Apps Development': false,
    'Presentation / PPT': false,
  });

  const [forms, setForms] = useState<Record<CustomCategory, CustomOrderFormState>>({
    'n8n Workflow': { ...EMPTY_FORM },
    'Website Development': { ...EMPTY_FORM },
    'Apps Development': { ...EMPTY_FORM },
    'Presentation / PPT': { ...EMPTY_FORM },
  });

  const [submitting, setSubmitting] = useState<Record<CustomCategory, boolean>>({
    'n8n Workflow': false,
    'Website Development': false,
    'Apps Development': false,
    'Presentation / PPT': false,
  });

  const [errors, setErrors] = useState<Record<CustomCategory, string | null>>({
    'n8n Workflow': null,
    'Website Development': null,
    'Apps Development': null,
    'Presentation / PPT': null,
  });

  const [confirmations, setConfirmations] = useState<
    Record<CustomCategory, CustomOrderConfirmation | null>
  >({
    'n8n Workflow': null,
    'Website Development': null,
    'Apps Development': null,
    'Presentation / PPT': null,
  });

  const toggleForm = (category: CustomCategory) => {
    setOpenForms((prev) => ({ ...prev, [category]: !prev[category] }));
    setErrors((prev) => ({ ...prev, [category]: null }));
  };

  const updateField = (
    category: CustomCategory,
    field: keyof CustomOrderFormState,
    value: string
  ) => {
    setForms((prev) => ({
      ...prev,
      [category]: {
        ...prev[category],
        [field]: value,
      },
    }));
  };

  const handleSubmit = async (e: React.FormEvent, category: CustomCategory) => {
    e.preventDefault();
    if (submitting[category]) return;

    const current = forms[category];
    const mobileDigits = current.mobileNumber.replace(/\D/g, '');
    const waDigits = current.whatsappNumber.replace(/\D/g, '');

    if (current.projectRequirements.trim().length < 5) {
      setErrors((prev) => ({
        ...prev,
        [category]: 'Please enter Your Query (minimum 5 characters).',
      }));
      return;
    }
    if (!current.budget.trim()) {
      setErrors((prev) => ({ ...prev, [category]: 'Please enter Your Budget.' }));
      return;
    }
    if (current.neededFeatures.trim().length < 3) {
      setErrors((prev) => ({ ...prev, [category]: 'Please describe Required Features.' }));
      return;
    }
    if (current.companyName.trim().length < 2) {
      setErrors((prev) => ({ ...prev, [category]: 'Please enter Company Name.' }));
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(current.email.trim())) {
      setErrors((prev) => ({ ...prev, [category]: 'Please enter a valid Email ID.' }));
      return;
    }
    if (mobileDigits.length < 10 || mobileDigits.length > 15) {
      setErrors((prev) => ({
        ...prev,
        [category]: 'Please enter a valid 10 to 15 digit Mobile Number.',
      }));
      return;
    }
    if (waDigits.length < 10 || waDigits.length > 15) {
      setErrors((prev) => ({
        ...prev,
        [category]: 'Please enter a valid 10 to 15 digit WhatsApp Number.',
      }));
      return;
    }

    setErrors((prev) => ({ ...prev, [category]: null }));
    setSubmitting((prev) => ({ ...prev, [category]: true }));

    try {
      const res = await fetch(resolveApiUrl('/api/custom-orders'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category,
          projectRequirements: current.projectRequirements.trim(),
          budget: current.budget.trim(),
          neededFeatures: current.neededFeatures.trim(),
          companyName: current.companyName.trim(),
          email: current.email.trim(),
          mobileNumber: current.mobileNumber.trim(),
          whatsappNumber: current.whatsappNumber.trim(),
        }),
      });
      const data = await readJsonSafe<{
        order?: { orderNumber: string; category: string };
        whatsappUrl?: string;
        whatsappMessage?: string;
        error?: string;
      }>(res);
      if (!res.ok || !data.order) {
        throw new Error(data.error || 'Failed to place order.');
      }
      const savedOrder = data.order;

      const fallback = buildClientWhatsAppUrl({
        orderNumber: savedOrder.orderNumber,
        category: savedOrder.category,
        form: current,
      });
      const whatsappUrl = data.whatsappUrl || fallback.whatsappUrl;
      const whatsappMessage = data.whatsappMessage || fallback.whatsappMessage;

      setConfirmations((prev) => ({
        ...prev,
        [category]: {
          orderNumber: savedOrder.orderNumber,
          category: savedOrder.category,
          whatsappUrl,
          whatsappMessage,
        },
      }));
      setForms((prev) => ({ ...prev, [category]: { ...EMPTY_FORM } }));
      setOpenForms((prev) => ({ ...prev, [category]: false }));

      const anchor = document.createElement('a');
      anchor.href = whatsappUrl;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      anchor.click();
    } catch (err: unknown) {
      setErrors((prev) => ({
        ...prev,
        [category]: err instanceof Error ? err.message : 'Unable to place order.',
      }));
    } finally {
      setSubmitting((prev) => ({ ...prev, [category]: false }));
    }
  };

  return (
    <section
      id="custom-orders"
      aria-labelledby="custom-orders-heading"
      className="border-t border-slate-200/80 bg-[#F4F7FF] py-14 dark:border-slate-800 dark:bg-slate-950"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <h2
            id="custom-orders-heading"
            className="font-display text-2xl font-bold tracking-tight text-[#172554] dark:text-white sm:text-3xl"
          >
            Custom Service Order
          </h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 sm:text-base">
            Choose a service category below and click New Order to send your requirements directly
            on WhatsApp.
          </p>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2">
          {CUSTOM_ORDER_CATEGORIES.map((category) => {
            const isOpen = openForms[category];
            const form = forms[category];
            const isSubmitting = submitting[category];
            const error = errors[category];
            const confirmation = confirmations[category];

            return (
              <div
                key={category}
                className="flex flex-col rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h3 className="font-display text-lg font-bold text-[#172554] dark:text-white sm:text-xl">
                      {category}
                    </h3>
                    <p className="mt-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                      Custom Service Order
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => toggleForm(category)}
                    aria-expanded={isOpen}
                    aria-label={
                      isOpen ? `Close ${category} New Order form` : `New Order for ${category}`
                    }
                    className="btn-gradient inline-flex h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-4 text-xs font-semibold shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
                  >
                    {isOpen ? (
                      <>
                        <X className="h-4 w-4 shrink-0" />
                        <span>Close</span>
                      </>
                    ) : (
                      <>
                        <Plus className="h-4 w-4 shrink-0" />
                        <span>New Order</span>
                      </>
                    )}
                  </button>
                </div>

                {confirmation && (
                  <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/60 dark:text-emerald-200">
                    <div className="flex items-start gap-2.5">
                      <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold">
                          Order ready for {confirmation.category}
                        </p>
                        <p className="mt-1 text-xs text-emerald-800 dark:text-emerald-300">
                          Order ID:{' '}
                          <span className="font-mono font-bold tabular-nums">
                            {confirmation.orderNumber}
                          </span>
                        </p>
                        <pre className="mt-3 whitespace-pre-wrap rounded-lg border border-emerald-200 bg-white p-3 font-mono text-[11px] leading-relaxed text-[#172554] dark:border-emerald-900/50 dark:bg-slate-900 dark:text-slate-100">
                          {confirmation.whatsappMessage}
                        </pre>
                        <a
                          href={confirmation.whatsappUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-3 inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-700"
                        >
                          <MessageCircle className="h-4 w-4 shrink-0" />
                          <span>Open WhatsApp (+91 8908390970)</span>
                        </a>
                      </div>
                    </div>
                  </div>
                )}

                {isOpen && (
                  <form
                    onSubmit={(e) => handleSubmit(e, category)}
                    className="mt-6 space-y-4 border-t border-slate-100 pt-5 dark:border-slate-800"
                  >
                    {error && (
                      <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800 dark:border-red-900/50 dark:bg-red-950/60 dark:text-red-200">
                        {error}
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                        Your Query *
                      </label>
                      <textarea
                        rows={3}
                        required
                        value={form.projectRequirements}
                        onChange={(e) =>
                          updateField(category, 'projectRequirements', e.target.value)
                        }
                        placeholder="What do you want to build?"
                        className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                        Your Budget *
                      </label>
                      <input
                        type="text"
                        required
                        value={form.budget}
                        onChange={(e) => updateField(category, 'budget', e.target.value)}
                        placeholder="Enter your estimated budget."
                        className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                        Required Features *
                      </label>
                      <textarea
                        rows={2}
                        required
                        value={form.neededFeatures}
                        onChange={(e) => updateField(category, 'neededFeatures', e.target.value)}
                        placeholder="Describe the features you need."
                        className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                        Company Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={form.companyName}
                        onChange={(e) => updateField(category, 'companyName', e.target.value)}
                        placeholder="Enter your company name"
                        className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                        Email ID *
                      </label>
                      <input
                        type="email"
                        required
                        value={form.email}
                        onChange={(e) => updateField(category, 'email', e.target.value)}
                        placeholder="you@company.com"
                        className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                          Mobile Number *
                        </label>
                        <input
                          type="tel"
                          required
                          value={form.mobileNumber}
                          onChange={(e) => updateField(category, 'mobileNumber', e.target.value)}
                          placeholder="10-digit mobile number"
                          className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                          WhatsApp Number *
                        </label>
                        <input
                          type="tel"
                          required
                          value={form.whatsappNumber}
                          onChange={(e) => updateField(category, 'whatsappNumber', e.target.value)}
                          placeholder="10-digit WhatsApp number"
                          className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="btn-gradient flex w-full items-center justify-center gap-2 rounded-lg px-5 py-3 text-sm font-semibold disabled:opacity-60"
                    >
                      <MessageCircle className="h-4 w-4 shrink-0" />
                      <span>{isSubmitting ? 'Preparing Order...' : 'Place Order'}</span>
                    </button>
                  </form>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
