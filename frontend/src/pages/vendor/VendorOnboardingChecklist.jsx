import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Building2,
  ShieldCheck,
  Package,
  ClipboardCheck,
  Landmark,
  Truck,
  Mail,
  CheckCircle,
  ArrowRight,
  Sparkles,
  Microscope,
  FileCheck,
  BookOpen,
  Award,
  HelpCircle,
  RotateCcw,
  Info,
  Scale,
} from "lucide-react";
import SEO, { buildBreadcrumbSchema } from "../../components/SEO";

const VENDOR_CHECKLIST_WEBPAGE_SCHEMA = {
  "@context": "https://schema.org",
  "@type": "WebPage",
  "@id": "https://www.sirabaorganic.com/vendor-onboarding-checklist#webpage",
  url: "https://www.sirabaorganic.com/vendor-onboarding-checklist",
  name: "Vendor Onboarding Checklist | Document Preparation | SIRABA ORGANIC",
  description:
    "Interactive vendor onboarding checklist for SIRABA ORGANIC: organize vendor documentation, applicable organic certification records, laboratory reports, and traceability evidence before applying.",
  isPartOf: {
    "@id": "https://www.sirabaorganic.com/#website",
  },
  about: {
    "@id": "https://www.sirabaorganic.com/#organization",
  },
};

const TAG_TYPES = {
  APPLICABLE: "Applicable Requirement",
  CONDITIONAL: "Conditional Requirement",
  OPTIONAL: "Optional Credential",
};

const TAG_STYLES = {
  [TAG_TYPES.APPLICABLE]:
    "bg-primary/10 text-primary border border-primary/20",
  [TAG_TYPES.CONDITIONAL]:
    "bg-accent/15 text-primary border border-accent/35",
  [TAG_TYPES.OPTIONAL]:
    "bg-secondary/15 text-primary border border-secondary/30",
};

const checklistCategories = [
  {
    id: "cat-a",
    code: "A",
    icon: ShieldCheck,
    title: "Organic Certification Requirements",
    guidance:
      "Confirm which recognized organic certification frameworks apply to your product category, origin, and target market. SIRABA ORGANIC does not issue statutory organic certifications.",
    learnMore: {
      label: "Review Vendor Qualification Criteria",
      to: "/vendor-qualification",
    },
    items: [
      {
        id: "a-1",
        label: "Applicable organic certification documentation",
        tag: TAG_TYPES.APPLICABLE,
        hint: "Confirm applicable recognized organic certification requirements for your product category and target market.",
      },
      {
        id: "a-2",
        label: "Certificate validity confirmed",
        tag: TAG_TYPES.APPLICABLE,
        hint: "Verify that your organic certificate is currently active and within its valid operating period.",
      },
      {
        id: "a-3",
        label: "Certification scope and covered products",
        tag: TAG_TYPES.APPLICABLE,
        hint: "Ensure your scope certificate explicitly lists the products, crops, or processing activities you plan to submit.",
      },
      {
        id: "a-4",
        label: "Issuing certification body details",
        tag: TAG_TYPES.APPLICABLE,
        hint: "Check that the recognized certification body's name, accreditation reference, and certificate number are legible.",
      },
      {
        id: "a-5",
        label: "Supporting certification records",
        tag: TAG_TYPES.CONDITIONAL,
        hint: "Prepare transaction, conversion, or equivalence documents where applicable to your sourcing or market scope.",
      },
      {
        id: "a-6",
        label: "Relevant renewal or validity continuity information",
        tag: TAG_TYPES.CONDITIONAL,
        hint: "Keep renewal submission proof ready if your current certificate is approaching its scheduled renewal window.",
      },
    ],
  },
  {
    id: "cat-b",
    code: "B",
    icon: Microscope,
    title: "Product and Laboratory Compliance",
    guidance:
      "Analytical and laboratory report expectations vary by product category, formulation, and applicable compliance standards; not every test applies universally to all products.",
    items: [
      {
        id: "b-1",
        label: "Product specifications",
        tag: TAG_TYPES.APPLICABLE,
        hint: "Technical specification sheets detailing grade, physical form, quality parameters, and product standards.",
      },
      {
        id: "b-2",
        label: "Ingredients and composition",
        tag: TAG_TYPES.APPLICABLE,
        hint: "Complete ingredient list and composition breakdown (essential for multi-ingredient or formulated products).",
      },
      {
        id: "b-3",
        label: "Applicable laboratory test reports",
        tag: TAG_TYPES.CONDITIONAL,
        hint: "Certificates of Analysis (CoAs) or accredited laboratory reports relevant to your product category.",
      },
      {
        id: "b-4",
        label: "Pesticide residue reports, where applicable",
        tag: TAG_TYPES.CONDITIONAL,
        hint: "Analytical residue screening reports where applicable to your agricultural or processed organic category.",
      },
      {
        id: "b-5",
        label: "Heavy-metal reports, where applicable",
        tag: TAG_TYPES.CONDITIONAL,
        hint: "Heavy-metal or contaminant test documentation where relevant to product type and safety standards.",
      },
      {
        id: "b-6",
        label: "Product quality documentation",
        tag: TAG_TYPES.APPLICABLE,
        hint: "Supporting quality-control records establishing batch consistency and purity benchmarks.",
      },
      {
        id: "b-7",
        label: "Batch and lot identification records",
        tag: TAG_TYPES.APPLICABLE,
        hint: "Documented batch/lot numbering system linking finished units to production and testing records.",
      },
      {
        id: "b-8",
        label: "Relevant product safety evidence",
        tag: TAG_TYPES.CONDITIONAL,
        hint: "Moisture, microbiological, or shelf-stability safety documentation where applicable to the food category.",
      },
    ],
  },
  {
    id: "cat-c",
    code: "C",
    icon: Building2,
    title: "Business Documentation",
    guidance:
      "Organize legal identity and statutory licensing records matching your entity type. Ensure business names are consistent across all documents.",
    items: [
      {
        id: "c-1",
        label: "PAN details",
        tag: TAG_TYPES.APPLICABLE,
        hint: "Legible copy of PAN or applicable tax identification for the business entity or proprietor.",
      },
      {
        id: "c-2",
        label: "Business registration or entity proof",
        tag: TAG_TYPES.APPLICABLE,
        hint: "Incorporation certificate, partnership deed, FPO/cooperative registration, or proprietorship proof.",
      },
      {
        id: "c-3",
        label: "GST registration, where applicable",
        tag: TAG_TYPES.CONDITIONAL,
        hint: "Valid GST registration certificate where applicable under statutory tax regulations.",
      },
      {
        id: "c-4",
        label: "FSSAI licence or registration, where applicable",
        tag: TAG_TYPES.CONDITIONAL,
        hint: "Active FSSAI licence or registration where applicable to your food product category and business operations.",
      },
      {
        id: "c-5",
        label: "Business address proof",
        tag: TAG_TYPES.APPLICABLE,
        hint: "Verifiable proof of registered office or primary operational premises.",
      },
      {
        id: "c-6",
        label: "Authorized signatory details",
        tag: TAG_TYPES.APPLICABLE,
        hint: "Identity and authorization proof for the representative submitting the vendor application.",
      },
      {
        id: "c-7",
        label: "Relevant business contact information",
        tag: TAG_TYPES.APPLICABLE,
        hint: "Active official email address, phone number, and primary coordination contact details.",
      },
    ],
  },
  {
    id: "cat-d",
    code: "D",
    icon: Landmark,
    title: "Banking and Payout Verification",
    guidance:
      "Preparation checklist only — no banking details are collected on this page. Actual bank verification documents are submitted securely during the official onboarding workflow.",
    items: [
      {
        id: "d-1",
        label: "Bank account details",
        tag: TAG_TYPES.APPLICABLE,
        hint: "Have your designated business bank account number, bank name, branch, and IFSC code ready for portal entry.",
      },
      {
        id: "d-2",
        label: "Account holder name",
        tag: TAG_TYPES.APPLICABLE,
        hint: "Confirm that the registered account holder name aligns with your verified legal business entity.",
      },
      {
        id: "d-3",
        label:
          "Cancelled cheque or equivalent bank verification evidence, where applicable",
        tag: TAG_TYPES.CONDITIONAL,
        hint: "Clear scan of a pre-printed cancelled cheque or accepted bank verification letter/statement.",
      },
      {
        id: "d-4",
        label: "Supporting banking documentation",
        tag: TAG_TYPES.CONDITIONAL,
        hint: "Supplementary bank confirmation records if your brand/trade name differs from your legal entity name.",
      },
      {
        id: "d-5",
        label: "Authorized account holder information",
        tag: TAG_TYPES.APPLICABLE,
        hint: "Information for the authorized account signatory associated with the settlement bank account.",
      },
    ],
  },
  {
    id: "cat-e",
    code: "E",
    icon: Package,
    title: "Product and Packaging Readiness",
    guidance:
      "Prepare accurate listing content, label visuals, and packaging specifications that match the physical products you intend to list.",
    items: [
      {
        id: "e-1",
        label: "Accurate product names",
        tag: TAG_TYPES.APPLICABLE,
        hint: "Clear, factual product titles aligned with certified product scope.",
      },
      {
        id: "e-2",
        label: "Product descriptions",
        tag: TAG_TYPES.APPLICABLE,
        hint: "Honest, specification-backed product descriptions free of unsupported claims.",
      },
      {
        id: "e-3",
        label: "Product images",
        tag: TAG_TYPES.APPLICABLE,
        hint: "Clear photographs depicting actual packaged units and product appearance.",
      },
      {
        id: "e-4",
        label: "Ingredients and product specifications",
        tag: TAG_TYPES.APPLICABLE,
        hint: "Net weight/volume, grade, and ingredient disclosures ready for product catalogue entry.",
      },
      {
        id: "e-5",
        label: "Product labels and declarations",
        tag: TAG_TYPES.APPLICABLE,
        hint: "Readable front-and-back label images showing applicable statutory and organic declarations.",
      },
      {
        id: "e-6",
        label: "Packaging material information",
        tag: TAG_TYPES.APPLICABLE,
        hint: "Details confirming food-contact suitability and protective primary/secondary packaging.",
      },
      {
        id: "e-7",
        label: "Storage instructions",
        tag: TAG_TYPES.APPLICABLE,
        hint: "Recommended customer and warehouse storage conditions to maintain product quality.",
      },
      {
        id: "e-8",
        label: "Shelf-life information",
        tag: TAG_TYPES.APPLICABLE,
        hint: "Defined shelf-life period and best-before/expiry marking format.",
      },
      {
        id: "e-9",
        label: "Batch or lot identification, where applicable",
        tag: TAG_TYPES.CONDITIONAL,
        hint: "Visible batch or lot code format printed on retail or bulk packaging, where applicable.",
      },
    ],
  },
  {
    id: "cat-f",
    code: "F",
    icon: Truck,
    title: "Sourcing and Traceability",
    guidance:
      "Document origin and chain-of-custody practices demonstrating how organic integrity is maintained from raw material source to finished batch.",
    items: [
      {
        id: "f-1",
        label: "Farm or producer information",
        tag: TAG_TYPES.APPLICABLE,
        hint: "Details of cultivating farms, estates, cooperatives, or primary organic grower groups.",
      },
      {
        id: "f-2",
        label: "Supplier details",
        tag: TAG_TYPES.CONDITIONAL,
        hint: "Certified upstream raw-material or ingredient supplier details, where inputs are sourced externally.",
      },
      {
        id: "f-3",
        label: "Procurement records",
        tag: TAG_TYPES.CONDITIONAL,
        hint: "Raw-material purchase invoices or intake logs supporting certified supply-chain custody, where applicable.",
      },
      {
        id: "f-4",
        label: "Product origin information",
        tag: TAG_TYPES.APPLICABLE,
        hint: "Verifiable geographic origin or cultivating region for primary ingredients.",
      },
      {
        id: "f-5",
        label: "Sourcing documentation",
        tag: TAG_TYPES.APPLICABLE,
        hint: "Supporting records confirming responsible, authentic organic raw-material sourcing.",
      },
      {
        id: "f-6",
        label: "Storage and handling records",
        tag: TAG_TYPES.APPLICABLE,
        hint: "Procedures ensuring hygienic storage and segregation from non-organic materials.",
      },
      {
        id: "f-7",
        label: "Transportation information, where relevant",
        tag: TAG_TYPES.CONDITIONAL,
        hint: "Transit handling and custody records where relevant to bulk or multi-stage supply chains.",
      },
      {
        id: "f-8",
        label: "Batch-level traceability evidence",
        tag: TAG_TYPES.APPLICABLE,
        hint: "Records connecting finished product batches back to raw-material lots and processing logs.",
      },
    ],
  },
  {
    id: "cat-g",
    code: "G",
    icon: Scale,
    title: "Marketplace Compliance",
    guidance:
      "Review applicable marketplace policies before applying. Checking an item here records your personal preparation only and does not constitute formal legal execution; official agreement acceptance takes place during the approved onboarding process.",
    items: [
      {
        id: "g-1",
        label: "Review of Vendor Verification Policy",
        tag: TAG_TYPES.APPLICABLE,
        hint: "Understand documentary verification, batch traceability, and compliance audit expectations.",
        link: {
          label: "Read Vendor Verification Policy",
          to: "/vendor-verification-policies",
        },
      },
      {
        id: "g-2",
        label: "Review of Vendor Terms & Conditions",
        tag: TAG_TYPES.APPLICABLE,
        hint: "Familiarize yourself with marketplace governance rules and vendor responsibilities.",
        link: {
          label: "Read Vendor Terms & Conditions",
          to: "/vendor-terms-and-conditions",
        },
      },
      {
        id: "g-3",
        label: "Review of applicable marketplace requirements",
        tag: TAG_TYPES.APPLICABLE,
        hint: "Confirm alignment with SIRABA ORGANIC's selective qualification and product standards.",
        link: {
          label: "View Vendor Qualification Guide",
          to: "/vendor-qualification",
        },
      },
      {
        id: "g-4",
        label: "Product authenticity documentation readiness",
        tag: TAG_TYPES.APPLICABLE,
        hint: "Ensure every organic, origin, and quality representation can be substantiated with accurate records.",
      },
      {
        id: "g-5",
        label: "Cooperation with applicable verification checks",
        tag: TAG_TYPES.APPLICABLE,
        hint: "Preparedness to respond to documentary clarifications or periodic compliance re-verification requests.",
      },
      {
        id: "g-6",
        label: "Relevant business and product declarations",
        tag: TAG_TYPES.CONDITIONAL,
        hint: "Readiness to provide applicable authenticity or compliance declarations requested during onboarding.",
      },
    ],
  },
  {
    id: "cat-h",
    code: "H",
    icon: Award,
    title: "Optional Certifications and Additional Credentials",
    guidance:
      "These supplementary credentials are optional or category-dependent and are NOT universally mandatory. Holding optional certifications does not guarantee qualification or confer automatic preferential approval.",
    isOptionalSection: true,
    items: [
      {
        id: "h-1",
        label: "ISO 22000 food safety certification",
        tag: TAG_TYPES.OPTIONAL,
        hint: "Optional food-safety management certification, if held by your processing or packaging facility.",
      },
      {
        id: "h-2",
        label: "HACCP certification",
        tag: TAG_TYPES.OPTIONAL,
        hint: "Optional Hazard Analysis and Critical Control Points documentation, if available.",
      },
      {
        id: "h-3",
        label: "Fair Trade certifications",
        tag: TAG_TYPES.OPTIONAL,
        hint: "Optional ethical trade or producer-welfare credentials, if applicable to your supply chain.",
      },
      {
        id: "h-4",
        label: "Export-related documentation",
        tag: TAG_TYPES.OPTIONAL,
        hint: "Optional or export-dependent credentials (such as IEC or export compliance records) where relevant.",
      },
      {
        id: "h-5",
        label: "Sustainability or regenerative agriculture credentials",
        tag: TAG_TYPES.OPTIONAL,
        hint: "Optional verified soil-health, biodiversity, or regenerative farming documentation, if available.",
      },
    ],
  },
];

const allChecklistItemIds = checklistCategories.flatMap((category) =>
  category.items.map((item) => item.id)
);

const relatedResources = [
  {
    title: "Vendor Qualification",
    to: "/vendor-qualification",
    icon: FileCheck,
    desc: "Understand eligible applicant categories, certification scope factors, and the Triple Verification Framework.",
    cta: "View Qualification",
  },
  {
    title: "Vendor Onboarding Guide",
    to: "/vendor-onboarding-guide",
    icon: BookOpen,
    desc: "Follow our six-step practical walkthrough covering document preparation and onboarding stages.",
    cta: "Read Guide",
  },
  {
    title: "Vendor Benefits",
    to: "/vendor-benefits",
    icon: Award,
    desc: "Explore how SIRABA ORGANIC supports authentic organic producers, processors, and certified brands.",
    cta: "Explore Benefits",
  },
  {
    title: "Vendor FAQ",
    to: "/vendor-faq",
    icon: HelpCircle,
    desc: "Find 30 categorized answers covering qualification, commercials, logistics, and marketplace policies.",
    cta: "Browse Vendor FAQs",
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
          id="siraba-wm-voc"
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
      <rect width="100%" height="100%" fill="url(#siraba-wm-voc)" />
    </svg>
  </div>
);

const ChecklistCategoryCard = ({ category, checkedItems, onToggleItem }) => {
  const CategoryIcon = category.icon;
  const total = category.items.length;
  const doneCount = category.items.filter((item) =>
    Boolean(checkedItems[item.id])
  ).length;
  const categoryPercentage =
    total > 0 ? Math.round((doneCount / total) * 100) : 0;
  const allDone = total > 0 && doneCount === total;
  const headingId = `heading-${category.id}`;

  return (
    <section
      id={category.id}
      aria-labelledby={headingId}
      className={`scroll-mt-28 bg-surface rounded-2xl border overflow-hidden shadow-sm transition-shadow duration-200 hover:shadow-md ${
        category.isOptionalSection
          ? "border-secondary/25"
          : "border-secondary/15"
      }`}
    >
      {/* Category Header */}
      <div className="px-5 sm:px-7 py-5 bg-background/60 border-b border-secondary/10 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div
              className={`w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0 ${
                category.isOptionalSection
                  ? "bg-secondary/15 text-primary border border-secondary/30"
                  : "bg-primary text-accent"
              }`}
            >
              <CategoryIcon size={20} aria-hidden="true" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-[0.2em] text-accent">
                  Category {category.code}
                </span>
                {category.isOptionalSection && (
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-secondary/15 text-primary border border-secondary/30">
                    Optional / Category-Dependent
                  </span>
                )}
              </div>
              <h2
                id={headingId}
                className="font-heading font-bold text-primary text-xl sm:text-2xl leading-snug"
              >
                {category.title}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <span
              className={`text-xs font-bold px-3.5 py-1.5 rounded-full border ${
                allDone
                  ? "bg-primary text-accent border-primary"
                  : "bg-surface text-primary border-secondary/20"
              }`}
            >
              {doneCount} / {total} ({categoryPercentage}%)
            </span>
          </div>
        </div>

        <p className="text-text-secondary text-xs sm:text-sm font-light leading-relaxed">
          {category.guidance}
        </p>

        {category.learnMore && (
          <div>
            <Link
              to={category.learnMore.to}
              className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-primary hover:text-accent transition-colors"
            >
              <span>{category.learnMore.label}</span>
              <ArrowRight size={13} aria-hidden="true" />
            </Link>
          </div>
        )}
      </div>

      {/* Category Progress Bar */}
      <div
        className="h-1.5 bg-secondary/10"
        role="progressbar"
        aria-label={`${category.title} completion progress`}
        aria-valuenow={categoryPercentage}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className={`h-1.5 transition-all duration-300 ${
            allDone ? "bg-primary" : "bg-accent"
          }`}
          style={{ width: `${categoryPercentage}%` }}
        />
      </div>

      {/* Checklist Items */}
      <ul className="p-5 sm:p-7 space-y-3">
        {category.items.map((item) => {
          const isChecked = Boolean(checkedItems[item.id]);
          const inputId = `chk-${item.id}`;

          return (
            <li
              key={item.id}
              className={`rounded-xl border transition-all duration-200 ${
                isChecked
                  ? "bg-primary/[0.04] border-primary/25"
                  : "bg-background/50 border-secondary/15 hover:border-accent/45"
              }`}
            >
              <div className="p-4">
                <label
                  htmlFor={inputId}
                  className="flex items-start gap-3.5 cursor-pointer select-none group"
                >
                  <input
                    id={inputId}
                    type="checkbox"
                    checked={isChecked}
                    onChange={() => onToggleItem(item.id)}
                    className="sr-only peer"
                  />

                  {/* Accessible Visual Checkbox */}
                  <span
                    aria-hidden="true"
                    className={`mt-0.5 w-6 h-6 rounded-md flex-shrink-0 border-2 flex items-center justify-center transition-all peer-focus-visible:ring-2 peer-focus-visible:ring-accent peer-focus-visible:ring-offset-2 ${
                      isChecked
                        ? "bg-primary border-primary text-accent"
                        : "bg-surface border-secondary/35 group-hover:border-accent"
                    }`}
                  >
                    {isChecked && (
                      <svg
                        width="12"
                        height="10"
                        viewBox="0 0 12 10"
                        fill="none"
                      >
                        <path
                          d="M1.5 5L4.5 8L10.5 1.5"
                          stroke="currentColor"
                          strokeWidth="2.2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    )}
                  </span>

                  <span className="flex-1 space-y-1.5">
                    <span className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`text-sm sm:text-base font-medium leading-snug transition-colors ${
                          isChecked
                            ? "line-through text-text-secondary"
                            : "text-primary group-hover:text-primary"
                        }`}
                      >
                        {item.label}
                      </span>

                      <span
                        className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full whitespace-nowrap ${
                          TAG_STYLES[item.tag]
                        }`}
                      >
                        {item.tag}
                      </span>
                    </span>

                    {item.hint && (
                      <span className="block text-xs sm:text-sm text-text-secondary font-light leading-relaxed">
                        {item.hint}
                      </span>
                    )}
                  </span>
                </label>

                {item.link && (
                  <div className="pl-9.5 pt-2.5">
                    <Link
                      to={item.link.to}
                      className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-primary underline decoration-accent underline-offset-4 hover:text-accent transition-colors"
                    >
                      <span>{item.link.label}</span>
                      <ArrowRight size={12} aria-hidden="true" />
                    </Link>
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
};

const VendorOnboardingChecklist = () => {
  const [checkedItems, setCheckedItems] = useState({});

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const handleToggleItem = (itemId) => {
    setCheckedItems((prev) => ({
      ...prev,
      [itemId]: !prev[itemId],
    }));
  };

  const handleResetChecklist = () => {
    setCheckedItems({});
  };

  const totalItems = allChecklistItemIds.length;
  const completedItems = allChecklistItemIds.filter((id) =>
    Boolean(checkedItems[id])
  ).length;
  const remainingItems = totalItems - completedItems;
  const overallPercentage =
    totalItems > 0 ? Math.round((completedItems / totalItems) * 100) : 0;

  return (
    <div className="w-full pt-20 bg-background text-primary min-h-screen relative">
      <SEO
        title="Vendor Onboarding Checklist | Document Preparation | SIRABA ORGANIC"
        description="Interactive vendor onboarding checklist for SIRABA ORGANIC: organize vendor documentation, applicable organic certification records, laboratory reports, and traceability evidence before applying."
        canonicalUrl="/vendor-onboarding-checklist"
        schema={[
          VENDOR_CHECKLIST_WEBPAGE_SCHEMA,
          buildBreadcrumbSchema("/vendor-onboarding-checklist"),
        ]}
      />
      <WatermarkBg />

      {/* ───────────────── 1. HERO SECTION ───────────────── */}
      <section
        aria-labelledby="voc-hero-heading"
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
            SIRABA ORGANIC · Interactive Preparation Tool
          </span>

          <h1
            id="voc-hero-heading"
            className="font-heading text-3xl sm:text-4xl md:text-5xl lg:text-6xl text-surface font-bold leading-tight max-w-4xl mx-auto"
          >
            Your SIRABA Vendor{" "}
            <span className="italic text-accent">Onboarding Checklist</span>
          </h1>

          <p className="text-white/85 text-base md:text-xl font-light leading-relaxed max-w-3xl mx-auto">
            Prepare your business documents, organic certification records,
            product information, and traceability evidence before starting your
            vendor application.
          </p>

          <div className="max-w-2xl mx-auto bg-black/25 border border-white/15 rounded-xl px-5 py-3.5">
            <p className="text-white/85 text-xs sm:text-sm font-light leading-relaxed">
              Requirements may vary depending on your business type, product
              category, and applicable regulatory standards.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-2">
            <Link
              to="/vendor/intro"
              className="inline-flex items-center justify-center gap-2 bg-accent text-primary font-bold text-xs sm:text-sm tracking-widest uppercase px-8 py-4 hover:bg-surface transition-all duration-300 shadow-lg w-full sm:w-auto"
            >
              Start Vendor Registration
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
            <Link
              to="/vendor-onboarding-guide"
              className="inline-flex items-center justify-center gap-2 bg-white/10 backdrop-blur text-surface border border-white/25 font-bold text-xs sm:text-sm tracking-widest uppercase px-8 py-4 hover:bg-surface hover:text-primary transition-all duration-300 shadow-lg w-full sm:w-auto"
            >
              Read Onboarding Guide
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      {/* ───────────────── 2. DYNAMIC PROGRESS SUMMARY & LEGEND ───────────────── */}
      <section
        aria-labelledby="voc-progress-heading"
        className="relative z-10 bg-surface border-b border-secondary/15"
      >
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
          {/* Progress Card */}
          <div className="bg-background border border-secondary/20 rounded-2xl p-6 sm:p-7 space-y-5 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <ClipboardCheck
                    size={18}
                    aria-hidden="true"
                    className="text-accent"
                  />
                  <h2
                    id="voc-progress-heading"
                    className="font-heading text-xl sm:text-2xl text-primary font-bold"
                  >
                    Preparation Progress Summary
                  </h2>
                </div>
                <p
                  aria-live="polite"
                  className="text-sm text-text-secondary font-medium"
                >
                  {completedItems} of {totalItems} items completed
                </p>
              </div>

              <button
                type="button"
                onClick={handleResetChecklist}
                disabled={completedItems === 0}
                className="inline-flex items-center justify-center gap-2 self-start sm:self-auto px-4 py-2.5 rounded-xl border border-secondary/25 text-xs font-bold uppercase tracking-wider text-primary hover:border-accent hover:text-accent disabled:opacity-40 disabled:cursor-not-allowed transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <RotateCcw size={14} aria-hidden="true" />
                <span>Reset Checklist</span>
              </button>
            </div>

            {/* Dynamic Metrics Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
              <div className="bg-surface border border-secondary/15 rounded-xl p-4">
                <p className="text-[11px] font-bold uppercase tracking-wider text-text-secondary">
                  Total Items
                </p>
                <p className="font-heading text-2xl sm:text-3xl font-bold text-primary mt-1">
                  {totalItems}
                </p>
              </div>
              <div className="bg-surface border border-secondary/15 rounded-xl p-4">
                <p className="text-[11px] font-bold uppercase tracking-wider text-text-secondary">
                  Completed
                </p>
                <p className="font-heading text-2xl sm:text-3xl font-bold text-primary mt-1">
                  {completedItems}
                </p>
              </div>
              <div className="bg-surface border border-secondary/15 rounded-xl p-4">
                <p className="text-[11px] font-bold uppercase tracking-wider text-text-secondary">
                  Remaining
                </p>
                <p className="font-heading text-2xl sm:text-3xl font-bold text-primary mt-1">
                  {remainingItems}
                </p>
              </div>
              <div className="bg-primary text-surface border border-primary rounded-xl p-4">
                <p className="text-[11px] font-bold uppercase tracking-wider text-accent">
                  Overall Progress
                </p>
                <p className="font-heading text-2xl sm:text-3xl font-bold text-surface mt-1">
                  {overallPercentage}%
                </p>
              </div>
            </div>

            {/* Overall Progress Bar */}
            <div className="space-y-2">
              <div
                className="h-2.5 w-full bg-secondary/15 rounded-full overflow-hidden"
                role="progressbar"
                aria-label="Overall checklist completion progress"
                aria-valuenow={overallPercentage}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className="h-full bg-primary transition-all duration-300 rounded-full"
                  style={{ width: `${overallPercentage}%` }}
                />
              </div>
              <p className="text-xs text-text-secondary font-light">
                Note: This checklist is a self-assessment preparation tool for
                prospective vendors. Completing all items does not submit an
                application or guarantee SIRABA ORGANIC vendor approval.
              </p>
            </div>
          </div>

          {/* Requirement Label Legend & Quick Jump */}
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="bg-background border border-secondary/15 rounded-xl p-3.5 flex items-start gap-2.5">
                <span
                  className={`px-2.5 py-0.5 rounded-full font-semibold whitespace-nowrap ${
                    TAG_STYLES[TAG_TYPES.APPLICABLE]
                  }`}
                >
                  {TAG_TYPES.APPLICABLE}
                </span>
                <span className="text-text-secondary font-light leading-relaxed">
                  Core records generally expected for vendor and product review.
                </span>
              </div>

              <div className="bg-background border border-secondary/15 rounded-xl p-3.5 flex items-start gap-2.5">
                <span
                  className={`px-2.5 py-0.5 rounded-full font-semibold whitespace-nowrap ${
                    TAG_STYLES[TAG_TYPES.CONDITIONAL]
                  }`}
                >
                  {TAG_TYPES.CONDITIONAL}
                </span>
                <span className="text-text-secondary font-light leading-relaxed">
                  Applies depending on entity structure, product type, or law.
                </span>
              </div>

              <div className="bg-background border border-secondary/15 rounded-xl p-3.5 flex items-start gap-2.5">
                <span
                  className={`px-2.5 py-0.5 rounded-full font-semibold whitespace-nowrap ${
                    TAG_STYLES[TAG_TYPES.OPTIONAL]
                  }`}
                >
                  {TAG_TYPES.OPTIONAL}
                </span>
                <span className="text-text-secondary font-light leading-relaxed">
                  Supplementary credentials; not universally mandatory.
                </span>
              </div>
            </div>

            {/* Quick Category Anchor Bar */}
            <nav
              aria-label="Checklist categories"
              className="flex flex-wrap gap-2 pt-1"
            >
              {checklistCategories.map((cat) => {
                const catDone = cat.items.filter((it) =>
                  Boolean(checkedItems[it.id])
                ).length;
                return (
                  <a
                    key={cat.id}
                    href={`#${cat.id}`}
                    className="inline-flex items-center gap-1.5 bg-background border border-secondary/20 hover:border-accent text-primary text-xs font-semibold px-3 py-1.5 rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <span className="text-accent font-bold">{cat.code}.</span>
                    <span>{cat.title}</span>
                    <span className="text-text-secondary font-normal">
                      ({catDone}/{cat.items.length})
                    </span>
                  </a>
                );
              })}
            </nav>
          </div>
        </div>
      </section>

      {/* ───────────────── 3. CHECKLIST CATEGORIES (A – H) ───────────────── */}
      <div className="relative z-10 max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-14 md:py-20 space-y-8">
        {checklistCategories.map((category) => (
          <ChecklistCategoryCard
            key={category.id}
            category={category}
            checkedItems={checkedItems}
            onToggleItem={handleToggleItem}
          />
        ))}

        {/* Important Preparation Clarification Callout */}
        <div className="bg-accent/10 border-l-4 border-accent rounded-r-2xl p-6 flex items-start gap-3.5">
          <Info
            size={20}
            aria-hidden="true"
            className="text-primary flex-shrink-0 mt-0.5"
          />
          <div className="space-y-1.5 text-sm">
            <p className="font-semibold text-primary">
              Verification &amp; Qualification Notice
            </p>
            <p className="text-text-secondary font-light leading-relaxed">
              Checklist progress is stored locally in your current page session
              for convenience only. Formal vendor evaluation, documentary
              verification, and agreement execution take place exclusively
              through SIRABA ORGANIC&apos;s official vendor onboarding workflow
              after you submit an application.
            </p>
          </div>
        </div>
      </div>

      {/* ───────────────── 4. RELATED RESOURCES ───────────────── */}
      <section
        aria-labelledby="voc-resources-heading"
        className="relative z-10 py-16 md:py-24 bg-surface border-t border-b border-secondary/10"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-14 space-y-4">
            <span className="inline-block text-accent text-xs tracking-[0.2em] uppercase font-bold border border-accent/30 px-4 py-2 rounded-full">
              Onboarding Resources
            </span>
            <h2
              id="voc-resources-heading"
              className="font-heading text-3xl sm:text-4xl text-primary font-bold leading-tight"
            >
              Related Vendor Resources
            </h2>
            <p className="text-text-secondary text-base font-light leading-relaxed">
              Explore detailed qualification guidelines, onboarding steps,
              marketplace benefits, and vendor FAQs before applying.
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

      {/* ───────────────── 5. PRIMARY CLOSING CTA ───────────────── */}
      <section
        aria-labelledby="voc-final-cta-heading"
        className="relative z-10 py-16 md:py-24 bg-primary text-surface overflow-hidden"
      >
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-6">
          <div className="w-12 h-12 rounded-2xl bg-accent/15 border border-accent/30 text-accent flex items-center justify-center mx-auto">
            <CheckCircle size={24} aria-hidden="true" />
          </div>

          <h2
            id="voc-final-cta-heading"
            className="font-heading text-3xl sm:text-4xl md:text-5xl text-surface font-bold leading-tight"
          >
            Documents Organized and Ready to Apply?
          </h2>

          <p className="text-white/85 text-base md:text-lg font-light max-w-2xl mx-auto leading-relaxed">
            Proceed to the vendor portal to begin your application and submit
            your business and certification records for qualification review.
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
              Questions while preparing your documents? Contact{" "}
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

export default VendorOnboardingChecklist;
