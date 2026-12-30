import React, { useState, useEffect, useCallback } from "react";
import client from "../api/client";
import { Link } from "react-router-dom";
import {
  ShieldCheck,
  FileText,
  Globe,
  CheckCircle,
  ArrowRight,
  Sparkles,
  Microscope,
  Building2,
  Package,
  FileCheck,
  BookOpen,
  ListChecks,
  RefreshCw,
  AlertCircle,
  Info,
  Layers,
  Eye,
} from "lucide-react";
import BgImage1 from "../assets/bgimage1.png";
import JaivikBharatLogo from "../assets/jaivik_bharat.png";
import UsdaOrganicLogo from "../assets/usda_organic.png";
import SEO, { buildBreadcrumbSchema } from "../components/SEO";

const CERTIFICATIONS_WEBPAGE_SCHEMA = {
  "@context": "https://schema.org",
  "@type": "WebPage",
  "@id": "https://www.sirabaorganic.com/certifications#webpage",
  url: "https://www.sirabaorganic.com/certifications",
  name: "Organic Certifications, Verification & Traceability | SIRABA ORGANIC",
  description:
    "Learn how SIRABA ORGANIC approaches recognized organic certification, product verification, batch traceability, and marketplace qualification to support transparent organic sourcing.",
  isPartOf: {
    "@id": "https://www.sirabaorganic.com/#website",
  },
  about: {
    "@id": "https://www.sirabaorganic.com/#organization",
  },
};

const frameworkLayers = [
  {
    step: "Layer 1",
    badge: "CERTIFIED",
    title: "Organic Certification & Scope Review",
    accentBar: "bg-primary",
    badgeStyle: "bg-primary text-surface",
    description:
      "Review of applicable organic certification documentation issued by recognized certification bodies for the relevant product category and market.",
    checks: [
      "Applicable organic certification documentation",
      "Certification validity and covered product scope",
      "Issuing certification body details",
      "Supporting certification and renewal records",
      "Relevant product and category applicability",
    ],
    note: "Applicable certification requirements depend on recognized standards, product category, origin, and target market, and must be confirmed against approved vendor qualification criteria.",
  },
  {
    step: "Layer 2",
    badge: "VERIFIED",
    title: "Product, Laboratory & Traceability Evidence",
    accentBar: "bg-accent",
    badgeStyle: "bg-accent text-primary",
    isHighlighted: true,
    description:
      "Documentary review of product specifications, supporting scientific evidence, sourcing disclosures, and business verification records.",
    checks: [
      "Product specifications and ingredient declarations",
      "Applicable laboratory evidence and test reports",
      "Relevant product safety documentation",
      "Batch and lot identification records",
      "Sourcing information and traceability documentation",
      "Business identity and supporting compliance records",
    ],
    note: "Verification and laboratory testing evidence depend on the applicable product category and risk profile; not every product undergoes every possible laboratory test.",
  },
  {
    step: "Layer 3",
    badge: "QUALIFIED",
    title: "Marketplace-Level Assessment",
    accentBar: "bg-secondary",
    badgeStyle: "bg-secondary text-surface",
    description:
      "Holistic internal assessment conducted by SIRABA ORGANIC to determine vendor and product readiness for marketplace participation.",
    checks: [
      "Review of submitted business documentation",
      "Review of applicable certification and product evidence",
      "Assessment of sourcing and traceability information",
      "Review of labelling, presentation, and marketplace requirements",
      "Final qualification decision based on applicable criteria",
    ],
    note: "Marketplace qualification is distinct from statutory organic certification, does not replace certificates issued by authorized certification bodies, and does not guarantee acceptance.",
  },
];

const recognizedStandards = [
  {
    name: "NPOP (India)",
    subtitle: "National Programme for Organic Production",
    logo: JaivikBharatLogo,
    logoAlt: "Jaivik Bharat / India Organic reference mark",
    description:
      "India's statutory organic certification framework covering organic crop cultivation, wild harvest, processing, and handling scopes where applicable.",
  },
  {
    name: "USDA Organic",
    subtitle: "U.S. Department of Agriculture — NOP",
    logo: UsdaOrganicLogo,
    logoAlt: "USDA Organic reference seal",
    description:
      "Recognized organic standard under the USDA National Organic Program, evaluated where applicable to certified scope or target market.",
  },
  {
    name: "EU Organic",
    subtitle: "European Union Organic Framework",
    logo: null,
    logoAlt: null,
    description:
      "European Union organic production and labelling framework considered where applicable to product origin, certification scope, or intended market.",
  },
  {
    name: "Other Recognized Standards",
    subtitle: "Category & Jurisdiction Dependent",
    logo: null,
    logoAlt: null,
    description:
      "Other recognized national or international organic certification systems evaluated according to regulatory context, equivalence, and product category.",
  },
];

const whyItMattersPillars = [
  {
    icon: ShieldCheck,
    title: "Product Authenticity",
    description:
      "Helps distinguish products supported by recognized organic certification records from unsubstantiated marketing claims.",
  },
  {
    icon: Globe,
    title: "Transparent Sourcing",
    description:
      "Encourages clear visibility into cultivation origins, raw-material suppliers, and organic handling practices.",
  },
  {
    icon: Eye,
    title: "Consumer Confidence",
    description:
      "Provides customers with structured, understandable context on how product credentials and sourcing records are reviewed.",
  },
  {
    icon: FileText,
    title: "Documentation and Accountability",
    description:
      "Establishes traceable documentary records across business identity, certificate validity, and product specifications.",
  },
  {
    icon: Package,
    title: "Product Traceability",
    description:
      "Connects finished product batches and lot identifiers with underlying procurement, processing, and handling records.",
  },
  {
    icon: Layers,
    title: "Responsible Marketplace Participation",
    description:
      "Sets consistent compliance and disclosure expectations for producers, processors, and brands participating on the platform.",
  },
];

const customerTrustTopics = [
  {
    num: "01",
    title: "Why Supporting Certification Documentation Matters",
    description:
      "An organic claim is meaningful when backed by an active certificate and matching product scope issued by an authorized certification body.",
  },
  {
    num: "02",
    title: "Why Product-Level Verification Is Important",
    description:
      "Reviewing specifications, ingredient disclosures, and applicable laboratory reports adds product-specific scrutiny alongside business-level certificates.",
  },
  {
    num: "03",
    title: "Why Traceability Supports Sourcing Transparency",
    description:
      "Batch records and origin documentation help trace how raw materials are sourced, stored, and handled across the supply chain.",
  },
  {
    num: "04",
    title: "Why Marketplace Qualification Is a Separate Review Layer",
    description:
      "Beyond reviewing external certificates, SIRABA ORGANIC evaluates business credentials, documentation completeness, and listing accuracy before marketplace onboarding.",
  },
];

const vendorDocGroups = [
  {
    code: "A",
    title: "Certification Records",
    icon: FileCheck,
    items: [
      "Applicable organic certification",
      "Validity and scope",
      "Issuing body information",
    ],
  },
  {
    code: "B",
    title: "Product Evidence",
    icon: Microscope,
    items: [
      "Product specifications",
      "Ingredients and composition",
      "Applicable laboratory reports",
      "Batch records",
    ],
  },
  {
    code: "C",
    title: "Business Documentation",
    icon: Building2,
    items: [
      "Business registration",
      "PAN and GST details, where applicable",
      "FSSAI details, where applicable",
    ],
  },
  {
    code: "D",
    title: "Traceability Records",
    icon: Globe,
    items: [
      "Farm or producer information",
      "Supplier details",
      "Procurement and sourcing records",
      "Product origin information",
    ],
  },
];

const vendorResourceLinks = [
  {
    title: "Vendor Qualification",
    to: "/vendor-qualification",
    icon: ShieldCheck,
    desc: "Review applicant categories, certification scope factors, and the qualification process.",
    cta: "View Qualification",
  },
  {
    title: "Vendor Onboarding Guide",
    to: "/vendor-onboarding-guide",
    icon: BookOpen,
    desc: "Follow our practical six-step walkthrough for preparing onboarding documentation.",
    cta: "Read Onboarding Guide",
  },
  {
    title: "Vendor Onboarding Checklist",
    to: "/vendor-onboarding-checklist",
    icon: ListChecks,
    desc: "Use our interactive preparation checklist to organize your business and product files.",
    cta: "Open Checklist",
  },
];

const Certification = () => {
  const [certData, setCertData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);

  const fetchCertifications = useCallback(() => {
    setIsLoading(true);
    setLoadError(null);

    client
      .get("/settings/certifications")
      .then((res) => {
        setCertData(res.data);
      })
      .catch((err) => {
        console.error(err);
        setLoadError(
          "Published certification records could not be loaded at this moment."
        );
      })
      .finally(() => {
        setIsLoading(false);
      });
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
    fetchCertifications();
  }, [fetchCertifications]);

  // Normalize any dynamic records returned by /settings/certifications without fabricating credentials
  const dynamicCertList = Array.isArray(certData)
    ? certData
    : Array.isArray(certData?.certifications)
      ? certData.certifications
      : Array.isArray(certData?.cards)
        ? certData.cards
        : [];

  const dynamicCertImages = Array.isArray(certData?.images)
    ? certData.images.filter(Boolean)
    : [];

  const hasDynamicRecords =
    dynamicCertList.length > 0 || dynamicCertImages.length > 0;

  return (
    <div className="w-full pt-20 bg-background text-primary">
      <SEO
        title="Organic Certifications, Verification & Traceability | SIRABA ORGANIC"
        description="Learn how SIRABA ORGANIC approaches recognized organic certification, product verification, batch traceability, and marketplace qualification to support transparent organic sourcing."
        canonicalUrl="/certifications"
        schema={[
          CERTIFICATIONS_WEBPAGE_SCHEMA,
          buildBreadcrumbSchema("/certifications"),
        ]}
      />

      {/* ───────────────── 1. HERO SECTION ───────────────── */}
      <section
        aria-labelledby="cert-hero-heading"
        className="relative min-h-[82vh] py-20 md:py-28 flex items-center justify-center overflow-hidden"
      >
        <div className="absolute inset-0">
          <img
            src={BgImage1}
            alt="Organic farmland representing SIRABA ORGANIC certification and traceability focus"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-primary/45 mix-blend-multiply" />
          <div className="absolute inset-0 bg-gradient-to-t from-primary via-primary/75 to-primary/45" />
        </div>

        <div className="relative z-10 text-center max-w-5xl px-4 sm:px-6 lg:px-8 animate-fade-in-up space-y-6 md:space-y-8">
          <span className="inline-flex items-center gap-2 text-accent text-xs md:text-sm tracking-[0.2em] uppercase font-bold border border-accent/35 px-4 py-2 rounded-full bg-black/20 backdrop-blur-sm">
            <Sparkles size={14} aria-hidden="true" />
            SIRABA ORGANIC · Trust &amp; Verification Architecture
          </span>

          <h1
            id="cert-hero-heading"
            className="font-heading text-3xl sm:text-5xl md:text-6xl text-surface leading-tight font-bold max-w-4xl mx-auto"
          >
            Trust Built Through{" "}
            <span className="italic text-accent">
              Certification, Verification and Transparency
            </span>
          </h1>

          <p className="text-white/90 text-base md:text-xl font-light leading-relaxed max-w-3xl mx-auto">
            At SIRABA ORGANIC, we emphasize authentic organic sourcing,
            supporting documentation, product evidence, and responsible
            marketplace qualification to help build confidence in the products
            presented on our platform.
          </p>

          <div className="inline-block bg-black/25 border border-white/15 backdrop-blur-sm rounded-2xl px-5 sm:px-7 py-4">
            <p className="text-white/65 uppercase tracking-[0.18em] text-[11px] font-bold mb-3">
              Three Distinct Marketplace Review Pillars
            </p>
            <div className="flex flex-col sm:flex-row gap-2.5 sm:gap-3 items-center justify-center">
              <span className="bg-white/10 rounded-lg px-4 py-2 border border-white/15 text-surface text-xs sm:text-sm font-semibold">
                1. Recognized Certification Review
              </span>
              <span className="bg-white/10 rounded-lg px-4 py-2 border border-white/15 text-surface text-xs sm:text-sm font-semibold">
                2. Product &amp; Traceability Evidence
              </span>
              <span className="bg-white/10 rounded-lg px-4 py-2 border border-white/15 text-surface text-xs sm:text-sm font-semibold">
                3. Marketplace Qualification
              </span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-2">
            <Link
              to="/vendor-qualification"
              className="inline-flex items-center justify-center gap-2 bg-accent text-primary font-bold text-xs sm:text-sm tracking-widest uppercase px-8 py-4 hover:bg-surface transition-all duration-300 transform hover:-translate-y-0.5 shadow-lg w-full sm:w-auto"
            >
              Explore Vendor Qualification
              <ArrowRight size={16} aria-hidden="true" />
            </Link>

            <Link
              to="/shop"
              className="inline-flex items-center justify-center gap-2 bg-white/10 backdrop-blur text-surface border border-white/25 font-bold text-xs sm:text-sm tracking-widest uppercase px-8 py-4 hover:bg-surface hover:text-primary transition-all duration-300 transform hover:-translate-y-0.5 shadow-lg w-full sm:w-auto"
            >
              Explore Marketplace Products
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      {/* ───────────────── 2. TRIPLE VERIFICATION FRAMEWORK ───────────────── */}
      <section
        aria-labelledby="cert-framework-heading"
        className="py-20 md:py-28 bg-surface border-b border-secondary/10"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-12 md:mb-14 space-y-4">
            <span className="inline-block text-accent text-xs tracking-[0.2em] uppercase font-bold border border-accent/30 px-4 py-2 rounded-full">
              Three-Layer Review Architecture
            </span>
            <h2
              id="cert-framework-heading"
              className="font-heading text-3xl sm:text-4xl md:text-5xl text-primary leading-tight"
            >
              The SIRABA Triple Verification Framework
            </h2>
            <p className="text-text-secondary text-base md:text-lg font-light leading-relaxed">
              Our marketplace assessment separates external organic
              certification, documentary product verification, and internal
              marketplace qualification into three distinct, complementary
              stages.
            </p>
          </div>

          {/* Three Layer Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            {frameworkLayers.map((layer) => (
              <article
                key={layer.badge}
                className={`rounded-2xl overflow-hidden border shadow-sm hover:shadow-xl transition-shadow duration-300 flex flex-col ${
                  layer.isHighlighted
                    ? "bg-primary text-surface border-primary"
                    : "bg-background text-primary border-secondary/15"
                }`}
              >
                <div className={`h-1.5 w-full ${layer.accentBar}`} />
                <div className="p-7 sm:p-8 space-y-5 flex-1 flex flex-col">
                  <div className="flex items-center justify-between gap-3">
                    <span
                      className={`text-xs font-bold uppercase tracking-[0.2em] ${
                        layer.isHighlighted
                          ? "text-accent"
                          : "text-text-secondary"
                      }`}
                    >
                      {layer.step}
                    </span>
                    <span
                      className={`${layer.badgeStyle} text-xs font-bold uppercase tracking-widest px-3.5 py-1 rounded-full`}
                    >
                      {layer.badge}
                    </span>
                  </div>

                  <h3
                    className={`font-heading text-2xl font-bold leading-snug ${
                      layer.isHighlighted ? "text-surface" : "text-primary"
                    }`}
                  >
                    {layer.title}
                  </h3>

                  <p
                    className={`text-sm leading-relaxed font-light ${
                      layer.isHighlighted
                        ? "text-white/85"
                        : "text-text-secondary"
                    }`}
                  >
                    {layer.description}
                  </p>

                  <div className="space-y-2.5 pt-1">
                    <p
                      className={`text-xs font-bold uppercase tracking-wider ${
                        layer.isHighlighted ? "text-accent" : "text-primary"
                      }`}
                    >
                      Key Review Elements
                    </p>
                    <ul className="space-y-2">
                      {layer.checks.map((check) => (
                        <li
                          key={check}
                          className={`flex items-start gap-2.5 text-sm font-light ${
                            layer.isHighlighted
                              ? "text-white/85"
                              : "text-text-secondary"
                          }`}
                        >
                          <ShieldCheck
                            size={15}
                            aria-hidden="true"
                            className="text-accent flex-shrink-0 mt-0.5"
                          />
                          <span>{check}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div
                    className={`mt-auto pt-4 border-t text-xs font-light leading-relaxed italic ${
                      layer.isHighlighted
                        ? "border-white/15 text-white/75"
                        : "border-secondary/15 text-text-secondary"
                    }`}
                  >
                    {layer.note}
                  </div>
                </div>
              </article>
            ))}
          </div>

          {/* Statutory Authority Clarification Banner */}
          <div className="mt-10 bg-background border border-secondary/20 rounded-2xl p-6 max-w-5xl mx-auto flex items-start gap-3.5">
            <Info
              size={20}
              aria-hidden="true"
              className="text-accent flex-shrink-0 mt-0.5"
            />
            <p className="text-text-secondary text-sm leading-relaxed font-light">
              <strong className="font-semibold text-primary">
                Important Role Distinction:
              </strong>{" "}
              SIRABA ORGANIC is a marketplace platform and is{" "}
              <strong className="font-semibold text-primary">not</strong> a
              statutory organic certification authority. Organic certificates
              are issued independently by recognized certification bodies, while
              SIRABA ORGANIC reviews submitted documentary evidence as part of
              its marketplace qualification process.
            </p>
          </div>
        </div>
      </section>

      {/* ───────────────── 3. CERTIFICATION INFORMATION & DYNAMIC RECORDS ───────────────── */}
      <section
        aria-labelledby="cert-standards-heading"
        className="py-20 md:py-28 bg-background border-b border-secondary/10"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-14">
          <div className="text-center max-w-3xl mx-auto space-y-4">
            <span className="inline-block text-accent text-xs tracking-[0.2em] uppercase font-bold border border-accent/30 px-4 py-2 rounded-full">
              Certification Context
            </span>
            <h2
              id="cert-standards-heading"
              className="font-heading text-3xl sm:text-4xl md:text-5xl text-primary leading-tight"
            >
              Recognized Organic Certification Systems
            </h2>
            <p className="text-text-secondary text-base md:text-lg font-light leading-relaxed">
              Depending on product category, country of origin, certification
              scope, and target market, vendors applying to SIRABA ORGANIC may
              hold certifications under recognized organic frameworks. Applicable
              eligibility criteria are confirmed through our{" "}
              <Link
                to="/vendor-qualification"
                className="text-primary font-medium underline decoration-accent underline-offset-4 hover:text-accent transition-colors"
              >
                Vendor Qualification
              </Link>{" "}
              process.
            </p>
          </div>

          {/* Recognized Standards Context Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {recognizedStandards.map((std) => (
              <div
                key={std.name}
                className="bg-surface border border-secondary/15 rounded-2xl p-6 space-y-4 hover:border-accent/40 hover:shadow-md transition-all duration-300 flex flex-col"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <p className="text-[11px] font-bold uppercase tracking-[0.15em] text-accent">
                      {std.subtitle}
                    </p>
                    <h3 className="font-heading text-xl text-primary font-bold">
                      {std.name}
                    </h3>
                  </div>
                  {std.logo && (
                    <div className="h-11 w-14 flex items-center justify-center bg-background rounded-lg p-1.5 border border-secondary/10 flex-shrink-0">
                      <img
                        src={std.logo}
                        alt={std.logoAlt}
                        className="max-h-full max-w-full object-contain"
                      />
                    </div>
                  )}
                </div>

                <p className="text-text-secondary text-sm font-light leading-relaxed flex-1">
                  {std.description}
                </p>
              </div>
            ))}
          </div>

          {/* Clear 3-Way Distinction Grid */}
          <div className="bg-surface border border-secondary/15 rounded-2xl p-7 md:p-9 space-y-6">
            <div className="max-w-3xl space-y-2">
              <span className="text-accent text-xs font-bold uppercase tracking-[0.2em]">
                Non-Interchangeable Concepts
              </span>
              <h3 className="font-heading text-2xl text-primary font-bold">
                Understanding Standards, Evidence, and Qualification
              </h3>
              <p className="text-text-secondary text-sm font-light leading-relaxed">
                To maintain clarity for both customers and vendors, SIRABA
                ORGANIC treats the following three elements separately:
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <div className="bg-background border border-secondary/15 rounded-xl p-5 space-y-2">
                <p className="text-xs font-bold uppercase tracking-widest text-primary">
                  1. Certification Standards
                </p>
                <p className="text-text-secondary text-sm font-light leading-relaxed">
                  Statutory or accredited organic regulations audited and
                  certified by authorized third-party certification bodies.
                </p>
              </div>
              <div className="bg-background border border-secondary/15 rounded-xl p-5 space-y-2">
                <p className="text-xs font-bold uppercase tracking-widest text-primary">
                  2. Product Verification Evidence
                </p>
                <p className="text-text-secondary text-sm font-light leading-relaxed">
                  Supporting specifications, batch identifiers, sourcing logs,
                  and applicable laboratory reports substantiating product
                  records.
                </p>
              </div>
              <div className="bg-background border border-secondary/15 rounded-xl p-5 space-y-2">
                <p className="text-xs font-bold uppercase tracking-widest text-primary">
                  3. Marketplace Qualification
                </p>
                <p className="text-text-secondary text-sm font-light leading-relaxed">
                  SIRABA ORGANIC&apos;s internal evaluation of vendor documents,
                  compliance readiness, and listing suitability for platform
                  participation.
                </p>
              </div>
            </div>
          </div>

          {/* Dynamic Published Certification Records (/settings/certifications) */}
          <div className="bg-surface border border-secondary/15 rounded-2xl p-7 md:p-9 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-secondary/10">
              <div className="space-y-1">
                <span className="text-accent text-xs font-bold uppercase tracking-[0.2em]">
                  Platform Registry
                </span>
                <h3 className="font-heading text-2xl text-primary font-bold">
                  {certData?.sectionTitle ||
                    certData?.title ||
                    "Published Certification & Compliance Records"}
                </h3>
              </div>
              <span className="self-start sm:self-auto text-xs font-semibold text-text-secondary bg-background border border-secondary/15 px-3 py-1.5 rounded-full">
                Dynamic Platform Feed
              </span>
            </div>

            {isLoading && (
              <div
                role="status"
                aria-live="polite"
                className="py-10 text-center space-y-3"
              >
                <RefreshCw
                  size={22}
                  aria-hidden="true"
                  className="text-accent animate-spin mx-auto"
                />
                <p className="text-text-secondary text-sm font-light">
                  Checking published certification records...
                </p>
              </div>
            )}

            {!isLoading && loadError && (
              <div className="bg-background border border-secondary/20 rounded-xl p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <AlertCircle
                    size={20}
                    aria-hidden="true"
                    className="text-accent flex-shrink-0 mt-0.5"
                  />
                  <div className="space-y-1">
                    <p className="text-primary text-sm font-semibold">
                      {loadError}
                    </p>
                    <p className="text-text-secondary text-xs font-light">
                      Product-specific certification and batch verification
                      details remain available on individual marketplace product
                      listings.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={fetchCertifications}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-primary/25 text-xs font-bold uppercase tracking-wider text-primary hover:border-accent hover:text-accent transition-colors"
                >
                  <RefreshCw size={13} aria-hidden="true" />
                  <span>Retry</span>
                </button>
              </div>
            )}

            {!isLoading && !loadError && hasDynamicRecords && (
              <div className="space-y-6">
                {(certData?.sectionDescription || certData?.description) && (
                  <p className="text-text-secondary text-sm leading-relaxed font-light">
                    {certData.sectionDescription || certData.description}
                  </p>
                )}

                {dynamicCertList.length > 0 && (
                  <ul className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {dynamicCertList.map((item, idx) => {
                      const label =
                        typeof item === "string"
                          ? item
                          : item?.title || item?.name || item?.type;
                      const detail =
                        typeof item === "object" ? item?.description : null;

                      if (!label) return null;

                      return (
                        <li
                          key={`${label}-${idx}`}
                          className="bg-background border border-secondary/15 rounded-xl p-5 flex items-start gap-3.5"
                        >
                          <CheckCircle
                            size={18}
                            aria-hidden="true"
                            className="text-accent flex-shrink-0 mt-0.5"
                          />
                          <div className="space-y-1">
                            <p className="font-heading font-bold text-primary text-base">
                              {label}
                            </p>
                            {detail && (
                              <p className="text-text-secondary text-sm font-light leading-relaxed">
                                {detail}
                              </p>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}

                {dynamicCertImages.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 pt-2">
                    {dynamicCertImages.map((imgUrl, idx) => (
                      <div
                        key={`${imgUrl}-${idx}`}
                        className="bg-background border border-secondary/15 rounded-xl p-4 flex items-center justify-center"
                      >
                        <img
                          src={imgUrl}
                          alt={`Published certification record ${idx + 1}`}
                          className="max-h-56 w-auto object-contain rounded"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {!isLoading && !loadError && !hasDynamicRecords && (
              <div className="bg-background border border-secondary/15 rounded-xl p-6 flex items-start gap-3.5">
                <FileText
                  size={20}
                  aria-hidden="true"
                  className="text-accent flex-shrink-0 mt-0.5"
                />
                <div className="space-y-1.5">
                  <p className="text-primary text-sm font-semibold">
                    Vendor-Held Certification Records Are Displayed at the
                    Listing Level
                  </p>
                  <p className="text-text-secondary text-xs sm:text-sm font-light leading-relaxed">
                    Organic certificates and compliance documents on SIRABA
                    ORGANIC are held and submitted by individual participating
                    vendors rather than fabricated as generic sample
                    credentials. Explore individual{" "}
                    <Link
                      to="/shop"
                      className="text-primary font-medium underline decoration-accent underline-offset-4 hover:text-accent transition-colors"
                    >
                      marketplace products
                    </Link>{" "}
                    to view verified product-specific details as published.
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* ───────────────── 4. WHY CERTIFICATION AND VERIFICATION MATTER ───────────────── */}
      <section
        aria-labelledby="cert-why-matters-heading"
        className="py-20 md:py-28 bg-surface border-b border-secondary/10"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-14 space-y-4">
            <span className="inline-block text-accent text-xs tracking-[0.2em] uppercase font-bold border border-accent/30 px-4 py-2 rounded-full">
              Purpose &amp; Accountability
            </span>
            <h2
              id="cert-why-matters-heading"
              className="font-heading text-3xl sm:text-4xl md:text-5xl text-primary leading-tight"
            >
              Why Certification and Verification Matter
            </h2>
            <p className="text-text-secondary text-base md:text-lg font-light leading-relaxed">
              Structured documentation and verification practices serve both
              conscientious producers and informed customers across the organic
              supply chain.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {whyItMattersPillars.map((pillar) => {
              const PillarIcon = pillar.icon;
              return (
                <div
                  key={pillar.title}
                  className="bg-background border border-secondary/15 rounded-2xl p-7 space-y-4 hover:shadow-md hover:border-accent/40 transition-all duration-300 flex flex-col"
                >
                  <div className="w-11 h-11 rounded-xl bg-primary/10 border border-primary/15 text-primary flex items-center justify-center">
                    <PillarIcon size={20} aria-hidden="true" />
                  </div>
                  <h3 className="font-heading text-xl text-primary font-bold">
                    {pillar.title}
                  </h3>
                  <p className="text-text-secondary text-sm leading-relaxed font-light flex-1">
                    {pillar.description}
                  </p>
                </div>
              );
            })}
          </div>

          <div className="mt-10 bg-background border-l-4 border-accent rounded-r-xl p-5 md:p-6 max-w-4xl mx-auto">
            <p className="text-text-secondary text-xs sm:text-sm font-light leading-relaxed">
              <strong className="font-semibold text-primary">
                Measured Perspective:
              </strong>{" "}
              Recognized organic certification and documentary verification help
              establish compliance accountability and sourcing transparency;
              however, certification alone does not constitute an absolute
              guarantee of product quality, safety, or the complete absence of
              all contaminants.
            </p>
          </div>
        </div>
      </section>

      {/* ───────────────── 5. CUSTOMER-FACING TRUST MESSAGING ───────────────── */}
      <section
        aria-labelledby="cert-customer-trust-heading"
        className="py-20 md:py-28 bg-primary text-surface border-b border-accent/15"
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-14 space-y-4">
            <span className="inline-block text-accent text-xs tracking-[0.2em] uppercase font-bold border border-accent/30 px-4 py-2 rounded-full bg-black/15">
              For Customers
            </span>
            <h2
              id="cert-customer-trust-heading"
              className="font-heading text-3xl sm:text-4xl md:text-5xl text-surface leading-tight"
            >
              How SIRABA Approaches Organic Authenticity
            </h2>
            <p className="text-white/80 text-base md:text-lg font-light leading-relaxed">
              A clear explanation of what our verification process means when
              you explore products on our platform.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {customerTrustTopics.map((topic) => (
              <div
                key={topic.num}
                className="bg-white/5 border border-white/15 rounded-2xl p-7 space-y-3 hover:bg-white/10 transition-colors"
              >
                <span className="text-xs font-bold uppercase tracking-[0.2em] text-accent">
                  Principle {topic.num}
                </span>
                <h3 className="font-heading text-xl text-surface font-bold leading-snug">
                  {topic.title}
                </h3>
                <p className="text-white/80 text-sm md:text-base font-light leading-relaxed">
                  {topic.description}
                </p>
              </div>
            ))}
          </div>

          <p className="text-center text-white/65 text-xs sm:text-sm font-light mt-10 max-w-3xl mx-auto leading-relaxed">
            Specific certifications, laboratory reports, and origin disclosures
            apply according to each individual product record and vendor scope.
            Always refer to individual product pages for product-specific
            credential details.
          </p>
        </div>
      </section>

      {/* ───────────────── 6. VENDOR DOCUMENTATION OVERVIEW ───────────────── */}
      <section
        aria-labelledby="cert-vendor-docs-heading"
        className="py-20 md:py-28 bg-background border-b border-secondary/10"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-14">
          <div className="text-center max-w-3xl mx-auto space-y-4">
            <span className="inline-block text-accent text-xs tracking-[0.2em] uppercase font-bold border border-accent/30 px-4 py-2 rounded-full">
              For Prospective Vendors
            </span>
            <h2
              id="cert-vendor-docs-heading"
              className="font-heading text-3xl sm:text-4xl md:text-5xl text-primary leading-tight"
            >
              Vendor Documentation Overview
            </h2>
            <p className="text-text-secondary text-base md:text-lg font-light leading-relaxed">
              Vendors applying to join SIRABA ORGANIC organize supporting
              records across four foundational categories. Exact documentation
              requirements depend on business type, product category, and
              applicable qualification criteria.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {vendorDocGroups.map((group) => {
              const GroupIcon = group.icon;
              return (
                <div
                  key={group.code}
                  className="bg-surface border border-secondary/15 rounded-2xl p-6 space-y-4 hover:shadow-md hover:border-accent/40 transition-all duration-300 flex flex-col"
                >
                  <div className="flex items-center justify-between">
                    <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/15 text-primary flex items-center justify-center">
                      <GroupIcon size={19} aria-hidden="true" />
                    </div>
                    <span className="text-xs font-bold uppercase tracking-[0.18em] text-accent">
                      Group {group.code}
                    </span>
                  </div>

                  <h3 className="font-heading text-xl text-primary font-bold">
                    {group.code}. {group.title}
                  </h3>

                  <ul className="space-y-2 flex-1">
                    {group.items.map((item) => (
                      <li
                        key={item}
                        className="flex items-start gap-2 text-sm text-text-secondary font-light"
                      >
                        <CheckCircle
                          size={14}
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
          </div>

          {/* Vendor Onboarding Resource Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-2">
            {vendorResourceLinks.map((res) => {
              const ResIcon = res.icon;
              return (
                <Link
                  key={res.to}
                  to={res.to}
                  className="group bg-surface border border-secondary/15 rounded-2xl p-6 flex flex-col justify-between space-y-5 hover:shadow-lg hover:border-accent/50 hover:-translate-y-0.5 transition-all duration-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <div className="space-y-3">
                    <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/15 text-primary flex items-center justify-center group-hover:bg-primary group-hover:text-accent transition-colors duration-300">
                      <ResIcon size={18} aria-hidden="true" />
                    </div>
                    <h3 className="font-heading text-lg text-primary font-bold group-hover:text-accent transition-colors">
                      {res.title}
                    </h3>
                    <p className="text-text-secondary text-sm font-light leading-relaxed">
                      {res.desc}
                    </p>
                  </div>

                  <span className="inline-flex items-center gap-1.5 text-primary font-bold text-xs uppercase tracking-widest group-hover:text-accent transition-colors pt-3 border-t border-secondary/10">
                    <span>{res.cta}</span>
                    <ArrowRight
                      size={13}
                      aria-hidden="true"
                      className="transition-transform duration-200 group-hover:translate-x-1"
                    />
                  </span>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* ───────────────── 7. FINAL CTA SECTION ───────────────── */}
      <section
        aria-labelledby="cert-final-cta-heading"
        className="py-20 md:py-28 bg-primary text-surface relative overflow-hidden"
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
          <span className="text-accent text-xs md:text-sm tracking-[0.2em] uppercase font-bold">
            Certified · Verified · Qualified
          </span>

          <h2
            id="cert-final-cta-heading"
            className="font-heading text-3xl sm:text-4xl md:text-5xl leading-tight font-bold"
          >
            Want to Bring Your Organic Products to SIRABA?
          </h2>

          <p className="text-base md:text-xl font-light text-white/85 leading-relaxed max-w-2xl mx-auto">
            Review our vendor qualification requirements, organize your
            supporting certification and traceability documentation, and start
            your application.
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-2">
            <Link
              to="/vendor-qualification"
              className="inline-flex items-center justify-center gap-2 w-full sm:w-auto bg-accent text-primary px-9 py-4 font-bold text-xs sm:text-sm uppercase tracking-widest hover:bg-surface transition-all duration-300 shadow-lg transform hover:-translate-y-0.5"
            >
              Explore Vendor Qualification
              <ArrowRight size={16} aria-hidden="true" />
            </Link>

            <Link
              to="/vendor/intro"
              className="inline-flex items-center justify-center gap-2 w-full sm:w-auto bg-transparent border border-accent text-surface px-9 py-4 font-bold text-xs sm:text-sm uppercase tracking-widest hover:bg-accent hover:text-primary transition-all duration-300 shadow-lg transform hover:-translate-y-0.5"
            >
              Start Vendor Registration
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>

          <div className="pt-4 border-t border-white/10 max-w-md mx-auto">
            <Link
              to="/shop"
              className="inline-flex items-center gap-1.5 text-white/75 hover:text-accent text-xs uppercase tracking-widest font-semibold transition-colors"
            >
              <span>Shopping as a customer? Explore Products</span>
              <ArrowRight size={13} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
};

export default Certification;
