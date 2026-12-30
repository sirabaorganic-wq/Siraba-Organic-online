import React, { useEffect } from "react";
import { Link } from "react-router-dom";
import {
    ShieldCheck,
    FileText,
    CheckCircle,
    Globe,
    Sparkles,
    ClipboardCheck,
    ArrowRight,
    BadgeCheck,
    Package,
    Building2,
    Sprout,
    Factory,
    Award,
    Users,
    Microscope,
    FileCheck,
    Landmark,
    BookOpen,
    ListChecks,
    HelpCircle,
    Info,
} from "lucide-react";
import BgImage1 from "../assets/bgimage1.png";
import SEO, { buildBreadcrumbSchema } from "../components/SEO";

const VENDOR_QUALIFICATION_WEBPAGE_SCHEMA = {
    "@context": "https://schema.org",
    "@type": "WebPage",
    "@id": "https://www.sirabaorganic.com/vendor-qualification#webpage",
    url: "https://www.sirabaorganic.com/vendor-qualification",
    name: "Vendor Qualification | SIRABA ORGANIC",
    description:
        "Understand SIRABA ORGANIC vendor eligibility, organic certification requirements, documentation and the Triple Verification Framework.",
    isPartOf: {
        "@id": "https://www.sirabaorganic.com/#website",
    },
    about: {
        "@id": "https://www.sirabaorganic.com/#organization",
    },
};

const applicantCategories = [
    {
        title: "Organic Farmers and Producers",
        desc: "Individuals, farmer groups and agricultural producers with documented organic cultivation practices and applicable certification.",
        icon: Sprout,
    },
    {
        title: "Organic Manufacturers and Processors",
        desc: "Businesses manufacturing, processing or packaging organic food products with appropriate compliance and traceability documentation.",
        icon: Factory,
    },
    {
        title: "Certified Organic Brands",
        desc: "Established brands with authentic product sourcing, applicable certifications and verifiable business credentials.",
        icon: Award,
    },
    {
        title: "Exporters and Bulk Suppliers",
        desc: "Businesses supplying organic ingredients and products with appropriate export, sourcing and product compliance documentation.",
        icon: Globe,
    },
    {
        title: "Cooperatives and Farmer Producer Organisations",
        desc: "Eligible FPOs, cooperatives and organised producer groups with verifiable sourcing and business documentation.",
        icon: Users,
    },
];

const certificationSystems = [
    {
        name: "NPOP (India)",
        authority: "National Programme for Organic Production",
        desc: "Recognized Indian statutory framework for organic cultivation, processing, handling and domestic or export scope compliance, where applicable.",
    },
    {
        name: "USDA Organic (United States)",
        authority: "U.S. Department of Agriculture — NOP",
        desc: "Recognized organic certification system applicable to products certified under USDA National Organic Program standards or intended market scope.",
    },
    {
        name: "EU Organic",
        authority: "European Union Organic Regulation",
        desc: "Recognized European organic certification framework applicable based on origin, product category, certification scope or intended sales market.",
    },
    {
        name: "Other Recognized Organic Systems",
        authority: "Jurisdiction & Equivalence Dependent",
        desc: "Other recognized national or international organic certification systems, evaluated based on regulatory framework, product scope and target market.",
    },
];

const documentationCategories = [
    {
        code: "A",
        title: "Business Documentation",
        icon: Building2,
        items: [
            "PAN or applicable business identification",
            "Business registration or incorporation proof, where applicable",
            "GST registration, where applicable",
            "Registered business address proof",
            "Authorized signatory details, where applicable",
        ],
    },
    {
        code: "B",
        title: "Organic Certification Documentation",
        icon: FileCheck,
        items: [
            "Valid applicable organic certificate",
            "Product scope certificate",
            "Certification body details",
            "Certification validity and renewal information",
        ],
    },
    {
        code: "C",
        title: "Product and Laboratory Documentation",
        icon: Microscope,
        items: [
            "Product specifications",
            "Ingredient/composition details",
            "Relevant laboratory reports",
            "Product images",
            "Batch identification details",
            "Shelf-life and storage information, where applicable",
        ],
    },
    {
        code: "D",
        title: "Banking Documentation",
        icon: Landmark,
        items: [
            "Bank account details",
            "Cancelled cheque or accepted bank verification document",
            "Account holder information",
        ],
    },
    {
        code: "E",
        title: "Sourcing and Traceability",
        icon: Package,
        items: [
            "Farm or raw material sourcing details",
            "Supplier information",
            "Processing and handling information",
            "Batch traceability records",
            "Transportation and storage practices, where applicable",
        ],
    },
];

const processSteps = [
    {
        num: "01",
        title: "Submit Application",
        desc: "Provide business details, contact information, product categories and initial documentation.",
    },
    {
        num: "02",
        title: "Certification Review",
        desc: "The submitted organic certification and relevant regulatory documentation are reviewed.",
    },
    {
        num: "03",
        title: "Scientific and Product Assessment",
        desc: "Applicable laboratory reports, product specifications, ingredient details and supporting evidence are assessed.",
    },
    {
        num: "04",
        title: "Business and Traceability Verification",
        desc: "Business credentials, sourcing details, supply chain and traceability records are reviewed.",
    },
    {
        num: "05",
        title: "Final Marketplace Assessment",
        desc: "The application is reviewed against SIRABA ORGANIC's qualification and marketplace standards.",
    },
    {
        num: "06",
        title: "Qualification Decision",
        desc: "The applicant receives an appropriate application update or qualification decision.",
    },
];

const clarifications = [
    {
        question: "Does applying guarantee vendor approval?",
        answer: "No. Every application is subject to the applicable qualification and verification process.",
    },
    {
        question: "Does SIRABA ORGANIC issue organic certificates?",
        answer: "No. Organic certification is issued by the relevant recognized certification bodies.",
    },
    {
        question: "Can I apply if my documentation is incomplete?",
        answer: "Applicants should provide the available relevant documentation. Additional information may be requested during assessment.",
    },
    {
        question: "Is laboratory evidence required?",
        answer: "Relevant scientific and laboratory evidence may be requested depending on product category and applicable assessment requirements.",
    },
    {
        question: "Can international vendors apply?",
        answer: "International applicants may be considered subject to applicable certification, regulatory, business and marketplace requirements.",
    },
];

const vendorResources = [
    {
        title: "Vendor Benefits",
        to: "/vendor-benefits",
        icon: Award,
        desc: "Explore how qualified organic producers and certified brands benefit from trust-led positioning and B2B/B2C marketplace access.",
        cta: "Explore Benefits",
    },
    {
        title: "Vendor Onboarding Guide",
        to: "/vendor-onboarding-guide",
        icon: BookOpen,
        desc: "Review a clear walkthrough of each onboarding stage from document submission to marketplace readiness.",
        cta: "Read Onboarding Guide",
    },
    {
        title: "Vendor Onboarding Checklist",
        to: "/vendor-onboarding-checklist",
        icon: ListChecks,
        desc: "Use our structured checklist to prepare your business, certification, laboratory, banking and traceability records.",
        cta: "Open Checklist",
    },
    {
        title: "Vendor FAQ",
        to: "/vendor-faq",
        icon: HelpCircle,
        desc: "Find answers to common questions regarding vendor eligibility, compliance documentation, verification and operations.",
        cta: "Browse Vendor FAQ",
    },
];

const VendorQualification = () => {
    useEffect(() => {
        window.scrollTo(0, 0);
    }, []);

    return (
        <div className="w-full pt-20 bg-background text-primary">
            <SEO
                title="Vendor Qualification | SIRABA ORGANIC"
                description="Understand SIRABA ORGANIC vendor eligibility, organic certification requirements, documentation and the Triple Verification Framework."
                canonicalUrl="/vendor-qualification"
                schema={[
                    VENDOR_QUALIFICATION_WEBPAGE_SCHEMA,
                    buildBreadcrumbSchema("/vendor-qualification"),
                ]}
            />

            {/* ───────────────── 1. HERO SECTION ───────────────── */}
            <section
                aria-labelledby="vq-hero-heading"
                className="relative min-h-[85vh] py-20 md:py-28 flex items-center justify-center overflow-hidden"
            >
                <div className="absolute inset-0">
                    <img
                        src={BgImage1}
                        alt="Organic agricultural landscape representing SIRABA ORGANIC vendor qualification standards"
                        className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-primary/45 mix-blend-multiply" />
                    <div className="absolute inset-0 bg-gradient-to-t from-primary via-primary/75 to-primary/45" />
                </div>

                <div className="relative z-10 text-center max-w-5xl px-4 sm:px-6 lg:px-8 animate-fade-in-up space-y-6 md:space-y-8">
                    <span className="inline-block text-accent text-xs md:text-sm tracking-[0.2em] uppercase font-bold border border-accent/35 px-4 py-2 rounded-full bg-black/20 backdrop-blur-sm">
                        VENDOR QUALIFICATION PROGRAM
                    </span>

                    <h1
                        id="vq-hero-heading"
                        className="font-heading text-4xl sm:text-5xl md:text-6xl lg:text-7xl text-surface leading-tight font-bold max-w-4xl mx-auto"
                    >
                        Become a{" "}
                        <span className="italic text-accent">Qualified Partner</span>{" "}
                        of SIRABA ORGANIC.
                    </h1>

                    <p className="text-white/90 text-base md:text-xl font-light leading-relaxed max-w-3xl mx-auto">
                        We work with organic producers, manufacturers, processors,
                        exporters and established brands that demonstrate a commitment
                        to recognized organic standards, scientific validation, product
                        integrity and transparent sourcing.
                    </p>

                    <div className="max-w-3xl mx-auto bg-black/25 border border-white/15 backdrop-blur-sm rounded-2xl px-6 py-4">
                        <p className="text-white/80 text-sm md:text-base font-light leading-relaxed">
                            Our qualification process is designed to build a marketplace
                            where organic credibility is supported by verifiable evidence
                            rather than marketing claims.
                        </p>
                    </div>

                    <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-2">
                        <Link
                            to="/vendor/intro"
                            className="inline-flex items-center justify-center gap-2 bg-accent text-primary font-bold text-sm tracking-widest uppercase px-8 py-4 hover:bg-surface transition-all duration-300 transform hover:-translate-y-0.5 shadow-lg w-full sm:w-auto"
                        >
                            Start Vendor Application
                            <ArrowRight size={16} aria-hidden="true" />
                        </Link>

                        <Link
                            to="/vendor-onboarding-guide"
                            className="inline-flex items-center justify-center gap-2 bg-white/10 backdrop-blur text-surface border border-white/25 font-bold text-sm tracking-widest uppercase px-8 py-4 hover:bg-surface hover:text-primary transition-all duration-300 transform hover:-translate-y-0.5 shadow-lg w-full sm:w-auto"
                        >
                            View Onboarding Guide
                            <ArrowRight size={16} aria-hidden="true" />
                        </Link>
                    </div>

                    <p className="text-white/60 text-xs md:text-sm font-light max-w-2xl mx-auto pt-1">
                        SIRABA ORGANIC operates as an approval-based marketplace.
                        Submitting an application initiates review and does not guarantee
                        approval.
                    </p>
                </div>
            </section>

            {/* ───────────────── 2. WHO CAN APPLY? ───────────────── */}
            <section
                aria-labelledby="vq-eligibility-heading"
                className="py-20 md:py-28 bg-background border-b border-secondary/10"
            >
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                    <div className="text-center max-w-3xl mx-auto mb-14 md:mb-16 space-y-4">
                        <span className="inline-block text-accent text-xs tracking-[0.2em] uppercase font-bold border border-accent/30 px-4 py-2 rounded-full">
                            Vendor Eligibility
                        </span>
                        <h2
                            id="vq-eligibility-heading"
                            className="font-heading text-3xl sm:text-4xl md:text-5xl text-primary leading-tight"
                        >
                            Who Can Apply?
                        </h2>
                        <p className="text-text-secondary text-base md:text-lg font-light leading-relaxed">
                            SIRABA ORGANIC welcomes applications from authentic organic
                            enterprises across the supply chain that maintain documented
                            compliance and transparent sourcing practices.
                        </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                        {applicantCategories.map((category) => {
                            const CategoryIcon = category.icon;
                            return (
                                <div
                                    key={category.title}
                                    className="bg-surface border border-secondary/15 rounded-2xl p-7 space-y-4 hover:shadow-lg hover:border-accent/40 transition-all duration-300 flex flex-col"
                                >
                                    <div className="w-12 h-12 rounded-xl bg-primary/10 border border-primary/15 text-primary flex items-center justify-center">
                                        <CategoryIcon size={22} aria-hidden="true" />
                                    </div>
                                    <h3 className="font-heading text-xl text-primary font-bold leading-snug">
                                        {category.title}
                                    </h3>
                                    <p className="text-text-secondary text-sm md:text-base leading-relaxed font-light flex-1">
                                        {category.desc}
                                    </p>
                                </div>
                            );
                        })}

                        {/* Selective Marketplace Context Card (balances 3x2 desktop grid) */}
                        <div className="bg-primary text-surface border border-primary rounded-2xl p-7 space-y-4 flex flex-col justify-between">
                            <div className="space-y-4">
                                <div className="w-12 h-12 rounded-xl bg-accent/15 border border-accent/30 text-accent flex items-center justify-center">
                                    <BadgeCheck size={22} aria-hidden="true" />
                                </div>
                                <h3 className="font-heading text-xl text-surface font-bold leading-snug">
                                    Selective Marketplace Governance
                                </h3>
                                <p className="text-white/80 text-sm md:text-base leading-relaxed font-light">
                                    SIRABA ORGANIC is not an open listing marketplace. Every
                                    applicant category is evaluated individually on verifiable
                                    documentation, product integrity and compliance readiness.
                                </p>
                            </div>
                            <p className="text-accent text-xs font-semibold uppercase tracking-widest pt-3 border-t border-white/10">
                                Qualification-Led Onboarding
                            </p>
                        </div>
                    </div>

                    <div className="mt-10 bg-accent/10 border-l-4 border-accent rounded-r-xl p-5 md:p-6 max-w-4xl mx-auto flex items-start gap-3.5">
                        <Info
                            size={20}
                            aria-hidden="true"
                            className="text-primary flex-shrink-0 mt-0.5"
                        />
                        <p className="text-primary text-sm md:text-base font-medium leading-relaxed">
                            Eligibility is subject to product category, applicable
                            regulatory requirements, certification scope and SIRABA
                            ORGANIC&apos;s internal assessment.
                        </p>
                    </div>
                </div>
            </section>

            {/* ───────────────── 3. CERTIFICATION REQUIREMENTS ───────────────── */}
            <section
                aria-labelledby="vq-certification-heading"
                className="py-20 md:py-28 bg-surface border-b border-secondary/10"
            >
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                    <div className="text-center max-w-3xl mx-auto mb-14 md:mb-16 space-y-4">
                        <span className="inline-block text-accent text-xs tracking-[0.2em] uppercase font-bold border border-accent/30 px-4 py-2 rounded-full">
                            Certification &amp; Compliance
                        </span>
                        <h2
                            id="vq-certification-heading"
                            className="font-heading text-3xl sm:text-4xl md:text-5xl text-primary leading-tight"
                        >
                            Recognized Organic Certification &amp; Compliance
                        </h2>
                        <p className="text-text-secondary text-base md:text-lg font-light leading-relaxed">
                            Organic certification requirements are evaluated in context to
                            ensure authentic, legally compliant product representation across
                            jurisdictions.
                        </p>
                    </div>

                    {/* Neutral Policy Banner */}
                    <div className="bg-background border border-secondary/15 rounded-2xl p-6 md:p-8 mb-12 max-w-5xl mx-auto space-y-4">
                        <p className="text-primary text-base md:text-lg font-medium leading-relaxed">
                            Applicants must provide valid organic certification applicable to
                            their product category and intended market. Additional
                            certifications or documentation may be required depending on the
                            applicable regulatory framework and SIRABA ORGANIC&apos;s
                            qualification assessment.
                        </p>
                        <div className="pt-4 border-t border-secondary/10 flex items-start gap-3">
                            <ShieldCheck
                                size={18}
                                aria-hidden="true"
                                className="text-accent flex-shrink-0 mt-0.5"
                            />
                            <p className="text-text-secondary text-sm leading-relaxed font-light">
                                <strong className="font-semibold text-primary">
                                    Independent Certification Distinction:
                                </strong>{" "}
                                SIRABA ORGANIC does not issue statutory organic
                                certifications. Certification is issued by the relevant
                                recognized certification bodies. SIRABA ORGANIC independently
                                reviews submitted certification evidence as part of its
                                marketplace qualification process.
                            </p>
                        </div>
                    </div>

                    {/* Factors + Evidence Grid */}
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 mb-12">
                        {/* Assessment Determinants */}
                        <div className="lg:col-span-5 bg-background border border-secondary/15 rounded-2xl p-7 space-y-5">
                            <span className="text-accent text-xs font-bold uppercase tracking-[0.2em]">
                                Scope Determinants
                            </span>
                            <h3 className="font-heading text-2xl text-primary font-bold">
                                What Determines Applicable Certification
                            </h3>
                            <p className="text-text-secondary text-sm font-light leading-relaxed">
                                Specific certification and regulatory expectations depend on:
                            </p>
                            <ul className="space-y-3">
                                {[
                                    "Product category and processing nature",
                                    "Country of origin",
                                    "Intended sales market",
                                    "Applicable organic and food safety regulations",
                                    "Certification scope and current validity",
                                ].map((factor) => (
                                    <li
                                        key={factor}
                                        className="flex items-start gap-3 text-sm md:text-base text-primary"
                                    >
                                        <CheckCircle
                                            size={17}
                                            aria-hidden="true"
                                            className="text-accent flex-shrink-0 mt-0.5"
                                        />
                                        <span>{factor}</span>
                                    </li>
                                ))}
                            </ul>
                        </div>

                        {/* Certification Systems */}
                        <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-5">
                            {certificationSystems.map((sys) => (
                                <div
                                    key={sys.name}
                                    className="bg-background border border-secondary/15 rounded-2xl p-6 space-y-2.5 hover:border-accent/40 hover:shadow-md transition-all duration-300 flex flex-col"
                                >
                                    <p className="text-[11px] font-bold uppercase tracking-[0.15em] text-accent">
                                        {sys.authority}
                                    </p>
                                    <h3 className="font-heading text-xl text-primary font-bold">
                                        {sys.name}
                                    </h3>
                                    <p className="text-text-secondary text-sm leading-relaxed font-light flex-1">
                                        {sys.desc}
                                    </p>
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* Evidence Required Per Certification */}
                    <div className="bg-primary text-surface rounded-2xl p-7 md:p-9">
                        <div className="max-w-3xl mb-6 space-y-2">
                            <span className="text-accent text-xs font-bold uppercase tracking-[0.2em]">
                                Verification Submissions
                            </span>
                            <h3 className="font-heading text-2xl text-surface font-bold">
                                Certification Evidence Applicants May Be Required to Provide
                            </h3>
                            <p className="text-white/75 text-sm font-light">
                                For each applicable organic certification submitted, our
                                review team verifies the underlying documentary details:
                            </p>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                            {[
                                "Valid certification document",
                                "Scope certificate",
                                "Certification body details",
                                "Certified product/category information",
                                "Validity or renewal information",
                            ].map((docItem) => (
                                <div
                                    key={docItem}
                                    className="bg-white/10 border border-white/15 rounded-xl p-4 flex items-start gap-2.5"
                                >
                                    <FileText
                                        size={16}
                                        aria-hidden="true"
                                        className="text-accent flex-shrink-0 mt-0.5"
                                    />
                                    <span className="text-surface text-sm font-light leading-snug">
                                        {docItem}
                                    </span>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            </section>

            {/* ───────────────── 4. TRIPLE VERIFICATION FRAMEWORK™ ───────────────── */}
            <section
                aria-labelledby="vq-framework-heading"
                className="py-20 md:py-28 bg-background border-b border-secondary/10"
            >
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                    <div className="text-center max-w-3xl mx-auto mb-10 space-y-4">
                        <span className="inline-block text-accent text-xs tracking-[0.2em] uppercase font-bold border border-accent/30 px-4 py-2 rounded-full">
                            Core Qualification Architecture
                        </span>
                        <h2
                            id="vq-framework-heading"
                            className="font-heading text-3xl sm:text-4xl md:text-5xl text-primary leading-tight"
                        >
                            SIRABA ORGANIC Triple Verification Framework™
                        </h2>
                        <p className="text-text-secondary text-base md:text-lg font-light leading-relaxed">
                            Our structured three-layer qualification architecture evaluates
                            statutory compliance, scientific product evidence and operational
                            marketplace readiness.
                        </p>
                    </div>

                    {/* Flow Bar */}
                    <div className="flex flex-col sm:flex-row items-center justify-center gap-3 sm:gap-0 mb-14 max-w-4xl mx-auto">
                        {[
                            {
                                label: "Layer 1 · CERTIFIED™",
                                sub: "Certification & Regulatory Compliance",
                                style: "bg-primary text-surface",
                            },
                            {
                                label: "Layer 2 · VERIFIED™",
                                sub: "Scientific Evidence & Traceability",
                                style: "bg-accent text-primary",
                            },
                            {
                                label: "Layer 3 · QUALIFIED™",
                                sub: "SIRABA ORGANIC Marketplace Assessment",
                                style: "bg-secondary text-surface",
                            },
                        ].map((pill, i) => (
                            <div
                                key={pill.label}
                                className="flex flex-col sm:flex-row items-center w-full sm:w-auto"
                            >
                                <div
                                    className={`${pill.style} px-5 py-3.5 text-center w-full sm:w-60 md:w-64 rounded-sm shadow-sm`}
                                >
                                    <p className="font-heading font-bold text-xs tracking-[0.15em] uppercase">
                                        {pill.label}
                                    </p>
                                    <p className="text-[11px] opacity-85 font-light mt-1">
                                        {pill.sub}
                                    </p>
                                </div>
                                {i < 2 && (
                                    <ArrowRight
                                        size={18}
                                        aria-hidden="true"
                                        className="hidden sm:block text-accent mx-2 flex-shrink-0"
                                    />
                                )}
                            </div>
                        ))}
                    </div>

                    {/* Three Layer Cards */}
                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                        {/* LAYER 1 — CERTIFIED™ */}
                        <div className="bg-surface border border-secondary/15 rounded-2xl overflow-hidden shadow-sm hover:shadow-xl transition-shadow duration-300 flex flex-col">
                            <div className="h-1.5 w-full bg-primary" />
                            <div className="p-8 space-y-6 flex-1 flex flex-col">
                                <div className="space-y-1.5">
                                    <span className="text-primary text-xs font-bold uppercase tracking-[0.2em]">
                                        Layer 1
                                    </span>
                                    <h3 className="font-heading text-2xl text-primary font-bold">
                                        CERTIFIED™
                                    </h3>
                                    <p className="text-accent text-xs font-semibold uppercase tracking-wider">
                                        Certification and Regulatory Compliance
                                    </p>
                                </div>

                                <div className="space-y-2.5">
                                    <p className="text-xs font-bold uppercase tracking-wider text-primary">
                                        What We Review
                                    </p>
                                    <ul className="space-y-2">
                                        {[
                                            "Verification of applicable organic certification",
                                            "Certification validity and scope",
                                            "Relevant business registrations",
                                            "Applicable food safety and regulatory documentation",
                                            "Product category eligibility",
                                        ].map((item) => (
                                            <li
                                                key={item}
                                                className="flex items-start gap-2.5 text-sm text-text-secondary"
                                            >
                                                <ShieldCheck
                                                    size={15}
                                                    aria-hidden="true"
                                                    className="text-primary flex-shrink-0 mt-0.5"
                                                />
                                                <span>{item}</span>
                                            </li>
                                        ))}
                                    </ul>
                                </div>

                                <div className="mt-auto pt-5 border-t border-secondary/10 space-y-2.5">
                                    <p className="text-xs font-bold uppercase tracking-wider text-accent">
                                        Possible Documents
                                    </p>
                                    <ul className="space-y-1.5">
                                        {[
                                            "Organic certificate",
                                            "Scope certificate",
                                            "FSSAI licence, where applicable",
                                            "Business registration",
                                            "GST registration, where applicable",
                                            "Export-related documentation, where applicable",
                                        ].map((doc) => (
                                            <li
                                                key={doc}
                                                className="flex items-start gap-2 text-xs text-text-secondary"
                                            >
                                                <span className="text-accent font-bold">•</span>
                                                <span>{doc}</span>
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            </div>
                        </div>

                        {/* LAYER 2 — VERIFIED™ */}
                        <div className="relative bg-primary text-surface border border-primary rounded-2xl overflow-hidden shadow-md hover:shadow-2xl transition-shadow duration-300 flex flex-col">
                            <div className="h-1.5 w-full bg-accent" />
                            <div className="p-8 space-y-6 flex-1 flex flex-col">
                                <div className="space-y-1.5">
                                    <span className="text-accent text-xs font-bold uppercase tracking-[0.2em]">
                                        Layer 2
                                    </span>
                                    <h3 className="font-heading text-2xl text-surface font-bold">
                                        VERIFIED™
                                    </h3>
                                    <p className="text-accent/90 text-xs font-semibold uppercase tracking-wider">
                                        Scientific Evidence and Product Traceability
                                    </p>
                                </div>

                                <div className="space-y-2.5">
                                    <p className="text-xs font-bold uppercase tracking-wider text-accent">
                                        What We Assess
                                    </p>
                                    <ul className="space-y-2">
                                        {[
                                            "Laboratory evidence review (including ISO/IEC 17025-accredited laboratory reports, where applicable)",
                                            "Product specification assessment",
                                            "Ingredient and composition documentation",
                                            "Batch-wise traceability",
                                            "Pesticide residue and relevant contaminant testing, where applicable",
                                            "Sourcing and processing evidence",
                                        ].map((item) => (
                                            <li
                                                key={item}
                                                className="flex items-start gap-2.5 text-sm text-white/85"
                                            >
                                                <ShieldCheck
                                                    size={15}
                                                    aria-hidden="true"
                                                    className="text-accent flex-shrink-0 mt-0.5"
                                                />
                                                <span>{item}</span>
                                            </li>
                                        ))}
                                    </ul>
                                </div>

                                <div className="mt-auto pt-5 border-t border-white/15">
                                    <p className="text-xs text-white/75 font-light leading-relaxed italic">
                                        Analytical testing and laboratory documentation expectations
                                        depend on product type, category risk profile and applicable
                                        compliance standards.
                                    </p>
                                </div>
                            </div>
                        </div>

                        {/* LAYER 3 — QUALIFIED™ */}
                        <div className="bg-surface border border-secondary/15 rounded-2xl overflow-hidden shadow-sm hover:shadow-xl transition-shadow duration-300 flex flex-col">
                            <div className="h-1.5 w-full bg-secondary" />
                            <div className="p-8 space-y-6 flex-1 flex flex-col">
                                <div className="space-y-1.5">
                                    <span className="text-secondary text-xs font-bold uppercase tracking-[0.2em]">
                                        Layer 3
                                    </span>
                                    <h3 className="font-heading text-2xl text-primary font-bold">
                                        QUALIFIED™
                                    </h3>
                                    <p className="text-accent text-xs font-semibold uppercase tracking-wider">
                                        SIRABA ORGANIC Marketplace Assessment
                                    </p>
                                </div>

                                <div className="space-y-2.5">
                                    <p className="text-xs font-bold uppercase tracking-wider text-primary">
                                        What We Evaluate
                                    </p>
                                    <ul className="space-y-2">
                                        {[
                                            "Business and vendor profile review",
                                            "Product portfolio assessment",
                                            "Documentation completeness",
                                            "Sourcing and supply-chain transparency",
                                            "Packaging and labelling review",
                                            "Marketplace compliance assessment",
                                            "Final internal qualification decision",
                                        ].map((item) => (
                                            <li
                                                key={item}
                                                className="flex items-start gap-2.5 text-sm text-text-secondary"
                                            >
                                                <ShieldCheck
                                                    size={15}
                                                    aria-hidden="true"
                                                    className="text-secondary flex-shrink-0 mt-0.5"
                                                />
                                                <span>{item}</span>
                                            </li>
                                        ))}
                                    </ul>
                                </div>

                                <div className="mt-auto pt-5 border-t border-secondary/10">
                                    <p className="text-xs text-text-secondary font-light leading-relaxed italic">
                                        Focuses on commercial readiness, presentation integrity,
                                        customer trust alignment and ongoing governance standards.
                                    </p>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Mandatory Assessment Note */}
                    <div className="mt-10 bg-surface border border-accent/35 rounded-2xl p-5 md:p-6 max-w-4xl mx-auto text-center shadow-sm">
                        <p className="text-primary text-sm md:text-base font-medium leading-relaxed">
                            Passing one layer does not automatically guarantee qualification.
                            Marketplace recognition is subject to successful completion of the
                            applicable assessment process.
                        </p>
                    </div>
                </div>
            </section>

            {/* ───────────────── 5. REQUIRED DOCUMENTATION ───────────────── */}
            <section
                aria-labelledby="vq-documentation-heading"
                className="py-20 md:py-28 bg-surface border-b border-secondary/10"
            >
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                    <div className="text-center max-w-3xl mx-auto mb-14 md:mb-16 space-y-4">
                        <span className="inline-block text-accent text-xs tracking-[0.2em] uppercase font-bold border border-accent/30 px-4 py-2 rounded-full">
                            Documentation Guide
                        </span>
                        <h2
                            id="vq-documentation-heading"
                            className="font-heading text-3xl sm:text-4xl md:text-5xl text-primary leading-tight"
                        >
                            Required Documentation
                        </h2>
                        <p className="text-text-secondary text-base md:text-lg font-light leading-relaxed">
                            Organising clear, verifiable records across five key areas helps
                            streamline your qualification review.
                        </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                        {documentationCategories.map((group) => {
                            const GroupIcon = group.icon;
                            return (
                                <div
                                    key={group.code}
                                    className="bg-background border border-secondary/15 rounded-2xl p-7 space-y-5 hover:shadow-md hover:border-accent/40 transition-all duration-300 flex flex-col"
                                >
                                    <div className="flex items-center justify-between gap-4">
                                        <div className="w-11 h-11 rounded-xl bg-primary/10 border border-primary/15 text-primary flex items-center justify-center">
                                            <GroupIcon size={20} aria-hidden="true" />
                                        </div>
                                        <span className="text-xs font-bold uppercase tracking-[0.2em] text-accent bg-accent/10 border border-accent/25 px-3 py-1 rounded-full">
                                            Category {group.code}
                                        </span>
                                    </div>

                                    <h3 className="font-heading text-xl text-primary font-bold">
                                        {group.code}. {group.title}
                                    </h3>

                                    <ul className="space-y-2.5 flex-1">
                                        {group.items.map((item) => (
                                            <li
                                                key={item}
                                                className="flex items-start gap-2.5 text-sm text-text-secondary"
                                            >
                                                <CheckCircle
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

                        {/* Checklist CTA Card (6th slot) */}
                        <div className="bg-primary text-surface border border-primary rounded-2xl p-7 flex flex-col justify-between space-y-6">
                            <div className="space-y-4">
                                <div className="w-11 h-11 rounded-xl bg-accent/15 border border-accent/30 text-accent flex items-center justify-center">
                                    <ListChecks size={20} aria-hidden="true" />
                                </div>
                                <h3 className="font-heading text-xl text-surface font-bold">
                                    Prepare Before You Apply
                                </h3>
                                <p className="text-white/80 text-sm leading-relaxed font-light">
                                    Review our complete onboarding checklist to verify document
                                    formats, applicability notes and submission readiness prior to
                                    starting your vendor application.
                                </p>
                            </div>

                            <Link
                                to="/vendor-onboarding-checklist"
                                className="inline-flex items-center justify-center gap-2 bg-accent text-primary font-bold text-xs tracking-widest uppercase px-6 py-3.5 hover:bg-surface transition-all duration-300 shadow-md"
                            >
                                View Complete Onboarding Checklist
                                <ArrowRight size={15} aria-hidden="true" />
                            </Link>
                        </div>
                    </div>
                </div>
            </section>

            {/* ───────────────── 6. QUALIFICATION PROCESS ───────────────── */}
            <section
                aria-labelledby="vq-process-heading"
                className="py-20 md:py-28 bg-primary text-surface border-b border-accent/15"
            >
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                    <div className="text-center max-w-3xl mx-auto mb-14 md:mb-16 space-y-4">
                        <span className="inline-block text-accent text-xs tracking-[0.2em] uppercase font-bold border border-accent/30 px-4 py-2 rounded-full bg-black/15">
                            Step-by-Step Review
                        </span>
                        <h2
                            id="vq-process-heading"
                            className="font-heading text-3xl sm:text-4xl md:text-5xl text-surface leading-tight"
                        >
                            How the Qualification Process Works
                        </h2>
                        <p className="text-white/80 text-base md:text-lg font-light leading-relaxed">
                            Every prospective vendor application progresses through six
                            structured review stages.
                        </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                        {processSteps.map((step) => (
                            <div
                                key={step.num}
                                className="bg-white/5 border border-white/15 rounded-2xl p-7 space-y-4 hover:bg-white/10 hover:border-accent/40 transition-all duration-300 flex flex-col"
                            >
                                <div className="flex items-center justify-between">
                                    <span className="text-xs font-bold uppercase tracking-[0.2em] text-accent">
                                        Step {step.num}
                                    </span>
                                    <span className="font-heading text-3xl font-bold text-accent/40">
                                        {step.num}
                                    </span>
                                </div>
                                <h3 className="font-heading text-xl text-surface font-bold">
                                    {step.title}
                                </h3>
                                <p className="text-white/75 text-sm md:text-base leading-relaxed font-light flex-1">
                                    {step.desc}
                                </p>
                            </div>
                        ))}
                    </div>

                    <div className="mt-10 max-w-4xl mx-auto bg-black/20 border border-accent/25 rounded-2xl px-6 py-4 text-center">
                        <p className="text-white/80 text-xs md:text-sm font-light leading-relaxed">
                            If additional documents or clarifications are required at any
                            stage of the assessment, our team may contact the applicant
                            directly. Application review does not follow a guaranteed approval
                            outcome or automatic onboarding commitment.
                        </p>
                    </div>
                </div>
            </section>

            {/* ───────────────── 7. IMPORTANT CLARIFICATIONS ───────────────── */}
            <section
                aria-labelledby="vq-clarifications-heading"
                className="py-20 md:py-28 bg-background border-b border-secondary/10"
            >
                <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
                    <div className="text-center max-w-3xl mx-auto mb-14 space-y-4">
                        <span className="inline-block text-accent text-xs tracking-[0.2em] uppercase font-bold border border-accent/30 px-4 py-2 rounded-full">
                            Key Clarifications
                        </span>
                        <h2
                            id="vq-clarifications-heading"
                            className="font-heading text-3xl sm:text-4xl md:text-5xl text-primary leading-tight"
                        >
                            Important Clarifications
                        </h2>
                        <p className="text-text-secondary text-base md:text-lg font-light leading-relaxed">
                            Clear guidance on common questions before submitting a vendor
                            application.
                        </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {clarifications.map((item, idx) => (
                            <div
                                key={item.question}
                                className={`bg-surface border border-secondary/15 rounded-2xl p-6 md:p-7 space-y-3 hover:shadow-md transition-shadow duration-300 ${
                                    idx === clarifications.length - 1
                                        ? "md:col-span-2"
                                        : ""
                                }`}
                            >
                                <div className="flex items-start gap-3">
                                    <ClipboardCheck
                                        size={19}
                                        aria-hidden="true"
                                        className="text-accent flex-shrink-0 mt-1"
                                    />
                                    <div className="space-y-2">
                                        <h3 className="font-heading text-lg md:text-xl text-primary font-bold leading-snug">
                                            {item.question}
                                        </h3>
                                        <p className="text-text-secondary text-sm md:text-base leading-relaxed font-light">
                                            {item.answer}
                                        </p>
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

            {/* ───────────────── 8. ADDITIONAL VENDOR RESOURCES ───────────────── */}
            <section
                aria-labelledby="vq-resources-heading"
                className="py-20 md:py-28 bg-surface border-b border-secondary/10"
            >
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                    <div className="text-center max-w-3xl mx-auto mb-14 space-y-4">
                        <span className="inline-block text-accent text-xs tracking-[0.2em] uppercase font-bold border border-accent/30 px-4 py-2 rounded-full">
                            Onboarding Resources
                        </span>
                        <h2
                            id="vq-resources-heading"
                            className="font-heading text-3xl sm:text-4xl md:text-5xl text-primary leading-tight"
                        >
                            Additional Vendor Resources
                        </h2>
                        <p className="text-text-secondary text-base md:text-lg font-light leading-relaxed">
                            Explore related guides and documentation checklists to prepare
                            for your partnership with SIRABA ORGANIC.
                        </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                        {vendorResources.map((res) => {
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

            {/* ───────────────── 9. FINAL CTA ───────────────── */}
            <section
                aria-labelledby="vq-final-cta-heading"
                className="py-20 md:py-28 bg-primary text-surface relative overflow-hidden"
            >
                <div
                    className="absolute inset-0 pointer-events-none opacity-25"
                    style={{
                        background:
                            "radial-gradient(circle at 20% 20%, rgba(201, 162, 77, 0.22), transparent 50%), radial-gradient(circle at 80% 80%, rgba(107, 142, 110, 0.25), transparent 50%)",
                    }}
                />
                <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center relative z-10 space-y-6 md:space-y-8">
                    <span className="inline-flex items-center gap-2 text-accent text-xs md:text-sm tracking-[0.2em] uppercase font-bold">
                        <Sparkles size={15} aria-hidden="true" />
                        Vendor Qualification Program
                    </span>

                    <h2
                        id="vq-final-cta-heading"
                        className="font-heading text-3xl sm:text-4xl md:text-6xl leading-tight font-bold"
                    >
                        Ready to Begin Your Qualification Journey?
                    </h2>

                    <p className="text-base md:text-xl font-light text-white/85 leading-relaxed max-w-2xl mx-auto">
                        Take the first step towards becoming a qualified partner in the
                        SIRABA ORGANIC marketplace.
                    </p>

                    <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-4">
                        <Link
                            to="/vendor/intro"
                            className="inline-flex items-center justify-center gap-2 w-full sm:w-auto bg-accent text-primary px-10 py-4 font-bold text-sm uppercase tracking-widest hover:bg-surface transition-all duration-300 shadow-lg transform hover:-translate-y-0.5"
                        >
                            Apply as a Vendor
                            <ArrowRight size={16} aria-hidden="true" />
                        </Link>
                    </div>
                </div>
            </section>
        </div>
    );
};

export default VendorQualification;
