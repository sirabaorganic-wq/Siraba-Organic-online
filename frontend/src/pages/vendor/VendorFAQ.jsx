import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Mail,
  ShieldCheck,
  Landmark,
  Truck,
  TrendingUp,
  FileText,
  FileCheck,
  BookOpen,
  ListChecks,
  Award,
  Scale,
  Sparkles,
} from "lucide-react";
import SEO, { buildFaqSchema, buildBreadcrumbSchema } from "../../components/SEO";

export const faqCategories = [
  {
    id: "qualification-and-certification",
    number: "01",
    title: "Qualification and Certification",
    description:
      "Eligibility criteria, recognized organic certification standards, and vendor qualification expectations.",
    icon: ShieldCheck,
    items: [
      {
        num: 1,
        q: "Who can become a vendor on SIRABA ORGANIC?",
        a: "Authentic organic businesses that maintain verifiable compliance and transparent sourcing systems may apply for qualification. Eligible applicant profiles include organic farmers and grower groups, Farmer Producer Organisations (FPOs), organic food processors, eligible organic product manufacturers, responsible bulk suppliers, and certified organic brands. Submitting an application initiates review and does not guarantee approval.",
      },
      {
        num: 2,
        q: "What are the basic vendor qualification requirements?",
        a: "Applicants are assessed across applicable organic certification validity, relevant business and food-safety registrations, product specifications and laboratory documentation where applicable, supply-chain traceability records, and marketplace readiness. Please review the Vendor Qualification page for complete eligibility and documentation details.",
        renderAnswer: () => (
          <>
            Applicants are assessed across applicable organic certification
            validity, relevant business and food-safety registrations, product
            specifications and laboratory documentation where applicable,
            supply-chain traceability records, and marketplace readiness. Please
            review the{" "}
            <Link
              to="/vendor-qualification"
              className="text-primary font-medium underline decoration-accent underline-offset-4 hover:text-accent transition-colors"
            >
              Vendor Qualification
            </Link>{" "}
            page for complete eligibility and documentation details.
          </>
        ),
      },
      {
        num: 3,
        q: "Is organic certification mandatory?",
        a: "Yes. SIRABA ORGANIC is a certification-led organic marketplace, and applicants are expected to hold valid organic certification issued by a recognized certification body for the products they seek to list. SIRABA ORGANIC does not issue statutory organic certifications itself; it independently verifies submitted certification evidence during qualification.",
      },
      {
        num: 4,
        q: "Which organic certifications or standards are accepted?",
        a: "Applicable certification requirements depend on the product category, country of origin, certification scope, and relevant market, which may involve recognized frameworks such as NPOP (India), USDA Organic, EU Organic, or other recognized organic certification systems where applicable. Because requirements vary by product scope and regulatory context, please refer to the Vendor Qualification page.",
        renderAnswer: () => (
          <>
            Applicable certification requirements depend on the product
            category, country of origin, certification scope, and relevant
            market, which may involve recognized frameworks such as NPOP
            (India), USDA Organic, EU Organic, or other recognized organic
            certification systems where applicable. Because requirements vary by
            product scope and regulatory context, please refer to the{" "}
            <Link
              to="/vendor-qualification"
              className="text-primary font-medium underline decoration-accent underline-offset-4 hover:text-accent transition-colors"
            >
              Vendor Qualification
            </Link>{" "}
            page.
          </>
        ),
      },
      {
        num: 5,
        q: "Can farmers or Farmer Producer Organisations (FPOs) apply?",
        a: "Yes. Individual organic farmers, organised farmer groups, cooperatives, and Farmer Producer Organisations (FPOs) may apply provided they hold applicable organic certification and can supply verifiable business, sourcing, and product documentation required for marketplace assessment.",
      },
      {
        num: 6,
        q: "What happens if my certification expires?",
        a: "Vendors are responsible for keeping all required organic certifications and statutory registrations valid and current. An expired or lapsed certification may affect vendor qualification continuity, product listing status, or marketplace visibility until valid renewal documentation is submitted and verified.",
      },
    ],
  },
  {
    id: "commercials-and-payments",
    number: "02",
    title: "Commercials and Payments",
    description:
      "Commercial terms, marketplace charges, settlement workflows, and payout authorization controls.",
    icon: Landmark,
    items: [
      {
        num: 7,
        q: "Is there a vendor registration fee?",
        a: "Any applicable registration, onboarding, or participation charges are governed by the approved commercial structure in effect at the time of onboarding. Applicable details are communicated directly through the vendor onboarding process and approved vendor commercial terms.",
      },
      {
        num: 8,
        q: "How are vendor commissions or marketplace charges determined?",
        a: "Marketplace commissions and commercial charges are determined in accordance with SIRABA ORGANIC's approved vendor commercial terms and may depend on product category or applicable business arrangement. Specific commercial rates and terms are shared with eligible vendors during onboarding.",
      },
      {
        num: 9,
        q: "Are there any additional platform or service charges?",
        a: "Any applicable platform, operational, or service charges are specified within the approved vendor commercial terms shared prior to marketplace activation. Charges outside the agreed vendor commercial documentation are not applied without proper communication under the applicable agreement.",
      },
      {
        num: 10,
        q: "How do vendor payments and settlements work?",
        a: "Vendor settlements for eligible fulfilled orders are processed into the verified bank account submitted during onboarding, in accordance with the approved vendor commercial terms and platform reconciliation procedures. Applicable settlement schedules and terms are communicated through the approved vendor documentation.",
      },
      {
        num: 11,
        q: "Who bears payment gateway charges?",
        a: "The allocation and treatment of payment gateway or transaction processing charges are governed by the approved vendor commercial terms communicated during the official vendor onboarding and agreement process.",
      },
      {
        num: 12,
        q: "How are vendor earnings calculated?",
        a: "Vendor earnings are calculated from eligible completed order values after accounting for applicable marketplace charges, statutory tax deductions or collections required under applicable law, and any adjustments governed by the approved vendor commercial terms.",
      },
      {
        num: 13,
        q: "Can vendors independently withdraw their earnings?",
        a: "No. Vendors cannot independently disburse funds from the platform. Eligible vendors may initiate payout requests through their vendor dashboard in line with applicable settlement rules, and all vendor payout requests are subject to admin review and authorization before disbursement.",
      },
    ],
  },
  {
    id: "orders-logistics-and-returns",
    number: "03",
    title: "Orders, Logistics and Returns",
    description:
      "Order management, dispatch coordination, inventory upkeep, and customer return or damage handling.",
    icon: Truck,
    items: [
      {
        num: 14,
        q: "How are vendor orders received?",
        a: "Active, approved vendors receive incoming order details and status updates through the SIRABA ORGANIC vendor dashboard and registered notification channels so orders can be prepared in accordance with marketplace procedures.",
      },
      {
        num: 15,
        q: "Who manages order processing?",
        a: "Vendors are responsible for reviewing assigned orders, preparing compliant products from verified batches, packing items to food-grade protective standards, and completing dispatch readiness steps under the platform's operational guidelines.",
      },
      {
        num: 16,
        q: "How does shipping and logistics coordination work?",
        a: "Shipping and order handoff are coordinated through the operational fulfilment workflows communicated during vendor onboarding. For customer-facing delivery guidelines, please refer to the Shipping Policy.",
        renderAnswer: () => (
          <>
            Shipping and order handoff are coordinated through the operational
            fulfilment workflows communicated during vendor onboarding. For
            customer-facing delivery guidelines, please refer to the{" "}
            <Link
              to="/shipping-policy"
              className="text-primary font-medium underline decoration-accent underline-offset-4 hover:text-accent transition-colors"
            >
              Shipping Policy
            </Link>
            .
          </>
        ),
      },
      {
        num: 17,
        q: "How are shipping charges determined?",
        a: "Shipping charges depend on order attributes, applicable marketplace delivery rules, and approved vendor commercial terms. Customer-facing shipping rules are outlined in the Shipping Policy, while vendor-side logistics terms are detailed in the approved onboarding documentation.",
        renderAnswer: () => (
          <>
            Shipping charges depend on order attributes, applicable marketplace
            delivery rules, and approved vendor commercial terms.
            Customer-facing shipping rules are outlined in the{" "}
            <Link
              to="/shipping-policy"
              className="text-primary font-medium underline decoration-accent underline-offset-4 hover:text-accent transition-colors"
            >
              Shipping Policy
            </Link>
            , while vendor-side logistics terms are detailed in the approved
            onboarding documentation.
          </>
        ),
      },
      {
        num: 18,
        q: "What happens if an order is delayed?",
        a: "Vendors are expected to prepare orders promptly and communicate unforeseen dispatch constraints promptly through platform support channels so customer expectations can be managed responsibly. Persistent fulfilment delays may be reviewed under applicable marketplace compliance terms.",
      },
      {
        num: 19,
        q: "Who handles customer returns or cancellations?",
        a: "Customer cancellation, return, and refund requests are assessed under SIRABA ORGANIC's customer-facing Refund & Cancellation Policy together with the applicable vendor commercial and operational terms.",
        renderAnswer: () => (
          <>
            Customer cancellation, return, and refund requests are assessed
            under SIRABA ORGANIC&apos;s customer-facing{" "}
            <Link
              to="/refund-policy"
              className="text-primary font-medium underline decoration-accent underline-offset-4 hover:text-accent transition-colors"
            >
              Refund &amp; Cancellation Policy
            </Link>{" "}
            together with the applicable vendor commercial and operational
            terms.
          </>
        ),
      },
      {
        num: 20,
        q: "What happens if a product is damaged during delivery?",
        a: "Reported delivery or transit damage is evaluated using order documentation, packaging records, and supporting evidence in accordance with the Refund & Cancellation Policy and applicable vendor agreement provisions. Vendors are expected to follow appropriate protective packaging practices prior to handoff.",
        renderAnswer: () => (
          <>
            Reported delivery or transit damage is evaluated using order
            documentation, packaging records, and supporting evidence in
            accordance with the{" "}
            <Link
              to="/refund-policy"
              className="text-primary font-medium underline decoration-accent underline-offset-4 hover:text-accent transition-colors"
            >
              Refund &amp; Cancellation Policy
            </Link>{" "}
            and applicable vendor agreement provisions. Vendors are expected to
            follow appropriate protective packaging practices prior to handoff.
          </>
        ),
      },
      {
        num: 21,
        q: "Are vendors responsible for maintaining product availability and inventory?",
        a: "Yes. Vendors are responsible for keeping stock levels and product availability accurate in the vendor portal to support reliable order fulfilment and prevent avoidable stock-out cancellations.",
      },
    ],
  },
  {
    id: "marketing-and-business-growth",
    number: "04",
    title: "Marketing and Business Growth",
    description:
      "Product discovery, catalogue management, origin storytelling, and brand positioning.",
    icon: TrendingUp,
    items: [
      {
        num: 22,
        q: "How will customers discover my products?",
        a: "Qualified products are presented through relevant category listings, product detail pages, and vendor storefront views on SIRABA ORGANIC, allowing customers to browse offerings based on organic credentials, category relevance, and complete product disclosures. Product presentation does not include guaranteed search rankings, traffic levels, or sales volumes.",
      },
      {
        num: 23,
        q: "Can I update my product information?",
        a: "Yes. Vendors may submit updates to product specifications, descriptions, imagery, and batch or certification documentation through the vendor dashboard. Material listing updates remain subject to documentation accuracy and compliance verification.",
      },
      {
        num: 24,
        q: "Can I sell multiple products or categories?",
        a: "Yes. Vendors may apply to list multiple products across eligible organic categories, provided every product is covered under valid certification scope and meets applicable documentation, labelling, and marketplace qualification requirements.",
      },
      {
        num: 25,
        q: "Does SIRABA support organic brands and small producers?",
        a: "Yes. SIRABA ORGANIC welcomes applications from both established certified organic brands and eligible small producers, grower groups, and FPOs that demonstrate authentic organic practices and verifiable documentation. Explore the Vendor Benefits page to learn more about participating in the marketplace.",
        renderAnswer: () => (
          <>
            Yes. SIRABA ORGANIC welcomes applications from both established
            certified organic brands and eligible small producers, grower
            groups, and FPOs that demonstrate authentic organic practices and
            verifiable documentation. Explore the{" "}
            <Link
              to="/vendor-benefits"
              className="text-primary font-medium underline decoration-accent underline-offset-4 hover:text-accent transition-colors"
            >
              Vendor Benefits
            </Link>{" "}
            page to learn more about participating in the marketplace.
          </>
        ),
      },
      {
        num: 26,
        q: "Can vendors provide product origin and sourcing information?",
        a: "Yes. Vendors are encouraged to share accurate, verifiable origin details, cultivation or processing context, certification references, and batch traceability information to support transparent product storytelling.",
      },
    ],
  },
  {
    id: "agreements-and-policies",
    number: "05",
    title: "Agreements and Policies",
    description:
      "Applicable marketplace governance documents, ongoing verification, and compliance expectations.",
    icon: Scale,
    items: [
      {
        num: 27,
        q: "Which vendor agreements and policies apply?",
        a: "Vendors participating on SIRABA ORGANIC are governed by the Vendor Terms & Conditions, the Vendor Verification Policy, and any specific onboarding or commercial agreements accepted during the vendor approval workflow.",
        renderAnswer: () => (
          <>
            Vendors participating on SIRABA ORGANIC are governed by the{" "}
            <Link
              to="/vendor-terms-and-conditions"
              className="text-primary font-medium underline decoration-accent underline-offset-4 hover:text-accent transition-colors"
            >
              Vendor Terms &amp; Conditions
            </Link>
            , the{" "}
            <Link
              to="/vendor-verification-policies"
              className="text-primary font-medium underline decoration-accent underline-offset-4 hover:text-accent transition-colors"
            >
              Vendor Verification Policy
            </Link>
            , and any specific onboarding or commercial agreements accepted
            during the vendor approval workflow.
          </>
        ),
      },
      {
        num: 28,
        q: "Is product authenticity and documentation verification required?",
        a: "Yes. Product authenticity and documentary verification are foundational requirements on SIRABA ORGANIC. Applicants must submit accurate business, certification, product, and traceability records in line with the Vendor Verification Policy and the Vendor Onboarding Checklist.",
        renderAnswer: () => (
          <>
            Yes. Product authenticity and documentary verification are
            foundational requirements on SIRABA ORGANIC. Applicants must submit
            accurate business, certification, product, and traceability records
            in line with the{" "}
            <Link
              to="/vendor-verification-policies"
              className="text-primary font-medium underline decoration-accent underline-offset-4 hover:text-accent transition-colors"
            >
              Vendor Verification Policy
            </Link>{" "}
            and the{" "}
            <Link
              to="/vendor-onboarding-checklist"
              className="text-primary font-medium underline decoration-accent underline-offset-4 hover:text-accent transition-colors"
            >
              Vendor Onboarding Checklist
            </Link>
            .
          </>
        ),
      },
      {
        num: 29,
        q: "Can SIRABA request additional documents or verification?",
        a: "Yes. SIRABA ORGANIC may request supplementary documents, renewed certificates, batch records, or applicable laboratory evidence during initial onboarding or ongoing compliance review, as outlined in the Vendor Verification Policy.",
        renderAnswer: () => (
          <>
            Yes. SIRABA ORGANIC may request supplementary documents, renewed
            certificates, batch records, or applicable laboratory evidence
            during initial onboarding or ongoing compliance review, as outlined
            in the{" "}
            <Link
              to="/vendor-verification-policies"
              className="text-primary font-medium underline decoration-accent underline-offset-4 hover:text-accent transition-colors"
            >
              Vendor Verification Policy
            </Link>
            .
          </>
        ),
      },
      {
        num: 30,
        q: "What happens if a vendor does not comply with marketplace requirements?",
        a: "Failure to maintain required certifications, accurate documentation, product integrity, or marketplace obligations is addressed in accordance with the governance provisions set out in the Vendor Verification Policy and the Vendor Terms & Conditions.",
        renderAnswer: () => (
          <>
            Failure to maintain required certifications, accurate documentation,
            product integrity, or marketplace obligations is addressed in
            accordance with the governance provisions set out in the{" "}
            <Link
              to="/vendor-verification-policies"
              className="text-primary font-medium underline decoration-accent underline-offset-4 hover:text-accent transition-colors"
            >
              Vendor Verification Policy
            </Link>{" "}
            and the{" "}
            <Link
              to="/vendor-terms-and-conditions"
              className="text-primary font-medium underline decoration-accent underline-offset-4 hover:text-accent transition-colors"
            >
              Vendor Terms &amp; Conditions
            </Link>
            .
          </>
        ),
      },
    ],
  },
];

// Flat 30-item export preserved for schema generation and any external consumers
export const faqs = faqCategories.flatMap((category) =>
  category.items.map(({ q, a }) => ({ q, a }))
);

const resourceLinks = [
  {
    title: "Vendor Qualification",
    to: "/vendor-qualification",
    icon: FileCheck,
    desc: "Eligibility profiles, certification scope factors, and the Triple Verification Framework.",
  },
  {
    title: "Vendor Benefits",
    to: "/vendor-benefits",
    icon: Award,
    desc: "Why eligible organic producers and certified brands partner with SIRABA ORGANIC.",
  },
  {
    title: "Vendor Onboarding Guide",
    to: "/vendor-onboarding-guide",
    icon: BookOpen,
    desc: "Step-by-step overview of registration, verification review, and listing readiness.",
  },
  {
    title: "Vendor Onboarding Checklist",
    to: "/vendor-onboarding-checklist",
    icon: ListChecks,
    desc: "Categorized document preparation checklist prior to submitting your application.",
  },
  {
    title: "Vendor Verification Policy",
    to: "/vendor-verification-policies",
    icon: ShieldCheck,
    desc: "Governance standards for documentary review, batch traceability, and ongoing audits.",
  },
  {
    title: "Vendor Terms & Conditions",
    to: "/vendor-terms-and-conditions",
    icon: FileText,
    desc: "Applicable marketplace terms and operational responsibilities for participating vendors.",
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
          id="siraba-wm-vfaq"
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
      <rect width="100%" height="100%" fill="url(#siraba-wm-vfaq)" />
    </svg>
  </div>
);

const FAQItem = ({ item, isOpen, onToggle }) => {
  const buttonId = `vendor-faq-btn-${item.num}`;
  const panelId = `vendor-faq-panel-${item.num}`;
  const formattedNum = String(item.num).padStart(2, "0");

  return (
    <div
      className={`border rounded-2xl overflow-hidden transition-all duration-200 bg-surface ${
        isOpen
          ? "border-accent/60 shadow-md"
          : "border-secondary/15 shadow-sm hover:border-accent/40 hover:shadow-md"
      }`}
    >
      <h3 className="m-0">
        <button
          id={buttonId}
          type="button"
          aria-expanded={isOpen}
          aria-controls={panelId}
          onClick={onToggle}
          className="w-full flex items-center justify-between gap-4 px-5 sm:px-6 py-5 text-left hover:bg-background/80 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
        >
          <span className="flex items-start sm:items-center gap-3.5 sm:gap-4">
            <span
              className={`flex-shrink-0 w-8 h-8 rounded-full text-xs font-bold flex items-center justify-center transition-colors duration-200 ${
                isOpen
                  ? "bg-primary text-accent"
                  : "bg-primary/10 text-primary"
              }`}
            >
              {formattedNum}
            </span>
            <span className="font-heading font-bold text-primary text-base md:text-lg leading-snug">
              {item.q}
            </span>
          </span>

          <span
            aria-hidden="true"
            className={`flex-shrink-0 w-8 h-8 rounded-full border flex items-center justify-center transition-all duration-200 ${
              isOpen
                ? "border-accent bg-accent/15 text-primary rotate-45"
                : "border-secondary/25 text-primary"
            }`}
          >
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
              <path
                d="M6 1V11M1 6H11"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
              />
            </svg>
          </span>
        </button>
      </h3>

      {isOpen && (
        <div
          id={panelId}
          role="region"
          aria-labelledby={buttonId}
          className="px-5 sm:px-6 pb-6 pt-3 bg-background/50 border-t border-secondary/10 animate-fade-in"
        >
          <p className="text-text-secondary leading-relaxed font-light text-sm md:text-base sm:pl-12">
            {item.renderAnswer ? item.renderAnswer() : item.a}
          </p>
        </div>
      )}
    </div>
  );
};

const VendorFAQ = () => {
  const [openItems, setOpenItems] = useState({ 1: true });

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const toggleItem = (num) => {
    setOpenItems((prev) => ({
      ...prev,
      [num]: !prev[num],
    }));
  };

  const allExpanded = faqs.every((_, idx) => Boolean(openItems[idx + 1]));

  const handleToggleAll = () => {
    if (allExpanded) {
      setOpenItems({});
    } else {
      const next = {};
      for (let i = 1; i <= faqs.length; i += 1) {
        next[i] = true;
      }
      setOpenItems(next);
    }
  };

  return (
    <div className="w-full pt-20 bg-background text-primary min-h-screen relative">
      <SEO
        title="Vendor FAQ | Selling & Qualification on SIRABA ORGANIC"
        description="Find answers about SIRABA ORGANIC vendor qualification, organic certification, documentation, product compliance, onboarding, orders, and marketplace policies."
        canonicalUrl="/vendor-faq"
        schema={[
          buildFaqSchema("https://www.sirabaorganic.com/vendor-faq", faqs),
          buildBreadcrumbSchema("/vendor-faq"),
        ]}
      />
      <WatermarkBg />

      {/* ───────────────── HERO / PAGE INTRODUCTION ───────────────── */}
      <section
        aria-labelledby="vfaq-hero-heading"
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
            SIRABA ORGANIC · Vendor Knowledge Base
          </span>

          <h1
            id="vfaq-hero-heading"
            className="font-heading text-3xl sm:text-4xl md:text-5xl lg:text-6xl text-surface font-bold leading-tight max-w-4xl mx-auto"
          >
            Frequently Asked Questions for{" "}
            <span className="italic text-accent">SIRABA Vendors</span>
          </h1>

          <p className="text-white/85 text-base md:text-lg font-light leading-relaxed max-w-3xl mx-auto">
            Find answers about vendor qualification, organic certification,
            documentation, product compliance, onboarding, and participating in
            the SIRABA ORGANIC marketplace.
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-2">
            <Link
              to="/vendor-qualification"
              className="inline-flex items-center justify-center gap-2 bg-accent text-primary font-bold text-xs sm:text-sm tracking-widest uppercase px-7 py-4 hover:bg-surface transition-all duration-300 shadow-lg w-full sm:w-auto"
            >
              Vendor Qualification
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
            <Link
              to="/vendor-onboarding-guide"
              className="inline-flex items-center justify-center gap-2 bg-white/10 backdrop-blur text-surface border border-white/25 font-bold text-xs sm:text-sm tracking-widest uppercase px-7 py-4 hover:bg-surface hover:text-primary transition-all duration-300 shadow-lg w-full sm:w-auto"
            >
              Vendor Onboarding Guide
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      {/* ───────────────── CATEGORY NAVIGATION BAR ───────────────── */}
      <nav
        aria-label="Vendor FAQ categories"
        className="relative z-10 bg-surface border-b border-secondary/15"
      >
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-3">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-text-secondary">
              Browse by Category ({faqs.length} Questions)
            </p>
            <button
              type="button"
              onClick={handleToggleAll}
              className="self-start sm:self-auto text-xs font-bold uppercase tracking-widest text-primary hover:text-accent transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded px-1 py-0.5"
            >
              {allExpanded ? "Collapse All Answers" : "Expand All Answers"}
            </button>
          </div>

          <div className="flex flex-wrap gap-2.5">
            {faqCategories.map((cat) => (
              <a
                key={cat.id}
                href={`#${cat.id}`}
                className="inline-flex items-center gap-2 bg-background border border-secondary/20 hover:border-accent hover:text-primary text-primary text-xs font-semibold px-3.5 py-2 rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <span className="text-accent font-bold">{cat.number}</span>
                <span>{cat.title}</span>
                <span className="text-text-secondary font-normal">
                  ({cat.items.length})
                </span>
              </a>
            ))}
          </div>
        </div>
      </nav>

      {/* ───────────────── CATEGORIZED FAQ SECTIONS ───────────────── */}
      <div className="relative z-10 max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-14 md:py-20 space-y-16">
        {faqCategories.map((category) => {
          const CategoryIcon = category.icon;
          const headingId = `heading-${category.id}`;

          return (
            <section
              key={category.id}
              id={category.id}
              aria-labelledby={headingId}
              className="scroll-mt-28 space-y-6"
            >
              <div className="flex flex-col sm:flex-row sm:items-center gap-4 pb-4 border-b border-secondary/15">
                <div className="w-12 h-12 rounded-xl bg-primary text-accent flex items-center justify-center flex-shrink-0 shadow-sm">
                  <CategoryIcon size={22} aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <span className="text-xs font-bold uppercase tracking-[0.2em] text-accent">
                    Category {category.number} · {category.items.length} FAQs
                  </span>
                  <h2
                    id={headingId}
                    className="font-heading text-2xl md:text-3xl text-primary font-bold"
                  >
                    {category.title}
                  </h2>
                  <p className="text-text-secondary text-sm font-light">
                    {category.description}
                  </p>
                </div>
              </div>

              <div className="space-y-3.5">
                {category.items.map((item) => (
                  <FAQItem
                    key={item.num}
                    item={item}
                    isOpen={Boolean(openItems[item.num])}
                    onToggle={() => toggleItem(item.num)}
                  />
                ))}
              </div>
            </section>
          );
        })}
      </div>

      {/* ───────────────── HELPFUL VENDOR RESOURCES ───────────────── */}
      <section
        aria-labelledby="vfaq-resources-heading"
        className="relative z-10 py-16 md:py-24 bg-surface border-t border-b border-secondary/10"
      >
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-12 space-y-3">
            <span className="inline-block text-accent text-xs tracking-[0.2em] uppercase font-bold border border-accent/30 px-4 py-1.5 rounded-full">
              Related Documentation
            </span>
            <h2
              id="vfaq-resources-heading"
              className="font-heading text-2xl sm:text-3xl md:text-4xl text-primary font-bold"
            >
              Vendor Guides &amp; Marketplace Policies
            </h2>
            <p className="text-text-secondary text-sm md:text-base font-light leading-relaxed">
              Explore official onboarding resources and governance documents for
              complete details.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {resourceLinks.map((res) => {
              const ResIcon = res.icon;
              return (
                <Link
                  key={res.to}
                  to={res.to}
                  className="group bg-background border border-secondary/15 rounded-2xl p-6 flex flex-col justify-between space-y-4 hover:border-accent/50 hover:shadow-md transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <div className="space-y-3">
                    <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/15 text-primary flex items-center justify-center group-hover:bg-primary group-hover:text-accent transition-colors duration-200">
                      <ResIcon size={18} aria-hidden="true" />
                    </div>
                    <h3 className="font-heading text-lg text-primary font-bold group-hover:text-accent transition-colors">
                      {res.title}
                    </h3>
                    <p className="text-text-secondary text-sm font-light leading-relaxed">
                      {res.desc}
                    </p>
                  </div>

                  <span className="inline-flex items-center gap-1.5 text-primary font-bold text-xs uppercase tracking-widest group-hover:text-accent transition-colors pt-2 border-t border-secondary/10">
                    <span>Open Resource</span>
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

          <div className="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-text-secondary">
            <span>Customer-facing fulfilment &amp; return references:</span>
            <Link
              to="/shipping-policy"
              className="text-primary font-semibold underline decoration-accent underline-offset-4 hover:text-accent transition-colors"
            >
              Shipping Policy
            </Link>
            <Link
              to="/refund-policy"
              className="text-primary font-semibold underline decoration-accent underline-offset-4 hover:text-accent transition-colors"
            >
              Refund &amp; Cancellation Policy
            </Link>
          </div>
        </div>
      </section>

      {/* ───────────────── FINAL CTA ───────────────── */}
      <section
        aria-labelledby="vfaq-cta-heading"
        className="relative z-10 py-16 md:py-24 bg-primary text-surface overflow-hidden"
      >
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-6">
          <h2
            id="vfaq-cta-heading"
            className="font-heading text-3xl sm:text-4xl text-surface font-bold leading-tight"
          >
            Ready to Start Your Vendor Application?
          </h2>
          <p className="text-white/80 text-base md:text-lg font-light max-w-2xl mx-auto leading-relaxed">
            Review the qualification checklist and submit your business for
            consideration in the SIRABA ORGANIC marketplace.
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-1">
            <Link
              to="/vendor/intro"
              className="inline-flex items-center justify-center gap-2 bg-accent text-primary font-bold text-sm tracking-widest uppercase px-9 py-4 hover:bg-surface transition-all duration-300 shadow-lg w-full sm:w-auto"
            >
              Apply as a Vendor
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
            <Link
              to="/vendor-onboarding-checklist"
              className="inline-flex items-center justify-center gap-2 bg-white/10 text-surface border border-white/25 font-bold text-sm tracking-widest uppercase px-8 py-4 hover:bg-surface hover:text-primary transition-all duration-300 w-full sm:w-auto"
            >
              View Document Checklist
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>

          <div className="pt-4 border-t border-white/10 max-w-md mx-auto">
            <p className="text-white/65 text-xs font-light">
              Need clarification before applying? Reach us at{" "}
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

export default VendorFAQ;
