import React, { useEffect, useState } from 'react';
import { ArtworkKey } from '../types/store';
import { BRAND_LOGO_URL } from '../data/initialData';

interface ArtworkProps {
  artworkKey: ArtworkKey;
  className?: string;
}

export const HardwareArtwork: React.FC<ArtworkProps> = ({
  artworkKey,
  className = 'w-full h-full',
}) => {
  switch (artworkKey) {
    case 'drywall-screw':
      return (
        <svg viewBox="0 0 240 240" className={className} fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="ds-bg" x1="0" y1="0" x2="240" y2="240" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#F8FAFC" />
              <stop offset="100%" stopColor="#E2E8F0" />
            </linearGradient>
            <linearGradient id="ds-metal" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#1E293B" />
              <stop offset="35%" stopColor="#475569" />
              <stop offset="65%" stopColor="#1E293B" />
              <stop offset="100%" stopColor="#0F172A" />
            </linearGradient>
          </defs>
          <rect width="240" height="240" rx="20" fill="url(#ds-bg)" />
          {/* Box Pack Shadow & Cardboard Box */}
          <rect x="26" y="128" width="106" height="82" rx="8" fill="#1E293B" />
          <rect x="26" y="128" width="106" height="22" rx="6" fill="#FF7A00" />
          <text x="79" y="143" textAnchor="middle" fill="#FFFFFF" fontSize="10" fontWeight="800" fontFamily="sans-serif">
            ZINCLINE
          </text>
          <text x="79" y="168" textAnchor="middle" fill="#F8FAFC" fontSize="11" fontWeight="700" fontFamily="sans-serif">
            DRYWALL
          </text>
          <text x="79" y="182" textAnchor="middle" fill="#94A3B8" fontSize="9" fontWeight="600" fontFamily="sans-serif">
            25×3.5mm
          </text>
          <rect x="44" y="190" width="70" height="14" rx="4" fill="#334155" />
          <text x="79" y="200" textAnchor="middle" fill="#FACC15" fontSize="8.5" fontWeight="700" fontFamily="sans-serif">
            1000 PCS
          </text>

          {/* Hero Black Phosphate Drywall Screw 1 */}
          <g transform="translate(154, 34) rotate(14)">
            <ellipse cx="14" cy="8" rx="18" ry="6" fill="#334155" />
            <path d="M-2 9 L30 9 L19 24 L9 24 Z" fill="url(#ds-metal)" />
            <rect x="9" y="24" width="10" height="106" fill="url(#ds-metal)" />
            <path d="M9 130 L14 152 L19 130 Z" fill="#0F172A" />
            {[34, 44, 54, 64, 74, 84, 94, 104, 114, 124].map((y) => (
              <path
                key={y}
                d={`M6 ${y} L22 ${y - 4}`}
                stroke="#64748B"
                strokeWidth="3"
                strokeLinecap="round"
              />
            ))}
          </g>

          {/* Secondary Drywall Screw 2 */}
          <g transform="translate(108, 42) rotate(-22)">
            <ellipse cx="11" cy="6" rx="14" ry="4.5" fill="#475569" />
            <path d="M-1 7 L23 7 L15 18 L7 18 Z" fill="url(#ds-metal)" />
            <rect x="7" y="18" width="8" height="72" fill="url(#ds-metal)" />
            <path d="M7 90 L11 106 L15 90 Z" fill="#0F172A" />
            {[26, 35, 44, 53, 62, 71, 80].map((y) => (
              <path
                key={y}
                d={`M5 ${y} L17 ${y - 3}`}
                stroke="#94A3B8"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
            ))}
          </g>
        </svg>
      );

    case 'butt-hinge':
      return (
        <svg viewBox="0 0 240 240" className={className} fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="bh-steel" x1="0" y1="0" x2="240" y2="240" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#F1F5F9" />
              <stop offset="50%" stopColor="#CBD5E1" />
              <stop offset="100%" stopColor="#94A3B8" />
            </linearGradient>
            <linearGradient id="bh-pin" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#64748B" />
              <stop offset="45%" stopColor="#F8FAFC" />
              <stop offset="100%" stopColor="#475569" />
            </linearGradient>
          </defs>
          <rect width="240" height="240" rx="20" fill="#F8FAFC" />
          {/* Left Leaf */}
          <rect x="34" y="42" width="76" height="156" rx="8" fill="url(#bh-steel)" stroke="#94A3B8" strokeWidth="2" />
          {/* Right Leaf */}
          <rect x="130" y="42" width="76" height="156" rx="8" fill="url(#bh-steel)" stroke="#94A3B8" strokeWidth="2" />
          {/* Center Barrel / Knuckles */}
          <rect x="108" y="34" width="24" height="172" rx="10" fill="url(#bh-pin)" stroke="#64748B" strokeWidth="1.5" />
          {[68, 102, 136, 170].map((y) => (
            <line key={y} x1="108" y1={y} x2="132" y2={y} stroke="#475569" strokeWidth="2" />
          ))}
          {/* Ball Bearing Washers */}
          <rect x="107" y="83" width="26" height="6" rx="2" fill="#E2E8F0" stroke="#64748B" strokeWidth="1" />
          <rect x="107" y="151" width="26" height="6" rx="2" fill="#E2E8F0" stroke="#64748B" strokeWidth="1" />
          {/* Countersunk Screw Holes */}
          {[
            [56, 66], [84, 92], [56, 120], [84, 148], [56, 174],
            [184, 66], [156, 92], [184, 120], [156, 148], [184, 174],
          ].map(([cx, cy], idx) => (
            <g key={idx}>
              <circle cx={cx} cy={cy} r="9" fill="#94A3B8" />
              <circle cx={cx} cy={cy} r="5.5" fill="#F8FAFC" />
            </g>
          ))}
          <rect x="150" y="182" width="46" height="12" rx="3" fill="#475569" />
          <text x="173" y="191" textAnchor="middle" fill="#FFFFFF" fontSize="7.5" fontWeight="700" fontFamily="sans-serif">
            SS 304
          </text>
        </svg>
      );

    case 'tower-bolt':
      return (
        <svg viewBox="0 0 240 240" className={className} fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="tb-brass" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FDE68A" />
              <stop offset="45%" stopColor="#D97706" />
              <stop offset="100%" stopColor="#92400E" />
            </linearGradient>
          </defs>
          <rect width="240" height="240" rx="20" fill="#FFFBEB" />
          <g transform="translate(120,120) rotate(-32) translate(-120,-120)">
            {/* Base Plate */}
            <rect x="40" y="94" width="160" height="52" rx="10" fill="url(#tb-brass)" stroke="#78350F" strokeWidth="2" />
            {/* Screw holes */}
            {[56, 100, 140, 184].map((x) => (
              <g key={x}>
                <circle cx={x} cy="105" r="4" fill="#78350F" />
                <circle cx={x} cy="135" r="4" fill="#78350F" />
              </g>
            ))}
            {/* Sliding Rod */}
            <rect x="20" y="113" width="198" height="14" rx="7" fill="#F59E0B" stroke="#78350F" strokeWidth="1.5" />
            {/* Barrel Loops */}
            <rect x="70" y="109" width="24" height="22" rx="4" fill="#B45309" stroke="#78350F" strokeWidth="1.5" />
            <rect x="148" y="109" width="24" height="22" rx="4" fill="#B45309" stroke="#78350F" strokeWidth="1.5" />
            {/* Knob */}
            <circle cx="118" cy="120" r="13" fill="#FBBF24" stroke="#78350F" strokeWidth="2" />
            <circle cx="115" cy="117" r="4" fill="#FEF3C7" />
          </g>
        </svg>
      );

    case 'door-closer':
      return (
        <svg viewBox="0 0 240 240" className={className} fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="dc-body" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#E2E8F0" />
              <stop offset="50%" stopColor="#CBD5E1" />
              <stop offset="100%" stopColor="#94A3B8" />
            </linearGradient>
          </defs>
          <rect width="240" height="240" rx="20" fill="#F1F5F9" />
          {/* Mounting Bracket Top */}
          <rect x="146" y="42" width="54" height="16" rx="4" fill="#475569" />
          {/* Articulated Arm */}
          <path d="M173 54 L120 98 L66 136" stroke="#334155" strokeWidth="11" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M173 54 L120 98 L66 136" stroke="#94A3B8" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="120" cy="98" r="8" fill="#1E293B" />
          {/* Hydraulic Main Cylinder */}
          <rect x="44" y="132" width="152" height="58" rx="10" fill="url(#dc-body)" stroke="#64748B" strokeWidth="2" />
          <rect x="52" y="142" width="136" height="38" rx="6" fill="#E2E8F0" />
          <circle cx="66" cy="136" r="10" fill="#1E293B" />
          {/* Dual Valve Screws */}
          <circle cx="170" cy="154" r="5" fill="#475569" />
          <circle cx="170" cy="169" r="5" fill="#475569" />
          <text x="112" y="165" textAnchor="middle" fill="#334155" fontSize="11" fontWeight="800" fontFamily="sans-serif">
            HYDRAULIC 65KG
          </text>
        </svg>
      );

    case 'ss-aldrop':
      return (
        <svg viewBox="0 0 240 240" className={className} fill="none" aria-hidden="true">
          <rect width="240" height="240" rx="20" fill="#F8FAFC" />
          {/* Brackets */}
          <rect x="42" y="84" width="38" height="72" rx="8" fill="#CBD5E1" stroke="#64748B" strokeWidth="2" />
          <rect x="160" y="84" width="38" height="72" rx="8" fill="#CBD5E1" stroke="#64748B" strokeWidth="2" />
          {/* Thick 16mm Rod */}
          <rect x="24" y="108" width="192" height="24" rx="12" fill="#94A3B8" stroke="#475569" strokeWidth="2" />
          <rect x="28" y="112" width="184" height="7" rx="3.5" fill="#F1F5F9" opacity="0.7" />
          {/* Handle Drop Loop */}
          <path d="M110 132 L110 164 C110 176 130 176 130 164 L130 132" stroke="#475569" strokeWidth="10" strokeLinecap="round" fill="none" />
          {/* Screws */}
          {[
            [61, 96], [61, 144], [179, 96], [179, 144],
          ].map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r="5" fill="#475569" />
          ))}
        </svg>
      );

    case 'hex-bolt':
      return (
        <svg viewBox="0 0 240 240" className={className} fill="none" aria-hidden="true">
          <rect width="240" height="240" rx="20" fill="#F1F5F9" />
          {/* Bolt */}
          <g transform="translate(52, 42) rotate(12)">
            <rect x="20" y="0" width="56" height="32" rx="5" fill="#94A3B8" stroke="#475569" strokeWidth="2" />
            <line x1="36" y1="0" x2="36" y2="32" stroke="#64748B" strokeWidth="2" />
            <line x1="60" y1="0" x2="60" y2="32" stroke="#64748B" strokeWidth="2" />
            <rect x="33" y="32" width="30" height="122" rx="4" fill="#CBD5E1" stroke="#475569" strokeWidth="2" />
            {[74, 86, 98, 110, 122, 134, 146].map((y) => (
              <line key={y} x1="33" y1={y} x2="63" y2={y - 4} stroke="#475569" strokeWidth="2.5" />
            ))}
          </g>
          {/* Separate Hex Nut */}
          <g transform="translate(132, 128)">
            <polygon points="36,4 66,20 66,52 36,68 6,52 6,20" fill="#CBD5E1" stroke="#475569" strokeWidth="2.5" />
            <circle cx="36" cy="36" r="16" fill="#F1F5F9" stroke="#64748B" strokeWidth="2.5" />
            <circle cx="36" cy="36" r="12" fill="none" stroke="#94A3B8" strokeDasharray="3 2" strokeWidth="2" />
          </g>
        </svg>
      );

    case 'self-drilling-screw':
      return (
        <svg viewBox="0 0 240 240" className={className} fill="none" aria-hidden="true">
          <rect width="240" height="240" rx="20" fill="#F8FAFC" />
          {[
            { x: 64, y: 44, rot: -14 },
            { x: 118, y: 36, rot: 4 },
            { x: 164, y: 54, rot: 22 },
          ].map((s, idx) => (
            <g key={idx} transform={`translate(${s.x}, ${s.y}) rotate(${s.rot})`}>
              {/* Hex Washer Head */}
              <rect x="-12" y="0" width="24" height="16" rx="3" fill="#64748B" stroke="#334155" strokeWidth="1.5" />
              <rect x="-18" y="15" width="36" height="6" rx="3" fill="#94A3B8" stroke="#334155" strokeWidth="1.5" />
              {/* Shank */}
              <rect x="-6" y="21" width="12" height="92" fill="#CBD5E1" stroke="#475569" strokeWidth="1.5" />
              {[32, 42, 52, 62, 72, 82, 92, 102].map((y) => (
                <line key={y} x1="-9" y1={y} x2="9" y2={y - 3} stroke="#334155" strokeWidth="2.4" />
              ))}
              {/* Drill Tip */}
              <path d="M-6 113 L-8 126 L0 142 L8 126 L6 113 Z" fill="#475569" />
            </g>
          ))}
        </svg>
      );

    case 'anchor-fastener':
      return (
        <svg viewBox="0 0 240 240" className={className} fill="none" aria-hidden="true">
          <rect width="240" height="240" rx="20" fill="#FFFBEB" />
          <g transform="translate(120,120) rotate(-35) translate(-120,-120)">
            {/* Yellow Zinc Stud */}
            <rect x="28" y="108" width="176" height="24" rx="4" fill="#F59E0B" stroke="#92400E" strokeWidth="2" />
            {/* Expansion Sleeve */}
            <rect x="136" y="104" width="54" height="32" rx="4" fill="#FBBF24" stroke="#92400E" strokeWidth="2" />
            <line x1="150" y1="120" x2="184" y2="120" stroke="#92400E" strokeWidth="2.5" />
            {/* Nut & Washer */}
            <rect x="52" y="96" width="18" height="48" rx="3" fill="#D97706" stroke="#78350F" strokeWidth="2" />
            <rect x="74" y="92" width="7" height="56" rx="2" fill="#FDE68A" stroke="#78350F" strokeWidth="1.5" />
            {/* Cone Tip */}
            <path d="M204 108 L222 114 L222 126 L204 132 Z" fill="#B45309" />
          </g>
        </svg>
      );

    case 'wall-plug':
      return (
        <svg viewBox="0 0 240 240" className={className} fill="none" aria-hidden="true">
          <rect width="240" height="240" rx="20" fill="#F8FAFC" />
          {[
            { x: 64, y: 66, rot: -18, color: '#64748B' },
            { x: 118, y: 50, rot: 0, color: '#475569' },
            { x: 170, y: 70, rot: 20, color: '#94A3B8' },
          ].map((p, idx) => (
            <g key={idx} transform={`translate(${p.x}, ${p.y}) rotate(${p.rot})`}>
              {/* Collar */}
              <rect x="-15" y="0" width="30" height="10" rx="3" fill={p.color} />
              {/* Ribbed Body */}
              <path d="M-11 10 L11 10 L8 112 L-8 112 Z" fill={p.color} />
              <line x1="0" y1="44" x2="0" y2="108" stroke="#F8FAFC" strokeWidth="3" />
              {[24, 38, 52, 66, 80, 94].map((y) => (
                <path key={y} d={`M-14 ${y} L-10 ${y - 6} M14 ${y} L10 ${y - 6}`} stroke={p.color} strokeWidth="3" strokeLinecap="round" />
              ))}
            </g>
          ))}
        </svg>
      );

    case 'mortise-lock':
      return (
        <svg viewBox="0 0 240 240" className={className} fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="ml-plate" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#F8FAFC" />
              <stop offset="50%" stopColor="#CBD5E1" />
              <stop offset="100%" stopColor="#94A3B8" />
            </linearGradient>
          </defs>
          <rect width="240" height="240" rx="20" fill="#F1F5F9" />
          {/* Mortise Lock Body (Background right) */}
          <rect x="122" y="48" width="74" height="142" rx="8" fill="#334155" />
          <rect x="188" y="40" width="12" height="158" rx="3" fill="#CBD5E1" stroke="#475569" strokeWidth="1.5" />
          <rect x="200" y="76" width="14" height="22" rx="3" fill="#F59E0B" />
          <rect x="200" y="138" width="14" height="28" rx="3" fill="#F59E0B" />
          {/* Escutcheon Plate & Lever Handle */}
          <rect x="44" y="34" width="66" height="172" rx="18" fill="url(#ml-plate)" stroke="#64748B" strokeWidth="2" />
          <circle cx="77" cy="92" r="18" fill="#94A3B8" stroke="#475569" strokeWidth="2" />
          {/* Lever */}
          <rect x="68" y="84" width="84" height="16" rx="8" fill="#E2E8F0" stroke="#475569" strokeWidth="2" />
          {/* Keyhole */}
          <circle cx="77" cy="152" r="10" fill="#475569" />
          <path d="M73 158 L81 158 L79 174 L75 174 Z" fill="#475569" />
        </svg>
      );

    case 'brass-padlock':
      return (
        <svg viewBox="0 0 240 240" className={className} fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="bp-gold" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FDE047" />
              <stop offset="45%" stopColor="#D97706" />
              <stop offset="100%" stopColor="#92400E" />
            </linearGradient>
          </defs>
          <rect width="240" height="240" rx="20" fill="#FFFBEB" />
          {/* Shackle */}
          <path
            d="M80 112 V72 C80 46 100 30 120 30 C140 30 160 46 160 72 V112"
            stroke="#64748B"
            strokeWidth="18"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d="M80 112 V72 C80 46 100 30 120 30 C140 30 160 46 160 72 V112"
            stroke="#E2E8F0"
            strokeWidth="5"
            strokeLinecap="round"
            fill="none"
          />
          {/* Solid Brass Body */}
          <rect x="56" y="106" width="128" height="102" rx="16" fill="url(#bp-gold)" stroke="#78350F" strokeWidth="2.5" />
          <rect x="68" y="118" width="104" height="78" rx="10" fill="none" stroke="#FEF3C7" strokeWidth="1.5" opacity="0.6" />
          {/* Keyway */}
          <circle cx="120" cy="150" r="12" fill="#451A03" />
          <path d="M114 156 L126 156 L123 178 L117 178 Z" fill="#451A03" />
          <text x="120" y="198" textAnchor="middle" fill="#451A03" fontSize="9.5" fontWeight="800" fontFamily="sans-serif">
            65MM BRASS
          </text>
        </svg>
      );

    case 'rim-lock':
      return (
        <svg viewBox="0 0 240 240" className={className} fill="none" aria-hidden="true">
          <rect width="240" height="240" rx="20" fill="#F1F5F9" />
          {/* Rim Lock Case */}
          <rect x="34" y="64" width="144" height="112" rx="14" fill="#334155" stroke="#1E293B" strokeWidth="2.5" />
          <rect x="44" y="74" width="124" height="92" rx="8" fill="#475569" />
          {/* Deadbolts */}
          <rect x="178" y="88" width="28" height="24" rx="4" fill="#F59E0B" stroke="#92400E" strokeWidth="1.5" />
          <rect x="178" y="128" width="28" height="24" rx="4" fill="#F59E0B" stroke="#92400E" strokeWidth="1.5" />
          {/* Brass Cylinder & Turn Knob */}
          <circle cx="106" cy="120" r="28" fill="#CBD5E1" stroke="#1E293B" strokeWidth="2.5" />
          <rect x="86" y="114" width="40" height="12" rx="6" fill="#1E293B" />
          {/* Safety Slide */}
          <rect x="52" y="102" width="14" height="36" rx="7" fill="#E85D1A" />
        </svg>
      );

    case 'drawer-lock':
      return (
        <svg viewBox="0 0 240 240" className={className} fill="none" aria-hidden="true">
          <rect width="240" height="240" rx="20" fill="#F8FAFC" />
          {/* Square Backplate */}
          <rect x="58" y="58" width="124" height="124" rx="16" fill="#CBD5E1" stroke="#64748B" strokeWidth="2.5" />
          {/* Corner screw holes */}
          {[
            [74, 74], [166, 74], [74, 166], [166, 166],
          ].map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r="6" fill="#64748B" />
          ))}
          {/* Chrome Cylinder */}
          <circle cx="120" cy="120" r="36" fill="#F8FAFC" stroke="#475569" strokeWidth="3" />
          <circle cx="120" cy="120" r="26" fill="#E2E8F0" stroke="#94A3B8" strokeWidth="2" />
          {/* Key Slit */}
          <rect x="116" y="104" width="8" height="32" rx="3" fill="#1E293B" />
          {/* Bolt Top */}
          <rect x="102" y="34" width="36" height="24" rx="5" fill="#94A3B8" stroke="#475569" strokeWidth="2" />
        </svg>
      );

    case 'cat-door-fitting':
      return (
        <svg viewBox="0 0 120 120" className={className} fill="none" aria-hidden="true">
          <rect width="120" height="120" rx="20" fill="#FFF7ED" />
          <rect x="22" y="24" width="32" height="72" rx="5" fill="#CBD5E1" stroke="#475569" strokeWidth="2" />
          <rect x="66" y="24" width="32" height="72" rx="5" fill="#CBD5E1" stroke="#475569" strokeWidth="2" />
          <rect x="53" y="20" width="14" height="80" rx="6" fill="#E85D1A" />
          <circle cx="38" cy="40" r="4.5" fill="#475569" />
          <circle cx="38" cy="80" r="4.5" fill="#475569" />
          <circle cx="82" cy="40" r="4.5" fill="#475569" />
          <circle cx="82" cy="80" r="4.5" fill="#475569" />
        </svg>
      );

    case 'cat-fasteners':
      return (
        <svg viewBox="0 0 120 120" className={className} fill="none" aria-hidden="true">
          <rect width="120" height="120" rx="20" fill="#F1F5F9" />
          <g transform="translate(40, 22) rotate(12)">
            <rect x="0" y="0" width="34" height="18" rx="4" fill="#FF7A00" />
            <rect x="10" y="18" width="14" height="58" rx="3" fill="#334155" />
            {[30, 40, 50, 60, 70].map((y) => (
              <line key={y} x1="8" y1={y} x2="26" y2={y - 3} stroke="#94A3B8" strokeWidth="2.5" />
            ))}
          </g>
          <polygon points="84,64 100,73 100,91 84,100 68,91 68,73" fill="#64748B" />
          <circle cx="84" cy="82" r="7" fill="#F1F5F9" />
        </svg>
      );

    case 'cat-locks':
      return (
        <svg viewBox="0 0 120 120" className={className} fill="none" aria-hidden="true">
          <rect width="120" height="120" rx="20" fill="#FEF3C7" />
          <path d="M40 56 V40 C40 27 49 20 60 20 C71 20 80 27 80 40 V56" stroke="#475569" strokeWidth="9" strokeLinecap="round" />
          <rect x="28" y="54" width="64" height="48" rx="10" fill="#D97706" />
          <circle cx="60" cy="74" r="6" fill="#451A03" />
          <rect x="57.5" y="76" width="5" height="13" rx="2" fill="#451A03" />
        </svg>
      );

    case 'upvc-pipe':
    case 'cat-pipes':
      return (
        <svg viewBox="0 0 240 240" className={className} fill="none" aria-hidden="true">
          <rect width="240" height="240" rx="20" fill="#EFF6FF" />
          {/* uPVC Pipe 1 */}
          <g transform="translate(26, 62) rotate(-12)">
            <rect x="0" y="0" width="176" height="36" rx="18" fill="#E2E8F0" stroke="#94A3B8" strokeWidth="2.5" />
            <rect x="20" y="7" width="136" height="5" rx="2.5" fill="#2563EB" />
            <ellipse cx="170" cy="18" rx="9" ry="18" fill="#1E293B" stroke="#94A3B8" strokeWidth="2.5" />
          </g>
          {/* CPVC Pipe 2 */}
          <g transform="translate(36, 128) rotate(8)">
            <rect x="0" y="0" width="166" height="34" rx="17" fill="#FEF3C7" stroke="#D97706" strokeWidth="2.5" />
            <rect x="18" y="7" width="130" height="5" rx="2.5" fill="#DC2626" />
            <ellipse cx="160" cy="17" rx="8" ry="17" fill="#78350F" stroke="#D97706" strokeWidth="2.5" />
          </g>
        </svg>
      );

    case 'opc-cement':
    case 'cat-cement-plywood':
      return (
        <svg viewBox="0 0 240 240" className={className} fill="none" aria-hidden="true">
          <rect width="240" height="240" rx="20" fill="#FEFCE8" />
          {/* Cement 50Kg Sack */}
          <rect x="52" y="34" width="136" height="172" rx="16" fill="#FACC15" stroke="#CA8A04" strokeWidth="3" />
          <rect x="52" y="68" width="136" height="56" fill="#1E293B" />
          <text x="120" y="94" textAnchor="middle" fill="#FACC15" fontSize="16" fontWeight="900" fontFamily="sans-serif">
            OPC 53 GRADE
          </text>
          <text x="120" y="113" textAnchor="middle" fill="#FFFFFF" fontSize="11" fontWeight="700" fontFamily="sans-serif">
            PORTLAND CEMENT
          </text>
          <rect x="78" y="144" width="84" height="28" rx="8" fill="#CA8A04" />
          <text x="120" y="163" textAnchor="middle" fill="#FFFFFF" fontSize="13" fontWeight="800" fontFamily="sans-serif">
            50 KG BAG
          </text>
        </svg>
      );

    case 'marine-plywood':
      return (
        <svg viewBox="0 0 240 240" className={className} fill="none" aria-hidden="true">
          <rect width="240" height="240" rx="20" fill="#FFFBEB" />
          {/* Stacked BWP Plywood Boards */}
          <rect x="36" y="54" width="152" height="112" rx="8" fill="#B45309" stroke="#78350F" strokeWidth="2.5" />
          <rect x="44" y="64" width="152" height="112" rx="8" fill="#D97706" stroke="#92400E" strokeWidth="2.5" />
          <rect x="52" y="74" width="152" height="112" rx="8" fill="#F59E0B" stroke="#B45309" strokeWidth="2.5" />
          <rect x="70" y="106" width="116" height="44" rx="6" fill="#78350F" />
          <text x="128" y="126" textAnchor="middle" fill="#FEF3C7" fontSize="12" fontWeight="800" fontFamily="sans-serif">
            BWP 710 MARINE
          </text>
          <text x="128" y="142" textAnchor="middle" fill="#FDE68A" fontSize="10" fontWeight="700" fontFamily="sans-serif">
            8x4 FT · CALIBRATED
          </text>
        </svg>
      );

    case 'acrylic-paint':
    case 'cat-paints':
      return (
        <svg viewBox="0 0 240 240" className={className} fill="none" aria-hidden="true">
          <rect width="240" height="240" rx="20" fill="#FFF1F2" />
          {/* Paint Bucket Handle */}
          <path d="M58 84 C58 38, 182 38, 182 84" stroke="#64748B" strokeWidth="5" strokeLinecap="round" fill="none" />
          {/* Paint Bucket Body */}
          <path d="M54 74 L186 74 L174 196 C173 202 167 206 160 206 L80 206 C73 206 67 202 66 196 Z" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="3" />
          <rect x="48" y="64" width="144" height="16" rx="8" fill="#E85D1A" />
          {/* Paint Drips & Brand Band */}
          <path d="M62 80 L178 80 L175 136 L65 136 Z" fill="#E85D1A" />
          <text x="120" y="106" textAnchor="middle" fill="#FFFFFF" fontSize="14" fontWeight="900" fontFamily="sans-serif">
            ACRYLIC EMULSION
          </text>
          <text x="120" y="124" textAnchor="middle" fill="#FEF08A" fontSize="10" fontWeight="700" fontFamily="sans-serif">
            INTERIOR &amp; EXTERIOR
          </text>
          <rect x="86" y="156" width="68" height="24" rx="6" fill="#F1F5F9" />
          <text x="120" y="172" textAnchor="middle" fill="#0F172A" fontSize="11" fontWeight="800" fontFamily="sans-serif">
            1L / 4L / 20L
          </text>
        </svg>
      );

    case 'cat-all':
    default:
      return (
        <svg viewBox="0 0 120 120" className={className} fill="none" aria-hidden="true">
          <rect width="120" height="120" rx="20" fill="#FFF7ED" />
          <rect x="24" y="24" width="30" height="30" rx="8" fill="#FF7A00" />
          <rect x="66" y="24" width="30" height="30" rx="8" fill="#F25C05" opacity="0.85" />
          <rect x="24" y="66" width="30" height="30" rx="8" fill="#FB923C" />
          <rect x="66" y="66" width="30" height="30" rx="8" fill="#E85D1A" />
        </svg>
      );
  }
};

interface ProductImageProps {
  imageUrl?: string;
  artworkKey: ArtworkKey;
  alt: string;
  className?: string;
}

export const ProductImage: React.FC<ProductImageProps> = ({
  imageUrl,
  artworkKey,
  alt,
  className = 'w-full h-full object-contain',
}) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [imageUrl]);

  if (imageUrl && imageUrl.trim() !== '' && !failed) {
    return (
      <img
        src={imageUrl}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={className}
      />
    );
  }

  return <HardwareArtwork artworkKey={artworkKey} className={className} />;
};

export const BrandLogo: React.FC<{ className?: string }> = ({
  className = 'w-9 h-9',
}) => {
  const [failed, setFailed] = useState(false);

  if (!failed) {
    return (
      <img
        src={BRAND_LOGO_URL}
        alt="Hardware House Logo"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${className} rounded-full bg-white object-contain p-0.5 shadow-sm`}
      />
    );
  }

  return (
    <div
      className={`${className} rounded-full bg-white flex items-center justify-center font-extrabold text-[#F25C05] text-xs shadow-sm`}
    >
      HH
    </div>
  );
};

export const GoldCoinsIllustration: React.FC<{ className?: string }> = ({
  className = 'w-24 h-24',
}) => (
  <svg viewBox="0 0 120 110" className={className} fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="coin-gold" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#FEF08A" />
        <stop offset="50%" stopColor="#FACC15" />
        <stop offset="100%" stopColor="#D97706" />
      </linearGradient>
    </defs>
    {/* Left Tall Stack */}
    {[86, 78, 70, 62, 54, 46].map((y, idx) => (
      <g key={idx}>
        <ellipse cx="48" cy={y + 4} rx="22" ry="7" fill="#B45309" />
        <ellipse cx="48" cy={y} rx="22" ry="7" fill="url(#coin-gold)" stroke="#FDE047" strokeWidth="1" />
      </g>
    ))}
    {/* Floating Top Coin */}
    <g transform="translate(30, 8) rotate(-14)">
      <circle cx="18" cy="18" r="16" fill="#D97706" />
      <circle cx="16" cy="16" r="15" fill="url(#coin-gold)" stroke="#FEF08A" strokeWidth="1.5" />
      <text x="16" y="21" textAnchor="middle" fill="#92400E" fontSize="14" fontWeight="800" fontFamily="sans-serif">
        ₹
      </text>
    </g>
    {/* Right Short Stack */}
    {[90, 82, 74].map((y, idx) => (
      <g key={idx}>
        <ellipse cx="88" cy={y + 4} rx="18" ry="6" fill="#B45309" />
        <ellipse cx="88" cy={y} rx="18" ry="6" fill="url(#coin-gold)" stroke="#FDE047" strokeWidth="1" />
      </g>
    ))}
  </svg>
);

export const WhatsAppIcon: React.FC<{ className?: string }> = ({
  className = 'w-5 h-5',
}) => (
  <svg viewBox="0 0 32 32" className={className} fill="currentColor" aria-hidden="true">
    <path d="M16.01 3.2C8.94 3.2 3.2 8.94 3.2 16.01c0 2.26.59 4.46 1.71 6.4L3.1 28.9l6.65-1.74a12.76 12.76 0 0 0 6.26 1.63h.01c7.07 0 12.81-5.74 12.81-12.81S23.08 3.2 16.01 3.2zm7.48 18.08c-.31.88-1.82 1.68-2.51 1.78-.65.1-1.48.14-2.39-.15-.55-.18-1.26-.41-2.16-.8-3.81-1.65-6.29-5.49-6.48-5.74-.19-.25-1.55-2.06-1.55-3.93 0-1.87.98-2.79 1.33-3.17.35-.38.76-.48 1.01-.48.25 0 .51 0 .73.01.24.01.55-.09.86.66.31.76 1.07 2.61 1.16 2.8.1.19.16.41.03.66-.13.25-.19.41-.38.63-.19.22-.4.49-.57.66-.19.19-.39.4-.17.78.22.38.98 1.62 2.11 2.63 1.45 1.29 2.67 1.69 3.05 1.88.38.19.6.16.82-.1.22-.25.95-1.11 1.2-1.49.25-.38.51-.32.85-.19.35.13 2.21 1.04 2.59 1.23.38.19.63.28.73.44.09.16.09.92-.22 1.8z" />
  </svg>
);
