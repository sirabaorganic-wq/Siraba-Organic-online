import React, { useEffect } from "react";
import { Link } from "react-router-dom";
import {
  ClipboardList,
  ShieldCheck,
  MapPin,
  FileText,
  CheckCircle,
  Mail,
  ArrowRight,
  Sparkles,
  Microscope,
  Building2,
  Package,
  Landmark,
  FileCheck,
  ListChecks,
  Award,
  HelpCircle,
  Info,
  ClipboardCheck,
} from "lucide-react";
import SEO, { getBreadcrumbSchema } from "../../components/SEO";

const VENDOR_ONBOARDING_GUIDE_WEBPAGE_SCHEMA = {
  "@context": "https://schema.org",
  "@type": "WebPage",
  "@id": "https://www.sirabaorganic.com/vendor-onboarding-guide#webpage",
  url: "https://www.sirabaorganic.com/vendor-onboarding-guide",
  name: "Vendor Onboarding Guide | Step-by-Step Qualification | SIRABA ORGANIC",
  description:
    "Step-by-step vendor onboarding guide for SIRABA ORGANIC: understand qualification criteria, prepare required business and organic certification documentation, and bring authentic organic products to our organic marketplace.",
  isPartOf: {
    "@id": "https://www.sirabaorganic.com/#website",
  },
  about: {
    "@id": "https://www.sirabaorganic.com/#organization",
  },
};

const onboardingSteps = [
  {
    id: 1,
    num: "01",
    icon: ShieldCheck,
    title: "Organic Certification Review",
    summary:
      "Identify and organize valid organic certification records applicable to your product categories, origin, and intended sales markets.",
    bullets: [
      "Confirm the applicable organic certification requirements for your specific product categories and target markets.",
      "Prepare valid organic certification documents issued by recognized certification bodies, where applicable.",
      "Ensure certificate numbers, current validity dates, certified product/process scope, and issuing body details are clearly visible.",
      "Keep renewal or supporting scope documentation ready in case additional verification is requested.",
    ],
    note: "Applicable certification requirements — which may involve frameworks such as NPOP (India), USDA Organic, EU Organic, or other recognized systems depending on product scope and market — should be reviewed against the approved criteria on our Vendor Qualification page. SIRABA ORGANIC does not issue statutory organic certificates.",
    noteLink: {
      label: "Review Vendor Qualification Criteria",
      to: "/vendor-qualification",
    },
  },
  {
    id: 2,
    num: "02",
    icon: Microscope,
    title: "Product and Laboratory Compliance",
    summary:
      "Compile technical product specifications and relevant analytical or quality documentation supporting product integrity.",
    bullets: [
      "Product specifications covering grade, form, physical attributes, and quality parameters.",
      "Complete ingredients and composition disclosures, where applicable to multi-ingredient or processed products.",
      "Relevant laboratory test reports and Certificates of Analysis (CoAs), where applicable.",
      "Pesticide residue testing documentation, where applicable to the product category.",
      "Heavy-metal or relevant contaminant testing records, where applicable.",
      "Batch and lot identification records alongside product quality and food-safety documentation.",
    ],
    note: "Laboratory testing expectations depend on product type, processing nature, and applicable compliance standards. Not every product category requires every listed analytical test unless established under category-specific review criteria.",
  },
  {
    id: 3,
    num: "03",
    icon: Building2,
    title: "Business Verification",
    summary:
      "Prepare legal identity, statutory licensing, and bank verification records appropriate to your business entity.",
    bullets: [
      "PAN details for the business entity or proprietor.",
      "GST registration details, where applicable under tax regulations.",
      "FSSAI licence or registration, where applicable to the food product category and business activity.",
      "Business registration, incorporation certificate, FPO/cooperative registration, or entity proof.",
      "Registered or operational business address proof.",
      "Authorized signatory details and bank account records supported by a cancelled cheque or accepted bank verification document.",
    ],
    note: "Statutory registrations required by applicable law for your business operations are reviewed alongside entity-specific supporting documents requested according to your legal structure (individual producer, partnership, FPO, cooperative, or incorporated company).",
  },
  {
    id: 4,
    num: "04",
    icon: MapPin,
    title: "Sourcing and Traceability Review",
    summary:
      "Organize supply-chain records demonstrating transparent origin, responsible handling, and batch-level traceability.",
    bullets: [
      "Farm, agricultural estate, or primary producer details.",
      "Raw material supplier information and procurement intake records.",
      "Geographic source, harvest, or origin information.",
      "Storage, segregation, and organic handling practices that preserve organic integrity.",
      "Transportation and custody documentation, where relevant to supply-chain handoffs.",
      "Batch-level traceability records and supporting documentation confirming product authenticity.",
    ],
    note: "Transparent sourcing records help SIRABA ORGANIC verify chain-of-custody integrity from raw material origin through finished product batches.",
  },
  {
    id: 5,
    num: "05",
    icon: Package,
    title: "Packaging and Product Information Review",
    summary:
      "Ensure product disclosures, label declarations, imagery, and packaging details accurately reflect the physical product.",
    bullets: [
      "Accurate product names and clear, factual product descriptions.",
      "Complete ingredient lists and technical product specifications.",
      "Compliant label declarations and authentic certification references.",
      "Clear, truthful product photographs showing actual packaging and presentation.",
      "Packaging material information, recommended storage conditions, and shelf-life details.",
      "Batch or lot identification format on product labels, where applicable.",
    ],
    note: "Product information is reviewed to ensure marketplace listings align with submitted specifications and applicable labelling disclosures.",
  },
  {
    id: 6,
    num: "06",
    icon: CheckCircle,
    title: "Final Qualification and Marketplace Review",
    summary:
      "Complete holistic marketplace assessment and follow approved onboarding instructions prior to listing activation.",
    bullets: [
      "Submitted business, certification, laboratory, and traceability records undergo internal review.",
      "Applicants may be contacted for additional clarification or supplementary documentation if needed.",
      "Product portfolio alignment and operational readiness are evaluated against SIRABA ORGANIC marketplace standards.",
      "Marketplace qualification remains subject to meeting applicable compliance requirements and assessment criteria.",
      "Qualified applicants receive approved onboarding instructions to complete setup prior to marketplace participation.",
    ],
    note: "Completing the six preparation steps initiates assessment and does not automatically result in acceptance, guaranteed approval, or a fixed approval duration.",
  },
];

const documentGroups = [
  {
    code: "A",
    title: "Business Documentation",
    icon: Building2,
    items: [
      "PAN",
      "Business/entity proof",
      "GST details, where applicable",
      "FSSAI details, where applicable",
      "Address proof",
      "Authorized signatory information",
    ],
  },
  {
    code: "B",
    title: "Organic Certification",
    icon: FileCheck,
    items: [
      "Applicable organic certification",
      "Certificate validity and scope",
      "Issuing body information",
      "Supporting certification records, where applicable",
    ],
  },
  {
    code: "C",
    title: "Product and Laboratory Evidence",
    icon: Microscope,
    items: [
      "Product specifications",
      "Ingredients and composition",
      "Applicable laboratory reports",
      "Batch and lot records",
    ],
  },
  {
    code: "D",
    title: "Banking and Payout Verification",
    icon: Landmark,
    items: [
      "Bank account information",
      "Supporting bank verification documents",
      "Authorized account holder details",
    ],
  },
  {
    code: "E",
    title: "Sourcing and Traceability",
    icon: MapPin,
    items: [
      "Farm or producer details",
      "Supplier and procurement records",
      "Product origin information",
      "Storage and handling records",
    ],
  },
];

const preparationTips = [
  "Ensure all submitted scans and PDFs are legible, complete, and up to date.",
  "Verify that legal entity and trade names match consistently across PAN, registrations, bank records, and certificates.",
  "Check organic certification expiry dates and confirm that proposed products fall within the active certified scope.",
  "Keep product specifications, laboratory reports, and batch/lot records organized by product line.",
  "Ensure proposed marketplace descriptions and claims strictly match verified product specifications.",
  "Prepare accurate farm, supplier, and geographic origin details before starting the online application.",
  "Respond to any follow-up verification requests promptly with clear, relevant supporting evidence.",
];

const commonQuestions = [
  {
    q: "Can a new organic brand apply?",
    a: "Yes. Newer organic brands may apply if they hold applicable organic certification, required statutory registrations, and verifiable sourcing and product documentation.",
  },
  {
    q: "Can farmers and FPOs apply?",
    a: "Yes. Individual organic farmers, grower collectives, cooperatives, and Farmer Producer Organisations (FPOs) with applicable certification and verifiable business and sourcing records may apply.",
  },
  {
    q: "What if some documents are unavailable?",
    a: "Submit all available relevant documentation accurately. Where applicability depends on your entity type or category, our team may request clarifications or additional records during review.",
  },
  {
    q: "Can additional products be submitted later?",
    a: "Yes. Approved vendors can submit additional products for review later, provided each product is covered by valid certification scope and meets documentation and compliance requirements.",
  },
  {
    q: "Can SIRABA request additional verification?",
    a: "Yes. Additional supporting documents, updated certificates, batch records, or laboratory evidence may be requested during initial assessment or ongoing compliance monitoring.",
  },
  {
    q: "Does completing the checklist guarantee qualification?",
    a: "No. Organizing all checklist documents supports a smoother review, but final qualification remains subject to SIRABA ORGANIC's verification and marketplace assessment.",
  },
];

const relatedResources = [
  {
    title: "Vendor Qualification",
    to: "/vendor-qualification",
    icon: ShieldCheck,
    desc: "Review applicant categories, certification scope factors, and the Triple Verification Framework.",
    cta: "View Qualification",
  },
  {
    title: "Vendor Benefits",
    to: "/vendor-benefits",
    icon: Award,
    desc: "Discover how SIRABA ORGANIC supports authentic organic producers and certified brands.",
    cta: "Explore Benefits",
  },
  {
    title: "Vendor Onboarding Checklist",
    to: "/vendor-onboarding-checklist",
    icon: ListChecks,
    desc: "Cross-check your business, certification, product, banking, and traceability files.",
    cta: "Open Checklist",
  },
  {
    title: "Vendor FAQs",
    to: "/vendor-faq",
    icon: HelpCircle,
    desc: "Browse 30 categorized answers covering qualification, commercials, logistics, and policies.",
    cta: "Read Vendor FAQs",
  },
];

const WatermarkBg = () => (
  <div
    aria-hidden="true"
    className="pointer-events-none select-none fixed inset-0 z-0 overflow-hidden"
    style={{ opacity: 0.035 }}
  >
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="100%"
      height="100%"
      style={{ position: "absolute", top: 0, left: 0 }}
    >
      <defs>
        <pattern
          id="siraba-wm-vog"
          x="0"
          y="0"
          width="180"
          height="180"
          patternUnits="userSpaceOnUse"
        >
          <g transform="translate(90,90)">
            <ellipse
              cx="0"
              cy="-18"
              rx="22"
              ry="38"
              fill="none"
              stroke="#0F3D2E"
              strokeWidth="3"
              transform="rotate(-20)"
            />
            <ellipse
              cx="0"
              cy="-18"
              rx="22"
              ry="38"
              fill="none"
              stroke="#0F3D2E"
              strokeWidth="3"
              transform="rotate(20)"
            />
            <text
              x="0"
              y="8"
              textAnchor="middle"
              fontFamily="Georgia, serif"
              fontWeight="bold"
              fontSize="28"
              fill="#0F3D2E"
            >
              S
            </text>
          </g>
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#siraba-wm-vog)" />
    </svg>
  </div>
);

const VendorOnboardingGuide = () => {
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  return (
    <div className="w-full pt-20 bg-background text-primary min-h-screen relative">
      <SEO
        title="Vendor Onboarding Guide | Step-by-Step Qualification | SIRABA ORGANIC"
        description="Step-by-step vendor onboarding guide for SIRABA ORGANIC: understand qualification criteria, prepare required business and organic certification documentation, and bring authentic organic products to our organic marketplace."
        canonicalUrl="/vendor-onboarding-guide"
        schema={[
          VENDOR_ONBOARDING_GUIDE_WEBPAGE_SCHEMA,
          getBreadcrumbSchema([
            { name: "Home", url: "/" },
            { name: "Sell on Siraba", url: "/vendor" },
            {
              name: "Vendor Onboarding Guide",
              url: "/vendor-onboarding-guide",
            },
          ]),
        ]}
      />
      <WatermarkBg />

      {/* ───────────────── 1. HERO SECTION ───────────────── */}
      <section
        aria-labelledby="vog-hero-heading"
        className="relative z-10 bg-primary text-surface py-16 md:py-24 overflow-hidden border-b border-accent/20"
      >
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none opacity-20"
          style={{
            background:
              "radial-gradient(circle at 18% 22%, rgba(201, 162, 77, 0.25), transparent 52%), radial-gradient(circle at 82% 78%, rgba(107, 142, 110, 0.25), transparent 52%)",
          }}
        />

        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 text-center relative z-10 space-y-6">
          <span className="inline-flex items-center gap-2 text-accent text-xs md:text-sm tracking-[0.2em] uppercase font-bold border border-accent/35 px-4 py-2 rounded-full bg-black/20">
            <Sparkles size={14} aria-hidden="true" />
            SIRABA ORGANIC · Practical Onboarding Guide
          </span>

          <h1
            id="vog-hero-heading"
            className="font-heading text-3xl sm:text-4xl md:text-5xl lg:text-6xl text-surface font-bold leading-tight max-w-4xl mx-auto"
          >
            Your Step-by-Step Guide to Becoming a{" "}
            <span className="italic text-accent">SIRABA Vendor</span>
          </h1>

          <p className="text-white/85 text-base md:text-xl font-light leading-relaxed max-w-3xl mx-auto">
            Understand the qualification journey, prepare the required
            documents, and learn how to bring your organic products to the
            SIRABA ORGANIC marketplace.
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-2">
            <Link
              to="/vendor/intro"
              className="inline-flex items-center justify-center gap-2 bg-accent text-primary font-bold text-xs sm:text-sm tracking-widest uppercase px-8 py-4 hover:bg-surface transition-all duration-300 shadow-lg w-full sm:w-auto"
            >
              Start Vendor Application
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
            <Link
              to="/vendor-onboarding-checklist"
              className="inline-flex items-center justify-center gap-2 bg-white/10 backdrop-blur text-surface border border-white/25 font-bold text-xs sm:text-sm tracking-widest uppercase px-8 py-4 hover:bg-surface hover:text-primary transition-all duration-300 shadow-lg w-full sm:w-auto"
            >
              View Onboarding Checklist
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>

          <p className="text-white/60 text-xs md:text-sm font-light max-w-2xl mx-auto pt-1">
            Onboarding is qualification-led. Submitting an application initiates
            assessment and does not guarantee approval or follow a fixed review
            duration.
          </p>
        </div>
      </section>

      {/* ───────────────── QUICK STEP JUMP BAR ───────────────── */}
      <nav
        aria-label="Six onboarding steps"
        className="relative z-10 bg-surface border-b border-secondary/15"
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex flex-wrap items-center justify-center gap-2">
            {onboardingSteps.map((step) => (
              <a
                key={step.id}
                href={`#onboarding-step-${step.id}`}
                className="inline-flex items-center gap-2 bg-background border border-secondary/20 hover:border-accent text-primary text-xs font-semibold px-3.5 py-2 rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <span className="text-accent font-bold">Step {step.num}</span>
                <span className="hidden sm:inline">·</span>
                <span className="hidden sm:inline">{step.title}</span>
              </a>
            ))}
          </div>
        </div>
      </nav>

      {/* ───────────────── 2. SIX-STEP ONBOARDING PROCESS ───────────────── */}
      <section
        aria-labelledby="vog-process-heading"
        className="relative z-10 py-16 md:py-24 bg-background border-b border-secondary/10"
      >
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-14 space-y-4">
            <span className="inline-block text-accent text-xs tracking-[0.2em] uppercase font-bold border border-accent/30 px-4 py-2 rounded-full">
              Six-Stage Onboarding Workflow
            </span>
            <h2
              id="vog-process-heading"
              className="font-heading text-3xl sm:text-4xl md:text-5xl text-primary leading-tight"
            >
              The Vendor Onboarding Journey
            </h2>
            <p className="text-text-secondary text-base md:text-lg font-light leading-relaxed">
              Follow these six stages to understand what our review team
              evaluates and what supporting evidence to organize before you
              apply.
            </p>
          </div>

          <div className="space-y-6">
            {onboardingSteps.map((step, index) => {
              const StepIcon = step.icon;
              return (
                <div
                  key={step.id}
                  id={`onboarding-step-${step.id}`}
                  className="scroll-mt-28 flex gap-4 sm:gap-6"
                >
                  {/* Step Timeline Spine */}
                  <div className="hidden sm:flex flex-col items-center">
                    <div className="w-12 h-12 rounded-full bg-primary text-accent font-heading font-bold text-base flex items-center justify-center flex-shrink-0 shadow-md border border-accent/30">
                      {step.num}
                    </div>
                    {index < onboardingSteps.length - 1 && (
                      <div
                        aria-hidden="true"
                        className="w-0.5 flex-1 bg-gradient-to-b from-primary/30 via-accent/40 to-secondary/25 mt-3 min-h-[32px]"
                      />
                    )}
                  </div>

                  {/* Step Content Card */}
                  <article className="flex-1 bg-surface border border-secondary/15 rounded-2xl shadow-sm hover:shadow-md hover:border-accent/40 transition-all duration-300 overflow-hidden">
                    <div className="h-1 w-full bg-gradient-to-r from-primary via-accent to-secondary" />
                    <div className="p-6 sm:p-8 space-y-5">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <span className="sm:hidden inline-flex items-center justify-center w-9 h-9 rounded-full bg-primary text-accent font-heading font-bold text-xs">
                            {step.num}
                          </span>
                          <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/15 text-primary flex items-center justify-center">
                            <StepIcon size={20} aria-hidden="true" />
                          </div>
                          <div>
                            <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-accent">
                              Step {step.num} of 06
                            </p>
                            <h3 className="font-heading text-xl sm:text-2xl text-primary font-bold">
                              {step.title}
                            </h3>
                          </div>
                        </div>
                      </div>

                      <p className="text-primary/90 text-sm md:text-base font-medium leading-relaxed">
                        {step.summary}
                      </p>

                      <ul className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                        {step.bullets.map((bullet) => (
                          <li
                            key={bullet}
                            className="flex items-start gap-2.5 text-sm text-text-secondary font-light leading-relaxed bg-background/70 border border-secondary/10 rounded-xl p-3.5"
                          >
                            <CheckCircle
                              size={15}
                              aria-hidden="true"
                              className="text-accent flex-shrink-0 mt-0.5"
                            />
                            <span>{bullet}</span>
                          </li>
                        ))}
                      </ul>

                      {step.note && (
                        <div className="bg-accent/10 border-l-4 border-accent rounded-r-xl px-4 py-3.5 space-y-2">
                          <p className="text-xs sm:text-sm text-primary/90 font-light leading-relaxed">
                            <strong className="font-semibold text-primary">
                              Guidance Note:
                            </strong>{" "}
                            {step.note}
                          </p>
                          {step.noteLink && (
                            <Link
                              to={step.noteLink.to}
                              className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-primary hover:text-accent transition-colors"
                            >
                              <span>{step.noteLink.label}</span>
                              <ArrowRight size={13} aria-hidden="true" />
                            </Link>
                          )}
                        </div>
                      )}
                    </div>
                  </article>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ───────────────── 3. DOCUMENT PREPARATION SUMMARY ───────────────── */}
      <section
        aria-labelledby="vog-documents-heading"
        className="relative z-10 py-16 md:py-24 bg-surface border-b border-secondary/10"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-14 space-y-4">
            <span className="inline-block text-accent text-xs tracking-[0.2em] uppercase font-bold border border-accent/30 px-4 py-2 rounded-full">
              Preparation Summary
            </span>
            <h2
              id="vog-documents-heading"
              className="font-heading text-3xl sm:text-4xl md:text-5xl text-primary leading-tight"
            >
              Document Preparation Summary
            </h2>
            <p className="text-text-secondary text-base md:text-lg font-light leading-relaxed">
              Organize your supporting records across these five document groups
              before beginning registration. Exact document requirements depend
              on your business type, product category, and applicable
              qualification criteria.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {documentGroups.map((group) => {
              const GroupIcon = group.icon;
              return (
                <div
                  key={group.code}
                  className="bg-background border border-secondary/15 rounded-2xl p-7 space-y-5 hover:shadow-md hover:border-accent/40 transition-all duration-300 flex flex-col"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="w-11 h-11 rounded-xl bg-primary/10 border border-primary/15 text-primary flex items-center justify-center">
                      <GroupIcon size={20} aria-hidden="true" />
                    </div>
                    <span className="text-xs font-bold uppercase tracking-[0.2em] text-accent bg-accent/10 border border-accent/25 px-3 py-1 rounded-full">
                      Group {group.code}
                    </span>
                  </div>

                  <h3 className="font-heading text-xl text-primary font-bold">
                    {group.code}. {group.title}
                  </h3>

                  <ul className="space-y-2.5 flex-1">
                    {group.items.map((item) => (
                      <li
                        key={item}
                        className="flex items-start gap-2.5 text-sm text-text-secondary font-light"
                      >
                        <FileText
                          size={15}
                          aria-hidden="true"
                          className="text-accent flex-shrink-0 mt-0.5"
                        />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}

            {/* 6th Card — Direct Link to Full Onboarding Checklist */}
            <div className="bg-primary text-surface border border-primary rounded-2xl p-7 flex flex-col justify-between space-y-6">
              <div className="space-y-4">
                <div className="w-11 h-11 rounded-xl bg-accent/15 border border-accent/30 text-accent flex items-center justify-center">
                  <ClipboardList size={20} aria-hidden="true" />
                </div>
                <h3 className="font-heading text-xl text-surface font-bold">
                  Track Your Document Readiness
                </h3>
                <p className="text-white/80 text-sm font-light leading-relaxed">
                  Use the dedicated Vendor Onboarding Checklist to review item
                  applicability and verify that your files are ready prior to
                  starting your application.
                </p>
              </div>
              <Link
                to="/vendor-onboarding-checklist"
                className="inline-flex items-center justify-center gap-2 bg-accent text-primary font-bold text-xs tracking-widest uppercase px-6 py-3.5 hover:bg-surface transition-all duration-300 shadow-md"
              >
                View Onboarding Checklist
                <ArrowRight size={15} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* ───────────────── 4. IMPORTANT PREPARATION TIPS ───────────────── */}
      <section
        aria-labelledby="vog-tips-heading"
        className="relative z-10 py-16 md:py-24 bg-primary text-surface border-b border-accent/15"
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-12 space-y-4">
            <span className="inline-block text-accent text-xs tracking-[0.2em] uppercase font-bold border border-accent/30 px-4 py-2 rounded-full bg-black/15">
              Practical Readiness Advice
            </span>
            <h2
              id="vog-tips-heading"
              className="font-heading text-3xl sm:text-4xl text-surface font-bold leading-tight"
            >
              Important Preparation Tips
            </h2>
            <p className="text-white/80 text-base font-light leading-relaxed">
              Following these practical checks before submitting your
              application helps reduce avoidable clarification delays.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {preparationTips.map((tip, idx) => (
              <div
                key={tip}
                className={`bg-white/5 border border-white/15 rounded-2xl p-5 flex items-start gap-4 hover:bg-white/10 transition-colors ${
                  idx === preparationTips.length - 1 ? "md:col-span-2" : ""
                }`}
              >
                <span className="w-8 h-8 rounded-lg bg-accent/20 border border-accent/35 text-accent font-heading font-bold text-xs flex items-center justify-center flex-shrink-0 mt-0.5">
                  0{idx + 1}
                </span>
                <p className="text-white/90 text-sm md:text-base font-light leading-relaxed">
                  {tip}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ───────────────── 5. COMMON ONBOARDING QUESTIONS ───────────────── */}
      <section
        aria-labelledby="vog-questions-heading"
        className="relative z-10 py-16 md:py-24 bg-background border-b border-secondary/10"
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-14 space-y-4">
            <span className="inline-block text-accent text-xs tracking-[0.2em] uppercase font-bold border border-accent/30 px-4 py-2 rounded-full">
              Onboarding Clarifications
            </span>
            <h2
              id="vog-questions-heading"
              className="font-heading text-3xl sm:text-4xl text-primary font-bold leading-tight"
            >
              Common Onboarding Questions
            </h2>
            <p className="text-text-secondary text-base font-light leading-relaxed">
              Quick answers to frequent questions from prospective vendors
              preparing their applications.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {commonQuestions.map((item) => (
              <div
                key={item.q}
                className="bg-surface border border-secondary/15 rounded-2xl p-6 space-y-3 hover:shadow-md hover:border-accent/40 transition-all duration-200"
              >
                <div className="flex items-start gap-3">
                  <ClipboardCheck
                    size={19}
                    aria-hidden="true"
                    className="text-accent flex-shrink-0 mt-1"
                  />
                  <div className="space-y-2">
                    <h3 className="font-heading text-lg text-primary font-bold leading-snug">
                      {item.q}
                    </h3>
                    <p className="text-text-secondary text-sm leading-relaxed font-light">
                      {item.a}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-10 bg-surface border border-secondary/15 rounded-2xl p-5 md:p-6 max-w-3xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3 text-center sm:text-left">
              <Info
                size={20}
                aria-hidden="true"
                className="text-accent flex-shrink-0 hidden sm:block"
              />
              <p className="text-primary text-sm font-medium">
                Looking for detailed answers on commercials, orders, logistics,
                or policies?
              </p>
            </div>
            <Link
              to="/vendor-faq"
              className="inline-flex items-center gap-2 text-primary hover:text-accent font-bold text-xs uppercase tracking-widest whitespace-nowrap transition-colors"
            >
              <span>Visit Vendor FAQs</span>
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      {/* ───────────────── 6. RELATED VENDOR RESOURCES ───────────────── */}
      <section
        aria-labelledby="vog-resources-heading"
        className="relative z-10 py-16 md:py-24 bg-surface border-b border-secondary/10"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-14 space-y-4">
            <span className="inline-block text-accent text-xs tracking-[0.2em] uppercase font-bold border border-accent/30 px-4 py-2 rounded-full">
              Vendor Ecosystem
            </span>
            <h2
              id="vog-resources-heading"
              className="font-heading text-3xl sm:text-4xl text-primary font-bold leading-tight"
            >
              Related Vendor Resources
            </h2>
            <p className="text-text-secondary text-base font-light leading-relaxed">
              Explore supporting pages to understand eligibility, marketplace
              benefits, document checklists, and frequently asked questions.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {relatedResources.map((res) => {
              const ResIcon = res.icon;
              return (
                <Link
                  key={res.to}
                  to={res.to}
                  className="group bg-background border border-secondary/15 rounded-2xl p-6 flex flex-col justify-between space-y-6 hover:shadow-lg hover:border-accent/50 hover:-translate-y-0.5 transition-all duration-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <div className="space-y-4">
                    <div className="w-11 h-11 rounded-xl bg-primary/10 border border-primary/15 text-primary flex items-center justify-center group-hover:bg-primary group-hover:text-accent transition-colors duration-300">
                      <ResIcon size={20} aria-hidden="true" />
                    </div>
                    <h3 className="font-heading text-xl text-primary font-bold group-hover:text-accent transition-colors duration-200">
                      {res.title}
                    </h3>
                    <p className="text-text-secondary text-sm leading-relaxed font-light">
                      {res.desc}
                    </p>
                  </div>

                  <div className="inline-flex items-center gap-2 text-primary font-bold text-xs uppercase tracking-widest group-hover:text-accent transition-colors duration-200 pt-3 border-t border-secondary/10">
                    <span>{res.cta}</span>
                    <ArrowRight
                      size={14}
                      aria-hidden="true"
                      className="transition-transform duration-200 group-hover:translate-x-1"
                    />
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* ───────────────── 7. PRIMARY CLOSING CTA ───────────────── */}
      <section
        aria-labelledby="vog-final-cta-heading"
        className="relative z-10 py-16 md:py-24 bg-primary text-surface overflow-hidden"
      >
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-6">
          <span className="inline-block text-accent text-xs tracking-[0.2em] uppercase font-bold">
            SIRABA ORGANIC Vendor Program
          </span>
          <h2
            id="vog-final-cta-heading"
            className="font-heading text-3xl sm:text-4xl md:text-5xl text-surface font-bold leading-tight"
          >
            Ready to Submit Your Vendor Application?
          </h2>
          <p className="text-white/85 text-base md:text-lg font-light max-w-2xl mx-auto leading-relaxed">
            Once your business, certification, and product records are
            organized, begin your vendor registration for qualification review.
          </p>

          <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-4">
            <Link
              to="/vendor/intro"
              className="inline-flex items-center justify-center gap-2 bg-accent text-primary font-bold text-sm tracking-widest uppercase px-10 py-4 hover:bg-surface transition-all duration-300 shadow-lg transform hover:-translate-y-0.5 w-full sm:w-auto"
            >
              Begin Vendor Registration
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>

          <div className="pt-4 border-t border-white/10 max-w-md mx-auto">
            <p className="text-white/65 text-xs font-light">
              Need assistance during preparation? Contact{" "}
              <a
                href="mailto:info@sirabaorganic.com?subject=Vendor%20Onboarding%20-%20Siraba%20Organic"
                className="inline-flex items-center gap-1 text-accent hover:underline font-medium"
              >
                <Mail size={12} aria-hidden="true" />
                info@sirabaorganic.com
              </a>
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};

export default VendorOnboardingGuide;
