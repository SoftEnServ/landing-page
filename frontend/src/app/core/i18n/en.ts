// Textos en inglés (idioma principal). Las claves deben existir también en es.ts.
export const en = {
  meta: {
    title: 'Software Engineering Services | Servicios de Ingeniería en Software',
    description: 'Software development and system solutions for businesses and individuals: we gather your requirements and build the solution.',
  },
  nav: {
    back: 'Back', home: 'Home', services: 'Services', projects: 'Projects', process: 'How we work', cta: "Let's talk",
    menu: 'Open menu', toLight: 'Switch to light mode', toDark: 'Switch to dark mode',
    light: 'Light mode', dark: 'Dark mode', language: 'Language', about: 'About us', contact: 'Contact', privacy: 'Privacy',
  },
  hero: {
    eyebrow: 'Custom Development and Systems',
    titleA: 'Your requirements into ', titleHl: 'solutions that work', titleB: '.',
    lead: 'We listen to you, then we define, to build and deliver your product.',
    cta: 'Tell us about your project', ctaSecondary: 'See projects',
    code: { varName: 'solution', type: 'Solution', fn: 'build', req: 'Requirements', arch: 'architecture', archVal: 'scalable', quality: 'quality', qualityVal: 'tested', comment: '// ✓ Ready for your business' },
  },
  services: {
    eyebrow: 'Services', title: 'These are the areas we work in',
    lead: 'Each one is part of a whole, but they are separate specialties.',
    items: [
      { title: 'Requirements gathering', text: 'We understand your process and turn it into clear, prioritized and measurable requirements.' },
      { title: 'Web applications', text: 'Modern, fast portals, platforms and websites that work on any device.' },
      { title: 'Management systems', text: 'Inventory, sales, scheduling and internal processes built around how you operate.' },
      { title: 'Integrations & APIs', text: 'We connect your tools: ERP, payment gateways, email and third-party services.' },
    ],
  },
  projects: {
    eyebrow: 'Projects', title: 'Get to know us through the solutions we build.',
    touchHint: 'Tap a project to see its demo',
    lead: 'A sample of the kinds of systems we design and develop for our clients.',
    filterLabel: 'Filter projects by status',
    filters: { todos: 'All', en_progreso: 'In progress', completado: 'Completed', planificado: 'Planned' },
    status: { en_progreso: 'In progress', completado: 'Completed', planificado: 'Planned' },
    progress: 'Progress', error: "We couldn't load the projects right now. Please try again in a few minutes.",
    empty: 'There are no projects in this category yet.',
    client: { empresa: 'For businesses', persona: 'For individuals' }, demo: 'View demo →',
    prev: 'Previous projects', next: 'Next projects',
  },
  process: {
    eyebrow: 'How we work', title: 'A simple, transparent process',
    steps: [
      { title: 'We listen', text: 'A kickoff meeting to understand your needs, your users and your goals.' },
      { title: 'We define', text: 'We document requirements, scope and timelines in a clear proposal.' },
      { title: 'We build', text: 'Development in stages, with visible progress and your ongoing feedback.' },
      { title: 'We deliver', text: 'Launch, training and support so the solution keeps growing.' },
    ],
  },
  contact: {
    eyebrow: 'Contact', title: 'A project in mind? A specific problem to solve?',
    lead: "Just tell us what you need, describing your case and your contact details. We'll get back to you shortly to prepare a solution that fits your needs.",
    directly: 'Or write to us directly', copy: 'Copy email', copied: 'Copied!',
    perks: ['A proposal with clear scope and timelines', 'For businesses and individuals'],
    email: 'Email', emailPlaceholder: 'name@company.com',
    message: 'Message', messagePlaceholder: 'Who are you? Tell us more!',
    errEmail: 'Enter a valid email, e.g. name@company.com', errMessage: 'Please write at least 10 characters',
    errSend: "We couldn't send your message. Please try again.",
    send: 'Send message', sending: 'Sending…',
    okTitle: 'Thank you!', okText: "We'll receive your message. We'll reply to the email", again: 'Send another message',
    consent: 'I agree that SoftEnServ may use my email and message to answer my inquiry, as described in the',
    consentLink: 'Privacy policy', errConsent: 'You must accept the privacy policy to send your message',
  },
  about: {
    eyebrow: 'About us', title: 'The people behind every solution',
    lead: 'We are a software engineering team that listens first and builds second.',
    writeTo: 'Write to', profile: 'profile',
  },
  admin: {
    open: 'Admin access', title: 'Administration', hint: 'Enter the 6-digit code',
    digit: 'Digit', checking: 'Checking…', opening: 'Correct code. Opening the panel…',
    blockedPopup: 'Correct code. Your browser blocked the new tab:', openBtn: 'Open the panel',
    invalid: 'Wrong code', blocked: 'Too many attempts. Wait a few minutes and try again.',
    notConfigured: 'Access is not set up yet.', error: "Couldn't check the code. Please try again.", close: 'Close',
  },
  privacy: {
    eyebrow: 'Privacy', title: 'Privacy and personal data policy',
    lead: 'What data we collect on this site, why, for how long, and how you can exercise your rights.',
    version: 'Version', updated: 'last updated', loading: 'Loading the policy…',
    error: "We couldn't load the policy right now. Please try again in a few minutes or write to",
    visitsOn: 'Your visits are logged as described above.',
    visitsOff: 'Visit logging is turned off in this browser.',
    optOut: "Don't log my visits", optIn: 'Log my visits again',
  },
};

export type Dict = typeof en;
