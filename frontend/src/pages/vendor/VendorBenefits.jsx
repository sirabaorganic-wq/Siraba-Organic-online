import React, { useEffect } from "react";
import { Link } from "react-router-dom";
import {
  Globe,
  ShieldCheck,
  Users,
  TrendingUp,
  Package,
  CheckCircle,
  ArrowRight,
  Mail,
  Sparkles,
  Sprout,
  Factory,
  Award,
  Building2,
  FileCheck,
  BookOpen,
  ListChecks,
  HelpCircle,
  ClipboardCheck,
  Eye,
  Layers,
  Info,
} from "lucide-react";
import SEO, { buildBreadcrumbSchema } from "../../components/SEO";

const VENDOR_BENEFITS_WEBPAGE_SCHEMA = {
  "@context": "https://schema.org",
  "@type": "WebPage",
  "@id": "https://www.sirabaorganic.com/vendor-benefits#webpage",
  url: "https://www.sirabaorganic.com/vendor-benefits",
  name: "Vendor Benefits | Sell Organic Products on SIRABA ORGANIC",
  description:
    "Explore the benefits of joining SIRABA ORGANIC as an organic vendor. Connect with customers in an organic marketplace focused on authenticity, traceability, and verification.",
  isPartOf: {
    "@id": "https://www.sirabaorganic.com/#website",
  },
  about: {
    "@id": "https://www.sirabaorganic.com/#organization",
  },
};

const coreValueBenefits = [
  {
    icon: Sprout,
    title: "Organic-Focused Marketplace",
    description:
      "Position your products within a dedicated marketplace environment built specifically around authentic organic and responsibly sourced goods.",
  },
  {
    icon: ShieldCheck,
    title: "Trust Through Verification",
    description:
      "Operate within an ecosystem strengthened by applicable organic certification checks, documentary review and structured marketplace verification.",
  },
  {
    icon: Eye,
    title: "Product Visibility",
    description:
      "Present your products, origin context and compliance credentials clearly to customers actively exploring authentic organic alternatives.",
  },
  {
    icon: Globe,
    title: "Traceability and Transparency",
    description:
      "Highlight verifiable sourcing information, batch-level authenticity records and responsible supply-chain practices valued by discerning buyers.",
  },
  {
    icon: TrendingUp,
    title: "Business Growth Opportunities",
    description:
      "Develop a credible brand and product presence within a specialised digital marketplace dedicated to organic commerce.",
  },
  {
    icon: Layers,
    title: "Structured Vendor Ecosystem",
    description:
      "Participate in a disciplined marketplace environment with defined qualification criteria, clear documentation practices and consistent compliance standards.",
  },
];

const eligibleVendorCategories = [
  {
    icon: Sprout,
    title: "Organic Farmers and Farmer Groups",
    description:
      "Cultivators and organised grower groups maintaining documented organic farming practices and applicable organic certification.",
  },
  {
    icon: Users,
    title: "Farmer Producer Organisations (FPOs)",
    description:
      "Registered FPOs and agricultural collectives aggregating authentic organic produce supported by traceable member and sourcing records.",
  },
  {
    icon: Package,
    title: "Organic Food Producers",
    description:
      "Primary producers and agricultural estates offering organic commodities and raw ingredients with verifiable origin documentation.",
  },
  {
    icon: Award,
    title: "Certified Organic Brands",
    description:
      "Established organic brands with authentic product sourcing, compliant labelling and valid certifications from recognized bodies.",
  },
  {
    icon: Factory,
    title: "Organic Food Processors",
    description:
      "Processing, cleaning and packaging facilities handling organic ingredients under documented quality, hygiene and traceability controls.",
  },
  {
    icon: Building2,
    title: "Eligible Organic Product Manufacturers",
    description:
      "Manufacturers formulating authentic organic food, spice, pantry or wellness products backed by complete ingredient and compliance records.",
  },
  {
    icon: Globe,
    title: "Responsible Organic Suppliers",
    description:
      "Ingredient and specialty organic suppliers maintaining documented chain-of-custody, batch verification and regulatory compliance.",
  },
];

const supportExperienceItems = [
  {
    title: "Vendor Onboarding Guidance",
    description:
      "Clear orientation through each stage of the registration and onboarding workflow so prospective vendors understand what is expected.",
  },
  {
    title: "Documentation and Qualification Guidance",
    description:
      "Structured checklists and practical reference guides covering business identification, organic certification, laboratory and traceability records.",
  },
  {
    title: "Product Information and Listing Preparation",
    description:
      "Defined standards for organizing product specifications, ingredient disclosures, certification references and compliant visual presentation.",
  },
  {
    title: "Marketplace Compliance Expectations",
    description:
      "Transparent governance expectations regarding certificate validity, accurate organic claims, batch documentation and responsible labelling.",
  },
  {
    title: "Vendor Communication and Operational Coordination",
    description:
      "Structured communication channels for application updates, documentary clarifications and ongoing marketplace coordination.",
  },
];

const trustFrameworkPillars = [
  {
    stage: "Stage 01",
    badge: "CERTIFIED",
    subtitle: "Organic Certification & Supporting Documentation",
    accentBar: "bg-primary",
    badgeStyle: "bg-primary text-surface",
    description:
      "Review of applicable organic certification issued by recognized certification bodies, including scope coverage, validity and relevant regulatory registrations.",
  },
  {
    stage: "Stage 02",
    badge: "VERIFIED",
    subtitle: "Business, Product, Documentation & Traceability Checks",
    accentBar: "bg-accent",
    badgeStyle: "bg-accent text-primary",
    description:
      "Independent verification of business credentials, product specifications, applicable laboratory documentation and supply-chain traceability evidence.",
  },
  {
    stage: "Stage 03",
    badge: "QUALIFIED",
    subtitle: "Marketplace-Level Assessment & Acceptance",
    accentBar: "bg-secondary",
    badgeStyle: "bg-secondary text-surface",
    description:
      "Holistic marketplace assessment covering portfolio alignment, documentation completeness, labelling readiness and SIRABA ORGANIC governance standards.",
  },
];

const gettingStartedSteps = [
  {
    num: "01",
    title: "Explore Requirements",
    description:
      "Review applicable vendor qualification, organic certification and documentation requirements before initiating your application.",
  },
  {
    num: "02",
    title: "Submit Application",
    description:
      "Start the vendor registration process by providing your business profile, product categories and available supporting documents.",
  },
  {
    num: "03",
    title: "Verification and Qualification",
    description:
      "Complete the applicable documentary verification and marketplace assessment process prior to onboarding and participation.",
  },
];

const vendorResources = [
  {
    title: "Vendor Qualification",
    to: "/vendor-qualification",
    icon: FileCheck,
    description:
      "Understand eligibility categories, applicable organic certification requirements and our qualification framework.",
    cta: "View Qualification",
  },
  {
    title: "Vendor Onboarding Guide",
    to: "/vendor-onboarding-guide",
    icon: BookOpen,
    description:
      "Follow a practical overview of the vendor application, document review and listing preparation workflow.",
    cta: "Read Guide",
  },
  {
    title: "Vendor Onboarding Checklist",
    to: "/vendor-onboarding-checklist",
    icon: ListChecks,
    description:
      "Prepare your business, certification, laboratory, banking and traceability documents before applying.",
    cta: "Open Checklist",
  },
  {
    title: "Vendor FAQs",
    to: "/vendor-faq",
    icon: HelpCircle,
    description:
      "Find clear answers to common questions about vendor eligibility, verification and marketplace participation.",
    cta: "Browse FAQs",
  },
];

// Siraba watermark — preserved pattern used across vendor guide pages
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
          id="siraba-wm-vb"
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
      <rect width="100%" height="100%" fill="url(#siraba-wm-vb)" />
    </svg>
  </div>
);

const VendorBenefits = () => {
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  return (
    <div className="w-full pt-20 bg-background text-primary min-h-screen relative">
      <SEO
        title="Vendor Benefits | Sell Organic Products on SIRABA ORGANIC"
        description="Explore the benefits of joining SIRABA ORGANIC as an organic vendor. Connect with customers in an organic marketplace focused on authenticity, traceability, and verification."
        canonicalUrl="/vendor-benefits"
        schema={[
          VENDOR_BENEFITS_WEBPAGE_SCHEMA,
          buildBreadcrumbSchema("/vendor-benefits"),
        ]}
      />
      <WatermarkBg />

      {/* ───────────────── SECTION A — HERO ───────────────── */}
      <section
        aria-labelledby="vb-hero-heading"
        className="relative z-10 bg-primary text-surface py-20 md:py-28 overflow-hidden border-b border-accent/20"
      >
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none opacity-20"
          style={{
            background:
              "radial-gradient(circle at 18% 22%, rgba(201, 162, 77, 0.25), transparent 52%), radial-gradient(circle at 82% 78%, rgba(107, 142, 110, 0.25), transparent 52%)",
          }}
        />
        <div
          aria-hidden="true"
          className="absolute bottom-0 left-0 right-0 h-[2px]"
          style={{
            background:
              "linear-gradient(90deg, transparent, #C9A24D, transparent)",
          }}
        />

        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 text-center relative z-10 space-y-6 md:space-y-8">
          <span className="inline-flex items-center gap-2 text-accent text-xs md:text-sm tracking-[0.2em] uppercase font-bold border border-accent/35 px-4 py-2 rounded-full bg-black/20">
            <Sparkles size={14} aria-hidden="true" />
            SIRABA ORGANIC · Vendor Partnership
          </span>

          <h1
            id="vb-hero-heading"
            className="font-heading text-4xl sm:text-5xl md:text-6xl text-surface font-bold leading-tight max-w-4xl mx-auto"
          >
            Grow Your Organic Business{" "}
            <span className="italic text-accent">With SIRABA.</span>
          </h1>

          <p className="text-white/90 text-base md:text-xl font-light leading-relaxed max-w-3xl mx-auto">
            SIRABA ORGANIC connects eligible organic producers, processors,
            manufacturers and certified brands with customers looking for
            authentic, responsibly sourced organic products.
          </p>

          <p className="text-white/70 text-sm md:text-base font-light max-w-2xl mx-auto leading-relaxed">
            Built around recognized certifications, transparent sourcing
            documentation and disciplined marketplace standards.
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-2">
            <Link
              to="/vendor/intro"
              className="inline-flex items-center justify-center gap-2 bg-accent text-primary font-bold text-sm tracking-widest uppercase px-8 py-4 hover:bg-surface transition-all duration-300 transform hover:-translate-y-0.5 shadow-lg w-full sm:w-auto"
            >
              Become a Vendor
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
            <Link
              to="/vendor-qualification"
              className="inline-flex items-center justify-center gap-2 bg-white/10 backdrop-blur text-surface border border-white/25 font-bold text-sm tracking-widest uppercase px-8 py-4 hover:bg-surface hover:text-primary transition-all duration-300 transform hover:-translate-y-0.5 shadow-lg w-full sm:w-auto"
            >
              Explore Qualification Requirements
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      {/* ───────────────── SECTION B — WHY SELL ON SIRABA? ───────────────── */}
      <section
        aria-labelledby="vb-why-sell-heading"
        className="relative z-10 py-20 md:py-28 bg-background border-b border-secondary/10"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-14 md:mb-16 space-y-4">
            <span className="inline-block text-accent text-xs tracking-[0.2em] uppercase font-bold border border-accent/30 px-4 py-2 rounded-full">
              Marketplace Value Proposition
            </span>
            <h2
              id="vb-why-sell-heading"
              className="font-heading text-3xl sm:text-4xl md:text-5xl text-primary leading-tight"
            >
              Why Sell on SIRABA?
            </h2>
            <p className="text-text-secondary text-base md:text-lg font-light leading-relaxed">
              A credible marketplace foundation designed for businesses that
              prioritize product integrity, verifiable documentation and
              long-term customer trust.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {coreValueBenefits.map((benefit) => {
              const BenefitIcon = benefit.icon;
              return (
                <div
                  key={benefit.title}
                  className="bg-surface border border-secondary/15 rounded-2xl p-7 space-y-4 hover:shadow-lg hover:border-accent/40 transition-all duration-300 flex flex-col"
                >
                  <div className="w-12 h-12 rounded-xl bg-primary/10 border border-primary/15 text-primary flex items-center justify-center">
                    <BenefitIcon size={22} aria-hidden="true" />
                  </div>
                  <h3 className="font-heading text-xl text-primary font-bold">
                    {benefit.title}
                  </h3>
                  <p className="text-text-secondary text-sm md:text-base leading-relaxed font-light flex-1">
                    {benefit.description}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ───────────────── SECTION C — WHO CAN BENEFIT? ───────────────── */}
      <section
        aria-labelledby="vb-who-benefits-heading"
        className="relative z-10 py-20 md:py-28 bg-surface border-b border-secondary/10"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-14 md:mb-16 space-y-4">
            <span className="inline-block text-accent text-xs tracking-[0.2em] uppercase font-bold border border-accent/30 px-4 py-2 rounded-full">
              Vendor Profiles
            </span>
            <h2
              id="vb-who-benefits-heading"
              className="font-heading text-3xl sm:text-4xl md:text-5xl text-primary leading-tight"
            >
              Who Can Benefit?
            </h2>
            <p className="text-text-secondary text-base md:text-lg font-light leading-relaxed">
              SIRABA ORGANIC welcomes applications across diverse segments of
              the authentic organic value chain.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {eligibleVendorCategories.map((category) => {
              const CategoryIcon = category.icon;
              return (
                <div
                  key={category.title}
                  className="bg-background border border-secondary/15 rounded-2xl p-6 space-y-3.5 hover:shadow-md hover:border-accent/40 transition-all duration-300 flex flex-col"
                >
                  <div className="w-11 h-11 rounded-xl bg-primary/10 border border-primary/15 text-primary flex items-center justify-center">
                    <CategoryIcon size={20} aria-hidden="true" />
                  </div>
                  <h3 className="font-heading text-lg text-primary font-bold leading-snug">
                    {category.title}
                  </h3>
                  <p className="text-text-secondary text-sm leading-relaxed font-light flex-1">
                    {category.description}
                  </p>
                </div>
              );
            })}

            {/* 8th Grid Card — Qualification Context */}
            <div className="bg-primary text-surface border border-primary rounded-2xl p-6 flex flex-col justify-between space-y-4">
              <div className="space-y-3.5">
                <div className="w-11 h-11 rounded-xl bg-accent/15 border border-accent/30 text-accent flex items-center justify-center">
                  <ClipboardCheck size={20} aria-hidden="true" />
                </div>
                <h3 className="font-heading text-lg text-surface font-bold leading-snug">
                  Qualification-Based Participation
                </h3>
                <p className="text-white/80 text-sm leading-relaxed font-light">
                  Onboarding is selective across all categories and depends on
                  verifiable certification, product compliance and marketplace
                  review.
                </p>
              </div>
              <Link
                to="/vendor-qualification"
                className="inline-flex items-center gap-1.5 text-accent text-xs font-bold uppercase tracking-widest hover:underline pt-2 border-t border-white/10"
              >
                <span>Check Eligibility</span>
                <ArrowRight size={13} aria-hidden="true" />
              </Link>
            </div>
          </div>

          <div className="mt-10 bg-accent/10 border-l-4 border-accent rounded-r-xl p-5 md:p-6 max-w-4xl mx-auto flex items-start gap-3.5">
            <Info
              size={20}
              aria-hidden="true"
              className="text-primary flex-shrink-0 mt-0.5"
            />
            <p className="text-primary text-sm md:text-base font-medium leading-relaxed">
              Belonging to an eligible business category does not guarantee
              automatic acceptance. Participation on SIRABA ORGANIC is subject
              to applicable qualification, certification and verification
              requirements.
            </p>
          </div>
        </div>
      </section>

      {/* ───────────────── SECTION D — VENDOR SUPPORT & EXPERIENCE ───────────────── */}
      <section
        aria-labelledby="vb-support-heading"
        className="relative z-10 py-20 md:py-28 bg-background border-b border-secondary/10"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
            <div className="lg:col-span-5 space-y-5">
              <span className="inline-block text-accent text-xs tracking-[0.2em] uppercase font-bold border border-accent/30 px-4 py-2 rounded-full">
                Operational Experience
              </span>
              <h2
                id="vb-support-heading"
                className="font-heading text-3xl sm:text-4xl text-primary leading-tight"
              >
                Vendor Support and Marketplace Experience
              </h2>
              <p className="text-text-secondary text-base leading-relaxed font-light">
                SIRABA ORGANIC provides a structured onboarding and operational
                framework so eligible vendors can prepare documentation, align
                product disclosures and coordinate smoothly within the
                marketplace.
              </p>
              <div className="pt-2">
                <Link
                  to="/vendor-onboarding-guide"
                  className="inline-flex items-center gap-2 text-primary font-bold text-xs uppercase tracking-widest hover:text-accent transition-colors"
                >
                  <span>Explore the Onboarding Guide</span>
                  <ArrowRight size={15} aria-hidden="true" />
                </Link>
              </div>
            </div>

            <div className="lg:col-span-7 space-y-4">
              {supportExperienceItems.map((item, idx) => (
                <div
                  key={item.title}
                  className="bg-surface border border-secondary/15 rounded-2xl p-6 flex items-start gap-4 hover:border-accent/40 hover:shadow-sm transition-all duration-300"
                >
                  <span className="w-9 h-9 rounded-xl bg-primary text-accent font-heading font-bold text-sm flex items-center justify-center flex-shrink-0 mt-0.5">
                    0{idx + 1}
                  </span>
                  <div className="space-y-1.5">
                    <h3 className="font-heading text-lg text-primary font-bold">
                      {item.title}
                    </h3>
                    <p className="text-text-secondary text-sm leading-relaxed font-light">
                      {item.description}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ───────────────── SECTION E — TRUST AND QUALITY FRAMEWORK ───────────────── */}
      <section
        aria-labelledby="vb-framework-heading"
        className="relative z-10 py-20 md:py-28 bg-surface border-b border-secondary/10"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-14 md:mb-16 space-y-4">
            <span className="inline-block text-accent text-xs tracking-[0.2em] uppercase font-bold border border-accent/30 px-4 py-2 rounded-full">
              Marketplace Integrity
            </span>
            <h2
              id="vb-framework-heading"
              className="font-heading text-3xl sm:text-4xl md:text-5xl text-primary leading-tight"
            >
              Trust and Quality Framework
            </h2>
            <p className="text-text-secondary text-base md:text-lg font-light leading-relaxed">
              Marketplace credibility on SIRABA ORGANIC is anchored by three
              complementary, distinct evaluation stages.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-8">
            {trustFrameworkPillars.map((pillar) => (
              <div
                key={pillar.badge}
                className="bg-background border border-secondary/15 rounded-2xl overflow-hidden shadow-sm hover:shadow-lg transition-shadow duration-300 flex flex-col"
              >
                <div className={`h-1.5 w-full ${pillar.accentBar}`} />
                <div className="p-7 md:p-8 space-y-4 flex-1 flex flex-col">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-bold uppercase tracking-[0.2em] text-text-secondary">
                      {pillar.stage}
                    </span>
                    <span
                      className={`${pillar.badgeStyle} text-xs font-bold uppercase tracking-widest px-3.5 py-1 rounded-full`}
                    >
                      {pillar.badge}
                    </span>
                  </div>
                  <h3 className="font-heading text-xl text-primary font-bold leading-snug">
                    {pillar.subtitle}
                  </h3>
                  <p className="text-text-secondary text-sm md:text-base leading-relaxed font-light flex-1">
                    {pillar.description}
                  </p>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-10 bg-background border border-secondary/20 rounded-2xl p-6 max-w-4xl mx-auto space-y-2">
            <div className="flex items-start gap-3">
              <CheckCircle
                size={18}
                aria-hidden="true"
                className="text-accent flex-shrink-0 mt-0.5"
              />
              <p className="text-text-secondary text-sm leading-relaxed font-light">
                <strong className="font-semibold text-primary">
                  Distinct Stages &amp; Statutory Clarity:
                </strong>{" "}
                CERTIFIED, VERIFIED and QUALIFIED are distinct assessment stages
                and are not interchangeable. SIRABA ORGANIC does not issue
                statutory organic certifications; certifications are issued by
                recognized certification bodies, while SIRABA ORGANIC conducts
                independent documentary verification and marketplace
                qualification.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ───────────────── SECTION F — GETTING STARTED ───────────────── */}
      <section
        aria-labelledby="vb-getting-started-heading"
        className="relative z-10 py-20 md:py-28 bg-background border-b border-secondary/10"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-14 md:mb-16 space-y-4">
            <span className="inline-block text-accent text-xs tracking-[0.2em] uppercase font-bold border border-accent/30 px-4 py-2 rounded-full">
              Onboarding Pathway
            </span>
            <h2
              id="vb-getting-started-heading"
              className="font-heading text-3xl sm:text-4xl md:text-5xl text-primary leading-tight"
            >
              Getting Started
            </h2>
            <p className="text-text-secondary text-base md:text-lg font-light leading-relaxed">
              Begin your vendor journey through three clear stages.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-8 mb-12">
            {gettingStartedSteps.map((step) => (
              <div
                key={step.num}
                className="bg-surface border border-secondary/15 rounded-2xl p-7 space-y-4 hover:shadow-md hover:border-accent/40 transition-all duration-300 flex flex-col"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-[0.2em] text-accent">
                    Step {step.num}
                  </span>
                  <span className="font-heading text-3xl font-bold text-accent/40">
                    {step.num}
                  </span>
                </div>
                <h3 className="font-heading text-2xl text-primary font-bold">
                  {step.title}
                </h3>
                <p className="text-text-secondary text-sm md:text-base leading-relaxed font-light flex-1">
                  {step.description}
                </p>
              </div>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-5">
            <Link
              to="/vendor/intro"
              className="inline-flex items-center justify-center gap-2 bg-primary text-surface font-bold text-sm tracking-widest uppercase px-8 py-4 hover:bg-accent hover:text-primary transition-all duration-300 shadow-md w-full sm:w-auto"
            >
              Start Your Vendor Journey
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
            <Link
              to="/vendor-onboarding-guide"
              className="inline-flex items-center justify-center gap-2 text-primary font-bold text-sm tracking-widest uppercase px-6 py-4 border border-primary/25 hover:border-accent hover:text-accent transition-colors duration-200 w-full sm:w-auto"
            >
              Read the Vendor Onboarding Guide
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      {/* ───────────────── SECTION G — VENDOR RESOURCES ───────────────── */}
      <section
        aria-labelledby="vb-resources-heading"
        className="relative z-10 py-20 md:py-28 bg-surface border-b border-secondary/10"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-14 space-y-4">
            <span className="inline-block text-accent text-xs tracking-[0.2em] uppercase font-bold border border-accent/30 px-4 py-2 rounded-full">
              Vendor Documentation &amp; Guides
            </span>
            <h2
              id="vb-resources-heading"
              className="font-heading text-3xl sm:text-4xl md:text-5xl text-primary leading-tight"
            >
              Vendor Resources
            </h2>
            <p className="text-text-secondary text-base md:text-lg font-light leading-relaxed">
              Review detailed qualification requirements, preparation checklists
              and answers to common vendor questions before applying.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {vendorResources.map((resource) => {
              const ResourceIcon = resource.icon;
              return (
                <Link
                  key={resource.to}
                  to={resource.to}
                  className="group bg-background border border-secondary/15 rounded-2xl p-6 flex flex-col justify-between space-y-6 hover:shadow-lg hover:border-accent/50 hover:-translate-y-0.5 transition-all duration-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <div className="space-y-4">
                    <div className="w-11 h-11 rounded-xl bg-primary/10 border border-primary/15 text-primary flex items-center justify-center group-hover:bg-primary group-hover:text-accent transition-colors duration-300">
                      <ResourceIcon size={20} aria-hidden="true" />
                    </div>
                    <h3 className="font-heading text-xl text-primary font-bold group-hover:text-accent transition-colors duration-200">
                      {resource.title}
                    </h3>
                    <p className="text-text-secondary text-sm leading-relaxed font-light">
                      {resource.description}
                    </p>
                  </div>

                  <div className="inline-flex items-center gap-2 text-primary font-bold text-xs uppercase tracking-widest group-hover:text-accent transition-colors duration-200 pt-3 border-t border-secondary/10">
                    <span>{resource.cta}</span>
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

      {/* ───────────────── SECTION H — FINAL CTA ───────────────── */}
      <section
        aria-labelledby="vb-final-cta-heading"
        className="relative z-10 py-20 md:py-28 bg-primary text-surface overflow-hidden"
      >
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none opacity-20"
          style={{
            background:
              "radial-gradient(circle at 20% 25%, rgba(201, 162, 77, 0.25), transparent 50%), radial-gradient(circle at 80% 75%, rgba(107, 142, 110, 0.25), transparent 50%)",
          }}
        />
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center relative z-10 space-y-6 md:space-y-8">
          <span className="inline-block text-accent text-xs md:text-sm tracking-[0.2em] uppercase font-bold">
            Partner With SIRABA ORGANIC
          </span>

          <h2
            id="vb-final-cta-heading"
            className="font-heading text-3xl sm:text-4xl md:text-5xl text-surface font-bold leading-tight"
          >
            Ready to Bring Your Organic Business to SIRABA?
          </h2>

          <p className="text-white/85 text-base md:text-xl font-light leading-relaxed max-w-2xl mx-auto">
            Explore our qualification standards and begin your vendor
            application to join a marketplace dedicated to authentic,
            responsibly sourced organic products.
          </p>

          <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-4">
            <Link
              to="/vendor/intro"
              className="inline-flex items-center justify-center gap-2 bg-accent text-primary font-bold text-sm tracking-widest uppercase px-10 py-4 hover:bg-surface transition-all duration-300 shadow-lg transform hover:-translate-y-0.5 w-full sm:w-auto"
            >
              Apply as a Vendor
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>

          <div className="pt-4 border-t border-white/10 max-w-md mx-auto">
            <p className="text-white/65 text-xs font-light">
              General onboarding inquiries:{" "}
              <a
                href="mailto:info@sirabaorganic.com?subject=Vendor%20Registration%20%E2%80%93%20Siraba%20Organic"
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

export default VendorBenefits;
