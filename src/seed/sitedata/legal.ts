// ─────────────────────────────────────────────────────────────────────────
// Policy / trust pages: privacy, terms, refund, cookie, disclaimer, editorial.
//
// REVISION 2026-12-14: the live text of both sites (glorytecks.com and
// glorytecks.in read the same CMS table, legal_docs). Applied with
// `npx tsx src/scripts/legal-docs.ts apply --effective-date 2026-12-14 …`;
// the June 2026 text it replaced is in backups/legal/ and in
// local-only/2026-12-14-legal-audit/before/.
//
// What changed from the 2026-10-16 reviewed draft:
//   - Microsoft Clarity runs now (the CSP allows clarity.ms and GTM-TD5HFZ79
//     loads it on every page), so the privacy and cookie policies describe it;
//     main-website/lib/seo/legalPolicies.test.ts keeps that in step with the CSP.
//   - The website is served by Cloudflare; the API still runs on Vercel (iad1,
//     checked 2026-12-14 for both backends) and the database in Japan.
//   - Privacy: a Grievance Officer section with a one-month answer time, and
//     the rights a learner has (access, correction, deletion, withdrawal,
//     nomination), in the plain-language standard of the DPDP Act and Rules.
//   - Terms: sections on batches, conduct, recordings and certificates, like
//     other Indian training institutes publish, without unconfirmed promises.
//   - Refund: a batch we cancel or postpone can be moved or refunded. No
//     refund window, deduction or timeline is published until the business
//     approves one (backend/tests/legalDocs.test.ts enforces this).
//   - Disclaimer: learner stories are individual experiences.
//
// Every statement below is either confirmed in the code and settings or marked:
//   REVIEW(legal)    — wording to be checked by an Indian legal professional
//   REVIEW(business) — a fact or commitment the business must confirm
// This text was prepared with AI assistance; it is not legal advice.
//
// Contact constants match main-website/config/business.ts (nap.test.ts reads
// them here too).
// ─────────────────────────────────────────────────────────────────────────

export type LegalSection = {
  heading: string;
  paragraphs?: string[];
  bullets?: string[];
};

export type LegalDoc = {
  slug: string;
  title: string;
  metaTitle: string;
  metaDescription: string;
  updated: string; // ISO date (YYYY-MM-DD) of the last change to the text
  intro: string;
  sections: LegalSection[];
};

const ADDRESS = "611, Annapurna Block, Aditya Enclave, Ameerpet, Hyderabad – 500038, Telangana, India";
const PHONE = "+91 99080 99980";
const EMAIL = "info@glorytecks.com";

/**
 * The date this revision of the text was written. `legal-docs.ts apply`
 * replaces it with the real publication date (`--effective-date`), so the
 * live page never shows a date earlier than the text it heads.
 */
export const REVISION_DATE = "2026-12-14";

const contactSection: LegalSection = {
  heading: "Contact Us",
  paragraphs: [
    `If you have any questions about this document, contact GloryTecks by email at ${EMAIL}, by phone at ${PHONE}, or in person at ${ADDRESS}.`,
  ],
};

export const legalDocs: LegalDoc[] = [
  /* ── Privacy Policy ───────────────────────────────────────────────────── */
  {
    slug: "privacy-policy",
    title: "Privacy Policy",
    metaTitle: "Privacy Policy | GloryTecks IT Training Institute Hyderabad",
    metaDescription:
      "What personal information GloryTecks collects through its website forms and chat, how it is used and shared, how long it is kept, and how to make a request.",
    updated: REVISION_DATE,
    intro:
      "This policy explains what personal information GloryTecks (\"we\", \"us\") collects when you use this website or contact us through it, why we collect it, who it is shared with, how long we keep it, your rights, and how to reach our Grievance Officer.",
    sections: [
      {
        heading: "Who We Are",
        paragraphs: [
          // REVIEW(business): add the legal entity name (company, LLP or proprietor) and its registered address.
          "GloryTecks is an IT training institute in Ameerpet, Hyderabad, India. We decide how the personal information described in this policy is used. Our contact details are at the end of this policy.",
        ],
      },
      {
        heading: "Information We Collect",
        paragraphs: ["We collect the information you choose to send us, plus some technical information when you browse:"],
        bullets: [
          "Enquiry forms (the contact form, course enquiry, free demo, brochure and enrolment request forms, including those that open in a pop-up): your name and phone number and, depending on the form, your email address, the course you choose, a subject and your message, and which form or button you used.",
          "Chat assistant: your name and the address of the page where you started the chat, then — only if you choose to answer — the course you are interested in, your phone number, email address, your current profile (for example student or working professional) and whether you prefer online or classroom training. Each answer is saved as you give it, so an unfinished chat is still kept.",
          "Calls and WhatsApp messages: the details you choose to share with us when you call or message us.",
          "Technical information: when you visit, our servers and hosting providers record your IP address, your browser and device type, the page you asked for and the page that linked to it. Google Analytics and Microsoft Clarity also collect information about how you use the site — see \"Analytics and Similar Technologies\" below.",
          "We do not ask for payment details, identity documents or passwords on this website.",
        ],
      },
      {
        heading: "How We Use Your Information",
        bullets: [
          "To reply to your enquiry, arrange a free demo class and talk to you about the courses you asked about, by phone, WhatsApp or email.",
          "To keep a record of enquiries so our team can follow them up.",
          "To understand how the website is used and to improve it, using the analytics tools described below.",
          "To keep the website secure, prevent abuse such as spam form submissions, and fix problems.",
          // REVIEW(business): if you send promotional messages beyond replying to an enquiry, describe them here and collect consent for them first.
          "To comply with our legal obligations.",
        ],
      },
      {
        heading: "When You Choose WhatsApp",
        paragraphs: [
          "If you use a WhatsApp button, or choose WhatsApp when booking a demo, WhatsApp opens with a message containing the details you entered, such as your name, phone number and course. Messages you send through WhatsApp are handled by WhatsApp under its own terms and privacy policy.",
        ],
      },
      {
        heading: "Analytics and Similar Technologies",
        paragraphs: [
          // REVIEW(business): confirm whether Google Signals or a Google Ads link is enabled in Google Analytics, and keep Clarity's masking at Strict or Balanced so typed text is not recorded.
          "Every page of this website loads Google Tag Manager and Google Analytics 4. Google Analytics measures visits and how pages are used, using cookies and similar identifiers, and sends this information to Google.",
          "Google Tag Manager also loads Microsoft Clarity. We use Microsoft Clarity to see how visitors use and interact with our website through behavioural metrics, heatmaps and session replay, so that we can improve the website and our services and keep it secure. Clarity captures this usage data with first-party and third-party cookies and similar technologies. Microsoft also uses this data, including for advertising, as described in the Microsoft Privacy Statement.",
          // REVIEW(legal): analytics without a consent step. Before the DPDP Rules' notice and consent provisions apply (expected May 2027), add a consent banner and switch these tools on only after consent.
          "These tools start when a page opens. This website does not currently show a cookie banner or offer an on-site switch to turn them off; our Cookie Policy lists the cookies involved and explains how to block them in your browser.",
          "When you submit a form or use a call or WhatsApp button, we record that event in Google Analytics without your name, phone number or email address.",
        ],
      },
      {
        heading: "Embedded Content",
        paragraphs: [
          "Some pages show a Google Maps map of our centre, and the home page and some course pages show YouTube videos. This content is loaded from Google, which receives information such as your IP address when it loads and may set its own cookies or store information in your browser.",
        ],
      },
      {
        heading: "Who We Share Information With",
        paragraphs: ["We do not sell your personal information. We share it only with:"],
        bullets: [
          "Service providers that run our website and systems for us: Cloudflare (website hosting and security), Vercel (our application server), Supabase (database), Redis Cloud (caching and abuse prevention) and Cloudinary (images and documents shown on the site).",
          "Google and Microsoft, through the analytics tools and embedded content described above.",
          "Authorities, when the law requires us to.",
        ],
      },
      {
        heading: "Where Your Information Is Stored",
        paragraphs: [
          // REVIEW(legal): cross-border wording. Re-check the regions when hosting changes: database ap-northeast-1 (Tokyo); application server iad1 (United States) for both backends on 2026-12-14.
          "Our service providers store and process information on servers outside India: our database is hosted in Japan, our application server runs in the United States, and Cloudflare serves the website from data centres around the world. Analytics data is processed by Google and Microsoft on their own infrastructure.",
        ],
      },
      {
        heading: "How Long We Keep It",
        paragraphs: [
          // REVIEW(business): decide a fixed retention period for enquiries (there is no automatic deletion today) and schedule the deletion before May 2027.
          "We keep enquiry records for as long as we need them to deal with your enquiry or your enrolment, and for any longer period the law requires. You can ask us to delete your details at any time — see \"Your Rights\". Server logs are kept by our hosting providers for a limited period, and analytics data according to the retention settings of Google Analytics and Microsoft Clarity.",
        ],
      },
      {
        heading: "Security",
        paragraphs: [
          "Your details are sent to us over an encrypted (HTTPS) connection. Enquiry records can be opened only by authorised GloryTecks staff, through password-protected accounts with role-based permissions, and our database refuses access to anyone not using our server's credentials. No method of storing or sending information online is completely secure, so we cannot promise that it will never be accessed without authorisation.",
        ],
      },
      {
        heading: "Your Rights",
        paragraphs: ["You can ask us to:"],
        bullets: [
          "tell you what personal information we hold about you, how we use it and who we have shared it with, and give you a copy;",
          "correct, complete or update information that is inaccurate, incomplete or out of date;",
          "delete your information, unless we need to keep it to comply with the law;",
          "stop contacting you, or withdraw a consent you gave us (this does not affect what we did before you withdrew it);",
          "deal with a person you nominate to exercise these rights for you if you die or become unable to do so yourself.",
        ],
      },
      {
        heading: "Grievance Officer",
        paragraphs: [
          // REVIEW(business): add the Grievance Officer's name (DPDP Act s.8(9); DPDP Rules 2025 r.9 from May 2027).
          `Questions, requests and complaints about your personal information are handled by our Grievance Officer. Write to ${EMAIL} with "Privacy request" in the subject, call ${PHONE}, or write to the Grievance Officer, GloryTecks, ${ADDRESS}. We may ask you to confirm your identity before acting on a request.`,
          // REVIEW(legal): one month follows the IT Act's 2011 privacy rules; the DPDP Rules allow up to 90 days once they apply.
          "We will acknowledge your request and resolve it within one month of receiving it. If you are not satisfied with our response, you may also be able to complain to the Data Protection Board of India.",
        ],
      },
      {
        heading: "Children",
        paragraphs: [
          // REVIEW(legal): under the DPDP Act a child is anyone under 18; rule 10 (verifiable parental consent) applies from May 2027.
          "This website is not directed at children. If you are under 18, please ask a parent or guardian to contact us for you; we need their consent before we use your details for an enrolment.",
        ],
      },
      {
        heading: "Third-Party Links",
        paragraphs: [
          "Our website links to other sites, such as YouTube, LinkedIn and WhatsApp. Their own privacy policies apply when you use them.",
        ],
      },
      {
        heading: "Changes to This Policy",
        paragraphs: [
          "We update the \"Last updated\" date at the top of this page whenever this policy changes.",
        ],
      },
      contactSection,
    ],
  },

  /* ── Terms of Service ─────────────────────────────────────────────────── */
  {
    slug: "terms",
    title: "Terms of Service",
    metaTitle: "Terms of Service | GloryTecks IT Training Institute Hyderabad",
    metaDescription:
      "The terms that apply when you use the GloryTecks website and when you enrol in a GloryTecks IT training course in Hyderabad.",
    updated: REVISION_DATE,
    intro:
      // REVIEW(legal): acceptance wording for website use versus enrolment.
      "These terms apply when you use the GloryTecks website. If you enrol in a course, the sections on courses, enrolment, fees and learning also apply, together with any written terms we give you when you enrol. By using the website you agree to these terms.",
    sections: [
      {
        heading: "Courses, Batches and Schedules",
        paragraphs: [
          "Course pages describe each course's topics, tools and typical duration. We update courses to keep them current, so content, trainers, schedules and formats can change. The details confirmed with you when you enrol — course, batch, timings, mode and fees — are the ones that apply to you.",
          "If we postpone, merge or cancel a batch, for example because too few learners have joined, we will tell you as early as we can, and you can choose to join another batch or ask for a refund of the fees you paid for it.",
        ],
      },
      {
        heading: "Enrolment",
        paragraphs: [
          // REVIEW(business): confirm that enrolment terms (course, batch, fees, refund and transfer terms) are always confirmed in writing before payment.
          "You cannot enrol in a course or pay for one through this website. To enrol, contact us; we will confirm the course, batch, fees and payment terms with you before you pay.",
        ],
      },
      {
        heading: "Fees & Payments",
        bullets: [
          "The fees and payment terms for your enrolment are those confirmed with you before you pay. Any fee or instalment figure you see elsewhere is indicative until we confirm it.",
          "Discounts, where offered, are at our discretion and subject to eligibility.",
          "Refunds, cancellations and batch transfers are covered by our Refund Policy.",
        ],
      },
      {
        heading: "Attendance and Conduct",
        bullets: [
          "Give us accurate information when you enquire or enrol.",
          "Attend your sessions and complete the practice work; how much you gain from a course depends on your own effort.",
          "Treat trainers, staff and other learners with respect. Harassment, disruption of classes or misuse of course access can lead to removal from a batch, after we have told you why.",
        ],
      },
      {
        heading: "Recordings and Online Access",
        paragraphs: [
          // REVIEW(business): confirm how long recordings and platform access last, and add it here once fixed.
          "If you are given class recordings, learning materials or access to an online learning platform, they are for your own learning. Keep your access to yourself and do not share recordings, links or materials with others. Access lasts for the period confirmed with you when you enrol.",
        ],
      },
      {
        heading: "Certificates",
        paragraphs: [
          // REVIEW(business): confirm what a learner must complete (sessions, project, assessment) to receive the certificate.
          "When you complete a course, including any project or assessment it requires, you can receive a GloryTecks course completion certificate. It shows that you completed a GloryTecks course; unless it says otherwise, it is not a degree or a qualification recognised by a university or a government body.",
        ],
      },
      {
        heading: "Placement Assistance",
        paragraphs: [
          // REVIEW(business): confirm which courses include placement support and what it consists of.
          "Where a course includes placement assistance, it can include help with your resume, interview practice and information about job openings. It is a support service, not a guarantee of a job: hiring decisions are made by employers and depend on your skills, your interview performance and the job market.",
        ],
      },
      {
        heading: "Intellectual Property",
        paragraphs: [
          "The website's content, our course materials and recordings, and the GloryTecks name and logo belong to GloryTecks or to those who licensed them to us. You may use course materials for your own learning. You may not copy, share, sell or publish them without our written permission.",
        ],
      },
      {
        heading: "Acceptable Use",
        bullets: [
          "Use the website lawfully and for its intended purpose.",
          "Do not try to disrupt, overload or gain unauthorised access to the website or our systems.",
          "Do not submit false information, or another person's details without their permission, in our forms.",
          "Do not copy substantial parts of the website for republication.",
        ],
      },
      {
        heading: "Website Availability",
        paragraphs: [
          // REVIEW(legal): "as is" wording under Indian consumer law.
          "We work to keep the website accurate and available, but it is provided as it is. Content may change and the website may sometimes be unavailable.",
        ],
      },
      {
        heading: "Limitation of Liability",
        paragraphs: [
          // REVIEW(legal): limitation clause and its enforceability.
          "Nothing in these terms limits any right you have under Indian consumer protection law. To the extent the law allows, GloryTecks is not liable for indirect or consequential losses arising from your use of the website or a course, and our total liability for a course is limited to the fees you paid for it.",
        ],
      },
      {
        heading: "Complaints",
        paragraphs: [
          "If something is not right with a course or our service, please tell us using the contact details below so we can put it right. This does not affect your right to approach a consumer commission under Indian consumer protection law.",
        ],
      },
      {
        heading: "Governing Law",
        paragraphs: [
          // REVIEW(legal): jurisdiction clause (the June text said "exclusive jurisdiction").
          "These terms are governed by the laws of India. Disputes are subject to the jurisdiction of the courts at Hyderabad, Telangana.",
        ],
      },
      {
        heading: "Changes to These Terms",
        paragraphs: [
          "We may update these terms; the version on this page applies from its \"Last updated\" date. The terms confirmed with you at enrolment continue to apply to that enrolment.",
        ],
      },
      contactSection,
    ],
  },

  /* ── Refund Policy ────────────────────────────────────────────────────── */
  {
    slug: "refund-policy",
    title: "Refund Policy",
    metaTitle: "Refund Policy | GloryTecks IT Training Institute Hyderabad",
    metaDescription:
      "How refund, cancellation and batch-transfer requests for GloryTecks courses are handled, and how to make a request.",
    updated: REVISION_DATE,
    intro:
      "We want you to be confident before you enrol. This page explains how refund, cancellation and batch-transfer requests for GloryTecks courses are handled and how to make one.",
    sections: [
      {
        heading: "Free Demo First",
        paragraphs: [
          "You can attend a free demo class before you enrol, so you can judge the trainer, the course content and the teaching style before you pay.",
        ],
      },
      {
        heading: "Terms for Your Enrolment",
        paragraphs: [
          // REVIEW(business): replace this section with the approved rules — refund window, any deduction, pro-rata rule, transfer rule, processing time and payout method — once decided. Do not publish numbers before they are approved (the June text's numbers were never confirmed).
          "The refund, cancellation and batch-transfer terms that apply to your enrolment are the ones confirmed with you in writing before you pay. If you have not received them, ask us for them before paying, and keep a copy.",
        ],
      },
      {
        heading: "If We Change or Cancel Your Batch",
        paragraphs: [
          "If we postpone, merge or cancel your batch, you can choose to join another batch of the same course or ask for a refund of the fees you paid for it.",
        ],
      },
      {
        heading: "How to Request a Refund or Transfer",
        paragraphs: [
          `Contact us at ${EMAIL} or ${PHONE} with your name, the course and batch, and the date and method of your payment. We will confirm that we have received your request and tell you the outcome, including, for an approved refund, how and when it will be paid.`,
        ],
      },
      {
        heading: "If You Disagree With Our Decision",
        paragraphs: [
          "Write to us with the details and we will review the decision. This does not affect your rights under Indian consumer protection law.",
        ],
      },
      contactSection,
    ],
  },

  /* ── Cookie Policy ────────────────────────────────────────────────────── */
  {
    slug: "cookie-policy",
    title: "Cookie Policy",
    metaTitle: "Cookie Policy | GloryTecks IT Training Institute Hyderabad",
    metaDescription:
      "The cookies and similar technologies the GloryTecks website uses (Google Analytics, Microsoft Clarity, videos and maps) and how to control them.",
    updated: REVISION_DATE,
    intro:
      "This policy explains the cookies and similar technologies used on the GloryTecks website, what they do and how you can control them. Please read it together with our Privacy Policy.",
    sections: [
      {
        heading: "What Are Cookies?",
        paragraphs: [
          "Cookies are small text files a website stores on your device. They help a site remember information between pages and visits and understand how it is used. A website can also keep information in your browser's session storage, which is cleared when you close the tab.",
        ],
      },
      {
        heading: "Cookies We Use",
        paragraphs: [
          // REVIEW(business): re-check this list whenever a tag is added in Google Tag Manager or the Content-Security-Policy changes (container GTM-TD5HFZ79 held one tag, Microsoft Clarity, on 2026-12-14).
          "The website does not need cookies of its own to work: you do not sign in to use it. The cookies on this site come from the analytics and security services below, which start when a page opens:",
        ],
        bullets: [
          "Google Analytics 4, loaded on every page: the _ga cookie and a second cookie whose name starts with _ga_, both on our domain, which tell visitors and their visits apart. Google states they last up to two years by default.",
          "Microsoft Clarity, loaded through Google Tag Manager: the _clck cookie (up to one year) and the _clsk cookie (one day) on our domain, which link page views into one visit, and cookies such as CLID, MUID, MR, SM and ANONCHK on Microsoft's own domains, which Microsoft uses to recognise browsers across sites that use its services.",
          "Cloudflare, which hosts and protects the website, may set a strictly necessary security cookie, such as __cf_bm, to tell people apart from automated traffic.",
        ],
      },
      {
        heading: "Embedded Content",
        paragraphs: [
          "Google Maps maps on some pages and YouTube videos on the home page and some course pages are loaded from Google, which may set its own cookies or store information in your browser when that content loads or plays, under Google's policies.",
        ],
      },
      {
        heading: "Information Stored in Your Browser",
        paragraphs: [
          "The chat assistant keeps your conversation in your browser's session storage so it continues as you move between pages. Small session flags also remember that you have already sent a form or seen our pop-up during the visit, so you are not asked again. All of this is cleared when you close the tab.",
        ],
      },
      {
        heading: "Consent & Control",
        paragraphs: [
          // REVIEW(legal): consent for analytics cookies — this site has no consent mechanism yet; add one before the DPDP Rules' consent provisions apply (expected May 2027).
          "Google Analytics, Microsoft Clarity and the embedded content start when you open a page. This website does not currently show a cookie banner or offer an on-site setting to switch them off. You can block or delete cookies in your browser settings, browse in a private window, or install Google's Google Analytics Opt-out Browser Add-on. Blocking cookies does not stop you using the website, but some embedded content may not work.",
        ],
      },
      {
        heading: "Changes to This Policy",
        paragraphs: [
          "We update this policy, and its \"Last updated\" date, when the tools we use change.",
        ],
      },
      contactSection,
    ],
  },

  /* ── Disclaimer ───────────────────────────────────────────────────────── */
  {
    slug: "disclaimer",
    title: "Disclaimer",
    metaTitle: "Disclaimer | GloryTecks IT Training Institute Hyderabad",
    metaDescription:
      "The limits of the information on the GloryTecks website: no promise of jobs, salaries or results, educational content, certificates, links and trademarks.",
    updated: REVISION_DATE,
    intro:
      "The information on this website is provided for general educational and informational purposes. Please read the following carefully.",
    sections: [
      {
        heading: "No Promise of Jobs or Results",
        paragraphs: [
          "GloryTecks provides training and, for some courses, placement assistance. We do not promise a job, a particular employer, a salary or any other result. Results depend on each learner's effort, skills and interview performance, and on the job market.",
        ],
      },
      {
        heading: "Learner Stories",
        paragraphs: [
          "Learner stories and reviews on this website describe individual experiences. They are not a promise that you will get the same result.",
        ],
      },
      {
        heading: "Certificates",
        paragraphs: [
          // REVIEW(business): confirm who issues course certificates and what they are called.
          "Any course certificate we issue shows that you completed a GloryTecks course. Unless it says otherwise, it is not a qualification recognised by a university, a government body or any employer.",
        ],
      },
      {
        heading: "Educational Information Only",
        paragraphs: [
          "Articles, salary figures, market trends and career timelines on this website are general information. Salary and market figures are indicative estimates based on published surveys and other public sources. None of it is professional, financial or career advice, and it can go out of date.",
        ],
      },
      {
        heading: "Accuracy",
        paragraphs: [
          "We work to keep the website accurate, but course details, schedules, fees and other information can change. Please confirm anything important with us before relying on it.",
        ],
      },
      {
        heading: "External Links",
        paragraphs: [
          "Our website and blog link to third-party websites and tools for your convenience. We do not control and are not responsible for their content, accuracy or availability.",
        ],
      },
      {
        heading: "Trademarks",
        paragraphs: [
          "Technology names, logos and brands mentioned on this site (for example Python, Power BI, AWS, Azure and GCP) belong to their respective owners and are used only to describe what we teach. GloryTecks is not affiliated with or endorsed by them unless we say so.",
        ],
      },
      contactSection,
    ],
  },

  /* ── Editorial Policy ─────────────────────────────────────────────────── */
  {
    slug: "editorial-policy",
    title: "Editorial & Content Policy",
    metaTitle: "Editorial Policy | GloryTecks IT Training Institute Hyderabad",
    metaDescription:
      "How GloryTecks prepares, checks, dates and corrects the articles on its blog, including how AI writing tools are used.",
    updated: REVISION_DATE,
    intro:
      "GloryTecks publishes learning guides, roadmaps, interview questions and career articles. This policy explains how they are prepared, checked and kept up to date.",
    sections: [
      {
        heading: "Who Writes Our Content",
        paragraphs: [
          // REVIEW(business): before showing a named author on an article, confirm the person and their stated role.
          "Our articles are published under the \"GloryTecks Team\" byline: they are the work of GloryTecks rather than of one named person. Each article shows its publication date and the date it was last updated.",
        ],
      },
      {
        heading: "How We Use AI Tools",
        paragraphs: [
          "We use AI writing tools to help research and draft articles. Every draft is reviewed by our team before it is published, including against the sources listed in the article.",
        ],
      },
      {
        heading: "Accuracy & Sources",
        bullets: [
          "Most articles end with a Sources section listing the references used.",
          "Salary and market figures are indicative ranges, not promises.",
          "Where a topic changes quickly (for example generative AI tools), details can go out of date; check the official documentation for the current version.",
        ],
      },
      {
        heading: "Content Update Policy",
        paragraphs: [
          "When we find that an article is out of date or inaccurate, we revise it. A revised article shows its new \"Updated\" date, and our sitemaps report the same date to search engines.",
        ],
      },
      {
        heading: "Corrections",
        paragraphs: [
          `To report an error, email ${EMAIL} with the article's address and what is wrong. We review every report and, if we agree, correct the article and update its date.`,
        ],
      },
      contactSection,
    ],
  },
];

export const legalSlugs = legalDocs.map((d) => d.slug);
export const findLegalDoc = (slug?: string) => legalDocs.find((d) => d.slug === slug);
