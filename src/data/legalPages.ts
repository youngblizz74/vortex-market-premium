import type { LegalPageKey } from '../types/marketplace';

export interface LegalPageSection {
  id: string;
  heading: string;
  paragraphs: string[];
  bullets?: string[];
  note?: string;
}

export interface LegalPageContent {
  key: LegalPageKey;
  category: string;
  title: string;
  subtitle: string;
  effectiveDate: string;
  lastUpdated: string;
  version: string;
  readTime: string;
  summary: string;
  sections: LegalPageSection[];
}

export const LEGAL_PAGE_LIST: Array<{ key: LegalPageKey; label: string; category: string }> = [
  { key: 'about', label: 'About Vortex Premium Market', category: 'Platform' },
  { key: 'privacy', label: 'Privacy Policy', category: 'Legal' },
  { key: 'terms', label: 'Terms of Service', category: 'Legal' },
  { key: 'dmca', label: 'DMCA / Copyright Policy', category: 'Legal' },
  { key: 'guidelines', label: 'Developer Guidelines', category: 'Publishers' },
  { key: 'faq', label: 'Frequently Asked Questions', category: 'Help' },
  { key: 'contact', label: 'Contact & Support', category: 'Support' },
  { key: 'report-issue', label: 'Report an Issue', category: 'Support' },
];

export const LEGAL_PAGE_KEYS = new Set<string>(LEGAL_PAGE_LIST.map((item) => item.key));

export function isLegalPageKey(value: string): value is LegalPageKey {
  return LEGAL_PAGE_KEYS.has(value);
}

export const LEGAL_PAGES: Record<Exclude<LegalPageKey, 'report-issue'>, LegalPageContent> = {
  about: {
    key: 'about',
    category: 'Platform Overview',
    title: 'About Vortex Premium Market',
    subtitle:
      'A curated, integrity-first Android digital marketplace connecting independent software studios with discerning users worldwide.',
    effectiveDate: 'January 1, 2026',
    lastUpdated: 'December 22, 2026',
    version: '2.4',
    readTime: '5 min read',
    summary:
      'Vortex Premium Market exists to make discovering, verifying, and installing Android applications and games transparent, secure, and rewarding for both buyers and independent publishers.',
    sections: [
      {
        id: 'mission',
        heading: '1. Our Mission & Core Standard',
        paragraphs: [
          'Android users deserve an alternative marketplace built on accountability rather than anonymous mirror sites. Vortex Premium Market reviews every submitted package before it reaches the catalog and surfaces exact technical metadata—version codes, file sizes, minimum Android requirements, permissions, and cryptographic SHA-256 hashes—directly on every listing.',
          'We strictly prohibit pirated, cracked, repackaged, or unauthorized modified APK distributions. Every build available on Vortex is either published by a verified studio holding redistribution rights or curated directly by our operations team.',
        ],
      },
      {
        id: 'verification',
        heading: '2. Security & Integrity Verification',
        paragraphs: [
          'Every downloadable package undergoes multi-stage verification designed to protect user devices from tampered or corrupted binaries.',
        ],
        bullets: [
          'Archive validation confirms that every uploaded file is a structurally sound Android package (.apk) archive.',
          'Server-side SHA-256 fingerprinting computes a canonical checksum for every version and displays it publicly on the app detail screen.',
          'Short-lived HMAC-signed download URLs expire automatically after 10 minutes to prevent unauthorized hotlinking and mirror hijacking.',
          'All new listings and version updates enter a pending moderation queue and are approved exclusively by authorized administrators.',
        ],
      },
      {
        id: 'ecosystems',
        heading: '3. Three Independent Marketplace Layers',
        paragraphs: [
          'Vortex Premium Market separates user privileges into three distinct, transparent layers so users only pay for the exact capabilities they want:',
        ],
        bullets: [
          'Standard Buyer Account: Free access to browse the catalog, download free apps, save bookmarks, write verified reviews, maintain a personal library, and earn VTX loyalty tokens through achievements and referrals.',
          'VIP Membership (Silver, Gold, Platinum): Optional buyer membership providing access to the VIP Market, exclusive tiered discounts, early access release windows, VIP-only bundles, and special VTX token offers. VIP status is independent of Seller status.',
          'Seller Subscription & Developer Portal: Optional publisher subscription required to unlock the Developer Portal, register a verified studio, upload APK builds, publish version updates, and track sales ledgers.',
        ],
      },
      {
        id: 'tokens',
        heading: '4. VTX Token & Rewards Ecosystem',
        paragraphs: [
          'Our built-in rewards program lets registered members earn VTX tokens by signing in, downloading verified software, saving apps to their library, contributing honest reviews, and inviting peers with a personal referral code.',
          'VTX tokens can be redeemed to unlock participating applications and special VIP token offers inside the Rewards Center. Tokens have no cash value, cannot be traded externally, and are tied to the issuing account.',
        ],
      },
      {
        id: 'governance',
        heading: '5. Independent Administration & Oversight',
        paragraphs: [
          'To maintain strict separation of duties, platform administration operates inside an independent Vortex Admin Console outside the public marketplace storefront. Administrators review pending software submissions, moderate reports and copyright claims, configure VIP plans and offers, manage seller subscriptions, and maintain auditable logs of moderation decisions.',
        ],
      },
      {
        id: 'transparency',
        heading: '6. Our Commitment to Users & Studios',
        paragraphs: [
          'We believe honest software distribution benefits everyone. Studios keep clear visibility into their version histories, follower counts, reviews, and commission splits, while users receive clean, ad-tracker-free product pages and dependable download verification.',
          'If you notice any inaccuracy, broken download, or policy concern, please use the dedicated Report an Issue page so our review team can investigate promptly.',
        ],
      },
    ],
  },

  privacy: {
    key: 'privacy',
    category: 'Legal & Data Protection',
    title: 'Privacy Policy',
    subtitle:
      'Clear, plain-language explanation of what information Vortex Premium Market collects, how it is protected, why it is processed, and the rights you hold over your data.',
    effectiveDate: 'January 1, 2026',
    lastUpdated: 'December 22, 2026',
    version: '2.4',
    readTime: '8 min read',
    summary:
      'We collect only the minimum data required to operate your account, verify downloads and subscriptions, and keep the marketplace safe. We never sell personal data or embed third-party advertising trackers.',
    sections: [
      {
        id: 'scope',
        heading: '1. Scope & Data Controller',
        paragraphs: [
          'This Privacy Policy applies to the Vortex Premium Market web application, download verification services, Developer Portal, VIP Market, Rewards Center, and associated support tools (collectively, the "Service").',
          'By creating an account, browsing listings, subscribing to a VIP or Seller plan, or submitting an issue report, you acknowledge the data practices described in this document.',
        ],
      },
      {
        id: 'collected',
        heading: '2. Information We Collect',
        paragraphs: [
          'We group collected data into clearly separated categories so private account details are never exposed to the public storefront.',
        ],
        bullets: [
          'Account & Authentication Data: Email address, display name, unique user identifier (UID), profile photo URL, and email verification status provided via Google Sign-In.',
          'Public Profile Data: Chosen username, display name, optional bio, avatar image, and developer studio status if you publish apps.',
          'Private Library & Activity: Saved apps, download history records (app ID, version, timestamp, SHA-256 hash), recently viewed items, and followed developer studios.',
          'Reviews & Reports: Star ratings, written review text, verification flags, and issue or copyright reports you submit.',
          'Rewards & Entitlements: VTX token balance, claimed achievements, referral code usage, and unlocked app entitlement records.',
          'Subscription & Transaction Metadata: Selected VIP tier or Seller plan, payment provider label, billing duration, transaction reference ID, verification signature, start and expiry dates, and renewal preferences. We do not store raw payment card numbers or CVV codes.',
          'Technical & Security Data: Rate-limiting counters, HMAC-signed download tokens, error diagnostics, and server audit timestamps necessary to prevent abuse and fraud.',
        ],
      },
      {
        id: 'separation',
        heading: '3. Strict Separation of Private & Public Records',
        paragraphs: [
          'Vortex Premium Market enforces database-level access rules that isolate private account records from public browsing. Your email address, notification settings, saved apps, download logs, reward ledgers, VIP membership status, and seller subscription records are accessible only to you and authorized platform administrators.',
          'Only fields you explicitly intend to be public—such as your username, display name, reviews, and registered developer studio profile—are visible to other users.',
        ],
      },
      {
        id: 'usage',
        heading: '4. How We Use Your Information',
        paragraphs: [
          'We process your data strictly for legitimate platform operations:',
        ],
        bullets: [
          'Authenticating your session and preserving your library across devices.',
          'Validating download eligibility, generating expiring HMAC-signed APK links, and recording integrity checksums.',
          'Verifying VIP membership and Seller subscription payments on the server before activating entitlements.',
          'Calculating VTX token balances, verifying referral redemptions, and unlocking eligible digital goods.',
          'Sending in-app announcements, release updates, expiry warnings, and moderation notifications according to your preferences.',
          'Detecting spam, fake reviews, unauthorized redistribution, payment tampering, and automated scraping.',
        ],
      },
      {
        id: 'sharing',
        heading: '5. Data Sharing & Third-Party Services',
        paragraphs: [
          'We do not sell, rent, or trade your personal information to data brokers, advertisers, or marketing networks. We share data only in the following narrow circumstances:',
        ],
        bullets: [
          'Infrastructure Providers: Cloud hosting, authentication, and database services required to securely store records and authenticate logins.',
          'Developers (Aggregated Metrics Only): Studio publishers see aggregate download counts, star ratings, follower counts, and public reviews—never your private email address or personal download history.',
          'Legal Compliance & Safety: When required by applicable law, court order, or valid legal process, or to investigate fraud, malware distribution, or credible security threats.',
        ],
      },
      {
        id: 'cookies',
        heading: '6. Cookies, Local Storage & Tracking',
        paragraphs: [
          'Vortex uses minimal browser storage solely to maintain active authentication sessions, preserve pending referral codes during sign-in, and deliver core interface responsiveness. We do not deploy third-party behavioral advertising cookies, cross-site tracking pixels, or retargeting SDKs.',
        ],
      },
      {
        id: 'retention',
        heading: '7. Data Security & Retention',
        paragraphs: [
          'All network communication is encrypted in transit via HTTPS/TLS. Download links are cryptographically signed with HMAC and automatically expire after 10 minutes. Server-side verification proofs protect both VIP memberships and Seller subscriptions against client-side tampering.',
          'We retain account and library data for as long as your account remains active. Financial ledger entries, moderation audit logs, and security reports may be retained longer where required for dispute resolution, tax compliance, or fraud prevention.',
        ],
      },
      {
        id: 'rights',
        heading: '8. Your Privacy Rights & Choices',
        paragraphs: [
          'Depending on your jurisdiction, you have the right to access, correct, export, or request deletion of your personal data, as well as to object to or restrict certain processing.',
        ],
        bullets: [
          'Profile Controls: Update your display name, username, bio, and avatar at any time in Account Settings.',
          'Notification Controls: Toggle release alerts, update alerts, and platform announcements independently.',
          'Subscription Controls: Disable automatic renewal or cancel upcoming renewals directly inside your VIP Market or Developer Portal standing panels.',
          'Data Requests & Deletion: Submit a privacy request through the Report an Issue page or contact our support team. We verify identity before fulfilling deletion or export requests.',
        ],
      },
      {
        id: 'children',
        heading: '9. Children’s Privacy & Policy Updates',
        paragraphs: [
          'Vortex Premium Market is not directed at children under 13 (or the minimum digital consent age in your country). We do not knowingly collect personal information from children. If we learn such data has been submitted, we will promptly remove it.',
          'We may update this Privacy Policy periodically as new features or legal requirements emerge. Material changes will be reflected by updating the version number and Last Updated date at the top of this page, and where appropriate via in-app notification.',
        ],
      },
    ],
  },

  terms: {
    key: 'terms',
    category: 'Legal Agreement',
    title: 'Terms of Service',
    subtitle:
      'Binding terms and conditions governing access to Vortex Premium Market, user accounts, digital downloads, VIP memberships, Seller subscriptions, and VTX token rewards.',
    effectiveDate: 'January 1, 2026',
    lastUpdated: 'December 22, 2026',
    version: '2.4',
    readTime: '9 min read',
    summary:
      'By accessing or using Vortex Premium Market, you agree to abide by these Terms of Service, our Privacy Policy, our DMCA / Copyright Policy, and—if you publish software—our Developer Guidelines.',
    sections: [
      {
        id: 'acceptance',
        heading: '1. Acceptance of Terms & Eligibility',
        paragraphs: [
          'These Terms of Service ("Terms") constitute a legally binding agreement between you and Vortex Premium Market. If you do not agree to all provisions of these Terms, you must discontinue use of the Service.',
          'You must be legally capable of forming a binding contract in your jurisdiction (and at least 13 years old, or higher where required by local law) to create an account, redeem rewards, or complete paid subscriptions.',
        ],
      },
      {
        id: 'accounts',
        heading: '2. User Accounts & Security Responsibilities',
        paragraphs: [
          'You are responsible for maintaining the confidentiality of your sign-in credentials and for all activity performed under your account. You agree to provide accurate account information and to notify us promptly if you suspect unauthorized access.',
          'Accounts may not be shared, sold, rented, or transferred to another party without prior written approval. We reserve the right to suspend or terminate accounts that violate these Terms or pose a security risk to the marketplace.',
        ],
      },
      {
        id: 'acceptable-use',
        heading: '3. Acceptable Use & Prohibited Conduct',
        paragraphs: [
          'When using Vortex Premium Market, you agree NOT to engage in any of the following:',
        ],
        bullets: [
          'Uploading, distributing, or linking to malware, spyware, ransomware, trojans, or deceptive software.',
          'Submitting pirated, cracked, modified, or copyright-infringing APK packages or promotional assets.',
          'Attempting to bypass server-side payment verification, HMAC download signatures, VIP access gates, or Firestore security rules.',
          'Manipulating star ratings, posting fake reviews, farming referrals or VTX tokens using duplicate accounts, or spamming support forms.',
          'Scraping, mirroring, or redistributing signed download URLs or catalog assets without authorization.',
          'Impersonating another user, developer studio, or platform administrator.',
        ],
      },
      {
        id: 'downloads',
        heading: '4. Software Licenses & Digital Downloads',
        paragraphs: [
          'Applications and games distributed on Vortex remain the intellectual property of their respective developers and licensors. Downloading or unlocking a package grants you a limited, non-exclusive, non-transferable, revocable license to install and use the software on compatible Android devices for personal use unless otherwise stated by the publisher.',
          'You are encouraged to verify the displayed SHA-256 checksum after downloading any APK file. While Vortex reviews submissions and validates archive integrity, installing third-party software carries inherent technical risks; always ensure your device OS is up to date and review requested Android permissions prior to installation.',
        ],
      },
      {
        id: 'vip-membership',
        heading: '5. VIP Membership Plans & Renewals',
        paragraphs: [
          'VIP Membership (Silver, Gold, and Platinum tiers) is an optional paid subscription that unlocks VIP Market access, tiered discounts, early access release windows, exclusive bundles, and eligible token offers.',
        ],
        bullets: [
          'Activation requires an authenticated account, acceptance of VIP membership terms, and successful server-side payment verification.',
          'VIP status automatically transitions to Expiring Soon and Expired according to the configured billing period and grace period.',
          'Users may cancel automatic renewal at any time; existing paid access remains active until the end of the current billing cycle unless suspended for policy violations.',
          'VIP discounts apply according to single-best non-stackable pricing rules and cannot be combined unlawfully.',
          'VIP Membership is independent of Seller Subscription and does not grant Developer Portal publishing rights.',
        ],
      },
      {
        id: 'seller-subscriptions',
        heading: '6. Seller Subscriptions & Developer Portal',
        paragraphs: [
          'Publishing software on Vortex requires an active, server-verified Seller Subscription. Subscribing as a Seller unlocks the Developer Portal, studio registration, APK submission tools, version history management, and sales ledger visibility.',
          'Holding an active Seller Subscription does not guarantee automatic approval of every submitted application. All packages remain subject to administrator review, Developer Guidelines, and immediate suspension if policy, security, or copyright issues are identified.',
        ],
      },
      {
        id: 'tokens',
        heading: '7. VTX Token & Rewards Terms',
        paragraphs: [
          'VTX tokens are promotional loyalty units earned through eligible platform activity. They carry no monetary value, cannot be redeemed for fiat currency, cannot be transferred between accounts, and may be adjusted or revoked if obtained via abuse, duplicate accounts, or reversed transactions.',
          'Unlocks performed with VTX tokens apply strictly to the redeeming account and are recorded as non-refundable digital entitlements once confirmed.',
        ],
      },
      {
        id: 'reviews',
        heading: '8. User Content & Community Reviews',
        paragraphs: [
          'Reviews are limited to one entry per user per application and must reflect genuine experience with the listed software. By submitting a review, screenshot, or studio description, you grant Vortex a worldwide, royalty-free license to display, format, and moderate that content as part of the Service.',
          'We may hide or remove reviews containing hate speech, harassment, spam, off-topic advertising, personal contact information, or fraudulent claims.',
        ],
      },
      {
        id: 'disclaimers',
        heading: '9. Disclaimers, Liability & Governing Changes',
        paragraphs: [
          'To the maximum extent permitted by law, Vortex Premium Market is provided on an "as is" and "as available" basis without warranties of uninterrupted availability, merchantability, or fitness for a particular purpose. In no event shall Vortex be liable for indirect, incidental, special, or consequential damages arising from your use of the Service or third-party applications.',
          'We reserve the right to revise these Terms as the marketplace evolves. Continued use of Vortex after revised Terms are posted constitutes acceptance of the updated agreement.',
        ],
      },
    ],
  },

  dmca: {
    key: 'dmca',
    category: 'Intellectual Property',
    title: 'DMCA / Copyright Policy',
    subtitle:
      'Formal copyright infringement notice, rapid takedown, repeat-infringer enforcement, and counter-notification procedures for rights holders and publishers.',
    effectiveDate: 'January 1, 2026',
    lastUpdated: 'December 22, 2026',
    version: '2.4',
    readTime: '6 min read',
    summary:
      'Vortex Premium Market respects intellectual property rights and responds promptly to substantiated notices of copyright or trademark infringement submitted under applicable law, including the Digital Millennium Copyright Act (DMCA).',
    sections: [
      {
        id: 'commitment',
        heading: '1. Zero-Tolerance for Unauthorized Distribution',
        paragraphs: [
          'Every developer uploading content to Vortex Premium Market represents and warrants that they own or hold valid, verifiable redistribution rights for the APK binary, package identifier, title, icons, screenshots, promotional artwork, and written descriptions.',
          'Cracked APKs, pirated games, unauthorized clones, leaked beta builds, and unlicensed brand assets are strictly prohibited and subject to immediate removal without prior warning.',
        ],
      },
      {
        id: 'notice',
        heading: '2. How to Submit a Takedown Notice',
        paragraphs: [
          'If you are a copyright owner or authorized agent and believe content hosted on Vortex infringes your intellectual property, submit a complete written notice through our Report an Issue page (selecting the "DMCA / copyright concern" category). To allow rapid processing, include all of the following:',
        ],
        bullets: [
          'Your full legal name, organization (if applicable), and verifiable contact information (email address and mailing address or phone number).',
          'Clear identification of the copyrighted work claimed to be infringed (e.g., official Play Store/website URL, registration number, or source repository).',
          'Exact identification of the allegedly infringing Vortex listing(s), including app title, package name, and direct URL or app ID.',
          'A statement that you have a good-faith belief the disputed use is not authorized by the copyright owner, its agent, or the law.',
          'A statement, under penalty of perjury, that the information in your notice is accurate and that you are the copyright owner or authorized to act on the owner’s behalf.',
          'Your physical or electronic signature (typing your full legal name in the submission qualifies as an electronic signature).',
        ],
      },
      {
        id: 'review',
        heading: '3. Investigation & Takedown Timeline',
        paragraphs: [
          'Substantiated copyright claims are prioritized above standard support requests. Once a complete notice is received:',
        ],
        bullets: [
          'Triage & Hold: Priority claims are reviewed within 24 hours. Where clear infringement is evident, administrators immediately suspend public downloads and hide the listing.',
          'Publisher Notification: The uploading studio is notified of the suspension along with the basis of the claim (with sensitive personal details of the complainant protected where appropriate).',
          'Audit Logging: Every suspension, restoration, and moderation decision is recorded in our immutable platform audit log.',
        ],
      },
      {
        id: 'counter-notice',
        heading: '4. Submitting a Counter-Notification',
        paragraphs: [
          'If you are a developer whose listing was removed due to mistake or misidentification, you may submit a counter-notification through the Report an Issue page referencing the suspended app ID and original notice.',
        ],
        bullets: [
          'Your legal name, verified account email, and studio contact details.',
          'Identification of the material that was removed or disabled and its prior listing title/ID.',
          'A statement under penalty of perjury that you have a good-faith belief the material was removed as a result of mistake or misidentification, supported by proof of ownership or licensing rights.',
          'Consent to the jurisdiction of the appropriate legal forum for resolution of the dispute and your electronic signature.',
        ],
      },
      {
        id: 'restoration',
        heading: '5. Restoration & Dispute Resolution',
        paragraphs: [
          'Upon receiving a valid counter-notification, administrators review the supporting ownership evidence and may forward relevant notice details to the original complainant. Unless the complainant notifies us that legal action has been initiated to restrain the allegedly infringing activity, the listing may be restored after the standard statutory review window.',
        ],
      },
      {
        id: 'repeat-infringers',
        heading: '6. Repeat-Infringer Policy & Misrepresentation',
        paragraphs: [
          'In accordance with applicable law, Vortex enforces a strict repeat-infringer policy. Developer studios or accounts that accumulate multiple substantiated copyright violations face permanent Developer Portal revocation, Seller Subscription suspension without refund, and account termination.',
          'Please note that knowingly submitting a materially false infringement notice or counter-notice may expose the submitter to legal liability, damages, and account suspension.',
        ],
      },
    ],
  },

  guidelines: {
    key: 'guidelines',
    category: 'Publisher Standards',
    title: 'Developer Guidelines',
    subtitle:
      'Technical, security, metadata, and monetization rules required to publish and maintain approved software on Vortex Premium Market.',
    effectiveDate: 'January 1, 2026',
    lastUpdated: 'December 22, 2026',
    version: '2.4',
    readTime: '7 min read',
    summary:
      'Every studio publishing through the Developer Portal must hold an active Seller Subscription and adhere to strict package integrity, honesty, and user-safety guidelines.',
    sections: [
      {
        id: 'eligibility',
        heading: '1. Seller Subscription & Studio Onboarding',
        paragraphs: [
          'Access to the Developer Portal is reserved for accounts with an active, server-verified Seller Subscription. Once subscribed, register your studio profile with an accurate studio name, authentic description, optional official website, and clean logo.',
          'Studio profiles must represent genuine publishers. Impersonating well-known companies or registering misleading studio names will result in immediate rejection or suspension.',
        ],
      },
      {
        id: 'packaging',
        heading: '2. APK Packaging & Integrity Standards',
        paragraphs: [
          'All uploaded builds must meet strict archive and versioning requirements:',
        ],
        bullets: [
          'Files must be genuine, valid .apk ZIP archives without password protection or corrupted headers.',
          'Package identifiers (e.g., com.studio.appname) must remain consistent across updates to the same listing.',
          'Each version update must increment the versionCode and supply a clear, accurate versionName and changelog.',
          'Minimum Android version declarations must accurately reflect the built APK requirements.',
          'All builds are automatically hashed using SHA-256 on upload so users can independently verify file authenticity.',
        ],
      },
      {
        id: 'permissions',
        heading: '3. Permissions, Privacy & Device Safety',
        paragraphs: [
          'Users rely on permission disclosures to make informed installation decisions. Request only the Android permissions strictly necessary for your application’s advertised features.',
        ],
        bullets: [
          'Disclose all sensitive permissions (camera, microphone, location, contacts, storage, SMS, accessibility) truthfully in your submission.',
          'Prohibited: Silent data harvesting, undisclosed background mining, hidden overlays, deceptive notification spam, or modifying device settings without user consent.',
          'Apps handling user accounts or personal data must transmit sensitive traffic over encrypted HTTPS/TLS connections.',
        ],
      },
      {
        id: 'metadata',
        heading: '4. Listing Accuracy & Visual Assets',
        paragraphs: [
          'Storefront copy and media must faithfully represent the actual app experience. Avoid misleading titles, keyword stuffing, fabricated download badges, low-resolution cropped banners, or screenshots taken from unrelated games or software.',
          'Clearly state whether your app is free, paid, token-unlocked, or VIP-exclusive, and disclose any in-app purchases or account requirements up front.',
        ],
      },
      {
        id: 'pricing-vip',
        heading: '5. Pricing, VIP Access & Commission Structure',
        paragraphs: [
          'Developers may offer applications as Free, Paid (USD), or VTX Token Unlockable, and may configure optional VIP eligibility rules (such as VIP-only access, VIP discounts, bundles, or early access windows) where supported.',
          'Commission splits on paid VIP Marketplace orders are calculated transparently in the order ledger and depend on whether the publisher holds an active VIP membership at the time of sale. Attempting to artificially inflate prices solely to manipulate discount badges is prohibited.',
        ],
      },
      {
        id: 'review-gate',
        heading: '6. Moderation Queue & Approval SLA',
        paragraphs: [
          'Every new application submission and every subsequent version update enters a Pending review queue. Builds become publicly downloadable only after passing administrator inspection.',
          'Standard submissions are typically reviewed within 2 business days. Rejected submissions include an explanation so you can correct packaging, metadata, or disclosure issues and resubmit cleanly.',
        ],
      },
      {
        id: 'maintenance',
        heading: '7. Ongoing Maintenance & Support',
        paragraphs: [
          'Publishers are expected to respond promptly to confirmed security vulnerabilities, broken APK builds, crash reports, and copyright inquiries. Listings with unpatched critical exploits or prolonged unresponsiveness may be temporarily suspended to protect users until a verified fix is uploaded.',
        ],
      },
    ],
  },

  faq: {
    key: 'faq',
    category: 'Help Center',
    title: 'Frequently Asked Questions',
    subtitle:
      'Straight answers about APK verification, accounts, VIP Membership, Seller Subscriptions, the Developer Portal, and VTX token rewards.',
    effectiveDate: 'January 1, 2026',
    lastUpdated: 'December 22, 2026',
    version: '2.4',
    readTime: '6 min read',
    summary:
      'Quick reference covering the most common buyer, VIP member, and publisher questions on Vortex Premium Market.',
    sections: [
      {
        id: 'verify-apk',
        heading: '1. How do I verify an APK after downloading?',
        paragraphs: [
          'Every app detail page displays the official SHA-256 checksum generated from the stored package. After downloading the APK to your device or computer, compare its hash against the listing checksum using a checksum utility or terminal command such as sha256sum <file>.apk (Linux/macOS) or certutil -hashfile <file>.apk SHA256 (Windows).',
          'Our server re-verifies package integrity before issuing short-lived signed download links, so any mismatch indicates an interrupted download or modified file.',
        ],
      },
      {
        id: 'download-links',
        heading: '2. Why do download links expire after 10 minutes?',
        paragraphs: [
          'Vortex protects every binary with HMAC-signed temporary download tokens that expire automatically after 10 minutes. This blocks unauthorized third-party mirroring and ensures that VIP-only, token-unlocked, or suspended builds cannot be accessed via stale shared URLs. If your link expires, simply click Download again to generate a fresh verified link.',
        ],
      },
      {
        id: 'become-seller',
        heading: '3. How do I unlock the Developer Portal and become a Seller?',
        paragraphs: [
          'The Developer Portal is unlocked by subscribing to an active Seller Subscription. Sign in, open the Side Panel or Account Settings, and click "Become a Seller" to select a monthly, quarterly, or annual plan. After server-side payment verification succeeds, your Developer Portal unlocks immediately so you can register your studio and upload APK builds for administrator review.',
          'Note that Seller Subscription is separate from VIP Membership. Being a VIP buyer does not automatically make you a Seller, and becoming a Seller does not automatically grant VIP buyer discounts.',
        ],
      },
      {
        id: 'vip-vs-standard',
        heading: '4. What is included with VIP Membership?',
        paragraphs: [
          'VIP Membership offers Silver, Gold, and Platinum tiers for buyers who want exclusive access to the VIP Market, automatic single-best discounts on eligible paid apps, early access release windows before public launch, VIP-only bundles, reduced VTX token offers, and priority support tickets.',
          'VIP memberships activate only after server-side payment verification and clearly track expiry, grace period, and renewal status inside your VIP Market dashboard.',
        ],
      },
      {
        id: 'vtx-tokens',
        heading: '5. How do VTX tokens and referrals work?',
        paragraphs: [
          'Earn VTX tokens by signing in, downloading verified apps, saving items to your library, posting honest reviews, and sharing your personal referral code inside the Rewards Center. Claim unlocked achievements directly from the Rewards Center and spend VTX tokens to unlock participating apps or VIP token offers.',
          'VTX tokens are account-bound loyalty credits with no cash withdrawal value.',
        ],
      },
      {
        id: 'older-versions',
        heading: '6. Are previous app versions kept after an update?',
        paragraphs: [
          'Yes. When developers upload a new version, earlier approved builds remain accessible in the Version History tab on the app detail page so you can review changelogs and download compatible releases for older Android versions.',
        ],
      },
      {
        id: 'account-safety',
        heading: '7. Is my email or download history visible to other users?',
        paragraphs: [
          'No. Your email address, notification toggles, saved bookmarks, download history, VTX wallet ledger, VIP membership, and Seller subscription records are strictly isolated in private records visible only to you and authorized administrators.',
        ],
      },
      {
        id: 'report-problem',
        heading: '8. How do I report a broken app, bug, or copyright issue?',
        paragraphs: [
          'Open the dedicated Report an Issue page (linked from the Side Panel and at the bottom of every policy page), choose the matching category—platform bug, security vulnerability, DMCA/copyright concern, or abuse/spam—and describe the app name or steps to reproduce. Administrators review every submission and prioritize security and copyright reports within 24 hours.',
        ],
      },
    ],
  },

  contact: {
    key: 'contact',
    category: 'Support & Inquiries',
    title: 'Contact & Support',
    subtitle:
      'Direct channels for marketplace support, security disclosures, publisher onboarding, copyright notices, and account assistance.',
    effectiveDate: 'January 1, 2026',
    lastUpdated: 'December 22, 2026',
    version: '2.4',
    readTime: '4 min read',
    summary:
      'Whether you are a buyer troubleshooting a download, a VIP member checking a renewal, or a developer awaiting review, here is how to reach the right team fast.',
    sections: [
      {
        id: 'support-channels',
        heading: '1. Official Support Channels',
        paragraphs: [
          'To ensure every request is properly logged, tracked, and routed to authorized administrators, use our built-in support workflows:',
        ],
        bullets: [
          'Direct Support Email: Reach our support team directly at vortexsupport@gmail.com for general inquiries, downloads, refunds, billing, or account assistance.',
          'General Bugs, Broken Links & Policy Concerns: Use the full-page Report an Issue form while signed in so our team can respond and link your report to the exact app listing.',
          'VIP Priority Support: Active VIP members (Silver, Gold, Platinum) can open priority support tickets directly inside the VIP Market dashboard for billing, early access, and membership questions.',
          'Developer & Publisher Inquiries: Verified studios with an active Seller Subscription can manage build feedback, rejection notes, and version review queues directly inside the Developer Portal.',
        ],
      },
      {
        id: 'response-times',
        heading: '2. Target Response Windows',
        paragraphs: [
          'We triage inquiries based on urgency and user safety impact:',
        ],
        bullets: [
          'Security Vulnerabilities & Malware Reports: Prioritized and triaged within 24 hours.',
          'DMCA & Copyright Takedown Notices: Initial review within 24 hours for complete notices.',
          'VIP Priority Tickets & Billing Verification: Target response within 1 business day.',
          'Standard App Submission Reviews: Completed within 2 business days.',
          'General Account & Feedback Inquiries: Target response within 2–3 business days.',
        ],
      },
      {
        id: 'security-disclosures',
        heading: '3. Responsible Security Disclosures',
        paragraphs: [
          'If you discover a potential security vulnerability in the Vortex platform or an approved Android package, please report it immediately via the Report an Issue page and select "Security vulnerability". Do not publicly disclose exploitable details or attempt to access other users’ private data while reporting an issue.',
        ],
      },
      {
        id: 'what-to-include',
        heading: '4. Helpful Details to Speed Up Resolution',
        paragraphs: [
          'When submitting a ticket or report, including concise diagnostic information helps our team resolve your request on the first pass:',
        ],
        bullets: [
          'Exact application title, package name, or listing URL.',
          'Version number and SHA-256 hash if reporting a download or installation error.',
          'Clear description of expected behavior versus what actually happened.',
          'Transaction reference ID (never share full card numbers or passwords) for subscription inquiries.',
        ],
      },
      {
        id: 'account-help',
        heading: '5. Account Access & Privacy Requests',
        paragraphs: [
          'For email verification updates, notification controls, or profile changes, visit your Account Settings page directly. For formal data export or account deletion requests under our Privacy Policy, submit a signed-in request through the Report an Issue page clearly stating your request.',
        ],
      },
    ],
  },
};
