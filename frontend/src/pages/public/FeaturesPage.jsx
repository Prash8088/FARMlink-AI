import React from 'react';
import { Link } from 'react-router-dom';
import {
  ShieldCheck,
  Cpu,
  TrendingUp,
  Truck,
  CheckCircle2,
  Sparkles,
  ArrowRight,
  Database,
  Scale,
  Package,
  Handshake
} from 'lucide-react';

const PLATFORM_MODULES = [
  {
    version: 'V1.0',
    title: 'Foundation, Auth & Role Dashboards',
    subtitle: 'Security & Multi-Role Access',
    icon: ShieldCheck,
    accent: 'emerald',
    items: [
      '4 independent roles: Farmer, Buyer, Transporter & Admin',
      'JWT cookie/bearer authentication with bcryptjs 12-round hashing',
      'Role-locked workspaces, profile management & admin user directory'
    ]
  },
  {
    version: 'V2.0',
    title: 'Farmer Marketplace & Inventory',
    subtitle: 'Product Catalog Management',
    icon: Package,
    accent: 'emerald',
    items: [
      'Multi-image produce listings with Cloudinary + local fallback',
      'Live stock quantity updates & availability toggling',
      'Admin catalog inspection & listing moderation'
    ]
  },
  {
    version: 'V3.0',
    title: 'Buyer Marketplace & Price Negotiation',
    subtitle: 'Structured Orders & Atomic Stock',
    icon: Handshake,
    accent: 'blue',
    items: [
      'Searchable marketplace with crop, location, grade & price filters',
      'Interactive multi-round counter-offer negotiation thread',
      'Atomic stock reservation on confirmation & restoration on cancel'
    ]
  },
  {
    version: 'V3.5',
    title: 'Blockchain Tamper-Evident Audit',
    subtitle: 'Solidity + RFC 8785 Keccak-256',
    icon: Database,
    accent: 'purple',
    items: [
      'FarmLinkOrderRegistry.sol immutable event hash chain on-chain',
      'Zero PII on-chain — canonicalized cryptographic commitments only',
      'Real-time verification detecting tampered, missing, or reordered records'
    ]
  },
  {
    version: 'V4.0',
    title: 'Integrated Logistics & Freight Maps',
    subtitle: 'OpenStreetMap, Leaflet & OSRM',
    icon: Truck,
    accent: 'amber',
    items: [
      'Fleet profile, payload capacity screening & availability controls',
      'Multi-transporter quotation bidding & comparison workflow',
      'Milestone delivery tracking + OSRM road route & distance maps'
    ]
  },
  {
    version: 'V5.0',
    title: 'AI-Powered Buyer Matching',
    subtitle: 'Python FastAPI & Scikit-learn',
    icon: Cpu,
    accent: 'blue',
    items: [
      'Ranks compatible buyers for farmer crops & produce for buyers',
      'Normalizes units cleanly across kg, quintals & metric tons',
      'Transparent match reason tags & deterministic heuristic fallback'
    ]
  },
  {
    version: 'V6.1',
    title: 'ML Crop Price Prediction',
    subtitle: 'Historical Karnataka AGMARKNET Models',
    icon: TrendingUp,
    accent: 'emerald',
    items: [
      'Leakage-free HistGradientBoosting quantile/point forecasts',
      '80% empirical conformal intervals & data freshness diagnostics',
      'Advisory forecasts for Tomato, Onion & Potato across Karnataka mandis'
    ]
  },
  {
    version: 'V7.0',
    title: 'Smart Logistics & Profit Intelligence',
    subtitle: 'Net-Profit Optimization Engine',
    icon: Scale,
    accent: 'emerald',
    items: [
      'Interactive unit-aware Profit Calculator with break-even metrics',
      'Cross-market comparison factoring road freight vs selling price',
      'Joint (Market × Transporter) optimizer with verified route maps'
    ]
  }
];

export const FeaturesPage = () => {
  return (
    <div className="py-12 sm:py-16 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-14">
      <div className="text-center max-w-3xl mx-auto">
        <span className="text-xs font-bold text-emerald-600 uppercase tracking-wider">
          Complete Architecture • Version 8.0 Live
        </span>
        <h1 className="text-3xl sm:text-5xl font-extrabold text-slate-900 tracking-tight mt-2">
          All-in-One AgriTech Platform Modules
        </h1>
        <p className="mt-4 text-base text-slate-600 leading-relaxed">
          Every module across Versions 1.0 through 8.0 is live, integrated, and security-hardened for production deployment.
        </p>
      </div>

      {/* Live V1–V8 Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {PLATFORM_MODULES.map((mod) => {
          const Icon = mod.icon;
          return (
            <div
              key={mod.version}
              className="bg-white rounded-3xl p-7 border border-slate-200 shadow-xs hover:shadow-md transition-all relative overflow-hidden"
            >
              <div className="flex items-start justify-between gap-4 mb-4">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center border border-emerald-100">
                    <Icon className="w-5 h-5" />
                  </div>
                  <div>
                    <span className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider">
                      {mod.version} • {mod.subtitle}
                    </span>
                    <h2 className="text-lg font-bold text-slate-900">{mod.title}</h2>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-extrabold uppercase tracking-wider shrink-0">
                  <CheckCircle2 className="w-3 h-3" />
                  Live
                </span>
              </div>

              <ul className="space-y-2.5 text-xs text-slate-600 mt-4">
                {mod.items.map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 mt-0.5 flex-shrink-0" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>

      {/* V8 Production Readiness Callout */}
      <div className="bg-slate-900 text-white rounded-3xl p-8 sm:p-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-400 uppercase tracking-wider">
            <Sparkles className="w-4 h-4" />
            <span>Version 8.0 • Security Hardening & Cloud Readiness</span>
          </div>
          <h3 className="text-2xl font-extrabold">Ready for End-to-End Operations</h3>
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
            Protected with strict NoSQL sanitization, regex escaping, proxy-aware rate limiting, strict production secret validation, SPA cloud routing, and automated E2E verification across all 4 roles.
          </p>
        </div>
        <div className="flex flex-wrap gap-3 shrink-0">
          <Link
            to="/register"
            className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs transition-colors"
          >
            Get Started Now
            <ArrowRight className="w-4 h-4" />
          </Link>
          <Link
            to="/marketplace"
            className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-semibold text-xs border border-slate-700 transition-colors"
          >
            Explore Marketplace
          </Link>
        </div>
      </div>
    </div>
  );
};
