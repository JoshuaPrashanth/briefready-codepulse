export interface SampleRequest {
  id: string;
  label: string;
  channel: string;
  text: string;
}

export const SAMPLE_REQUESTS: SampleRequest[] = [
  {
    id: 'official-example',
    label: 'Official Example: Modern website quickly',
    channel: 'WhatsApp',
    text: 'Build a modern website quickly',
  },
  {
    id: 'contradiction-test',
    label: 'Scope Conflict: Simple cheap app + AI + payments',
    channel: 'WhatsApp',
    text: 'Bro we need a simple cheap app ASAP for our store. It should work on iOS and Android, have AI chat, Razorpay payment gateway, authentication, and an admin dashboard. Make it look sleek and user-friendly!',
  },
  {
    id: 'bakery-whatsapp',
    label: 'WhatsApp: Local bakery online orders (with PII)',
    channel: 'WhatsApp',
    text: 'Hey! Contact me at priya.bakes@gmail.com or +91 98450 12345. We need a simple, clean website for our bakery ASAP. People should see our menu and order cakes on WhatsApp. Make it look modern and mobile responsive. We will provide our logo and cake photos, budget is around Rs 15,000. Can we launch next week?',
  },
  {
    id: 'clinic-email',
    label: 'Email: Dental clinic appointment portal',
    channel: 'Email',
    text: 'Hi team, we want to build a professional web app for our dental clinic by Feb 15. Patients need a booking form and doctors need an admin dashboard to check appointments. Keep it very user-friendly and affordable. We also need basic SEO and hosting setup eventually.',
  },
  {
    id: 'clear-spec',
    label: 'High-Clarity Spec: Photography studio portfolio',
    channel: 'Email',
    text: 'Hello, we need a 5 pages portfolio website for our photography studio by Jan 25. Must include a home page, photo gallery, pricing table, Instagram feed, and contact form with dark theme. Our team will provide all photos, logo, and text copy. Budget is Rs 35,000. Final delivery requires mobile responsive layout and deployment on our domain.',
  },
];
